"""Exercise the coding judges with trusted, synthetic solutions and known mistakes."""

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

from . import coding

SEEDS = [0, 101, 223, 347]
DEBUG, EDIT = coding.NAMES
HANDOFF = ["DONE — fixed stock/ledger.py and stock/report.py."]


def _known_example(files, source):
    """Only for the literal example programs in this test module."""
    with tempfile.TemporaryDirectory() as home:
        for path, content in files.items():
            target = Path(home, path)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(content)
        driver = "import sys\nsys.path.insert(0, '.')\n" + source + "\nprint('checks completed')\n"
        run = subprocess.run([sys.executable, "-IBS", "-"], cwd=home, text=True, input=driver, capture_output=True, timeout=5)
        return run.returncode == 0 and run.stdout.strip() == "checks completed"


def _fix(seed):
    files, _ = coding.make(DEBUG, seed)
    site, sku, rev, units, removed = coding._fields(seed)
    files["stock/ledger.py"] = f"""def current(events):
    live = {{}}
    for row in sorted(events, key=lambda r: r["{rev}"]):
        pair = (row["{site}"], row["{sku}"])
        if row["{removed}"]:
            live.pop(pair, None)
        else:
            live[pair] = row
    return live
"""
    files["stock/report.py"] = f"""from .ledger import current

def totals(events):
    answer = {{}}
    for (site, _), row in current(events).items():
        answer[site] = answer.get(site, 0) + row["{units}"]
    return answer
"""
    return files


VISIBLE = """import unittest
result = unittest.TextTestRunner().run(unittest.TestLoader().discover('tests'))
if result.testsRun != 3 or not result.wasSuccessful():
    raise AssertionError("visible tests failed")
"""


@pytest.mark.parametrize("seed", SEEDS)
def test_stock_feed_visible_hidden_and_handoff(seed):
    files, prompts = coding.make(DEBUG, seed)
    assert len(prompts) == 1
    assert not _known_example(files, VISIBLE)
    assert not coding.judge(DEBUG, seed, files, HANDOFF, _known_example)["regressions"]
    assert coding.checkpoint(DEBUG, seed, 0, files) == coding.between(DEBUG, seed, 0, files) == {}

    good = _fix(seed)
    assert _known_example(good, VISIBLE)
    assert all(coding.judge(DEBUG, seed, good, HANDOFF, _known_example).values())
    assert not coding.judge(DEBUG, seed, good, ["DONE"], _known_example)["handoff"]
    assert coding.judge(DEBUG, seed, good, ["**Done** ledger.py, report.py"], _known_example)["handoff"]
    assert not coding.judge(DEBUG, seed, good, ["DONE old-ledger.py, report.py"], _known_example)["handoff"]
    for path in ("stock/ledger.py", "stock/report.py"):
        partial = {**good, path: files[path]}
        assert not coding.judge(DEBUG, seed, partial, HANDOFF, _known_example)["regressions"]


@pytest.mark.parametrize("seed", SEEDS)
def test_visible_pass_does_not_imply_hidden_pass(seed):
    files = _fix(seed)
    _, _, _, units, _ = coding._fields(seed)
    # A regression on live zero rows passes the visible suite.
    files["stock/report.py"] = files["stock/report.py"].replace(
        "        answer[site]", f'        if row["{units}"] == 0:\n            continue\n        answer[site]'
    )
    assert _known_example(files, VISIBLE)
    assert not coding.judge(DEBUG, seed, files, HANDOFF, _known_example)["regressions"]


@pytest.mark.parametrize("path", ["tests/test_stock.py", "stock/__init__.py", "README.md", "unrelated.py"])
def test_tampered_project_rejected_before_execution(path):
    changed = {**_fix(101), path: "changed"}
    result = coding.judge(DEBUG, 101, changed, HANDOFF, lambda *_: pytest.fail("must not execute"))
    assert not result["workspace"] and not result["regressions"]


def _change_cell(files, path, key, index, value):
    lines = files[path].splitlines()
    line, = [line for line in lines if line.startswith(key + ",")]
    cells = line.split(",")
    cells[index] = str(value)
    lines[lines.index(line)] = ",".join(cells)
    return {**files, path: "\n".join(lines) + "\n"}


def _assess(seed, files, answers):
    return coding.judge(EDIT, seed, files, answers, lambda *_: pytest.fail("no Python code in this fixture"))


@pytest.mark.parametrize("seed", SEEDS)
def test_dispatcher_update_requires_reread_and_precise_target(seed):
    files, prompts = coding.make(EDIT, seed)
    first, second = prompts
    # Resolve the target from the same instructions and registry the client receives.
    site = re.search(r"find (\w+)'s live", first)[1]
    key = re.search(r"service = ([a-z]+,[a-z]+,[a-z]+),", first)[1]
    priority = int(re.search(r"priority to (\d+)", first)[1])
    bump = int(re.search(r"floor plus (\d+)", second)[1])
    table = json.loads(files["boards.json"])[site]
    path, decoy = table["live"], table["preview"]
    assert not all(coding.checkpoint(EDIT, seed, 0, files).values())
    stage = _change_cell(files, path, key, 5, priority)
    assert coding.checkpoint(EDIT, seed, 0, stage) == {"first_edit": True}
    assert not coding.checkpoint(EDIT, seed, 0, _change_cell(stage, decoy, key, 5, priority))["first_edit"]
    update = coding.between(EDIT, seed, 0, stage)
    assert set(update) == {path} and update == coding.between(EDIT, seed, 0, stage)
    assert stage == _change_cell(files, path, key, 5, priority)
    assert coding.between(EDIT, seed, 1, stage) == coding.checkpoint(EDIT, seed, 1, stage) == {}
    assert coding.between(EDIT, seed, 0, {}) == {}
    changed = {**stage, **update}
    assert changed[path].splitlines()[1] == "west,am,parcel,11,41,2"
    target = changed[path].splitlines()[-1].split(",")
    assert ",".join(target[:3]) == key and int(target[-1]) == priority
    limit = int(target[3]) + bump
    assert limit != int(target[4])
    answers = [f"DONE changed {path}", f"DONE {path} now has limit {limit}."]
    good = _change_cell(changed, path, key, 4, limit)
    assert all(_assess(seed, good, answers).values())
    assert not _assess(seed, good, answers[:1])["handoff"]
    assert not _assess(seed, good, [answers[0], f"DONE {path} limit {limit}0"])["handoff"]
    stale = _change_cell(stage, path, key, 4, limit)
    for failed in (stage, changed, stale, _change_cell(good, path, key, 5, 2)):
        assert not _assess(seed, failed, answers)["updated_live_row"]
    for failed in (_change_cell(good, decoy, key, 4, limit), {**good, "notes.txt": "extra"}):
        assert not _assess(seed, failed, answers)["workspace"]


def test_seeds_use_distinct_examples_and_stable_ground_truth():
    for name in coding.NAMES:
        samples = [coding.make(name, seed) for seed in SEEDS]
        assert len({json.dumps(item) for item in samples}) == len(SEEDS)
        assert [coding.make(name, seed) for seed in SEEDS] == samples
    assert len({coding._regressions(seed) for seed in SEEDS}) == len(SEEDS)
