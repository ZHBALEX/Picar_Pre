// Run with Node, Playwright, Chromium and the repository's Python dependencies.
// Optional PICAR_TEST_BROWSER and PICAR_TEST_PYTHON specify the executables.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { chromium } = require("playwright");

const repo = path.resolve(__dirname, "../..");
const panel = (page, name) => page.locator(`[data-panel="${name}Panel"]`).click();
const body = (page, id) => page.locator(`[data-body-slot="${id}"]`);
const block = (page, id) => page.locator(`[data-amr-id="${id}"]`);

async function center(locator, fractionY = 0.5) {
  const { x, y, width, height } = await locator.boundingBox();
  return { x: x + width / 2, y: y + height * fractionY };
}

async function dragOnto(page, drag, source, target, targetY = 0.5) {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  await drag(page, await center(source), await center(target, targetY));
}

async function mouseDrag(page, start, end) {
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 10 });
  await page.mouse.up();
}

async function touchDrag(page, start, end) {
  const session = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  try {
    await send("touchStart", [start]);
    for (let i = 1; i <= 8; i++) {
      await send("touchMove", [{ x: start.x + (end.x - start.x) * i / 8, y: start.y + (end.y - start.y) * i / 8 }]);
    }
    await send("touchEnd", []);
  } finally {
    await session.detach();
  }
}

async function posted(page, route, action) {
  const [response] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === route && r.request().method() === "POST"),
    action(),
  ]);
  assert.equal(response.ok(), true, await response.text());
  return response.json();
}

function createCase(dir) {
  const surface = Array.from({ length: 3 }, (_, i) =>
    `3 1\n1 ${i + 1} 0 0\n2 ${i + 1} 1 0\n3 ${i + 1} 0 1\n1 1 2 3\n-100 -100 -100\n`);
  fs.writeFileSync(path.join(dir, "unstruc_surface_in.dat"), surface.join(""));
  const amr = ["1 AMR_RESIZE", "===== AMR Layer 1 =====", "4"];
  for (let id = 1; id <= 4; id++) {
    amr.push(`${id} 1 ${id} 0 0 ${id + 4} 4 4 0 ${id * 10} 97 ! original-${id}`);
  }
  fs.writeFileSync(path.join(dir, "amr_in.dat"), amr.join("\n") + "\n");
}

async function testGeometry(page, dir) {
  await panel(page, "geometry");
  const order = () => fs.readFileSync(path.join(dir, "unstruc_surface_in.dat"), "utf8")
    .split(/\r?\n/).filter(line => /^\s*1\s+\d+\s+0\s+0\s*$/.test(line)).map(line => Number(line.trim().split(/\s+/)[1]));
  const move = async (drag, source, dest, y) => {
    await page.waitForSelector('#bodyList [data-reorderable="true"]');
    await posted(page, "/api/geometry/move", () =>
      dragOnto(page, drag, body(page, source).locator(".body-grip"), body(page, dest), y));
    await page.waitForSelector('#bodyList [data-reorderable="true"]');
  };
  await body(page, 1).locator("input").check();
  await page.getByRole("button", { name: "Blue", exact: true }).click();
  await body(page, 1).locator("input").uncheck();
  await move(mouseDrag, 1, 2, 0.25);
  assert.deepEqual(order(), [2, 1, 3]);
  assert.equal(await body(page, 2).locator(".body-swatch").getAttribute("aria-label"), "blue");
  await move(touchDrag, 3, 1, 0.75);
  assert.deepEqual(order(), [3, 2, 1]);
  await page.reload();
  await panel(page, "geometry");
  assert.equal(await body(page, 3).locator(".body-swatch").getAttribute("aria-label"), "blue");
  assert.equal(await body(page, 1).locator(".body-swatch").getAttribute("aria-label"), "purple");
}

async function testAmr(page, dir) {
  await panel(page, "amr");
  const filename = path.join(dir, "amr_in.dat");
  const before = fs.readFileSync(filename, "utf8");
  const add = name => page.locator(`[data-amr-action="add-${name}"]`).click();
  const save = () => posted(page, "/api/amr/save", () => page.locator("#saveAmr").click());
  const gesture = (drag, source, target) => dragOnto(page, drag, block(page, source).locator(".amr-grip"), target);
  const childZone = id => page.locator(`[data-amr-child-drop="${id}"]`);
  await add("root");
  await page.locator('[data-amr-field="start.0"]').fill("-12.34");
  await block(page, 1).click();
  await add("child");
  await gesture(mouseDrag, 5, block(page, 1));
  assert.equal(fs.readFileSync(filename, "utf8"), before);
  await save();
  const rows = fs.readFileSync(filename, "utf8").split(/\r?\n/).filter(line => /^\d+\s+\d+\s+/.test(line));
  const fields = line => line.split("!")[0].trim().split(/\s+/).map(Number);
  assert.deepEqual(rows.map(line => fields(line).slice(0, 2)), [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 2]]);
  assert.equal(fields(rows[0])[2], -12.34);
  for (let i = 1; i <= 4; i++) {
    assert.deepEqual(fields(rows[i]), [i + 1, 1, i, 0, 0, i + 4, 4, 4, 0, i * 10, 97]);
    assert.ok(rows[i].endsWith(`! original-${i}`));
  }
  await page.reload();
  await panel(page, "amr");
  await block(page, 6).click();
  const parent = page.locator("[data-amr-parent-select]");
  assert.equal(await parent.inputValue(), "2");

  const structure = async () => {
    const response = await page.request.get(new URL("/api/amr", page.url()).href);
    const amr = await response.json();
    return amr.layers.map(layer => layer.blocks.map(b => [b.id, b.parent]));
  };

  // Move the former first root (now 2) and its child (6) under root 1.
  const beforeNesting = fs.readFileSync(filename, "utf8");
  await gesture(mouseDrag, 2, childZone(1));
  assert.equal(await block(page, 5).getAttribute("aria-pressed"), "true");
  assert.equal(await parent.inputValue(), "1");
  assert.equal(fs.readFileSync(filename, "utf8"), beforeNesting);
  await save();
  assert.deepEqual(await structure(), [[[1, 1], [2, 1], [3, 1], [4, 1]], [[5, 1]], [[6, 5]]]);
  assert.match(fs.readFileSync(filename, "utf8"), /^5\s+1\s+1 0 0 5 4 4 0 10 97 ! original-1$/m);
  await page.reload();
  await panel(page, "amr");
  await block(page, 6).click();
  assert.equal(await parent.inputValue(), "5");

  // Placing the top ancestor under its grandchild must leave the draft clean.
  await gesture(mouseDrag, 1, childZone(6));
  assert.equal(await page.locator("#saveAmr").isDisabled(), true);
  await block(page, 1).click();
  assert.equal(await parent.inputValue(), "root");

  // Touch the same explicit child zone to change the branch's parent. Then
  // promote it via Base grid and reload to check numbering and base convention.
  await gesture(touchDrag, 5, childZone(3));
  assert.equal(await parent.inputValue(), "3");
  await save();
  assert.deepEqual(await structure(), [[[1, 1], [2, 1], [3, 1], [4, 1]], [[5, 3]], [[6, 5]]]);
  await gesture(touchDrag, 5, page.locator("[data-amr-root-drop]"));
  assert.equal(await parent.inputValue(), "root");
  await save();
  assert.deepEqual(await structure(), [[[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], [[6, 5]]]);
  await page.reload();
  await panel(page, "amr");
  await block(page, 6).click();
  assert.equal(await parent.inputValue(), "5");
  await parent.selectOption("1");
  await save();
  assert.match(fs.readFileSync(filename, "utf8"), /^6\s+1\s+/m);
}

async function testCleanup(page, dir) {
  const amrFile = path.join(dir, "amr_in.dat");
  const serverAmr = () => fs.readFileSync(amrFile, "utf8");
  const selectBody = id => page.locator(`[data-body-id="${id}"]`);
  const removeBlock = id => page.locator(`#removeAmr input[value="${id}"]`);
  const ready = () => page.waitForSelector('#bodyList [data-reorderable="true"]');
  await panel(page, "geometry");
  await selectBody(1).check();
  await page.getByText("Duplicate bodies", { exact: true }).click();
  await page.locator('#copyAmr input[value="6"]').check();
  const copied = await posted(page, "/api/geometry/duplicate", () => page.locator("#duplicateBodies").click());
  const copiedBody = copied.selected_ids[0];
  const copiedBlock = copied.amr_copies[6];
  await ready();
  await page.getByText("Remove bodies", { exact: true }).click();
  assert.equal(await selectBody(copiedBody).isChecked(), true);
  assert.equal(await removeBlock(copiedBlock).isChecked(), true);
  await selectBody(2).check();
  assert.equal(await removeBlock(copiedBlock).isChecked(), false);
  await selectBody(2).uncheck();
  await removeBlock(1).check();
  const beforeCancel = serverAmr();
  const dialogAndClick = async (button, accept) => {
    const dialog = page.waitForEvent("dialog");
    const click = button.click();
    const prompt = await dialog;
    const message = prompt.message();
    if (accept) await prompt.accept();
    else await prompt.dismiss();
    await click;
    return message;
  };
  const remove = page.locator("#removeBodies");
  const cancelled = await dialogAndClick(remove, false);
  assert.match(cancelled, new RegExp(`AMR blocks 1, 6, ${copiedBlock} \\(including descendants\\)`));
  assert.equal(serverAmr(), beforeCancel);
  await removeBlock(1).uncheck();
  await removeBlock(copiedBlock).check();
  const removed = await posted(page, "/api/geometry/remove", () => dialogAndClick(remove, true));
  assert.deepEqual(removed.removed_ids, [copiedBody]);
  assert.deepEqual(removed.removed_amr_ids, [copiedBlock]);
  await ready();
  assert.equal(await page.locator("[data-body-slot]").count(), 3);

  await panel(page, "amr");
  await page.locator('[data-amr-action="add-root"]').click();
  assert.match(await page.locator("#amrStatus").textContent(), /AMR draft: 2 layers, 7 blocks · Saved: 2 layers, 6 blocks/);
  await panel(page, "geometry");
  assert.equal(await page.locator("#copyAmr input").first().isDisabled(), true);
  assert.equal(await page.locator("#removeAmr input").first().isDisabled(), true);
  // Change only the saved file, then trigger the ordinary refresh following a body-only operation.
  fs.appendFileSync(amrFile, "\n");
  const changed = serverAmr();
  await selectBody(1).check();
  await posted(page, "/api/geometry/duplicate", () => page.locator("#duplicateBodies").click());
  await ready();
  assert.match(await page.locator("#geometryAmrStatus").textContent(), /saved AMR changed on disk/);
  await panel(page, "amr");
  assert.equal(await page.locator("[data-amr-id]").count(), 7);
  assert.equal(await page.locator("#saveAmr").isDisabled(), true);
  await dialogAndClick(page.locator("#loadCase"), false);
  assert.equal(await page.locator("[data-amr-id]").count(), 7);
  await dialogAndClick(page.locator("#reloadAmr"), true);
  await page.waitForFunction(() => document.querySelector("#amrStatus").textContent === "Saved AMR: 2 layers, 6 blocks");
  assert.equal(await page.locator("[data-amr-id]").count(), 6);
  assert.equal(serverAmr(), changed);

  await page.route("**/api/report*", async route => {
    const response = await route.fetch();
    const report = await response.json();
    delete report.geometry_coordinated_remove;
    await route.fulfill({ response, json: report });
  });
  await page.locator("#loadCase").click();
  await panel(page, "geometry");
  await selectBody(1).check();
  await page.waitForSelector("#removeBodiesHint:visible");
  assert.equal(await remove.isDisabled(), true);
}

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "picar-sidebar-"));
  let server, browser;
  try {
    createCase(dir);
    const script = [
      "from pathlib import Path", "import sys",
      "from case_editor.run_picar_console import make_handler, ThreadingHTTPServer",
      "with ThreadingHTTPServer(('127.0.0.1', 0), make_handler(Path(sys.argv[1]))) as server:",
      "    print(server.server_port, flush=True)", "    server.serve_forever()",
    ].join("\n");
    server = spawn(process.env.PICAR_TEST_PYTHON || "python", ["-B", "-c", script, dir],
      { cwd: repo, stdio: ["ignore", "pipe", "inherit"], windowsHide: true });
    const lines = createInterface({ input: server.stdout });
    const [port] = await Promise.race([once(lines, "line"), once(server, "exit").then(() => { throw Error("Server exited before startup"); })]);
    browser = await chromium.launch({ executablePath: process.env.PICAR_TEST_BROWSER });
    const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, hasTouch: true });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/`);
    await testGeometry(page, dir);
    await testAmr(page, dir);
    await testCleanup(page, dir);
    assert.deepEqual(errors, []);
    console.log("Sidebar sorting, AMR parenting, coordinated removal and draft preservation passed.");
  } finally {
    if (browser) await browser.close();
    if (server?.pid && server.exitCode === null && !server.signalCode) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
