"""Export only numerical observations and regenerate the public extended comparison."""
import argparse
import json
import math
import statistics
from collections import Counter
from pathlib import Path
from xml.sax.saxutils import escape

from bench.alpha8 import METRICS, number
from bench.extended import CLIENTS, CONTROL, LIMIT, REPEATS, SEED, schedule

LABEL = {"goolux": "goolux a8", "pi-bolt": "Pi-Bolt", "codex": "Codex CLI", "opencode": "OpenCode",
         "aider": "Aider", CONTROL: "goolux a8 · one CLI command"}
BUILD = "goolux 0.1.0a8 (9bb8dffa43a3)"
VERSIONS = {"goolux": BUILD, CONTROL: BUILD, "pi-bolt": "Pi-Bolt 1.6.0, Pi 1.10.0, linux-x64, JIT off",
            "codex": "codex-cli 0.179.0", "opencode": "1.19.6", "aider": "aider 0.86.2"}
FIELDS = ("wall_s", "busy_s", "proxy_s", "outside_s", "failed_calls", "tools")


def validate(rows, control=False):
    expected = [k for k in schedule() if (k[0] == CONTROL) == control]
    if len(rows) != len(expected):
        raise ValueError("Incomplete series")
    for r, key in zip(rows, expected, strict=True):
        if set(r) != {"harness", "case", "run", "status", "calls", *FIELDS}:
            raise ValueError("Unexpected observation fields")
        if (r["harness"], r["case"], r["run"]) != key or type(r["run"]) is not int:
            raise ValueError("Incorrect pairing or trial order")
        if r["status"] not in ("pass", "fail", "timeout") or not isinstance(r["calls"], list):
            raise ValueError("Review exclusions before scoring")
        for field in FIELDS:
            if number(r[field]) is None and field != "tools":
                raise ValueError("Missing timing or count")
        if r["status"] == "pass" and (not r["calls"] or r["wall_s"] > LIMIT):
            raise ValueError("Pass without an in-budget inference")
        for call in r["calls"]:
            if set(call) != set(METRICS):
                raise ValueError("Unexpected call fields")
            for val in call.values():
                number(val)


def export(folder):
    report = json.loads((folder / "results.json").read_text())
    settings = report["settings"]
    if not report.get("finished_at") or settings["versions"] != VERSIONS or (
            settings["seed"], settings["timeout"], settings["repeat"]) != (SEED, LIMIT, REPEATS):
        raise ValueError("Check run provenance")
    if any(not report["warmups"][name]["ok"] or not report["warmups"][name]["model_calls"] for name in VERSIONS):
        raise ValueError("Missing successful warm-up")
    primary, control = [], []
    for r, key in zip(report["runs"], schedule(), strict=True):
        h, task, rep = key
        if (r["harness"], r["case"], r["run"]) != key or r["refused_other_model"]:
            raise ValueError("Different client, case, order or model request")
        log = folder / "logs" / h / f"{task}-{rep}.calls.jsonl"
        calls = []
        for raw in log.read_text().splitlines():
            c = json.loads(raw)
            if c["status"] == 200 and c["path"].endswith(("/completions", "/responses")):
                calls.append({k: number(c.get(k)) for k in METRICS})
        if len(calls) != r["model_calls"] or any(
                sum(c[k] or 0 for c in calls) != r[k] for k in ("tokens_in", "tokens_out", "tokens_cached")):
            raise ValueError("Proxy and report disagree")
        dst = control if h == CONTROL else primary
        dst.append(dict(harness=h, case=task, run=rep, status=r["status"], wall_s=r["wall_seconds"],
                        proxy_s=r["model_seconds"], busy_s=r["busy_seconds"], outside_s=r["outside_model_seconds"],
                        failed_calls=r["failed_model_calls"], tools=r["tool_calls"], calls=calls))
    validate(primary)
    validate(control, True)
    return primary, control


def distribution(samples):
    values = sorted(x for x in samples if x is not None)
    if not values:
        return None, None, 0
    tail = values[math.ceil(.95 * len(values)) - 1] if len(values) >= 20 else None
    return round(statistics.median(values), 4), tail, len(values)


def stats(rows):
    calls = [c for r in rows for c in r["calls"]]
    counts = Counter(r["status"] for r in rows)
    out = dict(n=len(rows), passed=counts["pass"], failed=counts["fail"], timeout=counts["timeout"],
               wall_total=round(sum(r["wall_s"] for r in rows), 3), calls=len(calls),
               failed_calls=sum(r["failed_calls"] for r in rows))
    for k in ("wall_s", "outside_s", "proxy_s"):
        out[k], out[k + "_p95"], _ = distribution(r[k] for r in rows)
    for k in ("ttft_ms", "generation_tps"):
        out[k], out[k + "_p95"], out[k + "_n"] = distribution(c[k] for c in calls)
    for k in ("tokens_in", "tokens_out", "tokens_cached", "tools"):
        src = rows if k == "tools" else calls
        values = [s[k] for s in src if s[k] is not None]
        out[k] = sum(values) if values else None
        out[k + "_n"] = len(values)
    return out


def rollup(rows):
    validate(rows)
    return {h: stats([r for r in rows if r["harness"] == h]) for h in CLIENTS}

INK = "#f2f6fd"
MUTED = "#afc2db"
AXIS = "#31445b"
BLUE = "#50b9ff"
GREEN = "#50dbbd"
GOLD = "#ffc574"
RED = "#ff95a1"


class Chart:
    width = 1040

    def __init__(self, title, detail, height=532):
        self.parts = [
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {self.width} {height}" '
            f'width="{self.width}" height="{height}" role="img" aria-labelledby="title description">',
            f'<title id="title">{escape(title)}</title><desc id="description">{escape(detail)}</desc>',
            '<rect width="100%" height="100%" rx="18" fill="#0b1423"/>',
            '<g font-family="DejaVu Sans, sans-serif" font-variant-numeric="tabular-nums">',
        ]
        self.text(34, 46, title, 28, bold=True)
        self.text(35, 80, detail, 17, MUTED)

    def text(self, x, y, label, size=18, color=INK, anchor="start", bold=False):
        self.parts.append(f'<text x="{x}" y="{y}" text-anchor="{anchor}" font-size="{size}" '
                          f'font-weight="{700 if bold else 400}" fill="{color}">{escape(str(label))}</text>')

    def bar(self, x, y, w, h, color, radius=0):
        self.parts.append(f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" '
                          f'rx="{radius}" fill="{color}"/>')

    def svg(self):
        return "\n".join([*self.parts, "</g></svg>", ""])


def completions(rows, totals):
    g = Chart("How many tasks passed by each deadline?",
              "Higher is better. Each step adds one verified pass. All 24 attempts per client stay in the count.", 620)
    x0, width = 206, 604
    for sec in (0, 15, 30, 45, 60, 75, 90):
        x = x0 + width * sec / LIMIT
        g.bar(x, 132, 1, 420, AXIS)
        g.text(x, 119, f"{sec} s", 16, MUTED, "middle")
    g.text(1004, 119, "By 90 s", 16, MUTED, "end")
    for i, (h, s) in enumerate(totals.items()):
        y = 199 + i * 88
        g.text(35, y - 22, LABEL[h], 20, bold=True)
        g.text(1004, y - 21, f"{s['passed']} / {s['n']}", 22, GREEN, "end", True)
        g.bar(x0, y, width, 1, AXIS)
        g.bar(x0, y - 64, width, 1, AXIS)
        points = [f"M {x0} {y}"]
        times = sorted(r["wall_s"] for r in rows if r["harness"] == h and r["status"] == "pass")
        for j, t in enumerate(times, 1):
            points.append(f"H {x0 + width * t / LIMIT:.2f} V {y - 64 * j / s['n']:.2f}")
        path = " ".join(points) + f" H {x0 + width}"
        g.parts.append(f'<path d="{path} V {y} H {x0} Z" fill="{BLUE}" opacity="0.16"/>')
        g.parts.append(f'<path d="{path}" fill="none" stroke="{BLUE}" stroke-width="3" stroke-linejoin="round"/>')
    g.text(35, 594, "Each strip goes from 0 to 24 passes. A flat line means no additional passes in that interval.", 17, MUTED)
    return g.svg()


def outcomes(totals):
    g = Chart("Verified outcomes and elapsed time",
              "More passes are better. Lower times are faster. Times include failed attempts and timeouts.")
    for x, label, color in [(190, "Pass", GREEN), (310, "Fail", RED), (406, "Timeout", GOLD),
                            (574, "Median", BLUE), (1005, "p95", INK)]:
        g.text(x, 132, label, 17, color, "end" if x == 1005 else "start", True)
    for i, (h, s) in enumerate(totals.items()):
        y = 180 + 63 * i
        g.text(35, y, LABEL[h], 19, bold=True)
        g.text(190, y, f"{s['passed']}/{s['n']}", 21, GREEN, bold=True)
        g.text(310, y, s["failed"], 20)
        g.text(406, y, s["timeout"], 20)
        g.text(574, y, f"{s['wall_s']:.2f} s", 19, BLUE)
        g.bar(679, y - 12, 200, 9, AXIS, 4)
        g.bar(679, y - 12, 200 * min(s["wall_s"] / LIMIT, 1), 9, BLUE, 3)
        g.bar(677 + 200 * min(s["wall_s_p95"] / LIMIT, 1), y - 17, 4, 19, INK, 1)
        g.text(1005, y, f"{s['wall_s_p95']:.2f} s", 19, anchor="end")
    g.text(35, 492, "Bars show medians on a 0–90 s scale. The white mark shows p95, the second slowest of 24 trials.", 17, MUTED)
    return g.svg()


def usage(totals):
    g = Chart("Tokens reported by the model",
              "Totals across all attempts. Blue shows input, mint shows output. Each column has its own scale.")
    for x, label in [(200, "Input, including cache"), (650, "Generated output")]:
        g.text(x, 135, label, 18, MUTED, bold=True)
    for i, (h, s) in enumerate(totals.items()):
        y = 183 + i * 62
        g.text(35, y, LABEL[h], 19, bold=True)
        for x, w, k, color in [(200, 276, "tokens_in", BLUE), (650, 209, "tokens_out", GREEN)]:
            scale = max(1, *(d[k] or 0 for d in totals.values()))
            g.bar(x, y - 14, w, 13, AXIS, 5)
            if (val := s[k]) is not None:
                g.bar(x, y - 14, w * val / scale, 13, color, 4)
            label = "N/A" if val is None else f"{val:,}" + ("*" if s[k + "_n"] < s["calls"] else "")
            g.text(x + w + 123, y, label, 18, anchor="end")
    partial = any(s[k + "_n"] < s["calls"] for s in totals.values() for k in ("tokens_in", "tokens_out"))
    note = "* Partial coverage. Check call counts before comparing totals." if partial else "All calls reported token use."
    g.text(35, 492, note + " Input includes cached tokens. No costs inferred.", 17, MUTED)
    return g.svg()


def render(rows):
    totals = rollup(rows)
    return {"completions.svg": completions(rows, totals), "outcomes.svg": outcomes(totals), "usage.svg": usage(totals)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--export", type=Path, help="Read private output from a completed run")
    args = parser.parse_args()
    path = args.folder
    if args.export:
        rows, controls = export(args.export)
        path.mkdir(parents=True, exist_ok=True)
        for name, data in [("trials", rows), ("controls", controls)]:
            (path / f"{name}.json").write_text(json.dumps(data, indent=1) + "\n")
    rows = json.loads((path / "trials.json").read_text())
    validate(json.loads((path / "controls.json").read_text()), True)
    for name, svg in render(rows).items():
        (path / name).write_text(svg)
    print(json.dumps(rollup(rows), indent=2))


if __name__ == "__main__":
    main()
