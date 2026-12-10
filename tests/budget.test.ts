import { test } from "node:test";
import assert from "node:assert/strict";
import { expenseRow, inRange, lastTwelveMonths, limitTone, orderRows, paymentRow, periodRange, saleRow, summarize, type OrderForBudget } from "../src/lib/budget-rules";

const order = (o: Partial<OrderForBudget> = {}): OrderForBudget => ({
  number: "PO-0001",
  status: "received",
  orderedAt: new Date(2026, 11, 3),
  seller: null,
  marketplace: "amazon",
  shippingCents: 600,
  feesCents: 0,
  taxCents: 450,
  lines: [
    { description: "PS2", kind: "stock", qty: 1, unitPriceCents: 3000 },
    { description: "Pinecil", kind: "tool", qty: 2, unitPriceCents: 2500 },
    { description: "Solder", kind: "supply", qty: 1, unitPriceCents: 900 },
    { description: "Laser", kind: "part", qty: 1, unitPriceCents: 1200 },
  ],
  ...o,
});

test("shipping and tax land on each line kind, and the rows add up to the order total", () => {
  const rows = orderRows(order(), "Amazon");
  assert.equal(rows.length, 4);
  assert.equal(rows.reduce((s, r) => s + r.amountCents, 0), 10100 + 1050);
  const tool = rows.find((r) => r.group === "tool")!;
  assert.ok(tool.amountCents > 5000 && tool.amountCents < 5000 + 1050); // its price plus a share
  // Two lines of one kind become one row.
  const two = orderRows(order({ lines: [{ description: "A", kind: "stock", qty: 1, unitPriceCents: 100 }, { description: "B", kind: "stock", qty: 3, unitPriceCents: 333 }] }), "Amazon");
  assert.equal(two.length, 1);
  assert.equal(two[0].amountCents, 100 + 999 + 1050);
  assert.equal(two[0].title, "A +1 more");
});

test("random orders always add up exactly", () => {
  const kinds = ["stock", "part", "tool", "supply"] as const;
  for (let n = 0; n < 300; n++) {
    const lines = Array.from({ length: 1 + (n % 6) }, (_, i) => ({ description: `L${i}`, kind: kinds[(n + i) % 4], qty: 1 + ((n * 7 + i) % 5), unitPriceCents: (n * 131 + i * 977) % 20000 }));
    const o = order({ lines, shippingCents: (n * 37) % 2000, feesCents: (n * 11) % 300, taxCents: (n * 53) % 900 });
    const goods = lines.reduce((s, l) => s + l.qty * l.unitPriceCents, 0);
    assert.equal(orderRows(o, "x").reduce((s, r) => s + r.amountCents, 0), goods + o.shippingCents + o.feesCents + o.taxCents);
  }
});

test("cancelled orders are left out", () => {
  assert.deepEqual(orderRows(order({ status: "cancelled" }), "Amazon"), []);
});

test("refunds reduce income", () => {
  const rows = [
    paymentRow({ at: new Date(2026, 11, 2), kind: "deposit", amountCents: 4000, ticketCode: "RT-0001", device: "iPhone" }),
    paymentRow({ at: new Date(2026, 11, 5), kind: "payment", amountCents: 8900, ticketCode: "RT-0001", device: "iPhone" }),
    paymentRow({ at: new Date(2026, 11, 6), kind: "refund", amountCents: 1000, ticketCode: "RT-0001", device: "iPhone" }),
  ];
  const s = summarize(rows);
  assert.equal(s.inCents, 11900);
  assert.equal(s.byGroup.get("repair"), 11900);
});

test("sales count net of fees and postage", () => {
  const r = saleRow({ tag: "T-1", name: "Wii", soldAt: new Date(2026, 11, 1), soldCents: 5000, saleFeesCents: 650, postageCents: 800, soldOn: "ebay" }, "eBay");
  assert.equal(r.amountCents, 3550);
  assert.equal(r.dir, "in");
});

test("period sums match the ledger rows in the period", () => {
  const now = new Date(2026, 11, 9);
  const rows = [
    ...orderRows(order(), "Amazon"),
    expenseRow({ id: 1, spentAt: new Date(2026, 11, 1), vendor: "Landlord", description: "Rent", category: "rent", amountCents: 120000 }),
    expenseRow({ id: 2, spentAt: new Date(2026, 10, 30, 23, 59), vendor: "Adobe", description: null, category: "software", amountCents: 2000 }), // last month
    saleRow({ tag: "T-1", name: "Wii", soldAt: new Date(2026, 11, 8), soldCents: 5000, saleFeesCents: 0, postageCents: 0, soldOn: null }, "—"),
  ];
  const { from, to } = periodRange("month", now);
  const inP = rows.filter((r) => inRange(r, from, to));
  const s = summarize(inP);
  assert.equal(s.outCents, 11150 + 120000);
  assert.equal(s.inCents, 5000);
  assert.equal(s.netCents, 5000 - 131150);
  const last = periodRange("last", now);
  assert.equal(summarize(rows.filter((r) => inRange(r, last.from, last.to))).outCents, 2000);
  const months = lastTwelveMonths(rows, now);
  assert.equal(months.length, 12);
  assert.equal(months[11].outCents, s.outCents);
  assert.equal(months[10].outCents, 2000);
});

test("periods", () => {
  const now = new Date(2026, 11, 9);
  assert.deepEqual(periodRange("quarter", now), { from: new Date(2026, 9, 1), to: new Date(2027, 0, 1) });
  assert.deepEqual(periodRange("year", now), { from: new Date(2026, 0, 1), to: new Date(2027, 0, 1) });
  assert.deepEqual(periodRange("custom", now, { from: "2026-02-01", to: "2026-02-28" }), { from: new Date(2026, 1, 1), to: new Date(2026, 2, 1) });
  assert.deepEqual(periodRange("custom", now, { from: "nope" }), { from: new Date(2026, 11, 1), to: new Date(2027, 0, 1) });
});

test("limits turn amber at 80% and red when over", () => {
  assert.equal(limitTone(7900, 10000), "ok");
  assert.equal(limitTone(8000, 10000), "tst");
  assert.equal(limitTone(10000, 10000), "tst");
  assert.equal(limitTone(10001, 10000), "bad");
});
