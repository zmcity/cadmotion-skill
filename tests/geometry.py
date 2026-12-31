import sys
import tempfile
from pathlib import Path

import numpy as np

root = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"
sys.path.insert(0, str(root))
import build123d as b
import engine as e

e.b = b
e.np = np


def model(path, params={}):
    data = e.scene(path, params)
    obj, m, blob, dep = data
    print(path.name, [(p["name"], p["kind"], p["nv"]) for p in m], flush=True)
    return obj, m


def write(f, text):
    f.write_text("from build123d import *\n" + text, encoding="utf8")


def run():
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        f = work / "简易.py"
        write(f, "Box(10,20,3)")
        o, m = model(f)
        assert len(o) == 1
        write(f, "with BuildPart() as part:\n    Box(3,4,5)")
        o, m = model(f)
        assert abs(o[0].volume - 60) < 1e-5
        write(f, "with BuildSketch() as sketch:\n    Circle(8)")
        o, m = model(f)
        assert len(o) == 1
        write(
            f,
            "with BuildLine() as path:\n    Line((0,0),(0,10))\n    ThreePointArc((0,10),(5,11),(10,10))",
        )
        o, m = model(f)
        assert len(o) == 1
        write(
            f,
            'x=Box(10,10,10); y=Pos(20,0,0)*Box(10,10,10)\nassembly=Compound(children=[x,y],label="two")\nassembly.location=Location((1,2,3))',
        )
        o, m = model(f)
        assert abs(o[0].center().X - 1) < 0.001 and abs(o[1].center().X - 21) < 0.001
        assert all(part["group"] == "two" and part["body"] == "默认主体" for part in m)
        I = np.eye(4)
        T = I.copy()
        T[0, 3] = -15
        args = dict(
            action="check", matrices=[I.T.flatten().tolist(), T.T.flatten().tolist()], ids=[0, 1]
        )
        q = e.analyse(o, m, args)
        print("known volume", q)
        assert abs(q["hits"][0][2] - 500) < 0.01
        args["matrices"][1] = args["matrices"][0]
        args["action"] = "distance"
        assert abs(e.analyse(o, m, args)["distance"] - 10) < 1e-5
        args["action"] = "export"
        out = work / "test.step"
        out.write_bytes(e.analyse(o, m, args)["file"])
        o, m = model(out)
        assert len(o) == 2
        write(f, 'from cadmotion import show,slider\nshow(Box(slider("A",10,1,20),2,3),name="box")')
        o, m = model(f, {"A": 15})
        assert abs(o[0].volume - 90) < 1e-4
        write(f, 'show({"point":Vertex(5,5,5),"wire":Edge.make_circle(5)})')
        o, m = model(f)
        assert len(o) == 2
        write(f, "result=Box(10,20,3)")
        o, m = model(f)
        out = work / "test.stl"
        b.export_stl(o[0], out)
        o, m = model(out)
        assert m[0]["nv"] > 0 and m[0]["kind"] == "mesh"
        write(
            f,
            'top=Compound(children=[Box(2,3,4)],label="上壳")\nassembly=Compound(children=[top],label="发动机")',
        )
        _, m = model(f)
        assert (m[0]["group"], m[0]["body"]) == ("发动机", "上壳")
        write(
            f,
            'show(Box(2,3,4),name="盖板",group="发动机",body="上壳",group_tags="动力",body_tags=["壳体"],tags=["试配","试配"])',
        )
        _, m = model(f)
        assert [m[0][k] for k in ("group_tags", "body_tags", "tags")] == [
            ["动力"],
            ["壳体"],
            ["试配"],
        ]
        print("UNIT OK")


if __name__ == "__main__":
    run()
