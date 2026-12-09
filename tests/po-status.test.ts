import { test } from "node:test";
import assert from "node:assert/strict";
import { derivePoStatus } from "../src/lib/po-status";

const line = (qty: number, receivedQty = 0) => ({ qty, receivedQty });
const ship = (status: string) => ({ status });

test("an order moves along as its parcels move", () => {
  assert.equal(derivePoStatus("ordered", [line(1)], []), "ordered");
  assert.equal(derivePoStatus("ordered", [line(1)], [ship("pre_transit")]), "ordered");
  assert.equal(derivePoStatus("ordered", [line(1)], [ship("in_transit")]), "in_transit");
  assert.equal(derivePoStatus("in_transit", [line(1)], [ship("delivered"), ship("in_transit")]), "in_transit");
  assert.equal(derivePoStatus("in_transit", [line(1)], [ship("delivered"), ship("delivered")]), "ready");
  assert.equal(derivePoStatus("ordered", [line(1)], [ship("exception")]), "in_transit");
});

test("receiving wins over tracking", () => {
  assert.equal(derivePoStatus("ready", [line(2, 1)], [ship("delivered")]), "partial");
  assert.equal(derivePoStatus("ordered", [line(2, 2), line(1, 1)], []), "received");
  assert.equal(derivePoStatus("partial", [line(2, 2), line(1, 0)], [ship("in_transit")]), "partial");
});

test("cancelled stays cancelled, and an empty order is just ordered", () => {
  assert.equal(derivePoStatus("cancelled", [line(1, 1)], [ship("delivered")]), "cancelled");
  assert.equal(derivePoStatus("ordered", [], []), "ordered");
});
