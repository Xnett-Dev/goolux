"""Validate the approved drawings and frames and pack the two small sizes for the CLI wheel."""
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
SPEC = json.loads((ROOT / "src/xnloom/loomi.json").read_text())


def frames(size, visual):
    path = ROOT / f"brand/loomi/terminal/{size}/{visual}.json"
    art = json.loads(path.read_text())
    assert (art["figure"], art["size"], art["visual"]) == ("Goolux", size, visual), path
    assert art["frames"] and set(art["palette"].values()) <= set(SPEC["palette"].values()), path
    for frame in art["frames"]:
        assert frame["ms"] > 0, path
        for layer in ("unicode", "fg", "bg", "mono", "ascii", "ascii_fg"):
            prefix = "ascii_" if layer.startswith("ascii") else ""
            assert len(frame[layer]) == art[prefix + "height"], (path, layer)
            for row in frame[layer]:
                assert len(row) == art[prefix + "width"], (path, layer, row)
                if prefix:
                    assert row.isascii(), path
                if layer in ("fg", "bg", "ascii_fg"):
                    assert set(row) <= set(art["palette"]) | {"."}, path
    return art


def main():
    visuals = SPEC["visuals"]
    for visual in visuals:
        for folder in ("states", "micro", "still"):
            path = ROOT / f"brand/{folder}/{visual}.svg"
            svg = path.read_text()
            ET.fromstring(svg)
            assert ("prefers-reduced-motion" in svg) == (folder != "still"), path
    sizes = {size: {v: frames(size, v) for v in visuals} for size in ("micro", "compact", "welcome")}
    # The TUI embeds the source files directly. The wheel only needs the smaller two sizes.
    del sizes["welcome"]
    path = ROOT / "src/xnloom/cli/frames.json"
    packed = json.dumps(sizes, ensure_ascii=False, indent=1) + "\n"
    if "--check" in sys.argv:
        if not path.exists() or path.read_text() != packed:
            sys.exit(f"Out of date: {path}")
    else:
        path.write_text(packed)


if __name__ == "__main__":
    main()
