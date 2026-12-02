// Run with: node --test mesh/test__mesh_preview.cjs
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const { test } = require("node:test");

function loadFunctions(file, names, globals = {}) {
  const source = readFileSync(path.join(__dirname, "..", file), "utf8");
  const context = vm.createContext(globals);
  for (const name of names) {
    const match = source.match(new RegExp(`  function ${name}\\([^]*?\\n  }`));
    assert.ok(match, name);
    vm.runInContext(match[0], context);
  }
  return context;
}

const configs = [
  { axis: "x", end: 12, center: 7.5, denseLength: 1.06, denseCount: 196, leftLayerLength: .15, rightLayerLength: .8, leftStretch: 19, leftUniform: 16, rightUniform: 96, rightStretch: 57 },
  { axis: "y", end: 5, center: 2.5, denseLength: .38, denseCount: 96, leftLayerLength: .04, rightLayerLength: .04, leftStretch: 9, leftUniform: 8, rightUniform: 8, rightStretch: 7 },
  { axis: "z", end: 5, center: 2.5, denseLength: .3, denseCount: 80, leftLayerLength: .16, rightLayerLength: .16, leftStretch: 17, leftUniform: 24, rightUniform: 24, rightStretch: 15 },
].map(cfg => ({ ...cfg, start: 0, denseStart: cfg.center - cfg.denseLength / 2, denseEnd: cfg.center + cfg.denseLength / 2 }));

for (const file of ["case_editor/console/app.js", "mesh/editor/app.js"]) {
  test(`${file}: XYZ preview matches reference coordinates`, () => {
    const consolePreview = file.startsWith("case_editor");
    const context = loadFunctions(file, ["uniformSizes", "splitLayerLengths", "smoothStretchSizes", consolePreview ? "makeAxisNodesFromControls" : "makeAxisNodes"], {
      readAxisControls: axis => configs.find(cfg => cfg.axis === axis),
    });
    for (const cfg of configs) {
      const actual = consolePreview ? context.makeAxisNodesFromControls(cfg.axis) : context.makeAxisNodes(cfg);
      const expected = readFileSync(path.join(__dirname, "tests/fixtures/jackfish_twolayers", `${cfg.axis}grid.dat`), "utf8")
        .trim().split(/\r?\n/).map(line => Number(line.trim().split(/\s+/)[1]));
      assert.equal(actual.length, expected.length);
      actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]) < 5e-12));
    }
  });
}

test("console: scaled input fills physical controls and serializes back", () => {
  const controls = {};
  const context = loadFunctions("case_editor/console/app.js", ["fillMeshControls", "readMeshParams"], {
    state: {}, el: { scaleRef: {}, relax: {}, meshGeneratePlot: {}, meshPreplot: {} },
    previewStarts: () => ({ x: -3, y: 4, z: 1.5 }),
    fillAxis: (axis, cfg) => { controls[axis] = cfg; },
    readAxisControls: axis => controls[axis],
    validateAxisControls: () => {},
    numValue: el => Number(el.value),
  });
  context.fillMeshControls({ scale_ref: 2, Lx: 12, x_center_dense: 7.5, Lx_dense: 1.06, len_left: .15 });
  assert.equal(controls.x.end, 21);
  assert.ok(Math.abs(controls.x.denseStart - 10.94) < 1e-12);
  const params = context.readMeshParams();
  assert.equal(params.scale_ref, 2);
  assert.equal(params.Lx, 12);
  assert.equal(params.x_center_dense, 7.5);
  assert.ok(Math.abs(params.Lx_dense - 1.06) < 1e-12);
  assert.equal(params.len_left, .15);
});

test("console: grid-file import recovers layers and previews the same coordinates", () => {
  const mesh = {};
  for (const axis of "xyz") {
    mesh[axis] = readFileSync(path.join(__dirname, "tests/fixtures/jackfish_twolayers", `${axis}grid.dat`), "utf8")
      .trim().split(/\r?\n/).map(line => Number(line.trim().split(/\s+/)[1]));
  }
  const controls = {};
  const context = loadFunctions("case_editor/console/app.js", ["inferDenseRange", "axisParamsFromValues", "defaultMeshParams", "paramsFromCurrentGrid", "fillMeshControls", "makeAxisNodesFromControls", "uniformSizes", "smoothStretchSizes", "splitLayerLengths"], {
    DENSE_UNIFORM_RATIO: 1.05, DENSE_SPACING_TOLERANCE: 1e-9,
    state: { mesh }, el: { scaleRef: {}, relax: {}, meshGeneratePlot: {}, meshPreplot: {} },
    previewStarts: () => ({ x: 0, y: 0, z: 0 }),
    fillAxis: (axis, cfg) => { controls[axis] = cfg; },
    readAxisControls: axis => controls[axis],
  });
  context.fillMeshControls(context.paramsFromCurrentGrid());
  for (const expected of configs) {
    for (const key of ["leftStretch", "leftUniform", "denseCount", "rightUniform", "rightStretch"]) {
      assert.equal(controls[expected.axis][key], expected[key], `${expected.axis}.${key}`);
    }
    const actual = context.makeAxisNodesFromControls(expected.axis);
    actual.forEach((value, i) => assert.ok(Math.abs(value - mesh[expected.axis][i]) < 5e-12));
  }
});
