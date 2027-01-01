"""Synthetic, local ink image and independent tests of CAD extents and exported layer meshes."""

import json
import struct
import sys
import tempfile
import zlib
from pathlib import Path

from playwright.sync_api import expect
from review_browser import run


def logo():
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    rows = bytearray()
    for y in range(40):
        rows.append(0)
        for x in range(160):
            rows.extend(
                (250, 108, 30, 255) if x < 65 else (10, 170, 148, 255) if x > 94 else (0, 0, 0, 0)
            )
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">2I5B", 160, 40, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


def check(p, folder, model, url):
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" else None)
    p.on("dialog", lambda d: d.accept())
    p.set_default_timeout(18000)
    p.goto(url)
    loc = p.locator
    expect(loc("#capture")).to_be_enabled(timeout=65000)

    def tab(name):
        loc(f'[data-mat-tab="{name}"]').click()

    def shot(n):
        p.wait_for_timeout(350)
        p.screenshot(path=folder / (n + ".png"))

    def export(button, name):
        loc("#more").click()
        with p.expect_download(timeout=35000) as pending:
            loc("#" + button).click()
        pending.value.save_as(folder / name)
        return (folder / name).read_bytes()

    def field(selector, value):
        loc(selector).fill(str(value))
        loc(selector).press("Tab")

    def color(selector, value):
        loc(selector).evaluate(
            "(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", value
        )

    stored = Path(str(model) + ".cadmotion-materials.json")
    loc("#frontView").click()
    loc('#axis [data-dir="3"] text').click()
    loc("#materialOpen").click()
    loc("#matGrade").select_option("pa6-gf")
    expect(loc("#prop-young_xy")).to_have_attribute("placeholder", "2850")
    expect(loc("#prop-young_z")).to_have_attribute("placeholder", "1950")
    expect(loc("#prop-beta_xy")).to_have_attribute("placeholder", "待测")
    shot("mechanics")
    loc("summary").filter(has_text="长度变化").click()
    loc("#calcMode").select_option("beta")
    field("#calcDelta", 20)
    field("#measuredLength", 0.06)
    loc("button").filter(has_text="反算系数").click()
    expect(loc("#prop-beta_xy")).to_have_value("30")
    field("#matSource", "测试数据 · 仅供回归")
    tab("look")
    loc("#finishTexture").select_option("brushed")
    field("#finishHex", "#144877")
    loc("#finishOptics").select_option("frosted")
    loc("#finish-opacity").press("ArrowRight")
    shot("frost")
    loc("#finishOptics").select_option("solid")
    loc("#finish-opacity").press("Home")
    tab("art")
    loc("#addText").click()
    field("#printText", "AB PANEL")
    loc("#printText").evaluate("e=>e.setSelectionRange(0,2)")
    color("#printColor", "#ff8833")
    loc("button").filter(has_text="选区上色").click()
    field("#print-width", 48)
    field("#print-height", 10)
    field("#print-y", 13)
    loc("#addImage").set_input_files(
        {"name": "fixture.png", "mimeType": "image/png", "buffer": logo()}
    )
    expect(loc(".matLayer")).to_have_count(2)
    field("#print-width", 56)
    field("#print-height", 14)
    field("#print-y", -10)
    field("#print-thickness", 0.8)
    loc("label").filter(has_text="局部光油").click()
    shot("ink")
    loc("#matApply").click()
    expect(loc("#materialPanel")).to_be_hidden(timeout=20000)
    expect(loc("#size")).to_have_text("80 × 48 × 4.8 mm")
    data = json.loads(stored.read_text("utf8"))["items"][0]["style"]
    assert data["material"]["values"]["beta_xy"] == 30
    assert data["layers"][0]["colors"][:2] == ["#ff8833"] * 2
    assert data["layers"][1]["image"].startswith("data:image/png;base64,")
    assert data["layers"][1]["gloss"] and data["layers"][1]["uv"]
    shot("front")
    p.reload()
    expect(loc("#size")).to_have_text("80 × 48 × 4.8 mm", timeout=40000)
    expect(loc("#matCaption")).to_contain_text("PA6-GF")
    loc("#materialOpen").click()
    loc("#matGrade").select_option("glass-float")
    loc("#matCancel").click()
    expect(loc("#matCaption")).to_contain_text("PA6-GF")
    report = json.loads(export("saveMaterials", "data.json"))
    part = report["parts"][0]
    assert (
        part["values"]["beta_xy"] == 30 and "beta_z" in part["missing"] and part["volume_mm3"] > 0
    )
    assert "image" not in part["layers"][1]
    glb = export("saveAppearance", "panel.glb")
    assert glb[:4] == b"glTF"
    doc = json.loads(glb[20 : 20 + struct.unpack("<I", glb[12:16])[0]])
    layers = [n for n in doc["nodes"] if "layer" in n.get("extras", {})]
    assert len(layers) == 2 and len(doc["images"]) == 2
    for n in layers:
        prim = doc["meshes"][n["mesh"]]["primitives"][0]
        pos = doc["accessors"][prim["attributes"]["POSITION"]]
        assert abs(pos["max"][2] - pos["min"][2] - n["extras"]["thickness_mm"]) < 1e-5
        if n["extras"]["layer"] == 1:
            assert pos["count"] > 100
    loc("#frontView").click()
    shot("side")
    loc("#materialOpen").click()
    tab("art")
    loc("#addText").click()
    loc("button").filter(has_text="点选模型面").click()
    box = loc("#view").bounding_box()
    p.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.512)
    expect(loc("#printFace")).to_have_value("picked")
    loc("#matCancel").click()
    loc("#materialOpen").click()
    loc("#matReset").click()
    loc("#matApply").click()
    expect(loc("#materialPanel")).to_be_hidden()
    expect(loc("#size")).to_have_text("80 × 48 × 4 mm")
    assert json.loads(stored.read_text("utf8"))["items"] == []
    assert not errors, errors
    print(
        "PASS material editing, calibration, image + colored lettering, physical and zero heights, GLB, restore and JSON"
    )


def exercise(folder):
    model = folder / "面板.py"
    model.write_text(
        'from build123d import Box, Cylinder\nshow(Box(80,48,4)-Cylinder(3,10),name="面板")\n',
        encoding="utf8",
    )
    run(folder, check, model)


if __name__ == "__main__":
    if len(sys.argv) > 2:
        dest = Path(sys.argv[2]).resolve()
        dest.mkdir()
        exercise(dest)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            exercise(Path(tmp))
