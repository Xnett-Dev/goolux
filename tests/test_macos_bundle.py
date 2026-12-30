"""Portable checks for the macOS wrapper. Native CI also mounts the DMG."""
import json
import os
import plistlib
import runpy
import shlex
import sys
from pathlib import Path

import pytest

from xnloom import __version__, config
from xnloom.server import local

PACK = Path(__file__).resolve().parents[1] / "packaging" / "macos"


def test_mac_metadata():
    metadata = runpy.run_path(str(PACK / "metadata.py"))["metadata"]
    cfg = json.loads((PACK.parents[1] / "desktop" / "tauri.conf.json").read_text())
    result = metadata(cfg, __version__, "1.2.3", "a" * 40)
    assert plistlib.loads(plistlib.dumps(result))["GooluxVersion"] == __version__
    assert result["CFBundleIdentifier"] == cfg["identifier"]
    assert "NSAllowsArbitraryLoads" not in result["NSAppTransportSecurity"]
    for native, revision in [("bad", "b" * 40), ("1.2.3", "HEAD")]:
        with pytest.raises(ValueError):
            metadata(cfg, __version__, native, revision)


def test_mac_bad_server(monkeypatch):
    desktop = runpy.run_path(str(PACK / "launcher.py"))["desktop"]
    monkeypatch.setattr(local, "ensure", lambda: {"url": "https://example.org", "token": "test"})
    with pytest.raises(SystemExit, match="loopback"):
        desktop()


def test_mac_locked_keychain(monkeypatch, tmp_path):
    class Locked:
        def get_password(self, *_args):
            raise RuntimeError("locked")

        def set_password(self, *_args):
            raise RuntimeError("locked")

    monkeypatch.setenv("GOOLUX_HOME", str(tmp_path))
    monkeypatch.setattr(config, "_keyring", Locked)
    monkeypatch.setattr(sys, "platform", "darwin")
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    with pytest.raises(config.ConfigError, match="Keychain"):
        config.set_secret("connection:sample", "test")
    with pytest.raises(config.ConfigError, match="Keychain"):
        config.get_secret("connection:sample")
    assert not (tmp_path / "secrets.json").exists()


@pytest.mark.skipif(os.name != "posix", reason="source wrapper needs a POSIX shell")
def test_mac_smoke_with_source_entrypoint(monkeypatch, tmp_path):
    revision, native = "c" * 40, "1.2.3"
    for key, value in {"GOOLUX_NATIVE_VERSION": native, "GOOLUX_COMMIT": revision, "GOOLUX_VERSION": __version__}.items():
        monkeypatch.setenv(key, value)
    app = tmp_path / "Sample Install" / "goolux.app"
    cli = app / "Contents/Helpers/runtime/goolux"
    cli.parent.mkdir(parents=True)
    cmd = shlex.join([sys.executable, str(PACK / "launcher.py")])
    cli.write_text(f'#!/bin/sh\nexport PYTHONPATH={shlex.quote(str(PACK.parents[1] / "src"))}\nexec {cmd} "$@"\n')
    cli.chmod(0o700)
    metadata = runpy.run_path(str(PACK / "metadata.py"))["metadata"]
    meta = metadata(dict(identifier="org.example.app", productName="goolux"), __version__, native, revision)
    (app / "Contents/Info.plist").write_bytes(plistlib.dumps(meta))
    runpy.run_path(str(PACK / "smoke.py"))["smoke"](app)
