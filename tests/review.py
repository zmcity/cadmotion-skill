"""Regression tests for per-model persistence and revision handling."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"))
from review_store import ReviewStore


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


if __name__ == "__main__":
    unittest.main(verbosity=2)
