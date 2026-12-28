"""Derive horizontal lockups, wordmarks and browser assets from the approved paths."""
import json
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
BRAND = json.loads((ROOT / "src/xnloom/brand.json").read_text())
ASSETS = BRAND["assets"]


def files():
    colors = BRAND["colors"]
    banner = (ROOT / ASSETS["banner"]).read_text()
    ET.fromstring(banner)
    backdrop = f'<rect width="100%" height="100%" fill="{colors["background"]}"/>'
    baseline = BRAND["typography"]["wordmark"]["baseline"]
    group = f'<g transform="translate(216 {baseline})">'
    assert backdrop in banner and group in banner and "<text" not in banner
    assert all(c in banner for c in colors["mark"])
    # Retain the original coordinate system and include the full descender of the g.
    lettering = group + banner.split(group, 1)[1]
    assert lettering.count("<path ") == 6
    name = BRAND["name"]
    words = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="210 95 846 268" '
             f'width="846" height="268" role="img" aria-label="{name}">\n' + lettering)
    for theme in ("dark", "light"):
        ink = colors["ink_on_" + theme]
        for key, drawing in (("logo", banner.replace(backdrop, "")), ("wordmark", words)):
            result = drawing.replace(colors["ink_on_dark"], ink).encode()
            yield ASSETS[f"{key}_on_{theme}"], result
            if key == "wordmark":
                yield "ui/public/wordmark" + ("-light" if theme == "light" else "") + ".svg", result
    for key, filename in (("mark", "logo.svg"), ("micro", "goolux-micro.svg"),
                          ("favicon", "favicon.ico"), ("banner", "banner.svg")):
        yield "ui/public/" + filename, (ROOT / ASSETS[key]).read_bytes()


if __name__ == "__main__":
    for filename, content in files():
        path = ROOT / filename
        if "--check" in sys.argv:
            if not path.exists() or path.read_bytes() != content:
                sys.exit(f"Out of date: {filename}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
