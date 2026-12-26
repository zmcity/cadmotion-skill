"""Validate paint regions independently from display colors and physical components."""

import io
import sys
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"
sys.path.insert(0, str(ROOT))
import batch
import cm
from white_model import write_white


class WhiteModel(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "雕塑.py"

    def render(self, script, suffix=".3mf", params=()):
        self.path.write_text("from build123d import Box, Pos\n" + script, encoding="utf8")
        target = self.path.with_suffix(suffix)
        args = cm.parser().parse_args(["white", str(self.path), str(target), *params])
        objs, info, _, t = batch.load(args)
        return write_white(target, objs, info["parts"], batch.matrices(info, t))

    def test_names_override_preview_color(self):
        raw, result = self.render("""show(Box(10,10,10), name="main", region="主体",color="#FFA000")
show(Pos(5,0,0)*Box(4,2,2), name="A",region="耳朵 & 饰品",color="#FFA000")
show(Pos(-5,0,0)*Box(4,2,2), name="B",region="耳朵 & 饰品",color="#2244FF")""")
        self.assertAlmostEqual(result["volume_mm3"], 1016)
        self.assertEqual(result["regions"], ["主体", "耳朵 & 饰品"])
        with ZipFile(io.BytesIO(raw)) as z:
            self.assertEqual(
                set(z.namelist()),
                {
                    "[Content_Types].xml",
                    "_rels/.rels",
                    "3D/3dmodel.model",
                    "Metadata/model_settings.config",
                },
            )
            model = ET.fromstring(z.read("3D/3dmodel.model"))
            self.assertEqual(len(model.findall("{*}build/{*}item")), 1)
            self.assertEqual(len(model.findall(".//{*}component")), 2)
            self.assertFalse(model.findall(".//{*}basematerials"))
            self.assertFalse(
                any({"pid", "pindex", "p1", "p2", "p3"} & set(el.attrib) for el in model.iter())
            )
            cfg = ET.fromstring(z.read("Metadata/model_settings.config"))
            self.assertEqual(
                [m.get("value") for m in cfg.findall("object/part/metadata")], result["regions"]
            )
            self.assertTrue(all(m.get("key") == "name" for m in cfg.iter("metadata")))
            volumes = []
            for mesh in model.findall(".//{*}mesh"):
                v = np.array(
                    [[float(pt.get(axis)) for axis in "xyz"] for pt in mesh.find("{*}vertices")]
                )
                f = np.array(
                    [[int(t.get("v" + a)) for a in "123"] for t in mesh.find("{*}triangles")]
                )
                a, b, c = v[f].transpose(1, 0, 2)
                volumes.append(float(np.sum(a * np.cross(b, c)) / 6))
            np.testing.assert_allclose(volumes, [984, 32])

    def test_single_shell(self):
        data, result = self.render(
            """show(Box(10,10,10),region="头")
show(Pos(5,0,0)*Box(4,2,2),region="鼻子")""",
            ".stl",
        )
        path = self.path.with_suffix(".stl")
        path.write_bytes(data)
        self.assertEqual(result["regions"], [])
        self.assertEqual(result["connected_bodies"], 1)
        mesh = batch.b.import_stl(str(path))
        self.assertTrue(mesh.tessellate(0.1)[1])
        self.assertAlmostEqual(result["volume_mm3"], 1008)

    def test_protect_assembly(self):
        with self.assertRaisesRegex(ValueError, "region"):
            self.render("show(Box(10,10,10))\nshow(Pos(5,0,0)*Box(1,1,1))")

    def test_floating_and_buried_details(self):
        main = 'show(Box(10,10,10),region="头")\n'
        with self.assertRaisesRegex(ValueError, "connected"):
            self.render(main + 'show(Pos(20,0,0)*Box(1,1,1),region="眼")')
        with self.assertRaisesRegex(ValueError, "exposed"):
            self.render(main + 'show(Box(1,1,1),region="眼")')

    def test_example(self):
        script = (ROOT / "examples/owl.py").read_text(encoding="utf8")
        for d in [15, 16, 17]:
            _, report = self.render(script, params=["--set", f"眼距={d}"])
            self.assertEqual(len(report["regions"]), 9)
            self.assertIn("眼圈", report["regions"])
            self.assertIn("眼珠", report["regions"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
