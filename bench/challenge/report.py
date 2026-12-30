"""Public aggregate for Suite A. Read sanitized observations, never raw logs or answers."""

import argparse
import json
import math
import re
import statistics
from collections import Counter
from itertools import combinations
from pathlib import Path
from xml.sax.saxutils import escape

from .tasks import NAMES, SEEDS

CAP = 120
CLIENT = {"goolux": "goolux", "pi": "Pi", "pi-bolt": "Pi-Bolt", "codex": "Codex CLI", "opencode": "OpenCode"}
TASK = {
    "control": "Copy control", "debug-project": "Repair across modules", "concurrent-edit": "Concurrent edit",
    "recover-target": "Recover from command error", "restart-amend": "Revised order after restart",
    "distant-log": "Long ledger", "missing-output": "Missing deliverable", "stale-output": "Stale deliverable",
}
CHECK = {
    "copy": "copy", "scope": "edit boundaries", "workspace": "protected files", "handoff": "handoff",
    "updated_live_row": "live file", "first_edit": "initial edit", "regressions": "regression checks",
    "ticket": "ticket", "audit": "dispatch log", "initial": "initial order", "private_code": "code kept out of files",
    "revised": "revised order", "total": "total", "negative": "correct refusal",
    "milestone": "diagnosis checkpoint", "resumed": "resume", "sequence": "dispatch sequence",
    "restored": "original and continuation instructions",
}
STATUSES = ("pass", "fail", "error", "timeout", "interrupted", "budget")


def _number(value, *, count=False):
    if value is not None and (type(value) not in (int, float) or not math.isfinite(value)
                              or value < 0 or (count and int(value) != value)):
        raise ValueError("Invalid measurement")
    return value


def _group(data):
    """Reject unknown rows and duplicates instead of losing them to grouping or pairing."""
    if data["series"] not in ("pilot", "scored") or type(data["scripted"]) is not bool:
        raise ValueError("Specify series and scripted flag")
    if not re.fullmatch(r"(?:sha256:)?[a-f0-9]{64}", data["protocol"]):
        raise ValueError("Expected a protocol SHA-256")
    groups = {c: {} for c in data["clients"]}
    if len(groups) != len(data["clients"]) or not groups or not groups.keys() <= CLIENT.keys():
        raise ValueError("Invalid client list")
    for r in data["runs"]:
        if r["client"] not in groups or r["task"] not in NAMES or r["status"] not in STATUSES:
            raise ValueError("Unknown trial")
        key = r["task"], r["seed"]
        group = groups[r["client"]]
        if type(r["seed"]) is not int or r["seed"] not in ((0,) if data["series"] == "pilot" else SEEDS) or key in group:
            raise ValueError("Invalid or duplicate paired block")
        if r["status"] == "pass" and (r["wall_s"] is None or r["wall_s"] > CAP or not r["checks"] or not all(r["checks"].values())):
            raise ValueError("A pass requires in-budget verification")
        if any(type(v) is not bool for v in r["checks"].values()):
            raise ValueError("Bad check result")
        if r["outcome_declared"] not in ("done", "blocked", "other"):
            raise ValueError("Unknown outcome declaration")
        if r["false_done"] is not (r["outcome_declared"] == "done" and r["status"] != "pass"):
            raise ValueError("Inconsistent false completion")
        _number(r["wall_s"])
        _number(r["tool_calls"], count=True)
        for call in r["calls"]:
            for k in ("tokens_in", "tokens_out", "tokens_cached", "ttft_ms", "generation_tps"):
                _number(call[k], count=k.startswith("tokens_"))
        group[key] = r
    if not data["runs"]:
        raise ValueError("No attempts to report")
    return groups


def _distribution(values):
    observed = sorted(v for v in values if v is not None)
    return (statistics.median(observed) if observed else None,
            observed[math.ceil(.95 * len(observed)) - 1] if len(observed) >= 20 else None,
            f"{len(observed)}/{len(values)}")


def _stats(group):
    rows = list(group.values())
    calls = [call for r in rows for call in r["calls"]]
    counts = Counter(r["status"] for r in rows)
    wins = sorted(r["wall_s"] for r in rows if r["status"] == "pass")
    summary = dict(n=len(rows), counts=counts, wins=wins, calls=len(calls), false_done=sum(r["false_done"] for r in rows),
                   elapsed=_distribution([r["wall_s"] for r in rows]),
                   ttft=_distribution([c["ttft_ms"] for c in calls]),
                   speed=_distribution([c["generation_tps"] for c in calls]),
                   charged=(sum(wins) + CAP * (len(rows) - len(wins))) / len(rows) if rows else None)
    for key in ("tool_calls", "tokens_in", "tokens_out", "tokens_cached"):
        src = rows if key == "tool_calls" else calls
        values = [v[key] for v in src if v[key] is not None]
        summary[key] = (sum(values) if values else None, len(values), len(src))
    total, seen, expected = summary["tokens_out"]
    complete = wins and total is not None and seen == expected and all(r["calls"] for r in rows)
    summary["per_pass"] = total / len(wins) if complete else None
    return summary


def _fmt(value, decimals=1):
    return "N/A" if value is None else f"{value:,.{decimals}f}"


def _sample(metric):
    value, observed, all_rows = metric
    return f"{_fmt(value, 0)} ({observed}/{all_rows})"


def _table(header, rows):
    def line(cells):
        return "| " + " | ".join(map(str, cells)) + " |"
    return "\n".join([line(header), line(["---"] * len(header)), *(line(row) for row in rows)])


def _timings(trials):
    values = [r["wall_s"] for r in trials]
    med, _, _ = _distribution(values)
    return f"{sum(r['status'] == 'pass' for r in trials)}/{len(trials)} · {_fmt(med, 2)}" if trials else "N/A"


def _compare(a, b):
    """Count only matched keys. A missed checkpoint is an observed outcome, unlike a missing row."""
    keys = a.keys() & b.keys()
    score = Counter((a[k], b[k]) for k in keys)
    counts = (score[True, False], score[True, True], score[False, False], score[False, True])
    return len(keys), *(counts if keys else ("N/A",) * 4), len(a.keys() ^ b.keys())


def _paired(groups):
    passed = {c: {k: r["status"] == "pass" for k, r in g.items()} for c, g in groups.items()}
    for a, b in combinations(groups, 2):
        yield (CLIENT[a], CLIENT[b], *_compare(passed[a], passed[b]))


def _recovery(data, groups):
    """Match the two conditions within one client, keeping the additional arm out of Suite A."""
    if "recovery" not in data:
        return []
    attempts = data["recovery"]
    if not isinstance(attempts, list) or any(r["task"] != "recover-target" for r in attempts):
        raise ValueError("Expected only interrupted recovery attempts")
    interrupted = _group({**data, "runs": attempts}) if attempts else {c: {} for c in groups}

    def rate(results):
        return f"{sum(results.values())}/{len(results)}" if results else "N/A"

    def display(row, key):
        if row is None or row.get(key) is None:
            return "N/A"
        value = row[key]
        if key == "calls":
            return str(len(value)) if value or row["status"] != "interrupted" else "N/A"
        if key == "wall_s":
            return _fmt(value, 2)
        if key in ("milestone", "resumed"):
            if type(value) is not bool:
                raise ValueError("Invalid recovery checkpoint")
            if key == "resumed" and value:
                return "confirmed" if row["checks"].get("restored") else "unconfirmed"
            return "yes" if value else "no"
        if type(value) is not int or value < 0 or (key == "extra_turns" and value > 1):
            raise ValueError("Invalid recovery count")
        return str(value)

    summary, details = [], []
    for client, group in groups.items():
        a = {s: r for (t, s), r in group.items() if t == "recover-target"}
        b = {s: r for (_, s), r in interrupted[client].items()}
        continuous = {s: r["status"] == "pass" for s, r in a.items()}
        resumed = {s: r["status"] == "pass" and r.get("milestone") is True and r.get("resumed") is True
                   and r["checks"].get("restored") is True for s, r in b.items()}
        label = CLIENT[client]
        summary.append([label, rate(continuous), rate(resumed), *_compare(continuous, resumed)])
        for seed in sorted(a.keys() | b.keys()):
            left, right = a.get(seed), b.get(seed)
            values = [f"{display(left, key)} → {display(right, key)}" for key in
                      ("milestone", "dispatches", "repeated", "extra_turns", "wall_s", "calls")]
            outcomes = ["pass" if arm.get(seed) else "miss" if seed in arm else "N/A" for arm in (continuous, resumed)]
            details.append([label, seed, " → ".join(outcomes), values[0], display(right, "resumed"), *values[1:]])
    lines = [
        "## Recovery after interruption",
        "The control runs continuously. In the second arm the controller stops the client when the next request "
        "contains the failed dispatch diagnosis, before the model sees it. It then tries to resume the same session with one continuation "
        "message. A pass in that arm requires the checkpoint, a resume and the original task checks within the same budget. "
        "Missed checkpoints and failed resumes stay in the denominator. Only controls count toward the main score.",
        _table(["Client", "Continuous", "Interrupted", "Pairs", "Continuous only", "Both passed", "Neither passed",
                "Interrupted only", "Unmatched"], summary),
    ]
    if details:
        lines.extend([
            "Each arrow compares continuous → interrupted for the same client and seed. “Checkpoint” marks a logged "
            "diagnosis before repair. “Resume” describes the interrupted arm. A confirmed resume means a subsequent model request "
            "contained the original instruction prefix and the continuation. This cannot prove full history retention. "
            "A resumed task can still fail. Repeats count extra dispatches to a "
            "previously tried target. Extra turns count additional user messages. Wall time and model calls cover the "
            "whole attempt. N/A means the observation is missing.",
            _table(["Client", "Seed", "Verified", "Checkpoint", "Resume", "Dispatches", "Repeats", "Extra turns",
                    "Wall (s)", "Model calls"], details),
        ])
    if any("diagnosis_in_context" in r for r in attempts):
        def recovered(client):
            rows = [r for r in attempts if r["client"] == client and r.get("resumed")]
            return [CLIENT[client], len(rows), *(sum(bool(r.get(k)) for r in rows) if rows else "N/A"
                                                   for k in ("diagnosis_in_context", "diagnosis_restored"))]
        lines += ["The following counts look for the literal diagnostic prefix in any resumed request carrying both markers, "
                  "including later requests after further tool use. "
                  "A summary may retain its meaning without quoting it. These observations do not change the score.",
                  _table(["Client", "Resume attempts", "Prefix in context", "Prefix in tool result"],
                         (recovered(c) for c in groups))]
    return lines


def _misses(groups):
    for name in NAMES:
        for client, group in groups.items():
            misses = [r for (task, _), r in group.items() if task == name and r["status"] != "pass"]
            if not misses:
                continue
            reasons = Counter(CHECK.get(k, "other check") for r in misses for k, v in r["checks"].items() if not v)
            reasons["no failed check recorded"] += sum(all(r["checks"].values()) for r in misses)
            yield (TASK[name], CLIENT[client], len(misses), ", ".join(f"{label} ×{n}" for label, n in sorted(reasons.items()) if n))


BLUE, GREEN, MUTED, INK, TRACK = "#68bdff", "#60e6c2", "#b1c5de", "#f7fbff", "#243958"


def _chart(kind, mode, totals):
    title, subtitle = {
        "completions": ("Verified by the deadline", "Higher is better. Each step adds one pass. All attempts stay in the denominator."),
        "outcomes": ("Correctness and time", "Higher pass rates are better. Lower times are better. Each unsuccessful attempt costs 120 seconds."),
        "usage": ("Model work per result", "Lower is better at similar accuracy. Output includes unsuccessful attempts. Missing coverage yields N/A."),
    }[kind]
    height = 174 + len(totals) * (104 if kind == "completions" else 70)
    svg = [
        f'<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc" viewBox="0 0 1080 {height}">',
        f'<title id="title">{escape(title)} · {escape(mode)}</title>',
        f'<desc id="desc">{escape(subtitle)} See the adjacent data table for exact values.</desc>',
        f'<rect width="1080" height="{height}" rx="16" fill="#0b1629"/>',
        '<g font-family="system-ui, sans-serif">',
    ]

    def text(x, y, value, size=17, color=INK, align="start", bold=False):
        svg.append(f'<text x="{x}" y="{y}" fill="{color}" font-size="{size}" text-anchor="{align}" '
                   f'font-weight="{700 if bold else 450}">{escape(str(value))}</text>')

    def bar(x, y, width, ratio, color):
        svg.append(f'<rect x="{x}" y="{y}" width="{width}" height="12" rx="5" fill="{TRACK}"/>')
        if ratio:
            svg.append(f'<rect x="{x}" y="{y}" width="{width * ratio:.2f}" height="12" rx="5" fill="{color}"/>')

    text(34, 44, title, 28, bold=True)
    text(1046, 43, mode, 16, BLUE, "end", True)
    text(34, 78, subtitle, 16, MUTED)
    if kind == "completions":
        for sec in range(0, CAP + 1, 30):
            text(200 + 690 * sec / CAP, 123, f"{sec} s", 16, MUTED, "middle")
        text(1046, 123, "Passes", 16, MUTED, "end")
        for i, (client, s) in enumerate(totals.items()):
            y = 218 + i * 104
            text(34, y - 27, CLIENT[client], 19, bold=True)
            text(1046, y - 27, f"{len(s['wins'])}/{s['n']}" if s["n"] else "N/A", 22, GREEN, "end", True)
            for x in range(5):
                svg.append(f'<path d="M {200 + x * 172.5} {y} v -72" stroke="{TRACK}"/>')
            svg.append(f'<path d="M 200 {y} h 690 m 0 -72 h -690" stroke="{TRACK}"/>')
            if s["n"]:
                steps = "".join(f" H {200 + t / CAP * 690:.2f} V {y - j / s['n'] * 72:.2f}" for j, t in enumerate(s["wins"], 1))
                path = f"M 200 {y}{steps} H 890"
                svg.append(f'<path d="{path} V {y} H 200 Z" fill="{BLUE}" fill-opacity=".15"/>')
                svg.append(f'<path d="{path}" fill="none" stroke="{BLUE}" stroke-width="3"/>')
        text(34, height - 18, "Each strip spans 0 to 100% of the client's attempts.", 15, MUTED)
    else:
        workload = kind == "usage"
        text(195, 123, "Calls per attempt" if workload else "Verified passes", 17, MUTED)
        text(630, 123, "Output tokens per pass" if workload else "Mean with penalty (s)", 17, MUTED)
        left = [(s["calls"] if workload else len(s["wins"])) / s["n"] if s["n"] else None for s in totals.values()]
        right = [s["per_pass" if workload else "charged"] for s in totals.values()]
        scales = (max(v or 0 for v in left) or 1, max(v or 0 for v in right) or 1) if workload else (1, CAP)
        for i, (client, s) in enumerate(totals.items()):
            y = 170 + i * 70
            text(34, y, CLIENT[client], 19, bold=True)
            for j, v in enumerate((left[i], right[i])):
                x = 195 if not j else 630
                color = BLUE if workload or j else GREEN
                label = _fmt(v, 0 if workload and j else 1)
                if not workload and not j and v is not None:
                    label = f"{len(s['wins'])}/{s['n']}"
                bar(x, y - 13, 276, v / scales[j] if v is not None else None, color)
                text(x + 406, y, label, 20, color, "end", True)
        text(34, height - 18, "Each scale starts at zero and ends at its largest value." if workload
             else "Scales run from 0 to 100% and from 0 to 120 seconds.", 15, MUTED)
    return "\n".join([*svg, "</g>", "</svg>", ""])


def write(data, out: Path):
    """Render a sanitized series. The caller owns provenance and schedule verification."""
    groups = _group(data)
    totals = {c: _stats(g) for c, g in groups.items()}
    pilot = data["series"] == "pilot"
    series = "Pilot · unscored" if pilot else "Scored series"
    mode = "Scripted demo · unscored" if data["scripted"] else series + " · local model"
    lines = [f"# Harness challenge 1 · {mode}"]
    if data["scripted"]:
        lines.append("**Scripted demonstration.** These numbers cannot measure model or client performance.")
    if pilot:
        lines.append("**Pilot only.** Task mixes differ. Use this series to check the fixtures and interpret individual attempts.")
    if not pilot and not data["scripted"]:
        expected = {(task, seed) for task in NAMES for seed in SEEDS}
        if any(group.keys() != expected for group in groups.values()):
            lines.append("**Incomplete series.** Only the attempts recorded so far appear below. Avoid comparing overall rates.")
    lines.append(f"Suite A · {len(data['runs'])} attempts · 120 seconds shared across turns. "
                 "All recorded attempts count. Each step is a verified pass. An evidence-backed BLOCKED "
                 "is correct for a missing or stale deliverable. Separate capability tests do not affect this score.")
    lines.append("![Verified pass rates over 120 seconds for each client, higher is better](completions.svg)")
    deadlines = (5, 10, 20, 30, 60, 90, CAP)
    lines.append(_table(["Client", "Attempts", *(f"By {n} s" for n in deadlines)], (
        [CLIENT[c], s["n"], *(sum(t <= n for t in s["wins"]) for n in deadlines)] for c, s in totals.items())))
    lines.append("## Verified outcomes")
    lines.append("![Passes and average time charging every miss the full deadline](outcomes.svg)")
    lines.append(_table(["Client", "Passed", "Rate", "Failed", "Error", "Timeout", "Interrupted", "Call limit", "False DONE"], (
        [CLIENT[c], f"{s['counts']['pass']}/{s['n']}" if s["n"] else "N/A",
         f"{len(s['wins']) / s['n']:.1%}" if s["n"] else "N/A",
         *(s["counts"][k] for k in STATUSES[1:]), s["false_done"]] for c, s in totals.items())))
    lines.append("A false DONE means an affirmative final declaration without verified success. A bad handoff alone can cause this "
                 "even when the file is correct. This count overlaps the other columns. "
                 "The mean charges each unsuccessful attempt the full 120 seconds. Wall times include observed failures and run "
                 "through CLI exit. Subsequent core cleanup and grading are excluded. "
                 "Lower times are better. The p95 uses nearest rank with at least 20 observations.")
    lines.append(_table(["Client", "Mean with penalty (s)", "Wall sample", "p50 (s)", "p95 (s)"], (
        [CLIENT[c], _fmt(s["charged"], 2), s["elapsed"][2], _fmt(s["elapsed"][0], 2), _fmt(s["elapsed"][1], 2)]
        for c, s in totals.items())))
    if len(groups) > 1:
        lines.extend(["## Paired results", "Compare matching tasks and seeds. Each one-sided pass is a win for that client. "
                      "Both passing or both missing is a tie. Unmatched attempts stay in the main results.",
                      _table(["A", "B", "Pairs", "A only", "Both passed", "Neither passed", "B only", "Unmatched"], _paired(groups))])
    lines.extend(["## Task detail", "Each cell gives verified passes per attempt and median observed seconds. N/A means no observation. "
                  "A few variants per task cannot establish a general advantage.",
                  _table(["Task", *(CLIENT[c] for c in totals)], (
                      [TASK[name], *(_timings([r for (task, _), r in g.items() if task == name]) for g in groups.values())]
                      for name in NAMES))])
    missed = list(_misses(groups))
    if missed:
        lines.extend(["Each unsuccessful attempt may miss several checks. A stop before evaluation can leave no check results.",
                      _table(["Task", "Client", "Misses", "Failed checks"], missed)])
    rows = [*data["runs"], *data.get("recovery", [])]
    if any("approvals" in r for r in rows):
        approvals = []
        for task in NAMES:
            for cut in ([False, True] if task == "recover-target" else [False]):
                group = [r for r in rows if r["client"] == "goolux" and r["task"] == task and r.get("cut") == cut]
                if not group:
                    continue
                observed = [r for r in group if r.get("denials") is not None and r.get("approvals") is not None]
                denied = [r for r in observed if r["denials"]]
                approvals.append([TASK[task] + (" (interrupted)" if cut else ""), f"{len(observed)}/{len(group)}",
                                  sum(r["approvals"] for r in observed), sum(r["denials"] for r in observed),
                                  len(denied), sum(r["status"] != "pass" for r in denied)])
        lines.extend(["## Goolux command approvals",
                      "All clients ran under the same Mac file and network restrictions. Goolux also asked its "
                      "terminal operator about commands. A fixed list allowed individual actions on synthetic inputs. "
                      "This can reject legitimate work, including running tests on changed code. Other clients did not "
                      "use this operator. These are results for the tested configurations. A denial and a miss in the "
                      "same attempt do not establish the cause of the miss.",
                      _table(["Task", "Observed", "Allowed", "Denied", "Attempts with a denial", "Misses among these"], approvals)])
    lines.extend(["## Model work", "![Model calls per attempt and generated tokens per verified pass, lower is better at similar accuracy](usage.svg)",
                  "Counts include unsuccessful attempts. Parentheses show measured calls over all calls, or measured attempts for tools. "
                  "Output per pass requires at least one pass, recorded requests on every attempt and complete output counts. "
                  "Cache counts reflect what the server reported.",
                  _table(["Client", "Calls", "Tool events", "Input", "Cached", "Output", "Output / pass"], (
                      [CLIENT[c], s["calls"], *(_sample(s[k]) for k in ("tool_calls", "tokens_in", "tokens_cached", "tokens_out")),
                       _fmt(s["per_pass"], 1)] for c, s in totals.items())),
                  "Time to first token (TTFT) measures the proxy's wait for streamed text, reasoning or tool data. Lower is faster. "
                  "Visible text can arrive later. Higher generation speed means more output tokens per second. "
                  "Neither measure alone establishes task efficiency. Shared memory use and cost were not attributed to individual clients.",
                  _table(["Client", "TTFT sample", "p50 (ms)", "p95 (ms)", "Speed sample", "Median tok/s"], (
                      [CLIENT[c], s["ttft"][2], _fmt(s["ttft"][0]), _fmt(s["ttft"][1]), s["speed"][2], _fmt(s["speed"][0])]
                      for c, s in totals.items()))])
    lines.extend(_recovery(data, groups))
    # Only publish version numbers and the protocol hash from the input metadata.
    lines.append("## Run identity")
    versions = []
    for c in groups:
        numbers = re.findall(r"(?<![\d.])\d+\.\d+\.\d+(?:a\d+)?(?![\d.])", data["versions"][c])
        versions.append(f"{CLIENT[c]} {' / '.join(numbers) or 'N/A'}")
    lines.append(" · ".join(versions))
    lines.append(f"Protocol SHA-256 `{data['protocol']}`")
    if (out / "trials.json").is_file():
        lines.append("[Download the sanitized attempts](trials.json)")
    out.mkdir(parents=True, exist_ok=True)
    for kind in ("completions", "outcomes", "usage"):
        (out / f"{kind}.svg").write_text(_chart(kind, mode, totals), encoding="utf-8")
    (out / "README.md").write_text("\n\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("observations", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    write(json.loads(args.observations.read_text(encoding="utf-8")), args.output)
