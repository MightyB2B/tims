import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCESS_REDIRECT, TWO_STEP_SETUP_PATH, decideAccess } from "../src/lib/access";

const newOwner = { role: "owner", twoFactorEnabled: false };
const owner = { role: "owner", twoFactorEnabled: true };
const viewer = { role: "viewer", twoFactorEnabled: false };

test("no session goes to sign-in", () => {
  assert.equal(decideAccess(null, "viewer"), "sign-in");
  assert.equal(decideAccess(null, "viewer", { allowPendingTwoStep: true }), "sign-in");
  assert.equal(ACCESS_REDIRECT["sign-in"], "/login");
});

test("an Owner without two-step sign-in is sent to set it up, from every page", () => {
  for (const min of ["viewer", "editor", "owner"] as const) assert.equal(decideAccess(newOwner, min), "two-step");
  assert.equal(ACCESS_REDIRECT["two-step"], TWO_STEP_SETUP_PATH);
});

test("the two-step setup page lets a new Owner in, so it never redirects to itself", () => {
  assert.ok(TWO_STEP_SETUP_PATH.startsWith("/account"));
  assert.equal(decideAccess(newOwner, "viewer", { allowPendingTwoStep: true }), "ok");
});

test("once two-step sign-in is on, the Owner can go anywhere", () => {
  assert.equal(decideAccess(owner, "owner"), "ok");
  assert.equal(decideAccess(owner, "viewer"), "ok");
});

test("other roles don't need two-step sign-in, but still need the role", () => {
  assert.equal(decideAccess(viewer, "viewer"), "ok");
  assert.equal(decideAccess(viewer, "editor"), "denied");
  assert.equal(decideAccess({ role: "admin", twoFactorEnabled: true }, "viewer"), "denied");
});

test("a denied user lands on a page they're allowed to see", () => {
  // /?denied=1 is the home page, which needs only "viewer".
  assert.equal(ACCESS_REDIRECT.denied, "/?denied=1");
  assert.equal(decideAccess(viewer, "viewer"), "ok");
});
