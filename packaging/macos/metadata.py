"""Check release inputs and write Finder metadata before constructing a disk image."""
import json
import os
import plistlib
import re
import subprocess
from pathlib import Path


def metadata(config, version, native, revision):
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", native) or not re.fullmatch("[a-f0-9]{40}", revision):
        raise ValueError("Expected a numeric bundle version and full source revision")
    return {
        "CFBundleExecutable": "goolux-desktop",
        "CFBundleIdentifier": config["identifier"],
        "CFBundleDisplayName": config["productName"],
        "CFBundleName": config["productName"],
        "CFBundleIconFile": "goolux.icns",
        "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": native,
        "CFBundleVersion": native,
        "GooluxVersion": version,
        "GooluxCommit": revision,
        "LSMinimumSystemVersion": "13.0",
        "NSHighResolutionCapable": True,
        "NSLocalNetworkUsageDescription": "Connect to the model server or assistant you select on your network.",
        "NSAppTransportSecurity": {"NSAllowsLocalNetworking": True},
    }


if __name__ == "__main__":
    from xnloom import __version__

    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    if __version__ != os.environ["GOOLUX_VERSION"] or commit != os.environ["GOOLUX_COMMIT"]:
        raise SystemExit("Installed package or checkout differs from the release")
    cfg = json.loads(Path("desktop/tauri.conf.json").read_text())
    data = metadata(cfg, __version__, os.environ["GOOLUX_NATIVE_VERSION"], commit)
    Path(os.environ["PLIST_OUT"]).write_bytes(plistlib.dumps(data))
