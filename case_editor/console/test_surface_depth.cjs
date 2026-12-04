const assert = require("node:assert/strict");
global.window = {devicePixelRatio: 1};
let frame;
const context = {
  createImageData: (w, h) => ({data: new Uint8ClampedArray(w*h*4)}),
  putImageData: image => { frame = image.data; },
};
global.document = {createElement: () => ({getContext: () => context})};
require("./viewport_core.js");
require("./surface_renderer.js");

const bounds = {min: [-1,-1,-1], max: [1,1,1], span: 2};
const rect = {width: 100, height: 100};
const view = {mode: "xy", zoom: 1, panX: 0, panY: 0, upAxis: "z", angleX: 0, angleY: 0};
const target = {drawImage() {}};
const face = {points: [-1,-1,0, 1,-1,0, 0,1,0], elems: [0,1,2]};
const marker = (z, plotColor = "purple") => ({points: [0,0,z], elems: [], plotColor});
function center(bodies, selection, triangles = true) {
  window.drawPicarSurface(target, rect, {bodies}, bounds, view, new Set(selection), true, triangles);
  return [...frame.slice(4*5050, 4*5050+4)];
}
// A selected rear point must disappear behind the *interior* of a front triangle.
assert.deepEqual(center([face, marker(-0.5, "blue")], [2]), [99,77,146,122]);
assert.deepEqual(center([marker(-0.5, "blue"), face], [1]), [99,77,146,122]);
assert.equal(center([face, marker(-0.5)], [2], false)[3], 0);
assert.deepEqual(center([face, marker(0.5, "blue")], [2]), [32,104,156,255]);
assert.deepEqual(center([face, marker(0.5, "blue")], []), [32,104,156,255]);
assert.deepEqual(center([marker(0.5), marker(-0.5)], [2]), [99,77,146,255]);
console.log("Front faces and points occlude rear points regardless of selection or file order.");

// Two coplanar triangles form a square. Its shared diagonal must disappear
// in both publication layers. A completely hidden body cannot add an outline.
const square = {points: [-.5,-.5,0, .5,-.5,0, .5,.5,0, -.5,.5,0], elems: [0,1,2, 0,2,3]};
const hidden = {points: [-.2,-.2,-1, .2,-.2,-1, 0,.2,-1], elems: [0,1,2]};
function render(faces, outlines, bodies = [square]) {
  window.drawPicarSurface(target, rect, {bodies}, bounds, view, new Set(), false, false, faces, outlines);
  return Buffer.from(frame);
}
const filled = render(true, false);
const blueFace = render(true, false, [{...square, plotColor: "blue"}]);
assert.ok(blueFace[4*5050+1] > blueFace[4*5050]);
assert.ok(blueFace[4*5050+2] > blueFace[4*5050+1]);
const reverse = {...square, elems: [2,1,0, 3,2,0]};
assert.deepEqual(render(true, false, [reverse]), filled);
assert.equal(filled[4*5050+3], 192);
assert.equal(filled[4*5049+3], 192);
const contour = render(false, true);
assert.equal(contour[4*(100*200+100)+3], 0);
assert.equal(contour[4*(100*200+58)+3], 255);
assert.deepEqual(render(false, true, [square, hidden]), contour);
assert.equal(render(true, true)[4*(100*200+100)+3], 192);
