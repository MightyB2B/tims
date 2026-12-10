import "server-only";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { category, customer, device, purchaseLine, purchaseOrder, repairTicket, shipment, ticketPart, ticketPayment } from "@/db/schema";
import { env } from "@/lib/env";
import { ticketTotals, type TicketStatus } from "@/lib/repairs";
import { deriveStatusToken, firstName, hashStatusToken, linkWorks, newStatusNonce, partStage, STATUS_TOKEN_RE } from "@/lib/status-link-rules";
import { shopSettings } from "@/lib/storefront";

/**
 * The ticket's status page link, made the first time it's needed. If the stored hash no longer matches
 * (the server secret changed), a new link is made; slips printed before then stop working.
 */
export async function statusLinkFor(t: { id: number; statusNonce: string | null; statusTokenHash: string | null }) {
  if (t.statusNonce) {
    const token = deriveStatusToken(env.secret, t.statusNonce);
    if (hashStatusToken(token) === t.statusTokenHash) return `${env.baseURL}/r/${token}`;
  }
  return `${env.baseURL}/r/${await resetStatusLink(t.id)}`;
}

/** A new link for the ticket. Printed slips with the old one stop working. Returns the token. */
export async function resetStatusLink(ticketId: number) {
  const nonce = newStatusNonce();
  const token = deriveStatusToken(env.secret, nonce);
  await db.update(repairTicket).set({ statusNonce: nonce, statusTokenHash: hashStatusToken(token) }).where(eq(repairTicket.id, ticketId));
  return token;
}

/** The ticket a token belongs to, for staff scanning a receipt. Null for anything else. */
export async function ticketCodeForToken(token: string) {
  if (!STATUS_TOKEN_RE.test(token)) return null;
  const t = await db.query.repairTicket.findFirst({ where: eq(repairTicket.statusTokenHash, hashStatusToken(token)), columns: { code: true } });
  return t?.code ?? null;
}

/**
 * Everything the public status page shows, or null when the token is malformed, unknown, expired, or its
 * customer was deleted. All of those look the same to the visitor.
 */
export async function publicStatus(token: string, now = new Date()) {
  if (!STATUS_TOKEN_RE.test(token)) return null;
  const t = await db.query.repairTicket.findFirst({ where: eq(repairTicket.statusTokenHash, hashStatusToken(token)) });
  if (!t || !linkWorks(t, now)) return null;
  const [c, d, parts, payments, lines, shop] = await Promise.all([
    db.query.customer.findFirst({ where: eq(customer.id, t.customerId), columns: { name: true, anonymizedAt: true } }),
    db.query.device.findFirst({ where: eq(device.id, t.deviceId), columns: { kind: true, brand: true, model: true, color: true } }),
    db.select({ description: ticketPart.description, costCents: ticketPart.costCents, priceCents: ticketPart.priceCents }).from(ticketPart).where(eq(ticketPart.ticketId, t.id)).orderBy(asc(ticketPart.createdAt)),
    db.select({ kind: ticketPayment.kind, amountCents: ticketPayment.amountCents }).from(ticketPayment).where(eq(ticketPayment.ticketId, t.id)),
    db
      .select({ id: purchaseLine.id, poId: purchaseLine.poId, description: purchaseLine.description, qty: purchaseLine.qty, receivedQty: purchaseLine.receivedQty, poStatus: purchaseOrder.status, orderedAt: purchaseOrder.orderedAt, art: category.art })
      .from(purchaseLine)
      .innerJoin(purchaseOrder, eq(purchaseLine.poId, purchaseOrder.id))
      .leftJoin(category, eq(purchaseLine.categoryId, category.id))
      .where(and(eq(purchaseLine.ticketId, t.id), ne(purchaseOrder.status, "cancelled")))
      .orderBy(asc(purchaseOrder.orderedAt)),
    shopSettings(),
  ]);
  if (!c || !d || c.anonymizedAt) return null;
  const parcels = lines.length ? await db.select({ poId: shipment.poId, status: shipment.status, eta: shipment.eta }).from(shipment).where(inArray(shipment.poId, [...new Set(lines.map((l) => l.poId))])) : [];
  const money = ticketTotals({ labourCents: t.labourCents, parts, payments });
  return {
    code: t.code,
    status: t.status as TicketStatus,
    name: firstName(c.name),
    device: d,
    checkedInAt: t.createdAt,
    promisedAt: t.promisedAt,
    readyAt: t.readyAt,
    closedAt: t.closedAt,
    warrantyDays: t.warrantyDays,
    estimateCents: t.estimateCents,
    money: { chargeCents: money.chargeCents, paidCents: money.paidCents, balanceCents: money.balanceCents },
    fitted: parts.map((p) => p.description),
    ordered: lines.map((l) => ({ description: l.description, orderedAt: l.orderedAt, art: l.art, ...partStage(l, l.poStatus, parcels.filter((p) => p.poId === l.poId)) })),
    shop: { name: shop["shop.name"], phone: shop["shop.phone"], email: shop["shop.email"], address: shop["shop.address"] },
  };
}
