"""Non-interactive scene checks and export using the same sampled keys as the viewer."""

import contextlib
import json
import math
import sys
import tempfile
import traceback
from bisect import bisect_right
from pathlib import Path

import build123d as b
import cm
import engine
import numpy as np

engine.b, engine.np = b, np


def matrices(info, t):
    """Match main.js seek(): interpolate, scale and rotate around the pivot, then translate."""
    times = info["times"]
    right = min(bisect_right(times, t), len(times) - 1)
    left = right - 1
    u = (t - times[left]) / (times[right] - times[left])
    result = []
    for p in info["parts"]:
        m = np.eye(4)
        if p["keys"]:
            a, z = np.asarray(p["keys"][left]), np.asarray(p["keys"][right])
            v = a + u * (z - a)
            x, y, z = np.asarray(p["axis"]) / np.linalg.norm(p["axis"])
            skew = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
            angle = math.radians(v[3])
            rotation = np.eye(3) + math.sin(angle) * skew + (1 - math.cos(angle)) * (skew @ skew)
            m[:3, :3] = rotation @ np.diag(v[4:])
            m[:3, 3] = v[:3] + p["pivot"] - m[:3, :3] @ p["pivot"]
        if p["parent"] >= 0:
            m = result[p["parent"]] @ m
        result.append(m)
    return [m.T.ravel().tolist() for m in result]


def load(args):
    path = args.model.resolve()
    if path.suffix.lower() not in {".py", ".step", ".stp", ".stl"}:
        raise ValueError("Unsupported model extension")
    overrides = {}
    for spec in args.params:
        name, _, value = spec.partition("=")
        if not name or name in overrides or not math.isfinite(float(value)):
            raise ValueError("Expected a unique LABEL=VALUE with a finite number")
        overrides[name] = float(value)
    with contextlib.redirect_stdout(sys.stderr):
        objects, info, body, _ = engine.build_scene(path, overrides)
    for part in info["parts"]:
        if not part["solid"]:
            xyz = np.frombuffer(body, dtype="<f4", count=part["nv"], offset=part["offset"]).reshape(
                -1, 3
            )
            part["mesh_size_mm"] = np.ptp(xyz, axis=0).tolist()
    params = {p["label"]: p["value"] for p in info["params"]}
    for key, value in overrides.items():
        if key not in params or value != params[key]:
            raise ValueError(f"Unknown or out-of-range slider {key}={value}. Available: {params}")
    t = info["start"] if args.at is None else args.at
    if not 0 <= t <= 1:
        raise ValueError("--at must be in [0,1]")
    return objects, info, params, t


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as f:
        f.write(data)


def check(args, objs, info, params, t):
    meta = info["parts"]
    names = [p["name"] for p in meta]
    pair = None
    if args.distance:
        pair = [names.index(label) for label in args.distance]
        if pair[0] == pair[1] or not all(meta[i]["solid"] for i in pair):
            raise ValueError("Distance needs two distinct solid parts")
    if args.samples is not None:
        if args.at is not None or not 2 <= args.samples <= 4097:
            raise ValueError("Use either --at or --samples 2..4097")
        times = sorted(
            set(np.linspace(0.0, 1.0, args.samples).tolist() + [m[0] for m in info["markers"]])
        )
    else:
        times = [t]
    parts = []
    for p, shape in zip(meta, objs):
        part = dict(name=p["name"], kind="solid" if p["solid"] else p["kind"], checked=p["check"])
        if p["solid"]:
            part.update(
                valid=bool(shape.is_valid and shape.volume > 0),
                volume_mm3=float(shape.volume),
                reference_size_mm=list(shape.bounding_box().size),
            )
        else:
            part["mesh_size_mm"] = p["mesh_size_mm"]
        parts.append(part)
    report = dict(
        model=args.model.name,
        parameters=params,
        parts=parts,
        frames=len(times),
        times=times,
        checked_parts=sum(p["check"] for p in meta),
        boolean_tests=0,
        hits=[],
        failed=[],
        timeline="motion",
        assembly_stages_excluded=len(info["stages"]),
    )
    for t in times:
        mats = matrices(info, t)
        data = engine.analyse(
            objs, meta, dict(action="check", matrices=mats, ids=list(range(len(objs))))
        )
        report["boolean_tests"] += data["tests"]
        for i, j, v in data["hits"]:
            report["hits"].append(dict(t=t, pair=[names[i], names[j]], volume_mm3=v))
        for i, j in data["failed"]:
            report["failed"].append(dict(t=t, pair=[names[i], names[j]]))
        if pair:
            d = engine.analyse(objs, meta, dict(action="distance", matrices=mats, ids=pair))[
                "distance"
            ]
            if "min_distance_mm" not in report or d < report["min_distance_mm"]:
                report.update(distance_pair=args.distance, min_distance_mm=d, min_distance_at=t)
    if report["failed"] or any(not p.get("valid", True) for p in parts):
        status, code = "incomplete", 2
    elif report["hits"]:
        status, code = "interference", 1
    elif report["checked_parts"] < 2:
        status, code = "geometry_only", 0
    else:
        status, code = "no_interference_at_samples", 0
    report["status"] = status
    result = json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2)
    if args.report:
        if args.report.suffix.lower() != ".json":
            raise ValueError("Use a new .json file for --report")
        save(args.report, (result + "\n").encode("utf-8"))
    print(result)
    return code


def export(args, objs, info, params, t):
    meta = info["parts"]
    names = [p["name"] for p in meta]
    ids = [names.index(args.part)] if args.part else list(range(len(names)))
    if any(not meta[i]["solid"] or not objs[i].is_valid for i in ids):
        raise ValueError("Export requires valid solid geometry. Select a solid with --part.")
    mats = matrices(info, t)
    ext = args.target.suffix.lower()
    if ext in (".step", ".stp"):
        data = engine.analyse(objs, meta, dict(action="export", matrices=mats, ids=ids))["file"]
    elif ext == ".stl":
        if len(ids) != 1 or len(objs[ids[0]].solids()) != 1:
            raise ValueError("STL needs a single solid. Use --part for an assembly.")
        i = ids[0]
        with tempfile.TemporaryDirectory(prefix="cadmotion_") as tmp:
            path = Path(tmp) / "part.stl"
            if not b.export_stl(engine.transform(objs[i], mats[i]), path, tolerance=0.02):
                raise RuntimeError("STL export failed")
            data = path.read_bytes()
    else:
        raise ValueError("Use a .step, .stp or .stl target")
    if not data:
        raise ValueError("Empty CAD export")
    save(args.target, data)
    print(
        json.dumps(
            dict(
                file=str(args.target.resolve()),
                bytes=len(data),
                t=t,
                parameters=params,
                parts=[names[i] for i in ids],
            ),
            ensure_ascii=False,
        )
    )
    return 0


def main():
    args = cm.parser().parse_args()
    if args.command == "materials":
        from cm_materials import report, store

        _, info, _, _ = load(args)
        data = report(info["parts"], store().exchange(args.model, {})["items"])
        text = json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False)
        if args.report:
            if args.report.suffix.lower() != ".json":
                raise ValueError("Use a new .json file for --report")
            save(args.report, (text + "\n").encode("utf-8"))
        print(text)
        return 0
    if args.command == "white":
        from white_model import write_white

        objs, info, params, t = load(args)
        data, report = write_white(args.target, objs, info["parts"], matrices(info, t))
        save(args.target, data)
        print(
            json.dumps(
                dict(file=str(args.target.resolve()), parameters=params, t=t, **report),
                ensure_ascii=False,
            )
        )
        return 0
    if args.command not in ("check", "export"):
        raise ValueError("Use cm.py for this command")
    return (check if args.command == "check" else export)(args, *load(args))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        traceback.print_exc(limit=5)
        sys.exit(2)
