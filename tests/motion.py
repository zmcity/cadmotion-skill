"""Functional tests in a disposable project. Use the Python path from cm.py doctor."""

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"
sys.path.insert(0, str(ROOT))
import batch
import cm


class Motion(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.model = self.folder / "滑台 测试.py"
        self.model.write_bytes((ROOT / "examples/carriage.py").read_bytes())

    def run_task(self, cmd, *params, status=0):
        args = cm.parser().parse_args([cmd, str(self.model), *map(str, params)])
        result = io.StringIO()
        with contextlib.redirect_stdout(result):
            code = getattr(batch, cmd)(args, *batch.load(args))
        self.assertEqual(code, status, result.getvalue())
        return json.loads(result.getvalue())

    def test_marker_finds_short_collision(self):
        self.model.write_text(
            """from build123d import Box, Pos
from cadmotion import timeline, show, slide
timeline(markers=[(.25,'critical')], samples=2)
show(Box(2,2,2),name='moving', motion=slide((1,0,0),40))
show(Pos(10,0,0)*Box(2,2,2), name='stop')
""",
            encoding="utf-8",
        )
        obj = self.run_task("check", "--samples", 2, status=1)
        self.assertEqual(obj["frames"], 3)
        self.assertEqual(len(obj["hits"]), 1)
        self.assertEqual(obj["hits"][0]["t"], 0.25)
        self.assertAlmostEqual(obj["hits"][0]["volume_mm3"], 8)

    def test_pivot_parent_and_interpolation(self):
        self.model.write_text(
            """from build123d import Box, Pos
from cadmotion import timeline, show, slide, turn
timeline(samples=2)
show(Box(1,1,1), name='arm', pivot=(2,0,0), axis=(0,0,2),motion=turn(180))
show(Pos(4,0,0)*Box(1,1,1),name='tip',parent='arm',motion=slide((1,0,0),2))
""",
            encoding="utf-8",
        )
        args = cm.parser().parse_args(["check", str(self.model)])
        _, info, _, _ = batch.load(args)
        m = np.reshape(batch.matrices(info, 0.5)[1], (4, 4)).T
        np.testing.assert_allclose(m @ [4, 0, 0, 1], [2, 3, 0, 1], atol=1e-8)

    def test_clearance_report_and_overrides(self):
        report = self.folder / "fit.json"
        result = self.run_task(
            "check",
            "--set",
            "单侧间隙=0.55",
            "--samples",
            19,
            "--distance",
            "滑块",
            "前导轨",
            "--report",
            report,
        )
        self.assertEqual(result, json.loads(report.read_text(encoding="utf-8")))
        self.assertEqual(result["checked_parts"], 5)
        self.assertEqual(result["assembly_stages_excluded"], 3)
        self.assertAlmostEqual(result["min_distance_mm"], 0.55)
        self.assertEqual(result["status"], "no_interference_at_samples")
        for override in ["行程=100", "xxx=5", "行程=nan"]:
            with self.assertRaises(ValueError):
                self.run_task("check", "--set", override)

    def test_round_trip(self):
        step = self.folder / "装配.step"
        self.run_task("export", step, "--at", 0.5)
        parts = batch.b.import_step(str(step)).children
        self.assertEqual(len(parts), 5)
        table = next(p for p in parts if p.label == "工作台")
        self.assertAlmostEqual(table.center().X, 20, places=4)
        with self.assertRaises(FileExistsError):
            self.run_task("export", step)
        stl = self.folder / "block.stl"
        with self.assertRaises(ValueError):
            self.run_task("export", stl)
        self.run_task("export", stl, "--part", "滑块")
        self.model = stl
        result = self.run_task("check")
        self.assertEqual(result["status"], "geometry_only")
        self.assertEqual(result["parts"][0]["kind"], "mesh")
        self.assertEqual(result["parts"][0]["mesh_size_mm"], [26.0, 24.0, 10.0])
        with self.assertRaises(ValueError):
            self.run_task("export", self.folder / "mesh.step")

    def test_examples(self):
        for name, n in [("start", 1), ("crank", 11), ("carriage", 5)]:
            self.model = ROOT / "examples" / (name + ".py")
            result = self.run_task("check", "--samples", 5)
            self.assertEqual(result["checked_parts"], n)
            self.assertEqual(result["hits"], [])
            self.assertFalse(result["failed"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
