import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, lt, ne } from "drizzle-orm";
import { db } from "@/db";
import { budgetTarget, device, expense, item, purchaseLine, purchaseOrder, repairTicket, ticketPayment } from "@/db/schema";
import { expenseRow, orderRows, paymentRow, saleRow, type Bucket, type LedgerRow } from "@/lib/budget-rules";
import { MARKETPLACE } from "@/lib/labels";

/** Every money-in and money-out row dated in [from, to), newest first. */
export async function loadLedger(from: Date, to: Date): Promise<LedgerRow[]> {
  const [sales, pays, orders, exps] = await Promise.all([
    db
      .select({ tag: item.tag, name: item.name, soldAt: item.soldAt, soldCents: item.soldCents, saleFeesCents: item.saleFeesCents, postageCents: item.postageCents, soldOn: item.soldOn })
      .from(item)
      .where(and(eq(item.status, "sold"), isNotNull(item.soldAt), isNotNull(item.soldCents), gte(item.soldAt, from), lt(item.soldAt, to))),
    db
      .select({ at: ticketPayment.at, kind: ticketPayment.kind, amountCents: ticketPayment.amountCents, ticketCode: repairTicket.code, brand: device.brand, model: device.model })
      .from(ticketPayment)
      .innerJoin(repairTicket, eq(ticketPayment.ticketId, repairTicket.id))
      .innerJoin(device, eq(repairTicket.deviceId, device.id))
      .where(and(gte(ticketPayment.at, from), lt(ticketPayment.at, to))),
    db
      .select()
      .from(purchaseOrder)
      .where(and(ne(purchaseOrder.status, "cancelled"), gte(purchaseOrder.orderedAt, from), lt(purchaseOrder.orderedAt, to))),
    db.select().from(expense).where(and(gte(expense.spentAt, from), lt(expense.spentAt, to))),
  ]);
  const lines = orders.length
    ? await db.select().from(purchaseLine).where(inArray(purchaseLine.poId, orders.map((o) => o.id))).orderBy(asc(purchaseLine.sort), asc(purchaseLine.id))
    : [];

  const rows: LedgerRow[] = [
    ...sales.map((s) => saleRow({ ...s, soldAt: s.soldAt!, soldCents: s.soldCents! }, (s.soldOn && MARKETPLACE[s.soldOn]) || "Other")),
    ...pays.map((p) => paymentRow({ ...p, device: [p.brand, p.model].filter(Boolean).join(" ") })),
    ...orders.flatMap((o) => orderRows({ ...o, lines: lines.filter((l) => l.poId === o.id) }, MARKETPLACE[o.marketplace] ?? o.marketplace)),
    ...exps.map((e) => expenseRow({ ...e, category: e.category as Bucket })),
  ];
  return rows.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** Sold items' marketplaces, for the income breakdown. */
export async function salesByMarketplace(from: Date, to: Date) {
  const rows = await db
    .select({ soldOn: item.soldOn, soldCents: item.soldCents, fees: item.saleFeesCents, postage: item.postageCents })
    .from(item)
    .where(and(eq(item.status, "sold"), isNotNull(item.soldAt), gte(item.soldAt, from), lt(item.soldAt, to)));
  const out = new Map<string, number>();
  for (const r of rows) {
    const k = r.soldOn ?? "other";
    out.set(k, (out.get(k) ?? 0) + (r.soldCents ?? 0) - (r.fees ?? 0) - (r.postage ?? 0));
  }
  return out;
}

export async function budgetTargets() {
  const rows = await db.select().from(budgetTarget);
  return new Map(rows.map((r) => [r.bucket, r.monthlyCents]));
}
