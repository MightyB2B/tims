import { test } from "node:test";
import assert from "node:assert/strict";
import { createProblem, defaultLayout, depthOf, isBoxKind, MAX_LOCATION_DEPTH, moveProblem, reorder, subtreeIds } from "../src/lib/location-rules";

// Garage(1) › Shelving(2) › Shelf A(3) › Box(4) › Bag(5); Bench(6); loose Tote(7)
const tree = [
  { id: 1, parentId: null },
  { id: 2, parentId: 1 },
  { id: 3, parentId: 2 },
  { id: 4, parentId: 3 },
  { id: 5, parentId: 4 },
  { id: 6, parentId: null },
  { id: 7, parentId: null },
];

test("subtree and depth", () => {
  assert.deepEqual(subtreeIds(tree, 2).sort(), [2, 3, 4, 5]);
  assert.deepEqual(subtreeIds(tree, 7), [7]);
  assert.equal(depthOf(tree, null), 0);
  assert.equal(depthOf(tree, 1), 1);
  assert.equal(depthOf(tree, 5), 5);
});

test("boxes can move anywhere, including the top level and into other boxes", () => {
  assert.equal(moveProblem(tree, 4, null), null);
  assert.equal(moveProblem(tree, 4, 6), null);
  assert.equal(moveProblem(tree, 4, 7), null);
  assert.equal(moveProblem(tree, 7, 5), null);
});

test("a location can't go inside itself or anything inside it", () => {
  assert.match(moveProblem(tree, 4, 4) ?? "", /itself/);
  assert.match(moveProblem(tree, 2, 5) ?? "", /inside the one/);
  assert.match(moveProblem(tree, 1, 3) ?? "", /inside the one/);
  assert.match(moveProblem(tree, 1, 99) ?? "", /no longer exists/);
});

test("nesting stops at the depth limit, counting what's inside the moved location", () => {
  const chain = Array.from({ length: MAX_LOCATION_DEPTH }, (_, i) => ({ id: i + 1, parentId: i ? i : null }));
  const deepest = MAX_LOCATION_DEPTH;
  assert.match(createProblem(chain, deepest) ?? "", /deep/);
  assert.equal(createProblem(chain, deepest - 1), null);
  // Garage subtree is 5 high; putting it under level 8 would make 13.
  const both = [...chain, ...tree.map((l) => ({ id: l.id + 100, parentId: l.parentId ? l.parentId + 100 : null }))];
  assert.match(moveProblem(both, 101, 8) ?? "", /deep/);
  assert.equal(moveProblem(both, 101, 7), null);
});

test("reorder swaps neighbours and tidies the sort values", () => {
  const sibs = [
    { id: 1, sort: 0, name: "A" },
    { id: 2, sort: 0, name: "B" },
    { id: 3, sort: 5, name: "C" },
  ];
  assert.deepEqual(reorder(sibs, 3, -1), [{ id: 1, sort: 0 }, { id: 3, sort: 1 }, { id: 2, sort: 2 }]);
  assert.deepEqual(reorder(sibs, 1, -1), [{ id: 1, sort: 0 }, { id: 2, sort: 1 }, { id: 3, sort: 2 }]);
  assert.deepEqual(reorder(sibs, 3, 1), [{ id: 1, sort: 0 }, { id: 2, sort: 1 }, { id: 3, sort: 2 }]);
});

test("kinds pick their default layout", () => {
  assert.equal(defaultLayout("shelving"), "rows");
  assert.equal(defaultLayout("room"), "loose");
  assert.equal(defaultLayout("box"), "loose");
  assert.ok(isBoxKind("tote") && isBoxKind("bag") && !isBoxKind("shelf"));
});
