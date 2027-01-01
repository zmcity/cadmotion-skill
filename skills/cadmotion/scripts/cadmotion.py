"""CadMotion · small, dependency-free declarations for a build123d preview."""

import math
import re

_state = None


def _begin(values):
    global _state
    _state = dict(
        values=values,
        parts=[],
        color_codes={},
        color_hexes={},
        tracks=[],
        params=[],
        markers=[],
        duration=6.0,
        start=0.0,
        title="",
        section=None,
        samples=161,
    )


def _vec(v):
    x, y, z = map(float, v)
    if not all(math.isfinite(k) for k in (x, y, z)):
        raise ValueError("Coordinates must be finite")
    return [x, y, z]


def pose(xyz=(0, 0, 0), angle=0, scale=(1, 1, 1)):
    """Millimetres and degrees. Scale acts about the part pivot before rotation."""
    return _vec(xyz) + [float(angle)] + _vec(scale)


def timeline(title="", *, duration=6, markers=(), start=0, section=None, samples=161):
    """Times in markers, start and callbacks are fractions in [0,1]."""
    if _state is None:
        return
    m = sorted((float(t), str(label)) for t, label in markers)
    if not (
        0 < duration <= 86400
        and 0 <= start <= 1
        and 2 <= samples <= 4097
        and all(0 <= t <= 1 for t, _ in m)
    ):
        raise ValueError("Invalid timeline duration, samples, start or marker")
    if section is not None and (section[0] not in ("X", "Y", "Z") or not 0 <= section[1] <= 1):
        raise ValueError("section must be ('X'|'Y'|'Z', fraction)")
    _state.update(
        title=str(title),
        duration=float(duration),
        markers=m,
        start=start,
        section=section,
        samples=int(samples),
    )


def slider(label, default, low, high, step=1, unit="mm"):
    """Expose a design parameter. Changing it re-evaluates this script."""
    if _state is None:
        return default
    if (
        not all(math.isfinite(v) for v in (low, high, default, step))
        or low >= high
        or step <= 0
        or not low <= default <= high
    ):
        raise ValueError("Invalid range for " + label)
    if any(s["label"] == label for s in _state["params"]):
        raise ValueError("Repeated slider " + label)
    value = min(high, max(low, float(_state["values"].get(label, default))))
    if all(isinstance(x, int) for x in (low, high, default, step)):
        value = int(round(value))
    _state["params"].append(
        dict(label=label, default=default, low=low, high=high, step=step, value=value, unit=unit)
    )
    return value


def readout(label, func, unit="mm", digits=2):
    """Display an animated value, computed from the same driver as the mechanism."""
    if _state is not None:
        _state["tracks"].append((str(label), func, str(unit), int(digits)))


def _tags(values):
    if values is None:
        return []
    if isinstance(values, str):
        values = [values]
    result = []
    for value in values:
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > 80:
            raise ValueError("Tags must be nonempty strings up to 80 characters")
        value = value.strip()
        if value not in result:
            result.append(value)
    return result


def material_library():
    """Return independent copies of the offline material cards, sources and unit schema."""
    import copy
    from cm_materials import LIBRARY

    return copy.deepcopy(LIBRARY)


def png_texture(path):
    """Embed a local PNG in a model's image layer."""
    import base64
    from pathlib import Path

    return "data:image/png;base64," + base64.b64encode(Path(path).read_bytes()).decode("ascii")


def show(
    shape,
    *others,
    name=None,
    group="",
    body="",
    group_tags=(),
    body_tags=(),
    tags=(),
    color=None,
    material=None,
    appearance=None,
    layers=None,
    region=None,
    color_code=None,
    color_hex=None,
    motion=None,
    pivot=(0, 0, 0),
    axis=(0, 0, 1),
    parent=None,
    explode=None,
    check=True,
):
    """Show one or more solids, sketches, wires or assemblies. Geometry starts in world coordinates.
    motion(t) returns pose(...). Parent names refer to parts shown earlier in the same file.
    group / body / name define the three tree levels, independently of motion parents.
    group_tags and body_tags apply to all descendants. tags label this object only.
    region names an independently paintable area of a single toy, never a filament slot.
    color_code is an optional text hint for that region, e.g. "10603 青色".
    material is a catalog id or a card override. appearance and layers control display only.
    color_hex is a separate #RRGGBB label. Neither hint changes the display material.
    """
    if _state is None:
        return shape
    if region is not None:
        if not isinstance(region, str) or not region.strip():
            raise ValueError("Specify a nonempty paint region name")
        region = region.strip()
        if color is None:
            color = "#F4F3EF"
    if color_code is not None:
        if region is None:
            raise ValueError("color_code requires a paint region")
        if (
            not isinstance(color_code, str)
            or not color_code.strip()
            or not color_code.isprintable()
        ):
            raise ValueError("Use a nonempty, single-line color_code string")
        code = color_code.strip()
        if _state["color_codes"].setdefault(region, code) != code:
            raise ValueError(f"Conflicting color codes for region {region}")
    if color_hex is not None:
        if region is None:
            raise ValueError("color_hex requires a paint region")
        if not isinstance(color_hex, str) or not re.fullmatch(r"#[0-9A-Fa-f]{6}", color_hex):
            raise ValueError("Use #RRGGBB for color_hex")
        value = color_hex.upper()
        if _state["color_hexes"].setdefault(region, value) != value:
            raise ValueError(f"Conflicting color_hex values for region {region}")
    ax = _vec(axis)
    if sum(n * n for n in ax) < 1e-16:
        raise ValueError("Invalid joint axis")
    group_tags, body_tags, tags = map(_tags, (group_tags, body_tags, tags))
    display = None
    if material is not None or appearance is not None or layers is not None:
        from cm_materials import style

        display = style(material, appearance, layers)
    for obj in (shape, *others):
        _state["parts"].append(
            dict(
                obj=obj,
                name=name,
                region=region,
                group=str(group or "").strip(),
                body=str(body or "").strip(),
                group_tags=group_tags,
                body_tags=body_tags,
                tags=tags,
                color=color,
                style=display,
                motion=motion,
                pivot=_vec(pivot),
                axis=ax,
                parent=parent,
                explode=None if explode is None else _vec(explode),
                check=bool(check),
            )
        )
    return shape


show_object = show


def slide(direction, travel):
    """Prismatic motion. travel may be a distance or a function of t."""
    unit = _vec(direction)
    length = math.sqrt(sum(v * v for v in unit))
    if length == 0:
        raise ValueError("Zero direction")

    def at(t):
        d = travel(t) if callable(travel) else t * travel
        return pose([v * d / length for v in unit])

    return at


def turn(degrees):
    """Revolute motion, about the axis and pivot passed to show()."""
    return lambda t: pose(angle=degrees(t) if callable(degrees) else t * degrees)


def sequence(steps):
    """Define independent removal stages. The viewer reverses them for assembly."""
    if _state is None:
        return
    stages = []
    for step in steps:
        duration = float(step["duration"])
        if not 0 < duration <= 60 or not step["actions"]:
            raise ValueError("A stage needs actions and a duration in (0, 60] seconds")
        actions = []
        for raw in step["actions"]:
            a = dict(raw)
            if not isinstance(a["i"], int) or a["i"] < 0:
                raise ValueError("Expected a zero-based part index")
            if "v" in a:
                a["v"] = _vec(a["v"])
            if "path" in a or "spin" in a:
                a["axis"] = _vec(a["axis"])
                a["pivot"] = _vec(a["pivot"])
                if not any(a["axis"]):
                    raise ValueError("Invalid stage rotation axis")
            if "path" in a:
                if len(a["path"]) < 2 or any(len(p) != 4 for p in a["path"]):
                    raise ValueError("Provide at least two path samples of x, y, z, angle")
                a["path"] = [list(map(float, p)) for p in a["path"]]
            if "spin" in a:
                a["spin"] = float(a["spin"])
                a["pitch"] = float(a["pitch"])
                if "v" not in a or a["pitch"] <= 0:
                    raise ValueError("Screw motion needs translation and positive pitch")
            actions.append(a)
        stages.append(
            dict(
                title=str(step["title"]), back=str(step["back"]), duration=duration, actions=actions
            )
        )
    _state["stages"] = stages


# Opt-in cache for pure build123d shape constructors in local modules.
# The file digest invalidates all entries when a dimension or helper changes.
_cache = {}


def cached(factory, *args):
    """Memoize a pure factory returning a shape. Treat the returned body as immutable."""
    import hashlib
    from pathlib import Path

    code = factory.__code__
    path = Path(code.co_filename)
    fingerprint = hashlib.sha256(path.read_bytes()).digest()
    key = (str(path), fingerprint, factory.__qualname__, args)
    if key not in _cache:
        if len(_cache) >= 48:
            _cache.pop(next(iter(_cache)))
        _cache[key] = [factory(*args), None]
    return _cache[key][0]
