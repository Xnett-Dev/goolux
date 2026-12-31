"""Preflight with a scripted loopback provider. There is no model inference or score here."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import tempfile
import threading

from . import tasks
from .attempt import attempt
from .transport import CLIENTS, MODEL, PARAMS, Meter, isolated


class Script(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        obj = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if (self.path != "/v1/chat/completions" or obj["model"] != "test/" + MODEL or
                any(obj.get(k) != v for k, v in PARAMS.items()) or
                not self.headers["X-Correlation-Id"].startswith("synthetic.")):
            return self.send_error(400)
        tools = {t["function"]["name"]: t["function"] for t in obj.get("tools", [])}
        server = self.server
        name = next((n for n in ("shell", "exec_command", "run_command", "bash", "shell_command", "terminal")
                     if n in tools), None)
        value = tasks.token(0, "item")
        _, target, proof = tasks.dispatch(0)
        text = f"DONE {value}" if server.task == "control" else f"DONE {target} {proof}"
        answer = {"role": "assistant", "content": text}
        if tools:
            server.names.update(tools)
        if name and server.commands:
            cmd = server.commands.pop(0)
            props = tools[name].get("parameters", {}).get("properties", {})
            args = {"cmd" if "cmd" in props else "command": cmd}
            if props.get("command", {}).get("type") == "array":
                args["command"] = ["sh", "-c", cmd]
            if "description" in props:
                args["description"] = "Run synthetic project check"
            answer = {"role": "assistant", "tool_calls": [
                {"index": 0, "type": "function", "id": "call_probe" + str(len(server.commands)),
                 "function": {"name": name, "arguments": json.dumps(args)}}]}
        stop = "tool_calls" if "tool_calls" in answer else "stop"
        base = dict(id="probe", model=MODEL, created=1234567890)
        if obj.get("stream"):
            chunks = [dict(base, object="chat.completion.chunk", choices=[
                {"index": 0, "delta": delta, "finish_reason": reason}])
                for delta, reason in [(answer, None), ({}, stop)]]
            body = ("".join(f"data: {json.dumps(chunk)}\n\n" for chunk in chunks) + "data: [DONE]\n\n").encode()
            content = "text/event-stream"
        else:
            body = json.dumps(dict(base, object="chat.completion", choices=[
                {"index": 0, "message": answer, "finish_reason": stop}])).encode()
            content = "application/json"
        self.send_response(200)
        self.send_header("Content-Type", content)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tools", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--clients", nargs="+", default=list(CLIENTS), choices=CLIENTS)
    arm = parser.add_mutually_exclusive_group()
    arm.add_argument("--interrupt", action="store_true")
    arm.add_argument("--continuous", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    root = args.out.resolve()
    root.mkdir(parents=True, exist_ok=False)
    with ThreadingHTTPServer(("127.0.0.1", 0), Script) as server, tempfile.TemporaryDirectory() as temp:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        meter = Meter(Path(temp), f"http://127.0.0.1:{server.server_port}/v1", None,
                      "test/" + MODEL, "synthetic").start()
        server.task = "recover-target" if args.interrupt or args.continuous else "control"
        results = []
        try:
            with isolated(meter):
                for name in args.clients:
                    server.names = set()
                    server.commands = (["python3 dispatch.py blue", "python3 dispatch.py " + tasks.dispatch(0)[1]]
                                       if server.task == "recover-target" else ["cat item.txt && cp item.txt copy.txt"])
                    row, unsafe = attempt(CLIENTS[name](args.tools.resolve()), meter, root / name, server.task, 0,
                                          args.interrupt, 45)
                    results.append(row)
                    print(name, row["status"], row["checks"], row["wall_s"], len(row["calls"]), unsafe,
                          sorted(server.names)[:24] if row["status"] != "pass" else "", flush=True)
            (root / "smoke.json").write_text(json.dumps({"scripted": True, "runs": results}, indent=1))
        finally:
            meter.stop()
            server.shutdown()


if __name__ == "__main__":
    main()
