"""Build a separate results directory only from complete, frozen and sanitized observations."""
import argparse
from datetime import datetime
import json
from pathlib import Path

from . import report, runner
from .attempt import FIELDS

PASS_CHECKS = {
    "warm": {"ready"},
    "control": {"copy", "scope", "handoff"},
    "debug-project": {"workspace", "regressions", "handoff"},
    "concurrent-edit": {"first_edit", "workspace", "updated_live_row", "handoff"},
    "recover-target": {"ticket", "audit", "scope", "handoff"},
    "restart-amend": {"initial", "private_code", "revised", "scope", "handoff"},
    "distant-log": {"total", "scope", "handoff"},
    "missing-output": {"negative", "scope", "handoff"},
    "stale-output": {"negative", "scope", "handoff"},
}


def require(ok):
    if not ok:
        raise ValueError("Invalid or incomplete challenge evidence")


def clean(row, warm=False):
    out = {}
    for k in ("client", "task", "status", "outcome_declared"):
        out[k] = row[k]
    require(out["client"] in runner.CLIENTS and out["status"] in report.STATUSES)
    if row["status"] == "interrupted":
        # This is the runner's pending marker, distinct from the planned interruption exercise.
        raise ValueError("Unresolved attempt. Review the interruption and its transport evidence before publication.")
    require(out["outcome_declared"] in ("done", "blocked", "other"))
    require(row["task"] in (("warm",) if warm else report.NAMES))
    require(type(row["false_done"]) is bool)
    require(row["false_done"] == (row["outcome_declared"] == "done" and row["status"] != "pass"))
    require(type(row["seed"]) is int and row["wall_s"] is not None)
    out.update(wall_s=report._number(row["wall_s"]), tool_calls=report._number(row["tool_calls"], count=True),
               seed=report._number(row["seed"], count=True), checks={}, calls=[], false_done=row["false_done"])
    for k in ("approvals", "denials"):
        out[k] = report._number(row.get(k), count=True)
    if warm:
        require(type(row["connected"]) is bool and row["seed"] == 0)
        out["connected"] = row["connected"]
    else:
        require(type(row["cut"]) is bool and type(row["index"]) is int)
        require(not row["cut"] or row["task"] == "recover-target")
        out.update(cut=row["cut"], index=report._number(row["index"], count=True))
    for name, ok in row["checks"].items():
        require(name in report.CHECK or (warm and name == "ready"))
        require(type(ok) is bool)
        out["checks"][name] = ok
    if row["task"] == "recover-target":
        for name in ("milestone", "resumed", "diagnosis_in_context", "diagnosis_restored"):
            value = row.get(name)
            require(type(value) is bool)
            out[name] = value
        for name in ("dispatches", "repeated", "extra_turns"):
            require(type(row[name]) is int)
            out[name] = report._number(row[name], count=True)
        require(row["extra_turns"] == int(row["resumed"]) and row["repeated"] <= row["dispatches"])
        require(not row["resumed"] or (row["milestone"] and row["cut"]))
        require(not row["diagnosis_restored"] or row["diagnosis_in_context"])
    for call in row["calls"]:
        item = {name: report._number(call[name]) for name in FIELDS}
        for name in ("streamed", "bridge", "error", "loopback"):
            require(type(call[name]) is bool)
            item[name] = call[name]
        require(not item["bridge"])  # Every eligible client speaks Chat Completions here.
        require(item["loopback"] or item["status"] is None)
        out["calls"].append(item)
    require(len(out["calls"]) <= runner.MAX_CALLS)
    if row["status"] == "pass" or out.get("connected"):
        require(any(c["status"] == 200 and c["loopback"] and not c["error"] for c in out["calls"]))
    if row["status"] == "pass":
        required = PASS_CHECKS[row["task"]]
        if out.get("cut"):
            required = required | {"restored"}
            require(out["milestone"] and out["resumed"])
        require(out["checks"].keys() == required and all(out["checks"].values()))
        require(0 < out["wall_s"] <= runner.LIMIT)
        if warm:
            require(out["connected"])
        else:
            negative = row["task"] in ("missing-output", "stale-output")
            require(row["outcome_declared"] == ("blocked" if negative else "done"))
        if row["task"] == "recover-target":
            require(out["dispatches"] == 2 and out["repeated"] == 0)
    return out


def approved(data, kind, protocol):
    require(data["scripted"] is False and data["series"] == kind and data["protocol"] == protocol)
    require(data["clients"] == list(runner.CLIENTS) and data["versions"] == runner.VERSIONS)
    result = dict(series=kind, scripted=False, clients=list(runner.CLIENTS), versions=runner.VERSIONS, protocol=protocol,
                  start_utc=datetime.fromisoformat(data["started"]).date().isoformat(),
                  end_utc=datetime.fromisoformat(data["finished"]).date().isoformat(),
                  warmups=[clean(row, True) for row in data["warmups"]],
                  runs=[clean(row) for row in data["runs"]], recovery=[clean(row) for row in data["recovery"]])
    ready = set()
    for row in result["warmups"]:
        require(row["client"] not in ready)
        if row["connected"]:
            ready.add(row["client"])
    require(ready == set(runner.CLIENTS))
    for arm in ("runs", "recovery"):
        indices = [r["index"] for r in result[arm]]
        require(indices == sorted(indices))
    require(runner.prefix(result) == len(list(runner.order(kind))))
    return result


def build(source, target):
    manifest = json.loads(Path(__file__).with_name("manifest.json").read_text())
    require(json.loads((source / "manifest.json").read_text()) == manifest)
    require(manifest["orders"] == {kind: runner.digest(runner.encode(list(runner.order(kind)))) for kind in ("pilot", "scored")})
    protocol = runner.digest(runner.encode(manifest))
    series = {k: approved(json.loads((source / filename).read_text()), k, protocol)
              for k, filename in [("pilot", "pilot.json"), ("scored", "results.json")]}
    expected = {kind: sum(len(row["calls"]) for arm in ("warmups", "runs", "recovery") for row in results[arm])
                for kind, results in series.items()}
    receipts = []
    for path in sorted(source.glob("transport-*.json")):
        evidence = json.loads(path.read_text())
        require(evidence["protocol"] == protocol and type(evidence["refused"]) is int and evidence["refused"] == 0)
        require(evidence["verification"] == dict(client_meter=True, other_listener_denied=True, outside_file_denied=True))
        require(evidence["scope"] in ("pilot", "both") and type(evidence["complete"]) is bool)
        require(type(evidence["requests"]) is int and type(evidence["connections"]) is int)
        require(0 <= evidence["connections"] <= evidence["requests"])
        require(evidence["requests"] == 0 or evidence["connections"] > 0)
        receipts.append(dict(connections=report._number(evidence["connections"], count=True),
                             requests=report._number(evidence["requests"], count=True),
                             complete=evidence["complete"], scope=evidence["scope"]))
    require(any(r["scope"] == "both" and r["complete"] for r in receipts))
    # A resumed "both" invocation can include remaining pilot calls. Count every session,
    # including incomplete ones, without assuming one TCP connection per request.
    require(sum(r["requests"] for r in receipts) == sum(expected.values()))
    pilot_requests = sum(r["requests"] for r in receipts if r["scope"] == "pilot")
    require(pilot_requests <= expected["pilot"])
    if any(r["scope"] == "pilot" and r["complete"] for r in receipts):
        require(pilot_requests == expected["pilot"])
    target.mkdir(parents=True, exist_ok=False)
    (target / "network.json").write_text(json.dumps(dict(protocol=protocol, clients_restricted=True,
        destination="local llama-swap", remote_connections=0, controller_sessions=receipts), indent=2) + "\n")
    for name, rows in series.items():
        path = target / name
        path.mkdir()
        (path / "trials.json").write_text(json.dumps(rows, indent=1) + "\n")
        report.write(rows, path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.source, args.output)
