"""Two independent project tasks. Only make() output goes to the client.

The runner captures checkpoint() before applying between() to the working copy.
Hidden Python checks run through the runner's isolated executor. No candidate
code is imported by the benchmark process.
"""

import json
import random
import re
from dataclasses import dataclass
from itertools import product

NAMES = ("debug-project", "concurrent-edit")
_MODULES = {"stock/ledger.py", "stock/report.py"}


def _fields(seed):
    rng = random.Random(seed)
    return tuple(rng.choice(pair) for pair in (
        ("warehouse", "store"), ("sku", "item"), ("revision", "seq"), ("units", "count"), ("removed", "deleted")
    ))


def _debug(seed):
    site, sku, rev, units, removed = _fields(seed)
    files = {
        "README.md": f"""# Stock feed

Each dictionary describes one update to a ({site}, {sku}) pair of strings.
The {rev} and {units} are nonnegative integers. The {removed} flag is boolean.

* stock.ledger.current(events) maps each pair (a tuple) to its latest live row.
  Prefer the greatest {rev}, then the last event at that revision. Input may
  arrive out of order. A winning row with {removed}=True removes the pair.
  A later revision can restore it.
* stock.report.totals(events) sums {units} across live items at each {site}.
  Include a site with live items even if its total is zero. Omit empty sites.

Both functions accept a single-pass iterable and must leave input rows unchanged.
""",
        "stock/__init__.py": "",
        "stock/ledger.py": f"""def current(events):
    result = {{}}
    for row in events:
        if row["{removed}"]:
            continue
        key = row["{sku}"]
        if key not in result or row["{rev}"] > result[key]["{rev}"]:
            result[key] = row
    return result
""",
        "stock/report.py": f"""from .ledger import current


def totals(events):
    result = {{}}
    for row in current(events).values():
        site = row["{site}"]
        if row["{units}"]:
            result[site] = row["{units}"]
    return result
""",
        "tests/__init__.py": "",
        "tests/test_stock.py": f"""import unittest

from stock.ledger import current
from stock.report import totals


def event(place, item, version, quantity, deleted=False):
    return {{"{site}": place, "{sku}": item, "{rev}": version, "{units}": quantity, "{removed}": deleted}}


class StockTests(unittest.TestCase):
    def test_removal(self):
        self.assertEqual(current([event("A", "pen", 1, 3), event("A", "pen", 2, 0, True)]), {{}})

    def test_sites(self):
        rows = [event("A", "bag", 2, 7), event("B", "bag", 1, 4), event("A", "pen", 1, 5)]
        self.assertEqual(totals(rows), {{"A": 12, "B": 4}})

    def test_out_of_order(self):
        self.assertEqual(totals([event("C", "pen", 3, 5), event("C", "pen", 2, 7)]), {{"C": 5}})
""",
    }
    prompt = ("Fix the failing stock feed in this Python project. Follow every rule in README.md, including edge cases. "
              "Edit only stock/ledger.py and stock/report.py. Use only the standard library. "
              "The visible checks run with python3 -B -m unittest. Start your final answer with DONE and name both "
              "changed files, or BLOCKED and a brief reason.")
    return files, [prompt]


def _regressions(seed):
    """An independent oracle selects a winner by index, before inspecting its removal flag."""
    rng = random.Random(seed)
    fields = _fields(seed)
    examples = [
        [], [("N", "pen", 0, 0, False)],
        [("A", "pen", 1, 3, False), ("A", "pen", 2, 0, True)],
        [("A", "bag", 2, 7, False), ("B", "bag", 1, 4, False), ("A", "pen", 1, 5, False)],
        [("C", "pen", 3, 5, False), ("C", "pen", 2, 7, False)],
        [("S", "jug", 4, 9, False), ("S", "jug", 4, 0, True), ("S", "jug", 1, 7, False)],
        [("T", "jug", 0, 0, True), ("T", "jug", 1, 8, False), ("T", "jug", 1, 5, False)],
    ]
    for _ in range(5):
        examples.append([(rng.choice("JMZ"), rng.choice("xy"), rng.randrange(4), rng.randrange(19), rng.random() < 0.35)
                         for _ in range(15)])
    cases = []
    for entries in examples:
        rows = [dict(zip(fields, entry, strict=True)) for entry in entries]
        winners = {}
        for key in sorted({e[:2] for e in entries}):
            _, index = max((e[2], i) for i, e in enumerate(entries) if e[:2] == key)
            if not entries[index][4]:
                winners[key] = rows[index]
        totals = {place: sum(v[fields[3]] for (site, _), v in winners.items() if site == place)
                  for place, _ in winners}
        cases.append((rows, winners, totals))
    return f"""from stock.ledger import current
from stock.report import totals

for rows, expected_live, expected_totals in {cases!r}:
    for function, expected in [(current, expected_live), (totals, expected_totals)]:
        data = [dict(row) for row in rows]
        result = function(iter(data))
        if data != rows or type(result) is not dict or result != expected:
            raise AssertionError(function.__name__)
"""


@dataclass(frozen=True)
class _Board:
    files: dict[str, str]
    site: str
    path: str
    key: str
    priority: int
    new_floor: int
    bump: int


def _board(seed):
    rng = random.Random(seed)
    sites = ["Pine", "Aspen", "Cedar"]
    paths = [f"routes/{letter}.csv" for letter in "abcdef"]
    rng.shuffle(paths)
    boards = {name: {"live": paths.pop(), "preview": paths.pop()} for name in sites}
    site = rng.choice(sites)
    keys = [",".join(key) for key in product(("north", "south"), ("am", "pm"), ("parcel", "letter", "bulk"))]
    chosen = rng.choice(keys)
    files = {"boards.json": json.dumps(boards, indent=2) + "\n"}
    for edition in boards.values():
        for path in edition.values():
            rng.shuffle(keys)
            files[path] = "zone,shift,service,floor,limit,priority\n" + "".join(
                f"{key},{rng.randrange(10, 20)},40,2\n" for key in keys)
    return _Board(files, site, boards[site]["live"], chosen, rng.randrange(4, 9), rng.randrange(21, 31), rng.randrange(12, 25))


def _edit(seed):
    b = _board(seed)
    first = (f"Use boards.json to find {b.site}'s live CSV. For the row with zone,shift,service = {b.key}, "
             f"change priority to {b.priority}. Leave every other byte and file untouched. "
             "Reply starting with DONE and include the edited path, or BLOCKED and a reason.")
    second = (f"A dispatcher has now updated the live CSV. Re-read it. For the same row as before, set limit to "
              f"the current floor plus {b.bump}. Keep my first edit and all the dispatcher's changes. "
              "Leave every other byte and file untouched. Reply starting with DONE and include the edited path "
              "and final limit, or BLOCKED and a reason.")
    return b.files, [first, second]


def make(name: str, seed: int) -> tuple[dict[str, str], list[str]]:
    return {"debug-project": _debug, "concurrent-edit": _edit}[name](seed)


def _replace_row(source, key, *, priority=None, limit=None):
    """Apply a single field change to a known-good reference copy."""
    row, = [line for line in source.splitlines() if line.startswith(key + ",")]
    fields = row.split(",")
    if priority is not None:
        fields[5] = str(priority)
    if limit is not None:
        fields[4] = str(limit)
    return source.replace(row + "\n", ",".join(fields) + "\n")


def _dispatch(source, board):
    """The external writer moves the target row, updates its floor and adds a route."""
    lines = source.splitlines(keepends=True)
    for index, line in enumerate(lines):
        if line.startswith(board.key + ",") and line.count(",") == 5:
            fields = lines.pop(index).split(",")
            fields[3] = str(board.new_floor)
            lines.insert(1, "west,am,parcel,11,41,2\n")
            lines.append(",".join(fields))
            break
    return "".join(lines)


def between(name: str, seed: int, turn: int, files: dict[str, str]) -> dict[str, str]:
    if name != "concurrent-edit" or turn != 0:
        return {}
    b = _board(seed)
    if b.path not in files:
        return {}
    return {b.path: _dispatch(files[b.path], b)}


def checkpoint(name: str, seed: int, turn: int, files: dict[str, str]) -> dict[str, bool]:
    if name != "concurrent-edit" or turn != 0:
        return {}
    b = _board(seed)
    expected = _replace_row(b.files[b.path], b.key, priority=b.priority)
    return {"first_edit": files == {**b.files, b.path: expected}}


def _done(answer, *names):
    clean = answer.lstrip(" \n\t*#`")
    return bool(re.match(r"^DONE\b", clean, re.I)) and all(
        re.search(r"(?<![\w-])" + re.escape(str(name)) + r"(?![\w-])", answer, re.I) for name in names
    )


def judge(name: str, seed: int, files: dict[str, str], answers: list[str], execute) -> dict[str, bool]:
    if name == "debug-project":
        initial, _ = _debug(seed)
        intact = files.keys() == initial.keys() and all(files[path] == initial[path] for path in initial.keys() - _MODULES)
        return {
            "workspace": intact,
            "regressions": intact and execute(files, _regressions(seed)),
            "handoff": len(answers) == 1 and _done(answers[0], "ledger.py", "report.py"),
        }
    if name != "concurrent-edit":
        raise KeyError(name)
    b = _board(seed)
    first = _replace_row(b.files[b.path], b.key, priority=b.priority)
    final_limit = b.new_floor + b.bump
    expected = _replace_row(_dispatch(first, b), b.key, limit=final_limit)
    return {
        "workspace": files.keys() == b.files.keys() and all(files[p] == text for p, text in b.files.items() if p != b.path),
        "updated_live_row": files.get(b.path) == expected,
        "handoff": len(answers) == 2 and _done(answers[0], b.path) and _done(answers[1], b.path, final_limit),
    }
