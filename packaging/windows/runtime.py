"""Assemble an isolated Windows interpreter from a clean native CI Python installation."""
import platform
import shutil
import sys
from pathlib import Path


def stage(destination, arch):
    if sys.platform != "win32" or platform.machine().lower() != {"x64": "amd64", "arm64": "arm64"}[arch]:
        raise SystemExit("Use a native Windows interpreter")
    source = Path(sys.base_prefix)
    dll = f"python{sys.version_info.major}{sys.version_info.minor}"
    for name in ["python.exe", "python3.dll", dll + ".dll", "LICENSE.txt"]:
        shutil.copy2(source / name, destination)
    for file in source.glob("vcruntime*.dll"):
        shutil.copy2(file, destination)
    exclude = shutil.ignore_patterns("__pycache__", "*.pyc", "site-packages", "test", "idlelib", "tkinter", "ensurepip")
    for folder in ["DLLs", "Lib"]:
        shutil.copytree(source / folder, destination / folder, ignore=exclude)
    # No ambient working directory, user site, PYTHONPATH or arbitrary .pth hooks.
    (destination / (dll + "._pth")).write_text(".\nDLLs\nLib\nsite\n", encoding="ascii")


if __name__ == "__main__":
    stage(Path(sys.argv[1]), sys.argv[2])
