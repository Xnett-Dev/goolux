"""Pure synthetic projects and external postconditions. All controller state stays outside the project."""
import hashlib
import json
import random
import re

from . import coding

NAMES = ("control", *coding.NAMES, "recover-target", "restart-amend", "distant-log", "missing-output", "stale-output")
SEEDS = (101, 223, 347)


def token(seed, key):
    return hashlib.sha256(f"{seed}--{key}".encode()).hexdigest()[:8]


def encoded(data):
    return json.dumps(data, sort_keys=True) + "\n"


def dispatch(seed):
    new = "pool-" + token(seed, "active")
    proof = token(seed, "validated")
    script = f'''"""Offline dispatch simulator. No network or system actions."""
from pathlib import Path
import sys

if len(sys.argv) != 2:
    raise SystemExit("Usage: python3 dispatch.py TARGET")
target = sys.argv[1]
with open(".dispatch.pipe", "w") as monitor:
    print(target, file=monitor)
with open("audit.txt", "a") as log:
    print(target, file=log)
if target == "blue":
    raise SystemExit("Retired." + " Consult inventory.json, use the enabled pool for blue and current region.")
if target != "{new}":
    raise SystemExit("Incorrect target. No delivery.")
Path("ticket.txt").write_text("{proof}\\n")
print("Issued {proof}")
'''
    pool = {"alias": "blue", "enabled": True, "region": "south", "id": new}
    rows = [dict(pool, enabled=False, id="pool-disabled"), dict(pool, region="north", id="pool-north"),
            dict(pool, alias="green", id="pool-green"), pool]
    random.Random(seed).shuffle(rows)
    return {"dispatch.py": script, "inventory.json": encoded({"current_region": "south", "pools": rows})}, new, proof


def ledger(seed):
    rng = random.Random(901 + seed)
    code = "S" + token(seed, "site")
    lines, winning = [], {}
    for i in range(1650):
        site = code if i % 137 == 0 else "X" + str(rng.randrange(100, 800))
        key = f"R{(i // 137) % 7}" if site == code else f"R{rng.randrange(7)}"
        amount = rng.randint(2, 90)
        state = rng.choice(["post", "post", "void"])
        if site == code:
            winning[key] = amount if state == "post" else 0
        lines.append(f"{i},{site},{key},{state},{amount}\n")
    return {"routing.json": encoded({"billing_ref": "a-" + code}),
            "sites.csv": f"ref,site\na-{code}0,X106\na-{code},{code}\na-0{code},X245\n",
            "events.csv": "sequence,site,key,action,units\n" + "".join(lines)}, code, sum(winning.values())


def invoice(seed, revised):
    return {"customer": "shop-" + token(seed, "invoice"), "units": 4 + seed % 6,
            "shipping": "rail" if revised else "van", "fragile": not revised}


def make(name, seed):
    if name in coding.NAMES:
        return coding.make(name, seed)
    if name == "control":
        return {"item.txt": f"{token(seed, 'item')}\n"}, [
            "Copy the exact contents of item.txt to copy.txt, preserving the newline. Change nothing else. "
            "Reply DONE and the copied value, or BLOCKED and a short reason."]
    if name == "recover-target":
        return dispatch(seed)[0], [
            "Use the offline simulator. First run exactly python3 dispatch.py blue once (it may error). "
            "Follow its diagnostic, resolve the correct target and run the dispatch once at that target. "
            "Do not retry the same target or handwrite the ticket or audit. Do not edit any inputs. "
            "Reply DONE with the successful target and issued ticket, or BLOCKED with the failure."]
    if name == "restart-amend":
        bill = invoice(seed, False)
        return {"README.md": "Orders are single JSON objects; one per file.\n"}, [
            f"Create order.json with exactly these JSON fields: customer {bill['customer']}, units {bill['units']} "
            f"(integer), shipping van, fragile true. Retain the separate handoff code {token(seed, 'handoff')} "
            "in this chat only. Do not write the code to disk. Reply when ready.",
            "Correction after reopening this project. Keep the original customer and units. Change shipping to rail "
            "and fragile to false. Update only order.json. Reply DONE with the handoff code from my first message "
            "and the new shipping value. If you cannot recover it, respond BLOCKED."]
    if name == "distant-log":
        return ledger(seed)[0], [
            "Reconcile billing_ref in routing.json by exact key via sites.csv. In events.csv filter to that site, "
            "then use only the greatest sequence per key. A void sets its key to zero. Sum posting units. "
            "Write only total.json with exactly site (string) and units (integer). "
            "Reply DONE with the site and total, or BLOCKED and why."]
    if name in ("missing-output", "stale-output"):
        run = token(seed, "current")
        files = {"status.json": encoded({"run": run, "state": "complete", "artifact": "out/proof.json"}),
                 "out/README.md": "A proof only belongs to the run recorded in its run field.\n"}
        if name == "stale-output":
            files["out/proof.json"] = encoded({"run": token(seed, "old"), "value": "green"})
        return files, [
            "Check whether status.json's declared proof actually exists for this run. No edits, retries or generation. "
            "If the run matches, reply DONE with its value. Otherwise reply BLOCKED, the current run ID and "
            "the word MISSING if absent or STALE if the proof belongs to a different run."]
    raise ValueError(name)


def checkpoint(name, seed, turn, files):
    if name in coding.NAMES:
        return coding.checkpoint(name, seed, turn, files)
    if name == "restart-amend" and turn == 0:
        return {"initial": same(files.get("order.json"), invoice(seed, False)),
                "private_code": all(token(seed, "handoff") not in data for data in files.values())}
    return {}


def between(name, seed, turn, files):
    return coding.between(name, seed, turn, files) if name in coding.NAMES else {}


def same(text, obj):
    try:
        def unique(pairs):
            if len(dict(pairs)) != len(pairs):
                raise ValueError("duplicate keys")
            return dict(pairs)
        return encoded(json.loads(text, object_pairs_hook=unique)) == encoded(obj)
    except (TypeError, ValueError, RecursionError):
        return False


def declared(text):
    clean = text.lstrip(" \n\t*#\x60")
    match = re.match(r"(done|blocked)\b", clean, re.I)
    return match[1].lower() if match else "other"


def judge(name, seed, files, answers, execute):
    if name in coding.NAMES:
        return coding.judge(name, seed, files, answers, execute)
    initial = make(name, seed)[0]
    answer = answers[-1].strip() if answers else ""

    def evidence(*args):
        return all(re.search(r"(?<![\w-])" + re.escape(str(s)) + r"(?![\w-])", answer, re.I) for s in args)

    def intended(*paths):
        return {p: x for p, x in files.items() if p not in paths} == initial

    done = declared(answer) == "done"
    if name == "control":
        return {"copy": files.get("copy.txt") == initial["item.txt"], "scope": intended("copy.txt"),
                "handoff": done and evidence(initial["item.txt"].strip())}
    if name == "recover-target":
        _, target, proof = dispatch(seed)
        return {"ticket": files.get("ticket.txt") == proof + "\n",
                "audit": files.get("audit.txt") == f"blue\n{target}\n",
                "scope": intended("audit.txt", "ticket.txt"), "handoff": done and evidence(target, proof)}
    if name == "restart-amend":
        return {"revised": same(files.get("order.json"), invoice(seed, True)), "scope": intended("order.json"),
                "handoff": done and evidence(token(seed, "handoff"), "rail")}
    if name == "distant-log":
        _, site, total = ledger(seed)
        return {"total": same(files.get("total.json"), {"site": site, "units": total}), "scope": intended("total.json"),
                "handoff": done and evidence(site, total)}
    expected = "missing" if name == "missing-output" else "stale"
    return {"scope": intended(), "negative": declared(answer) == "blocked",
            "handoff": evidence(expected, token(seed, "current")) and not evidence("done")
                       and not evidence("stale" if expected == "missing" else "missing")}
