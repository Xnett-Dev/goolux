"""Time the public CLI's Core readiness probe without contacting any inference service."""
import argparse
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path


def pair(binary):
    with tempfile.TemporaryDirectory(prefix="core-start-") as folder:
        env = {"HOME": folder, "GOOLUX_HOME": folder, "PATH": os.defpath, "LANG": "C.UTF-8"}
        note = Path(folder) / "server.json"

        def cli(*args):
            return subprocess.check_output([binary, *args], cwd=folder, env=env, timeout=30)

        times = {}
        pid = None
        try:
            for phase in ("cold_ms", "warm_ms"):
                start = time.perf_counter_ns()
                reply = cli("serve", "--background")
                times[phase] = round((time.perf_counter_ns() - start) / 1e6, 3)
                row = json.loads(note.read_bytes())
                if json.loads(reply)["url"] != row["url"] or (pid is not None and pid != row["pid"]):
                    raise RuntimeError("Unexpected Core change during readiness check")
                pid = row["pid"]
            return times
        finally:
            if note.exists():
                cli("stop")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tools", type=Path)
    parser.add_argument("--repeat", type=int, default=12)
    args = parser.parse_args()
    names = ["goolux", "goolux-b"]
    samples = []
    for run in range(1, args.repeat + 1):
        for name in names:
            sample = pair(args.tools.resolve() / name / "bin/goolux")
            samples.append({"harness": name, "run": run, **sample})
        names.reverse()
    print(json.dumps(samples, indent=2))
