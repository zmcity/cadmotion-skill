"""Offline material schema, directional data, source model defaults and isolated overrides."""

import copy
import json
import sys
import tempfile
import unittest
from pathlib import Path

import build123d as b
import numpy as np

ROOT = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"
sys.path.insert(0, str(ROOT))
import cadmotion as cm
import cm_materials as mat
import engine

engine.b, engine.np = b, np


class Materials(unittest.TestCase):
    def test_cards(self):
        cards = cm.material_library()["materials"]
        self.assertTrue(
            {
                "pla-basic",
                "petg-basic",
                "abs",
                "pa6-gf",
                "pa6-gf-wet",
                "al6061-t6",
                "steel4140",
                "cu110",
                "pmma-gs",
                "glass-float",
                "fr4-370hr",
                "alumina-a476",
                "aln-170",
            }
            <= set(cards)
        )
        for k, c in cards.items():
            self.assertTrue(c["source"].startswith("https://"))
            mat.style({"id": k, "values": c["values"]}, c["appearance"])
        for k in ["pla-basic", "petg-basic", "abs", "pa6-gf"]:
            self.assertNotEqual(cards[k]["values"]["young_xy"], cards[k]["values"]["young_z"])
            self.assertNotIn("beta_xy", cards[k]["values"])
        self.assertNotIn("young_xy", cards["pa6-gf-wet"]["values"])
        self.assertEqual(cards["pa6-gf-wet"]["values"]["flex_xy"], 71)
        self.assertEqual(cards["fr4-370hr"]["values"]["alpha_z"], 45)
        cards.clear()
        self.assertTrue(mat.CARDS)

    def test_reject_invalid_values(self):
        for material in [
            "unknown",
            {"id": "abs", "values": {"young_xy": -1}},
            {"id": "ss304", "values": {"poisson": 0.8}},
            {"id": "pa6-gf", "values": {"water": float("nan")}},
        ]:
            with self.assertRaises(ValueError):
                mat.style(material)
        for invalid in [
            {"opacity": 2},
            {"roughness": True},
            {"texture": "invalid"},
            {"color": "red"},
            {"optics": "fake"},
        ]:
            with self.assertRaises(ValueError):
                mat.style(None, invalid)
        for layer in [
            dict(kind="text", text="TEST", width=20, height=6, thickness=-0.1),
            dict(kind="image", width=1, height=2, image="file:///outside.png"),
        ]:
            with self.assertRaises(ValueError):
                mat.style(layers=[layer])

    def test_geometry_defaults_and_overrides(self):
        with tempfile.TemporaryDirectory() as path:
            f = Path(path) / "物性.py"
            src = 'from build123d import Box\nshow(Box(10,20,5),name="base",material="al6061-t6")'
            f.write_text(src, encoding="utf8")
            objs, info, _, _ = engine.build_scene(f, {})
            row = mat.report(info["parts"], [])["parts"][0]
            self.assertAlmostEqual(row["solid_mass_g"], 2.7)
            self.assertAlmostEqual(objs[0].volume, 1000)
            store = mat.store()
            old = store.exchange(f, {})
            data = mat.style(
                dict(
                    id="pa6-gf", axis="Y", values={"beta_xy": 12.5, "alpha_z": 54}, source="fixture"
                ),
                {"color": "#456789"},
                [
                    dict(
                        kind="text",
                        width=12,
                        height=4,
                        text="AB",
                        colors=["#FF0000", "#00FF00"],
                        thickness=0.25,
                    )
                ],
            )
            changed = [{"name": "base", "style": data}]
            store.exchange(f, dict(items=changed, version=old["version"]))
            with self.assertRaises(ValueError):
                store.exchange(f, dict(items=[], version=old["version"]))
            records = mat.store().exchange(f, {})["items"]
            report = mat.report(info["parts"], records)
            self.assertFalse(report["solver_ready"])
            part = report["parts"][0]
            self.assertEqual(part["local_axis"], "Y")
            self.assertEqual(part["values"]["alpha_z"], 54)
            self.assertIn("alpha_xy", part["missing"])
            self.assertNotIn("beta_xy", part["card"]["values"])
            self.assertEqual(part["values"]["water"], 2.56)
            self.assertAlmostEqual(part["solid_mass_g"], 1.14)
            self.assertEqual(f.read_text("utf8"), src)
            self.assertEqual(mat.report([], records)["unmatched"], ["base"])
            with self.assertRaises(ValueError):
                mat.validate_items(records + copy.deepcopy(records))
            json.dumps(report, allow_nan=False)


if __name__ == "__main__":
    unittest.main(verbosity=2)
