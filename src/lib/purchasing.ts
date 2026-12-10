import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, lt, ne, notInArray, or, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { contains } from "@/db/contains";
import { category, item, purchaseLine, purchaseOrder, shipment, tool, type LINE_KINDS, type PO_STATUSES } from "@/db/schema";
import { allocateExtras } from "@/lib/landed-cost";
import { carrierConfigured, trackWithCarrier } from "@/lib/carriers/client";
import type { Carrier } from "@/lib/carriers/detect";
import { TrackingError } from "@/lib/carriers/parse";
import { PO_RE } from "@/lib/inventory";
import { derivePoStatus } from "@/lib/po-status";

export { derivePoStatus };

export type PoStatus = (typeof PO_STATUSES)[number];
export type PO = typeof purchaseOrder.$inferSelect;
export type Line = typeof purchaseLine.$inferSelect;
export type Shipment = typeof shipment.$inferSelect;

/* ───────── reads ───────── */

export async function getPurchase(number: string) {
  if (!PO_RE.test(number)) return null;
  const po = await db.query.purchaseOrder.findFirst({ where: eq(purchaseOrder.number, number) });
  if (!po) return null;
  const [lines, shipments] = await Promise.all([
    db
      .select({ line: purchaseLine, art: category.art, categoryName: category.name })
      .from(purchaseLine)
      .leftJoin(category, eq(purchaseLine.categoryId, category.id))
      .where(eq(purchaseLine.poId, po.id))
      .orderBy(asc(purchaseLine.sort), asc(purchaseLine.id)),
    db.select().from(shipment).where(eq(shipment.poId, po.id)).orderBy(asc(shipment.id)),
  ]);
  const lineIds = lines.map((l) => l.line.id);
  const items = lineIds.length
    ? await db
        .select({ id: item.id, tag: item.tag, name: item.name, status: item.status, testResult: item.testResult, costCents: item.costCents, quantity: item.quantity, coverPhotoId: item.coverPhotoId, purchaseLineId: item.purchaseLineId, repairPart: item.repairPart, art: category.art })
        .from(item)
        .leftJoin(category, eq(item.categoryId, category.id))
        .where(inArray(item.purchaseLineId, lineIds))
        .orderBy(asc(item.id))
    : [];
  const tools = lineIds.length ? await db.select().from(tool).where(inArray(tool.purchaseLineId, lineIds)).orderBy(asc(tool.id)) : [];
  return { po, lines, shipments, items, tools };
}

export type PurchaseCard = Awaited<ReturnType<typeof listPurchases>>[number];

/** Orders with what a card needs: totals, counts, a picture and the most advanced parcel. */
export async function listPurchases(f: { statuses?: PoStatus[]; kinds?: (typeof LINE_KINDS)[number][]; q?: string; limit?: number } = {}) {
  const where = [];
  if (f.statuses?.length) where.push(inArray(purchaseOrder.status, f.statuses));
  if (f.kinds?.length) where.push(inArray(purchaseOrder.id, db.select({ id: purchaseLine.poId }).from(purchaseLine).where(inArray(purchaseLine.kind, f.kinds))));
  if (f.q) where.push(purchaseMatches(f.q.slice(0, 80)));
  const pos = await db
    .select()
    .from(purchaseOrder)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(purchaseOrder.orderedAt), desc(purchaseOrder.id))
    .limit(f.limit ?? 200);
  if (!pos.length) return [];
  const ids = pos.map((p) => p.id);
  const [lines, ships, covers] = await Promise.all([
    db
      .select({ poId: purchaseLine.poId, description: purchaseLine.description, kind: purchaseLine.kind, qty: purchaseLine.qty, receivedQty: purchaseLine.receivedQty, unitPriceCents: purchaseLine.unitPriceCents, art: category.art })
      .from(purchaseLine)
      .leftJoin(category, eq(purchaseLine.categoryId, category.id))
      .where(inArray(purchaseLine.poId, ids))
      .orderBy(asc(purchaseLine.sort), asc(purchaseLine.id)),
    db.select().from(shipment).where(inArray(shipment.poId, ids)),
    db
      .select({ poId: purchaseLine.poId, photo: item.coverPhotoId })
      .from(item)
      .innerJoin(purchaseLine, eq(item.purchaseLineId, purchaseLine.id))
      .where(and(inArray(purchaseLine.poId, ids), isNotNull(item.coverPhotoId)))
      .orderBy(asc(item.id)),
  ]);
  return pos.map((po) => {
    const ls = lines.filter((l) => l.poId === po.id);
    const ss = ships.filter((s) => s.poId === po.id);
    const goods = ls.reduce((s, l) => s + l.unitPriceCents * l.qty, 0);
    return {
      po,
      title: ls[0]?.description ?? "Empty order",
      more: Math.max(0, ls.length - 1),
      units: ls.reduce((s, l) => s + l.qty, 0),
      received: ls.reduce((s, l) => s + l.receivedQty, 0),
      totalCents: goods + po.shippingCents + po.feesCents + po.taxCents,
      art: ls[0]?.kind === "tool" ? "tool" : (ls[0]?.art ?? "box"),
      photo: covers.find((c) => c.poId === po.id)?.photo ?? null,
      shipment: leadShipment(ss),
      shipments: ss.length,
    };
  });
}

/** An order matches on its number, the marketplace's order number, seller, notes, any line or any tracking number. */
function purchaseMatches(q: string) {
  return or(
    contains(purchaseOrder.number, q),
    contains(purchaseOrder.orderRef, q),
    contains(purchaseOrder.seller, q),
    contains(purchaseOrder.notes, q),
    inArray(purchaseOrder.id, db.select({ id: purchaseLine.poId }).from(purchaseLine).where(contains(purchaseLine.description, q))),
    inArray(purchaseOrder.id, db.select({ id: shipment.poId }).from(shipment).where(contains(shipment.trackingNumber, q))),
  );
}

const SHIP_RANK = { unknown: 0, pre_transit: 1, in_transit: 2, exception: 3, out_for_delivery: 4, delivered: 5 } as const;

/** The parcel to show on a card: the least far along, so "delivered" means all of them. */
export function leadShipment(ss: Shipment[]) {
  return [...ss].sort((a, b) => SHIP_RANK[a.status] - SHIP_RANK[b.status])[0] ?? null;
}

/* ───────── status ───────── */

export async function refreshPoStatus(poId: number) {
  const po = await db.query.purchaseOrder.findFirst({ where: eq(purchaseOrder.id, poId) });
  if (!po) return null;
  const [lines, ships] = await Promise.all([
    db.select({ qty: purchaseLine.qty, receivedQty: purchaseLine.receivedQty }).from(purchaseLine).where(eq(purchaseLine.poId, poId)),
    db.select({ status: shipment.status }).from(shipment).where(eq(shipment.poId, poId)),
  ]);
  const next = derivePoStatus(po.status, lines, ships);
  if (next !== po.status) await db.update(purchaseOrder).set({ status: next, updatedAt: new Date() }).where(eq(purchaseOrder.id, poId));
  return next;
}

/** Re-split the order's shipping, fees and tax across its lines. Synchronous so it can run inside a transaction. */
export function recomputeAllocationSync(poId: number) {
  const po = db.select().from(purchaseOrder).where(eq(purchaseOrder.id, poId)).get();
  if (!po) return;
  const lines = db.select().from(purchaseLine).where(eq(purchaseLine.poId, poId)).orderBy(asc(purchaseLine.sort), asc(purchaseLine.id)).all();
  const shares = allocateExtras(lines, po.shippingCents + po.feesCents + po.taxCents);
  lines.forEach((l, i) => {
    if (l.allocatedCents !== shares[i]) db.update(purchaseLine).set({ allocatedCents: shares[i] }).where(eq(purchaseLine.id, l.id)).run();
  });
}

/* ───────── tracking ───────── */

const MIN_RECHECK_MS = 2 * 60 * 1000;

export type CheckOutcome = { ok: true; status: Shipment["status"] } | { ok: false; error: string };

/** Ask the carrier about one parcel and store the answer. Errors are stored too, and never thrown. */
export async function checkShipment(id: number, opts: { force?: boolean } = {}): Promise<CheckOutcome> {
  const s = await db.query.shipment.findFirst({ where: eq(shipment.id, id) });
  if (!s) return { ok: false, error: "That parcel no longer exists." };
  if (!carrierConfigured(s.carrier as Carrier)) return { ok: false, error: "No API keys for this carrier, so TIMS can't check it. Use the carrier's page." };
  if (!opts.force && s.lastCheckedAt && Date.now() - s.lastCheckedAt.getTime() < MIN_RECHECK_MS) {
    return { ok: false, error: "Checked a moment ago. Try again in a couple of minutes." };
  }
  try {
    const r = await trackWithCarrier(s.carrier as Carrier, s.trackingNumber);
    await db
      .update(shipment)
      .set({
        status: r.status,
        statusText: r.statusText,
        eta: r.eta,
        deliveredAt: r.deliveredAt,
        events: JSON.stringify(r.events),
        lastCheckedAt: new Date(),
        lastError: null,
        manual: false,
      })
      .where(eq(shipment.id, id));
    await refreshPoStatus(s.poId);
    return { ok: true, status: r.status };
  } catch (err) {
    const message = err instanceof TrackingError ? err.message : "Tracking check failed.";
    if (!(err instanceof TrackingError)) console.error("[tracking] unexpected error", err instanceof Error ? err.message : err);
    await db.update(shipment).set({ lastCheckedAt: new Date(), lastError: message }).where(eq(shipment.id, id));
    return { ok: false, error: message };
  }
}

/** Parcels the timer should check now: not delivered, not set by hand, on an open order, not checked recently. */
export async function dueShipments(everyMs: number) {
  const cutoff = new Date(Date.now() - everyMs + 60_000);
  return db
    .select({ id: shipment.id, carrier: shipment.carrier })
    .from(shipment)
    .innerJoin(purchaseOrder, eq(shipment.poId, purchaseOrder.id))
    .where(
      and(
        ne(shipment.status, "delivered"),
        eq(shipment.manual, false),
        notInArray(purchaseOrder.status, ["received", "cancelled"]),
        or(isNull(shipment.lastCheckedAt), lt(shipment.lastCheckedAt, cutoff)),
      ),
    )
    .orderBy(sql`${shipment.lastCheckedAt} is not null`, asc(shipment.lastCheckedAt))
    .limit(100);
}

export function parseEvents(json: string | null): { at: string | null; text: string; place: string | null }[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.slice(0, 30) : [];
  } catch {
    return [];
  }
}

/** The order an item was received from, for the "Bought on PO-…" link on its page. */
export async function purchaseOfLine(lineId: number) {
  const row = await db
    .select({ number: purchaseOrder.number, marketplace: purchaseOrder.marketplace, seller: purchaseOrder.seller, orderedAt: purchaseOrder.orderedAt })
    .from(purchaseLine)
    .innerJoin(purchaseOrder, eq(purchaseLine.poId, purchaseOrder.id))
    .where(eq(purchaseLine.id, lineId))
    .get();
  return row ?? null;
}
