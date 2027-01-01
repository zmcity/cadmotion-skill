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
from urllib.parse import parse_qs, urlsplit

from engine import worker
import cm_materials
from review_store import ReviewStore, validate_rulers, validate_tree

HERE = Path(__file__).resolve().parent
EXAMPLES = HERE / "examples"
UI = HERE / "ui"
DEMOS = {n: EXAMPLES / (n + ".py") for n in ("carriage", "crank", "start", "owl", "finishes")}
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
    files = filedialog.askopenfilenames(
        parent=window,
        title="CadMotion · 添加模型页（可多选）",
        initialdir=initial,
        filetypes=[
            ("CAD / Python", "*.py *.step *.stp *.stl"),
            ("Python", "*.py"),
            ("模型", "*.step *.stp *.stl"),
        ],
    )
    scripts = [f for f in files if f.lower().endswith(".py")]
    if scripts and not messagebox.askokcancel(
        "运行 Python 脚本",
        "只打开可信脚本。以下文件会以当前用户权限执行，保存时会重新运行。\n\n" + "\n".join(scripts),
        parent=window,
    ):
        files = []
    window.destroy()
    return list(files)


class ModelPage:
    def __init__(self, key, path):
        self.key = key
        self.path = path
        self.params = {}
        self.detected = {str(path): fingerprint(path)}
        self.watch = True
        self.blob = None
        self.rev = self.ms = self.generation = 0
        self.log = ""
        self.schedule()

    def schedule(self, delay=0.0):
        self.generation += 1
        self.pending = time.monotonic() + delay
        self.busy = True
        self.error = ""

    def summary(self):
        return {
            "id": self.key,
            "filename": self.path.name,
            "path": str(self.path),
            "rev": self.rev,
            "busy": self.busy,
            "failed": bool(self.error),
            "watch": self.watch,
        }


class Studio:
    def __init__(self, paths):
        self.lock = threading.RLock()
        self.bus = threading.Lock()
        self.quit = threading.Event()
        self.proc = None
        self.pages = {}
        self.current = None
        self.serial = self.revision = 0
        self.discard = []
        self.materials = cm_materials.store(DEMOS.values())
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
        self.add(paths)

    def add(self, paths):
        # Only the process arguments, built-in examples and the native picker supply paths.
        paths = [p.resolve() for p in paths]
        for path in paths:
            if not path.is_file() or path.suffix.lower() not in EXTS:
                raise ValueError("无法打开文件 " + str(path))
        with self.lock:
            existing = {p.path: p for p in self.pages.values()}
            for path in paths:
                if path not in existing:
                    self.serial += 1
                    key = str(self.serial)
                    existing[path] = self.pages[key] = ModelPage(key, path)
            if paths:
                self.current = existing[paths[0]]

    def change(self, action, key, target=None):
        with self.lock:
            page = self.pages.get(key)
            if page is None:
                raise ValueError("页面已关闭")
            if action == "select":
                self.current = page
            elif action == "close":
                index = list(self.pages).index(key)
                del self.pages[key]
                self.discard.append(key)
                if self.current is page:
                    pages = list(self.pages.values())
                    self.current = pages[min(index, len(pages) - 1)] if pages else None
            elif action == "move" and target in self.pages:
                order = list(self.pages)
                index = order.index(target)
                order.remove(key)
                order.insert(index, key)
                self.pages = {k: self.pages[k] for k in order}
            else:
                raise ValueError("无效的页面操作")

    def selected(self, data):
        page = self.current
        if page is None or data.get("page", page.key) != page.key:
            raise ValueError("页面已经切换，请在当前页重试")
        return page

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
        # Keep a single CAD process, prioritising the visible page over queued thumbnails.
        while not self.quit.wait(0.04):
            with self.lock:
                discard, self.discard = self.discard, []
                now = time.monotonic()
                page = next(
                    (
                        p
                        for p in [self.current, *self.pages.values()]
                        if p and p.pending and p.pending <= now
                    ),
                    None,
                )
                if page:
                    page.pending = 0
                    gen = page.generation
                    msg = {
                        "action": "build",
                        "page": page.key,
                        "path": str(page.path),
                        "params": page.params.copy(),
                        "rev": self.revision + 1,
                    }
            if discard and self.proc:
                try:
                    self.call({"action": "discard", "keys": discard})
                except RuntimeError:
                    pass  # A stopped worker has already released these pages.
            if not page:
                continue
            try:
                result = self.call(msg)
            except Exception as e:
                result = {"error": str(e)}
            with self.lock:
                if gen != page.generation or page.key not in self.pages:
                    continue
                page.busy = False
                page.error = result.get("error", "")
                page.log = result.get("log", "")
                page.ms = result.get("ms", 0)
                if page.error:
                    continue
                page.blob = result["data"]
                self.revision = page.rev = msg["rev"]
                page.detected = {p: page.detected.get(p, fingerprint(p)) for p in result["deps"]}

    def watch_loop(self):
        while not self.quit.wait(0.25):
            with self.lock:
                pages = list(self.pages.values())
            for page in pages:
                if not page.watch:
                    continue
                previous = page.detected
                changes = {p: fingerprint(p) for p in previous}
                if changes != previous:
                    with self.lock:
                        if page.watch and page.detected is previous and page.key in self.pages:
                            page.detected = changes
                            page.schedule(0.24)

    def state(self):
        with self.lock:
            page = self.current
            return {
                "pages": [p.summary() for p in self.pages.values()],
                "page": page.key if page else None,
                "rev": page.rev if page else 0,
                "busy": page.busy if page else False,
                "ms": page.ms if page else 0,
                "error": page.error if page else "",
                "log": page.log if page else "",
                "watch": page.watch if page else False,
                "path": str(page.path) if page else "",
                "active": str(page.path) if page and page.blob else "",
                "filename": page.path.name if page else "未打开模型",
            }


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
        if url == "/materials.json":
            return self.send_bytes(cm_materials.LIBRARY)
        if url == "/api/materials":
            key = parse_qs(urlsplit(self.path).query).get("page", [None])[0]
            with app.lock:
                page = app.pages.get(key)
                if not page:
                    return self.send_bytes({"error": "页面已关闭"}, status=409)
                try:
                    saved = app.materials.exchange(page.path, {})
                except (ValueError, OSError) as error:
                    return self.send_bytes({"error": str(error)}, status=400)
            return self.send_bytes(saved)
        if url == "/api/mesh":
            query = parse_qs(urlsplit(self.path).query)
            with app.lock:
                page = app.pages.get(query["page"][0]) if "page" in query else app.current
                if not page or not page.blob or ("v" in query and query["v"][0] != str(page.rev)):
                    return self.send_bytes({"error": "模型已变化"}, status=409)
                blob = page.blob
            return self.send_bytes(blob, "application/octet-stream", compressed=True)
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
            "/materials.js",
            "/surface.js",
            "/materials.css",
            "/decals.js",
            "/pages.js",
            "/pages.css",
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
            limit = cm_materials.LIMIT if cmd == "materials" else 4_000_000
            if not 0 <= n <= limit:
                raise ValueError("请求过大")
            data = json.loads(self.rfile.read(n) or b"{}")
            if cmd in ("review", "rulers", "tree", "materials"):
                with app.lock:
                    page = app.selected(data)
                    if data.get("path") != str(page.path) or not page.blob:
                        raise ValueError("设计文件已经切换，请在当前模型上重试")
                    if cmd == "materials" and data.get("rev") != page.rev:
                        raise ValueError("模型已变化，请重新选择零件")
                    store = {
                        "materials": app.materials,
                        "review": app.reviews,
                        "rulers": app.rulers,
                        "tree": app.tree,
                    }[cmd]
                    result = store.exchange(page.path, data)
                return self.send_bytes(result)
            if cmd == "example":
                app.add([DEMOS[data["key"]]])
            elif cmd == "page":
                app.change(data["action"], data["id"], data.get("target"))
            elif cmd == "open":
                if not importlib.util.find_spec("tkinter"):
                    raise RuntimeError(
                        "该解释器缺少 Tk。请用 cm.py preview 加上文件路径来打开模型。"
                    )
                initial = app.current.path.parent if app.current else Path.home()
                p = subprocess.run(
                    [
                        sys.executable,
                        "-B",
                        str(HERE / "run.py"),
                        "--pick",
                        str(initial),
                    ],
                    stdout=subprocess.PIPE,
                    check=True,
                )
                app.add([Path(f) for f in json.loads(p.stdout)])
            elif cmd == "edit":
                path = app.selected(data).path
                if path in DEMOS.values():
                    raise ValueError("内置示例供预览。请先用 cm.py new 在项目中创建副本。")
                if path.suffix.lower() != ".py":
                    raise ValueError("仅 Python 脚本可编辑")
                code = shutil.which("code")
                exe = Path(code).parents[1] / "Code.exe" if code else None
                if exe and exe.exists():
                    subprocess.Popen([str(exe), "-r", str(path)])
                elif code and os.name != "nt":
                    subprocess.Popen([code, "-r", str(path)])
                elif os.name == "nt":
                    subprocess.Popen(["notepad.exe", str(path)])
                else:
                    raise RuntimeError("未找到 VS Code，请在编辑器中打开文件。")
            elif cmd in ("reload", "watch", "params"):
                with app.lock:
                    page = app.selected(data)
                    if cmd == "watch":
                        page.watch = bool(data["watch"])
                    elif cmd == "params":
                        if data.get("rev") != page.rev or not page.blob:
                            raise ValueError("模型已换，请重试")
                        page.params = {str(k): float(v) for k, v in data["values"].items()}
                        page.schedule(0.12)
                    else:
                        page.schedule()
            elif cmd in ("check", "distance", "export", "features", "measure", "material_report"):
                with app.lock:
                    page = app.selected(data)
                    if page.busy or page.error or data.get("rev") != page.rev:
                        raise ValueError("请等构建完成后再试")
                    if cmd == "material_report":
                        data["items"] = app.materials.exchange(page.path, {})["items"]
                result = app.call(dict(data, action=cmd, page=page.key))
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
    cli.add_argument("models", nargs="*", type=Path)
    cli.add_argument("--port", type=int, default=0)
    cli.add_argument("--no-open", action="store_true")
    cli.add_argument("--pick", help=argparse.SUPPRESS)
    args = cli.parse_args()
    if args.pick:
        sys.stdout.buffer.write(json.dumps(pick(args.pick)).encode("utf-8"))
        return
    if not importlib.util.find_spec("build123d"):
        raise SystemExit("Missing build123d. Run python cm.py setup in the scripts directory.")
    app = Studio(args.models or [DEMOS["carriage"]])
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
