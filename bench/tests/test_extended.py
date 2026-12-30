import json
from collections import Counter
from xml.etree import ElementTree

import pytest

from bench import extended as ex
from bench import extended_report as report


def observations(control=False):
    return [dict(harness=name, case=task, run=rep, status="pass", wall_s=3, outside_s=1, proxy_s=2,
                 busy_s=0, failed_calls=0, tools=None, calls=[dict(tokens_in=10, tokens_cached=2, tokens_out=1,
                 ttft_ms=None, generation_tps=None)]) for name, task, rep in ex.schedule() if (name == ex.CONTROL) == control]


def test_pairing_and_resume_order():
    plan = list(ex.schedule())
    assert len(plan) == len(set(plan)) == 126
    assert list(ex.schedule()) == plan
    assert Counter(h for h, _, _ in plan) == {**dict.fromkeys(ex.CLIENTS, 24), ex.CONTROL: 6}
    for task in ex.TASKS:
        for rep in range(1, 4):
            block = [i for i, (_, t, r) in enumerate(plan) if t == task and r == rep]
            assert len(block) == 5 + (task in ex.PAIRED)
            assert block == list(range(min(block), max(block) + 1))


def test_two_turns_have_one_process_budget(monkeypatch, tmp_path):
    elapsed = iter([35, 56])
    monkeypatch.setattr(ex.run.Bench, "turn", lambda self: ({"error": ""}, next(elapsed)))
    b = ex.TimedBench(tmp_path, tmp_path, None, "test", ex.LIMIT)
    assert not b.turn()[0]["error"]
    assert b.timeout == 55
    assert b.turn()[0]["error"] == "attempt deadline"


def test_delayed_response_cannot_cross_trial_boundary():
    recorder = ex.TrialRecorder()
    recorder.begin()
    with pytest.raises(RuntimeError):
        recorder.take(wait=0)
    recorder.end()


def test_missing_metrics_errors_and_timeouts():
    rows = observations()
    client = [r for r in rows if r["harness"] == "aider"]
    client[0].update(status="timeout", wall_s=90.3, calls=[])
    client[1].update(status="fail", wall_s=28)
    client[2]["calls"][0]["tokens_cached"] = None
    data = report.rollup(rows)["aider"]
    assert (data["n"], data["passed"], data["failed"], data["timeout"]) == (24, 22, 1, 1)
    assert data["wall_s_p95"] == 28 and data["wall_s"] == 3
    assert data["ttft_ms"] is data["tools"] is None
    assert data["tokens_cached"] == 44 and data["tokens_cached_n"] == 22
    assert report.distribution([1, 2, 4, 5]) == (3, None, 4)
    figures = report.render(rows)
    assert "22 / 24" in figures["completions.svg"]
    for figure in figures.values():
        assert ElementTree.fromstring(figure).attrib["role"] == "img"


def test_validate_rejects_incomplete_or_contaminated_results():
    rows = observations()
    report.validate(observations(True), True)
    for changed in (rows[1:], rows[:-1] + [rows[0]], rows + observations(True)):
        with pytest.raises(ValueError):
            report.validate(changed)
    for changed in ({"wall_s": -1}, {"wall_s": 91}, {"tools": False}, {"calls": []}, {"status": "other"},
                    {"wall_s": float("nan")}, {"reason": "private"}, {"calls": [{"prompt": "private"}]}):
        with pytest.raises(ValueError):
            report.validate([rows[0] | changed, *rows[1:]])


def test_export_never_contains_prompt_or_config(tmp_path):
    settings = dict(model="private", seed=ex.SEED, repeat=3, timeout=90, versions=report.VERSIONS)
    data = dict(settings=settings, warmups={h: dict(ok=True, model_calls=1) for h in report.VERSIONS},
                finished_at="done", runs=[])
    for h, task, rep in ex.schedule():
        log = tmp_path / "logs" / h / f"{task}-{rep}.calls.jsonl"
        log.parent.mkdir(parents=True, exist_ok=True)
        log.write_text(json.dumps(dict(status=200, path="/v1/responses", tokens_in=17, prompt="private")) + "\n")
        data["runs"].append(dict(harness=h, case=task, run=rep, status="pass", answer="private",
                                 wall_seconds=2, outside_model_seconds=1, model_seconds=1, busy_seconds=0,
                                 tool_calls=None, model_calls=1, failed_model_calls=0, refused_other_model=[],
                                 tokens_in=17, tokens_out=0, tokens_cached=0))
    path = tmp_path / "results.json"
    path.write_text(json.dumps(data))
    trials, controls = report.export(tmp_path)
    assert "private" not in json.dumps([trials, controls])
    assert len(controls) == 6 and len(trials) == 120
    data["runs"][-1]["refused_other_model"] = ["different"]
    path.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        report.export(tmp_path)
