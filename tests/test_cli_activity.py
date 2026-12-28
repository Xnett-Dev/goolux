"""The single-question CLI never mixes transient activity into an answer, stream or prompt."""
import io
import json
import sys
import threading

import pytest

from xnloom.cli import activity, main


class Terminal(io.StringIO):
    encoding = "utf-8"

    def isatty(self):
        return True


def terminal(monkeypatch):
    for key in ("CI", "GOOLUX_QUIET", "XNLOOM_QUIET", "GOOLUX_REDUCE_MOTION", "XNLOOM_REDUCE_MOTION", "NO_COLOR", "GOOLUX_LOOMI"):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("XNLOOM_LOOMI", "{}")
    monkeypatch.setenv("TERM", "xterm")
    monkeypatch.setenv("LC_ALL", "C.UTF-8")
    monkeypatch.setattr(activity, "_terminal", lambda: (80, 24))
    for name in ("stdin", "stdout", "stderr"):
        monkeypatch.setattr(sys, name, Terminal())
    return sys.stdout, sys.stderr


def _event(event_type, **data):
    return {"type": event_type, "data": data}


class Script:
    def __init__(self, rows):
        self.rows = rows
        self.answers = []

    def events(self, task):
        return iter(self.rows)

    def call(self, method, path, data):
        self.answers.append(data["decision"])


@pytest.mark.parametrize("mode", ["CI", "GOOLUX_QUIET", "stdin", "stdout", "stderr", "narrow", "minimal", "hidden", "dumb"])
def test_no_decoration_for_automation_redirection_or_disabled_settings(monkeypatch, mode):
    terminal(monkeypatch)
    if mode in ("stdin", "stdout", "stderr"):
        monkeypatch.setattr(sys, mode, io.StringIO())
    elif mode == "narrow":
        monkeypatch.setattr(activity, "_terminal", lambda: (30, 5))
    elif mode in ("minimal", "hidden"):
        monkeypatch.setenv("GOOLUX_LOOMI", '{"mode":"minimal"}' if mode == "minimal" else '{"show":false}')
    elif mode == "dumb":
        monkeypatch.setenv("TERM", "dumb")
    else:
        monkeypatch.setenv(mode, "1")
    monkeypatch.setattr(activity._Display, "show", lambda *args: pytest.fail("activity cannot start here"))
    stream = Script([_event("model_call"), _event("delta", kind="text", text="answer"), _event("finished", status="completed")])
    assert main._follow(stream, "task") == 0
    assert sys.stdout.getvalue() == "answer\n" and sys.stderr.getvalue() == ""


@pytest.mark.parametrize("isatty", [True, False])
def test_json_with_an_approval_keeps_stdout_as_json_lines(monkeypatch, isatty):
    terminal(monkeypatch)
    monkeypatch.setattr(sys, "stdin", Terminal("n\n") if isatty else io.StringIO())
    approval = {"id": "a", "tool": "write_file", "reason": "changes a file", "where": "here", "arguments": {}}
    stream = Script([_event("approval", approval=approval), _event("finished", status="failed", reason="refused")])
    assert main._follow(stream, "task", as_json=True) == 1
    assert stream.answers == ["deny"]
    assert [json.loads(line) for line in sys.stdout.getvalue().splitlines()] == stream.rows
    assert "\033" not in sys.stderr.getvalue()
    if not isatty:
        assert sys.stderr.getvalue() == ""


@pytest.mark.parametrize("stop", [None, KeyboardInterrupt, RuntimeError])
def test_activity_is_erased_on_answer_error_and_ctrl_c(monkeypatch, stop):
    out, err = terminal(monkeypatch)
    drawn = threading.Event()
    seen = []
    monkeypatch.setenv("NO_COLOR", "1")
    monkeypatch.setenv("GOOLUX_LOOMI", '{"charset":"ascii","size":"small"}')
    monkeypatch.setenv("XNLOOM_LOOMI", '{"mode":"minimal"}')
    write = err.write

    def record(s):
        seen.append(s)
        write(s)
        if len(seen) == 2:
            drawn.set()
        return len(s)

    monkeypatch.setattr(err, "write", record)

    def events():
        yield _event("model_call")
        assert drawn.wait(4)
        if stop:
            raise stop()
        yield {"type": "delta", "data": {"kind": "text", "text": "answer"}}
        assert seen[-1] == "\r\033[2K\r"
        yield _event("finished", status="completed")

    if stop:
        with pytest.raises(stop):
            main._follow(Script(events()), "task")
    else:
        assert main._follow(Script(events()), "task") == 0
    assert "Thinking..." in seen[0] and seen[0] != seen[1]
    assert seen[-1] == "\r\033[2K\r"
    assert err.getvalue().isascii() and "\033[38" not in err.getvalue()
    assert out.getvalue() == ("" if stop else "answer\n")


def test_reduced_motion_and_legacy_preferences(monkeypatch):
    terminal(monkeypatch)
    monkeypatch.setenv("XNLOOM_REDUCE_MOTION", "1")
    spec, frames = activity._assets()
    display = activity._Display(spec["settings"], "compact")
    assert not display.motion
    monkeypatch.setenv("GOOLUX_REDUCE_MOTION", "0")
    assert activity._Display(spec["settings"], "compact").motion
    for art in frames["compact"].values():
        for i, frame in enumerate(art["frames"]):
            assert activity._rows(art, i, False, False) == frame["mono"]
            assert activity._rows(art, i, True, False) == frame["ascii"]
            assert any("\033[38;2" in row for row in activity._rows(art, i, False, True))


def test_one_clock_follows_a_failed_check_and_recovery_and_stops_before_streaming(monkeypatch):
    out, err = terminal(monkeypatch)
    monkeypatch.setenv("GOOLUX_REDUCE_MOTION", "1")
    monkeypatch.setenv("NO_COLOR", "1")
    drawn = threading.Event()
    clocks = set()
    write = err.write

    def record(s):
        write(s)
        if "..." in s:
            clocks.add(threading.current_thread())
            drawn.set()
        return len(s)

    monkeypatch.setattr(err, "write", record)

    def events():
        yield _event("tool_started", id=1, tool="run_command", arguments={"command": "pytest"}, check="tests")
        assert drawn.wait(4)
        drawn.clear()
        yield _event("tool_finished", id=1, tool="run_command", status="failed", output="1 failed")
        yield _event("model_call")
        assert drawn.wait(4)
        yield _event("delta", kind="text", text="One test failed.")
        yield _event("finished", status="failed")

    assert main._follow(Script(events()), "t") == 1
    assert "failed: 1 failed" in out.getvalue()
    assert "One test failed." in out.getvalue() and "Retrying..." not in out.getvalue()
    assert err.getvalue().count("Checking the result...") == 1
    assert err.getvalue().count("Retrying...") == 1
    assert len(clocks) == 1 and not clocks.pop().is_alive()


def test_json_startup_error_is_plain_even_at_an_interactive_terminal(monkeypatch):
    out, err = terminal(monkeypatch)
    monkeypatch.delenv("NO_COLOR", raising=False)

    def unavailable(profile):
        raise main.HarnessError("simulated")

    monkeypatch.setattr(main, "Client", unavailable)
    assert main.main(["chat", "--json", "test"]) == 1
    assert out.getvalue() == ""
    assert err.getvalue() == "goolux: simulated\n"
