"""Bundle official Windows Electron and a relocatable CPython in a new directory."""

import argparse
import os
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

BASE = Path(__file__).resolve().parent
SKILL = BASE.parent / "skills/cadmotion"


def run(*args):
    subprocess.run([str(a) for a in args], cwd=BASE, check=True)


def code(target):
    app = target / "resources/app"
    app.mkdir(exist_ok=True)
    for name in ["main.cjs", "preload.cjs", "review-preload.cjs", "package.json", "icon.png"]:
        shutil.copy2(BASE / name, app / name)
    shutil.copytree(
        SKILL / "scripts",
        app / "scripts",
        dirs_exist_ok=True,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
    )
    shutil.copy2(SKILL / "LICENSE", target / "CadMotion-LICENSE.txt")
    shutil.copy2(BASE / "THIRD_PARTY.md", target / "THIRD_PARTY.md")
    shutil.copy2(BASE / "README.md", target / "README.md")
    for name in ("runtime-windows.txt", "CadMotionCLI.cmd", "Install-CadMotion.ps1"):
        shutil.copy2(BASE / name, target / name)


def pack(target, electron, runtime):
    if not (runtime / "python.exe").is_file() or not (electron / "electron.exe").is_file():
        raise ValueError("Missing Windows x64 runtimes")

    def ignore(d, files):
        skipped = {"__pycache__", "*.pyc"}
        if Path(d) == runtime:
            skipped.update(["Scripts", "include", "libs", "BUILD"])
        return shutil.ignore_patterns(*skipped)(d, files)

    shutil.copytree(electron, target, ignore=shutil.ignore_patterns("default_app.asar"))
    (target / "electron.exe").rename(target / "CadMotion.exe")
    python = target / "resources/python"
    shutil.copytree(runtime, python, ignore=ignore)
    code(target)
    run(python / "python.exe", "-I", "-B", target / "resources/app/scripts/cm.py", "_probe")


def archive(target, output):
    with zipfile.ZipFile(output, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=4) as z:
        for path in sorted(target.rglob("*")):
            if path.is_file():
                z.write(path, Path("CadMotion") / path.relative_to(target))
    print(output, output.stat().st_size)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dest", type=Path)
    parser.add_argument(
        "--runtime", type=Path, help="Prepared portable CPython with all dependencies"
    )
    parser.add_argument("--electron", type=Path, default=BASE / "node_modules/electron/dist")
    parser.add_argument("--zip", type=Path)
    args = parser.parse_args()
    target = args.dest.resolve()
    if os.name != "nt" or target.exists():
        parser.error("Choose a new folder on Windows")
    if not args.electron.is_dir():
        run("node", "node_modules/electron/install.js")
    if args.runtime:
        pack(target, args.electron.resolve(), args.runtime.resolve())
    else:
        with tempfile.TemporaryDirectory() as folder:
            run("uv", "python", "install", "3.14.6", "--install-dir", folder, "--no-bin")
            runtime = Path(folder) / "cpython-3.14.6-windows-x86_64-none"
            run(
                "uv",
                "pip",
                "install",
                "--python",
                runtime / "python.exe",
                "--break-system-packages",
                "--link-mode",
                "copy",
                "-r",
                BASE / "runtime-windows.txt",
            )
            pack(target, args.electron.resolve(), runtime)
    if args.zip:
        archive(target, args.zip)


if __name__ == "__main__":
    main()
