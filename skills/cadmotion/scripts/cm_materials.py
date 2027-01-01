"""Versioned material cards and per-object overrides. Only explicit measurements fill gaps."""

import base64
import copy
import json
import math
import re
import struct
from pathlib import Path

from review_store import ReviewStore

LIBRARY = json.loads(Path(__file__).with_name("materials.json").read_text("utf8"))
CARDS = LIBRARY["materials"]
LIMIT = 24 * 1024 * 1024
TEXTURES = ("smooth", "satin", "brushed", "machined", "fdm", "fiber", "weave", "grain")
OPTICS = ("solid", "clear", "tinted", "frosted")


def number(v, lo, hi):
    return type(v) in (float, int) and math.isfinite(v) and lo <= v <= hi


def color(v):
    return isinstance(v, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", v)


def field_keys(layout):
    for key, field in LIBRARY["fields"].items():
        if layout == "iso" or not field["axes"]:
            yield key, field
        else:
            axes = ["xy", "z"] if layout == "printed" else ["x", "y", "z"]
            if field["axes"] == "pair":
                axes = ["xy", "xz", "yz"] + (
                    ["yx"] if layout == "laminate" and key == "poisson" else []
                )
            for suffix in axes:
                yield key + "_" + suffix, field


def validate_material(m):
    if not isinstance(m, dict) or set(m) - {"id", "values", "source", "axis", "angle"}:
        raise ValueError("无效的材料设置")
    if m.get("id") not in CARDS:
        raise ValueError(f"未知材料 {m.get('id')}，可用 material_library() 查阅材料代号")
    if m.get("axis", "Z") not in ("X", "Y", "Z") or not number(m.get("angle", 0), -360, 360):
        raise ValueError("材料方向无效")
    note = m.get("source", "")
    values = m.get("values", {})
    if not isinstance(note, str) or len(note) > 512 or not isinstance(values, dict):
        raise ValueError("材料来源或实测数据格式错误")
    fields = dict(field_keys(CARDS[m["id"]]["layout"]))
    for key, value in values.items():
        if key not in fields or not number(value, fields[key]["min"], fields[key]["max"]):
            raise ValueError(f"无效的材料物性 {key}")
        if key == "poisson" and value >= 0.5:
            raise ValueError("各向同性泊松比须小于 0.5")


def validate_look(a):
    ranges = {k: (0, 1) for k in ("metalness", "roughness", "clearcoat", "opacity", "transmission")}
    ranges.update(scale=(0.01, 1000), ior=(1, 2.5), thickness=(0, 1000), rotation=(-360, 360))
    if not isinstance(a, dict) or set(a) - ranges.keys() - {"color", "texture", "optics"}:
        raise ValueError("外观字段无效")
    if "color" in a and not color(a["color"]):
        raise ValueError("外观颜色须为 #RRGGBB")
    if a.get("texture", "smooth") not in TEXTURES or a.get("optics", "solid") not in OPTICS:
        raise ValueError("不支持的纹理或透光类型")
    for k, bounds in ranges.items():
        if k in a and not number(a[k], *bounds):
            raise ValueError(f"外观参数 {k} 超出范围")


def validate_layer(d):
    keys = {
        "kind",
        "face",
        "origin",
        "normal",
        "x",
        "y",
        "angle",
        "width",
        "height",
        "thickness",
        "color",
        "colors",
        "text",
        "bold",
        "image",
        "uv",
        "white",
        "gloss",
        "hidden",
        "mirror",
    }
    if not isinstance(d, dict) or set(d) - keys or d.get("kind") not in ("text", "image"):
        raise ValueError("无效的图文图层")
    for key in ("bold", "uv", "white", "gloss", "hidden", "mirror"):
        if key in d and type(d[key]) is not bool:
            raise ValueError("无效的图层选项")
    if d.get("face", "+Z") not in ("+Z", "-Z", "+X", "-X", "+Y", "-Y", "picked"):
        raise ValueError("请选择平面")
    if d.get("face") == "picked":
        for key in ("origin", "normal"):
            v = d.get(key)
            if not isinstance(v, list) or len(v) != 3 or not all(number(x, -1e9, 1e9) for x in v):
                raise ValueError("拾取平面坐标无效")
        if abs(math.hypot(*d["normal"]) - 1) > 1e-5:
            raise ValueError("拾取面的法线须为单位向量")
    for key in ("width", "height"):
        if not number(d.get(key), 0.001, 1e6):
            raise ValueError("图文宽高须为正数（mm）")
    if not all(number(d.get(k, 0), -1e6, 1e6) for k in ("x", "y", "angle")) or not number(
        d.get("thickness", 0), 0, 1000
    ):
        raise ValueError("偏移、角度或厚度无效")
    if d["kind"] == "text":
        text, colors = d.get("text"), d.get("colors", [])
        if (
            not isinstance(text, str)
            or not text.strip()
            or len(text) > 500
            or not color(d.get("color", "#FFFFFF"))
        ):
            raise ValueError("请填写 1 到 500 个字符和有效颜色")
        if (
            not isinstance(colors, list)
            or len(colors) > len(text)
            or not all(c is None or color(c) for c in colors)
        ):
            raise ValueError("逐字配色无效")
    else:
        image = d.get("image")
        prefix = "data:image/png;base64,"
        if (
            not isinstance(image, str)
            or not image.startswith(prefix)
            or len(image) > 8 * 1024 * 1024
        ):
            raise ValueError("需要内嵌 PNG 图片，每层编码后不超过 8 MiB")
        data = base64.b64decode(image[len(prefix) :], validate=True)
        if data[:8] != b"\x89PNG\r\n\x1a\n" or data[12:16] != b"IHDR" or len(data) < 33:
            raise ValueError("PNG 文件错误")
        width, height = struct.unpack(">II", data[16:24])
        if not (0 < width <= 4096 and 0 < height <= 4096 and width * height <= 4194304):
            raise ValueError("图片分辨率过高，请缩小图片")


def style(material=None, appearance=None, layers=None):
    if isinstance(material, str):
        material = {"id": material}
    if material is not None:
        validate_material(material)
    a = {} if appearance is None else appearance
    validate_look(a)
    layers = [] if layers is None else layers
    if not isinstance(layers, list) or len(layers) > 32:
        raise ValueError("每个对象最多 32 个图文图层")
    for d in layers:
        validate_layer(d)
    return copy.deepcopy({"material": material, "appearance": a, "layers": layers})


def validate_items(items):
    if not isinstance(items, list) or len(items) > 10000:
        raise ValueError("材料列表无效")
    seen = set()
    for item in items:
        if not isinstance(item, dict) or set(item) != {"name", "style"}:
            raise ValueError("无效的材料记录")
        name, s = item["name"], item["style"]
        if not isinstance(name, str) or not 0 < len(name) <= 1024 or name in seen:
            raise ValueError("材料的对象名须唯一")
        seen.add(name)
        if (
            not isinstance(s, dict)
            or set(s) != {"material", "appearance", "layers"}
            or isinstance(s["material"], str)
        ):
            raise ValueError("材料记录字段不匹配")
        style(**s)
    return items


def store(demos=()):
    return ReviewStore(
        demos,
        suffix=".cadmotion-materials.json",
        version="cadmotion-materials-v1",
        validator=validate_items,
        limit=LIMIT,
    )


def report(meta, items):
    overrides = {o["name"]: o["style"] for o in items}
    result = []
    for part in meta:
        data = overrides.get(part["name"], part.get("style")) or style()
        m = data["material"]
        row = {
            "name": part["name"],
            "geometry_id": part["geometry_id"],
            "volume_mm3": part.get("volume_mm3"),
            "material": m,
            "appearance": data["appearance"],
            "layers": [
                {k: v for k, v in layer.items() if k != "image"} for layer in data["layers"]
            ],
        }
        if m:
            card = CARDS[m["id"]]
            values = {**card["values"], **m.get("values", {})}
            fields = dict(field_keys(card["layout"]))
            row.update(
                card=card,
                values=values,
                units={k: field["unit"] for k, field in fields.items()},
                missing=[k for k in fields if k not in values],
                overrides=m.get("values", {}),
                override_source=m.get("source", ""),
                local_axis=m.get("axis", "Z"),
                angle_deg=m.get("angle", 0),
            )
            if row["volume_mm3"] is not None and "density" in values:
                row["solid_mass_g"] = row["volume_mm3"] * values["density"] / 1e6
        result.append(row)
    return {
        "schema": "cadmotion-material-report-v1",
        "basis": "undeformed CAD solids, full density, no graphic layers",
        "solver_ready": False,
        "parts": result,
        "unmatched": sorted(overrides.keys() - {p["name"] for p in meta}),
    }
