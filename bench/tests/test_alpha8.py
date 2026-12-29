import json
from xml.etree import ElementTree

import pytest

from bench import alpha8


def observations():
    return [dict(harness=h, case=c, run=n, status="pass", wall_s=n, failed_calls=0,
                 calls=[dict(tokens_in=5, tokens_out=2, tokens_cached=None, ttft_ms=None, generation_tps=8)])
            for h in alpha8.LABELS for c in alpha8.CASES for n in (1, 2, 3)]


def test_missing_telemetry_and_timeout_are_visible():
    rows = observations()
    rows[0].update(status="timeout", wall_s=90, failed_calls=1, calls=[])
    data = alpha8.summary(rows)["goolux"]
    assert (data["passed"], data["timeout"], data["wall_s"], data["max_s"]) == (17, 1, 125, 90)
    assert data["tokens_in"] is None and data["ttft_ms"] is None
    assert alpha8.summary(rows)["codex"]["tokens_cached"] is None
    assert alpha8.summary(rows)["codex"]["tokens_in"] == 90
    for graphic in alpha8.render(rows).values():
        assert "n/a" in graphic or "17/18" in graphic
        ElementTree.fromstring(graphic)


def test_refuse_unbalanced_or_duplicate_series():
    rows = observations()
    with pytest.raises(ValueError):
        alpha8.validate(rows[:-1])
    with pytest.raises(ValueError):
        alpha8.validate(rows[:-1] + [rows[0]])


def test_export_restricts_fields_and_types(tmp_path):
    row = dict(harness="goolux", case="arithmetic", run=1, status="pass", wall_seconds=1,
               busy_seconds=0, failed_model_calls=0, tool_calls=0, model_calls=1,
               turns=[{"answer": "discard this", "error": ""}])
    results = dict(finished_at="done", repeat=3, timeout=90, runs=[row])
    (tmp_path / "results.json").write_text(json.dumps(results))
    folder = tmp_path / "logs/goolux"
    folder.mkdir(parents=True)
    path = folder / "arithmetic-1.calls.jsonl"
    call = dict(path="/v1/chat/completions", status=200, message="discard this", tokens_in=20)
    path.write_text(json.dumps(call))
    assert "discard this" not in json.dumps(alpha8.export(tmp_path))
    path.write_text(json.dumps(dict(call, tokens_in="discard this")))
    with pytest.raises(ValueError):
        alpha8.export(tmp_path)


def test_curve_keeps_failures_and_deadline_in_denominator():
    rows = observations()
    rows[0].update(status="timeout", wall_s=90.5)
    rows[1].update(status="fail", wall_s=0.01)
    rows[2].update(status="pass", wall_s=90.0)
    points = alpha8.completion_curve(rows)["goolux"]
    assert points[0] == (0, 0)
    assert points[1] == (1, 1)
    assert points[-2:] == [(90.0, 16), (90, 16)]
    assert "16/18" in alpha8.completion_svg(rows)
    assert alpha8.completion_curve(rows)["codex"][-1] == (90, 18)
