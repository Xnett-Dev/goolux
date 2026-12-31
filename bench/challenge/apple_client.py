"""Public Apple Silicon a10 sidecar. The controller runs every returned command inside its test sandbox."""
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import signal
import socket
import stat
import subprocess
import time
from urllib.parse import urlsplit

from bench.adapters.goolux import Goolux

REVISION = "0f33f972cbf2c86f015ddcea7dd7e815d4a8cdfe"
VERSION = "0.1.0a10"
SIDECAR = "Helpers/runtime/goolux"
DIGESTS = {
    SIDECAR: "163ef921f97741142c23be579808eb7642a73b80982a68b54b9876f2e6b9f9bc",
    "MacOS/goolux-desktop": "3401ee8f2d830c8dc2e4350e41ca1d9b54b54cf9286e608c70d14352ada47128",
}

# a10 session list prints one row per chat, starting with its eight-character ID.
# chat --session independently rejects ambiguous prefixes. Never select by title or recency.
RESUME = """set -eu
row=$("$1" session list)
case "$row" in *'
'*) exit 65 ;; esac
id=${row%% *}
case "$id" in *[!0-9a-f]*) exit 65 ;; esac
[ "${#id}" -eq 8 ] || exit 65
exec "$1" chat --json --session "$id" -- "$2"
"""


def _identity(path):
    meta = path.lstat()
    if not stat.S_ISDIR(meta.st_mode) or meta.st_uid != os.getuid():
        raise RuntimeError("Invalid test profile")
    return meta.st_dev, meta.st_ino


class AppleGoolux(Goolux):
    name = "goolux"

    def readable(self):
        return [(self.tools / "goolux.app").resolve(strict=True)]

    def executable(self):
        return self.readable()[0] / "Contents" / SIDECAR

    def version(self):
        bundle = self.readable()[0] / "Contents"
        info = plistlib.loads((bundle / "Info.plist").read_bytes())
        if (info.get("GooluxVersion"), info.get("GooluxCommit"), info.get("CFBundleVersion")) != (VERSION, REVISION, "0.1.21"):
            raise ValueError("Expected the public Apple Silicon a10 bundle")
        for path, expected in DIGESTS.items():
            binary = bundle / path
            if not binary.resolve(strict=True).is_relative_to(bundle) or not os.access(binary, os.X_OK):
                raise ValueError("Unexpected bundle executable")
            with binary.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                    raise ValueError("Unexpected Apple Silicon executable digest")
        return f"goolux {VERSION} ({REVISION[:12]})"

    def prepare(self, ctx):
        self.version()
        endpoint = urlsplit(ctx.base_url)
        if (endpoint.scheme != "http" or endpoint.hostname != "127.0.0.1" or not endpoint.port
                or endpoint.username is not None or endpoint.password is not None or endpoint.path != "/v1"
                or endpoint.query or endpoint.fragment):
            raise ValueError("Expected the loopback measurement proxy")
        if not ctx.home.is_absolute() or ctx.home.is_symlink() or any(ctx.home.iterdir()):
            raise ValueError("Expected a fresh test home")
        root = ctx.home / "goolux"
        root.mkdir(mode=0o700)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        super().prepare(ctx)
        with (root / "config.yaml").open("a", encoding="utf-8") as f:
            f.write(f"network:\n  host: 127.0.0.1\n  port: {port}\n")
        ctx.state.update(port=port, profile_identity=_identity(root), sidecar=str(self.executable()))

    def command(self, ctx, prompt, *, new_session):
        cli = str(self.executable())
        if ctx.state.get("sidecar") != cli or _identity(ctx.home / "goolux") != ctx.state["profile_identity"]:
            raise RuntimeError("Test profile changed")
        if not new_session:
            return ["/bin/sh", "-c", RESUME, "resume", cli, prompt]
        if not ctx.has_folder:
            return [cli, "chat", "--json", "--no-folder", "--", prompt]
        script = '"$1" workspace open "$2" --mode "$3" >/dev/null && exec "$1" chat --json --folder "$2" -- "$4"'
        return ["/bin/sh", "-c", script, "start", cli, str(ctx.folder), "read" if ctx.read_only else "auto", prompt]

    def stop(self, ctx, *, interrupt=False):
        stop(ctx, interrupt=interrupt)


def _inspect(*args):
    return subprocess.run(args, capture_output=True, timeout=4, text=True, env={"PATH": "/usr/bin:/bin:/usr/sbin", "LC_ALL": "C"})


def _owns_listener(pid, port, executable):
    # Query one process only. No command arguments, environment or credentials.
    process = _inspect("/bin/ps", "-ww", "-p", str(pid), "-o", "uid=", "-o", "comm=")
    fields = process.stdout.strip().split(None, 1)
    if process.returncode or len(fields) != 2 or fields[0] != str(os.getuid()) or Path(fields[1]).resolve() != Path(executable).resolve():
        return False
    local = f"127.0.0.1:{port}"
    listener = _inspect("/usr/sbin/lsof", "-nP", "-a", "-p", str(pid), "-iTCP@" + local, "-sTCP:LISTEN", "-Fpn")
    lines = listener.stdout.splitlines()
    return not listener.returncode and f"p{pid}" in lines and f"n{local}" in lines


def _gone(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return True
    return False


def stop(ctx, *, interrupt=False):
    """Stop only the detached server of this attempt. Call before releasing a held interruption."""
    root = ctx.home / "goolux"
    if "profile_identity" not in ctx.state:
        return
    if ctx.state["profile_identity"] != _identity(root):
        raise RuntimeError("Test profile changed")
    note = root / "server.json"
    try:
        fd = os.open(note, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except FileNotFoundError:
        return
    with os.fdopen(fd, "rb") as stream:
        meta = os.fstat(fd)
        if (not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.getuid() or meta.st_nlink != 1
                or meta.st_mode & 0o077 or meta.st_size > 4096):
            raise RuntimeError("Invalid test server marker")
        row = json.loads(stream.read(4097))
    port = ctx.state["port"]
    pid = row.get("pid")
    if (type(pid) is not int or pid <= 1 or pid in (os.getpid(), os.getppid())
            or row.get("url") != f"http://127.0.0.1:{port}" or not re.fullmatch(r"[A-Za-z0-9_-]{43}", row.get("token", ""))):
        raise RuntimeError("Unrecognized test server")
    if not _gone(pid):
        if not _owns_listener(pid, port, ctx.state["sidecar"]):
            if not _gone(pid):
                raise RuntimeError("Could not confirm ownership of the test server")
        else:
            try:
                os.kill(pid, signal.SIGKILL if interrupt else signal.SIGTERM)
            except ProcessLookupError:
                pass
            until = time.monotonic() + 6
            while not _gone(pid):
                if time.monotonic() >= until:
                    raise RuntimeError("Test server did not exit")
                time.sleep(0.05)
    # A killed sidecar cannot clean up. Avoid probing a stale port with the old credential on resume.
    try:
        if os.path.samestat(meta, note.lstat()):
            note.unlink()
    except FileNotFoundError:
        pass
