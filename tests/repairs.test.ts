import { test } from "node:test";
import assert from "node:assert/strict";
import { anonymized, canMove, nextStatuses, phoneDigits, prefillCustomer, prefillDevice, ticketTotals } from "../src/lib/repairs";

test("phone numbers match on digits whatever the format", () => {
  assert.equal(phoneDigits("(555) 123-4567"), "5551234567");
  assert.equal(phoneDigits("+1 555.123.4567"), "15551234567");
  assert.equal(phoneDigits("12"), null);
  assert.equal(phoneDigits(null), null);
});

test("Add new customer is filled from what was searched", () => {
  assert.deepEqual(prefillCustomer("Jane Doe"), { name: "Jane Doe", phone: "", email: "" });
  assert.deepEqual(prefillCustomer("(555) 123-4567"), { name: "", phone: "(555) 123-4567", email: "" });
  assert.deepEqual(prefillCustomer("jane@example.com"), { name: "", phone: "", email: "jane@example.com" });
  assert.deepEqual(prefillCustomer("1234"), { name: "1234", phone: "", email: "" }); // too short for a phone number
});

test("Add device is filled from what was searched", () => {
  assert.deepEqual(prefillDevice("iPhone 13"), { model: "iPhone 13", serial: "", imei: "" });
  assert.deepEqual(prefillDevice("356938035643809"), { model: "", serial: "", imei: "356938035643809" });
  assert.deepEqual(prefillDevice("F2LXK1ABCD"), { model: "", serial: "F2LXK1ABCD", imei: "" });
});

test("ticket money: charge, paid, balance and margin", () => {
  const t = ticketTotals({
    labourCents: 6000,
    parts: [{ costCents: 1325, priceCents: 3500 }, { costCents: 0, priceCents: 500 }],
    payments: [{ kind: "deposit", amountCents: 2000 }, { kind: "payment", amountCents: 8000 }, { kind: "refund", amountCents: 1000 }],
  });
  assert.equal(t.chargeCents, 10000);
  assert.equal(t.paidCents, 9000);
  assert.equal(t.balanceCents, 1000);
  assert.equal(t.marginCents, 8675);
  assert.equal(ticketTotals({ labourCents: 0, parts: [], payments: [] }).balanceCents, 0);
});

test("ticket status moves", () => {
  assert.ok(canMove("checked_in", "diagnosing"));
  assert.ok(canMove("ready", "collected"));
  assert.ok(canMove("repairing", "waiting_parts"));
  assert.ok(!canMove("collected", "repairing")); // final
  assert.ok(canMove("cancelled", "checked_in")); // reopen
  assert.ok(canMove("unrepairable", "collected"));
  assert.ok(!canMove("diagnosing", "diagnosing"));
  assert.deepEqual(nextStatuses("collected"), []);
});

test("deleting a customer clears every personal field", () => {
  const a = anonymized(new Date(0));
  assert.equal(a.name, "Deleted customer");
  for (const k of ["phone", "phoneDigits", "email", "address", "notes"] as const) assert.equal(a[k], null);
});
