"""Build the portable ZIP with .venv/Scripts/python.exe packaging/windows/build.py."""

import hashlib
import os
import platform
import shutil
import subprocess
import sys
import uuid
import zipfile
from importlib.metadata import distribution
from pathlib import Path


SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parents[1]
DIST = ROOT / "dist"
ARCHIVE = "VITTA-Windows-x64.zip"


def copy_runtime(target):
    python = Path(sys.base_prefix)
    version = f"{sys.version_info.major}{sys.version_info.minor}"
    target.mkdir()
    for name in ("python.exe", "pythonw.exe", "python3.dll", f"python{version}.dll", "LICENSE.txt"):
        shutil.copy2(python / name, target)
    for dll in python.glob("vcruntime*.dll"):
        shutil.copy2(dll, target)
    for name in ("Lib", "DLLs", "tcl"):
        shutil.copytree(python / name, target / name, ignore=shutil.ignore_patterns(
            "__pycache__", "*.pyc", "site-packages", "ensurepip", "idlelib", "test", "tests", "turtledemo"
        ))

    # Use the same installed wheels as the app, including Playwright's Node driver and licenses.
    packages = target / "site-packages"
    for name in ("playwright", "greenlet"):
        package = distribution(name)
        for relative in package.files:
            if ".." in relative.parts or relative.suffix == ".pyc":
                continue
            file = packages.joinpath(relative)
            file.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(package.locate_file(relative), file)

    # A ._pth file limits imports to these folders, independent of other Python installations.
    (target / f"python{version}._pth").write_text(
        ".\nLib\nDLLs\nsite-packages\n../app\n../app/Pets/Broti\n", encoding="ascii"
    )


def copy_app(target):
    target.mkdir()
    for file in ("index.html", "vitta_server.py", "lider_browser.py", "vitta_escritorio.pyw"):
        shutil.copy2(ROOT / file, target)
    shutil.copytree(ROOT / "assets", target / "assets")

    pet = Path("Pets/Broti")
    (target / pet / "avatares").mkdir(parents=True)
    for name in ("broti_escritorio.pyw", "recordatorios_vitta.py", "baty-spritesheet.png"):
        shutil.copy2(ROOT / pet / name, target / pet)
    for sheet in (ROOT / pet / "avatares").glob("*.png"):
        shutil.copy2(sheet, target / pet / "avatares")


def compile_launcher(target):
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run([
        str(compiler), "/nologo", "/target:winexe", "/platform:x64", "/optimize+", "/utf8output",
        "/reference:System.Windows.Forms.dll", f"/out:{target}", str(SOURCE / "Launcher.cs")
    ], check=True)


def main():
    if sys.platform != "win32" or platform.machine().upper() not in {"AMD64", "X86_64"} or sys.maxsize <= 2**32:
        raise SystemExit("Usa Python de 64 bits en Windows x64 para construir este paquete.")
    DIST.mkdir(exist_ok=True)
    stage = DIST / f".vitta-build-{uuid.uuid4().hex}"
    release = stage / "VITTA"
    release.mkdir(parents=True)
    try:
        copy_runtime(release / "runtime")
        copy_app(release / "app")
        compile_launcher(release / "VITTA.exe")
        shutil.copy2(SOURCE / "LEEME.txt", release)
        shutil.copy2(ROOT / "LICENSE", release / "LICENSE.txt")

        temporary = stage / ARCHIVE
        with zipfile.ZipFile(temporary, "w", zipfile.ZIP_DEFLATED, compresslevel=5) as output:
            for path in sorted(release.rglob("*")):
                if path.is_file():
                    output.write(path, path.relative_to(stage))
        archive = DIST / ARCHIVE
        temporary.replace(archive)
        digest = hashlib.sha256()
        with archive.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(chunk)
        checksum = digest.hexdigest()
        archive.with_suffix(".sha256").write_text(f"{checksum}  {archive.name}\n", encoding="ascii")
        print(f"Paquete creado: {archive}")
        print(f"SHA-256: {checksum}")
    finally:
        if stage.resolve().parent == DIST.resolve() and stage.name.startswith(".vitta-build-"):
            shutil.rmtree(stage)


if __name__ == "__main__":
    main()
