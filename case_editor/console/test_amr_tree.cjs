const assert = require("node:assert/strict");
const { addBlock, reparent, reorderBlock, deleteBranch, subtree, treeError } = require("./amr_tree.js");

const amr = { resize: 1, layers: [] };
const first = addBlock(amr, null, { min: [0, 0, 0], max: [4, 8, 0] });
assert.deepEqual(first.start, [1, 2, 0]);
assert.deepEqual(first.end, [3, 6, 0]);
first.parent = 1; // A base-grid reference can equal a surface block's number.
first.source_id = 1;
first.extra = [2, 91];
const roots = [first];
for (let i = 2; i <= 4; i++) roots.push(addBlock(amr, null));
const added = addBlock(amr, null);
assert.equal(added.id, 5);
assert.equal(added.template_id, 1);
const child = addBlock(amr, first);
const sibling = addBlock(amr, first);
const grandchild = addBlock(amr, child);
const other = addBlock(amr, added);
function check() {
  const blocks = amr.layers.flatMap(layer => layer.blocks);
  assert.deepEqual(blocks.map(block => block.id), blocks.map((_, i) => i + 1));
  assert.equal(treeError(amr), "");
  assert.deepEqual(first.extra, [2, 91]);
  assert.equal(first.source_id, 1);
  assert.equal(first.parent, 1);
}
check();
assert.equal(reorderBlock(amr, added, first), true);
assert.deepEqual(amr.layers[0].blocks, [added, ...roots]);
assert.equal(added.id, 1);
assert.equal(first.id, 2);
assert.deepEqual(amr.layers[1].blocks, [other, child, sibling]);
assert.equal(child.parent, first.id);
assert.equal(grandchild.parent, child.id);
assert.equal(other.parent, added.id);
assert.equal(treeError(amr), "");
check();

assert.equal(reorderBlock(amr, child, sibling), true);
assert.deepEqual(amr.layers[1].blocks, [other, sibling, child]);
assert.equal(reorderBlock(amr, child, child), false);
assert.throws(() => reorderBlock(amr, child, other), /sibling/);
assert.throws(() => reorderBlock(amr, added, child), /sibling/);
assert.throws(() => reparent(amr, first, grandchild), /descendants/);
assert.equal(grandchild.parent, child.id);
check();

// Only explicit reparenting changes a link. The subtree travels with its parent.
assert.equal(reparent(amr, child, added), true);
assert.equal(child.parent, added.id);
assert.equal(reparent(amr, child, added), false);
assert.equal(grandchild.parent, child.id);
assert.deepEqual([...subtree(amr, child)], [child, grandchild]);
check();
assert.equal(reparent(amr, child, null), true);
assert.equal(child.parent, 1);
assert.equal(grandchild.parent, child.id);
check();

// Removing a middle branch closes the number gaps and preserves sibling metadata.
deleteBranch(amr, added);
assert.deepEqual(amr.layers[0].blocks, [...roots, child]);
assert.deepEqual(amr.layers[1].blocks, [sibling, grandchild]);
assert.equal(sibling.parent, first.id);
assert.equal(grandchild.parent, child.id);
check();

// An existing file may use sparse IDs before the first structural edit.
const legacyRoot = { id: 17, parent: 0, source_id: 17 };
const legacyChild = { id: 40, parent: 17, source_id: 40 };
const legacy = { layers: [{ layer: 1, blocks: [legacyRoot] }, { layer: 2, blocks: [legacyChild] }] };
const newRoot = addBlock(legacy, null);
assert.deepEqual([legacyRoot.id, newRoot.id, legacyChild.id], [1, 2, 3]);
assert.deepEqual([legacyRoot.parent, newRoot.parent, legacyChild.parent], [0, 0, 1]);
assert.deepEqual([legacyRoot.source_id, newRoot.template_id, legacyChild.source_id], [17, 17, 40]);
console.log("AMR insertion order, structural renumbering, subtree links and source records passed.");
