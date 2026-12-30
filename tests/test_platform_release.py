"""Cross-platform release gates on synthetic files, without platform installers."""
import importlib.util
import json
from pathlib import Path

import pytest
from xnloom import __version__

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("platforms", ROOT / "packaging/platforms.py")
platforms = importlib.util.module_from_spec(spec)
spec.loader.exec_module(platforms)


def test_identity_and_upgrade_order():
    assert platforms.source()[0] == __version__
    releases = ["0.1.0a1.dev0", "0.1.0a1", "0.1.0a8", "0.1.0a9", "0.1.0a10", "0.1.0a99", "0.1.0b1", "0.1.0rc99", "0.1.0", "0.1.1a1", "0.2.0"]
    numeric = [tuple(map(int, platforms.versions(v)[1].split("."))) for v in releases]
    assert numeric == sorted(set(numeric))
    assert platforms.versions("0.1.0a9") == ("0.1.0-a.9", "0.1.19")
    assert platforms.versions("0.1.0a10") == ("0.1.0-a.10", "0.1.21")
    assert platforms.versions("0.1.0a10") == ("0.1.0-a.10", "0.1.21")
    assert platforms.versions("0.1.0") == ("0.1.0", "0.1.601")
    for v in ("0.1.0a100", "0.1.0-rc1", "0.1.0.dev1", "1.1.500"):
        with pytest.raises(ValueError):
            platforms.versions(v)


def test_native_manifest(tmp_path):
    identity = dict(version="0.1.0a1", tag="v0.1.0a1", native="0.1.3", commit="a" * 40, run="123", attempt="1")
    for target, extension in platforms.NATIVE.items():
        package = tmp_path / f"goolux-0.1.0a1-{target}.{extension}"
        package.write_bytes(target.encode())
        record = tmp_path / (target + ".json")
        record.write_text(json.dumps(platforms.receipt(tmp_path, target, identity)))
    assert len(platforms.verify_native(tmp_path, identity)) == 2
    for field in identity:
        with pytest.raises(ValueError):
            platforms.verify_native(tmp_path, {**identity, field: "stale"})
    package.write_bytes(b"changed")
    with pytest.raises(ValueError):
        platforms.verify_native(tmp_path, identity)
    package.unlink()
    with pytest.raises(ValueError):
        platforms.verify_native(tmp_path, identity)


def test_linux_matrix(tmp_path, monkeypatch):
    with pytest.raises(ValueError):
        platforms.linux(tmp_path, "0.1.0a1")
    for target in ("fc45", "el10", "ubuntu24.04", "ubuntu26.04", "debian13"):
        for name in (["goolux"] if target == "el10" else ["goolux", "goolux-desktop"]):
            file = (f"{name}-0.1.0~a1-1.{target}.x86_64.rpm" if target in ("el10", "fc45")
                    else f"{name}_0.1.0~a1-1~{target}_amd64.deb")
            (tmp_path / file).write_bytes(b"mock")

    def metadata(cmd, text):
        if cmd[0] == "rpm":
            return Path(cmd[-1]).name.removesuffix(".x86_64.rpm").replace("-0.1", " 0.1")
        return Path(cmd[2]).name.split("_")[int(cmd[-1] == "Version")]

    monkeypatch.setattr(platforms.subprocess, "check_output", metadata)
    assert len(platforms.linux(tmp_path, "0.1.0a1")) == 9
    monkeypatch.setattr(platforms.subprocess, "check_output", lambda *a, **kw: "wrong")
    with pytest.raises(ValueError):
        platforms.linux(tmp_path, "0.1.0a1")


def test_window_rejects_an_old_local_server(monkeypatch):
    from types import SimpleNamespace

    from xnloom.loopback import Loopback
    from xnloom.server import local

    monkeypatch.setattr(local, "ensure", lambda: {"url": "http://127.0.0.1:12000", "token": "fixture"})
    old = SimpleNamespace(json=lambda: {"version": "0.0.1", "protocol": 1})
    monkeypatch.setattr(Loopback, "request", lambda *args: old)
    with pytest.raises(SystemExit, match="older"):
        local.desktop_server()


def test_release_workflow_requires_every_target():
    import yaml

    folder = ROOT / ".github/workflows"
    if not folder.is_dir():
        pytest.skip("workflows omitted from source archive")
    jobs = yaml.safe_load((folder / "release.yml").read_text())["jobs"]
    assert jobs["desktop"]["uses"] == "./.github/workflows/desktop.yml"
    assert jobs["release"]["needs"] == "desktop"
    steps = "\n".join(step.get("run", "") for step in jobs["release"]["steps"])
    assert steps.index("platforms.py gate") < steps.index("gh release create")
    assert "--draft" in steps
    job = yaml.safe_load((folder / "desktop.yml").read_text())["jobs"]["window"]
    assert not job.get("continue-on-error")
    matrix = job["strategy"]["matrix"]["include"]
    assert "github.event_name == 'workflow_dispatch' && github.event.repository.private" in matrix
    assert {row["name"] for row in json.loads(matrix.split("|| '")[1].split("'")[0])} == set(platforms.NATIVE)



def test_public_filenames_match_checksums(tmp_path):
    old = tmp_path / "goolux_0.1.0~a9-1~debian13_amd64.deb"
    old.write_bytes(b"fixture")
    expected = tmp_path / "goolux_0.1.0.a9-1.debian13_amd64.deb"
    expected.write_bytes(b"keep")
    with pytest.raises(ValueError):
        platforms.download_names([old])
    assert expected.read_bytes() == b"keep"
    expected.unlink()
    assert platforms.download_names([old]) == [expected]
    assert expected.read_bytes() == b"fixture"
