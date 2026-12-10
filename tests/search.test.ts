import { test } from "node:test";
import assert from "node:assert/strict";
import { codeKind, containsPattern, MAX_QUERY, parseQuery } from "../src/lib/search-query";

test("a prefix narrows the search to one kind", () => {
  assert.deepEqual(parseQuery("po: sega"), { kind: "purchase", text: "sega" });
  assert.deepEqual(parseQuery("PO:sega"), { kind: "purchase", text: "sega" });
  assert.deepEqual(parseQuery("i: wii"), { kind: "item", text: "wii" });
  assert.deepEqual(parseQuery("l:shelf"), { kind: "location", text: "shelf" });
  assert.deepEqual(parseQuery("m: RVL-001"), { kind: "model", text: "RVL-001" });
  assert.deepEqual(parseQuery("ck: console"), { kind: "checklist", text: "console" });
  assert.deepEqual(parseQuery("tl: hakko"), { kind: "tool", text: "hakko" });
});

test("text without a known prefix is searched as typed", () => {
  assert.deepEqual(parseQuery("  wii console  "), { kind: null, text: "wii console" });
  assert.deepEqual(parseQuery("xyz: thing"), { kind: null, text: "xyz: thing" }); // unknown prefix
  assert.deepEqual(parseQuery("12:30"), { kind: null, text: "12:30" });
  assert.deepEqual(parseQuery("po:"), { kind: "purchase", text: "" });
  assert.equal(parseQuery("a".repeat(500)).text.length, MAX_QUERY);
});

test("LIKE wildcards in the text match themselves", () => {
  assert.equal(containsPattern("wii"), "%wii%");
  assert.equal(containsPattern("50%"), "%50!%%");
  assert.equal(containsPattern("a_b"), "%a!_b%");
  assert.equal(containsPattern("wow!"), "%wow!!%");
  assert.equal(containsPattern("c:\\x"), "%c:\\x%"); // a backslash is an ordinary character
});

test("TIMS codes are recognised whatever the case", () => {
  assert.deepEqual(codeKind("po-0007"), { kind: "purchase", code: "PO-0007" });
  assert.deepEqual(codeKind(" L-0003 "), { kind: "location", code: "L-0003" });
  assert.deepEqual(codeKind("tims-00042"), { kind: "item", code: "TIMS-00042" });
  assert.deepEqual(codeKind("tl-0002"), { kind: "tool", code: "TL-0002" }); // not mistaken for an item tag
  assert.equal(codeKind("wii console"), null);
  assert.equal(codeKind("PO-"), null);
});

test("storefront prefixes and codes", () => {
  assert.deepEqual(parseQuery("c: jane"), { kind: "customer", text: "jane" });
  assert.deepEqual(parseQuery("t: screen"), { kind: "ticket", text: "screen" });
  assert.deepEqual(parseQuery("d: iphone"), { kind: "device", text: "iphone" });
  assert.deepEqual(codeKind("rt-0004"), { kind: "ticket", code: "RT-0004" });
  assert.deepEqual(codeKind("CU-0012"), { kind: "customer", code: "CU-0012" });
});

test("expense prefix", () => {
  assert.deepEqual(parseQuery("e: adobe"), { kind: "expense", text: "adobe" });
});
