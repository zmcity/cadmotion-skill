"""Edge UI regression for M, automatic/filtered picks, linked comments and clipboard rendering."""

import base64
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"
MODEL = """from build123d import Box, Cylinder, Pos
from cadmotion import show, timeline, slide, slider

width = slider('板宽', 60, 50, 80)
base = Box(width, 36, 8)
for x in [-15, 15]:
    base -= Pos(x, 0, 0) * Cylinder(4, 14)
show(base, name='安装板', color='#5a98ad')
show(Pos(47, 0, 0) * Box(14, 24, 8), name='滑块', color='#ed9950', motion=slide((1,0,0),15))
timeline('量尺示例', duration=4, markers=[(0, '起点'), (1, '终点')])
"""


def check(page, url, model):
    folder = model.parent
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.set_default_timeout(9000)
    page.add_init_script("""Object.defineProperty(navigator,'clipboard',{value:{async write(items){
        const png=await items[0].getType('image/png');
        const reader=new FileReader();reader.onload=()=>{window.image=reader.result;document.body.dataset.done='1'};reader.readAsDataURL(png);
    }}})""")
    loc = page.locator
    cards = loc("#rulerRows article")

    def hit(x, y, kind):
        page.mouse.move(x, y)
        expect(loc("#rulerTip")).to_be_visible()
        expect(loc("#rulerTip")).to_contain_text(kind + " · ")
        page.mouse.click(x, y)

    def wait_save():
        expect(loc("#rulerStatus")).to_contain_text("已保存")

    def saved():
        return json.loads(Path(str(model) + ".cadmotion-rulers.json").read_text("utf8"))["items"]

    def comments():
        return json.loads(Path(str(model) + ".cadmotion.json").read_text("utf8"))["items"]

    def capture(name):
        page.evaluate("delete document.body.dataset.done")
        loc("#capture").click()
        expect(loc("body")).to_have_attribute("data-done", "1", timeout=20000)
        data = base64.b64decode(page.evaluate('window.image.split(",")[1]'))
        assert data.startswith(b"\x89PNG") and len(data) > 40000
        (folder / (name + ".png")).write_bytes(data)

    # The pointer fixtures below use the full-width viewport.
    page.add_init_script("sessionStorage.setItem('cadmotion.pages','closed')")
    page.goto(url)
    expect(loc("#rulerToggle")).to_be_enabled(timeout=50000)
    ruler_eye, review_eye = loc("#rulerEye"), loc("#reviewVisible")
    for eye in (ruler_eye, review_eye):
        expect(eye).to_be_visible()
        expect(eye).to_be_enabled()
        expect(eye).to_have_attribute("aria-pressed", "true")
    page.keyboard.press("m")
    expect(loc("#rulerHint")).to_contain_text("第一个")
    # Use a top view with known world-to-screen scale to test the actual rendered tip.
    loc("#frontView").click()
    loc('#axis [data-dir="3"] text').click()
    view = loc("#view").bounding_box()
    scale = view["width"] / (84 * 1.3)

    def hover(x, y, expected, name=None):
        page.mouse.move(
            view["x"] + view["width"] / 2 + (x - 12) * scale,
            view["y"] + view["height"] * 0.512 - y * scale,
        )
        expect(loc("#rulerTip")).to_be_visible()
        expect(loc("#rulerMetric")).to_have_text(expected)
        if name:
            loc("#stage").screenshot(path=folder / (name + ".png"))

    hover(-5, 7, "面积 2059.469 mm²", "area")
    hover(-8, 18, "长度 60.000 mm", "length")
    hover(0, 18, "长度 60.000 mm")
    expect(loc("#rulerTarget")).to_contain_text("边中点")
    hover(-15, 4, "直径 Ø8.000 mm", "diameter")
    hover(-15, 0, "直径 Ø8.000 mm")
    expect(loc("#rulerTarget")).to_contain_text("圆心")
    hover(-11, 0, "直径 Ø8.000 mm")
    hover(-30, 18, "")
    page.mouse.move(315, 190)
    expect(loc("#rulerTip")).to_be_hidden()
    expect(cards).to_have_count(0)
    loc("#reset").click()
    hit(554, 331, "圆心")
    expect(loc("#rulerFirst")).to_contain_text("直径 Ø8.000 mm")
    ruler_eye.click()
    expect(loc("#rulerHint")).to_contain_text("选择第二项")
    expect(loc("#rulerVisible")).to_have_text("显示量尺")
    hit(723, 402, "圆心")
    expect(cards.first).to_contain_text("30.000 mm")
    expect(loc("#rulerFirst")).to_be_hidden()
    wait_save()
    expect(ruler_eye).to_have_attribute("aria-pressed", "false")
    loc("#rulerVisible").click()
    expect(ruler_eye).to_have_attribute("aria-pressed", "true")
    cards.first.get_by_text("全隐").click()
    cards.first.locator("[data-field=d]").click()
    wait_save()
    assert saved()[0]["fields"] == "d"
    hit(574, 257, "端点")
    hit(701, 537, "端点")
    expect(cards.nth(1)).to_contain_text("X 60")
    expect(cards.nth(1)).to_contain_text("Y 36")
    expect(cards.nth(1)).to_contain_text("Z 8")
    wait_save()
    # Reposition a label without changing its measured entities.
    page.mouse.move(684, 388)
    page.mouse.down()
    page.mouse.move(672, 617, steps=6)
    page.mouse.up()
    wait_save()
    assert saved()[1]["offset"] != [0, 0]
    loc("[data-snap=edge]").click()
    hit(843, 422, "边")
    hit(823, 468, "边")
    expect(cards.nth(2)).to_contain_text("10.000 mm")
    cards.nth(2).get_by_text("全隐").click()
    cards.nth(2).locator("[data-field=x]").click()
    wait_save()
    assert [m["fields"] for m in saved()] == ["d", "dxyz", "x"]
    page.mouse.move(298, 653)
    page.screenshot(path=folder / "ruler.png")
    loc("#rulerEnd").click()
    capture("normal")
    loc("#markers button").last.click()
    page.wait_for_timeout(340)
    capture("moved")
    loc("#rulerToggle").click()
    expect(cards.nth(2)).to_contain_text("X 25 mm")
    loc("#rulerEnd").click()
    loc("#markers button").first.click()
    page.wait_for_timeout(350)
    loc("#reviewToggle").click()
    page.mouse.click(492, 401)
    loc("#reviewText").fill("复核两孔中心距")
    loc("#reviewRuler").select_option(index=1)
    loc("#reviewFields").get_by_text("全隐").click()
    loc("#reviewFields [data-field=x]").click()
    loc("#reviewForm [type=submit]").click()
    expect(loc("#reviewStatus")).to_contain_text("已保存")
    assert comments()[0]["ruler"] == {"id": saved()[0]["id"], "fields": "x"}
    before = saved(), comments()
    review_eye.click()
    expect(loc("#reviewToggle")).to_have_attribute("aria-pressed", "true")
    expect(loc("#reviewList .body")).to_contain_text("X 30 mm")
    # The canvas remains an input surface in edit mode. Existing marks must be gone.
    page.wait_for_function("""() => {
        const c = document.querySelector('#reviewLayer');
        return !c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v => v);
    }""")
    loc("#reviewDone").click()

    def check_layers(rulers, notes):
        for eye, layer, visible in (
            (ruler_eye, "#rulerLayer", rulers),
            (review_eye, "#reviewLayer", notes),
        ):
            expect(eye).to_have_attribute("aria-pressed", str(visible).lower())
            expect(loc(layer)).to_be_visible(visible=visible)

    check_layers(True, False)
    ruler_eye.press("Space")
    check_layers(False, False)
    review_eye.press("Enter")
    check_layers(False, True)
    ruler_eye.click()
    check_layers(True, True)
    assert (saved(), comments()) == before
    expect(loc("#reviewToggle")).to_have_attribute("aria-pressed", "false")
    expect(loc("#rulerToggle")).to_have_attribute("aria-pressed", "false")
    capture("linked")
    for suffix in ["", ".cadmotion.json", ".cadmotion-rulers.json"]:
        shutil.copyfile(Path(str(model) + suffix), folder / ("Plate.py" + suffix))
    page.reload()
    expect(loc("#rulerCount")).to_have_text("3", timeout=30000)
    loc("#rulerToggle").click()
    expect(cards.nth(2)).to_contain_text("X 10 mm")
    expect(cards.first).to_contain_text("30.000 mm")
    expect(cards.first.locator("[data-field=y]")).to_have_attribute("aria-pressed", "false")
    loc("#rulerEnd").click()
    loc("#reviewToggle").click()
    expect(loc("#reviewList .body")).to_contain_text("X 30 mm")
    loc("#reviewList article").first.get_by_text("编辑").click()
    loc("#reviewFields").get_by_text("全显").click()
    loc("#reviewForm [type=submit]").click()
    expect(loc("#reviewStatus")).to_contain_text("已保存")
    assert comments()[0]["ruler"]["fields"] == "dxyz" and saved()[0]["fields"] == "d"
    loc("#reviewDone").click()
    loc("#rulerToggle").click()
    loc("#rulerVisible").click()
    loc("[data-snap=face]").click()
    hit(810, 461, "面")
    hit(873, 550, "面")
    expect(cards.last).to_contain_text("24.000 mm")
    loc("#frontView").click()
    loc('#axis [data-dir="3"] text').click()
    page.screenshot(path=folder / "top.png")
    loc("[data-snap=auto]").click()
    hit(606, 277, "边中点")
    page.keyboard.press("Escape")
    expect(loc("#rulerHint")).to_contain_text("第一个")
    cards.last.get_by_text("删除").click()
    wait_save()
    assert len(saved()) == 3
    loc("#rulerClear").click()
    expect(cards).to_have_count(0)
    loc("#rulerEnd").click()
    expect(loc("#rulerLayer")).to_be_hidden()
    assert not errors, errors
    print("PASS smart picks, dimensions, motion, labels, linked annotations and restore")


def run(folder):
    model = folder / "双孔试块.py"
    model.write_text(MODEL, encoding="utf-8")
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
            page = browser.new_page(viewport={"width": 1440, "height": 924}, locale="zh-CN")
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
        folder = Path(sys.argv[2]).resolve()
        folder.mkdir()
        run(folder)
    else:
        with tempfile.TemporaryDirectory() as temp:
            run(Path(temp))
