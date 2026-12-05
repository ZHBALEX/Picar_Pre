const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { projectBlocks } = require("./amr_projection");

const block = (id, parent, start, end) => ({ id, parent, start, end });
const tree = (...layers) => ({ resize: 0, layers: layers.map(blocks => ({ blocks })) });

test("VerticalDiamond viewport edges reproduce both logged parent-cell spans", () => {
  const folder = path.join(__dirname, "../fixtures/vertical_diamond");
  const mesh = {};
  for (const a of "xyz") {
    mesh[a] = fs.readFileSync(path.join(folder, a + "grid.dat"), "utf8").trim().split(/\r?\n/)
      .map(line => Number(line.trim().split(/\s+/)[1]));
  }
  const amr = tree([block(1, 0, [9.87, 5.46, 5.8], [12.944, 6.64, 6.2])],
                   [block(2, 1, [9.97, 5.5, 5.87], [12.2, 6.6, 6.12])]);
  const boxes = projectBlocks(amr, mesh);
  const spans = [[[31, 287], [31, 129], [58, 92]], [[19, 390], [7, 190], [14, 56]]];
  for (let i = 0; i < 3; i++) {
    let parent = mesh["xyz"[i]];
    for (let level = 0; level < spans.length; level++) {
      const [low, high] = spans[level][i];
      assert.equal(boxes.get(level + 1).start[i], parent[low - 1]);
      assert.equal(boxes.get(level + 1).end[i], parent[high]);
      const child = [];
      for (let j = low - 1; j < high; j++) child.push(parent[j], (parent[j] + parent[j + 1]) / 2);
      child.push(parent[high]);
      parent = child;
    }
  }
});

test("stretched parents, flat Z, exact grid lines and unrelated invalid branches", () => {
  const m = { x: [0, 1, 3, 4, 5], y: [0, 2, 4] };
  const root = block(6, 1, [1, 0.1, 0], [3.5, 4, 0]);
  const broken = block(2, 0, [-1, 0, 0], [3.5, 2, 0]);
  const child = block(3, 6, [1.1, 0.1, 0], [1.8, 1, 0]);
  const amr = tree([root, broken], [child, { ...child, id: 4, parent: 2 }]);
  const boxes = projectBlocks(amr, m);
  assert.deepEqual(boxes.get(6), { start: [1, 0, 0], end: [4, 4, 0] });
  assert.deepEqual(boxes.get(3), { start: [1, 0, 0], end: [2, 2, 0] });
  assert.equal(boxes.size, 2);
  assert.equal(projectBlocks({ ...amr, resize: 1 }, m).size, 0);
  assert.equal(projectBlocks(amr, { ...m, x: [0, 1, 1] }).size, 0);
});
