"""Reject unsafe or incomplete result packages. Temporary examples never leave the test directory."""
import json
from pathlib import Path
from xml.etree import ElementTree

import pytest

from . import export, runner


def call():
    return dict.fromkeys(export.FIELDS) | dict(status=200, streamed=True, bridge=False, error=False,
                                               loopback=True, private_prompt="omit-this")


def observation(index, name, task, seed, cut):
    row = runner.placeholder(index, name, task, seed, cut)
    declaration = "blocked" if task in ("missing-output", "stale-output") else "done"
    row.update(status="pass", checks=dict.fromkeys(export.PASS_CHECKS[task], True), wall_s=1.2, calls=[call()],
               outcome_declared="other" if task == "warm" else declaration, private_answer="omit-this")
    if task == "recover-target":
        row.update(milestone=True, resumed=cut, extra_turns=int(cut), dispatches=2, repeated=0,
                   diagnosis_in_context=False, diagnosis_restored=False)
        if cut:
            row["checks"]["restored"] = True
    return row


def schedule(kind):
    manifest = json.loads(Path(__file__).with_name("manifest.json").read_text())
    data = dict(series=kind, scripted=False, versions=runner.VERSIONS, clients=list(runner.CLIENTS),
                protocol=runner.digest(runner.encode(manifest)), started="2026-01-01", finished="2026-01-01",
                runs=[], recovery=[], warmups=[], private_info="omit-this")
    for name in runner.CLIENTS:
        data["warmups"].append(dict(observation(0, name, "warm", 0, False), connected=True))
    for index, case in enumerate(runner.order(kind)):
        row = observation(index, *case)
        if index == 0:
            row.update(status="fail", checks={"workspace": False}, false_done=row["outcome_declared"] == "done")
        data["recovery" if row["cut"] else "runs"].append(row)
    return data


def inputs(tmp_path):
    manifest = Path(__file__).with_name("manifest.json")
    (tmp_path / manifest.name).write_bytes(manifest.read_bytes())
    for series, f in [("pilot", "pilot.json"), ("scored", "results.json")]:
        data = schedule(series)
        (tmp_path / f).write_text(json.dumps(data))
        (tmp_path / f"transport-{series}.json").write_text(json.dumps(dict(
            protocol=data["protocol"], verification=dict(client_meter=True, other_listener_denied=True, outside_file_denied=True),
            connections=1, requests=len(list(runner.order(series))) + len(runner.CLIENTS), refused=0,
            scope="pilot" if series == "pilot" else "both", complete=True)))


def test_export(tmp_path):
    inputs(tmp_path)
    export.build(tmp_path, tmp_path / "report")
    files = [p for p in (tmp_path / "report").rglob("*") if p.is_file()]
    assert len(files) == 11
    for path in files:
        assert "omit-this" not in path.read_text()
        if path.suffix == ".svg":
            ElementTree.parse(path)
    with pytest.raises(FileExistsError):
        export.build(tmp_path, tmp_path / "report")
    exported = json.loads((tmp_path / "report/scored/trials.json").read_text())
    assert len(exported["runs"]) == 96 and len(exported["recovery"]) == 12
    assert any(r["status"] == "fail" for arm in ("runs", "recovery") for r in exported[arm])
    network = json.loads((tmp_path / "report/network.json").read_text())
    assert set(network) == {"protocol", "clients_restricted", "destination", "remote_connections", "controller_sessions"}
    assert sum(s["requests"] for s in network["controller_sessions"]) == 136


@pytest.mark.parametrize("error", ["repeat", "suffix", "mixed", "private", "numeric", "wrong_hash", "no_warm",
                                   "interrupted", "warm_no_call", "warm_error", "negative_done", "wrong_seed",
                                   "wrong_arm", "resume", "repeated", "cut_suffix", "duplicate_warm", "over_cap", "reorder"])
def test_reject(error):
    data = schedule("scored")
    row = next(r for r in data["runs"] if r["status"] == "pass" and r["task"] == "missing-output")
    probe = next(r for r in data["recovery"] if r["status"] == "pass")
    if error == "repeat":
        data["runs"].append(row)
    elif error == "suffix":
        data["runs"].pop()
    elif error == "mixed":
        data["scripted"] = True
    elif error == "private":
        row["checks"]["private_info"] = True
    elif error == "numeric":
        row["tool_calls"] = "omit-this"
    elif error == "no_warm":
        data["warmups"].pop()
    elif error == "warm_no_call":
        data["warmups"][0]["calls"] = []
    elif error == "warm_error":
        data["warmups"][0]["calls"][0]["error"] = True
    elif error == "duplicate_warm":
        data["warmups"].append(data["warmups"][0])
    elif error == "interrupted":
        row.update(runner.placeholder(row["index"], row["client"], row["task"], row["seed"], False))
    elif error == "negative_done":
        row["outcome_declared"] = "done"
    elif error == "wrong_seed":
        row["seed"] += 1
    elif error == "wrong_arm":
        probe["cut"] = False
    elif error == "resume":
        probe["resumed"] = False
    elif error == "repeated":
        probe["repeated"] = 1
    elif error == "cut_suffix":
        data["recovery"].pop()
    elif error == "over_cap":
        row["wall_s"] = runner.LIMIT + 1
    elif error == "reorder":
        data["runs"].reverse()
    with pytest.raises(ValueError):
        export.approved(data, "scored", "0" * 64 if error == "wrong_hash" else data["protocol"])


@pytest.mark.parametrize("task", export.PASS_CHECKS)
def test_verified_checks_and_local_receipt_required(task):
    warm = task == "warm"
    row = observation(0, "pi", task, 0, task == "recover-target")
    if warm:
        row["connected"] = True
    export.clean(row, warm)
    for check in list(row["checks"]):
        row["checks"].pop(check)
        with pytest.raises(ValueError):
            export.clean(row, warm)
        row["checks"][check] = True
    for calls in ([], [call() | {"status": 503}], [call() | {"error": True}],
                  [call() | {"loopback": False}], [call() | {"bridge": True}]):
        with pytest.raises(ValueError):
            export.clean(row | {"calls": calls}, warm)


@pytest.mark.parametrize("change", [dict(connections=0), dict(requests=0), dict(requests=111), dict(requests=113),
                                    dict(complete=False), dict(refused=1), dict(scope="pilot")])
def test_inconsistent_transport_never_writes_results(tmp_path, change):
    inputs(tmp_path)
    path = tmp_path / "transport-scored.json"
    path.write_text(json.dumps(json.loads(path.read_text()) | change))
    with pytest.raises(ValueError):
        export.build(tmp_path, tmp_path / "results")
    assert not (tmp_path / "results").exists()


def test_resume_and_incomplete_service_results_are_preserved(tmp_path):
    inputs(tmp_path)
    source = tmp_path / "results.json"
    data = json.loads(source.read_text())
    for status, row in zip(("timeout", "error", "budget"), data["runs"]):
        row.update(status=status, checks={}, outcome_declared="other", false_done=False, calls=[])
    data["runs"][1]["calls"] = [call() | {"status": 503, "error": True}]
    data["runs"][2]["calls"] = [call() for _ in range(runner.MAX_CALLS)]
    source.write_text(json.dumps(data))
    receipt = tmp_path / "transport-scored.json"
    meta = json.loads(receipt.read_text())
    earlier = dict(meta, complete=False, requests=8)
    (tmp_path / "transport-earlier.json").write_text(json.dumps(earlier))
    meta["requests"] += runner.MAX_CALLS - 2 - earlier["requests"]
    receipt.write_text(json.dumps(meta))
    export.build(tmp_path, tmp_path / "report")
    out = json.loads((tmp_path / "report/scored/trials.json").read_text())
    assert [r["status"] for r in out["runs"][:3]] == ["timeout", "error", "budget"]
    assert len(json.loads((tmp_path / "report/network.json").read_text())["controller_sessions"]) == 3


def test_counts_cannot_move_from_pilot_to_scored(tmp_path):
    inputs(tmp_path)
    for kind, delta in (("pilot", -1), ("scored", 1)):
        path = tmp_path / f"transport-{kind}.json"
        data = json.loads(path.read_text())
        data["requests"] += delta
        path.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        export.build(tmp_path, tmp_path / "bad-boundary")


def test_original_warmup_failure_can_precede_verified_connection(tmp_path):
    inputs(tmp_path)
    source = tmp_path / "pilot.json"
    data = json.loads(source.read_text())
    data["warmups"].insert(0, dict(data["warmups"][0], connected=False, calls=[], checks={}, status="error"))
    source.write_text(json.dumps(data))
    export.build(tmp_path, tmp_path / "report")
    exported = json.loads((tmp_path / "report/pilot/trials.json").read_text())
    assert exported["warmups"][0]["status"] == "error"
    assert not exported["warmups"][0]["connected"] and exported["warmups"][1]["connected"]
