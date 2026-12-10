import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveStatusToken, firstName, hashStatusToken, linkWorks, newStatusNonce, partStage, publicJourney, STATUS_TOKEN_RE } from "../src/lib/status-link-rules";

test("status tokens are long, URL-safe, tied to the secret and reset by a new nonce", () => {
  const nonce = newStatusNonce();
  const t = deriveStatusToken("secret-a".repeat(4), nonce);
  assert.match(t, STATUS_TOKEN_RE);
  assert.equal(deriveStatusToken("secret-a".repeat(4), nonce), t, "the same nonce rebuilds the same link for a reprint");
  assert.notEqual(deriveStatusToken("secret-b".repeat(4), nonce), t, "a different server secret gives a different link");
  assert.notEqual(deriveStatusToken("secret-a".repeat(4), newStatusNonce()), t, "a new nonce resets the link");
  assert.match(hashStatusToken(t), /^[0-9a-f]{64}$/);
  assert.notEqual(hashStatusToken(t), t);
  for (const bad of ["", "RT-0001", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}/`, `${"a".repeat(42)}=`]) assert.doesNotMatch(bad, STATUS_TOKEN_RE);
});

test("links work while open and for 30 days after closing", () => {
  const now = new Date(2026, 11, 31);
  const day = 86400_000;
  assert.equal(linkWorks({ status: "repairing", closedAt: null, updatedAt: new Date(2020, 0, 1) }, now), true);
  assert.equal(linkWorks({ status: "collected", closedAt: new Date(now.getTime() - 29 * day), updatedAt: now }, now), true);
  assert.equal(linkWorks({ status: "collected", closedAt: new Date(now.getTime() - 31 * day), updatedAt: now }, now), false);
  assert.equal(linkWorks({ status: "cancelled", closedAt: null, updatedAt: new Date(now.getTime() - 40 * day) }, now), false);
});

test("part stages, without carriers or tracking numbers", () => {
  const eta1 = new Date(2026, 11, 12);
  const eta2 = new Date(2026, 11, 14);
  assert.deepEqual(partStage({ qty: 1, receivedQty: 0 }, "ordered", []), { stage: "ordered", eta: null });
  assert.deepEqual(partStage({ qty: 1, receivedQty: 0 }, "ordered", [{ status: "pre_transit", eta: eta1 }]), { stage: "ordered", eta: null });
  assert.deepEqual(partStage({ qty: 1, receivedQty: 0 }, "in_transit", [{ status: "in_transit", eta: eta1 }, { status: "out_for_delivery", eta: eta2 }]), { stage: "shipped", eta: eta2 });
  assert.deepEqual(partStage({ qty: 1, receivedQty: 0 }, "ready", [{ status: "delivered", eta: null }]), { stage: "delivered", eta: null });
  assert.deepEqual(partStage({ qty: 2, receivedQty: 2 }, "received", []), { stage: "arrived", eta: null });
});

test("journey and first names", () => {
  assert.deepEqual(publicJourney("repairing").steps, ["checked_in", "diagnosing", "repairing", "ready", "collected"]);
  assert.equal(publicJourney("waiting_parts").at, 2);
  assert.equal(firstName("  Jordan   Test "), "Jordan");
});
