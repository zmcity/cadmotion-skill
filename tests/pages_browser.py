"""Exercise the page rail, model isolation, saved view and live updates in Edge."""

import json
import shutil
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect
from review_browser import ROOT, run


def check(p, folder, first, url):
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.set_default_timeout(13000)
    p.goto(url)
    loc = p.locator
    rail = loc("#pageBar")
    tiles = rail.locator(".pageTile")
    current = rail.locator('[aria-selected="true"]')
    second = folder / "乙" / first.name
    broken = folder / "待修正.py"

    def ready(model, count):
        expect(current).to_have_attribute("title", str(model))
        expect(loc("#pageWait")).to_be_hidden(timeout=40000)
        expect(loc("#count")).to_have_text(str(count), timeout=40000)
        expect(loc("#capture")).to_be_enabled(timeout=30000)

    def example(name):
        loc("#samples").click()
        loc(f'[data-example="{name}"]').click()

    ready(first, 5)
    expect(tiles).to_have_count(3)
    expect(tiles.first).to_contain_text("甲/模型.py")
    expect(tiles.nth(1)).to_contain_text("乙/模型.py")
    expect(rail.locator(".pageTile.failed")).to_have_count(1, timeout=40000)
    expect(rail.locator(".pageTile:not(.failed) .pageState:visible")).to_have_count(
        0, timeout=20000
    )
    assert (
        rail.bounding_box()["x"]
        < loc("#left").bounding_box()["x"]
        < loc("#view").bounding_box()["x"]
    )
    for canvas in rail.locator(".pageTile:not(.failed) canvas").all():
        assert canvas.evaluate("c=>c.toDataURL().length") > 5000
    loc("#frontView").click()
    loc("#markers button").nth(1).click()
    loc(".node").filter(has_text="底板").locator(".objectEye").click()
    loc("#clip").click()
    loc("#grid").click()
    loc("#reviewToggle").click()
    loc("#reviewLayer").click(position={"x": 135, "y": 150})
    loc("#reviewText").fill("只在甲页显示")
    loc("#reviewForm [type=submit]").click()
    expect(loc("#reviewStatus")).to_contain_text("已保存")
    loc("#reviewDone").click()
    loc("#reviewVisible").click()
    loc("#rulerEye").click()
    loc("#watch").click()
    expect(loc("#watch")).to_contain_text("已暂停")
    axes = loc("#axis").get_attribute("data-svg")
    tiles.nth(1).click()
    ready(second, 1)
    expect(loc("#reviewCount")).to_be_hidden()
    expect(loc("#rulerEye")).to_have_attribute("aria-pressed", "true")
    expect(loc("#clip")).to_have_attribute("aria-pressed", "false")
    expect(loc("#watch")).to_contain_text("实时同步")
    width = p.get_by_role("slider", name="宽度")
    width.press("ArrowRight")
    value = width.input_value()
    p.keyboard.press("Tab")
    tiles.nth(0).click()
    ready(first, 5)
    expect(loc("#axis")).to_have_attribute("data-svg", axes)
    expect(loc("#watch")).to_contain_text("已暂停")
    expect(loc("#scrub")).to_have_value("5000")
    expect(loc(".node.off")).to_have_count(1)
    expect(loc("#clip")).to_have_attribute("aria-pressed", "true")
    expect(loc("#grid")).to_have_attribute("aria-pressed", "false")
    expect(loc("#reviewCount")).to_have_text("1")
    for eye in ["#reviewVisible", "#rulerEye"]:
        expect(loc(eye)).to_have_attribute("aria-pressed", "false")
    assert (folder / "runs.txt").read_text() == "x"
    assert (
        json.loads(Path(str(first) + ".cadmotion.json").read_text("utf8"))["items"][0]["text"]
        == "只在甲页显示"
    )
    assert not Path(str(second) + ".cadmotion.json").exists()
    p.keyboard.press("PageDown")
    ready(second, 1)
    expect(width).to_have_value(value)
    tiles.nth(2).click()
    expect(loc("#pageMessage")).to_have_text("当前页构建失败")
    expect(loc("#modelPanel")).to_be_hidden()
    expect(loc("#capture")).to_be_disabled()
    tiles.first.click()
    ready(first, 5)
    broken.write_text("from build123d import Box\nresult = Box(16,18,20)\n", encoding="utf8")
    expect(rail.locator(".pageTile.failed")).to_have_count(0, timeout=18000)
    loc("#overview").click()
    expect(loc("#pageGrid .pageTile")).to_have_count(3)
    loc("#pageGrid .pageTile").last.click()
    ready(broken, 1)
    expect(loc("#size")).to_have_text("16 × 18 × 20 mm")
    tiles.first.drag_to(tiles.nth(1))
    expect(tiles.nth(1)).to_have_attribute("title", str(first))
    expect(current).to_have_attribute("title", str(broken))
    rail.locator(".pageRow").nth(1).hover()
    rail.locator(".pageClose").nth(1).click()
    expect(tiles).to_have_count(2)
    ready(broken, 1)
    assert first.exists()
    loc("#more").click()
    loc("#closePage").click()
    ready(second, 1)
    expect(width).to_have_value(value)
    loc("#more").click()
    loc("#closePage").click()
    expect(loc("#pageMessage")).to_have_text("添加模型页")
    expect(tiles).to_have_count(0)
    example("start")
    ready(ROOT / "examples/start.py", 1)
    example("carriage")
    ready(ROOT / "examples/carriage.py", 5)
    example("start")
    ready(ROOT / "examples/start.py", 1)
    expect(tiles).to_have_count(2)
    loc("#togglePages").click()
    expect(rail).to_be_hidden()
    loc("#togglePages").click()
    expect(rail).to_be_visible()
    p.reload()
    ready(ROOT / "examples/start.py", 1)
    expect(tiles).to_have_count(2)
    assert not errors, errors
    print(
        "PASS page images, duplicate names, per-page settings, edits, failure recovery, sorting, close and reopen"
    )


def exercise(folder):
    first = folder / "甲" / "模型.py"
    second = folder / "乙" / first.name
    first.parent.mkdir()
    second.parent.mkdir()
    shutil.copy2(ROOT / "examples/carriage.py", first)
    with first.open("a", encoding="utf8") as source:
        source.write("\nwith open('../runs.txt','a') as f: f.write('x')\n")
    shutil.copy2(ROOT / "examples/start.py", second)
    broken = folder / "待修正.py"
    broken.write_text("invalid(", encoding="utf8")
    run(folder, check, first, [second, broken, first])


if __name__ == "__main__":
    if len(sys.argv) > 2:
        target = Path(sys.argv[2]).resolve()
        target.mkdir()
        exercise(target)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            exercise(Path(tmp))
