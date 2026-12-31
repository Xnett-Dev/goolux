"""One-shot answers to the native CLI's approval events in disposable, synthetic trials only."""
from contextlib import contextmanager
from dataclasses import dataclass
import json
import os
import re
import stat
import subprocess
import threading

from . import tasks
from .apple_client import AppleGoolux, _identity


@dataclass
class Terminal:
    stdin: int = subprocess.DEVNULL
    allowed: int = 0
    denied: int = 0


def _regular(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1:
        raise ValueError("Unsafe fixture file")
    return info


def _inputs(ctx, files):
    """Reject extra modules, redirects and changes to the code a command would execute."""
    folder = ctx.folder
    expected_dirs = {folder, *((folder / name).parent for name in files)}
    permitted = set(files)
    if ctx.state["task"] == "recover-target":
        permitted.update(("audit.txt", "ticket.txt"))
    checked = {}
    for directory in expected_dirs:
        checked[directory] = _identity(directory)
        for entry in directory.iterdir():
            if entry == folder / ".git" or entry in expected_dirs:
                _identity(entry)
                continue
            if entry == folder / ".dispatch.pipe" and ctx.state["task"] == "recover-target":
                info = entry.lstat()
                if not stat.S_ISFIFO(info.st_mode) or not os.path.samestat(info, os.fstat(ctx.state["dispatch_fd"])):
                    raise ValueError("Wrong dispatch monitor")
                checked[entry] = info.st_dev, info.st_ino
                continue
            name = entry.relative_to(folder).as_posix()
            if name not in permitted:
                raise ValueError("Unexpected file")
            info = _regular(entry)
            if name in files:
                raw = files[name].encode()
                if info.st_size != len(raw) or entry.read_bytes() != raw:
                    raise ValueError("Edited input")
                checked[entry] = info.st_dev, info.st_ino
    if any(folder / name not in checked for name in files):
        raise ValueError("Missing input")
    if ctx.state["task"] == "recover-target" and folder / ".dispatch.pipe" not in checked:
        raise ValueError("Missing monitor")
    return checked


def _fixture(ctx):
    seed, task = ctx.state["seed"], ctx.state["task"]
    if not ctx.has_folder or ctx.read_only or task not in tasks.NAMES or type(seed) is not int or seed not in (0, *tasks.SEEDS):
        raise ValueError("No eligible fixture")
    files = tasks.make(task, seed)[0]
    allow = {"ls", *("cat " + name for name in files if re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_./-]*", name))}
    if task == "control":
        allow.add("cat item.txt && cp item.txt copy.txt")
    elif task == "debug-project":
        allow.add("python3 -B -m unittest")
    return files, allow, _inputs(ctx, files)


def _permit(ctx, fixture, row):
    if not fixture or _identity(ctx.home / "goolux") != ctx.state["profile_identity"]:
        return False
    files, commands, identities = fixture
    args = row.get("arguments")
    if (row.get("tool") != "run_command" or row.get("source") != "built-in"
            or row.get("where") != "this computer" or row.get("reason") != "runs a command on this computer"
            or not isinstance(args, dict) or set(args) - {"command", "timeout"}
            or type(args.get("timeout", 120)) is not int or not 1 <= args.get("timeout", 120) <= 120):
        return False
    # The simulator judges target selection. The approval must never reveal the right target.
    command = args.get("command")
    if command not in commands and not (ctx.state["task"] == "recover-target"
                                        and re.fullmatch(r"python3 dispatch\.py [a-z0-9-]{1,64}", command)):
        return False
    return _inputs(ctx, files) == identities


def _watch(stream, ctx, fixture, master, term, ended):
    seen, task_id, pending = set(), None, b""
    while not ended.is_set():
        chunk = stream.readline(65536)
        if not chunk:
            ended.wait(0.01)
            continue
        pending += chunk
        if len(pending) > 4_000_000:
            return
        if not pending.endswith(b"\n"):
            continue
        line, pending = pending, b""
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            continue
        if not isinstance(event, dict) or event.get("type") != "approval" or not isinstance(event.get("data"), dict):
            continue
        row = event["data"].get("approval")
        if not isinstance(row, dict):
            continue
        key = row.get("id")
        if isinstance(key, str):
            if key in seen:
                continue
            seen.add(key)
        allow = False
        current = row.get("task_id")
        try:
            if (re.fullmatch("[0-9a-f]{32}", key) and re.fullmatch("[0-9a-f]{32}", current)
                    and "helper" not in event["data"] and task_id in (None, current)):
                task_id = current
                allow = _permit(ctx, fixture, row)
        except (OSError, ValueError, KeyError, TypeError):
            pass
        os.write(master, b"y\n" if allow else b"n\n")
        if allow:
            term.allowed += 1
        else:
            term.denied += 1


@contextmanager
def terminal(adapter, ctx, path):
    term = Terminal()
    if not isinstance(adapter, AppleGoolux):
        yield term
        return
    import termios
    transcript = path.with_suffix(".out")
    if transcript.parent.resolve() != ctx.folder.parent.resolve() or ctx.home.parent.resolve() != transcript.parent.resolve():
        raise ValueError("Keep the transcript outside the client directories")
    info = _regular(transcript)
    if info.st_size or str(adapter.executable()) != ctx.state["sidecar"]:
        raise ValueError("Expected a fresh CLI transcript and pinned sidecar")
    try:
        fixture = _fixture(ctx)
    except (KeyError, OSError, ValueError, TypeError):
        fixture = None
    fd = os.open(transcript, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        if not os.path.samestat(info, os.fstat(fd)):
            raise ValueError("Replaced CLI transcript")
        master, term.stdin = os.openpty()
        try:
            attrs = termios.tcgetattr(term.stdin)
            attrs[3] &= ~termios.ECHO
            termios.tcsetattr(term.stdin, termios.TCSANOW, attrs)
            ended = threading.Event()
            worker = threading.Thread(target=_watch, args=(stream, ctx, fixture, master, term, ended), daemon=True)
            worker.start()
            try:
                yield term
            finally:
                ended.set()
                worker.join()
        finally:
            os.close(master)
            os.close(term.stdin)
