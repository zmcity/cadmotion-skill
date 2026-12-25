import gzip
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

base = Path(__file__).resolve().parents[1] / "skills/cadmotion/scripts"
with tempfile.TemporaryDirectory() as folder:
    f = Path(folder) / "activity.py"
    dep = f.with_name("support_part.py")
    src = "from build123d import Box\nfrom support_part import N\nresult=Box(N,15,30)\n"
    f.write_text(src)
    dep.write_text("N=8")
    child = subprocess.Popen(
        [sys.executable, "-B", "-u", str(base / "run.py"), "--no-open", str(f)],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    try:
        intro = child.stdout.readline()
        print(intro, flush=True)
        url = intro.split()[1]

        def call(api="", obj=None):
            headers = {"X-CadMotion": key} if api else {}
            data = json.dumps(obj).encode() if obj is not None else None
            resp = urllib.request.urlopen(
                urllib.request.Request(url + api, data=data, headers=headers), timeout=10
            ).read()
            if not api:
                return resp.decode()
            return json.loads(resp) if api != "api/mesh" else gzip.decompress(resp)

        key = re.search(r'name="client" content="([a-f0-9]*)"', call()).group(1)

        def wait(pred):
            start = time.monotonic()
            state = {}
            while time.monotonic() - start < 40:
                state = call("api/state")
                if pred(state):
                    return state
                time.sleep(0.08)
            raise RuntimeError(str(state))

        valid = wait(lambda s: s["rev"] > 0)
        blob = call("api/mesh")
        print("ready", valid["rev"], flush=True)
        f.write_text("def bad(\n")
        fault = wait(lambda s: s["error"])
        assert fault["rev"] == 1 and call("api/mesh") == blob
        print("preserved on syntax error", flush=True)
        f.write_text(src.replace("30", "90"))
        valid = wait(lambda s: s["rev"] == 2)
        assert valid["error"] == "" and blob != call("api/mesh")
        print("recovery", valid["ms"], flush=True)
        dep.write_text("N=18")
        valid = wait(lambda s: s["rev"] == 3)
        print("dependency reloaded", valid["ms"], flush=True)
        call("api/watch", {"watch": False})
        dep.write_text("N=3")
        time.sleep(0.9)
        assert call("api/state")["rev"] == 3
        call("api/watch", {"watch": True})
        valid = wait(lambda s: s["rev"] == 4)
        print("pause / resume OK", flush=True)
        call("api/quit", {})
        child.wait(10)
    finally:
        if child.poll() is None:
            child.terminate()
            child.wait(6)
