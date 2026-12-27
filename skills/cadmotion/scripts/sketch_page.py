"""Open the 2D editor locally or package it into a single offline HTML file."""

import base64
import json
import webbrowser
from pathlib import Path

UI = Path(__file__).resolve().parent / "ui"


def launch(drawing, output, no_open):
    page = UI / "sketch.html"
    if drawing and not output:
        output = drawing.with_suffix(".html")
    if output:
        if output.suffix.lower() != ".html":
            raise ValueError("Use a new .html file for the offline editor")
        html = page.read_text(encoding="utf8")
        for filename in ("sketch_geometry.js", "sketch_render.js", "sketch.js"):
            js = (UI / filename).read_text(encoding="utf8")
            html = html.replace(f'<script src="{filename}"></script>', f"<script>{js}</script>")
        css = (UI / "sketch.css").read_text(encoding="utf8")
        html = html.replace('<link rel="stylesheet" href="sketch.css" />', f"<style>{css}</style>")
        if drawing:
            data = json.loads(drawing.read_text(encoding="utf-8-sig"))
            if (
                not isinstance(data, dict)
                or data.get("format") != "cadmotion-section-v1"
                or data.get("unit") != "mm"
                or not isinstance(data.get("items"), list)
            ):
                raise ValueError("Expected a CadMotion section JSON in millimetres")
            seed = base64.b64encode(
                json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
            ).decode()
            html = html.replace('data-seed=""', f'data-seed="{seed}"')
        output.parent.mkdir(parents=True, exist_ok=True)
        with output.open("x", encoding="utf-8") as f:
            f.write(html)
        page = output.resolve()
    print(page, flush=True)
    if not no_open:
        webbrowser.open(page.as_uri(), new=2)
    return 0
