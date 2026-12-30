"""Check the installed sidecar without reading real profiles or using model tools."""
import json
import os
import plistlib
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

from xnloom.loopback import Loopback
from xnloom.server import BASE


def smoke(app):
    contents = app / "Contents"
    cli = contents / "Helpers/runtime/goolux"
    meta = plistlib.loads((contents / "Info.plist").read_bytes())
    version = os.environ["GOOLUX_VERSION"]
    if (meta["GooluxCommit"] != os.environ["GOOLUX_COMMIT"] or meta["GooluxVersion"] != version
            or meta["CFBundleVersion"] != os.environ["GOOLUX_NATIVE_VERSION"]):
        raise RuntimeError("Bundle metadata mismatch")
    with tempfile.TemporaryDirectory() as home:
        def run(*args):
            return subprocess.check_output([cli, *args], text=True, timeout=60,
                                           env={"HOME": home, "GOOLUX_HOME": home, "PATH": "/usr/bin:/bin"})

        if run("--version").strip() != f"goolux {version}":
            raise RuntimeError("Sidecar version mismatch")
        try:
            start = json.loads(run("serve", "--background"))
            if json.loads(run("serve", "--background")) != start:
                raise RuntimeError("Desktop did not reuse its server")
            if urlsplit(start["url"]).hostname not in ("127.0.0.1", "::1"):
                raise RuntimeError("Expected loopback")
            auth = Loopback(start["url"], {"Authorization": "Bearer " + start["token"]}, timeout=5)
            if auth.request("GET", BASE + "/info").json()["version"] != version:
                raise RuntimeError("Server version mismatch")
            if Loopback(start["url"]).request("GET", BASE + "/sessions").status_code not in (401, 403):
                raise RuntimeError("Missing authentication")
            if auth.request("GET", BASE + "/sessions").status_code != 200:
                raise RuntimeError("Session endpoint failed")
        finally:
            run("stop")
        if (Path(home) / "server.json").exists():
            raise RuntimeError("Server did not shut down")


if __name__ == "__main__":
    smoke(Path(sys.argv[1]))
