"""Render a pen and an arrow behind a second part, then exercise both levels of visibility."""

import json
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import expect
from review_browser import run

MODEL = """from build123d import Box, Pos
from cadmotion import show
show(Pos(0,4,0) * Box(100,8,56), name='背板', color='#9eb6c9')
show(Pos(0,-14,0) * Box(24,10,46), name='挡板', color='#435d79')
"""


def check(p, folder, model, url):
    errors = []
    p.on("pageerror", lambda error: errors.append(str(error)))
    p.on("dialog", lambda dialog: dialog.accept())
    p.add_init_script("""Object.defineProperty(navigator, 'clipboard', {value: {async write(items) {
      window.png = await createImageBitmap(await items[0].getType('image/png'));
    }}})""")
    # The pointer fixtures below use the full-width viewport.
    p.add_init_script("sessionStorage.setItem('cadmotion.pages','closed')")
    p.goto(url)
    loc = p.locator
    expect(loc("#capture")).to_be_enabled(timeout=50000)
    loc("#frontView").click()
    loc("#reviewToggle").click()
    b = loc("#view").bounding_box()
    cx, cy = b["x"] + b["width"] / 2, b["y"] + b["height"] * 0.512
    scale = b["width"] / 130  # 100 mm plate and the viewer's fit margin
    pen = cy - 10 * scale
    arrow = cy + 10 * scale
    left, right = cx - 38 * scale, cx + 38 * scale
    panel = loc(".planeRoot").first
    group = panel.locator(".planeEye")
    eyes = panel.locator(".markEye")

    def tool(name):
        loc(f'[data-tool="{name}"]').click()

    def saved():
        expect(loc("#reviewStatus")).to_contain_text("已保存")
        return json.loads(Path(str(model) + ".cadmotion.json").read_text("utf8"))

    def region(x, y, w=28, h=18):
        p.evaluate(
            "() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done())))"
        )
        return p.screenshot(
            clip={"x": round(x - w / 2), "y": round(y - h / 2), "width": w, "height": h}
        )

    def capture():
        p.evaluate("window.png=null")
        loc("#capture").click()
        p.wait_for_function("() => !!window.png")
        return p.evaluate(
            """({b,cx,pen,arrow,left}) => {
          const c=document.createElement('canvas'); c.width=png.width; c.height=png.height;
          const ctx=c.getContext('2d');ctx.drawImage(png,0,0);
          return [pen,arrow].flatMap(y=>[cx,left+50].map(x=>{
            const pixels=ctx.getImageData(Math.round((x-b.x)*c.width/b.width)-8,
              Math.round((y-b.y)*c.width/b.width)-6,16,12).data;
            return Array.from(pixels).join(',');
          }));
        }""",
            {"b": b, "cx": cx, "pen": pen, "arrow": arrow, "left": left},
        )

    clear = [region(x, y) for y in (pen, arrow) for x in (cx, left + 50)]
    empty_png = capture()
    tool("plane")
    p.mouse.click(left, cy)
    saved()
    for index, (kind, y) in enumerate([("pen", pen), ("arrow", arrow)]):
        tool(kind)
        loc("#reviewColors button").nth(index).click()
        p.mouse.move(left, y)
        p.mouse.down()
        p.mouse.move(right, y, steps=5)
        p.mouse.up()
        saved()
    tool("note")
    expect(eyes).to_have_count(2)
    painted = [region(x, y) for y in (pen, arrow) for x in (cx, left + 50)]
    assert [x != y for x, y in zip(clear, painted)] == [False, True, False, True]
    assert [x != y for x, y in zip(empty_png, capture())] == [False, True, False, True]
    expect(loc("#notify")).to_be_hidden()
    p.screenshot(path=folder / "occluded.png")
    p.mouse.click(right, cy)
    loc("#reviewText").fill("独立文字")
    loc("#reviewForm [type=submit]").click()
    saved()
    note_eye = loc(".pointRoot .markEye")
    group.click()
    saved()
    expect(note_eye).to_have_attribute("aria-pressed", "true")
    expect(eyes.first).to_be_disabled()
    group.click()
    saved()
    note_eye.click()
    assert saved()["items"][2]["hidden"]
    expect(eyes.first).to_have_attribute("aria-pressed", "true")
    tool("select")
    p.mouse.click(cx, pen)
    expect(loc("#reviewList article.focus")).to_have_count(0)
    p.mouse.click(left + 50, pen)
    expect(loc('#reviewList article[data-mark="0"]')).to_have_class("focus")
    tool("note")
    eyes.first.click()
    assert saved()["items"][0]["hidden"]
    assert region(left + 50, pen) == clear[1] and region(left + 50, arrow) == painted[3]
    group.click()
    assert saved()["planes"][0]["hidden"]
    assert capture() == empty_png
    expect(eyes.last).to_be_disabled()
    p.reload()
    expect(loc("#reviewCount")).to_have_text("3", timeout=40000)
    loc("#frontView").click()
    loc("#reviewToggle").click()
    expect(group).to_have_attribute("aria-pressed", "false")
    expect(note_eye).to_have_attribute("aria-pressed", "false")
    group.click()
    saved()
    expect(eyes.first).to_have_attribute("aria-pressed", "false")
    expect(eyes.last).to_have_attribute("aria-pressed", "true")
    assert region(left + 50, pen) == clear[1] and region(left + 50, arrow) == painted[3]
    loc("#reviewUndo").click()
    assert saved()["planes"][0]["hidden"]
    loc("#reviewRedo").click()
    assert not saved()["planes"][0]["hidden"]
    eyes.first.click()
    saved()
    loc("#reviewDone").click()
    shield = loc(".node").filter(has_text="挡板").locator(".objectEye")
    shield.click()
    assert region(cx, pen) == painted[1] and region(cx, arrow) == painted[3]
    p.screenshot(path=folder / "uncovered.png")
    shield.click()
    assert region(cx, pen) == clear[0]
    p.mouse.move(cx - b["height"] / 4, cy)
    p.mouse.down()
    p.mouse.move(cx + b["height"] / 4, cy, steps=12)
    p.mouse.up()
    rear = [region(left + 50, y) for y in (pen, arrow)]
    loc("#reviewVisible").click()
    assert rear == [region(left + 50, y) for y in (pen, arrow)]
    assert not errors, errors
    print(
        "PASS partial and rear occlusion, hit rejection, PNG, per-mark and plane eyes, undo and reload"
    )


def exercise(folder):
    model = folder / "遮挡.py"
    model.write_text(MODEL, encoding="utf8")
    run(folder, check, model)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        dest = Path(sys.argv[2]).resolve()
        dest.mkdir()
        exercise(dest)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            exercise(Path(tmp))
