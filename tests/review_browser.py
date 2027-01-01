"""Optional Edge integration test. Run with Playwright and pass the CAD Python executable."""

import base64
import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"


def exercise(page, folder, model, url):
    loc = page.locator
    errors = []
    downloads = []
    page.on("download", lambda d: downloads.append(d.suggested_filename))
    # Capture the clipboard payload in memory without touching the developer's clipboard.
    page.add_init_script("""
      window.attempts = [];
      Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{
        async write(items) {
          if (!navigator.userActivation.isActive) throw Error('missing user gesture');
          if (window.deny) throw new DOMException('Blocked by browser', 'NotAllowedError');
          if (items.length !== 1 || items[0].types.join() !== 'image/png') throw Error('Not a PNG');
          const blob=await items[0].getType('image/png');
          window.copied=await new Promise(resolve=>{
            const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(blob);
          });
          window.attempts.push(blob.size);
          document.body.dataset.copied='true';
        }
      }});
    """)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("dialog", lambda dlg: dlg.accept())
    page.set_default_timeout(12000)
    path = model.with_name(model.name + ".cadmotion.json")

    def marks():
        return json.loads(path.read_text("utf-8"))["items"]

    def synced():
        expect(loc("#reviewStatus")).to_contain_text("已保存")

    def comment(x, y, text, color):
        page.mouse.click(x, y)
        loc("#reviewText").fill(text)
        loc("#noteColors button").nth(color).click()
        loc("#reviewForm [type=submit]").click()
        expect(loc("#reviewDialog")).to_be_hidden()
        synced()

    def drag(points):
        page.mouse.move(*points[0])
        page.mouse.down()
        for pt in points[1:]:
            page.mouse.move(*pt, steps=3)
        page.mouse.up()

    def draw(points, tool, color):
        loc("[data-tool=" + tool + "]").click()
        loc("#reviewColors button").nth(color).click()
        drag(points)
        synced()

    def capture(name):
        page.evaluate("window.copied=null;delete document.body.dataset.copied")
        loc("#capture").click()
        expect(loc("body")).to_have_attribute("data-copied", "true")
        expect(loc("#notify")).to_contain_text("截图已复制到剪贴板")
        data = base64.b64decode(page.evaluate("window.copied.split(',')[1]"))
        (folder / (name + ".png")).write_bytes(data)
        assert not downloads
        assert data.startswith(b"\x89PNG") and len(data) > 40000
        return struct.unpack(">II", data[16:24])

    # The pointer fixtures below use the full-width viewport.
    page.add_init_script("sessionStorage.setItem('cadmotion.pages','closed')")
    page.goto(url)
    expect(loc("#capture")).to_be_enabled(timeout=45000)
    dimensions = capture("clean")
    assert dimensions == (1786, 1368), dimensions
    page.keyboard.press("a")
    expect(loc("#reviewPanel")).to_be_visible()
    comment(517, 315, "安装孔距 24 × 28 mm\n请核对转接板孔位", 1)
    comment(917, 447, "单侧间隙 0.30 mm\n检查全行程是否顺畅", 0)
    comment(474, 435, "底板边缘加大圆角，方便握持", 2)
    assert [m["part"] for m in marks()] == ["工作台", "后导轨", "底板"], marks()
    assert not json.loads(path.read_text("utf-8"))["planes"]
    assert all("pointId" in m and "planeId" not in m for m in marks())
    expect(loc("#reviewList > .pointRoot")).to_have_count(3)
    # Move the first card, keeping its 3D attachment point fixed.
    before = marks()[0]
    drag([(390, 245), (338, 170)])
    synced()
    assert marks()[0]["offset"] != [0, 0] and marks()[0]["points"] == before["points"]
    drag([(386, 377), (355, 587)])
    synced()
    draw([(837, 186), (732, 305)], "arrow", 1)
    draw(
        [(963 + 44 * math.cos(i * 0.2), 479 + 19 * math.sin(i * 0.2)) for i in range(33)], "pen", 0
    )
    assert len(marks()) == 5 and marks()[3]["part"] == "工作台", marks()[3]
    loc("#reviewUndo").click()
    synced()
    assert len(marks()) == 4
    loc("#reviewRedo").click()
    synced()
    assert len(marks()) == 5
    expect(loc("#notify")).to_be_hidden()
    page.screenshot(path=folder / "workspace.png")
    assert capture("review") == dimensions
    page.evaluate("window.deny=true")
    loc("#capture").click()
    expect(loc("#copyDialog")).to_be_visible()
    loc("#copyPreview").evaluate("img => img.decode()")
    expect(loc("#copyReason")).to_contain_text("复制图片")
    assert not downloads
    page.evaluate("window.deny=false;window.copied=null")
    loc("#copyRetry").click()
    expect(loc("#copyDialog")).to_be_hidden()
    assert (
        base64.b64decode(page.evaluate("window.copied.split(',')[1]"))
        == (folder / "review.png").read_bytes()
    )
    loc("#reviewDone").click()
    expect(loc("#reviewLayer")).to_be_visible()
    page.mouse.click(351, 163)
    expect(loc("#dialog pre")).to_contain_text("请核对转接板孔位")
    loc("#close").click()
    loc("#reviewVisible").click()
    expect(loc("#reviewLayer")).to_be_hidden()
    assert capture("including-hidden") == dimensions
    assert (folder / "review.png").read_bytes() == (folder / "including-hidden.png").read_bytes()
    loc("#reviewVisible").click()
    loc("#markers button").nth(1).click()
    capture("moved")
    assert (folder / "review.png").read_bytes() != (folder / "moved.png").read_bytes()
    loc("#frontView").click()
    capture("front")
    drag([(627, 372), (732, 432)])
    capture("orbit")
    loc("#reset").click()
    loc("#markers button").first.click()
    loc('.part[title="底板"]').click()
    loc("#isolate").click()
    assert capture("isolated")[1] > dimensions[1]
    loc("#restoreVisibility").click()
    loc("#clip").click()
    capture("section")
    loc("#unclip").click()
    loc("#assemble").click()
    loc("#stageSelect").select_option("1")
    capture("sequence")
    loc("#normal").click()
    page.reload()
    expect(loc("#reviewCount")).to_have_text("5", timeout=30000)
    loc("#reviewToggle").click()
    loc("#reviewList .pointRoot article").first.get_by_text("编辑").click()
    loc("#reviewText").fill("复核批注\n" + "A" * 100)
    loc("#reviewText").press("Control+Enter")
    synced()
    assert marks()[0]["text"].startswith("复核批注")
    loc("#reviewList .pointRoot article").first.get_by_text("重定位").click()
    page.mouse.click(490, 436)
    synced()
    assert marks()[0]["part"] == "底板"
    assert "planeId" not in marks()[0]
    assert len(json.loads(path.read_text("utf8"))["planes"]) == 2
    loc(".removeMark").last.click()
    synced()
    assert len(marks()) == 4
    comment(393, 640, "画板备注", 3)
    assert marks()[-1]["part"] is None
    comment(965, 605, "\n".join(["复核各项标注"] * 34), 2)
    assert capture("long")[1] > dimensions[1]
    loc("#reviewDone").click()
    page.set_viewport_size({"width": 740, "height": 620})
    assert capture("narrow")[0] > 800
    page.set_viewport_size({"width": 390, "height": 720})
    loc("#reviewToggle").click()
    expect(loc("#reviewTools")).to_be_visible()
    page.screenshot(path=folder / "compact.png")
    loc("#reviewToggle").click()
    page.set_viewport_size({"width": 1440, "height": 900})
    loc("#samples").click()
    loc("[data-example=start]").click()
    expect(loc("#count")).to_have_text("1")
    expect(loc("#reviewCount")).to_be_hidden()
    page.reload()
    expect(loc("#capture")).to_be_enabled(timeout=30000)
    expect(loc("#reviewCount")).to_be_hidden()
    loc("#reviewToggle").click()
    page.mouse.click(450, 510)
    loc("#reviewText").fill("示例批注")
    loc("#reviewForm [type=submit]").click()
    expect(loc("#reviewStatus")).to_contain_text("示例批注仅保留")
    page.reload()
    expect(loc("#reviewCount")).to_have_text("1", timeout=30000)
    assert not (ROOT / "examples/start.py.cadmotion.json").exists()
    assert not downloads and not errors, (downloads, errors)
    assert model.read_bytes() == (ROOT / "examples/carriage.py").read_bytes()
    print("Review, history, reload, image copy, blocked permission and retry checks passed.")


def run(folder, check=exercise, model=None, more=()):
    if model is None:
        model = folder / "直线滑台.py"
        shutil.copyfile(ROOT / "examples/carriage.py", model)
    child = subprocess.Popen(
        [
            sys.argv[1] if len(sys.argv) > 1 else sys.executable,
            "-B",
            str(ROOT / "run.py"),
            "--no-open",
            str(model),
            *map(str, more),
        ],
        stdout=subprocess.PIPE,
        encoding="utf8",
    )
    try:
        url = child.stdout.readline().split()[1]
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                channel="msedge",
                headless=True,
                args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
            )
            page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="zh-CN")
            try:
                check(page, folder, model, url)
                page.locator("#more").click()
                page.locator("#stop").click()
                child.wait(10)
            except Exception:
                page.screenshot(path=folder / "failure.png")
                raise
            finally:
                browser.close()
    finally:
        if child.poll() is None:
            child.terminate()
            child.wait(6)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        target = Path(sys.argv[2]).resolve()
        target.mkdir()
        run(target)
    else:
        with tempfile.TemporaryDirectory() as temp:
            run(Path(temp))
