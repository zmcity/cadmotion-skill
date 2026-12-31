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
        if not isinstance(item, dict) or set(item) - {"ruler"} != {
            "part",
            "points",
            "color",
            "kind",
            "text",
            "offset",
        }:
            raise ValueError("无效的批注字段")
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


class ReviewStore:
    def __init__(self, demos, *, suffix=".cadmotion.json", version=FORMAT, validator=validate):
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
                raise ValueError("批注文件是符号链接，已停止读写")
            try:
                with sidecar.open("rb") as f:
                    raw = f.read(MAX_BYTES + 1)
            except FileNotFoundError:
                raw = b""
        if len(raw) > MAX_BYTES:
            raise ValueError("批注文件过大")
        if raw:
            doc = json.loads(raw)
            if not isinstance(doc, dict) or doc.get("format") != self.version:
                raise ValueError("已有同名文件格式不符，已保留原文件")
            items = self.validator(doc.get("items"))
        else:
            items = []
        version = hashlib.sha256(raw).hexdigest()
        if "items" not in request:
            return dict(version=version, items=items, demo=demo)
        if version != request.get("version"):
            raise ValueError("批注已在其他窗口修改。请先截图保留当前内容，再刷新加载最新版本。")
        items = self.validator(request["items"])
        raw = json.dumps(
            dict(format=self.version, items=items),
            ensure_ascii=False,
            separators=(",", ":"),
            allow_nan=False,
        ).encode("utf-8")
        if len(raw) > MAX_BYTES:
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
