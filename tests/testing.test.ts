import { test } from "node:test";
import assert from "node:assert/strict";
import { parseParts, parseRunSteps, parseSteps, partOutCosts, pickTemplateId, runCounts, runOutcome, startSteps, suggestedStatus } from "../src/lib/testing";

const r = (...xs: ("pass" | "fail" | "skip" | null)[]) => xs.map((result) => ({ result }));

test("run outcome ignores skips", () => {
  assert.equal(runOutcome(r("pass", "pass", "skip")), "working");
  assert.equal(runOutcome(r("fail", "skip", "fail")), "dead");
  assert.equal(runOutcome(r("pass", "fail")), "partial");
  assert.equal(runOutcome(r("skip", "skip")), "untested");
  assert.equal(runOutcome(r()), "untested");
  assert.equal(runOutcome(r("pass", null)), "working"); // unanswered steps count like skips
});

test("counts each kind of answer", () => {
  assert.deepEqual(runCounts(r("pass", "fail", "skip", null, "pass")), { pass: 2, fail: 1, skip: 1, open: 1 });
});

test("dead items go to parts, working and partial to stock", () => {
  assert.equal(suggestedStatus("dead"), "for_parts");
  assert.equal(suggestedStatus("working"), "in_stock");
  assert.equal(suggestedStatus("partial"), "in_stock");
  assert.equal(suggestedStatus("untested"), "testing");
});

test("the Model's checklist wins over the category's", () => {
  assert.equal(pickTemplateId(3, 7), 3);
  assert.equal(pickTemplateId(null, 7), 7);
  assert.equal(pickTemplateId(undefined, null), null);
});

test("template steps are read defensively", () => {
  assert.deepEqual(parseSteps('[{"q":"Powers on?","hint":"Hold 3 s"},{"q":"  "},{"x":1},"junk",{"q":"Disc reads?"}]'), [
    { q: "Powers on?", hint: "Hold 3 s" },
    { q: "Disc reads?" },
  ]);
  assert.deepEqual(parseSteps("not json"), []);
  assert.deepEqual(parseSteps('{"q":"x"}'), []);
  assert.equal(parseSteps(JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ q: `s${i}` })))).length, 60);
  assert.equal(parseSteps(JSON.stringify([{ q: "x".repeat(500) }]))[0].q.length, 200);
});

test("run steps keep answers and drop bad ones", () => {
  assert.deepEqual(parseRunSteps('[{"q":"A","result":"pass","note":"ok"},{"q":"B","result":"maybe"}]'), [
    { q: "A", result: "pass", note: "ok" },
    { q: "B", result: null },
  ]);
  assert.deepEqual(startSteps([{ q: "A", hint: "h" }]), [{ q: "A", hint: "h", result: null }]);
});

test("part templates are read defensively", () => {
  assert.deepEqual(parseParts('[{"name":"Drive","kind":"part","categoryId":5,"valueCents":1500},{"name":"NAND","kind":"ic","categoryId":"x","valueCents":-3},{"name":""}]'), [
    { name: "Drive", kind: "part", categoryId: 5, valueCents: 1500 },
    { name: "NAND", kind: "ic", categoryId: null, valueCents: 0 },
  ]);
  assert.deepEqual(parseParts(null), []);
});

test("part-out splits only what earlier parts don't already carry, to the cent", () => {
  assert.deepEqual(partOutCosts(3000, 0, [2000, 1000]), { pool: 3000, costs: [2000, 1000] });
  assert.deepEqual(partOutCosts(3000, 1000, [1, 1, 1]), { pool: 2000, costs: [667, 667, 666] });
  assert.deepEqual(partOutCosts(1000, 0, [0, 0]), { pool: 1000, costs: [500, 500] }); // no values → equal shares
  assert.deepEqual(partOutCosts(500, 900, [1, 2]), { pool: 0, costs: [0, 0] }); // over-allocated already
  for (let i = 0; i < 300; i++) {
    const cost = Math.floor(Math.random() * 100000);
    const done = Math.floor(Math.random() * cost);
    const vals = Array.from({ length: 1 + Math.floor(Math.random() * 12) }, () => Math.floor(Math.random() * 5000));
    const { pool, costs } = partOutCosts(cost, done, vals);
    assert.equal(costs.reduce((a, b) => a + b, 0), pool);
    assert.equal(pool, cost - done);
  }
});
