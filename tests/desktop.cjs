// Optional packaged Windows regression test. Supply the EXE and a new test directory.
const { _electron: electron } = require(process.env.PLAYWRIGHT_PACKAGE || "playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const app = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3]);
fs.mkdirSync(out);
const options = {
  executablePath: app,
  env: {
    ...process.env,
    CADMOTION_TEST_HIDDEN: "1",
    PATH: process.env.SystemRoot + "/System32;" + process.env.SystemRoot,
  },
  timeout: 40000,
};
async function session(args, test) {
  const a = await electron.launch({ ...options, args });
  const messages = [],
    proc = a.process();
  try {
    const p = await a.firstWindow({ timeout: 40000 });
    p.setDefaultTimeout(15000);
    p.on("pageerror", (e) => messages.push(String(e)));
    await p.waitForLoadState("domcontentloaded");
    await test(p, a, proc);
    assert.deepEqual(messages, []);
  } finally {
    if (proc.exitCode == null) await a.close().catch(() => {});
  }
}
async function close(proc) {
  if (proc.exitCode != null) return;
  await Promise.race([
    new Promise((r) => proc.once("exit", r)),
    new Promise((_, e) => setTimeout(() => e(Error("application did not exit")), 20000).unref()),
  ]);
}
const receipt = (name) => JSON.parse(fs.readFileSync(path.join(out, name + ".result.json"), "utf8"));
async function checkOrbit(p) {
  // Check the projected axes rendered by the viewer, independent of camera internals.
  const view = await p.locator("#view canvas").boundingBox();
  const x = view.x + view.width / 2,
    h = view.height;
  async function axes(expected) {
    await p.waitForFunction(
      (values) =>
        values.every(([id, cx, cy]) => {
          const circle = document.querySelector('#axis [data-dir="' + id + '"] circle');
          return (
            circle &&
            Math.abs(circle.cx.baseVal.value - 46 - 30 * cx) < 0.5 &&
            Math.abs(circle.cy.baseVal.value - 46 - 30 * cy) < 0.5
          );
        }),
      expected,
      { timeout: 4000 },
    );
  }
  const front = [
    [1, 1, 0],
    [2, 0, 0],
    [3, 0, -1],
  ];
  const back = [
    [1, 1, 0],
    [2, 0, 0],
    [3, 0, 1],
  ];
  const home = await p.locator("#axis").getAttribute("data-svg");
  for (const sign of [1, -1]) {
    await p.click("#frontView");
    await axes(front);
    const y = view.y + h * (sign > 0 ? 0.25 : 0.75);
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (const angle of [85, 90, 95, 120, 180]) {
      const rad = (sign * angle * Math.PI) / 180;
      await p.mouse.move(x, y + (sign * h * angle) / 360, { steps: 3 });
      await axes([
        [1, 1, 0],
        [2, 0, -Math.sin(rad)],
        [3, 0, -Math.cos(rad)],
      ]);
    }
    await p.mouse.up();
  }
  await p.mouse.move(x, view.y + h / 2);
  const scale = () =>
    p
      .locator("#ruler")
      .evaluate((el) => parseFloat(el.style.width) / parseFloat(el.nextElementSibling.textContent));
  const initial = await scale();
  await p.mouse.wheel(0, -250);
  await p.waitForFunction((before) => {
    const el = document.querySelector("#ruler");
    return parseFloat(el.style.width) / parseFloat(el.nextElementSibling.textContent) > before * 1.05;
  }, initial);
  await p.mouse.down({ button: "right" });
  await p.mouse.move(x + 55, view.y + h / 2 + 20, { steps: 3 });
  await p.mouse.up({ button: "right" });
  await axes(back);
  await p.keyboard.press("f");
  await p.waitForFunction((before) => {
    const el = document.querySelector("#ruler");
    return (
      Math.abs(parseFloat(el.style.width) / parseFloat(el.nextElementSibling.textContent) - before) < 0.01
    );
  }, initial);
  await axes(back);
  // A horizontal quarter turn follows the inverted camera's screen axes.
  const y = view.y + h / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + h / 4, y, { steps: 5 });
  await axes([
    [1, 0, 0],
    [2, 1, 0],
    [3, 0, 1],
  ]);
  await p.mouse.move(x, y, { steps: 5 });
  await p.mouse.up();
  await axes(back);
  assert.equal(await p.locator(".node.sel").count(), 0);
  await p.keyboard.press("h");
  await p.waitForFunction((svg) => document.querySelector("#axis").dataset.svg === svg, home);
  console.log("PASS top/bottom crossing, inverted horizontal drag, zoom, fit and home");
}

async function main() {
  const args = ["--output-dir", out, "--prompt", "请标注板厚和装配间隙"];
  const input = process.argv[4] && path.resolve(process.argv[4]);
  await session(
    [...args, "--name", "section", ...(input ? ["--input", input] : [])],
    async (p, a, proc) => {
      await p.waitForSelector("#request");
      assert.equal(await p.evaluate(() => typeof window.cmReview), "undefined");
      assert.equal(await p.locator("#request").textContent(), "请标注板厚和装配间隙");
      if (!input) await p.click("#demo");
      await p.waitForSelector("[data-item]");
      assert.equal(fs.existsSync(path.join(out, "section.result.json")), false);
      await p.click("#done");
      await close(proc);
    },
  );
  const data = receipt("section");
  assert.equal(data.status, "completed");
  assert.ok(fs.statSync(data.png).size > 25000);
  const sketch = JSON.parse(fs.readFileSync(data.json, "utf8"));
  assert.equal(sketch.unit, "mm");
  assert.equal(sketch.items.length, data.items);
  assert.ok(sketch.items.filter((o) => o.kind === "dim").every((o) => Number.isFinite(o.value_mm)));
  console.log("Delivered", data);
  await session([...args, "--name", "cancel"], async (p, a, proc) => {
    await p.waitForSelector("#request");
    await a.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await close(proc);
  });
  assert.equal(receipt("cancel").status, "cancelled");
  assert.ok(!fs.existsSync(path.join(out, "cancel.png")));
  await session(["--preview"], async (p, a) => {
    await p.waitForSelector('#count:text-is("5")', { timeout: 48000 });
    await p.waitForSelector(".groupRow .bodyRow .node");
    assert.equal(await p.locator("#tree > .groupRow").count(), 2);
    // Use the full-width viewport for the existing pointer fixtures.
    if (await p.locator("#pageBar").isVisible()) await p.click("#togglePages");
    await checkOrbit(p);
    const first = p.locator(".groupRow").first();
    await first.locator(".groupEye").click();
    assert.equal(await p.locator(".node.off").count(), 3);
    await first.locator(".groupEye").click();
    await p.click("#tagToggle");
    const matched = p.locator(".tagRow").filter({ hasText: "滑动配合" }).locator(".tagEye");
    await matched.click();
    assert.equal(await p.locator(".node.off").count(), 3);
    await matched.click();
    await p.click("#reviewToggle");
    await p.click("[data-tool=plane]");
    await p.mouse.click(605, 340);
    await p.waitForSelector(".planeRoot");
    await p.click("[data-tool=pen]");
    await p.mouse.move(578, 329);
    await p.mouse.down();
    await p.mouse.move(674, 339, { steps: 5 });
    await p.mouse.up();
    await p.click("[data-tool=select]");
    await p.mouse.click(623, 334);
    await p.waitForSelector("#reviewList article.focus");
    await p.click("[data-tool=note]");
    await p.mouse.click(697, 388);
    await p.waitForSelector("#reviewList > .pointRoot.draftPoint");
    await p.fill("#reviewText", "核对安装面");
    await p.click("#reviewForm button[type=submit]");
    await p.waitForSelector("#reviewList > .pointRoot > article");
    assert.equal(await p.locator("#reviewList > .planeRoot > article").count(), 1);
    assert.equal(await p.locator(".planeRoot .pointRoot").count(), 0);
    await p.waitForSelector('#reviewStatus:has-text("示例批注仅保留")');
    console.log("PASS independent point and plane roots");
    await p.click("#reviewDone");
    console.log("PASS group and tag visibility, reference plane and annotation pick");
    const downloads = [];
    p.on("download", (d) => downloads.push(d.suggestedFilename()));
    // Use the real isolated preload and IPC. Replace only the last OS write during tests.
    await a.evaluate(({ clipboard, nativeImage }) => {
      globalThis.savedSizes = [];
      clipboard.write = async ([item]) => {
        if (item.types.join() !== "image/png") throw Error("Wrong clipboard format");
        const data = await item.getType("image/png");
        const bitmap = nativeImage.createFromBuffer(Buffer.from(await data.arrayBuffer()));
        globalThis.savedSizes.push(bitmap.getSize());
      };
    });
    await p.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
      if (!window.cmReview || window.cmDesktop) throw Error("Incorrect preview bridge");
    });
    await p.click("#capture");
    await p.waitForSelector('#notify:has-text("截图已复制到剪贴板")');
    const sizes = await a.evaluate(() => globalThis.savedSizes);
    assert.equal(sizes.length, 1);
    assert.ok(sizes[0].width > 800 && sizes[0].height > 600);
    assert.equal(downloads.length, 0);
    assert.equal(
      await p.evaluate(async () => {
        try {
          await window.cmReview.copyPng(new ArrayBuffer(4));
          return false;
        } catch (e) {
          return e.message.includes("请再次点击");
        }
      }),
      true,
    );
    console.log("PASS Electron clipboard bridge", sizes);
    const opened = a.waitForEvent("window", { timeout: 16000 });
    await p.click("#sketchLink");
    const editor = await opened;
    await editor.waitForSelector("[data-tool=sheet]");
    console.log("PASS CAD preview and sketch link");
  });
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
