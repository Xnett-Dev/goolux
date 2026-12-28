"""The brand: one source (src/xnloom/brand.json), the name in lower case everywhere, and the app's metadata and logo files in
step with it. A component that writes the name its own way, or a file that still spells it the old way, fails here."""
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from xml.etree import ElementTree

from xnloom import brand

ROOT = Path(__file__).resolve().parents[1]
# The old spellings, put together so that this file does not hold them. XNLOOM_ starts environment variables, which stay.
OLD = re.compile(r"\b(" + "|".join(["Xn" + "Loom", "XN" + "Loom", "XN" + "loom", "Xn" + "loom"]) + r")\b|\bXN" + r"LOOM\b(?!_)")


def tracked() -> list[Path]:
    # A release source archive has no repository. Inspect its source directly even when
    # unpacked under another checkout. Prune only locally generated build products.
    if not (ROOT / ".git").exists():
        source = []
        for base, dirs, files in os.walk(ROOT):
            dirs[:] = [d for d in dirs if d not in {"node_modules", "__pycache__", ".pytest_cache", ".ruff_cache",
                                                    "target", "dist", "test-results", "build"}
                       and not d.startswith(".venv") and Path(base) / d != ROOT / "src/xnloom/server/ui"]
            source.extend(Path(base) / f for f in files)
        return source
    names = subprocess.run(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT, capture_output=True,
                           text=True, check=True).stdout.split("\0")
    return [ROOT / n for n in names if (ROOT / n).is_file()]


def test_the_name_is_lower_case_and_its_parts_begin_with_it():
    assert brand.NAME == brand.NAME.lower() == brand.BRAND["command"] == "goolux"
    assert brand.BYLINE == f"{brand.NAME}, by {brand.COMPANY}"
    for key, part in brand.PARTS.items():
        assert part.startswith(brand.NAME + " "), key
        assert part[len(brand.NAME):] == part[len(brand.NAME):].lower() or part.endswith((" CLI", " TUI")), key
    assert brand.repository("skills") == f"https://github.com/{brand.BRAND['github']['organisation']}/goolux-skills"


def test_no_file_spells_the_name_the_old_way():
    found = []
    for path in tracked():
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        found += [f"{path.relative_to(ROOT)}:{text.count(chr(10), 0, m.start()) + 1}: {m.group(0)}" for m in OLD.finditer(text)]
    assert not found, "\n".join(found)


def test_the_app_metadata_follows_the_brand():
    conf = json.loads((ROOT / "desktop/tauri.conf.json").read_text())
    assert conf["identifier"] == "org.xnett.xnloom"
    assert conf["productName"] == brand.NAME
    assert [w["title"] for w in conf["app"]["windows"]] == [brand.PARTS["desktop"]]
    entry = dict(line.split("=", 1) for line in (ROOT / "packaging/goolux.desktop").read_text().splitlines() if "=" in line)
    assert (entry["Name"], entry["Comment"]) == (brand.PARTS["desktop"], brand.TAGLINE)
    assert entry["Categories"] == "Development;"
    assert entry["Exec"] == entry["StartupWMClass"] == f"{brand.NAME}-desktop"
    assert entry["Icon"] == brand.NAME
    assert '<title>%brand.name%</title>' in (ROOT / "ui/index.html").read_text()


def test_the_interface_shows_the_logo_files_of_the_brand():
    assert (ROOT / "ui/public/logo.svg").read_text() == (ROOT / brand.BRAND["assets"]["mark"]).read_text()
    assert (ROOT / "ui/public/wordmark.svg").read_text() == (ROOT / brand.BRAND["assets"]["wordmark_on_dark"]).read_text()
    for asset in brand.BRAND["assets"].values():
        assert (ROOT / asset).is_file(), asset
    fonts = json.loads((ROOT / "ui/package.json").read_text())["dependencies"]
    assert {"@fontsource-variable/space-grotesk", "@fontsource-variable/inter", "@fontsource-variable/jetbrains-mono"} <= set(fonts)


def test_the_logo_files_are_those_brand_make_draws():
    done = subprocess.run([sys.executable, str(ROOT / "brand/make.py"), "--check"], capture_output=True, text=True)
    assert done.returncode == 0, done.stderr


def test_approved_artwork_and_english_messages():
    paths = set()
    for path in [ROOT / brand.BRAND["assets"]["banner"], *(ROOT / "brand/still").glob("*.svg"),
                 *(ROOT / "brand/micro").glob("*.svg")]:
        paths.update(node.attrib["d"] for node in ElementTree.parse(path).iter("{http://www.w3.org/2000/svg}path"))
    component = (ROOT / "ui/src/loomi/Goolux.tsx").read_text()
    assert paths == set(re.findall(r' d="([^"]+)"', component))
    assert brand.BRAND["colors"]["background"] == "#000000"
    assert brand.BRAND["colors"]["mark"] == ["#0530c8", "#1150f0", "#19a9ff", "#1cc4ff"]
    assert brand.BRAND["colors"]["ink_on_dark"] == "#f2f1ee"
    assert brand.BRAND["colors"]["accent"] == "#35b7f3"
    for key, repository in {"app": "goolux", "skills": "goolux-skills", "model_profiles": "goolux-model-profiles"}.items():
        assert brand.repository(key) == f"https://github.com/Xnett-Dev/{repository}"
    assert not any(p.suffix in (".mp4", ".webm") for p in (ROOT / "ui/public").rglob("*"))
    assert not any(p.stem.startswith(("xnloom-", "loomi-")) for p in tracked() if p.suffix in (".svg", ".gif", ".png", ".ico"))


# The ledger covers only the reviewed lines of each named file. Adding another reference even to the same file fails.
# New Python imports of the stable namespace are fine. Strings and comments on import lines are still checked.
RETIRED = re.compile(r"xn[-_]?loom|loomi|looming|lm-|weav(?:e|ing)|ready to weave|\bwoven x\b", re.I)
IMPORT = re.compile(r"^\s*(?:from xnloom(?:\.\w+)* import |import xnloom(?:\.\w+)*\b)")
LEDGER = ROOT / "tests/brand-references.tsv"


def references():
    for path in sorted(tracked()):
        if path == LEDGER:
            continue
        name = path.relative_to(ROOT).as_posix()
        parts = []
        # Keep the existing Python namespace. Still detect retired filenames inside it.
        if RETIRED.search(name.removeprefix("src/xnloom/")):
            parts.append(name)
        try:
            lines = path.read_text(encoding="utf-8").splitlines()
        except UnicodeDecodeError:
            lines = []
        for line in lines:
            rest = IMPORT.sub("", line) if path.suffix == ".py" else line
            if RETIRED.search(rest):
                parts.append(line.strip())
        if parts:
            yield name, hashlib.sha256("\n".join(parts).encode()).hexdigest()


def test_only_reviewed_compatibility_and_historical_references_remain():
    expected = {}
    for row in LEDGER.read_text().splitlines():
        name, reason, digest = row.split("\t")
        assert reason and name not in expected
        # The public archive omits maintainer files, workflows and the comparison harness.
        if not (ROOT / ".git").exists() and not (ROOT / name).exists() and (
                name == "AGENTS.md" or name.startswith((".github/", "bench/"))):
            continue
        expected[name] = digest
    actual = dict(references())
    changed = sorted(path for path in expected.keys() | actual.keys() if expected.get(path) != actual.get(path))
    assert not changed, f"Review these references against tests/brand-references.tsv: {changed}"


def test_source_art_and_terminal_frames_match_the_reviewed_set():
    actual = {p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in tracked()
              if p.suffix in {".png", ".svg", ".gif", ".ico", ".icns"} or p.is_relative_to(ROOT / "brand/loomi/terminal")}
    assert actual == json.loads((ROOT / "brand/artwork.json").read_text())


if __name__ == "__main__":
    # Print digests for manual review. Never accept new exceptions automatically.
    for path, digest in references():
        print(path, digest, sep="\t")
