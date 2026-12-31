"""CadMotion localhost launcher. Requires Python with build123d and NumPy."""

import argparse
import importlib.util
import json
import multiprocessing as mp
import os
import secrets
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from engine import worker
from review_store import ReviewStore, validate_rulers, validate_tree

HERE = Path(__file__).resolve().parent
EXAMPLES = HERE / "examples"
UI = HERE / "ui"
DEMOS = {n: EXAMPLES / (n + ".py") for n in ("carriage", "crank", "start", "owl")}
EXTS = {".py", ".step", ".stp", ".stl"}


def fingerprint(p):
    try:
        s = Path(p).stat()
        return s.st_mtime_ns, s.st_size
    except OSError:
        return None


def pick(initial):
    # A local, native file dialog is the only way to select an arbitrary script from the UI.
    import tkinter as tk
    from tkinter import filedialog, messagebox

    window = tk.Tk()
    window.withdraw()
    window.attributes("-topmost", True)
    f = filedialog.askopenfilename(
        parent=window,
        title="CadMotion · 打开受信任的建模脚本或模型",
        initialdir=initial,
        filetypes=[
            ("CAD / Python", "*.py *.step *.stp *.stl"),
            ("Python", "*.py"),
            ("模型", "*.step *.stp *.stl"),
        ],
    )
    if (
        f
        and f.lower().endswith(".py")
        and not messagebox.askokcancel(
            "运行 Python 脚本",
            f + "\n\n打开后会在当前用户权限下执行脚本，保存时自动重新运行。只打开可信文件。",
            parent=window,
        )
    ):
        f = ""
    window.destroy()
    return f


class Studio:
    def __init__(self, path):
        self.lock = threading.RLock()
        self.bus = threading.Lock()
        self.quit = threading.Event()
        self.proc = None
        self.blob = None
        self.rev = 0
        self.pending = 0
        self.detected = {}
        self.generation = 0
        self.log = ""
        self.error = ""
        self.busy = False
        self.ms = 0
        self.active = ""
        self.watch = True
        self.reviews = ReviewStore(DEMOS.values())
        self.tree = ReviewStore(
            DEMOS.values(),
            suffix=".cadmotion-tree.json",
            version="cadmotion-tree-v1",
            validator=validate_tree,
        )
        self.rulers = ReviewStore(
            DEMOS.values(),
            suffix=".cadmotion-rulers.json",
            version="cadmotion-rulers-v1",
            validator=validate_rulers,
        )
        self.open(path)

    def open(self, path):
        path = path.resolve()
        if not path.is_file() or path.suffix.lower() not in EXTS:
            raise ValueError("无法打开文件 " + str(path))
        with self.lock:
            self.path = path
            self.params = {}
            self.detected = {str(path): fingerprint(path)}
            self.schedule()

    def schedule(self, delay=0.0):
        with self.lock:
            self.generation += 1
            self.pending = time.monotonic() + delay
            self.error = ""
            self.busy = True

    def stop_worker(self):
        if self.proc is not None:
            if self.proc.is_alive():
                self.proc.terminate()
                self.proc.join(2)
            self.pipe.close()
            self.proc = None

    def call(self, msg):
        with self.bus:
            if not self.proc or not self.proc.is_alive():
                self.stop_worker()
                ctx = mp.get_context("spawn")
                self.pipe, child = ctx.Pipe()
                self.proc = ctx.Process(target=worker, args=(child,), daemon=True)
                self.proc.start()
                child.close()
            try:
                self.pipe.send(msg)
                end = time.monotonic() + 150
                while not self.pipe.poll(0.2):
                    if self.quit.is_set():
                        raise RuntimeError("服务已关闭")
                    if time.monotonic() > end:
                        raise TimeoutError("计算超过 150 秒，已停止工作进程。可修改脚本后重试。")
                return self.pipe.recv()
            except (EOFError, OSError, TimeoutError) as err:
                self.stop_worker()
                raise RuntimeError(str(err) or "CAD 进程意外结束，点击重新生成重试。") from err

    def build_loop(self):
        while not self.quit.wait(0.04):
            with self.lock:
                if not self.pending or time.monotonic() < self.pending:
                    continue
                self.pending = 0
                gen = self.generation
                path = self.path
                params = self.params.copy()
                rev = self.rev + 1
            try:
                result = self.call(dict(action="build", path=str(path), params=params, rev=rev))
            except Exception as e:
                result = {"error": str(e)}
            with self.lock:
                if gen != self.generation:
                    continue
                self.busy = False
                self.error = result.get("error", "")
                self.log = result.get("log", "")
                self.ms = result.get("ms", 0)
                if self.error:
                    continue
                self.blob = result["data"]
                self.rev = rev
                self.active = str(path)
                self.detected = {p: self.detected.get(p, fingerprint(p)) for p in result["deps"]}

    def watch_loop(self):
        while not self.quit.wait(0.25):
            with self.lock:
                if not self.watch:
                    continue
                changes = {p: fingerprint(p) for p in self.detected}
                if changes != self.detected:
                    self.detected = changes
                    self.schedule(0.24)

    def state(self):
        with self.lock:
            return dict(
                rev=self.rev,
                busy=self.busy,
                ms=self.ms,
                error=self.error,
                log=self.log,
                watch=self.watch,
                path=str(self.path),
                active=self.active,
                filename=self.path.name,
            )


class AppHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_bytes(self, data, kind="application/json", status=200, compressed=False):
        if isinstance(data, dict):
            data = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Permissions-Policy", "clipboard-read=(), clipboard-write=(self)")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
        )
        if compressed:
            self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        try:
            self.wfile.write(data)
        except (ConnectionError, OSError):
            pass

    def auth(self):
        if (
            self.headers.get("Host") != self.server.local
            or self.headers.get("Origin", "http://" + self.server.local)
            != "http://" + self.server.local
        ):
            return False
        if self.path.startswith("/api/"):
            return secrets.compare_digest(self.headers.get("X-CadMotion", ""), self.server.nonce)
        return True

    def do_GET(self):
        if not self.auth():
            return self.send_error(403)
        url = urlsplit(self.path).path
        app = self.server.app
        if url == "/":
            return self.send_bytes(
                (UI / "index.html").read_bytes().replace(b"__NONCE__", self.server.nonce.encode()),
                "text/html; charset=utf-8",
            )
        if url == "/api/state":
            return self.send_bytes(app.state())
        if url == "/api/mesh" and app.blob:
            return self.send_bytes(app.blob, "application/octet-stream", compressed=True)
        if url in [
            "/sketch.html",
            "/sketch.css",
            "/sketch.js",
            "/sketch_geometry.js",
            "/sketch_render.js",
            "/measure.js",
            "/ruler.js",
            "/ruler_pick.js",
            "/ruler.css",
            "/main.js",
            "/orbit.js",
            "/assembly_tree.js",
            "/assembly_tree.css",
            "/review_planes.js",
            "/review.js",
            "/review_draw.js",
            "/review_ink.js",
            "/review_copy.js",
            "/review.css",
            "/style.css",
            "/three.js",
            "/mark.svg",
        ]:
            src = UI / url[1:]
            kind = {
                ".html": "text/html",
                ".js": "text/javascript",
                ".css": "text/css",
                ".svg": "image/svg+xml",
            }[src.suffix]
            return self.send_bytes(src.read_bytes(), kind)
        self.send_error(404)

    def do_POST(self):
        if not self.auth() or not self.path.startswith("/api/"):
            return self.send_error(403)
        app = self.server.app
        cmd = self.path[5:]
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if not 0 <= n <= 4_000_000:
                raise ValueError("请求过大")
            data = json.loads(self.rfile.read(n) or b"{}")
            if cmd in ("review", "rulers", "tree"):
                with app.lock:
                    if data.get("path") != app.active or str(app.path) != app.active:
                        raise ValueError("设计文件已经切换，请在当前模型上重试")
                    store = {"review": app.reviews, "rulers": app.rulers, "tree": app.tree}[cmd]
                    result = store.exchange(app.path, data)
                return self.send_bytes(result)
            if cmd == "example":
                app.open(DEMOS[data["key"]])
            elif cmd == "open":
                if not importlib.util.find_spec("tkinter"):
                    raise RuntimeError(
                        "该解释器缺少 Tk。请用 cm.py preview 加上文件路径来打开模型。"
                    )
                p = subprocess.run(
                    [sys.executable, "-B", str(HERE / "run.py"), "--pick", str(app.path.parent)],
                    stdout=subprocess.PIPE,
                    check=True,
                )
                choice = p.stdout.decode("utf-8").strip()
                if choice:
                    app.open(Path(choice))
            elif cmd == "edit":
                if app.path in DEMOS.values():
                    raise ValueError("内置示例供预览。请先用 cm.py new 在项目中创建副本。")
                if app.path.suffix.lower() != ".py":
                    raise ValueError("仅 Python 脚本可编辑")
                code = shutil.which("code")
                exe = Path(code).parents[1] / "Code.exe" if code else None
                if exe and exe.exists():
                    subprocess.Popen([str(exe), "-r", str(app.path)])
                elif code and os.name != "nt":
                    subprocess.Popen([code, "-r", str(app.path)])
                elif os.name == "nt":
                    subprocess.Popen(["notepad.exe", str(app.path)])
                else:
                    raise RuntimeError("未找到 VS Code，请在编辑器中打开文件。")
            elif cmd == "reload":
                app.schedule()
            elif cmd == "watch":
                app.watch = bool(data["watch"])
            elif cmd == "params":
                with app.lock:
                    if data.get("rev") != app.rev or str(app.path) != app.active:
                        raise ValueError("模型已换，请重试")
                    app.params = {str(k): float(v) for k, v in data["values"].items()}
                    app.schedule(0.12)
            elif cmd in ("check", "distance", "export", "features", "measure"):
                if app.busy or app.error or data.get("rev") != app.rev:
                    raise ValueError("请等构建完成后再试")
                result = app.call(dict(data, action=cmd))
                if "file" in result:
                    return self.send_bytes(result["file"], "application/octet-stream")
                return self.send_bytes(result)
            elif cmd == "quit":
                self.send_bytes({"ok": True})
                self.server.shutdown()
                return
            else:
                return self.send_error(404)
            self.send_bytes(app.state())
        except Exception as e:
            self.send_bytes({"error": str(e)}, status=400)


def main():
    cli = argparse.ArgumentParser(
        description="CadMotion | live build123d preview and assembly motion"
    )
    cli.add_argument("model", nargs="?", type=Path, default=DEMOS["carriage"])
    cli.add_argument("--port", type=int, default=0)
    cli.add_argument("--no-open", action="store_true")
    cli.add_argument("--pick", help=argparse.SUPPRESS)
    args = cli.parse_args()
    if args.pick:
        sys.stdout.buffer.write(pick(args.pick).encode("utf-8"))
        return
    if not importlib.util.find_spec("build123d"):
        raise SystemExit("Missing build123d. Run python cm.py setup in the scripts directory.")
    app = Studio(args.model)
    http = ThreadingHTTPServer(("127.0.0.1", args.port), AppHandler)
    # Some Windows hosts allocate low ephemeral ports that Chromium refuses to open.
    for _ in range(8):
        if args.port or http.server_port not in (
            2049,
            3659,
            4045,
            5060,
            5061,
            6000,
            6566,
            *range(6665, 6670),
            6697,
            10080,
        ):
            break
        http.server_close()
        http = ThreadingHTTPServer(("127.0.0.1", 0), AppHandler)
    http.local = "127.0.0.1:" + str(http.server_port)
    http.nonce = secrets.token_hex(24)
    http.app = app
    for target in [app.watch_loop, app.build_loop]:
        threading.Thread(target=target, daemon=True).start()
    url = "http://" + http.local + "/"
    print("CadMotion   " + url, flush=True)
    if not args.no_open:
        webbrowser.open(url, new=2)
    try:
        http.serve_forever(0.25)
    except KeyboardInterrupt:
        pass
    finally:
        app.quit.set()
        http.server_close()
        with app.bus:
            app.stop_worker()


if __name__ == "__main__":
    mp.freeze_support()
    main()
