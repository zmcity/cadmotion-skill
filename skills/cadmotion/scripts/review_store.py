"""Per-design review notes. No paths supplied by the browser are used for writes."""

import hashlib
import json
import math
import os
import tempfile
from pathlib import Path

FORMAT = "cadmotion-review-v1"
MAX_BYTES = 3_800_000


def valid_display(obj):
    return (
        isinstance(obj, dict)
        and isinstance(obj.get("id"), str)
        and 0 < len(obj["id"]) <= 64
        and isinstance(obj.get("fields"), str)
        and obj["fields"] == "".join(c for c in "dxyz" if c in obj["fields"])
    )


def validate(items):
    def vector(v, size):
        return (
            isinstance(v, list)
            and len(v) == size
            and all(type(x) in (float, int) and math.isfinite(x) and abs(x) < 1e12 for x in v)
        )

    if not isinstance(items, list) or len(items) > 200:
        raise ValueError("批注列表格式错误或超过 200 条")
    for item in items:
        if not isinstance(item, dict) or set(item) - {"ruler", "planeId", "pointId", "hidden"} != {
            "part",
            "points",
            "color",
            "kind",
            "text",
            "offset",
        }:
            raise ValueError("无效的批注字段")
        if type(item.get("hidden", False)) is not bool:
            raise ValueError("批注显隐设置无效")
        kind, label, part = item["kind"], item["text"], item["part"]
        if "ruler" in item and (
            not valid_display(item["ruler"]) or set(item["ruler"]) != {"id", "fields"}
        ):
            raise ValueError("关联量尺格式错误")
        pts = item["points"]
        if part is not None and (not isinstance(part, str) or not part or len(part) > 1024):
            raise ValueError("无效的零件名")
        if not isinstance(label, str) or len(label) > 280 or (kind == "note" and not label.strip()):
            raise ValueError("请填写 1 到 280 字的批注")
        if type(item["color"]) is not int or not 0 <= item["color"] < 4:
            raise ValueError("无效的批注颜色")
        if (
            not isinstance(pts, list)
            or not all(vector(pt, 3) for pt in pts)
            or not vector(item["offset"], 2)
        ):
            raise ValueError("无效的批注坐标")
        if not (
            kind == "note"
            and len(pts) == 1
            or kind == "arrow"
            and len(pts) == 2
            or kind == "pen"
            and 2 <= len(pts) <= 4096
        ):
            raise ValueError("无效的批注形状")
    return items


def validate_planes(planes, items):
    """Point-anchored notes and plane-anchored strokes have independent identities."""

    def vec(p):
        return (
            isinstance(p, list)
            and len(p) == 3
            and all(type(v) in (int, float) and abs(v) < 1e12 for v in p)
        )

    def ident(s):
        return isinstance(s, str) and 0 < len(s) <= 64

    if not isinstance(planes, list) or len(planes) > 400:
        raise ValueError("参考平面数量无效")
    by_id = {}
    for p in planes:
        if (
            not isinstance(p, dict)
            or set(p) - {"hidden"} != {"id", "part", "origin", "normal"}
            or type(p.get("hidden", False)) is not bool
            or not ident(p["id"])
            or p["id"] in by_id
            or not vec(p["origin"])
            or not vec(p["normal"])
            or abs(math.hypot(*p["normal"]) - 1) > 1e-6
            or (p["part"] is not None and not isinstance(p["part"], str))
        ):
            raise ValueError("参考平面格式无效")
        by_id[p["id"]] = p
    points = {}
    for item in items:
        if "planeId" not in item and "pointId" not in item:
            continue
        if item["kind"] == "note":
            key = item.get("pointId")
            ref = (item["part"], item["points"][0])
            if "planeId" in item or not ident(key) or points.setdefault(key, ref) != ref:
                raise ValueError("文字批注只关联参考点，同一点的零件与坐标须一致")
            continue
        if "pointId" in item:
            raise ValueError("笔迹应附着于平面")
        if not ident(item.get("planeId")) or item["planeId"] not in by_id:
            raise ValueError("缺少参考平面")
        p = by_id[item["planeId"]]
        if item["part"] != p["part"] or any(
            abs(sum((x - y) * n for x, y, n in zip(pt, p["origin"], p["normal"]))) > 1e-4
            for pt in item["points"]
        ):
            raise ValueError("批注坐标不在对应的参考平面上")
    return planes


def validate_rulers(items):
    if not isinstance(items, list) or len(items) > 100:
        raise ValueError("量尺列表格式错误或超过 100 条")

    def vector(values, n):
        return (
            isinstance(values, list)
            and len(values) == n
            and all(type(v) in (float, int) and math.isfinite(v) and abs(v) < 1e12 for v in values)
        )

    kinds = (
        "point",
        "surface",
        "vertex",
        "mid",
        "center",
        "edge",
        "face",
        "meshVertex",
        "meshMid",
        "segment",
        "triangle",
    )
    seen = set()
    for item in items:
        if (
            not valid_display(item)
            or set(item) != {"id", "fields", "refs", "offset"}
            or not vector(item["offset"], 2)
            or item["id"] in seen
        ):
            raise ValueError("量尺标注格式错误")
        seen.add(item["id"])
        if not isinstance(item["refs"], list) or len(item["refs"]) != 2:
            raise ValueError("请选择两个对象")
        for ref in item["refs"]:
            if (
                not isinstance(ref, dict)
                or set(ref) != {"kind", "part", "index", "at", "stamp"}
                or ref["kind"] not in kinds
                or not isinstance(ref["part"], str)
                or not 0 < len(ref["part"]) <= 1024
                or not vector(ref["at"], 3)
                or type(ref["index"]) is not int
                or ref["index"] < 0
                or not isinstance(ref["stamp"], str)
                or len(ref["stamp"]) != 24
            ):
                raise ValueError("量尺特征无效")
    return items


def validate_tree(items):
    """Each entry is keyed by group, by (group, body), or by unique object name."""

    def name(s):
        return isinstance(s, str) and 0 < len(s.strip()) <= 1024

    if not isinstance(items, list) or len(items) > 10000:
        raise ValueError("分类记录数量无效")
    seen = set()
    for entry in items:
        if not isinstance(entry, dict) or not {"key", "tags"} <= set(entry) <= {
            "key",
            "tags",
            "path",
        }:
            raise ValueError("无效的分类记录")
        key, tags = entry["key"], entry["tags"]
        if (
            not isinstance(key, list)
            or len(key) not in (2, 3)
            or not all(map(name, key))
            or (key[0], len(key)) not in {("group", 2), ("body", 3), ("object", 2)}
            or tuple(key) in seen
        ):
            raise ValueError("无效或重复的分类名称")
        seen.add(tuple(key))
        if (
            not isinstance(tags, list)
            or len(tags) > 100
            or not all(name(t) and len(t) <= 80 for t in tags)
        ):
            raise ValueError("无效的标签")
        if "path" in entry:
            path = entry["path"]
            if (
                key[0] != "object"
                or not isinstance(path, list)
                or len(path) != 2
                or not all(map(name, path))
            ):
                raise ValueError("对象的组与主体名称无效")
    return items


class ReviewStore:
    def __init__(self, demos, *, suffix=".cadmotion.json", version=FORMAT, validator=validate, limit=MAX_BYTES):
        self.limit = limit
        self.suffix, self.version, self.validator = suffix, version, validator
        # Never save sample reviews into the installed skill.
        self.samples = {path.resolve(): b"" for path in demos}

    def exchange(self, path, request):
        """Called under the studio lock for the active model only."""
        path = path.resolve()
        demo = path in self.samples
        sidecar = path.with_name(path.name + self.suffix)
        if demo:
            raw = self.samples[path]
        else:
            if sidecar.is_symlink():
                raise ValueError("记录文件是符号链接，已停止读写")
            try:
                with sidecar.open("rb") as f:
                    raw = f.read(self.limit + 1)
            except FileNotFoundError:
                raw = b""
        if len(raw) > self.limit:
            raise ValueError("记录文件过大")
        extra = {}
        if raw:
            doc = json.loads(raw)
            if not isinstance(doc, dict) or doc.get("format") != self.version:
                raise ValueError("已有同名文件格式不符，已保留原文件")
            items = self.validator(doc.get("items"))
            if self.version == FORMAT:
                # 1.2.0 already stored a complete local point on each note. Detach the
                # redundant parent in memory only, without dropping any reusable planes.
                for item in items:
                    if item["kind"] == "note" and "pointId" in item:
                        item.pop("planeId", None)
                extra["planes"] = validate_planes(doc.get("planes", []), items)
        else:
            items = []
        version = hashlib.sha256(raw).hexdigest()
        if "items" not in request:
            return dict(version=version, items=items, demo=demo, **extra)
        if version != request.get("version"):
            raise ValueError("记录已在其他窗口修改，请先保留当前内容，再刷新加载最新版本。")
        items = self.validator(request["items"])
        if self.version == FORMAT:
            extra["planes"] = validate_planes(request.get("planes", extra.get("planes", [])), items)
        raw = json.dumps(
            dict(format=self.version, items=items, **extra),
            ensure_ascii=False,
            separators=(",", ":"),
            allow_nan=False,
        ).encode("utf-8")
        if len(raw) > self.limit:
            raise ValueError("批注数据过大，请减少笔迹")
        if demo:
            self.samples[path] = raw
        else:
            f = tempfile.NamedTemporaryFile(dir=path.parent, prefix=".cadmotion-", delete=False)
            tmp = Path(f.name)
            try:
                with f:
                    f.write(raw)
                os.replace(tmp, sidecar)
            finally:
                tmp.unlink(missing_ok=True)
        return dict(version=hashlib.sha256(raw).hexdigest(), demo=demo)
