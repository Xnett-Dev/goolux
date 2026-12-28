"""A change of command must never change an existing user's profile or key store."""
import json
import os
import stat
import tomllib
from pathlib import Path
from unittest.mock import Mock

import pytest

from xnloom import brand, config
from xnloom.environment import setting
from xnloom.permissions import policy


@pytest.mark.parametrize("old,new", [("both", False), (None, True), ("both", True), (None, False),
                                     ("data", True), ("settings", True)])
def test_xdg_pair_never_splits_or_imports_another_application(tmp_path, monkeypatch, old, new):
    settings, data = tmp_path / "conf", tmp_path / "data"
    monkeypatch.setenv("XDG_CONFIG_HOME", str(settings))
    monkeypatch.setenv("XDG_DATA_HOME", str(data))
    foreign = settings / "goolux" / "config.yaml"
    foreign.parent.mkdir(parents=True)
    foreign.write_text("default_model: unrelated\n")
    for base, kind in ((settings, "settings"), (data, "data")):
        for relative, create in (("xnloom", old in (kind, "both")), ("goolux/xnett", new)):
            if create:
                dest = base / relative
                dest.mkdir(parents=True)
                (dest / ("config.yaml" if kind == "settings" else "history")).write_text(f"default_model: {relative}\n")
    snapshot = {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}
    chosen = "xnloom" if old else "goolux/xnett"
    for _ in range(2):
        assert (config.config_dir(), config.data_dir()) == (settings / chosen, data / chosen)
        assert config.load().default_model == (chosen if old in ("settings", "both") or (not old and new) else "auto")
        assert policy.too_wide(config.config_dir()) and policy.too_wide(config.data_dir())
    assert {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()} == snapshot


def test_portable_precedence_including_keys_and_preferences(monkeypatch, tmp_path):
    old, new = tmp_path / "old", tmp_path / "new"
    for prefix, home in (("XNLOOM_", old), ("GOOLUX_", new)):
        monkeypatch.setenv(prefix + "HOME", str(home))
        monkeypatch.setenv(prefix + "LOOMI", json.dumps({"show": home == old}))
        monkeypatch.setenv(prefix + "TEST_PROVIDER_KEY", home.name)
        assert config.config_dir() == config.data_dir() == home
        assert json.loads(setting("LOOMI"))["show"] == (home == old)
        assert config.get_secret("provider:test-provider") == home.name
        assert config._keyring() is None
        config.set_secret("private", home.name)
        assert stat.S_IMODE((home / "secrets.json").stat().st_mode) == 0o600
    assert config.get_secret("private") == new.name
    monkeypatch.delenv("GOOLUX_HOME")
    assert config.get_secret("private") == old.name


def test_native_keyring_identity_and_locked_fallback(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path))
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path))
    (tmp_path / "xnloom").mkdir()
    ring = Mock()
    monkeypatch.setattr(config, "_keyring", lambda: ring)
    value = os.urandom(12).hex()
    ring.get_password.return_value = value
    assert config.get_secret("provider:test") == value
    ring.get_password.assert_called_once_with("xnloom", "provider:test")
    config.set_secret("provider:test", value)
    ring.set_password.assert_called_once_with("xnloom", "provider:test", value)
    assert not (config.config_dir() / "secrets.json").exists()
    ring.set_password.side_effect = ring.get_password.side_effect = RuntimeError("locked")
    config.set_secret("provider:test", value)
    assert config.get_secret("provider:test") == value
    assert stat.S_IMODE((config.config_dir() / "secrets.json").stat().st_mode) == 0o600


def test_command_aliases_and_protocol_identity(server):
    project = tomllib.loads((Path(__file__).parents[1] / "pyproject.toml").read_text())["project"]
    assert project["name"] == brand.NAME
    assert project["scripts"]["goolux"] == project["scripts"]["xnloom"]
    info = server.ok("GET", "/info")
    assert (info["server"], info["protocol"], info["product"]) == ("xnloom", 1, "goolux")
    assert brand.server_name({"server": "xnloom"}) == brand.NAME
    assert brand.server_name({"server": "other"}) == "other"
