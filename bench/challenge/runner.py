"""Paired evaluation. Run from bench with the public a10 repository root on PYTHONPATH."""
import argparse
from datetime import UTC, datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import random
import stat
import secrets
import platform
import subprocess
import tempfile
import time

from bench import run
from bench.extended import save

from . import tasks
from .attempt import attempt
from .transport import CLIENTS as INSTALLED, LIMIT, MAX_CALLS, MODEL, PARAMS, Meter
from . import apple_box

# The public CLI's workspace-write shell failed the nested sandbox check on Mac.
CLIENTS = {k: v for k, v in INSTALLED.items() if k != "codex"}

SOURCE = "0f33f972cbf2c86f015ddcea7dd7e815d4a8cdfe"
VERSIONS = {"goolux": "goolux 0.1.0a10 (0f33f972cbf2)", "pi": "1.10.0",
            "pi-bolt": "Pi-Bolt 1.6.0, Pi 1.10.0, darwin-arm64, JIT off",
            "codex": "codex-cli 0.179.0", "opencode": "1.19.6"}
SHARDS = ["513d029c8c267ee07c9d6742dd9958629bb73d4046604524ce3a6734b813120c",
          "419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4"]
FILES = ("PLAN.md", "runner.py", "tasks.py", "coding.py", "transport.py", "attempt.py",
         "apple_box.py", "apple_client.py", "apple_prompts.py")
SHUFFLE = 20261231


def encode(x):
    return json.dumps(x, sort_keys=True, separators=(",", ":")).encode()


def digest(x):
    return hashlib.sha256(x).hexdigest()


def order(series):
    rng = random.Random(SHUFFLE)
    for seed in ((0,) if series == "pilot" else tasks.SEEDS):
        names = list(tasks.NAMES)
        rng.shuffle(names)
        for task in names:
            block = [(name, task, seed, cut) for name in CLIENTS
                     if series != "pilot" or name in ("goolux", "pi-bolt") or task == "control"
                     for cut in ([False, True] if task == "recover-target" else [False])]
            rng.shuffle(block)
            yield from block


def pins(tools):
    here = Path(__file__).parent
    base = Path(run.__file__).parent
    hashes = {f: digest((here / f).read_bytes()) for f in FILES}
    for f in ("run", "extended", "proxy", "responses", "sandbox", "adapters/goolux", "adapters/pibolt",
              "adapters/codex", "adapters/opencode", "adapters/base"):
        hashes["bench/" + f + ".py"] = digest((base / (f + ".py")).read_bytes())
    for f in ("pi-bolt/pi", "pi-bolt/pi-bin", "pi/package-lock.json", "opencode/package-lock.json",
              "codex/package-lock.json", "goolux.app/Contents/Helpers/runtime/goolux",
              "opencode/node_modules/opencode-darwin-arm64/bin/opencode"):
        with (tools / f).open("rb") as binary:
            hashes[f] = hashlib.file_digest(binary, "sha256").hexdigest()
    fixtures = {f"{name}-{seed}": digest(encode(tasks.make(name, seed)))
                for seed in (0, *tasks.SEEDS) for name in tasks.NAMES}
    return dict(source=SOURCE, versions=VERSIONS, model=MODEL, platform="macOS " + platform.mac_ver()[0],
                arch=platform.machine(), cpu="Apple M5 Max", memory_gib=48, runtime="llama.cpp b12977-1579b0254",
                protocol="standalone-cli-loopback-v1", node=subprocess.check_output(
                    ["/opt/homebrew/bin/node", "--version"], text=True).strip(),
                python=platform.python_version(), shards_sha256=SHARDS, sampling=PARAMS,
                request_limit=MAX_CALLS, seconds=LIMIT, shuffle=SHUFFLE, files_sha256=hashes,
                fixtures_sha256=fixtures, orders={k: digest(encode(list(order(k)))) for k in ("pilot", "scored")})


def now():
    return datetime.now(UTC).isoformat(timespec="seconds")


def check_capacity(executable):
    env = {k: os.environ[k] for k in ("PATH", "HOME", "GX_LOCAL_KEY_FILE", "GX_MAC_GATE_STATE") if k in os.environ}
    until = time.monotonic() + 2700
    while time.monotonic() < until:
        result = subprocess.run([executable], env=env, timeout=50)
        if not result.returncode:
            return
        if result.returncode != 1:
            raise RuntimeError("Idle check unavailable")
        time.sleep(30)
    raise RuntimeError("No idle capacity in 45 minutes")


def prefix(data):
    ordered = sorted([*data["runs"], *data["recovery"]], key=lambda r: r["index"])
    expected = list(order(data["series"]))
    if len(ordered) > len(expected):
        raise ValueError("Extra attempts")
    for i, row in enumerate(ordered):
        if (i != row["index"] or expected[i] != (row["client"], row["task"], row["seed"], row["cut"])):
            raise ValueError("Not a contiguous randomized prefix")
    if any(row["cut"] for row in data["runs"]) or any(not row["cut"] for row in data["recovery"]):
        raise ValueError("Wrong arm")
    return len(ordered)


def placeholder(index, name, task, seed, cut):
    recovery = (dict(milestone=None, resumed=None, repeated=None, dispatches=None, extra_turns=None)
                if task == "recover-target" else {})
    return dict(index=index, client=name, task=task, seed=seed, cut=cut, status="interrupted", wall_s=None,
                calls=[], checks={}, tool_calls=None, outcome_declared="other", false_done=False, **recovery)


def series(args, meter, protocol, kind):
    path = args.out / ("pilot.json" if kind == "pilot" else "results.json")
    data = dict(protocol=protocol, series=kind, scripted=False, clients=list(CLIENTS), versions=VERSIONS,
                started=now(), warmups=[], runs=[], recovery=[])
    if path.exists():
        stored = json.loads(path.read_text())
        if any(stored[k] != data[k] for k in ("protocol", "series", "clients", "versions", "scripted")):
            raise ValueError("Incompatible checkpoint")
        data = stored
    position = prefix(data)
    calls = list(order(kind))
    root = args.out / "private" / kind
    if position < len(calls):
        for name, cls in CLIENTS.items():
            if any(row["client"] == name and row.get("connected") for row in data["warmups"]):
                continue
            check_capacity(args.idle)
            root.mkdir(exist_ok=True, parents=True)
            place = Path(tempfile.mkdtemp(prefix="warm-", dir=root))
            row, unsafe = attempt(cls(args.tools), meter, place, "warm", 0)
            row["connected"] = (not unsafe and any(x["status"] == 200 for x in row["calls"])
                                and all(x["loopback"] for x in row["calls"]))
            data["warmups"].append(row)
            save(path, data)
            print(now(), kind, name, "warm", row["status"], row["connected"], flush=True)
            if not row["connected"]:
                raise RuntimeError("Unconfirmed warm-up route")
    for index in range(position, len(calls)):
        name, task, seed, cut = calls[index]
        check_capacity(args.idle)
        group = data["recovery" if cut else "runs"]
        group.append(placeholder(index, name, task, seed, cut))
        save(path, data)
        row, unsafe = attempt(CLIENTS[name](args.tools), meter, root / f"trial{index:03}", task, seed, cut)
        group[-1] = dict(row, index=index, cut=cut)
        save(path, data)
        print(now(), kind, index + 1, "/", len(calls), name, task, "cut" if cut else "base",
              row["status"], row["wall_s"], len(row["calls"]), flush=True)
        if unsafe or any(not c["loopback"] and c["status"] for c in row["calls"]):
            raise RuntimeError("Routing, authorization or availability check failed")
    if "finished" not in data:
        data["finished"] = now()
        save(path, data)
    if kind == "pilot":
        sample = [r for r in data["runs"] if r["client"] in ("goolux", "pi-bolt")]
        if sum(r["status"] == "pass" for r in sample) in (0, len(sample)):
            raise RuntimeError("Pilot floor or ceiling. Review before scoring.")


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tools", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--idle", type=Path)
    parser.add_argument("--series", choices=("freeze", "pilot", "both"), default="freeze")
    args = parser.parse_args()
    args.out, args.tools = args.out.resolve(), args.tools.resolve()
    args.out.mkdir(exist_ok=True, parents=True)
    apple_box.native()
    if any(os.environ.get(n) for n in ("BENCH_URL", "BENCH_KEY", "BENCH_MODEL")):
        raise ValueError("Remove prior routing overrides")
    if not args.out.is_relative_to("/private/tmp") or not args.tools.is_relative_to("/private/tmp"):
        raise ValueError("Use a fresh temporary profile root")
    with (args.out / ".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        manifest = pins(args.tools)
        protocol = digest(encode(manifest))
        print("Protocol", protocol, flush=True)
        frozen = args.out / "manifest.json"
        with tempfile.TemporaryDirectory(dir=args.out) as tmp:
            proof = apple_box.network_proof(Path(tmp) / "proof")
            for name, cls in INSTALLED.items():
                adapter = cls(args.tools)
                expected = VERSIONS[name]
                raw = apple_box.version(adapter, Path(tmp) / name)
                if name == "goolux" and raw == expected.split(" (")[0]:
                    raw = adapter.version()
                if raw != expected:
                    raise ValueError(f"Wrong version for {name}")
        if args.series == "freeze":
            with frozen.open("x") as out:
                json.dump(manifest, out, indent=2)
            return
        if not args.idle or json.loads(frozen.read_text()) != manifest:
            raise ValueError("Need idle check and exact frozen manifest")
        check_capacity(args.idle)
        fd = os.open(os.environ["GX_LOCAL_KEY_FILE"], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, "r", encoding="ascii") as source:
            st = os.fstat(source.fileno())
            if (not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or stat.S_IMODE(st.st_mode) != 0o600
                    or st.st_nlink != 1 or not 0 < st.st_size <= 2048):
                raise RuntimeError("Unsafe credential file")
            key = source.read(2049).strip()
            if not key or not key.isprintable():
                raise RuntimeError("Invalid credential")
        audit = apple_box.Loopback()
        meter = Meter(args.out, apple_box.ENDPOINT, key, MODEL, secrets.token_hex(12)).start()
        del key
        complete = False
        try:
            series(args, meter, protocol, "pilot")
            if args.series == "both":
                if pins(args.tools) != manifest:
                    raise ValueError("Protocol changed during pilot")
                series(args, meter, protocol, "scored")
                if pins(args.tools) != manifest:
                    raise ValueError("Protocol changed during comparison")
            complete = True
        finally:
            meter.stop()
            save(args.out / ("transport-" + secrets.token_hex(6) + ".json"),
                 dict(protocol=protocol, verification=proof, connections=audit.count,
                      refused=audit.denied, requests=meter.number, complete=complete, scope=args.series))


if __name__ == "__main__":
    main()
