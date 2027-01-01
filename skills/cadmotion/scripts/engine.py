"""Persistent geometry worker. The HTTP thread never executes model code."""

import ast
import contextlib
import gzip
import hashlib
import io
import json
import os
import struct
import sys
import time
import tokenize
import traceback
import types
from itertools import combinations
from pathlib import Path

import cadmotion as cm

ROOT = Path(__file__).resolve().parent
PALETTE = ["#4e8cd4", "#17a990", "#ec9955", "#8d8edb", "#dd6970", "#53b5c7", "#b8a174"]


def as_shape(x):
    if isinstance(x, b.Shape):
        return x
    if isinstance(x, (b.BuildPart, b.BuildLine, b.BuildSketch)):
        for k in ("part", "line", "sketch"):
            s = getattr(x, k, None)
            if isinstance(s, b.Shape):
                return s
    return None


def color(value, i):
    if value is None:
        return PALETTE[i % len(PALETTE)]
    try:
        if isinstance(value, (list, tuple)):
            value = b.Color(*value)
        elif isinstance(value, str):
            value = b.Color(value)
        return "#" + "".join("%02x" % min(255, max(0, round(v * 255))) for v in tuple(value)[:3])
    except Exception as e:
        raise ValueError("Invalid color: " + repr(value)) from e


def execute(path, params):
    cm._begin(params)
    state = cm._state
    deps = {path}
    if path.suffix.lower() in (".stp", ".step"):
        cm.show(b.import_step(str(path)))
    elif path.suffix.lower() == ".stl":
        cm.show(b.import_stl(str(path)), name=path.stem, check=False)
    else:
        prev_path = sys.path[:]
        prev_args = sys.argv
        prev_main = sys.modules["__main__"]
        cwd = Path.cwd()
        # Use a fresh main namespace and discard helper modules local to the model.
        sys.path.insert(0, str(path.parent))
        sys.argv = [str(path)]
        os.chdir(path.parent)
        mod = types.ModuleType("__main__")
        sys.modules["__main__"] = mod
        ns = vars(mod)
        ns.update(__file__=str(path), show=cm.show, show_object=cm.show)
        old = set(sys.modules)
        try:
            with tokenize.open(str(path)) as f:
                tree = ast.parse(f.read(), str(path))
            if tree.body and isinstance(tree.body[-1], ast.Expr):
                st = tree.body[-1]
                tree.body[-1] = ast.copy_location(
                    ast.Assign(targets=[ast.Name("_last", ast.Store())], value=st.value), st
                )
                ast.fix_missing_locations(tree)
            exec(compile(tree, str(path), "exec"), ns)
            if not state["parts"] and callable(ns.get("preview")):
                result = ns["preview"]()
                if not state["parts"] and result is not None:
                    cm.show(result)
            if not state["parts"]:
                for key in (
                    "result",
                    "assembly",
                    "model",
                    "part",
                    "obj",
                    "_last",
                    "sketch",
                    "line",
                    *reversed(ns),
                ):
                    x = ns.get(key)
                    if as_shape(x) is not None or (
                        isinstance(x, (list, tuple))
                        and len(x)
                        and all(as_shape(v) is not None for v in x)
                    ):
                        cm.show(x)
                        break
        finally:
            os.chdir(cwd)
            sys.path[:] = prev_path
            sys.argv = prev_args
            sys.modules["__main__"] = prev_main
            for key in set(sys.modules) - old:
                f = getattr(sys.modules.get(key), "__file__", None)
                if f and str(f).lower().endswith(".py"):
                    dep = Path(f).resolve()
                    if dep.is_relative_to(path.parent) and not any(
                        x in dep.parts for x in ("site-packages", ".venv")
                    ):
                        deps.add(dep)
                        sys.modules.pop(key, None)
    if not state["parts"]:
        raise ValueError("未找到可预览的几何体。请在脚本末尾添加 show(result) 或为 result 赋值。")
    return state, sorted(map(str, deps))


def flatten(item, xf=None):
    x = item["obj"]
    if isinstance(x, (tuple, list, dict)):
        for key, sub in x.items() if isinstance(x, dict) else enumerate(x):
            yield from flatten(
                dict(item, obj=sub, name=str(key) if isinstance(x, dict) else item["name"]), xf
            )
        return
    obj = as_shape(x)
    if obj is None:
        raise TypeError("Expected a build123d Shape or builder, got " + type(x).__name__)
    if obj.is_empty:
        return
    name = item["name"] or obj.label
    own_color = item["color"] if item["color"] is not None else obj.color
    if obj.children:
        loc = obj.location if xf is None else xf * obj.location
        for sub in obj.children:
            yield from flatten(
                dict(
                    item,
                    obj=sub,
                    name=None,
                    group=item["group"] or name or "装配体",
                    body=item["body"] or (name if item["group"] else ""),
                    color=item["color"] if item["color"] is not None else (sub.color or own_color),
                ),
                loc,
            )
    else:
        if xf is not None:
            obj = obj.moved(xf)
        yield dict(item, obj=obj, color=own_color, name=name)


def geometry(s):
    for pair in cm._cache.values():
        if pair[0] is s:
            if pair[1] is None:
                pair[1] = make_geometry(s)
            return pair[1]
    return make_geometry(s)


def make_geometry(s):
    if len(s.faces()):
        v, f = s.tessellate(0.045, 0.22)
        if len(f):
            return (
                np.asarray([tuple(x) for x in v], dtype="<f4"),
                np.asarray(f, dtype="<u4").ravel(),
                "mesh",
            )
    lines = []
    for edge in s.edges():
        if edge.length < 1.0e-8:
            continue
        if edge.geom_type == b.GeomType.LINE:
            pts = [edge @ 0, edge @ 1]
        else:
            try:
                pts = edge.positions(deflection=0.025)
            except (TypeError, ValueError):
                pts = edge.positions(np.linspace(0, 1, 81).tolist())
        for a, z in zip(pts, pts[1:]):
            lines.extend([tuple(a), tuple(z)])
    if lines:
        return np.asarray(lines, dtype="<f4"), np.array([], dtype="<u4"), "line"
    return (
        np.asarray([tuple(v.center()) for v in s.vertices()], dtype="<f4"),
        np.array([], dtype="<u4"),
        "point",
    )


def build_scene(path, params):
    state, deps = execute(path, params)
    objs = []
    meta = []
    body = bytearray()
    names = {}
    ts = sorted(
        set(np.linspace(0.0, 1.0, state["samples"]).tolist() + [x for x, _ in state["markers"]])
    )
    for request in state["parts"]:
        for item in flatten(request):
            s = item["obj"]
            v, f, kind = geometry(s)
            if not len(v):
                continue
            i = len(objs)
            key = str(item["name"] or ("零件 %02d" % (i + 1)))
            name = key
            num = 2
            while name in names:
                name = key + " · " + str(num)
                num += 1
            parent = item["parent"]
            if parent is not None and parent not in names:
                raise ValueError("父件应先于子件声明: " + str(parent))
            names[name] = i
            fn = item["motion"]
            keys = None
            if fn is not None:
                keys = np.asarray([fn(t) for t in ts], dtype=float)
                if (
                    keys.shape != (len(ts), 7)
                    or not np.isfinite(keys).all()
                    or (keys[:, 4:] <= 0).any()
                ):
                    raise ValueError("motion(t) 应返回 pose()，缩放值须为正数")
                keys = keys.round(9).tolist()
            is_solid = kind == "mesh" and bool(s.solids())
            geometry_id = hashlib.sha256(v)
            geometry_id.update(f)
            meta.append(
                dict(
                    name=name,
                    geometry_id=geometry_id.hexdigest()[:24],
                    region=item["region"],
                    color_code=state["color_codes"].get(item["region"]),
                    color_hex=state["color_hexes"].get(item["region"]),
                    group=item["group"] or "模型",
                    body=item["body"] or "默认主体",
                    group_tags=item["group_tags"],
                    body_tags=item["body_tags"],
                    tags=item["tags"],
                    color=color(item["color"], i),
                    explicit_color=item["color"] is not None,
                    style=item.get("style"),
                    volume_mm3=float(s.volume) if is_solid else None,
                    kind=kind,
                    offset=len(body),
                    nv=v.size,
                    nf=f.size,
                    axis=item["axis"],
                    pivot=item["pivot"],
                    explode=item["explode"],
                    check=is_solid and item["check"],
                    solid=is_solid,
                    parent=names.get(parent, -1),
                    keys=keys,
                )
            )
            body.extend(v.tobytes())
            body.extend(f.tobytes())
            objs.append(s)
    if not objs:
        raise ValueError("几何体为空，请检查建模脚本。")
    for stage in state.get("stages", []):
        for action in stage["actions"]:
            if action["i"] >= len(objs):
                raise ValueError("Unknown part index in stage " + stage["title"])
    tracks = [
        dict(label=k, values=[float(fn(t)) for t in ts], unit=u, digits=max(0, min(5, d)))
        for k, fn, u, d in state["tracks"]
    ]
    info = {k: state[k] for k in ("params", "title", "duration", "markers", "start", "section")}
    info.update(
        stages=state.get("stages", []),
        parts=meta,
        tracks=tracks,
        times=ts,
        animated=bool(tracks or any(item["keys"] for item in meta)),
        filename=path.name,
    )
    return objs, info, body, deps


def scene(path, params):
    objs, info, body, deps = build_scene(path, params)
    head = json.dumps(info, allow_nan=False, ensure_ascii=False, separators=(",", ":")).encode()
    head += b" " * ((-len(head)) % 4)
    payload = gzip.compress(struct.pack("<I", len(head)) + head + body, compresslevel=3, mtime=0)
    return objs, info["parts"], payload, deps


def transform(s, values):
    m = np.asarray(values, dtype=float).reshape(4, 4).T
    if not np.isfinite(m).all() or not np.allclose(m[3], [0, 0, 0, 1]):
        raise ValueError("Invalid transform")
    if np.allclose(m, np.eye(4), rtol=0, atol=1e-10):
        return s
    if np.allclose(m[:3, :3].T @ m[:3, :3], np.eye(3), atol=1e-8):
        from nanocct.gp import gp_Trsf

        tr = gp_Trsf()
        tr.SetValues(*m[:3].ravel().tolist())
        return s.moved(b.Location(tr))
    return s.transform_geometry(b.Matrix(m.tolist()))


def analyse(objs, meta, msg):
    mats = msg["matrices"]
    ids = msg["ids"]
    kind = msg["action"]
    if len(mats) != len(objs) or not ids or any(not (0 <= i < len(objs)) for i in ids):
        raise ValueError("请重新选择零件")
    shapes = {i: transform(objs[i], mats[i]) for i in ids}
    if kind == "distance":
        p, q = ids
        d = shapes[p].distance_to(shapes[q])
        return {"distance": float(d)}
    if kind == "export":
        if any(not meta[i]["solid"] for i in ids):
            raise ValueError("STEP 导出只支持实体。请隐藏网格、线框和草图。")
        children = []
        for idx, s in shapes.items():
            tmp = s.moved(b.Location())
            tmp.label = meta[idx]["name"]
            tmp.color = b.Color(meta[idx]["color"])
            children.append(tmp)
        import tempfile

        with tempfile.TemporaryDirectory(prefix="cadmotion_") as folder:
            path = Path(folder) / "frame.step"
            if not b.export_step(b.Compound(children=children), str(path)):
                raise RuntimeError("STEP export failed")
            return {"file": path.read_bytes()}
    candidates = [i for i in ids if meta[i]["check"]]
    bounds = {i: shapes[i].bounding_box() for i in candidates}
    hits = []
    n = 0
    errs = []
    for i, j in combinations(candidates, 2):
        p, q = bounds[i], bounds[j]
        if any(
            min(getattr(p.max, k), getattr(q.max, k)) - max(getattr(p.min, k), getattr(q.min, k))
            < 1e-6
            for k in "XYZ"
        ):
            continue
        n += 1
        try:
            z = shapes[i].intersect(shapes[j])
            vol = sum(x.volume for x in z.solids()) if z else 0.0
            if vol > 1e-6:
                hits.append([i, j, float(vol)])
        except Exception:
            errs.append([i, j])
    return dict(
        hits=hits, tests=n, failed=errs, count=len(candidates), skipped=len(ids) - len(candidates)
    )


def worker_request(pages, msg):
    """Reuse exact solids and feature indexes only for the requested model page."""
    key = msg.get("page")
    if msg["action"] == "discard":
        for removed in msg["keys"]:
            pages.pop(removed, None)
        return {}
    if msg["action"] == "build":
        try:
            objs, meta, data, deps = scene(Path(msg["path"]), msg["params"])
        finally:
            # The model namespace may hold additional shapes or Python callbacks.
            cm._state = None
        pages[key] = {"rev": msg["rev"], "objs": objs, "meta": meta}
        return {"data": data, "deps": deps}
    page = pages.get(key)
    if not page or page["rev"] != msg["rev"]:
        raise RuntimeError("模型已变化，请重新生成后再试。")
    if msg["action"] == "material_report":
        from cm_materials import report

        return report(page["meta"], msg["items"])
    if msg["action"] in ("features", "measure"):
        if "ruler" not in page:
            from ruler import Ruler

            page["ruler"] = Ruler(page["objs"], page["meta"])
        ruler = page["ruler"]
        return ruler.index() if msg["action"] == "features" else ruler.measure(msg["pairs"])
    return analyse(page["objs"], page["meta"], msg)


def worker(conn):
    global b, np
    sys.dont_write_bytecode = True
    try:
        import build123d as b
        import numpy as np
    except Exception:
        conn.send(dict(error=traceback.format_exc()))
        return
    pages = {}
    while True:
        try:
            msg = conn.recv()
        except EOFError:
            return
        start = time.perf_counter()
        stream = io.StringIO()
        try:
            with contextlib.redirect_stdout(stream), contextlib.redirect_stderr(stream):
                result = worker_request(pages, msg)
        except BaseException:
            result = dict(error=traceback.format_exc()[-4000:])
        result.update(
            ms=round((time.perf_counter() - start) * 1000),
            log=stream.getvalue()[-2000:],
        )
        conn.send(result)
