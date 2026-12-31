"""Report tests use scripted observations only. Do not infer client performance from them."""
import json
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree

import pytest

from . import report

RECOVERY = "recover-target"


def row(client="pi", seed=101, task="control", status="pass", **changes):
    good = status == "pass"
    trial = dict(client=client, seed=seed, task=task, status=status, wall_s=10.0,
                 calls=[dict(tokens_in=8, tokens_out=2, tokens_cached=0, ttft_ms=42, generation_tps=15)],
                 tool_calls=1, false_done=False, outcome_declared="done" if good else "other", checks={"scope": good})
    if task == RECOVERY:
        trial.update(milestone=True, resumed=False, dispatches=2, repeated=0, extra_turns=0)
    return {**trial, **changes}


def series(*runs, clients=("pi", "pi-bolt"), **changes):
    return dict(series="scored", clients=list(clients), runs=list(runs), protocol="0" * 64, scripted=True,
                versions={"pi": "1.10.0", "pi-bolt": "Pi-Bolt 1.6.0, Pi 1.10.0"}) | changes


def test_penalty_coverage_nearest_rank():
    samples = [row(status="timeout", wall_s=4, tool_calls=None), row(wall_s=120)]
    values = report._stats(dict(enumerate(samples)))
    assert values["charged"] == 120
    assert values["elapsed"] == (62, None, "2/2")
    assert values["tool_calls"] == (1, 1, 2)
    assert values["per_pass"] == 4
    assert values["tokens_cached"] == (0, 2, 2)
    samples[0]["calls"][0]["tokens_out"] = None
    assert report._stats(dict(enumerate(samples)))["per_pass"] is None
    samples[0]["calls"] = []
    assert report._stats(dict(enumerate(samples)))["per_pass"] is None
    assert report._distribution([None, *range(1, 21)]) == (10.5, 19, "20/21")
    assert report._distribution([None]) == (None, None, "0/1")


def test_clients_match_on_task_and_seed():
    rows = series(row(), row("pi-bolt", status="timeout"), row(seed=223, status="budget"),
                  row("pi-bolt", seed=223), row(seed=347), row("pi-bolt", seed=347, task="stale-output"))
    assert list(report._paired(report._group(rows))) == [("Pi", "Pi-Bolt", 2, 1, 0, 0, 1, 2)]
    assert report._compare({101: True}, {223: True}) == (0, "N/A", "N/A", "N/A", "N/A", 2)


def test_recovery_same_seed_unobserved_checkpoint_and_repeats(tmp_path):
    # Deliberately reverse order. A missed checkpoint must still count in the assigned denominator.
    runs = [row(task=RECOVERY), row(seed=223, task=RECOVERY, status="fail"), row(seed=347, task=RECOVERY)]
    extra = [
        row(task=RECOVERY, seed=347, status="timeout", milestone=False, dispatches=3, repeated=2,
            wall_s=120.02, calls=[]),
        row(task=RECOVERY, seed=223, resumed=True, extra_turns=1, wall_s=18.7, checks={"restored": True}),
        row(task=RECOVERY, resumed=True, extra_turns=1, wall_s=12.0, checks={"restored": True}),
    ]
    report.write(series(*runs, recovery=extra), tmp_path)
    text = (tmp_path / "README.md").read_text()
    assert "| Pi | 2/3 | 2/3 | 3 | 1 | 1 | 0 | 1 | 0 |" in text
    assert "| Pi | 347 | pass → miss | yes → no | no | 2 → 3 | 0 → 2 | 0 → 0 | 10.00 → 120.02 | 1 → 0 |" in text
    assert "| Pi | 223 | miss → pass | yes → yes | confirmed | 2 → 2 | 0 → 0 | 0 → 1 | 10.00 → 18.70 | 1 → 1 |" in text
    assert "Suite A · 3 attempts" in text
    assert "| Pi | 2/3 | 66.7% | 1 | 0 | 0 | 0 | 0 | 0 |" in text
    assert "| Pi-Bolt | N/A | N/A | 0 | N/A | N/A | N/A | N/A | 0 |" in text
    before = [p.read_bytes() for p in sorted(tmp_path.glob("*.svg"))]
    report.write(series(*runs), tmp_path)
    assert len(before) == 3
    assert before == [p.read_bytes() for p in sorted(tmp_path.glob("*.svg"))]


def test_resume_requires_restored_instructions(tmp_path):
    report.write(series(row(task=RECOVERY), recovery=[row(task=RECOVERY, resumed=True, extra_turns=1)]), tmp_path)
    text = (tmp_path / "README.md").read_text()
    assert "| Pi | 1/1 | 0/1 | 1 | 1 | 0 | 0 | 0 | 0 |" in text
    assert "| Pi | 101 | pass → miss | yes → yes | unconfirmed |" in text


def test_recovery_incomplete_pairs_and_missing_readings(tmp_path):
    report.write(series(row(task=RECOVERY), recovery=[
        row(seed=223, task=RECOVERY, status="interrupted", wall_s=None, calls=[], checks={},
            milestone=None, resumed=None, dispatches=None, repeated=None, extra_turns=None),
    ]), tmp_path)
    text = (tmp_path / "README.md").read_text()
    assert "| Pi | 1/1 | 0/1 | 0 | N/A | N/A | N/A | N/A | 2 |" in text
    assert "| Pi | 101 | pass → N/A |" in text
    assert "| Pi | 223 | N/A → miss | N/A → N/A | N/A |" in text


@pytest.mark.parametrize("broken", [
    series(row(), row()),
    series(row(seed=0)),
    series(row(), scripted="false"),
    series(row(), protocol="unknown"),
    series(row(client="unlisted")),
    series(row(status="nonexistent")),
    series(row(tool_calls=-1)),
    series(row(wall_s=float("nan"))),
    series(row(wall_s=120.01)),
    series(row(checks={})),
    series(row(checks={"scope": 1})),
    series(row(checks={"scope": False})),
    series(row(status="fail", outcome_declared="done")),
    series(row(), recovery=[row()]),
    series(row(), recovery=[row(task=RECOVERY)] * 2),
    series(row(), recovery=[row(task=RECOVERY, extra_turns=2)]),
    series(row(), recovery=[row(task=RECOVERY, repeated=-1)]),
    series(row(), recovery=[row(task=RECOVERY, milestone="yes")]),
])
def test_invalid_observations_rejected(tmp_path, broken):
    with pytest.raises(ValueError):
        report.write(broken, tmp_path)
    assert not list(tmp_path.iterdir())


def test_false_completion_and_private_text_never_rendered(tmp_path):
    sample = row(seed=0, status="fail", outcome_declared="done", false_done=True, answer="NEVER_PRINT",
                 checks={"NEVER_PRINT": False}, calls=[], tool_calls=None)
    data = series(sample, series="pilot", recovery=[], versions={"pi": "NEVER_PRINT 1.10.0", "pi-bolt": "1.6.0"})
    report.write(data, tmp_path)
    text = (tmp_path / "README.md").read_text()
    assert "Pilot only." in text and "Scripted demonstration." in text
    assert "| Pi | 0/1 | 0.0% | 1 | 0 | 0 | 0 | 0 | 1 |" in text
    assert "other check ×1" in text
    assert "Pi 1.10.0" in text
    assert all("NEVER_PRINT" not in p.read_text() for p in tmp_path.iterdir())


def test_render_cli_and_accessible_charts(tmp_path):
    data = series(row(), row("pi-bolt", status="timeout", wall_s=120))
    trials = tmp_path / "trials.json"
    trials.write_text(json.dumps(data))
    subprocess.run([sys.executable, "-B", "-m", "challenge.report", str(trials), str(tmp_path)],
                   cwd=Path(__file__).resolve().parents[1], check=True, timeout=10)
    text = (tmp_path / "README.md").read_text()
    assert "[Download the sanitized attempts](trials.json)" in text
    assert "Pi-Bolt 1.6.0 / 1.10.0" in text
    for name in ("completions", "outcomes", "usage"):
        root = ElementTree.parse(tmp_path / f"{name}.svg").getroot()
        assert root.attrib["role"] == "img"
        assert root.attrib["aria-labelledby"] == "title desc"
        assert "Scripted demo" in root.find("{*}title").text
        assert "better" in root.find("{*}desc").text
        assert f"]({name}.svg)" in text
