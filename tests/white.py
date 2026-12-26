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

    def test_color_codes_only_change_labels(self):
        source = """show(Box(10,10,10),name="body",region="衣服")
show(Pos(5,0,0)*Box(4,2,2),name="a",region="帽沿")
show(Pos(-5,0,0)*Box(4,2,2),name="b",region="帽沿")"""
        plain, before = self.render(source)
        tagged = source.replace('region="衣服"', 'region="衣服",color_code="001 蓝 & 白"').replace(
            'name="b"', 'name="b",color_code="001 蓝 & 白"'
        )
        data, after = self.render(tagged)
        self.assertEqual(before["regions"], after["regions"])
        self.assertEqual(before["volume_mm3"], after["volume_mm3"])
        labels = ["001 蓝 & 白 · 衣服", "001 蓝 & 白 · 帽沿"]
        self.assertEqual(list(after["region_labels"].values()), labels)
        with ZipFile(io.BytesIO(plain)) as a, ZipFile(io.BytesIO(data)) as b:
            self.assertEqual(a.namelist(), b.namelist())
            old = ET.fromstring(a.read("3D/3dmodel.model"))
            new = ET.fromstring(b.read("3D/3dmodel.model"))
            objects = new.findall("{*}resources/{*}object")[:-1]
            self.assertEqual([obj.get("name") for obj in objects], labels)
            for obj, name in zip(objects, before["regions"], strict=True):
                obj.set("name", name)
            self.assertEqual(ET.tostring(old), ET.tostring(new))
            tree = ET.fromstring(b.read("Metadata/model_settings.config"))
            self.assertEqual([m.get("value") for m in tree.findall("object/part/metadata")], labels)
            self.assertTrue(all(m.get("key") == "name" for m in tree.iter("metadata")))
        self.assertEqual(self.render(source, ".stl")[0], self.render(tagged, ".stl")[0])

    def test_hex_labels_are_optional_and_material_free(self):
        code = """show(Box(10,10,10),region="头发",color_code="10603 青色")
show(Pos(5,0,0)*Box(4,2,2),region="头发",color_hex="#0086d6")
show(Pos(-5,0,0)*Box(4,2,2),region="帽沿",color_hex="#aabBcC")"""
        raw, result = self.render(code)
        expected = ["10603 青色 #0086D6 · 头发", "#AABBCC · 帽沿"]
        self.assertEqual(list(result["region_labels"].values()), expected)
        self.assertEqual(result["regions"], ["头发", "帽沿"])
        with ZipFile(io.BytesIO(raw)) as z:
            model = ET.fromstring(z.read("3D/3dmodel.model"))
            tree = ET.fromstring(z.read("Metadata/model_settings.config"))
            objs = model.findall("{*}resources/{*}object")[:-1]
            self.assertEqual([o.get("name") for o in objs], expected)
            self.assertFalse(model.findall(".//{*}basematerials"))
            self.assertEqual(
                [m.get("value") for m in tree.findall("object/part/metadata")], expected
            )
            self.assertTrue(all(m.get("key") == "name" for m in tree.iter("metadata")))
        args = cm.parser().parse_args(["check", str(self.path)])
        _, info, _, _ = batch.load(args)
        self.assertEqual([m["color_hex"] for m in info["parts"]], ["#0086D6", "#0086D6", "#AABBCC"])
        self.assertEqual({m["color"].upper() for m in info["parts"]}, {"#F4F3EF"})

    def test_hex_validation(self):
        for value in ["#abc", "#000000ff", "#AABBZZ", "aabbcc", 123]:
            with self.assertRaisesRegex(ValueError, "color_hex"):
                self.render(f'show(Box(2,2,2),region="头发",color_hex={value!r})')
        with self.assertRaisesRegex(ValueError, "color_hex"):
            self.render('show(Box(2,2,2),color_hex="#ff0000")')
        with self.assertRaisesRegex(ValueError, "Conflicting color_hex"):
            self.render("""show(Box(2,2,2),region="帽沿",color_hex="#000000")
show(Box(2,2,2),region="帽沿",color_hex="#ffffff")""")

    def test_invalid_region_codes(self):
        with self.assertRaisesRegex(ValueError, "Conflicting"):
            self.render("""show(Box(10,10,10),region="衣服",color_code="A")
show(Pos(5,0,0)*Box(4,2,2),region="衣服",color_code="B")""")
        for spec in (
            'color_code="A"',
            'region="衣服",color_code=" "',
            'region="衣服",color_code=123',
        ):
            with self.assertRaisesRegex(ValueError, "color_code"):
                self.render(f"show(Box(1,1,1),{spec})")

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
