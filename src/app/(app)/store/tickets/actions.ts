"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, sqlite } from "@/db";
import { customer, device, event, item, PAYMENT_KINDS, PAYMENT_METHODS, photo, repairTicket, ticketEvent, ticketPart, ticketPayment, TICKET_STATUSES } from "@/db/schema";
import { audit } from "@/lib/audit";
import { nextTicketCode, TICKET_RE } from "@/lib/inventory";
import { money, parseMoney, PAYMENT_KIND, TICKET_STATUS } from "@/lib/labels";
import { deletePhotoFiles, PhotoError, savePhoto } from "@/lib/photos";
import { canMove, ticketTotals, type TicketStatus } from "@/lib/repairs";
import { assertUser } from "@/lib/session";
import { resetStatusLink } from "@/lib/status-link";

export type FormState = { error?: string; fields?: Record<string, string> } | undefined;

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};
function fieldsOf(form: FormData) {
  const fields: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string" && !k.startsWith("$")) fields[k] = v;
  return fields;
}
const opt = (max: number) =>
  z
    .string()
    .max(max, `Keep it under ${max} characters.`)
    .transform((s) => s.trim() || null);

function logTicket(ticketId: number, type: string, message: string, userId: string | null) {
  db.insert(ticketEvent).values({ ticketId, type, message, userId }).run();
}

async function loadTicket(code: string) {
  return TICKET_RE.test(code) ? ((await db.query.repairTicket.findFirst({ where: eq(repairTicket.code, code) })) ?? null) : null;
}

/** Optional money: blank is null, anything else must parse. */
function optMoney(raw: string): { ok: true; cents: number | null } | { ok: false } {
  if (!raw.trim()) return { ok: true, cents: null };
  const c = parseMoney(raw);
  return c === null ? { ok: false } : { ok: true, cents: c };
}

function optDate(raw: string): { ok: true; at: Date | null } | { ok: false } {
  if (!raw) return { ok: true, at: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { ok: false };
  const d = new Date(`${raw}T17:00:00`);
  return Number.isNaN(d.getTime()) ? { ok: false } : { ok: true, at: d };
}

/* ───────── intake ───────── */

const Intake = z.object({
  issue: z.string().trim().min(3, "Say what's wrong with it, in the customer's words.").max(2000),
  condition: opt(2000),
  accessories: opt(300),
  warrantyDays: z.coerce.number().int().min(0).max(3650),
  method: z.enum(PAYMENT_METHODS),
});

/** Check a device in: creates the ticket, takes any deposit, saves intake photos, then opens the receipt to print. */
export async function createTicketAction(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const fields = fieldsOf(form);
  const deviceId = Number(str(form, "deviceId"));
  const d = Number.isInteger(deviceId) && deviceId > 0 ? await db.query.device.findFirst({ where: eq(device.id, deviceId) }) : undefined;
  const c = d ? await db.query.customer.findFirst({ where: eq(customer.id, d.customerId) }) : undefined;
  if (!d || !c || c.anonymizedAt) return { error: "That device or customer no longer exists.", fields };

  const parsed = Intake.safeParse({ issue: str(form, "issue"), condition: str(form, "condition"), accessories: str(form, "accessories"), warrantyDays: str(form, "warrantyDays") || "30", method: str(form, "method") || "card" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form.", fields };
  const estimate = optMoney(str(form, "estimate"));
  if (!estimate.ok) return { error: "The estimate should look like 89.00.", fields };
  const deposit = optMoney(str(form, "deposit"));
  if (!deposit.ok) return { error: "The deposit should look like 20.00.", fields };
  const promised = optDate(str(form, "promisedAt"));
  if (!promised.ok) return { error: "Pick a promised date, or leave it blank.", fields };
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photos.length > 12) return { error: "Add up to 12 photos at a time.", fields };

  const created = sqlite.transaction(() => {
    const code = nextTicketCode();
    const { id } = db
      .insert(repairTicket)
      .values({
        code,
        customerId: c.id,
        deviceId: d.id,
        issue: parsed.data.issue,
        condition: parsed.data.condition,
        accessories: parsed.data.accessories,
        customerUnlocks: form.get("customerUnlocks") === "on",
        estimateCents: estimate.cents,
        promisedAt: promised.at,
        warrantyDays: parsed.data.warrantyDays,
        createdBy: user.id,
      })
      .returning({ id: repairTicket.id })
      .get();
    logTicket(id, "created", "Checked in", user.id);
    if (deposit.cents && deposit.cents > 0) {
      db.insert(ticketPayment).values({ ticketId: id, kind: "deposit", method: parsed.data.method, amountCents: deposit.cents, userId: user.id }).run();
      logTicket(id, "payment", `Deposit ${money(deposit.cents)} taken`, user.id);
    }
    return { id, code };
  })();

  let photoError: string | null = null;
  for (const f of photos) {
    try {
      await savePhoto(f, { ticketId: created.id }, user.id);
    } catch (err) {
      photoError = err instanceof PhotoError ? err.message : "A photo couldn't be saved.";
      break;
    }
  }
  await audit("ticket.created", { userId: user.id, actor: user.username, target: created.code, detail: { customer: c.code, deposit: deposit.cents ?? 0 } });
  revalidatePath("/store");
  redirect(`/store/tickets/${created.code}${photoError ? `?photoError=${encodeURIComponent(photoError)}` : "/receipt?new=1"}`);
}

/* ───────── status ───────── */

/** A new status page link. The QR code on receipts already printed stops working; reprint the receipt. */
export async function resetStatusLinkAction(code: string) {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return;
  await resetStatusLink(t.id);
  logTicket(t.id, "link", "Status page link reset. Older receipts no longer open it", user.id);
  await audit("ticket.status_link_reset", { userId: user.id, actor: user.username, target: t.code });
  revalidatePath(`/store/tickets/${t.code}`);
}

export async function setTicketStatusAction(code: string, form: FormData) {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  const to = z.enum(TICKET_STATUSES).safeParse(form.get("status"));
  if (!t || !to.success || !canMove(t.status as TicketStatus, to.data)) return;
  const now = new Date();
  const closes = ["collected", "unrepairable", "cancelled"].includes(to.data);
  sqlite.transaction(() => {
    db.update(repairTicket)
      .set({
        status: to.data,
        updatedAt: now,
        readyAt: to.data === "ready" ? now : t.readyAt,
        closedAt: to.data === "collected" || to.data === "cancelled" ? now : closes ? t.closedAt : null,
      })
      .where(eq(repairTicket.id, t.id))
      .run();
    logTicket(t.id, "status", `${TICKET_STATUS[t.status]?.label} → ${TICKET_STATUS[to.data]?.label}`, user.id);
  })();
  await audit("ticket.status", { userId: user.id, actor: user.username, target: code, detail: { from: t.status, to: to.data } });
  revalidatePath(`/store/tickets/${code}`);
  revalidatePath("/store");
}

/* ───────── details and charges ───────── */

const Details = z.object({
  issue: z.string().trim().min(3, "Say what's wrong with it.").max(2000),
  condition: opt(2000),
  accessories: opt(300),
  resolution: opt(4000),
  warrantyDays: z.coerce.number().int().min(0).max(3650),
});

export async function updateTicketAction(code: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return { error: "That ticket no longer exists." };
  const fields = fieldsOf(form);
  const parsed = Details.safeParse({ issue: str(form, "issue"), condition: str(form, "condition"), accessories: str(form, "accessories"), resolution: str(form, "resolution"), warrantyDays: str(form, "warrantyDays") || "0" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form.", fields };
  const estimate = optMoney(str(form, "estimate"));
  if (!estimate.ok) return { error: "The estimate should look like 89.00.", fields };
  const labour = optMoney(str(form, "labour"));
  if (!labour.ok) return { error: "Labour should look like 60.00.", fields };
  const promised = optDate(str(form, "promisedAt"));
  if (!promised.ok) return { error: "Pick a promised date, or leave it blank.", fields };

  const changes: string[] = [];
  if ((t.estimateCents ?? null) !== estimate.cents) changes.push(`Estimate ${estimate.cents === null ? "cleared" : money(estimate.cents)}`);
  if (t.labourCents !== (labour.cents ?? 0)) changes.push(`Labour ${money(labour.cents ?? 0)}`);
  if ((t.promisedAt?.getTime() ?? null) !== (promised.at?.getTime() ?? null)) changes.push(promised.at ? `Promised for ${promised.at.toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "Promised date cleared");
  if (t.issue !== parsed.data.issue || t.condition !== parsed.data.condition || t.accessories !== parsed.data.accessories) changes.push("Intake details edited");
  if (t.resolution !== parsed.data.resolution) changes.push("Repair notes updated");
  if (t.warrantyDays !== parsed.data.warrantyDays) changes.push(`Warranty ${parsed.data.warrantyDays} days`);

  sqlite.transaction(() => {
    db.update(repairTicket)
      .set({ ...parsed.data, estimateCents: estimate.cents, labourCents: labour.cents ?? 0, promisedAt: promised.at, updatedAt: new Date() })
      .where(eq(repairTicket.id, t.id))
      .run();
    if (changes.length) logTicket(t.id, "edited", changes.join(" · "), user.id);
  })();
  await audit("ticket.updated", { userId: user.id, actor: user.username, target: code });
  revalidatePath(`/store/tickets/${code}`);
  redirect(`/store/tickets/${code}`);
}

export async function addTicketNoteAction(code: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return { error: "That ticket no longer exists." };
  const note = str(form, "note").trim();
  if (!note) return { error: "Write a note first." };
  if (note.length > 2000) return { error: "Keep notes under 2000 characters.", fields: { note } };
  logTicket(t.id, "note", note, user.id);
  revalidatePath(`/store/tickets/${code}`);
  return undefined;
}

/* ───────── parts ───────── */

/**
 * Use an In stock item on this job. The item becomes "Used in repair" and leaves stock;
 * its cost moves to the ticket, and the price charged is what the customer pays for it.
 */
export async function addStockPartAction(code: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return { error: "That ticket no longer exists." };
  const itemId = Number(str(form, "itemId"));
  const price = parseMoney(str(form, "price") || "0");
  if (price === null) return { error: "The price should look like 35.00.", fields: fieldsOf(form) };
  const it = Number.isInteger(itemId) && itemId > 0 ? await db.query.item.findFirst({ where: eq(item.id, itemId) }) : undefined;
  if (!it) return { error: "That part no longer exists." };
  if (it.status !== "in_stock") return { error: `${it.tag} isn't in stock any more.` };
  sqlite.transaction(() => {
    db.insert(ticketPart).values({ ticketId: t.id, itemId: it.id, description: it.name, costCents: it.costCents, priceCents: price }).run();
    db.update(item).set({ status: "used", updatedAt: new Date() }).where(eq(item.id, it.id)).run();
    db.insert(event).values({ itemId: it.id, type: "status", message: `Used in repair ${t.code}`, userId: user.id }).run();
    db.update(repairTicket).set({ updatedAt: new Date() }).where(eq(repairTicket.id, t.id)).run();
    logTicket(t.id, "part", `Part used: ${it.name} (${it.tag}), charged ${money(price)}`, user.id);
  })();
  await audit("ticket.part_added", { userId: user.id, actor: user.username, target: code, detail: { item: it.tag, price } });
  revalidatePath(`/store/tickets/${code}`);
  revalidatePath(`/items/${it.tag}`);
  return undefined;
}

/** A part that isn't tracked in stock, such as a screen protector or a part the customer brought. */
export async function addOtherPartAction(code: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return { error: "That ticket no longer exists." };
  const fields = fieldsOf(form);
  const description = str(form, "description").trim();
  if (!description || description.length > 120) return { error: "Describe the part in up to 120 characters.", fields };
  const cost = parseMoney(str(form, "cost") || "0");
  const price = parseMoney(str(form, "price") || "0");
  if (cost === null || price === null) return { error: "Amounts should look like 12.50.", fields };
  sqlite.transaction(() => {
    db.insert(ticketPart).values({ ticketId: t.id, description, costCents: cost, priceCents: price }).run();
    logTicket(t.id, "part", `Part added: ${description}, charged ${money(price)}`, user.id);
  })();
  await audit("ticket.part_added", { userId: user.id, actor: user.username, target: code, detail: { description, price } });
  revalidatePath(`/store/tickets/${code}`);
  return undefined;
}

/** Take a part off the job. A stock item goes back to In stock. */
export async function removePartAction(code: string, partId: number) {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return;
  const p = await db.query.ticketPart.findFirst({ where: and(eq(ticketPart.id, partId), eq(ticketPart.ticketId, t.id)) });
  if (!p) return;
  const it = p.itemId ? await db.query.item.findFirst({ where: eq(item.id, p.itemId) }) : undefined;
  sqlite.transaction(() => {
    db.delete(ticketPart).where(eq(ticketPart.id, p.id)).run();
    if (it && it.status === "used") {
      db.update(item).set({ status: "in_stock", updatedAt: new Date() }).where(eq(item.id, it.id)).run();
      db.insert(event).values({ itemId: it.id, type: "status", message: `Taken off repair ${t.code}, back in stock`, userId: user.id }).run();
    }
    logTicket(t.id, "part", `Part removed: ${p.description}`, user.id);
  })();
  await audit("ticket.part_removed", { userId: user.id, actor: user.username, target: code, detail: { description: p.description, item: it?.tag ?? null } });
  revalidatePath(`/store/tickets/${code}`);
  if (it) revalidatePath(`/items/${it.tag}`);
}

/* ───────── payments ───────── */

export async function addPaymentAction(code: string, _prev: FormState, form: FormData): Promise<FormState> {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return { error: "That ticket no longer exists." };
  const fields = fieldsOf(form);
  const kind = z.enum(PAYMENT_KINDS).safeParse(str(form, "kind"));
  const method = z.enum(PAYMENT_METHODS).safeParse(str(form, "method"));
  const amount = parseMoney(str(form, "amount"));
  if (!kind.success || !method.success) return { error: "Pick the kind of payment and how it was paid.", fields };
  if (amount === null || amount <= 0) return { error: "The amount should look like 40.00.", fields };
  if (amount > 10_000_000) return { error: "That amount is too large.", fields };
  if (kind.data === "refund") {
    const [parts, pays] = await Promise.all([
      db.select({ costCents: ticketPart.costCents, priceCents: ticketPart.priceCents }).from(ticketPart).where(eq(ticketPart.ticketId, t.id)),
      db.select({ kind: ticketPayment.kind, amountCents: ticketPayment.amountCents }).from(ticketPayment).where(eq(ticketPayment.ticketId, t.id)),
    ]);
    const paid = ticketTotals({ labourCents: t.labourCents, parts, payments: pays }).paidCents;
    if (amount > paid) return { error: `You can refund up to ${money(paid)}, what's been paid so far.`, fields };
  }
  sqlite.transaction(() => {
    db.insert(ticketPayment).values({ ticketId: t.id, kind: kind.data, method: method.data, amountCents: amount, userId: user.id }).run();
    db.update(repairTicket).set({ updatedAt: new Date() }).where(eq(repairTicket.id, t.id)).run();
    logTicket(t.id, "payment", `${PAYMENT_KIND[kind.data]} ${money(amount)} (${method.data})`, user.id);
  })();
  await audit(kind.data === "refund" ? "ticket.refund" : "ticket.payment", { userId: user.id, actor: user.username, target: code, detail: { kind: kind.data, method: method.data, amount } });
  revalidatePath(`/store/tickets/${code}`);
  return undefined;
}

/* ───────── intake photos ───────── */

export async function addTicketPhotosAction(code: string, _prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string } | undefined> {
  const user = await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return { error: "That ticket no longer exists." };
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one photo." };
  if (files.length > 12) return { error: "Add up to 12 photos at a time." };
  try {
    for (const f of files) await savePhoto(f, { ticketId: t.id }, user.id);
  } catch (err) {
    return { error: err instanceof PhotoError ? err.message : "A photo couldn't be saved." };
  } finally {
    revalidatePath(`/store/tickets/${code}`);
  }
  return undefined;
}

export async function deleteTicketPhotoAction(code: string, photoId: string) {
  await assertUser("editor");
  const t = await loadTicket(code);
  if (!t) return;
  const p = await db.query.photo.findFirst({ where: and(eq(photo.id, photoId), eq(photo.ticketId, t.id)) });
  if (!p) return;
  await db.delete(photo).where(eq(photo.id, p.id));
  await deletePhotoFiles(p.id);
  revalidatePath(`/store/tickets/${code}`);
}

