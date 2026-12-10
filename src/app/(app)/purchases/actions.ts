"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { isSafeHttpUrl } from "@/lib/links";
import { db, sqlite } from "@/db";
import { category, item, LINE_KINDS, location, MARKETPLACES, purchaseLine, purchaseOrder, repairTicket, shipment, ticketEvent, tool } from "@/db/schema";
import { audit } from "@/lib/audit";
import { carrierConfigured } from "@/lib/carriers/client";
import { detectCarrier, normalizeTracking, TRACKING_RE } from "@/lib/carriers/detect";
import { logEvent, nextItemTag, nextPurchaseNumber, nextToolCode, PO_RE, TICKET_RE } from "@/lib/inventory";
import { LINE_KIND, MARKETPLACE, money, parseMoney } from "@/lib/labels";
import { unitLandedCosts } from "@/lib/landed-cost";
import { planReceive } from "@/lib/receiving";
import { checkShipment, getPurchase, recomputeAllocationSync, refreshPoStatus } from "@/lib/purchasing";
import { assertUser } from "@/lib/session";

export type PurchaseFormState = { error?: string; fields?: Record<string, string>; lines?: LineDraft[] } | undefined;
/** `ticket` is the repair ticket code a part line is bought for, such as RT-0004. */
export type LineDraft = { id: string; description: string; kind: string; categoryId: string; qty: string; price: string; receivedQty?: number; ticket?: string };

const MAX_LINES = 100;
const MAX_PARCELS = 10;

const opt = (max: number) =>
  z
    .string()
    .max(max, `Keep it under ${max} characters.`)
    .transform((s) => s.trim() || null)
    .nullable()
    .optional();

const Header = z.object({
  marketplace: z.enum(MARKETPLACES),
  seller: opt(80),
  orderRef: opt(80),
  url: z
    .string()
    .max(1000, "That listing link is too long.")
    .transform((s) => s.trim())
    .refine((s) => !s || isSafeHttpUrl(s), "The listing link should start with https://")
    .transform((s) => s || null),
  orderedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the order date."),
  notes: opt(4000),
  tracking: z.string().max(2000).optional(),
});

const LineInput = z.object({
  id: z.coerce.number().int().positive().nullable(),
  description: z.string().trim().min(1, "Every line needs a description.").max(120, "Line descriptions are limited to 120 characters."),
  kind: z.enum(LINE_KINDS, "Pick what each line is for."),
  categoryId: z.coerce.number().int().positive().nullable(),
  qty: z.coerce.number().int("Quantities are whole numbers.").min(1, "Quantities start at 1.").max(1000, "Up to 1000 per line."),
  priceCents: z.number().int().min(0),
  ticket: z.string().regex(TICKET_RE).nullable(),
});

function str(form: FormData, k: string) {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
}

function echo(form: FormData, lines: LineDraft[]): PurchaseFormState {
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$") && !k.startsWith("line_")) fields[k] = v;
  return { fields, lines };
}

function readLines(form: FormData): LineDraft[] {
  const ids = form.getAll("line_id").map(String);
  const desc = form.getAll("line_description").map(String);
  const kinds = form.getAll("line_kind").map(String);
  const cats = form.getAll("line_category").map(String);
  const qtys = form.getAll("line_qty").map(String);
  const prices = form.getAll("line_price").map(String);
  const tickets = form.getAll("line_ticket").map(String);
  return desc.slice(0, MAX_LINES + 1).map((d, i) => ({ id: ids[i] ?? "", description: d, kind: kinds[i] || "stock", categoryId: cats[i] ?? "", qty: qtys[i] ?? "1", price: prices[i] ?? "", ticket: tickets[i] ?? "" }));
}

function parseTracking(text: string | undefined) {
  const out: { number: string; carrier: ReturnType<typeof detectCarrier> }[] = [];
  for (const raw of (text ?? "").split(/[\n,;]+/)) {
    if (!raw.trim()) continue;
    const n = normalizeTracking(raw);
    if (!TRACKING_RE.test(n)) return { error: `"${raw.trim().slice(0, 40)}" doesn't look like a tracking number.` };
    if (!out.some((o) => o.number === n)) out.push({ number: n, carrier: detectCarrier(n) });
  }
  if (out.length > MAX_PARCELS) return { error: `Add up to ${MAX_PARCELS} tracking numbers.` };
  return { parcels: out };
}

/** Create a purchase order (number = null) or update one. Lines and parcels are saved in one transaction. */
export async function savePurchaseAction(number: string | null, _prev: PurchaseFormState, form: FormData): Promise<PurchaseFormState> {
  const user = await assertUser("editor");
  const drafts = readLines(form);
  const fail = (error: string): PurchaseFormState => ({ ...echo(form, drafts), error });

  const header = Header.safeParse({
    marketplace: str(form, "marketplace"),
    seller: str(form, "seller"),
    orderRef: str(form, "orderRef"),
    url: str(form, "url"),
    orderedAt: str(form, "orderedAt"),
    notes: str(form, "notes"),
    tracking: str(form, "tracking"),
  });
  if (!header.success) return fail(header.error.issues[0]?.message ?? "Check the form.");
  const h = header.data;
  const orderedAt = new Date(`${h.orderedAt}T12:00:00Z`);
  if (Number.isNaN(orderedAt.getTime()) || orderedAt.getTime() > Date.now() + 2 * 86400_000) return fail("The order date can't be in the future.");

  const money3 = { shipping: parseMoney(str(form, "shipping")), fees: parseMoney(str(form, "fees")), tax: parseMoney(str(form, "tax")) };
  for (const [k, v] of Object.entries(money3)) if (v === null) return fail(`${k[0].toUpperCase()}${k.slice(1)} should look like 4.99.`);

  const filled = drafts.filter((d) => d.description.trim() || d.price.trim() || d.id);
  if (filled.length === 0) return fail("Add at least one thing you bought.");
  if (filled.length > MAX_LINES) return fail(`Up to ${MAX_LINES} lines per order.`);
  const lines: z.infer<typeof LineInput>[] = [];
  for (const d of filled) {
    const priceCents = parseMoney(d.price);
    if (priceCents === null) return fail(`The price for "${d.description.slice(0, 40) || "a line"}" should look like 12.50.`);
    // Only repair parts are bought for a ticket; any other kind drops the link.
    const p = LineInput.safeParse({ id: d.id || null, description: d.description, kind: d.kind, categoryId: d.categoryId || null, qty: d.qty || "1", priceCents, ticket: d.kind === "part" && d.ticket ? d.ticket.toUpperCase() : null });
    if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the lines.");
    lines.push(p.data);
  }

  const catIds = [...new Set(lines.map((l) => l.categoryId).filter((x): x is number => x !== null))];
  if (catIds.length) {
    const found = await db.select({ id: category.id }).from(category).where(inArray(category.id, catIds));
    if (found.length !== catIds.length) return fail("One of the categories no longer exists.");
  }

  const tracking = parseTracking(h.tracking);
  if ("error" in tracking) return fail(tracking.error!);

  const ticketCodes = [...new Set(lines.map((l) => l.ticket).filter((x): x is string => !!x))];
  const ticketRows = ticketCodes.length ? await db.select({ id: repairTicket.id, code: repairTicket.code, status: repairTicket.status }).from(repairTicket).where(inArray(repairTicket.code, ticketCodes)) : [];
  if (ticketRows.length !== ticketCodes.length) return fail("One of the repair tickets no longer exists.");
  const ticketId = (code: string | null) => (code ? ticketRows.find((t) => t.code === code)!.id : null);

  const existing = number ? await getPurchase(number) : null;
  if (number && !existing) return fail("That order no longer exists.");
  if (existing) {
    const byId = new Map(existing.lines.map((l) => [l.line.id, l.line]));
    for (const l of lines) {
      if (l.id === null) continue;
      const old = byId.get(l.id);
      if (!old) return fail("One of the lines was removed by someone else. Reload and try again.");
      if (l.qty < old.receivedQty) return fail(`"${old.description}" already has ${old.receivedQty} received, so its quantity can't go below that.`);
      if (old.receivedQty > 0 && l.kind !== old.kind) return fail(`"${old.description}" has been received as ${LINE_KIND[old.kind].label.toLowerCase()}, so what it's for can't change now.`);
    }
    const kept = new Set(lines.map((l) => l.id));
    const dropped = existing.lines.filter((l) => !kept.has(l.line.id) && l.line.receivedQty > 0);
    if (dropped.length) return fail(`"${dropped[0].line.description}" has been received, so it can't be removed.`);
  }

  const values = {
    marketplace: h.marketplace,
    seller: h.seller ?? null,
    orderRef: h.orderRef ?? null,
    url: h.url,
    orderedAt,
    shippingCents: money3.shipping!,
    feesCents: money3.fees!,
    taxCents: money3.tax!,
    notes: h.notes ?? null,
    updatedAt: new Date(),
  };

  const newParcelIds: number[] = [];
  const saved = sqlite.transaction(() => {
    let poId: number;
    let poNumber: string;
    if (existing) {
      poId = existing.po.id;
      poNumber = existing.po.number;
      db.update(purchaseOrder).set(values).where(eq(purchaseOrder.id, poId)).run();
      const kept = new Set(lines.map((l) => l.id).filter(Boolean));
      const gone = existing.lines.filter((l) => !kept.has(l.line.id)).map((l) => l.line.id);
      if (gone.length) db.delete(purchaseLine).where(inArray(purchaseLine.id, gone)).run();
    } else {
      poNumber = nextPurchaseNumber();
      poId = db.insert(purchaseOrder).values({ ...values, number: poNumber, createdBy: user.id }).returning({ id: purchaseOrder.id }).get().id;
    }
    const linkedBefore = new Set((existing?.lines ?? []).map((l) => l.line.ticketId).filter(Boolean));
    lines.forEach((l, i) => {
      const v = { description: l.description, kind: l.kind, categoryId: l.categoryId, qty: l.qty, unitPriceCents: l.priceCents, sort: i, ticketId: ticketId(l.ticket) };
      if (l.id) db.update(purchaseLine).set(v).where(and(eq(purchaseLine.id, l.id), eq(purchaseLine.poId, poId))).run();
      else db.insert(purchaseLine).values({ ...v, poId }).run();
    });

    // Parcels: keep the ones still listed, drop the rest, add new ones.
    const wanted = new Map(tracking.parcels!.map((p) => [p.number, p]));
    const have = db.select().from(shipment).where(eq(shipment.poId, poId)).all();
    for (const s of have) if (!wanted.has(s.trackingNumber)) db.delete(shipment).where(eq(shipment.id, s.id)).run();
    for (const p of wanted.values()) {
      if (have.some((s) => s.trackingNumber === p.number)) continue;
      const id = db.insert(shipment).values({ poId, carrier: p.carrier, trackingNumber: p.number }).returning({ id: shipment.id }).get().id;
      if (carrierConfigured(p.carrier)) newParcelIds.push(id);
    }

    // A ticket with a part newly on order waits on parts, unless it's further along or closed.
    for (const t of ticketRows) {
      if (linkedBefore.has(t.id)) continue;
      const moves = ["checked_in", "diagnosing", "waiting_customer", "repairing"].includes(t.status);
      if (moves) db.update(repairTicket).set({ status: "waiting_parts", updatedAt: new Date() }).where(eq(repairTicket.id, t.id)).run();
      db.insert(ticketEvent).values({ ticketId: t.id, type: "part", message: `Part ordered on ${poNumber}${moves ? ". Waiting on parts" : ""}`, userId: user.id }).run();
    }

    recomputeAllocationSync(poId);
    return { poId, poNumber };
  })();

  await refreshPoStatus(saved.poId);
  await audit(existing ? "purchase.updated" : "purchase.created", {
    userId: user.id,
    actor: user.username,
    target: saved.poNumber,
    detail: { lines: lines.length, parcels: tracking.parcels!.length, marketplace: h.marketplace, kinds: [...new Set(lines.map((l) => l.kind))] },
  });
  // Ask the carriers about new parcels once the page has been sent. The timer retries if this is lost.
  if (newParcelIds.length) {
    after(async () => {
      for (const id of newParcelIds) await checkShipment(id, { force: true });
    });
  }

  revalidatePath("/purchases");
  revalidatePath("/pipeline");
  if (ticketRows.length) revalidatePath("/store");
  redirect(`/purchases/${saved.poNumber}`);
}

async function loadForChange(number: string) {
  if (!PO_RE.test(number)) return null;
  return getPurchase(number);
}

export async function cancelPurchaseAction(number: string) {
  const user = await assertUser("editor");
  const p = await loadForChange(number);
  if (!p) return;
  const cancel = p.po.status !== "cancelled";
  if (cancel && p.lines.some((l) => l.line.receivedQty > 0)) return; // the page hides the button in this case
  await db
    .update(purchaseOrder)
    .set({ status: cancel ? "cancelled" : "ordered", updatedAt: new Date() })
    .where(eq(purchaseOrder.id, p.po.id));
  if (!cancel) await refreshPoStatus(p.po.id);
  await audit(cancel ? "purchase.cancelled" : "purchase.reopened", { userId: user.id, actor: user.username, target: number });
  revalidatePath(`/purchases/${number}`);
  revalidatePath("/pipeline");
}

export async function deletePurchaseAction(number: string) {
  const user = await assertUser("owner"); // like items, only the Owner deletes
  const p = await loadForChange(number);
  if (!p) redirect("/purchases");
  if (p.items.length > 0 || p.lines.some((l) => l.line.receivedQty > 0)) {
    redirect(`/purchases/${number}?error=${encodeURIComponent("Items have been received from this order, so it can't be deleted. Cancel it instead.")}`);
  }
  await db.delete(purchaseOrder).where(eq(purchaseOrder.id, p.po.id));
  await audit("purchase.deleted", {
    userId: user.id,
    actor: user.username,
    target: number,
    detail: { seller: p.po.seller, marketplace: p.po.marketplace, lines: p.lines.length },
  });
  revalidatePath("/purchases");
  revalidatePath("/pipeline");
  redirect("/purchases");
}

export async function checkShipmentAction(number: string, shipmentId: number) {
  await assertUser("editor");
  const id = z.number().int().positive().parse(shipmentId);
  const p = await loadForChange(number);
  if (!p || !p.shipments.some((s) => s.id === id)) return;
  await checkShipment(id); // the outcome, including any error, is stored on the parcel and shown on the page
  revalidatePath(`/purchases/${number}`);
  revalidatePath("/pipeline");
}

const ManualStatus = z.enum(["in_transit", "delivered"]);

/** For parcels TIMS can't check: mark them in transit or delivered by hand. */
export async function setShipmentStatusAction(number: string, shipmentId: number, form: FormData) {
  const user = await assertUser("editor");
  const id = z.number().int().positive().parse(shipmentId);
  const status = ManualStatus.safeParse(form.get("status"));
  const p = await loadForChange(number);
  if (!status.success || !p || !p.shipments.some((s) => s.id === id)) return;
  await db
    .update(shipment)
    .set({ status: status.data, manual: true, deliveredAt: status.data === "delivered" ? new Date() : null, statusText: null, lastError: null })
    .where(eq(shipment.id, id));
  await refreshPoStatus(p.po.id);
  await audit("shipment.status_set", { userId: user.id, actor: user.username, target: number, detail: { shipment: id, status: status.data } });
  revalidatePath(`/purchases/${number}`);
  revalidatePath("/pipeline");
}

/* ───────── receiving ───────── */

export type ReceiveState = { error?: string } | undefined;

const ReceiveLine = z.object({
  lineId: z.number().int().positive(),
  count: z.number().int().min(0).max(1000),
  separate: z.boolean(),
});

/**
 * Receive some or all of an order. What each arrived unit becomes depends on its line's kind:
 * stock becomes an Item for the testing queue, a repair part an In stock Item flagged as a part,
 * a tool a Tool, and a supply nothing (only the count). Separate units or one lot each, with their
 * landed cost. Everything happens in one transaction, so a failure changes nothing.
 */
export async function receiveAction(number: string, _prev: ReceiveState, form: FormData): Promise<ReceiveState> {
  const user = await assertUser("editor");
  const p = await loadForChange(number);
  if (!p) return { error: "That order no longer exists." };
  if (p.po.status === "cancelled") return { error: "This order is cancelled. Reopen it before receiving." };

  const locationId = Number(str(form, "locationId")) || null;
  if (locationId && !(await db.query.location.findFirst({ where: eq(location.id, locationId) }))) return { error: "That location no longer exists." };

  const picks: z.infer<typeof ReceiveLine>[] = [];
  for (const { line } of p.lines) {
    const ticked = form.get(`arrived_${line.id}`) === "on";
    if (!ticked) continue;
    const parsed = ReceiveLine.safeParse({
      lineId: line.id,
      count: Number(str(form, `count_${line.id}`) || line.qty - line.receivedQty),
      separate: form.get(`separate_${line.id}`) === "on",
    });
    if (!parsed.success) return { error: `Check the count for "${line.description}".` };
    const left = line.qty - line.receivedQty;
    if (parsed.data.count > left) return { error: `Only ${left} of "${line.description}" ${left === 1 ? "is" : "are"} still to receive.` };
    if (parsed.data.count > 0) picks.push(parsed.data);
  }
  if (!picks.length) return { error: "Tick the lines that arrived." };

  const created: { id: number; tag: string; name: string; cost: number; part: boolean; ticketId: number | null }[] = [];
  const tools: { id: number; code: string }[] = [];
  let supplies = 0;
  try {
    sqlite.transaction(() => {
      // Use the latest split of shipping, fees and tax, then hand each unit its share.
      recomputeAllocationSync(p.po.id);
      for (const pick of picks) {
        const line = db.select().from(purchaseLine).where(eq(purchaseLine.id, pick.lineId)).get();
        if (!line || line.poId !== p.po.id) throw new Error("line moved");
        if (line.receivedQty + pick.count > line.qty) throw new Error("already received");
        const costs = unitLandedCosts(line, line.allocatedCents).slice(line.receivedQty, line.receivedQty + pick.count);
        const plan = planReceive(line.kind, pick.separate, costs);
        if (plan.makes === "none") supplies += pick.count;
        else if (plan.makes === "tool") {
          for (const g of plan.groups) {
            const code = nextToolCode();
            const row = db
              .insert(tool)
              .values({ code, name: line.description, quantity: g.qty, costCents: g.cost, purchaseLineId: line.id, locationId, createdBy: user.id })
              .returning({ id: tool.id })
              .get();
            tools.push({ id: row.id, code });
          }
        } else for (const g of plan.groups) {
          const part = plan.status === "in_stock";
          const tag = nextItemTag();
          const row = db
            .insert(item)
            .values({
              tag,
              name: line.description,
              categoryId: line.categoryId,
              locationId,
              // Repair parts skip the testing queue: they're stock for repair jobs.
              status: plan.status ?? "received",
              testResult: "untested",
              repairPart: part,
              quantity: g.qty,
              costCents: g.cost,
              purchaseLineId: line.id,
              createdBy: user.id,
            })
            .returning({ id: item.id, tag: item.tag })
            .get();
          created.push({ id: row.id, tag: row.tag, name: line.description, cost: g.cost, part, ticketId: line.ticketId });
        }
        db.update(purchaseLine).set({ receivedQty: line.receivedQty + pick.count }).where(eq(purchaseLine.id, line.id)).run();
      }
    })();
  } catch (err) {
    console.error("[receive] rolled back", err instanceof Error ? err.message : err);
    return { error: "Someone else changed this order while you were receiving it. Reload and try again." };
  }

  const where = `${MARKETPLACE[p.po.marketplace] ?? p.po.marketplace}${p.po.seller ? `, ${p.po.seller}` : ""}`;
  for (const c of created) {
    await logEvent(c.id, "received", `Received ${c.part ? "as a repair part " : ""}from ${p.po.number} (${where}) · landed cost ${money(c.cost)}`, user.id, { po: p.po.number });
    // A part bought for a repair: tell the ticket it's here. It shows as "Part arrived" until it's used.
    if (c.ticketId) {
      const t = await db.query.repairTicket.findFirst({ where: eq(repairTicket.id, c.ticketId), columns: { code: true } });
      if (t) {
        await logEvent(c.id, "reserved", `Bought for repair ${t.code}`, user.id);
        await db.insert(ticketEvent).values({ ticketId: c.ticketId, type: "part", message: `Part arrived: ${c.name} (${c.tag}) from ${p.po.number}`, userId: user.id });
        revalidatePath(`/store/tickets/${t.code}`);
        revalidatePath("/store");
      }
    }
  }
  await refreshPoStatus(p.po.id);
  await audit("purchase.received", { userId: user.id, actor: user.username, target: p.po.number, detail: { items: created.length, tools: tools.length, supplies } });

  revalidatePath(`/purchases/${number}`);
  revalidatePath("/purchases");
  revalidatePath("/pipeline");
  revalidatePath("/items");
  revalidatePath("/tools");
  const q = new URLSearchParams();
  if (created.length) q.set("received", created.slice(0, 200).map((c) => c.tag).join(","));
  if (tools.length) q.set("tools", tools.slice(0, 200).map((t) => t.code).join(","));
  if (supplies) q.set("supplies", String(supplies));
  redirect(`/purchases/${number}?${q.toString()}`);
}
