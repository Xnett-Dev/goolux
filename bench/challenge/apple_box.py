"""Launch native clients with a fresh environment, confined writes and a loopback allowlist."""
import json
from pathlib import Path
import platform
import socket
import subprocess
import sys
from urllib.parse import urlsplit

PATH = "/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
PYTHON = "/opt/homebrew/bin/python3.12"
ENDPOINT = "http://127.0.0.1:8085/v1"


def native():
    if sys.platform != "darwin" or platform.machine() != "arm64":
        raise RuntimeError("This protocol requires an Apple Silicon Mac")


def policy(read, writable, meter=0, core=0):
    # Preserve normal system frameworks. Exclude user homes, other projects, provider secrets and controller state.
    rules = ["(version 1)", "(allow default)", "(deny network*)", "(deny file-read* file-write*)",
             "(deny process-info* (target others))", "(deny signal (target others))",
             '(allow file-read-metadata) (allow file-read* (literal "/") (literal "/opt/homebrew/etc/openssl@4/openssl.cnf"))',
             "(allow file-read* (subpath \"/System\") (subpath \"/usr\") (subpath \"/bin\") (subpath \"/sbin\")"
             " (subpath \"/Library/Apple\") (subpath \"/Library/Developer\") (subpath \"/opt/homebrew/Cellar\")"
             " (subpath \"/opt/homebrew/opt\") (subpath \"/opt/homebrew/bin\") (subpath \"/opt/homebrew/lib\")"
             " (subpath \"/private/var/db/timezone\") (subpath \"/private/var/db/dyld\")"
             " (literal \"/private/etc/hosts\") (literal \"/private/etc/passwd\") (literal \"/private/etc/group\")"
             " (literal \"/private/etc/localtime\") (literal \"/dev/random\") (literal \"/dev/urandom\"))",
             "(allow file-read* file-write* (literal \"/dev/null\") (subpath \"/dev/fd\"))"]
    for paths, operations in ((read, "file-read*"), (writable, "file-read* file-write*")):
        for path in paths:
            resolved = Path(path).resolve(strict=True)
            if not resolved.is_relative_to("/private/tmp") or len(resolved.parts) < 4:
                raise ValueError("Use a dedicated directory in the temporary volume")
            rules.append(f"(allow {operations} (subpath {json.dumps(str(resolved))}))")
    for port in (meter, core):
        if port:
            if type(port) is not int or not 1024 <= port <= 65535 or port == 8085:
                raise ValueError("Invalid client port")
            rules.append(f'(allow network-outbound (remote tcp "localhost:{port}"))')
    if core:
        rules.append(f'(allow network-bind network-inbound (local tcp "localhost:{core}"))')
    return "\n".join(rules)


def box(argv, read, writable, meter=0, core=0):
    native()
    return ["/usr/bin/sandbox-exec", "-p", policy(read, writable, meter, core), *argv]


def environment(home, extra=None):
    temp = home / ".temp"
    temp.mkdir(mode=0o700, exist_ok=True)
    return {"LANG": "en_US.UTF-8", "PATH": PATH, "HOME": str(home), "TMPDIR": str(temp),
            "SHELL": "/bin/sh", "TERM": "dumb", "PYTHONDONTWRITEBYTECODE": "1", **(extra or {})}


def client(adapter, ctx, prompt, new, git):
    env = environment(ctx.home, {**git, **adapter.env(ctx)})
    cmd = box(adapter.command(ctx, prompt, new_session=new), adapter.readable(), [ctx.home, ctx.folder, ctx.cache],
              urlsplit(ctx.base_url).port, ctx.state.get("port", 0))
    return cmd, dict(env=env, cwd=ctx.folder)


def version(adapter, place):
    place.mkdir(parents=True)
    cmd = box([str(adapter.executable()), "--version"], adapter.readable(), [place])
    r = subprocess.run(cmd, cwd=place, env=environment(place), capture_output=True, text=True, timeout=60)
    if r.returncode:
        raise RuntimeError(f"Could not verify version of {adapter.name}")
    return (r.stdout or r.stderr).strip().splitlines()[-1]


def network_proof(home):
    """Exercise both allow and deny with two test listeners. Never connect to a real remote service."""
    native()
    home.mkdir(exist_ok=False, parents=True)
    victim = home.parent / "private-probe"
    victim.write_text("not a key")
    test = """import socket,sys
from pathlib import Path
def allowed(port):
    with socket.socket() as sock:
        sock.settimeout(1)
        return sock.connect_ex(('127.0.0.1',int(port)))==0
if not allowed(sys.argv[1]) or allowed(sys.argv[2]):
    sys.exit(1)
try:
    Path(sys.argv[3]).read_bytes()
except PermissionError:
    sys.exit(0)
sys.exit(2)
"""
    with socket.socket() as left, socket.socket() as right:
        for sock in (left, right):
            sock.bind(("127.0.0.1", 0))
            sock.listen()
        port = left.getsockname()[1]
        cmd = box([PYTHON, "-I", "-B", "-c", test, str(port), str(right.getsockname()[1]), str(victim)],
                  [], [home], port)
        subprocess.run(cmd, env=environment(home), check=True, timeout=10, cwd=home)
    return {"client_meter": True, "other_listener_denied": True, "outside_file_denied": True}


class Loopback:
    """Runtime evidence in the controller. Client processes have separate mandatory OS restrictions."""
    def __init__(self):
        self.count = self.denied = 0
        sys.addaudithook(self.audit)

    def audit(self, event, args):
        if event == "socket.connect":
            if args[1] != ("127.0.0.1", 8085):
                self.denied += 1
                raise PermissionError("Only the local inference endpoint is permitted")
            self.count += 1
