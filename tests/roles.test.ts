import { test } from "node:test";
import assert from "node:assert/strict";
import { hasRole } from "../src/lib/roles";
import { parseMoney } from "../src/lib/money";

test("roles rank viewer < editor < owner", () => {
  assert.equal(hasRole("owner", "editor"), true);
  assert.equal(hasRole("editor", "editor"), true);
  assert.equal(hasRole("viewer", "editor"), false);
  assert.equal(hasRole("editor", "owner"), false);
});

test("unknown or missing roles get nothing (deny by default)", () => {
  assert.equal(hasRole("admin", "viewer"), false);
  assert.equal(hasRole("", "viewer"), false);
  assert.equal(hasRole(undefined, "viewer"), false);
  assert.equal(hasRole("__proto__", "viewer"), false);
});

test("money parsing", () => {
  assert.equal(parseMoney("12.50"), 1250);
  assert.equal(parseMoney("$1,204"), 120400);
  assert.equal(parseMoney(""), 0);
  assert.equal(parseMoney("1e5"), null);
  assert.equal(parseMoney("-3"), null);
  assert.equal(parseMoney("12.345"), null);
});
