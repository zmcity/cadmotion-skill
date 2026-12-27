"""Optional offline sketcher integration checks. Requires Edge and Playwright."""

import json
import struct
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

PAGE = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts/ui/sketch.html"


def test(page, root, url):
    errors = []
    page.on("pageerror", lambda e: (errors.append(e), print("ERROR", e, flush=True)))
    page.set_default_timeout(5500)
    page.goto(url)
    L = page.locator

    def tool(kind):
        L(f'[data-tool="{kind}"]').click()

    def field(k, v):
        node = L(f'[data-prop="{k}"]')
        node.fill(str(v))
        node.press("Enter")

    def click(x, y):
        page.mouse.click(x + sx, y + sy)

    def drag(x, y, x2, y2):
        page.mouse.move(x + sx, y + sy)
        page.mouse.down()
        page.mouse.move(x2 + sx, y2 + sy, steps=6)
        page.mouse.up()

    def download(ext):
        with page.expect_download() as d:
            if ext == "json":
                L("#save").click()
            else:
                L("#output summary").click()
                L("#" + ext).click()
        path = root / ("drawing." + ext)
        d.value.save_as(path)
        return path

    def data():
        return json.loads(download("json").read_text("utf-8"))["items"]

    expect(L("#count")).to_have_text("13")
    L("#new").click()
    expect(L("#count")).to_have_text("0")
    box = L("#paper").bounding_box()
    sx = box["x"]
    sy = box["y"]
    tool("timber")
    drag(150, 205, 290, 385)
    field("w", 40)
    field("h", 50)
    tool("board")
    field("h", 15)
    drag(320, 200, 610, 200)
    tool("sheet")
    field("t", 0.6)
    click(310, 430)
    click(310, 276)
    click(417, 276)
    page.keyboard.press("Enter")
    tool("plastic")
    drag(431, 325, 550, 405)
    tool("poly")
    click(322, 183)
    click(402, 110)
    click(402, 183)
    page.keyboard.press("Enter")
    tool("pin")
    field("rows", 2)
    field("qty", 2)
    field("pitch", 24)
    drag(560, 370, 651, 370)
    tool("bolt")
    click(510, 444)
    tool("hole")
    click(660, 170)
    tool("guide")
    drag(94, 484, 730, 484)
    tool("note")
    click(230, 283)
    click(147, 139)
    L("#note").fill("支架 <示意> & 木方")
    L("#labelForm .primary").click()
    d = data()
    print([(o["kind"], o["name"]) for o in d], flush=True)
    assert len(d) == 10 and d[1]["h"] == 15 and d[2]["t"] == 0.6 and len(d[2]["pts"]) == 3
    assert d[5]["rows"] == 2 and d[5]["qty"] == 2 and d[5]["pitch"] == 24
    rect = L('[data-item="' + d[0]["id"] + '"] polygon').bounding_box()
    x, y = rect["x"] - sx, rect["y"] - sy
    w = rect["width"]
    tool("dim")
    click(x, y)
    click(x + w, y)
    click(x + w / 2, y - 60)
    m = data()[-1]
    assert m["kind"] == "dim" and m["a"][2] == d[0]["id"] == m["b"][2], m
    click(x + 20, y + 41)
    field("w", 44.5)
    changed = data()[-1]
    assert abs(changed["b"][0] - changed["a"][0] - 44.5) < 0.001
    assert changed["value_mm"] == 44.5
    page.keyboard.press("Control+d")
    expect(L("#count")).to_have_text("12")
    page.keyboard.press("Delete")
    expect(L("#count")).to_have_text("11")
    L("#undo").click()
    expect(L("#count")).to_have_text("12")
    L("#redo").click()
    L("#fit").click()
    svg = download("svg")
    ET.parse(svg)
    png = download("png")
    assert struct.unpack(">I", png.read_bytes()[16:20])[0] >= 1900
    saved = download("json")
    L("#new").click()
    L("#file").set_input_files(saved)
    expect(L("#count")).to_have_text("11")
    page.reload()
    expect(L("#count")).to_have_text("11")
    assert not errors, errors
    print("PASS: materials, sheet, repeated fasteners, snapping, dimensions, export and reload")


if __name__ == "__main__":
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as temp:
        browser = pw.chromium.launch(channel="msedge", headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="zh-CN")
        try:
            test(
                page,
                Path(temp),
                Path(sys.argv[1]).resolve().as_uri() if len(sys.argv) > 1 else PAGE.as_uri(),
            )
        finally:
            if len(sys.argv) > 2:
                page.screenshot(path=sys.argv[2])
            browser.close()
