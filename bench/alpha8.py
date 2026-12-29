"""Rebuild the alpha 8 benchmark figures from anonymous numeric observations."""
import argparse
import json
import math
import statistics
from collections import Counter
from pathlib import Path

LABELS = {
    "goolux": "goolux a8", "goolux-b": "goolux a7", "codex": "Codex CLI",
    "opencode": "OpenCode", "pi-bolt": "Pi-Bolt", "aider": "Aider",
}
CASES = ["arithmetic", "structured-answer", "read-a-value", "small-edit", "fix-a-bug", "missing-file"]
METRICS = ("tokens_in", "tokens_out", "tokens_cached", "ttft_ms", "generation_tps")


def number(value):
    if value is None or (type(value) in (int, float) and math.isfinite(value) and value >= 0):
        return value
    raise ValueError("Expected a numeric observation")


def export(folder):
    """Never copy answers, logs, addresses, CLI arguments, model identifiers or error text."""
    source = json.loads((folder / "results.json").read_text())
    if not source.get("finished_at") or source["repeat"] != 3 or source["timeout"] != 90:
        raise ValueError("Expected a completed three-repeat suite with a 90 second timeout")
    rows = []
    for r in source["runs"]:
        h, task, run = r["harness"], r["case"], r["run"]
        if h not in LABELS or task not in CASES or type(run) is not int or not 1 <= run <= 3:
            raise ValueError("Unexpected case")
        if r["status"] not in ("pass", "fail") or r.get("refused_other_model"):
            raise ValueError("Inspect excluded cases and routing before comparison")
        path = folder / "logs" / h / f"{task}-{run}.calls.jsonl"
        calls = []
        for line in path.read_text().splitlines():
            c = json.loads(line)
            if c.get("status") == 200 and c["path"].endswith(("/completions", "/responses")):
                calls.append({k: number(c.get(k)) for k in METRICS})
        if len(calls) != r["model_calls"]:
            raise ValueError("Unmatched call count")
        status = "timeout" if any(t["error"] == "still running after 90 s" for t in r["turns"]) else r["status"]
        rows.append(dict(harness=h, case=task, run=run, status=status, wall_s=number(r["wall_seconds"]),
                         busy_s=number(r["busy_seconds"]), failed_calls=number(r["failed_model_calls"]),
                         tools=number(r["tool_calls"]), calls=calls))
    return rows


def validate(rows):
    expected = {(h, c, i) for h in LABELS for c in CASES for i in (1, 2, 3)}
    if len(rows) != len(expected) or {(r["harness"], r["case"], r["run"]) for r in rows} != expected:
        raise ValueError("Missing or duplicate observation")


def summary(rows):
    validate(rows)
    result = {}
    for h in LABELS:
        runs = [r for r in rows if r["harness"] == h]
        counts = Counter(r["status"] for r in runs)
        times = sorted(r["wall_s"] for r in runs)
        calls = [c for r in runs for c in r["calls"]]
        stats = dict(n=len(runs), passed=counts["pass"], failed=counts["fail"], timeout=counts["timeout"],
                     wall_s=round(sum(times), 3), median_s=statistics.median(times), max_s=max(times),
                     calls=len(calls), failed_calls=sum(r["failed_calls"] for r in runs))
        for k in METRICS:
            values = [c[k] for c in calls if c[k] is not None]
            stats[k + "_n"] = len(values)
            if k.startswith("tokens"):
                stats[k] = sum(values) if calls and len(values) == len(calls) and not stats["failed_calls"] else None
            else:
                stats[k] = statistics.median(values) if values else None
        result[h] = stats
    return result


def chart(stats, heading, caption, columns):
    """Two zero-based linear scales with numeric labels and a fixed row order."""
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1040 450" role="img" aria-labelledby="title desc">',
           f'<title id="title">{heading}</title><desc id="desc">{caption}</desc>',
           '<rect width="1040" height="450" rx="20" fill="#0b1220"/>',
           '<g font-family="DejaVu Sans, sans-serif" fill="#f4f8ff">']

    def text(x, y, value, size=17, fill="#f4f8ff", bold=False, edge="start"):
        weight = 700 if bold else 400
        svg.append(f'<text x="{x}" y="{y}" fill="{fill}" font-size="{size}" font-weight="{weight}" '
                   f'text-anchor="{edge}">{value}</text>')

    text(30, 43, heading, 26, bold=True)
    text(30, 75, caption, 16, "#b4c7db")
    for i, h in enumerate(LABELS):
        text(30, 164 + 46*i, LABELS[h], 18, bold=(i == 0))
    for j, (key, label, fmt) in enumerate(columns):
        x = 186 + 419*j
        text(x, 120, label, 16, "#c4d9ed", True)
        limit = 18 if key == "passed" else max([s[key] or 0 for s in stats.values()] + [1])
        for i, h in enumerate(LABELS):
            value = stats[h][key]
            y = 150 + 46*i
            color = ("#43ceff", "#66a6ff")[j] if i < 2 else "#7e94af"
            svg.append(f'<rect x="{x}" y="{y}" width="270" height="15" rx="4" fill="#1e3047"/>')
            if value:
                svg.append(f'<rect x="{x}" y="{y}" width="{270*value/limit:.2f}" height="15" rx="4" fill="{color}"/>')
            text(x + 380, y + 14, fmt.format(value) if value is not None else "n/a", edge="end")
    svg.append("</g></svg>")
    return "\n".join(svg) + "\n"


def completion_curve(rows):
    """Number of independently passing attempts within each wall-time budget."""
    validate(rows)
    curves = {}
    for h in LABELS:
        times = sorted(number(r["wall_s"]) for r in rows
                       if r["harness"] == h and r["status"] == "pass" and r["wall_s"] <= 90)
        curves[h] = [(0, 0), *((t, n) for n, t in enumerate(times, 1)), (90, len(times))]
    return curves


def completion_svg(rows):
    curves = completion_curve(rows)
    colors = ["#4cdaff", "#ad94ff", "#f5b957", "#66d49a", "#ff859b", "#d9e2eb"]
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1040 530" role="img" aria-labelledby="title desc">',
           '<title id="title">Verified completions by time budget</title>',
           '<desc id="desc">Each line counts passing attempts that finished within the time on the horizontal axis. '
           'All 18 attempts per client remain in the denominator.</desc>',
           '<rect width="1040" height="530" rx="20" fill="#0b1220"/>',
           '<g font-family="DejaVu Sans, sans-serif" fill="#f4f8ff" font-size="16">']

    def text(x, y, value, attrs=""):
        svg.append(f'<text x="{x}" y="{y}" {attrs}>{value}</text>')

    text(30, 44, "Verified completions by time budget", 'font-size="26" font-weight="bold"')
    text(30, 76, "6 tasks × 3 attempts per client  /  Same local model  /  90 seconds per attempt", 'fill="#b4c7db"')
    for n in range(0, 19, 3):
        y = 440 - 18*n
        text(55, y + 5, n, 'text-anchor="end"')
        svg.append(f'<path d="M70 {y}H745" stroke="#30435c"/>')
    for t in (0, 5, 10, 20, 30, 45, 60, 75, 90):
        x = 70 + 7.5*t
        svg.append(f'<path d="M{x} 116V440" stroke="#28374c"/>')
        text(x, 467, f"{t}s", 'text-anchor="middle"')
    text(782, 121, "Within 90 seconds", 'fill="#b4c7db"')
    for i, (h, color) in enumerate(zip(LABELS, colors, strict=True)):
        y = 163 + 48*i
        svg.append(f'<circle cx="789" cy="{y-5}" r="6" fill="{color}"/>')
        text(806, y, LABELS[h])
        text(1010, y, f"{curves[h][-1][1]}/18", f'text-anchor="end" fill="{color}" font-weight="bold"')
    # Mark each completion, including those where two series share a plateau.
    for i in reversed(range(len(LABELS))):
        h, color = list(LABELS)[i], colors[i]
        path = "M70 440" + "".join(f"H{70 + 7.5*t:.2f}V{440 - 18*n}" for t, n in curves[h][1:])
        dash = ['', '7 4', '3 5', '9 5 2 5', '2 3', '8 7'][i]
        style = f' stroke-dasharray="{dash}"' if dash else ""
        svg.append(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="2.5"{style}/>')
        for t, n in curves[h][1:-1]:
            svg.append(f'<circle cx="{70 + 7.5*t:.2f}" cy="{440 - 18*n}" r="3.3" fill="{color}"/>')
    text(30, 506, "A step means a passing check. Failures and timeouts stay in the denominator.", 'fill="#b4c7db"')
    svg.append("</g></svg>")
    return "\n".join(svg) + "\n"


def render(rows):
    stats = summary(rows)
    return {
        "completions.svg": completion_svg(rows),
        "outcomes.svg": chart(stats, "Six tasks on one local model", "Three attempts per task. Wall time includes failed attempts and timeouts.",
                              [("passed", "Checks passed", "{}/18"), ("median_s", "Median wall time", "{:.2f} s")]),
        "tokens.svg": chart(stats, "Token use across all 18 attempts", "Each column has its own scale. Missing usage is marked n/a. A short attempt can fail.",
                            [("tokens_in", "Input tokens", "{:,}"), ("tokens_out", "Output tokens", "{:,}")]),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--export", type=Path, help="Private output directory from bench.run")
    args = parser.parse_args()
    data = args.directory / "trials.json"
    if args.export:
        rows = export(args.export)
        validate(rows)
        args.directory.mkdir(parents=True, exist_ok=True)
        data.write_text(json.dumps(rows, indent=2, allow_nan=False) + "\n")
    rows = json.loads(data.read_text())
    for filename, drawing in render(rows).items():
        (args.directory / filename).write_text(drawing)
    print(json.dumps(summary(rows), indent=2))
