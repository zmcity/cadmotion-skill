"""Lazy CAD feature index and distances for the interactive 3D ruler."""

import hashlib
import math
from functools import cached_property

import build123d as b
from engine import transform
from nanocct.BRep import BRep_Tool
from nanocct.TopLoc import TopLoc_Location


def coords(v):
    return [float(n) for n in v]


def edge_record(e, length, vertices):
    kind = e.geom_type.name
    if kind == "LINE":
        pts = [e @ 0, e @ 1]
    else:
        # Sampling is for screen picking only. Distance uses the original trimmed edge.
        try:
            pts = e.positions(deflection=max(0.005, length / 8000))
        except (TypeError, ValueError, RuntimeError):
            pts = []
        if len(pts) < 3 or len(pts) > 257:
            pts = [e @ (k / 80) for k in range(81)]
    record = dict(
        kind=kind,
        length_mm=length,
        points=[coords(p) for p in pts],
        mid=None if e.is_closed else coords(e @ 0.5),
        center=coords(e.arc_center) if kind in ("CIRCLE", "ELLIPSE") else None,
    )
    if kind == "CIRCLE":
        record.update(diameter_mm=2 * e.radius, normal=coords(e.normal()), closed=e.is_closed)
        if e.is_closed:
            # Auto snap prioritises the coincident endpoint of a closed edge.
            record["seam"] = vertices.get(next(iter(e.vertices()), None))
    return record


def face_record(face, index, first, count):
    # Use trimmed CAD geometry (including inner wires), never the projected outline.
    kind = face.geom_type.name
    record = dict(first=first, count=count, index=index, kind=kind, area_mm2=face.area)
    if kind == "PLANE":
        record["normal"] = coords(face.normal_at())
    elif kind == "CYLINDER":
        record.update(diameter_mm=2 * face.radius, normal=coords(face.axis_of_rotation.direction))
    return record


class Part:
    def __init__(self, shape, meta):
        self.shape = shape
        self.meta = meta

    @cached_property
    def features(self):
        # build123d tessellate emits triangles consecutively in faces() order.
        self.faces = list(self.shape.faces())
        ranges = []
        start = 0
        mesh = False
        for i, face in enumerate(self.faces):
            tri = BRep_Tool.Triangulation_s(face.wrapped, TopLoc_Location())
            if tri is None:
                continue
            if BRep_Tool.Surface_s(face.wrapped) is None:
                mesh = True
                break
            count = tri.NbTriangles()
            ranges.append(face_record(face, i, start, count))
            start += count
        if start * 3 != self.meta["nf"]:
            mesh = True
        self.edges = [] if mesh else list(self.shape.edges())
        vertices = [] if mesh else list(self.shape.vertices())
        self.vertices = [coords(v.center()) for v in vertices]
        vertex_ids = {v: i for i, v in enumerate(vertices)}
        edges = []
        seams = set()
        if not mesh:
            for face in self.faces:
                if face.geom_type != b.GeomType.PLANE:
                    seams.update(
                        hash(edge)
                        for edge in face.edges()
                        if BRep_Tool.IsClosed_s(edge.wrapped, face.wrapped)
                    )
        for i, e in enumerate(self.edges):
            # Skip parametric seams on closed surfaces; they are not physical edges.
            length = e.length
            if length < 1e-8 or hash(e) in seams:
                continue
            edges.append(dict(index=i, **edge_record(e, length, vertex_ids)))
        topology = (
            len(self.vertices),
            [(e["index"], e["kind"]) for e in edges],
            [(f["index"], f["kind"]) for f in ranges],
        )
        stamp = hashlib.sha256(repr(topology).encode()).hexdigest()[:24]
        return dict(
            name=self.meta["name"],
            mesh=mesh,
            faces=[] if mesh else ranges,
            vertices=self.vertices,
            edges=edges,
            topology=stamp,
            geometry=self.meta["geometry_id"],
        )

    @cached_property
    def tessellation(self):
        return self.shape.tessellate(0.045, 0.22)

    def resolve(self, ref):
        info = self.features
        kind = ref["kind"]
        i = ref["index"]
        expected = (
            info["geometry"] if info["mesh"] or kind in ("point", "surface") else info["topology"]
        )
        if ref["stamp"] != expected or not isinstance(i, int) or i < 0:
            raise ValueError("几何已变化，请重选量尺")
        if kind == "point":
            return b.Vertex(*ref["at"])
        if info["mesh"]:
            vertices, faces = self.tessellation
            if kind == "triangle":
                return b.Face(b.Wire.make_polygon([vertices[k] for k in faces[i]], close=True))
            if kind not in ("meshVertex", "meshMid", "segment"):
                raise ValueError("网格特征无效")
            indices = faces[i // 3]
            a = vertices[indices[i % 3]]
            z = vertices[indices[(i + 1) % 3]]
            if kind == "meshVertex":
                return b.Vertex(*a)
            if kind == "meshMid":
                return b.Vertex(*((a + z) * 0.5))
            return b.Edge.make_line(a, z)
        if kind == "vertex":
            return b.Vertex(*self.vertices[i])
        if kind == "center":
            return b.Vertex(*self.edges[i].arc_center)
        if kind == "mid":
            return b.Vertex(*(self.edges[i] @ 0.5))
        if kind == "edge":
            return self.edges[i]
        if kind == "face":
            return self.faces[i]
        if kind == "surface":
            _, foot, _ = self.faces[i].distance_to_with_closest_points(b.Vector(*ref["at"]))
            return b.Vertex(*foot)
        raise ValueError("无法识别量尺特征")


class Ruler:
    def __init__(self, objs, meta):
        self.parts = {m["name"]: Part(s, m) for s, m in zip(objs, meta, strict=True)}

    def index(self):
        return dict(parts=[p.features for p in self.parts.values()])

    def pair(self, pair):
        a, bref = pair["refs"]
        parts = [self.parts[ref["part"]] for ref in (a, bref)]
        shapes = [
            transform(p.resolve(ref), m)
            for p, ref, m in zip(parts, (a, bref), pair["matrices"], strict=True)
        ]
        d, point_a, point_b = shapes[0].distance_to_with_closest_points(shapes[1])
        if not math.isfinite(d) or d < 0:
            raise ValueError("距离计算失败")
        # Prefer a closest solution near the click for parallel edges and faces.
        if a["kind"] in ("edge", "face", "segment", "triangle") and d > 1e-8:
            hint = transform(b.Vertex(*a["at"]), pair["matrices"][0])
            _, near, _ = shapes[0].distance_to_with_closest_points(hint)
            d2, other, _ = shapes[1].distance_to_with_closest_points(near)
            if abs(d2 - d) < 1e-7:
                point_a, point_b = near, other
        return dict(
            distance=float(d),
            points=[coords(point_a), coords(point_b)],
            mesh=any(p.features["mesh"] for p in parts),
        )

    def measure(self, pairs):
        if not isinstance(pairs, list) or not 1 <= len(pairs) <= 100:
            raise ValueError("量尺数量无效")
        results = []
        for pair in pairs:
            try:
                results.append(self.pair(pair))
            except (KeyError, IndexError, TypeError, ValueError, RuntimeError) as exc:
                results.append(dict(error="无法定位测量对象，请重新选择。" + str(exc)[:100]))
        return dict(results=results)
