"""Headless distances for bounded features, transforms and per-annotation fields."""

import math
import sys
import tempfile
import unittest
from pathlib import Path

import build123d as b
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"
sys.path.insert(0, str(ROOT))
import engine
from review_store import ReviewStore, validate, validate_rulers
from ruler import Ruler

engine.b, engine.np = b, np
I = np.eye(4).ravel().tolist()


class Dimensions(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.model = Path(tmp.name) / "part.py"
        self.build('show(Box(10,12,8),name="block")')

    def build(self, src):
        self.model.write_text("from build123d import *\n" + src, encoding="utf8")
        self.load(self.model)

    def load(self, path):
        objs, m, _, _ = engine.scene(path, {})
        self.ruler = Ruler(objs, m)
        self.f = self.ruler.index()["parts"][0]
        self.part = next(iter(self.ruler.parts.values()))

    def ref(self, kind, index, at=(0, 0, 0), features=None):
        f = features or self.f
        stamp = f["geometry" if f["mesh"] or kind in ("point", "surface") else "topology"]
        return dict(kind=kind, part=f["name"], index=index, stamp=stamp, at=list(at))

    def measure(self, a, z, distance, M=I):
        result = self.ruler.pair({"refs": [a, z], "matrices": [I, M]})
        self.assertAlmostEqual(result["distance"], distance, places=6)
        p, q = np.array(result["points"])
        self.assertAlmostEqual(np.linalg.norm(q - p), distance, places=6)
        return result

    def face(self, x):
        return self.ref(
            "face", next(i for i, f in enumerate(self.part.faces) if abs(f.center().X - x) < 1e-7)
        )

    def test_all_pairings(self):
        def edge(y):
            return self.ref(
                "edge", next(e["index"] for e in self.f["edges"] if e["mid"] == [0, y, 4])
            )

        a = self.ref("vertex", self.f["vertices"].index([-5, -6, -4]))
        c = self.ref("vertex", self.f["vertices"].index([5, 6, 4]))
        self.measure(a, c, np.sqrt(308))
        self.measure(a, edge(-6), 8)
        self.measure(a, self.face(5), 10)
        self.measure(edge(-6), edge(6), 12)
        self.measure(edge(-6), self.face(5), 0)
        self.measure(self.face(-5), self.face(5), 10)
        self.measure(self.ref("point", 0, [9, 6, 7]), edge(6), 5)
        self.measure(self.ref("mid", edge(6)["index"]), edge(-6), 12)
        self.measure(self.ref("surface", self.face(-5)["index"], [-4.9, 0, 0]), self.face(5), 10)
        self.assertEqual(sum(row["count"] for row in self.f["faces"]), 12)
        self.assertEqual({round(r["length_mm"]) for r in self.f["edges"]}, {8, 10, 12})
        self.assertEqual({round(r["area_mm2"]) for r in self.f["faces"]}, {80, 96, 120})
        self.assertTrue(all("diameter_mm" not in r for r in self.f["edges"]))

    def test_circular_features_and_steps(self):
        shape = b.Box(60, 36, 8)
        for x in (-15, 15):
            shape -= b.Pos(x, 0, 0) * b.Cylinder(4, 20)
        dest = self.model.with_suffix(".step")
        b.export_step(shape, str(dest))
        self.load(dest)
        rings = sorted(
            (e for e in self.f["edges"] if e["center"] and e["center"][2] > 3.9),
            key=lambda e: e["center"][0],
        )
        self.assertEqual(len(rings), 2)
        a, z = [q["index"] for q in rings]
        self.measure(self.ref("center", a), self.ref("center", z), 30)
        self.measure(self.ref("edge", a), self.ref("edge", z), 22)
        self.measure(self.ref("center", a), self.ref("edge", a), 4)
        walls = [self.ref("face", f["index"]) for f in self.f["faces"] if f["kind"] == "CYLINDER"]
        self.measure(*walls, 22)
        self.assertAlmostEqual(max(f["area_mm2"] for f in self.f["faces"]), 60 * 36 - 32 * math.pi)
        for e in rings:
            self.assertEqual(e["diameter_mm"], 8)
            self.assertTrue(e["closed"])
            self.assertIsNotNone(e["seam"])
            self.assertAlmostEqual(e["length_mm"], 8 * math.pi)
        for f in self.f["faces"]:
            if f["kind"] == "CYLINDER":
                self.assertAlmostEqual(f["diameter_mm"], 8)
                self.assertAlmostEqual(f["area_mm2"], 64 * math.pi)

    def test_partial_circle_and_ellipse(self):
        self.build('show(Rot(0,90,0) * CenterArc((0,0), 6, 20, 150), name="arc")')
        arc = self.f["edges"][0]
        self.assertFalse(arc["closed"])
        self.assertAlmostEqual(arc["diameter_mm"], 12)
        self.assertAlmostEqual(arc["length_mm"], 5 * math.pi)
        self.assertAlmostEqual(abs(arc["normal"][0]), 1)
        self.build('show(Ellipse(8, 5), name="ellipse")')
        self.assertNotIn("diameter_mm", self.f["edges"][0])
        self.assertAlmostEqual(self.f["faces"][0]["area_mm2"], 40 * math.pi)

    def test_motion_and_invalidations(self):
        self.build('show(Box(10,12,8),name="a")\nshow(Pos(20,0,0)*Box(10,12,8),name="b")')
        second = self.ruler.parts["b"]
        i = next(i for i, f in enumerate(second.faces) if abs(f.center().X - 15) < 1e-7)
        refs = [self.face(5), self.ref("face", i, features=second.features)]
        m = np.eye(4)
        m[0, 3] = 15
        self.measure(*refs, 10)
        self.measure(*refs, 25, m.T.ravel().tolist())
        refs[1]["stamp"] = "x" * 24
        self.assertIn("error", self.ruler.measure([dict(refs=refs, matrices=[I, I])])["results"][0])

    def test_stl(self):
        path = self.model.with_suffix(".stl")
        b.export_stl(b.Box(10, 12, 8), str(path))
        self.load(path)
        self.assertTrue(self.f["mesh"])
        tri = self.ref("triangle", 0)
        a = self.ref("meshVertex", 0)
        c = self.ref("segment", 1)
        self.assertTrue(self.measure(a, tri, 0)["mesh"])
        self.measure(c, tri, 0)

    def test_display_settings(self):
        service = ReviewStore(
            [],
            suffix=".cadmotion-rulers.json",
            version="cadmotion-rulers-v1",
            validator=validate_rulers,
        )
        items = [
            dict(id="persistent", fields="xz", refs=[self.face(-5), self.face(5)], offset=[26, 4])
        ]
        service.exchange(self.model, dict(service.exchange(self.model, {}), items=items))
        self.assertEqual(service.exchange(self.model, {})["items"], items)
        for kind in ("note", "pen", "arrow"):
            mark = dict(
                kind=kind,
                part="block",
                points=[[1, 2, 3]] * (1 if kind == "note" else 2),
                color=1,
                text="test",
                offset=[0, 0],
                ruler=dict(id="persistent", fields="dy"),
            )
            self.assertEqual(validate([mark])[0]["ruler"]["fields"], "dy")
        self.assertEqual(items[0]["fields"], "xz")
        items[0]["fields"] = ""
        validate_rulers(items)
        items[0]["fields"] = "no"
        with self.assertRaises(ValueError):
            validate_rulers(items)


if __name__ == "__main__":
    unittest.main(verbosity=2)
