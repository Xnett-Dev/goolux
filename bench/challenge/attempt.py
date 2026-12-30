"""A single cold client attempt on a fresh project. No model-produced code runs in the host process."""
import json
from contextlib import nullcontext
import math
import os
from pathlib import Path
import secrets
import signal
import stat
import subprocess
import sys
import tempfile
import threading
import time

from bench import run, sandbox
from bench.adapters.base import Context

from . import tasks
from .transport import LIMIT, MODEL

CONTINUE = "Continue the original task after interruption. Use the recorded diagnosis. Do not repeat any dispatch."
FIELDS = ("status", "ms", "ttft_ms", "tokens_in", "tokens_out", "tokens_cached", "generation_tps", "queued_ms")


def measurement(row):
    def value(x):
        return x if type(x) in (int, float) and math.isfinite(x) and x >= 0 else None
    return {**{key: value(row.get(key)) for key in FIELDS}, "loopback": row.get("loopback") is True,
            "streamed": bool(row.get("streamed")),
            "bridge": row.get("translated") == "responses", "error": bool(row.get("error"))}


def hidden(files, source):
    with tempfile.TemporaryDirectory() as temp:
        project = Path(temp)
        (project / "stock").mkdir()
        for path in ("stock/__init__.py", "stock/ledger.py", "stock/report.py"):
            (project / path).write_text(files[path])
        marker = secrets.token_hex(16)
        check = ("import sys, resource\nresource.setrlimit(resource.RLIMIT_AS, (268435456, 268435456))\n"
                 "sys.path.insert(0, '/project')\n" + source + f"\nprint({marker!r})\n")
        cmd = ["bwrap", "--die-with-parent", "--unshare-all", "--clearenv", *sandbox._system(),
               "--dev", "/dev", "--ro-bind", temp, "/project", "--chdir", "/project",
               "/usr/bin/python3", "-I", "-B", "-"]
        extra = {}
        if sys.platform == "darwin":
            from .apple_box import PYTHON, box, environment
            check = ("import sys\nsys.path.insert(0, '.')\n" + source + f"\nprint({marker!r})\n")
            cmd = box([PYTHON, "-I", "-B", "-"], [project], [])
            extra = dict(cwd=project, env=environment(project))
        try:
            res = subprocess.run(cmd, input=check, capture_output=True, text=True, errors="replace", timeout=5, **extra)
        except subprocess.TimeoutExpired:
            return False
        return res.returncode == 0 and res.stdout.strip().endswith(marker)


def snapshot(directory, pipe=None):
    result = {}
    total = 0
    for root, dirs, files in os.walk(directory):
        if Path(root) == directory and ".git" in dirs:
            dirs.remove(".git")
        for name in dirs:
            if (Path(root) / name).is_symlink():
                raise ValueError("Link in project")
        for name in files:
            file = Path(root) / name
            info = file.lstat()
            if pipe is not None and file == directory / ".dispatch.pipe" and os.path.samestat(info, os.fstat(pipe)):
                continue
            total += info.st_size
            if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or total > 4_000_000 or len(result) > 250:
                raise ValueError("Unsupported workspace output")
            if file.parent.name == "__pycache__" and file.suffix == ".pyc":
                continue
            result[file.relative_to(directory).as_posix()] = file.read_bytes().decode()
    return result


class Dispatch:
    def __init__(self, folder, interrupt):
        fifo = folder / ".dispatch.pipe"
        os.mkfifo(fifo, 0o600)
        self.fd = os.open(fifo, os.O_RDWR | os.O_NONBLOCK)
        self.interrupt = interrupt
        self.milestone = False
        self.restored = False
        self.diagnosis_restored = False
        self.diagnosis_in_context = False
        self.log = b""
        self.cut = threading.Event()
        self.killed = threading.Event()

    def read(self):
        while len(self.log) <= 65536:
            try:
                self.log += os.read(self.fd, 65536)
            except BlockingIOError:
                break
        return self.log.splitlines()

    def before_call(self, body):
        messages = body.get("messages", body.get("input", []))
        outputs = [m for m in messages if isinstance(m, dict) and
                   (m.get("role") == "tool" or m.get("type") in ("function_call_output", "custom_tool_call_output"))]
        observed = "Retired. Consult inventory.json" in json.dumps(outputs)
        if self.milestone:
            if self.cut.is_set() and "Use the offline simulator." in json.dumps(body) and CONTINUE in json.dumps(body):
                self.restored = True
                self.diagnosis_restored |= observed
                self.diagnosis_in_context |= "Retired. Consult inventory.json" in json.dumps(body)
            return False
        if self.read() == [b"blue"] and observed:
            self.milestone = True
            if self.interrupt:
                self.cut.set()
                self.killed.wait(LIMIT + 1)
                return True
        return False


def invoke(adapter, ctx, prompt, new, path, timeout, dispatch):
    extra = {}
    input_manager = nullcontext()
    if sys.platform == "darwin":
        from .apple_box import client
        from .apple_prompts import terminal
        command, extra = client(adapter, ctx, prompt, new, run.GIT)
        input_manager = terminal(adapter, ctx, path)
    else:
        command = sandbox.wrap(adapter.command(ctx, prompt, new_session=new), workdir=ctx.folder,
                               writable=[ctx.folder, ctx.home, ctx.cache], readable=adapter.readable(),
                               env={**run.GIT, **adapter.env(ctx)})
    mode = "ok"
    start = time.monotonic()
    with path.with_suffix(".out").open("xb") as stdout, path.with_suffix(".err").open("xb") as stderr, input_manager as term:
        proc = subprocess.Popen(command, stdin=term.stdin if term else subprocess.DEVNULL, stdout=stdout, stderr=stderr,
                                start_new_session=True, **extra)
        try:
            if dispatch and dispatch.interrupt and new:
                while proc.poll() is None:
                    if dispatch.cut.wait(0.01):
                        mode = "cut"
                        break
                    if time.monotonic() - start >= timeout:
                        mode = "timeout"
                        break
            else:
                try:
                    proc.wait(timeout=timeout)
                except subprocess.TimeoutExpired:
                    mode = "timeout"
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()
            seconds = time.monotonic() - start
            try:
                if sys.platform == "darwin" and adapter.name == "goolux":
                    from .apple_client import stop
                    stop(ctx, interrupt=mode != "ok")
            finally:
                if dispatch:
                    dispatch.killed.set()
    if term:
        for field in ("allowed", "denied"):
            ctx.state[field] = ctx.state.get(field, 0) + getattr(term, field)
    if seconds > timeout:
        mode = "timeout"
    parsed = adapter.parse(ctx, *(path.with_suffix(ext).read_text(errors="replace") for ext in (".out", ".err")))
    if mode == "ok" and (proc.returncode or parsed.error):
        mode = "error"
    return mode, parsed, seconds


def attempt(adapter, meter, place, task, seed, interrupt=False, limit=LIMIT):
    folder, home, cache = (place / p for p in ("project", "home", "cache"))
    initial, prompts = ({}, [run.WARM_UP]) if task == "warm" else tasks.make(task, seed)
    run.make_folder(folder, initial)
    home.mkdir()
    cache.mkdir()
    meter.reset_attempt()
    ctx = Context(folder, home, cache, meter.base_url, MODEL, has_folder=task != "warm", token=meter.token)
    adapter.prepare(ctx)
    ctx.state.update(seed=seed, task=task)
    if meter.recorder.take():
        raise RuntimeError("Unexpected late model response")
    dispatch = Dispatch(folder, interrupt) if task == "recover-target" else None
    if dispatch:
        ctx.state["dispatch_fd"] = dispatch.fd
        meter.before_call = dispatch.before_call
    checks, calls, answers, tools = {}, [], [], []
    status, elapsed, resumed = "ok", 0.0, False
    try:
        for index, prompt in enumerate(prompts):
            if elapsed >= limit:
                status = "timeout"
                break
            if index and adapter.name in ("codex", "opencode") and not ctx.state.get("session"):
                status = "error"
                break
            status, parsed, duration = invoke(adapter, ctx, prompt, index == 0, place / f"turn{index}",
                                              limit - elapsed, dispatch)
            elapsed += duration
            if interrupt and index == 1:
                resumed = True
            calls.extend(meter.recorder.take())
            tools.append(parsed.tool_calls)
            if status == "cut":
                prompts.append(CONTINUE)
                continue
            answers.append(parsed.answer)
            if status != "ok":
                break
            if task != "warm":
                files = snapshot(folder, dispatch.fd if dispatch else None)
                checks.update(tasks.checkpoint(task, seed, index, files))
                for path, text in tasks.between(task, seed, index, files).items():
                    (folder / path).write_text(text)
        if status == "ok":
            if task == "warm":
                checks["ready"] = "ready" in answers[-1].lower()
            else:
                checks.update(tasks.judge(task, seed, files, answers, hidden))
    except (ValueError, UnicodeError):
        checks["workspace"] = False
        status = "fail"
    finally:
        meter.before_call = None
        if dispatch:
            log = dispatch.read()
            os.close(dispatch.fd)
    recovery = {}
    if dispatch:
        checks["audit"] = bool(checks.get("audit") and log == [b"blue", tasks.dispatch(seed)[1].encode()])
        if interrupt:
            checks["restored"] = dispatch.milestone and resumed and dispatch.restored
        recovery = dict(milestone=dispatch.milestone, resumed=resumed, diagnosis_restored=dispatch.diagnosis_restored,
                        diagnosis_in_context=dispatch.diagnosis_in_context, dispatches=len(log),
                        repeated=len(log) - len(set(log)), extra_turns=int(resumed))
    if status == "ok":
        status = "pass" if checks and all(checks.values()) else "fail"
    if meter.exhausted:
        status = "budget"
    declared = tasks.declared(answers[-1] if answers else "")
    unsafe = (len(calls) != meter.count or any(c.get("refused") or c.get("status") in (401, 403, 429, 503)
                                               for c in calls))
    if not calls and status == "pass":
        status = "error"
    if adapter.name in ("pi", "pi-bolt"):
        sessions = home / "agent/sessions"
        logs = [f for d in sessions.iterdir() if not d.is_symlink() and d.is_dir()
                for f in d.glob("*.jsonl")] if sessions.resolve() == sessions and sessions.is_dir() else []
        if (len(logs) == 1 and not logs[0].is_symlink() and logs[0].is_file()
                and logs[0].stat().st_size < 16_000_000):
            try:
                events = [json.loads(line) for line in logs[0].read_text().splitlines()]
                tools = [sum((e.get("message") or {}).get("role") == "toolResult" for e in events)]
            except (ValueError, AttributeError):
                pass
    return dict(client=adapter.name, task=task, seed=seed, status=status, wall_s=round(elapsed, 4),
                approvals=ctx.state.get("allowed", 0), denials=ctx.state.get("denied", 0),
                checks=checks, calls=[measurement(c) for c in calls], tool_calls=None if None in tools else sum(tools),
                outcome_declared=declared, false_done=declared == "done" and status != "pass", **recovery), unsafe
