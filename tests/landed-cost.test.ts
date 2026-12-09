import { test } from "node:test";
import assert from "node:assert/strict";
import { allocateExtras, orderTotals, splitByWeight, unitLandedCosts } from "../src/lib/landed-cost";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

test("splits exactly, with the leftover cents going to the largest remainders", () => {
  assert.deepEqual(splitByWeight(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(splitByWeight(1000, [3000, 1000]), [750, 250]);
  assert.deepEqual(splitByWeight(1, [1, 1]), [1, 0]); // ties go to the earlier line
});

test("every split adds up to the amount being split", () => {
  for (let seed = 1; seed < 400; seed++) {
    const n = (seed % 7) + 1;
    const weights = Array.from({ length: n }, (_, i) => ((seed * (i + 3)) % 9973) * (i % 3 === 0 ? 0 : 1));
    const total = (seed * 7919) % 50000;
    const out = splitByWeight(total, weights);
    assert.equal(sum(out), total);
    assert.ok(out.every((x) => Number.isInteger(x) && x >= 0));
  }
});

test("all-zero weights split evenly", () => {
  assert.deepEqual(splitByWeight(10, [0, 0, 0]), [4, 3, 3]);
  assert.deepEqual(splitByWeight(0, [5, 5]), [0, 0]);
  assert.deepEqual(splitByWeight(5, []), []);
});

test("rejects fractional or negative totals", () => {
  assert.throws(() => splitByWeight(1.5, [1]));
  assert.throws(() => splitByWeight(-1, [1]));
});

test("shipping, fees and tax follow the price of each line", () => {
  // A $60 Wii and two $10 controllers, with $12.40 of shipping, fees and tax.
  const lines = [
    { unitPriceCents: 6000, qty: 1 },
    { unitPriceCents: 1000, qty: 2 },
  ];
  const shares = allocateExtras(lines, 1240);
  assert.deepEqual(shares, [930, 310]);
  assert.deepEqual(unitLandedCosts(lines[0], shares[0]), [6930]);
  assert.deepEqual(unitLandedCosts(lines[1], shares[1]), [1155, 1155]);
  const t = orderTotals(lines, { shippingCents: 899, feesCents: 241, taxCents: 100 });
  assert.equal(t.total, 9240);
  assert.equal(6930 + 1155 + 1155, t.total);
});

test("free lines get a share only when every line is free", () => {
  assert.deepEqual(allocateExtras([{ unitPriceCents: 0, qty: 1 }, { unitPriceCents: 500, qty: 1 }], 100), [0, 100]);
  assert.deepEqual(allocateExtras([{ unitPriceCents: 0, qty: 1 }, { unitPriceCents: 0, qty: 3 }], 100), [25, 75]);
});

test("unit costs add up to the line's landed total", () => {
  const units = unitLandedCosts({ unitPriceCents: 333, qty: 7 }, 101);
  assert.equal(units.length, 7);
  assert.equal(sum(units), 333 * 7 + 101);
  assert.ok(Math.max(...units) - Math.min(...units) <= 1);
  assert.deepEqual(unitLandedCosts({ unitPriceCents: 100, qty: 0 }, 0), []);
});
