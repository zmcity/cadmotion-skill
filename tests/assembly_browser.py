"""Exercise hierarchy, tag visibility, per-file overrides and plane-based review."""

import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"


def check(p, url, model):
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.set_default_timeout(16000)
    # The pointer fixtures below use the full-width viewport.
    p.add_init_script("sessionStorage.setItem('cadmotion.pages','closed')")
    p.goto(url)
    loc = p.locator

    def shot(name):
        p.wait_for_timeout(160)
        p.screenshot(path=model.parent / (name + ".png"))

    def stored():
        return json.loads(Path(str(model) + ".cadmotion.json").read_text("utf-8"))

    def wait():
        expect(loc("#reviewStatus")).to_contain_text("已保存")

    def tool(name):
        loc("[data-tool=" + name + "]").click()

    def drag(points):
        p.mouse.move(*points[0])
        p.mouse.down()
        for pt in points[1:]:
            p.mouse.move(*pt, steps=5)
        p.mouse.up()
        wait()

    def off(expected):
        assert set(loc(".node.off .part").all_text_contents()) == set(expected), loc(
            ".node.off .part"
        ).all_text_contents()

    def tag(t):
        return loc("#tagList .tagRow").filter(has_text=t).locator(".tagEye")

    def edit(selector, t):
        loc(selector).click(button="right")
        loc("#classTags").fill(t)
        loc("#classApply").click()
        expect(loc("#classDialog")).to_be_hidden()

    expect(loc("#capture")).to_be_enabled(timeout=50000)
    expect(loc("#tree>.groupRow")).to_have_count(2)
    expect(loc("#tree>.groupRow>.bodyRow>.node")).to_have_count(5)
    expect(loc("#tree .tagRow")).to_have_count(0)
    group = loc('.groupRow[data-name="固定机构"]>.branchHead')
    body = loc('.bodyRow[data-name="导轨副"]>.branchHead')
    group.locator(".group").click()
    group.locator(".groupEye").click()
    expect(group.locator(".group")).to_have_attribute("aria-expanded", "false")
    off(["底板", "前导轨", "后导轨"])
    expect(loc("#size")).to_have_text("36 × 36 × 15 mm")
    group.locator(".groupEye").click()
    off([])
    group.locator(".group").click()
    body.locator(".bodyEye").click()
    off(["前导轨", "后导轨"])
    expect(group.locator(".groupEye")).to_have_attribute("aria-pressed", "mixed")
    group.locator(".groupEye").click(modifiers=["Shift"])
    off([])
    loc("#search").fill("前导轨")
    expect(loc(".part")).to_have_count(1)
    body.locator(".bodyEye").click()
    loc("#search").fill("")
    off(["前导轨", "后导轨"])
    loc("#showAll").click()
    loc("#tagToggle").click()
    expect(tag("滑动配合")).to_be_visible()
    tag("滑动配合").click()
    off(["前导轨", "后导轨", "滑块"])
    loc(".node").filter(has_text="底板").locator(".solo").click()
    off(["前导轨", "后导轨", "滑块", "工作台"])
    loc("#restoreVisibility").click()
    off(["前导轨", "后导轨", "滑块"])
    tag("滑动配合").click()
    off([])
    tag("固定件").click()
    off(["底板", "前导轨", "后导轨"])
    tag("固定件").click()
    edit('.groupRow[data-name="移动机构"]>.branchHead .group', "运动件，检修")
    edit('.bodyRow[data-name="导轨副"]>.branchHead .group', "检修，滑动配合")
    edit('.part[title="前导轨"]', "检修")
    tag("检修").click()
    off(["滑块", "工作台", "前导轨", "后导轨"])
    tag("检修").click()
    off([])
    loc('.part[title="工作台"]').click(button="right")
    loc("#classGroup").fill("辅助")
    loc("#classBody").fill("导轨副")
    loc("#classTags").fill("工装")
    loc("#classApply").click()
    expect(loc("#classDialog")).to_be_hidden()
    p.reload()
    expect(loc("#tree>.groupRow")).to_have_count(3, timeout=20000)
    expect(loc('.bodyRow[data-name="导轨副"]')).to_have_count(2)
    loc('.groupRow[data-name="辅助"] .bodyEye').click()
    off(["工作台"])
    loc("#showAll").click()
    loc('.part[title="工作台"]').click(button="right")
    loc("#classReset").click()
    loc("#classApply").click()
    expect(loc("#tree>.groupRow")).to_have_count(2)
    loc("#tagToggle").click()
    tag("安装面").click()
    off(["底板", "工作台"])
    expect(loc("#notify")).to_be_hidden()
    shot("tag")
    tag("安装面").click()
    off([])
    loc("#reviewToggle").click()
    # Compare a rendered patch covering several triangles on the worktable.
    def surface():
        p.evaluate(
            "() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))"
        )
        return p.screenshot(clip={"x": 557, "y": 282, "width": 160, "height": 134})

    with p.expect_response(lambda response: response.url.endswith("/api/features")) as request:
        tool("plane")
    request.value.finished()
    clean = surface()
    p.mouse.move(621, 324)
    top = surface()
    assert top != clean
    shot("hover-top")
    p.mouse.move(678, 320)
    assert surface() == top
    p.mouse.move(550, 365)
    side = surface()
    assert side not in (clean, top)
    shot("hover-side")
    p.mouse.move(330, 175)
    assert surface() == clean
    p.mouse.move(621, 324)
    assert surface() == top
    p.mouse.move(120, 200)
    assert surface() == clean
    expect(loc(".planeRoot")).to_have_count(0)
    expect(loc("#rulerToggle")).to_have_attribute("aria-pressed", "false")
    p.mouse.click(621, 324)
    wait()
    expect(loc(".planeRoot")).to_have_count(1)
    # Selection mode only previews the saved plane. A side wall offers no match.
    p.mouse.move(330, 175)
    guide = surface()
    p.mouse.move(678, 320)
    assert surface() != guide
    p.mouse.move(550, 365)
    assert surface() == guide
    tool("note")
    p.mouse.move(678, 320)
    assert surface() == clean
    p.mouse.click(664, 357)
    expect(loc("#reviewList > .pointRoot")).to_have_count(1)
    expect(loc(".planeRoot .pointRoot")).to_have_count(0)
    loc("#reviewText").fill("复核滑台安装面")
    loc("#reviewText").press("Control+Enter")
    wait()
    expect(loc("#reviewList > .pointRoot > article")).to_have_count(1)
    expect(loc("#reviewList > .planeRoot > article")).to_have_count(0)
    assert "planeId" not in stored()["items"][0]
    loc(".addNote").click()
    loc("#reviewText").fill("核对孔距")
    loc("#reviewText").press("Control+Enter")
    wait()
    expect(loc(".pointRoot article")).to_have_count(2)
    tool("select")
    p.mouse.click(620, 324)
    expect(loc(".selectedPlane")).to_have_count(1)
    tool("pen")
    drag([(560, 303), (578, 299), (597, 309), (581, 319), (560, 303)])
    tool("select")
    p.mouse.click(580, 300)
    expect(loc("article.focus")).to_have_attribute("data-mark", "2")
    tool("arrow")
    drag([(818, 250), (752, 318)])
    tool("select")
    p.mouse.click(790, 279)
    expect(loc("article.focus")).to_have_attribute("data-mark", "3")
    p.keyboard.press("Enter")
    expect(loc("#reviewDialog")).to_be_visible()
    loc("#reviewText").fill("孔边留量")
    loc("#reviewText").press("Control+Enter")
    wait()
    data = stored()
    assert len(data["planes"]) == 1 and len(data["items"]) == 4, data
    ref = data["planes"][0]
    assert ref["part"] == "工作台"
    assert data["items"][0]["pointId"] == data["items"][1]["pointId"]
    for mark in data["items"]:
        if mark["kind"] == "note":
            assert "planeId" not in mark
            continue
        assert mark["planeId"] == ref["id"]
        for pt in mark["points"]:
            assert (
                abs(sum(n * (x - y) for x, y, n in zip(pt, ref["origin"], ref["normal"]))) < 0.0001
            )
    tool("select")
    p.mouse.click(664, 357)
    expect(loc("article.focus")).to_have_count(1)
    expect(loc("#notify")).to_be_hidden()
    shot("selected")
    loc("#reviewDone").click()
    loc("#markers button").nth(1).click()
    shot("moved")
    loc("#frontView").click()
    shot("front")
    p.reload()
    expect(loc("#reviewCount")).to_have_text("4", timeout=30000)
    loc("#reviewToggle").click()
    tool("select")
    expect(loc(".planeRoot")).to_have_count(1)
    expect(loc(".pointRoot")).to_have_count(1)
    expect(loc("#reviewList > .pointRoot > article")).to_have_count(2)
    expect(loc("#reviewList > .planeRoot > article")).to_have_count(2)
    loc(".planePick").click()
    tool("pen")
    drag([(502, 295), (508, 295), (512, 320)])
    assert stored()["items"][-1]["planeId"] == ref["id"]
    tool("select")
    p.keyboard.down("Alt")
    p.mouse.click(507, 295)
    p.keyboard.up("Alt")
    expect(loc("article.focus")).to_have_attribute("data-mark", "4")
    p.keyboard.press("Delete")
    wait()
    assert len(stored()["items"]) == 4
    loc("#reviewUndo").click()
    wait()
    assert len(stored()["items"]) == 5
    for _ in range(3):
        loc(".planeRoot .removeMark").first.click()
        wait()
    loc(".removePlane").click()
    wait()
    assert not stored()["planes"]
    assert stored()["items"] == data["items"][:2]
    expect(loc("#reviewList > .pointRoot > article")).to_have_count(2)
    loc("#reviewUndo").click()
    expect(loc("#reviewList > .planeRoot")).to_have_count(1)
    loc("#reviewDone").click()
    loc("#samples").click()
    loc("[data-example=start]").click()
    expect(loc("#count")).to_have_text("1")
    expect(loc(".bodyRow")).to_have_count(1)
    assert model.read_bytes() == (ROOT / "examples/carriage.py").read_bytes()
    assert not errors, errors
    print(
        "PASS three levels, visibility, tag inheritance, classification, selection, point/plane constraints, persistence and undo"
    )


def run(folder):
    model = folder / "slide.py"
    shutil.copyfile(ROOT / "examples/carriage.py", model)
    child = subprocess.Popen(
        [
            sys.argv[1] if len(sys.argv) > 1 else sys.executable,
            "-B",
            str(ROOT / "run.py"),
            "--no-open",
            str(model),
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
                check(page, url, model)
                page.locator("#more").click()
                page.locator("#stop").click()
                child.wait(10)
            except Exception:
                page.screenshot(path=folder / "failed.png")
                raise
            finally:
                browser.close()
    finally:
        if child.poll() is None:
            child.terminate()
            child.wait(8)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        dest = Path(sys.argv[2]).resolve()
        dest.mkdir()
        run(dest)
    else:
        with tempfile.TemporaryDirectory() as temp:
            run(Path(temp))
