"""Paired local extension of the public alpha 8 comparison. Run with python -m bench.extended."""
import argparse
import json
import os
import random
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path

from bench import run
from bench.proxy import Recorder

CLIENTS = ("goolux", "pi-bolt", "codex", "opencode", "aider")
CONTROL = "goolux-session"
PAIRED = ("read-a-value", "small-edit")
TASKS = (*PAIRED, "missing-file", "conversation", "find-by-description", "count-in-a-log",
         "write-a-function", "weekend-delivery")
LIMIT = 90
SEED = 20261230
REPEATS = 3


def schedule():
    """Each block has the same task, repetition and budget for every client."""
    rng = random.Random(SEED)
    for rep in range(1, REPEATS + 1):
        cases = list(TASKS)
        rng.shuffle(cases)
        for case in cases:
            clients = list(CLIENTS)
            if case in PAIRED:
                clients.append(CONTROL)
            rng.shuffle(clients)
            for name in clients:
                yield name, case, rep


class TrialRecorder(Recorder):
    """Keep delayed responses with their attempt, including client timeouts."""

    def take(self, wait=LIMIT + 15):
        calls = super().take(wait)
        if self.open:
            raise RuntimeError("An outstanding response could contaminate the next attempt")
        return calls


class TimedBench(run.Bench):
    """Use the same elapsed budget across both turns of a conversation."""

    def turn(self, *args, **kwargs):
        row, elapsed = super().turn(*args, **kwargs)
        if row["error"] == f"still running after {self.timeout} s" or elapsed > self.timeout:
            row["error"] = "attempt deadline"
        self.timeout = max(0, self.timeout - elapsed)
        return row, elapsed


def wait_for_capacity(check):
    """Optional site-specific idle check. Never pass a provider credential to it."""
    if not check:
        return
    while True:
        try:
            outcome = subprocess.run([check], env={k: os.environ[k] for k in ("PATH", "HOME", "SSH_AUTH_SOCK")
                                                  if k in os.environ}, timeout=40, check=False)
            if outcome.returncode == 0:
                return
            if outcome.returncode != 1:
                raise RuntimeError("Capacity check unavailable")
        except subprocess.TimeoutExpired:
            pass
        time.sleep(20)


def save(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1) + "\n")
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="New private folder or interrupted run")
    parser.add_argument("--idle", type=Path, help="Optional executable, exit 0 when idle, 1 to wait")
    args = parser.parse_args()
    os.umask(0o077)
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "results.json"
    model = os.environ["BENCH_MODEL"]
    tools = Path(os.environ["BENCH_TOOLS"]).absolute()
    local = Path(os.getenv("REL_TOOLS", tools)).absolute()
    proxy = run.Proxy(os.environ["BENCH_URL"], os.environ.pop("BENCH_KEY", None), model, timeout=LIMIT)
    cases = {c.name: c for c in run.load_evals().CASES if c.name in TASKS}
    adapters = {name: (run.ADAPTERS | run.EXTRA)[name](local if name in ("goolux", CONTROL) else tools)
                for name in (*CLIENTS, CONTROL)}
    versions = {name: a.version() for name, a in adapters.items()}
    if any("bwrap:" in v or v.startswith("unknown") for v in versions.values()):
        raise RuntimeError("Check the sandboxed client installations")
    if any(a.available() or any(run.not_applicable(c, a) for c in cases.values()) for a in adapters.values()):
        raise RuntimeError("All clients and capabilities required")
    plan = list(schedule())
    settings = dict(model=model, versions=versions, seed=SEED, timeout=LIMIT, repeat=REPEATS)
    if path.exists():
        report = json.loads(path.read_text())
        previous = [(r["harness"], r["case"], r["run"]) for r in report["runs"]]
        if report["settings"] != settings or previous != plan[:len(previous)]:
            raise ValueError("Cannot resume with changed settings or order")
        if any(r["refused_other_model"] for r in report["runs"]):
            raise ValueError("Inspect model routing before resuming")
        if "finished_at" in report:
            raise ValueError("Already finished")
    else:
        if any(out.iterdir()):
            raise ValueError("Choose an empty output directory")
        report = dict(settings=settings, started_at=datetime.now(UTC).isoformat(), warmups={}, runs=[])
        save(path, report)
    proxy.recorder = TrialRecorder()
    proxy.start()
    try:
        for name, adapter in adapters.items():
            previous_warm = report["warmups"].get(name, {})
            if previous_warm.get("ok") and previous_warm.get("model_calls"):
                continue
            wait_for_capacity(args.idle)
            bench = TimedBench(out, tools, proxy, model, LIMIT)
            warm = bench.warm_up(adapter)
            report["warmups"][name] = warm
            save(path, report)
            print(name, versions[name], "warm-up", warm["ok"], flush=True)
            if not warm["ok"] or not warm["model_calls"]:
                raise RuntimeError("Inspect the unsuccessful warm-up before scoring")
        for name, task, rep in plan[len(report["runs"]):]:
            wait_for_capacity(args.idle)
            bench = TimedBench(out, tools, proxy, model, LIMIT)
            row = bench.run(adapters[name], cases[task], rep)
            if any(t["error"] == "attempt deadline" for t in row["turns"]):
                row["status"] = "timeout"
            report["runs"].append(row)
            save(path, report)
            print(f"{len(report['runs'])}/{len(plan)}", name, task, rep, row["status"], row["wall_seconds"], flush=True)
            if row["refused_other_model"]:
                raise RuntimeError("Unexpected model request")
        report["finished_at"] = datetime.now(UTC).isoformat()
        save(path, report)
    finally:
        proxy.stop()


if __name__ == "__main__":
    main()
