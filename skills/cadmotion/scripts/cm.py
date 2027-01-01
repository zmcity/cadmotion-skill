"""CadMotion command line. The launcher itself only requires the standard library."""

import argparse
import importlib.util
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REQUIREMENTS = HERE / "requirements.txt"
VERSION = REQUIREMENTS.read_text(encoding="utf-8").splitlines()[0].split("==")[1]
CACHE = Path(
    os.environ.get("LOCALAPPDATA") or os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache"
)
ENV = (
    Path(os.environ.get("CADMOTION_ENV") or CACHE / "CadMotion" / ("build123d-" + VERSION))
    .expanduser()
    .absolute()
)
PYTHON = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
MARKER = ENV / ".cadmotion-env"
EXAMPLES = HERE / "examples"
WHITE_DEP = "manifold3d==4.0.0"

# A portable installation has its own CPython. An explicit project venv takes precedence.
DESKTOP = Path(os.environ.get("CADMOTION_DESKTOP") or CACHE / "CadMotion" / "Desktop")
if (Path(sys.executable).parent.parent / "app" / "scripts" / "cm.py").is_file():
    DESKTOP = Path(sys.executable).parent.parent.parent
EMBEDDED = DESKTOP / "resources/python/python.exe"
BUNDLED = (
    os.name == "nt"
    and not os.environ.get("CADMOTION_ENV")
    and (DESKTOP / "CadMotion.exe").is_file()
    and EMBEDDED.is_file()
)
if BUNDLED:
    PYTHON = EMBEDDED


def available():
    return PYTHON.is_file() and (BUNDLED or (ENV / "pyvenv.cfg").is_file())


def diagnose():
    if not available():
        print(
            f'CadMotion environment missing at {ENV}. Run python "{HERE / "cm.py"}" setup.',
            file=sys.stderr,
        )
        return 2
    return subprocess.call([str(PYTHON), "-I", "-B", str(HERE / "cm.py"), "_probe"])


def probe():
    from importlib.metadata import version

    import build123d as b
    import numpy as np
    from nanocct.gp import gp_Trsf

    solid = b.Box(2, 3, 4).moved(b.Location(gp_Trsf()))
    ok = (
        version("build123d") == VERSION
        and np.__version__.split(".")[0] == "2"
        and solid.is_valid
        and abs(solid.volume - 24) < 1e-6
    )
    print(
        json.dumps(
            dict(
                ok=bool(ok),
                python=sys.version.split()[0],
                executable=sys.executable,
                build123d=version("build123d"),
                numpy=np.__version__,
                tkinter=importlib.util.find_spec("tkinter") is not None,
                white_ready=importlib.util.find_spec("manifold3d") is not None,
            ),
            ensure_ascii=False,
        )
    )
    return 0 if ok else 2


def setup(use_pip, white=False):
    if BUNDLED:
        return diagnose()
    if not (3, 12) <= sys.version_info[:2] <= (3, 14):
        raise ValueError("Use CPython 3.12 to 3.14 to create the CAD environment.")
    if ENV.exists() and not MARKER.is_file() and any(ENV.iterdir()):
        raise ValueError(
            "Refusing to modify a non-CadMotion directory. Set CADMOTION_ENV to a new folder."
        )
    ENV.mkdir(parents=True, exist_ok=True)
    MARKER.touch()
    uv = None if use_pip else shutil.which("uv")
    if not PYTHON.is_file():
        if uv:
            subprocess.run(
                [uv, "venv", "--allow-existing", "--python", sys.executable, str(ENV)], check=True
            )
        else:
            subprocess.run([sys.executable, "-I", "-m", "venv", str(ENV)], check=True)
    if not (ENV / "pyvenv.cfg").is_file():
        raise ValueError("Incomplete virtual environment. Choose a fresh CADMOTION_ENV directory.")
    if uv:
        install = [uv, "pip", "install", "--python", str(PYTHON)]
    else:
        subprocess.run([str(PYTHON), "-I", "-m", "ensurepip", "--upgrade"], check=True)
        install = [str(PYTHON), "-I", "-m", "pip", "install"]
    extra = [WHITE_DEP] if white else []
    subprocess.run([*install, "-r", str(REQUIREMENTS), *extra], check=True)
    return diagnose()


def parser():
    cli = argparse.ArgumentParser(
        description="CadMotion · parametric CAD in mm. Only run trusted Python models."
    )
    commands = cli.add_subparsers(dest="command", required=True)
    boot = commands.add_parser("setup", help="Prepare an isolated CAD environment")
    boot.add_argument("--white", action="store_true", help="Also enable paintable toy exports")
    boot.add_argument(
        "--pip", action="store_true", help="Use venv and pip even when uv is available"
    )
    commands.add_parser("doctor", help="Verify the interpreter, dependencies and a solid")
    sketch = commands.add_parser(
        "sketch", help="Draw a 2D section in the browser without a CAD kernel"
    )
    sketch.add_argument("drawing", type=Path, nargs="?", help="Optional saved section JSON")
    sketch.add_argument("--output", type=Path, help="Create a self-contained .html file")
    sketch.add_argument("--no-open", action="store_true")
    new = commands.add_parser("new", help="Copy a starter without overwriting a file")
    new.add_argument("template", choices=sorted(p.stem for p in EXAMPLES.glob("*.py")))
    new.add_argument("target", type=Path)
    view = commands.add_parser("preview", help="Launch a loopback-only WebGL viewer")
    view.add_argument("models", nargs="*", type=Path, help="One model per page")
    view.add_argument("--port", type=int, default=0)
    view.add_argument("--no-open", action="store_true")
    for cmd, help_text in [
        ("check", "Inspect geometry and sample the motion timeline"),
        ("materials", "Export material cards, overrides, units and missing data"),
        ("export", "Export a STEP assembly or one solid part as STL"),
        ("white", "Export one unpainted toy as a region-based 3MF or unified STL"),
    ]:
        sub = commands.add_parser(cmd, help=help_text)
        sub.add_argument("model", type=Path)
        sub.add_argument("--set", dest="params", action="append", default=[], metavar="LABEL=VALUE")
        sub.add_argument(
            "--at",
            type=float,
            help="Normalized timeline position in [0,1], default is timeline start",
        )
        if cmd == "materials":
            sub.add_argument("--report",type=Path,help="Save to a new JSON file")
        elif cmd == "check":
            sub.add_argument(
                "--samples", type=int, help="2..4097 evenly spaced frames plus markers"
            )
            sub.add_argument("--distance", nargs=2, metavar=("PART_A", "PART_B"))
            sub.add_argument("--report", type=Path, help="Save the JSON report to a new file")
        else:
            sub.add_argument("target", type=Path)
            if cmd == "export":
                sub.add_argument("--part", help="Exact part name")
    return cli


def main():
    if sys.argv[1:] == ["_probe"]:
        return probe()
    args = parser().parse_args()
    if args.command == "sketch":
        from sketch_page import launch

        return launch(args.drawing, args.output, args.no_open)
    if args.command == "setup":
        return setup(args.pip, args.white)
    if args.command == "doctor":
        return diagnose()
    if args.command == "new":
        if args.target.suffix.lower() != ".py":
            raise ValueError("The new model must have a .py extension")
        args.target.parent.mkdir(parents=True, exist_ok=True)
        with args.target.open("xb") as out:
            out.write((EXAMPLES / (args.template + ".py")).read_bytes())
        print(args.target.resolve())
        return 0
    models = (
        (args.models or [EXAMPLES / "carriage.py"]) if args.command == "preview" else [args.model]
    )
    models = [p.resolve() for p in models]
    for model in models:
        if not model.is_file() or model.suffix.lower() not in (
            ".py",
            ".step",
            ".stp",
            ".stl",
        ):
            raise ValueError(f"Expected a trusted .py, .step, .stp or .stl file: {model}")
    if not available():
        return diagnose()
    if args.command == "preview":
        if not 0 <= args.port <= 65535:
            raise ValueError("Port must be between 0 and 65535")
        cmd = [str(HERE / "run.py"), *map(str, models), "--port", str(args.port)]
        if args.no_open:
            cmd.append("--no-open")
    else:
        cmd = [str(HERE / "batch.py"), *sys.argv[1:]]
    # Replace the Unix process so Ctrl+C and shutdown go straight to the viewer.
    child = [str(PYTHON), "-B", "-E", "-s", "-X", "utf8", *cmd]
    if os.name != "nt":
        os.execv(child[0], child)
    return subprocess.call(child)


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    try:
        sys.exit(main())
    except (OSError, ValueError, subprocess.CalledProcessError) as exc:
        sys.exit(f"CadMotion: {exc}")
    except KeyboardInterrupt:
        sys.exit(130)
