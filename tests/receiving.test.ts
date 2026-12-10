import { test } from "node:test";
import assert from "node:assert/strict";
import { allocateExtras, unitLandedCosts } from "../src/lib/landed-cost";
import { planReceive, type LineKind } from "../src/lib/receiving";

test("each kind of line becomes the right record", () => {
  assert.deepEqual(planReceive("stock", true, [500, 501]), { makes: "item", groups: [{ qty: 1, cost: 500 }, { qty: 1, cost: 501 }], status: "received" });
  assert.deepEqual(planReceive("part", false, [250, 250, 251]), { makes: "item", groups: [{ qty: 3, cost: 751 }], status: "in_stock" });
  assert.deepEqual(planReceive("tool", true, [4999]), { makes: "tool", groups: [{ qty: 1, cost: 4999 }], status: null });
  assert.deepEqual(planReceive("supply", true, [899, 899]), { makes: "none", groups: [], status: null });
  assert.deepEqual(planReceive("stock", true, []), { makes: "none", groups: [], status: null });
});

test("a mixed order's records add up to what was paid, less the supplies", () => {
  for (let run = 0; run < 300; run++) {
    const kinds: LineKind[] = ["stock", "part", "tool", "supply"];
    const lines = Array.from({ length: 1 + (run % 6) }, (_, i) => ({
      kind: kinds[(run + i) % 4],
      qty: 1 + ((run * 7 + i * 3) % 5),
      unitPriceCents: (run * 131 + i * 977) % 20000,
    }));
    const extras = (run * 389) % 5000;
    const shares = allocateExtras(lines, extras);
    const total = lines.reduce((s, l) => s + l.qty * l.unitPriceCents, 0) + extras;
    let recorded = 0;
    let supplies = 0;
    lines.forEach((l, i) => {
      const costs = unitLandedCosts({ qty: l.qty, unitPriceCents: l.unitPriceCents }, shares[i]);
      const plan = planReceive(l.kind, run % 2 === 0, costs);
      recorded += plan.groups.reduce((s, g) => s + g.cost, 0);
      assert.equal(plan.groups.reduce((s, g) => s + g.qty, 0), plan.makes === "none" ? 0 : l.qty);
      if (l.kind === "supply") supplies += costs.reduce((a, b) => a + b, 0);
    });
    assert.equal(recorded + supplies, total, `run ${run}`);
  }
});
