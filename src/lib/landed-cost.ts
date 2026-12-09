/**
 * Landed cost: split an order's shipping, fees and tax across its lines by price, then each line's
 * landed total across its units. Pure integer cents, largest-remainder rounding, so every split
 * adds up to exactly the amount being split. Ties go to the earlier line or unit.
 */

/** Split `total` cents in proportion to `weights`. All-zero weights split evenly. */
export function splitByWeight(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (!Number.isInteger(total) || total < 0) throw new Error("total must be a non-negative integer of cents");
  const w = weights.map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  const ws = sum > 0 ? w : w.map(() => 1);
  const wsum = sum > 0 ? sum : n;

  const exact = ws.map((x) => (total * x) / wsum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % n, left--) out[order[k].i] += 1;
  return out;
}

export type CostLine = { unitPriceCents: number; qty: number };

/** Each line's share of the order's extra costs (shipping + fees + tax), weighted by line total. */
export function allocateExtras(lines: CostLine[], extraCents: number): number[] {
  const weights = lines.map((l) => l.unitPriceCents * l.qty);
  // Free lines only share the cost when every line is free; then the split goes by quantity.
  return splitByWeight(extraCents, weights.some((x) => x > 0) ? weights : lines.map((l) => l.qty));
}

/** Landed cost of each unit of a line: its price plus its slice of the line's allocation. */
export function unitLandedCosts(line: CostLine, allocatedCents: number): number[] {
  if (line.qty <= 0) return [];
  return splitByWeight(line.unitPriceCents * line.qty + allocatedCents, Array(line.qty).fill(1));
}

export function orderTotals(lines: CostLine[], extra: { shippingCents: number; feesCents: number; taxCents: number }) {
  const goods = lines.reduce((s, l) => s + l.unitPriceCents * l.qty, 0);
  const extras = extra.shippingCents + extra.feesCents + extra.taxCents;
  return { goods, extras, total: goods + extras };
}
