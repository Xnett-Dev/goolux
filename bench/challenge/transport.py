"""Reuse the public adapters and Responses translation, enforcing a single route and budget."""
import contextlib
import json
from pathlib import Path
import secrets
import socketserver
import sys
import threading
from unittest.mock import patch

from bench import sandbox
from bench.adapters import ADAPTERS
from bench.adapters.pibolt import PiBolt
from bench.extended import TrialRecorder
from bench.proxy import Proxy

MODEL = "qwen4-35b-a3b-ud-iq4xs"
PARAMS = dict(temperature=0, top_p=1, top_k=0, min_p=0, repeat_penalty=1, seed=414, max_tokens=8192)
LIMIT = 120
MAX_CALLS = 16


class Pi(PiBolt):
    name = "pi"

    def executable(self):
        return self.tools / self.name / "node_modules" / ".bin" / "pi"


class AppleBolt(PiBolt):
    def executable(self):
        return self.tools / self.name / "pi"


class AppleOpenCode(ADAPTERS["opencode"]):
    def executable(self):
        return self.tools / self.name / "node_modules/opencode-darwin-arm64/bin/opencode"


CLIENTS = {"goolux": ADAPTERS["goolux"], "pi": Pi, "pi-bolt": PiBolt, "codex": ADAPTERS["codex"],
           "opencode": ADAPTERS["opencode"]}
if sys.platform == "darwin":
    from .apple_client import AppleGoolux
    CLIENTS.update({"goolux": AppleGoolux, "pi-bolt": AppleBolt, "opencode": AppleOpenCode})


class Meter(Proxy):
    def __init__(self, folder, upstream, key, route, correlation):
        super().__init__(upstream, key, MODEL, timeout=LIMIT, patience=0)
        self.route, self.correlation = route, correlation
        self.number = 0
        self.recorder = TrialRecorder()
        self.reset_attempt()
        if sys.platform == "darwin":
            return
        self.path = folder / "meter.sock"
        handler = self.server.RequestHandlerClass
        self.server.server_close()
        self.server = socketserver.ThreadingUnixStreamServer(str(self.path), handler)
        self.server.daemon_threads = True
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.recorder = TrialRecorder()
        self.reset_attempt()

    @property
    def base_url(self):
        if sys.platform == "darwin":
            return super().base_url
        return "http://127.0.0.1:18181/v1"

    def reset_attempt(self):
        self.token = secrets.token_urlsafe(24)
        self.count = 0
        self.exhausted = False
        self.before_call = None

    def stop(self):
        super().stop()
        self.server.server_close()
        if hasattr(self, "path"):
            self.path.unlink(missing_ok=True)

    def forward(self, handler, method, path, data, queued_ms=0):
        if method == "GET":
            return self._reply(handler, 200, {"object": "list", "data": [{"object": "model", "id": MODEL}]})
        if self.before_call and self.before_call(data):
            handler.close_connection = True
            return
        if self.count >= MAX_CALLS:
            self.exhausted = True
            return self._reply(handler, 400, {"error": {"message": "Attempt request limit reached."}})
        self.count += 1
        return super().forward(handler, method, path, data, queued_ms)

    @contextlib.contextmanager
    def _open(self, method, url, row, **request):
        if method != "POST" or url != self.upstream + "/chat/completions":
            raise ValueError("Unapproved endpoint")
        obj = request.pop("json", None)
        if obj is None:
            obj = json.loads(request.pop("content"))
        if obj["model"] != MODEL:
            raise ValueError("Unexpected model")
        for key in ("max_output_tokens", "max_completion_tokens", "n_predict", "frequency_penalty",
                    "presence_penalty", "reasoning_effort", "chat_template_kwargs", "extra_body"):
            obj.pop(key, None)
        obj.update(PARAMS, model=self.route)
        self.number += 1
        request["headers"]["X-Correlation-Id"] = f"{self.correlation}.{self.number}"
        with super()._open(method, url, row, json=obj, **request) as answer:
            stream = answer.extensions.get("network_stream")
            if stream:
                row["loopback"] = stream.get_extra_info("server_addr") == ("127.0.0.1", 8085)
            yield answer


@contextlib.contextmanager
def isolated(meter=None):
    """Run both version queries and the measured CLI in a private net namespace."""
    if sys.platform == "darwin":
        yield
        return
    original = sandbox.wrap

    def offline(command, **kwargs):
        relay = Path(__file__).with_name("relay.py").resolve()
        aliases = {}
        if meter:
            aliases = {str(p): "/work/" + p.name for p in kwargs["writable"]}
            def rename(value):
                for path, alias in aliases.items():
                    value = value.replace(path, alias)
                return value
            command = [rename(arg) for arg in command]
            kwargs["env"] = {key: rename(val) for key, val in kwargs["env"].items()}
            kwargs["workdir"] = Path(aliases[str(kwargs["workdir"])])
            command = ["/usr/bin/python3", "-I", "-B", "/run/relay.py", *command]
        argv = original(command, **kwargs)
        argv.insert(1, "--unshare-net")
        if meter:
            for i, option in enumerate(argv[:-2]):
                if option == "--bind" and argv[i + 1] in aliases:
                    argv[i + 2] = aliases[argv[i + 1]]
            pos = argv.index("--clearenv")
            argv[pos:pos] = ["--ro-bind", str(meter.path), "/run/measure", "--ro-bind", str(relay), "/run/relay.py"]
        return argv

    with patch.object(sandbox, "wrap", offline):
        yield
