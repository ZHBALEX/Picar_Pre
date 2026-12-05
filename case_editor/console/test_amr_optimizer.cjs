// Run with Playwright Core and PICAR_TEST_BROWSER pointing to a Chromium executable.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");

async function test(page) {
  await page.setContent('<button data-amr-optimize></button><section id="optimizer" hidden></section>');
  await page.addScriptTag({ path: path.join(__dirname, "amr_optimizer.js") });
  await page.evaluate(() => {
    const block = { id: 4, start: [1, 1, 1], end: [9, 9, 9] };
    const proposed = { ...block, start: [1, 0, 1], end: [9, 10, 9] };
    const before = { start: 1, end: 9, actual: [0.5, 9.5], nodes: 19, low: 2, high: 10, halvings: 1, steps: 1 };
    const after = { start: 0, end: 10, actual: [-0.5, 10.5], nodes: 33, low: 1, high: 11, halvings: 5, steps: 2 };
    const same = { before, after: before, start_cells: 0, end_cells: 0 };
    const moved = { before, after, start_cells: -1, end_cells: 1 };
    const child = { id: 5, start: [2, 2, 2], end: [5, 5, 5] };
    const response = {
      changed: true, roundtrip_verified: true,
      amr: { resize: 0, layers: [{ layer: 1, blocks: [proposed] }, { layer: 2, blocks: [child] }] },
      weak_axes: [{block_id: 4, axis: "x", steps: 1, reason: "Axis locked."}],
      blocks: [
        { id: 4, axes: { x: { ...same, after: { ...before, edge_ties: ["start"] } }, y: moved, z: same },
          before_nodes: [19, 19, 19], after_nodes: [19, 33, 19], before_halvings: [1, 1, 1], after_halvings: [1, 5, 1] },
        { id: 5, axes: { x: same, y: same, z: moved },
          before_nodes: [19, 19, 19], after_nodes: [19, 19, 33], before_halvings: [1, 1, 1], after_halvings: [1, 1, 5] },
      ],
    };
    window.applied = [];
    const optimizer = window.PicarAmrOptimizer.create(document.querySelector("#optimizer"), {
      preview: (...args) => {
        window.args = args;
        return new Promise(resolve => { window.finish = () => resolve(response); });
      },
      apply: (...args) => window.applied.push(args),
      overlay: candidate => { window.overlay = candidate; },
      unavailable: () => "",
      selected: () => block,
      valid: () => true,
    });
    document.querySelector("[data-amr-optimize]").onclick = () => optimizer.open(block);
  });
  const control = selector => page.locator(selector);
  await control("[data-amr-optimize]").click();
  await control('[data-mode="x"]').selectOption("locked");
  await control('[data-limit="z"]').fill("4");
  await control("[data-preview]").click();
  assert.deepEqual(await page.evaluate(() => window.args), [4, {
    x: { mode: "locked", max_move: 0 }, y: { mode: "center", max_move: 2 }, z: { mode: "center", max_move: 4 },
  }, 1, "hierarchy"]);
  // Editing an option while computing must discard the stale response.
  await control('[data-limit="y"]').fill("3");
  await page.evaluate(() => window.finish());
  assert.equal(await control("[data-apply]").isDisabled(), true);
  assert.equal(await control("[data-report]").innerText(), "");
  await control("[data-preview]").click();
  await page.evaluate(() => window.finish());
  const movement = await control("[data-report] table").first().locator("tbody tr").nth(1).locator("td").allTextContents();
  assert.deepEqual(movement, ["Y", "-1", "+1", "1 → 2 (+1)"]);
  assert.match(await control("[data-report]").innerText(), /Block 4, X: 1 estimated coarsening step/);
  assert.match(await control("[data-report]").innerText(), /Block 4, X start: the written coordinate/);
  assert.match(await control("[data-report]").innerText(), /Block 5 · face shifts/);
  assert.match(await control("[data-report]").innerText(), /Saved-format replay/);
  assert.equal(await page.evaluate(() => window.applied.length), 0);
  assert.deepEqual(await page.evaluate(() => window.overlay.map(b => [b.id, b.moved, b.after.end])), [
    [4, true, [9.5, 10.5, 9.5]], [5, true, [9.5, 9.5, 10.5]],
  ]);
  await control("[data-scope]").selectOption("selected");
  assert.equal(await control("[data-apply]").isDisabled(), true);
  assert.equal(await page.evaluate(() => window.overlay), null);
  await control("[data-preview]").click();
  assert.equal(await page.evaluate(() => window.args[3]), "selected");
  await page.evaluate(() => window.finish());
  await control("[data-apply]").click();
  assert.equal(await control("#optimizer").isHidden(), true);
  assert.deepEqual(await page.evaluate(() => [window.applied[0][0].resize, window.applied[0][1], window.overlay]), [0, 4, null]);
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.PICAR_TEST_BROWSER });
  try {
    await test(await browser.newPage());
    console.log("AMR optimizer controls, stale preview, axis deltas and draft apply passed.");
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
