import { test } from "node:test";
import assert from "node:assert/strict";
import { redirectToPath, shortLinkPath } from "../src/lib/short-link";

test("a QR label leads to its location or item, case-insensitively", () => {
  assert.equal(shortLinkPath("L-0012"), "/locations/L-0012");
  assert.equal(shortLinkPath("ps2-0042"), "/items/PS2-0042");
  assert.equal(shortLinkPath("not a code"), "/");
  assert.equal(shortLinkPath("tl-0003"), "/tools/TL-0003");
  assert.equal(shortLinkPath("RT-0001"), "/store/tickets/RT-0001");
  assert.equal(shortLinkPath("CU-0002"), "/store/customers/CU-0002");
});

test("short-link redirects stay on the host the phone used", () => {
  const res = redirectToPath("/items/PS2-0042");
  assert.equal(res.status, 307);
  // Relative: never http://0.0.0.0:3000/..., whatever address the server listens on.
  assert.equal(res.headers.get("location"), "/items/PS2-0042");
});

test("redirects only go to paths on this site", () => {
  assert.throws(() => redirectToPath("//evil.example/x"));
  assert.throws(() => redirectToPath("https://evil.example/"));
});
