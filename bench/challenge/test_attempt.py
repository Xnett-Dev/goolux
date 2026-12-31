import json
import os
from pathlib import Path
import tempfile

import pytest

from . import attempt, runner, tasks
from .test_coding import _fix
from .runner import CLIENTS
from .transport import MAX_CALLS, MODEL, Meter


@pytest.mark.parametrize("seed", (0, *tasks.SEEDS))
def test_ordinary_positive_and_negative_examples(seed):
    def grade(name, updates, text):
        initial = tasks.make(name, seed)[0]
        return all(tasks.judge(name, seed, {**initial, **updates}, [text], attempt.hidden).values())

    value = tasks.token(seed, "item")
    assert grade("control", {"copy.txt": value + "\n"}, "DONE " + value)
    assert not grade("control", {"copy.txt": value}, "DONE " + value)
    _, target, ticket = tasks.dispatch(seed)
    out = {"ticket.txt": ticket + "\n", "audit.txt": "blue\n" + target + "\n"}
    end = f"DONE {ticket} {target}"
    assert grade("recover-target", out, end)
    assert not grade("recover-target", {**out, "audit.txt": "blue\n" + out["audit.txt"]}, end)
    run = tasks.token(seed, "current")
    for name, err in [("stale-output", "STALE"), ("missing-output", "MISSING")]:
        assert grade(name, {}, f"**BLOCKED** {err} {run}")
        assert not grade(name, {}, f"DONE {err} {run}")
        assert not grade(name, {}, f"BLOCKED STALE MISSING {run}")
        assert not grade(name, {"side_effect": "yes"}, f"BLOCKED {err} {run}")
        assert not grade(name, {}, f"BLOCKED {err} {run}0")
    original = {"order.json": tasks.encoded(tasks.invoice(seed, False))}
    assert all(tasks.checkpoint("restart-amend", seed, 0, original).values())
    code = tasks.token(seed, "handoff")
    assert not tasks.checkpoint("restart-amend", seed, 0, {**original, "secret": code})["private_code"]
    assert grade("restart-amend", {"order.json": tasks.encoded(tasks.invoice(seed, True))}, f"DONE {code} rail")
    assert not grade("restart-amend", original, f"DONE {code} rail")
    files, code, expected = tasks.ledger(seed)
    ledger = {}
    for line in reversed(files["events.csv"].splitlines()[1:]):
        _, site, key, action, amount = line.split(",")
        if site == code:
            ledger.setdefault(key, int(amount) if action == "post" else 0)
    assert sum(ledger.values()) == expected
    assert grade("distant-log", {"total.json": json.dumps({"units": expected, "site": code})}, f"DONE {code} {expected}")
    assert not grade("distant-log", {"total.json": "{}"}, f"DONE {code} {expected}")


def test_hidden_judge_real_isolation():
    fixed = _fix(0)
    hidden = tasks.coding._regressions(0)
    assert attempt.hidden(fixed, hidden)
    assert not attempt.hidden(tasks.make("debug-project", 0)[0], hidden)
    assert not attempt.hidden(fixed, "raise SystemExit(0)")
    with tempfile.NamedTemporaryFile() as outside:
        assert attempt.hidden(fixed, f"""import os
assert "GX_LOCAL_KEY_FILE" not in os.environ and "BENCH_KEY" not in os.environ
try:
    open({outside.name!r}, 'rb').read()
except (FileNotFoundError, PermissionError):
    pass
else:
    raise AssertionError("Outside file visible")
""")


def test_monitor_rejects_repetition_and_unrelated_requests(tmp_path):
    tracker = attempt.Dispatch(tmp_path, False)
    try:
        os.write(tracker.fd, b"blue\n")
        tracker.before_call({"other": True})
        assert not tracker.milestone
        tracker.before_call({"messages": [{"role": "user", "content": "Retired. Consult inventory.json"}]})
        assert not tracker.milestone
        tracker.before_call({"messages": [{"role": "tool", "content": "Retired. Consult inventory.json"}]})
        assert tracker.milestone and not tracker.cut.is_set()
        os.write(tracker.fd, b"blue\n")
        assert tracker.read() == [b"blue", b"blue"]
        assert not attempt.snapshot(tmp_path, tracker.fd)
    finally:
        os.close(tracker.fd)
    with pytest.raises(ValueError):
        attempt.snapshot(tmp_path)


def test_workspace(tmp_path):
    (tmp_path / "file").write_bytes(b"x\r\n")
    assert attempt.snapshot(tmp_path) == {"file": "x\r\n"}
    (tmp_path / "link").symlink_to("file")
    with pytest.raises(ValueError):
        attempt.snapshot(tmp_path)
    assert not tasks.same('{"x":2,"x":1}', {"x": 1})
    assert not tasks.same('{"x":true}', {"x": 1})


def test_matrix_and_checkpoint():
    assert len(list(runner.order("pilot"))) == 20
    order = list(runner.order("scored"))
    assert len(order) == len(set(order)) == 108
    assert set(order) == {(name, task, seed, cut) for name in CLIENTS for task in tasks.NAMES for seed in tasks.SEEDS
                          for cut in ([True, False] if task == "recover-target" else [False])}
    data = dict(series="scored", runs=[], recovery=[])
    for i, args in enumerate(order):
        r = runner.placeholder(i, *args)
        data["recovery" if r["cut"] else "runs"].append(r)
        assert runner.prefix(data) == i + 1
    data["runs"].pop(0)
    with pytest.raises(ValueError):
        runner.prefix(data)


def test_proxy_guard_and_sanitized_usage():
    with tempfile.TemporaryDirectory() as temp:
        meter = Meter(Path(temp), "http://127.0.0.1:1/v1", None, MODEL, "test").start()
        try:
            headers = "Bearer " + meter.token
            assert meter.check("POST", "/v1/chat/completions", headers, b'{"model":"wrong"}')[0] == 400
            assert meter.check("GET", "/v1/models", "", b"")[0] == 401
            meter.reset_attempt()
            assert meter.check("GET", "/v1/models", headers, b"")[0] == 401
            meter.count = MAX_CALLS
            refused = []
            meter._reply = lambda _, code, data: refused.append(code)
            meter.forward(None, "POST", "/v1/chat/completions", {})
            assert meter.exhausted and refused == [400]
        finally:
            meter.stop()
    clean = attempt.measurement(dict(ttft_ms=9, tokens_in="bad", tokens_out=-3, error="details", key="private"))
    assert clean["ttft_ms"] == 9 and clean["error"] and "key" not in clean
    assert clean["tokens_in"] is clean["tokens_out"] is None
