const assert = require("node:assert/strict");
const test = require("node:test");
global.window = {};
require("./viewport_core.js");
require("./grid_renderer.js");
const {draw, sampleAxis, regionBoundaries} = window.PicarGrid;
const mesh = {
  x: Array.from({length: 90}, (_, i) => 11 + i + i * i / 300),
  y: Array.from({length: 70}, (_, i) => 5 + i / 2),
  z: Array.from({length: 50}, (_, i) => 7 + i / 3),
};

function planeLines(mesh, mode, rect, scale = 1) {
  const {u, v} = window.PicarViewportCore.planeAxes(mode);
  const lines = [];
  const ctx = {save() {}, restore() {}, beginPath() {}, stroke() {}, moveTo(x, y) { lines.push([x,y]); },
    lineTo(x, y) { lines.at(-1).push(x,y); }};
  draw(ctx, mesh, mode, p => ({x: scale * p[u], y: rect.height - scale * p[v]}), rect);
  return lines;
}

test("all visible coordinates appear once in each orthographic plane at both zoom levels", () => {
  const axes = [mesh.x, mesh.y, mesh.z], rect = {width: 200, height: 200};
  for (const mode of ["xy", "xz", "yz"]) {
    const {u, v} = window.PicarViewportCore.planeAxes(mode);
    for (const scale of [1, 3]) {
      const lines = planeLines(mesh, mode, rect, scale);
      const xs = lines.filter(([x,,end]) => x === end).map(([x]) => x);
      const ys = lines.filter(([,y,,end]) => y === end).map(([,y]) => y);
      const rounded = a => a.map(n => +n.toFixed(9));
      assert.deepEqual(rounded(xs), rounded(axes[u].map(x => x * scale).filter(x => x <= rect.width + 1)));
      assert.deepEqual(rounded(ys), rounded(axes[v].map(y => rect.height - y * scale).filter(y => y >= -1)));
    }
  }
  assert.equal(planeLines({...mesh, z: []}, "xy", rect).length, mesh.x.length + mesh.y.length);
});

test("3D samples include the domain, stretch, semi-dense and dense interfaces at original nodes", () => {
  const params = {n_left_stretch: 9, n_left_uniform: 11, Nx_dense: 49, n_right_uniform: 13, n_right_stretch: 7};
  const [breaks] = regionBoundaries(params);
  assert.deepEqual(breaks, [0, 9, 20, 69, 82, 89]);
  const selected = sampleAxis(mesh.x, breaks, 12);
  for (const index of breaks) assert.ok(selected.includes(mesh.x[index]));
  assert.ok(selected.length < mesh.x.length);
  assert.ok(selected.every((v,i) => mesh.x.includes(v) && (!i || selected[i-1] < v)));
});

test("mesh preview draws every actual line on the three far faces, once per shared edge", () => {
  const axes = [[2, 3, 6, 10], [1, 4, 8], [-3, 0, 2]];
  const grid = {x: axes[0], y: axes[1], z: axes[2]};
  for (const signs of [[1,1,1], [-1,1,-1], [-1,-1,-1]]) {
    const project = ([x,y,z]) => ({x: x + 10*z, y: y + 10*z, depth: signs[0]*x + signs[1]*y + signs[2]*z});
    const expected = [];
    for (let direction = 0; direction < 3; direction++) {
      const j = (direction + 1) % 3, k = (direction + 2) % 3;
      for (const a of axes[j]) for (const b of axes[k]) {
        if (a !== axes[j].at(signs[j] > 0 ? -1 : 0) && b !== axes[k].at(signs[k] > 0 ? -1 : 0)) continue;
        const point = [];
        point[j] = a; point[k] = b;
        point[direction] = axes[direction][0];
        const from = project(point);
        point[direction] = axes[direction].at(-1);
        const to = project(point);
        expected.push([from.x, from.y, to.x, to.y].join(","));
      }
    }
    const lines = [];
    const ctx = {save() {}, restore() {}, beginPath() {}, stroke() {}, moveTo(x,y) { lines.push([x,y]); },
      lineTo(x,y) { lines.at(-1).push(x,y); }};
    draw(ctx, grid, "iso", project, {width:200, height:200}, true);
    assert.deepEqual(lines.map(line => line.join(",")).sort(), expected.sort());
  }
});
