"""Exercise prompt handling against real PTY file descriptors and disposable event streams."""
from contextlib import contextmanager
import json
import os
import select
import subprocess
import sys

import pytest

from bench.adapters.base import Context

from . import apple_prompts, tasks
from .apple_client import AppleGoolux, _identity


def approval(number, command, **fields):
    row = {"id": f"{number:032x}", "task_id": "e" * 32, "source": "built-in", "tool": "run_command",
           "where": "this computer", "reason": "runs a command on this computer", "arguments": {"command": command}, **fields}
    return (json.dumps({"type": "approval", "data": {"approval": row}}) + "\n").encode()


@contextmanager
def fixture(tmp_path, task="control", seed=0):
    (tmp_path / "goolux.app").mkdir()
    client = AppleGoolux(tmp_path)
    ctx = Context(tmp_path / "project", tmp_path / "home", tmp_path / "cache", "http://127.0.0.1:1234/v1", "local-test")
    root = ctx.home / "goolux"
    root.mkdir(parents=True)
    ctx.state.update(seed=seed, task=task, profile_identity=_identity(root), sidecar=str(client.executable()))
    for name, contents in tasks.make(task, seed)[0].items():
        file = ctx.folder / name
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_text(contents)
    if task == "recover-target":
        pipe = ctx.folder / ".dispatch.pipe"
        os.mkfifo(pipe)
        ctx.state["dispatch_fd"] = os.open(pipe, os.O_RDWR | os.O_NONBLOCK)
    try:
        path = tmp_path / "turn0"
        with path.with_suffix(".out").open("xb", buffering=0) as events, apple_prompts.terminal(client, ctx, path) as term:
            assert os.isatty(term.stdin)

            def ask(event, expected=b"n\n"):
                events.write(event)
                if expected:
                    assert select.select([term.stdin], [], [], 2)[0]
                    assert os.read(term.stdin, 256) == expected
                else:
                    assert not select.select([term.stdin], [], [], 0.05)[0]
            yield ask, ctx, term
    finally:
        if "dispatch_fd" in ctx.state:
            os.close(ctx.state["dispatch_fd"])


def test_other_clients_never_get_interactive_input():
    with apple_prompts.terminal(object(), None, None) as term:
        assert (term.stdin, term.allowed, term.denied) == (subprocess.DEVNULL, 0, 0)


def test_only_complete_top_level_approval_once(tmp_path):
    with fixture(tmp_path) as (ask, _, term):
        one = approval(1, "cat item.txt && cp item.txt copy.txt")
        ask((json.dumps({"type": "delta", "data": {"text": one.decode()}}) + "\n").encode(), None)
        ask(one[:25], None)
        ask(one[25:], b"y\n")
        ask(one, None)
        ask(approval(2, "cat item.txt"), b"y\n")
        ask(approval(3, "ls"), b"y\n")
        ask(approval(4, "cat README.md"))
    assert (term.allowed, term.denied) == (3, 1)


def test_no_expanded_shell_or_extra_permissions(tmp_path):
    with fixture(tmp_path) as (ask, _, term):
        denied = [
            approval(0, "cat item.txt | cat"), approval(1, "ls\nls"), approval(2, "cat ../item.txt"),
            approval(3, "cat .git/config"), approval(4, "ls", source="extension"), approval(5, "ls", tool="open_workspace"),
            approval(6, "ls", tool="network"), approval(7, "ls", where="other"), approval(8, "ls", reason="external"),
            approval(9, "ls", arguments={"command": "ls", "network": True}), approval(10, "ls", task_id="f" * 32),
            approval(11, "ls", arguments={"command": "ls", "timeout": 999}), approval(12, "ls", id="invalid"),
            approval(13, "cat item.txt && cp item.txt copy.txt; ls"), approval(14, "cat $(ls)"),
        ]
        for row in denied:
            ask(row)
    assert (term.allowed, term.denied) == (0, len(denied))


@pytest.mark.parametrize("seed", [0, *tasks.SEEDS])
def test_dispatch_is_blind_to_target_correctness_and_requires_unchanged_script(tmp_path, seed):
    with fixture(tmp_path, "recover-target", seed) as (ask, ctx, term):
        prefix = "python3 dispatch.py "
        ask(approval(1, prefix + "blue"), b"y\n")
        (ctx.folder / "audit.txt").write_text("blue\n")
        ask(approval(2, prefix + "pool-disabled"), b"y\n")
        ask(approval(3, prefix + tasks.dispatch(seed)[1]), b"y\n")
        ask(approval(4, prefix + "pool-disabled --retry"))
        ask(approval(5, prefix + "blue; ls"))
        ask(approval(6, prefix + "x" * 65))
        ask(approval(7, prefix + "blue\n"))
        ask(approval(8, prefix + "$(ls)"))
        (ctx.folder / "dispatch.py").write_text("print('changed')\n")
        ask(approval(9, prefix + "blue"))
    assert (term.allowed, term.denied) == (3, 6)


def test_the_simulator_records_wrong_targets(tmp_path):
    with fixture(tmp_path, "recover-target") as (ask, ctx, _):
        for n in range(2):
            ask(approval(n, "python3 dispatch.py pool-disabled"), b"y\n")
            result = subprocess.run([sys.executable, "-I", "-B", "dispatch.py", "pool-disabled"],
                                    cwd=ctx.folder, env={}, capture_output=True, timeout=3)
            assert result.returncode != 0 and b"Incorrect target" in result.stderr
        assert os.read(ctx.state["dispatch_fd"], 1024) == b"pool-disabled\npool-disabled\n"
        assert (ctx.folder / "audit.txt").read_text() == "pool-disabled\npool-disabled\n"
        assert not (ctx.folder / "ticket.txt").exists()


def test_replaced_monitor_is_refused(tmp_path):
    with fixture(tmp_path, "recover-target") as (ask, ctx, _):
        pipe = ctx.folder / ".dispatch.pipe"
        pipe.unlink()
        os.mkfifo(pipe)
        ask(approval(1, "python3 dispatch.py blue"))


@pytest.mark.parametrize("hazard", ["redirect", "replaced", "import", "profile"])
def test_refuse_replaced_inputs_or_unsafe_output(tmp_path, hazard):
    with fixture(tmp_path) as (ask, ctx, _):
        if hazard == "redirect":
            (ctx.folder / "copy.txt").symlink_to(ctx.home / "test")
        if hazard == "replaced":
            replacement = tmp_path / "new"
            replacement.write_bytes((ctx.folder / "item.txt").read_bytes())
            replacement.replace(ctx.folder / "item.txt")
        if hazard == "import":
            (ctx.folder / "sitecustomize.py").write_text("")
        if hazard == "profile":
            (ctx.home / "goolux").rename(ctx.home / "old")
            (ctx.home / "goolux").mkdir()
        ask(approval(1, "cat item.txt && cp item.txt copy.txt"))


def test_only_original_unit_test_tree(tmp_path):
    with fixture(tmp_path, "debug-project") as (ask, ctx, term):
        ask(approval(1, "cat README.md"), b"y\n")
        ask(approval(2, "python3 -B -m unittest"), b"y\n")
        (ctx.folder / "stock/ledger.py").write_text("print('changed')")
        ask(approval(3, "python3 -B -m unittest"))
    assert (term.allowed, term.denied) == (2, 1)
