/**
 * Pure Budget rules: turning sales, repair payments, purchase orders and expenses into ledger rows
 * on a cash basis, then summing them by period, month, bucket and source. No database, so unit tested.
 */
import { allocateExtras } from "./landed-cost";

export type Bucket = "stock" | "part" | "tool" | "supply" | "rent" | "software" | "shipping" | "fees" | "other";
export type Source = "resale" | "repair";

export type LedgerRow = {
  at: Date;
  dir: "in" | "out";
  /** Money in: where it came from. Money out: which spending bucket. */
  group: Source | Bucket;
  /** Signed: refunds are negative money in. */
  amountCents: number;
  title: string;
  sub: string;
  href: string;
  /** For the ledger's text filter. */
  ref: string;
};

/* ───────── rows from each source ───────── */

export function saleRow(i: { tag: string; name: string; soldAt: Date; soldCents: number; saleFeesCents: number | null; postageCents: number | null; soldOn: string | null }, marketplace: string): LedgerRow {
  return {
    at: i.soldAt,
    dir: "in",
    group: "resale",
    amountCents: i.soldCents - (i.saleFeesCents ?? 0) - (i.postageCents ?? 0),
    title: i.name,
    sub: `Sold on ${marketplace}`,
    href: `/items/${i.tag}`,
    ref: i.tag,
  };
}

export function paymentRow(p: { at: Date; kind: "deposit" | "payment" | "refund"; amountCents: number; ticketCode: string; device: string }): LedgerRow {
  return {
    at: p.at,
    dir: "in",
    group: "repair",
    amountCents: p.kind === "refund" ? -p.amountCents : p.amountCents,
    title: p.device,
    sub: p.kind === "refund" ? "Repair refund" : p.kind === "deposit" ? "Repair deposit" : "Repair payment",
    href: `/store/tickets/${p.ticketCode}`,
    ref: p.ticketCode,
  };
}

export type OrderForBudget = {
  number: string;
  status: string;
  orderedAt: Date;
  seller: string | null;
  marketplace: string;
  shippingCents: number;
  feesCents: number;
  taxCents: number;
  lines: { description: string; kind: "stock" | "part" | "tool" | "supply"; qty: number; unitPriceCents: number }[];
};

/**
 * One row per line kind on an order, dated the order date. Each line carries its share of shipping,
 * fees and tax (split by price, like landed cost), so the rows add up to the order total exactly.
 * Cancelled orders are left out.
 */
export function orderRows(o: OrderForBudget, marketplaceLabel: string): LedgerRow[] {
  if (o.status === "cancelled" || o.lines.length === 0) return [];
  const shares = allocateExtras(o.lines, o.shippingCents + o.feesCents + o.taxCents);
  const byKind = new Map<string, { cents: number; lines: string[] }>();
  o.lines.forEach((l, i) => {
    const k = byKind.get(l.kind) ?? { cents: 0, lines: [] };
    k.cents += l.qty * l.unitPriceCents + shares[i];
    k.lines.push(l.description);
    byKind.set(l.kind, k);
  });
  return [...byKind.entries()].map(([kind, v]) => ({
    at: o.orderedAt,
    dir: "out" as const,
    group: kind as Bucket,
    amountCents: v.cents,
    title: v.lines[0] + (v.lines.length > 1 ? ` +${v.lines.length - 1} more` : ""),
    sub: [o.number, marketplaceLabel, o.seller].filter(Boolean).join(" · "),
    href: `/purchases/${o.number}`,
    ref: o.number,
  }));
}

export function expenseRow(e: { id: number; spentAt: Date; vendor: string; description: string | null; category: Bucket; amountCents: number }): LedgerRow {
  return {
    at: e.spentAt,
    dir: "out",
    group: e.category,
    amountCents: e.amountCents,
    title: e.vendor,
    sub: e.description ?? "Expense",
    href: `/budget/expenses/${e.id}`,
    ref: `Expense ${e.id}`,
  };
}

/** Rows for a ledger filter: "in", "out", a source or a bucket; then the text, matched on title, detail and code. */
export function filterRows(rows: LedgerRow[], kind: string | undefined, q: string | undefined) {
  const t = q?.toLowerCase();
  return rows.filter((r) => (!kind || r.dir === kind || r.group === kind) && (!t || `${r.title} ${r.sub} ${r.ref}`.toLowerCase().includes(t)));
}

/* ───────── periods ───────── */

export const PERIODS = ["month", "last", "quarter", "year", "custom"] as const;
export type Period = (typeof PERIODS)[number];

/** [from, to) for a period, in the server's local time. Custom takes YYYY-MM-DD dates, inclusive of `to`. */
export function periodRange(p: Period, now: Date, custom?: { from?: string; to?: string }): { from: Date; to: Date } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (p === "last") return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1) };
  if (p === "quarter") {
    const q = Math.floor(m / 3) * 3;
    return { from: new Date(y, q, 1), to: new Date(y, q + 3, 1) };
  }
  if (p === "year") return { from: new Date(y, 0, 1), to: new Date(y + 1, 0, 1) };
  if (p === "custom") {
    const day = (s: string | undefined) => {
      const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
      return t ? new Date(Number(t[1]), Number(t[2]) - 1, Number(t[3])) : null;
    };
    const f = day(custom?.from) ?? new Date(y, m, 1);
    const t0 = day(custom?.to);
    const t = t0 ? new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + 1) : new Date(y, m + 1, 1);
    return f < t ? { from: f, to: t } : { from: t0 ?? f, to: new Date(f.getFullYear(), f.getMonth(), f.getDate() + 1) };
  }
  return { from: new Date(y, m, 1), to: new Date(y, m + 1, 1) };
}

export const inRange = (r: LedgerRow, from: Date, to: Date) => r.at >= from && r.at < to;

/* ───────── sums ───────── */

export function summarize(rows: LedgerRow[]) {
  let inCents = 0;
  let outCents = 0;
  const byGroup = new Map<string, number>();
  for (const r of rows) {
    if (r.dir === "in") inCents += r.amountCents;
    else outCents += r.amountCents;
    byGroup.set(r.group, (byGroup.get(r.group) ?? 0) + r.amountCents);
  }
  return { inCents, outCents, netCents: inCents - outCents, byGroup };
}

/** Money in and out for each of the 12 months ending with the one `now` is in, oldest first. */
export function lastTwelveMonths(rows: LedgerRow[], now: Date) {
  const months = Array.from({ length: 12 }, (_, i) => {
    const from = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
    return { from, to: new Date(from.getFullYear(), from.getMonth() + 1, 1), inCents: 0, outCents: 0 };
  });
  for (const r of rows) {
    const mo = months.find((x) => r.at >= x.from && r.at < x.to);
    if (!mo) continue;
    if (r.dir === "in") mo.inCents += r.amountCents;
    else mo.outCents += r.amountCents;
  }
  return months;
}

/** A monthly limit's colour: green under 80%, amber from 80%, red when over. */
export function limitTone(spentCents: number, limitCents: number): "ok" | "tst" | "bad" {
  if (limitCents <= 0) return "ok";
  if (spentCents > limitCents) return "bad";
  return spentCents >= limitCents * 0.8 ? "tst" : "ok";
}
