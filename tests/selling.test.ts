import { test } from "node:test";
import assert from "node:assert/strict";
import { csvCell, descendants, itemProfit, netSale, parseScan, rollup, toCsv, type ProfitNode } from "../src/lib/selling";

const n = (p: Partial<ProfitNode> & { id: number }): ProfitNode => ({ parentId: null, status: "in_stock", costCents: 0, soldCents: null, saleFeesCents: null, postageCents: null, ...p });

test("profit is the sale less fees, postage and cost", () => {
  const sold = n({ id: 1, status: "sold", costCents: 1500, soldCents: 4000, saleFeesCents: 520, postageCents: 380 });
  assert.equal(netSale(sold), 3100);
  assert.equal(itemProfit(sold), 1600);
  assert.equal(itemProfit(n({ id: 2, status: "listed", costCents: 100, soldCents: 900 })), null); // not sold yet
  assert.equal(itemProfit(n({ id: 3, status: "sold", costCents: 2000, soldCents: 1500 })), -500); // a loss
});

test("a part-out counts each cent of cost once", () => {
  // A $42 console parted out into three parts carrying all of its cost.
  const nodes = [
    n({ id: 1, status: "parted_out", costCents: 4200 }),
    n({ id: 2, parentId: 1, status: "sold", costCents: 1575, soldCents: 3000, saleFeesCents: 400 }),
    n({ id: 3, parentId: 1, status: "scrapped", costCents: 525 }),
    n({ id: 4, parentId: 1, status: "in_stock", costCents: 2100 }),
  ];
  const r = rollup(nodes);
  assert.equal(r.sold, 1);
  assert.equal(r.revenueCents, 3000);
  assert.equal(r.netCents, 2600);
  assert.equal(r.writtenOffCents, 525);
  assert.equal(r.inStockCents, 2100);
  assert.equal(r.profitCents, 2600 - 1575 - 525);
  // Every cent of the console's cost is either sold, written off or in stock.
  assert.equal(1575 + r.writtenOffCents + r.inStockCents, 4200);
});

test("cost a part-out didn't hand on is written off", () => {
  const r = rollup([n({ id: 1, status: "parted_out", costCents: 1000 }), n({ id: 2, parentId: 1, costCents: 600 })]);
  assert.equal(r.writtenOffCents, 400);
  assert.equal(r.inStockCents, 600);
  assert.equal(r.profitCents, -400);
});

test("descendants walks the whole tree and survives loops", () => {
  const all = [
    { id: 1, parentId: null },
    { id: 2, parentId: 1 },
    { id: 3, parentId: 2 },
    { id: 4, parentId: null },
    { id: 5, parentId: 6 },
    { id: 6, parentId: 5 },
  ];
  assert.deepEqual(descendants(all, [1]).map((x) => x.id).sort(), [1, 2, 3]);
  assert.deepEqual(descendants(all, [5]).map((x) => x.id).sort(), [5, 6]);
  assert.deepEqual(descendants(all, [99]), []);
});

test("scans read label links, raw codes and typed tags", () => {
  assert.deepEqual(parseScan("https://tims.example.com/s/TIMS-00042"), { kind: "item", tag: "TIMS-00042" });
  assert.deepEqual(parseScan("http://localhost:3000/s/L-0007"), { kind: "location", code: "L-0007" });
  assert.deepEqual(parseScan("https://evil.example/items/tims-00001?x=1"), { kind: "item", tag: "TIMS-00001" }); // host ignored
  assert.deepEqual(parseScan("  l-0012 "), { kind: "location", code: "L-0012" });
  assert.deepEqual(parseScan("tims-7"), { kind: "item", tag: "TIMS-7" });
  assert.deepEqual(parseScan("https://tims.example.com/s/TL-0003"), { kind: "tool", code: "TL-0003" }); // not read as an item tag
  assert.deepEqual(parseScan("tl-12"), { kind: "tool", code: "TL-12" });
  assert.equal(parseScan("hello world"), null);
  assert.equal(parseScan("javascript:alert(1)"), null);
  assert.equal(parseScan(""), null);
  assert.equal(parseScan("x".repeat(400)), null);
});

test("CSV cells are quoted and formulas defused", () => {
  assert.equal(csvCell('Wii, "white"'), '"Wii, ""white"""');
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("@sum"), "'@sum");
  assert.equal(csvCell(-5), "-5"); // real numbers stay numbers
  assert.equal(csvCell(null), "");
  assert.equal(csvCell("line\nbreak"), '"line\nbreak"');
  assert.equal(toCsv(["a", "b"], [[1, "x"]]), "a,b\r\n1,x\r\n");
});

test("a part used in a repair leaves the stock value", () => {
  const r = rollup([n({ id: 1, status: "in_stock", costCents: 1325 }), n({ id: 2, status: "used", costCents: 900 })]);
  assert.equal(r.inStockCents, 1325);
  assert.equal(r.writtenOffCents, 0);
  assert.equal(r.profitCents, 0); // its cost is the repair ticket's, not a loss
});

test("receipts and customer cards scan to their ticket or customer", () => {
  assert.deepEqual(parseScan("https://tims.example.com/s/RT-0004"), { kind: "ticket", code: "RT-0004" });
  assert.deepEqual(parseScan("rt-12"), { kind: "ticket", code: "RT-12" });
  assert.deepEqual(parseScan("https://tims.example.com/store/customers/CU-0002"), { kind: "customer", code: "CU-0002" });
  assert.deepEqual(parseScan("CU-0002"), { kind: "customer", code: "CU-0002" });
});

test("a receipt's status link scans as a token, and nothing else is read from it", () => {
  const token = "A".repeat(20) + "_-" + "b".repeat(21);
  assert.deepEqual(parseScan(`https://tims.example.com/r/${token}`), { kind: "status", token });
  assert.deepEqual(parseScan(`https://evil.example/r/${token}?x=1`), { kind: "status", token });
  assert.equal(parseScan("https://tims.example.com/r/short"), null);
  assert.deepEqual(parseScan("https://tims.example.com/s/RT-0004"), { kind: "ticket", code: "RT-0004" });
});
