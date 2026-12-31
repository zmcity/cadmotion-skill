"""Regression tests for per-model persistence and revision handling."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"))
from review_store import ReviewStore, validate_tree


class Review(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "零件.step"
        self.path.write_bytes(b"geometry")
        self.sidecar = self.path.with_name(self.path.name + ".cadmotion.json")
        self.store = ReviewStore([])
        self.entry = dict(
            kind="note",
            part="支座",
            points=[[2.5, 1, 0]],
            color=1,
            offset=[0.10, -0.2],
            text="增大圆角\n边缘有余量吗？",
        )

    def test_round_trip_and_conflict(self):
        before = self.store.exchange(self.path, {})
        self.assertFalse(self.sidecar.exists())
        payload = dict(version=before["version"], items=[self.entry])
        saved = self.store.exchange(self.path, payload)
        self.assertNotEqual(saved["version"], before["version"])
        other = ReviewStore([])
        self.assertEqual(other.exchange(self.path, {})["items"], [self.entry])
        self.assertEqual(other.exchange(self.path.with_suffix(".stl"), {})["items"], [])
        with self.assertRaises(ValueError):
            other.exchange(self.path, dict(payload, items=[]))
        self.assertEqual(json.loads(self.sidecar.read_text("utf8"))["items"], [self.entry])
        self.assertEqual(self.path.read_bytes(), b"geometry")

    def test_demo_stays_in_session(self):
        store = ReviewStore([self.path])
        state = store.exchange(self.path, {})
        store.exchange(self.path, dict(state, items=[self.entry]))
        self.assertTrue(state["demo"])
        self.assertEqual(store.exchange(self.path, {})["items"], [self.entry])
        self.assertFalse(self.sidecar.exists())

    def test_reject_invalid_data(self):
        before = self.store.exchange(self.path, {})
        for update in (
            dict(color=-1),
            dict(kind="arrow"),
            dict(text=""),
            dict(points=[[float("nan"), 1, 0]]),
        ):
            with self.assertRaises(ValueError):
                self.store.exchange(self.path, dict(before, items=[dict(self.entry, **update)]))
        self.assertFalse(self.sidecar.exists())
        self.sidecar.write_bytes(b'{"other":1}')
        with self.assertRaises(ValueError):
            self.store.exchange(self.path, before)
        self.assertEqual(self.sidecar.read_bytes(), b'{"other":1}')

    def test_legacy_and_referenced_annotations(self):
        state = self.store.exchange(self.path, {})
        ref = dict(id="p1", part="支座", origin=[0, 0, 0], normal=[0, 0, 1])
        text = dict(self.entry, pointId="a1")
        arrow = dict(self.entry, planeId="p1", kind="arrow", points=[[1, 3, 0], [4, 0, 0]])
        self.store.exchange(self.path, dict(state, planes=[ref], items=[self.entry, text, arrow]))
        current = self.store.exchange(self.path, {})
        self.assertEqual(current["items"], [self.entry, text, arrow])
        self.assertEqual(current["planes"], [ref])
        for invalid in (
            [dict(text, planeId="missing")],
            [dict(arrow, points=[[0, 0, 0], [0, 0, 1]])],
            [text, dict(text, points=[[6, 4, 0]])],
            [text, dict(text, part="其他")],
            [dict(text, planeId="p1")],
            [dict(arrow, pointId="a1")],
        ):
            with self.assertRaises(ValueError):
                self.store.exchange(self.path, dict(current, items=invalid))
        self.assertEqual(self.store.exchange(self.path, {}), current)

    def test_independent_mark_and_plane_visibility(self):
        before = self.store.exchange(self.path, {})
        ref = dict(id="plane", part="支座", origin=[0, 0, 0], normal=[0, 0, 1], hidden=True)
        arrow = dict(self.entry, kind="arrow", planeId="plane", points=[[0, 0, 0], [1, 0, 0]])
        items = [dict(self.entry, hidden=True), arrow, dict(arrow, hidden=False)]
        self.store.exchange(self.path, dict(before, items=items, planes=[ref]))
        saved = ReviewStore([]).exchange(self.path, {})
        self.assertEqual((saved["items"], saved["planes"]), (items, [ref]))
        for value in (1, "true", None):
            with self.assertRaises(ValueError):
                self.store.exchange(self.path, dict(saved, items=[dict(arrow, hidden=value)]))
            with self.assertRaises(ValueError):
                self.store.exchange(self.path, dict(saved, planes=[dict(ref, hidden=value)]))
        self.assertEqual(self.store.exchange(self.path, {}), saved)

    def test_old_point_becomes_independent_without_rewriting_on_load(self):
        plane = dict(id="p", part="支座", origin=[0, 0, 0], normal=[0, 0, 1])
        old = dict(self.entry, pointId="a", planeId="p")
        data = dict(format="cadmotion-review-v1", items=[old], planes=[plane])
        original = json.dumps(data).encode()
        self.sidecar.write_bytes(original)
        state = self.store.exchange(self.path, {})
        self.assertEqual(self.sidecar.read_bytes(), original)
        self.assertEqual(state["items"], [dict(self.entry, pointId="a")])
        self.store.exchange(self.path, dict(state, planes=[]))
        reread = self.store.exchange(self.path, {})
        self.assertEqual(reread["planes"], [])
        self.assertEqual(reread["items"], state["items"])

    def test_tree_paths_and_tags(self):
        data = [
            dict(key=["group", "发动机"], tags=["动力"]),
            dict(key=["body", "发动机", "上壳"], tags=["壳体"]),
            dict(key=["object", "盖板"], tags=["试配"], path=["发动机", "上壳"]),
        ]
        self.assertEqual(validate_tree(data), data)
        for invalid in (
            data + data,
            [dict(key=["body", "上壳"], tags=[])],
            [dict(data[0], path=["a", "b"])],
            [dict(data[2], tags=[""])],
        ):
            with self.assertRaises(ValueError):
                validate_tree(invalid)


if __name__ == "__main__":
    unittest.main(verbosity=2)
