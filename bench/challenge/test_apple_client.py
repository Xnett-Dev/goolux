"""No macOS process, live profile, provider or network connection required."""
import hashlib
import json
import os
import plistlib
import signal
import subprocess
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from bench.adapters.base import Context

from . import apple_client as apple


@pytest.fixture
def rig(tmp_path, monkeypatch):
    bundle = tmp_path / "synthetic package" / "goolux.app"
    contents = bundle / "Contents"
    contents.mkdir(parents=True)
    info = {"GooluxVersion": apple.VERSION, "GooluxCommit": apple.REVISION, "CFBundleVersion": "0.1.21"}
    (contents / "Info.plist").write_bytes(plistlib.dumps(info))
    for name in apple.DIGESTS:
        binary = contents / name
        binary.parent.mkdir(parents=True, exist_ok=True)
        binary.write_text("""#!/bin/sh
case "$1" in
    workspace) exit 0 ;;
    session) printf '%s\\n' "$LIST" ;;
    chat) printf '%s\\n' "$@" ;;
    *) exit 1 ;;
esac
""")
        binary.chmod(0o700)
        monkeypatch.setitem(apple.DIGESTS, name, hashlib.sha256(binary.read_bytes()).hexdigest())
    (tmp_path / "goolux.app").symlink_to(bundle, target_is_directory=True)
    client = apple.AppleGoolux(tmp_path)
    ctx = Context(tmp_path / "project", tmp_path / "home", tmp_path / "cache", "http://127.0.0.1:4321/v1", "local-test")
    for directory in (ctx.home, ctx.cache, ctx.folder):
        directory.mkdir()
    mock = MagicMock()
    mock.return_value.__enter__.return_value.getsockname.return_value = ("127.0.0.1", 49153)
    monkeypatch.setattr(apple.socket, "socket", mock)
    return client, ctx, contents


def test_reject_wrong_revision_and_replaced_executable(rig):
    client, _, folder = rig
    assert client.version() == "goolux 0.1.0a10 (0f33f972cbf2)"
    assert client.readable() == [folder.parent]
    path = folder / "Info.plist"
    original = path.read_bytes()
    path.write_bytes(plistlib.dumps(dict(plistlib.loads(original), GooluxCommit="0" * 40)))
    with pytest.raises(ValueError, match="public"):
        client.version()
    path.write_bytes(original)
    client.executable().write_text("replaced")
    with pytest.raises(ValueError, match="digest"):
        client.version()


def test_private_port_and_exact_resume(rig):
    client, ctx, _ = rig
    client.prepare(ctx)
    assert ctx.state["port"] == 49153
    assert client.env(ctx)["GOOLUX_HOME"] == str(ctx.home / "goolux")
    assert "network:\n  host: 127.0.0.1\n  port: 49153" in (ctx.home / "goolux/config.yaml").read_text()
    prompt = "a literal $HOME; $(echo unsafe)"
    for new, expected in [(True, ["--folder", str(ctx.folder)]), (False, ["--session", "0ace4567"])]:
        cmd = client.command(ctx, prompt, new_session=new)
        output = subprocess.check_output(cmd, text=True, env={"LIST": "0ace4567  one title"})
        assert output.splitlines() == ["chat", "--json", *expected, "--", prompt]
    response = client.parse(ctx, '{"type":"finished","data":{"status":"completed","answer":"DONE"}}', "")
    assert response.answer == "DONE" and not response.error
    with pytest.raises(ValueError, match="fresh"):
        client.prepare(ctx)


@pytest.mark.parametrize("listing", ["", "No sessions yet.", "bad12345XYZ  title", "01234567  first\n01234568  second"])
def test_resume_refuses_ambiguous_or_missing_id(rig, listing):
    client, ctx, _ = rig
    client.prepare(ctx)
    cmd = client.command(ctx, "continue", new_session=False)
    proc = subprocess.run(cmd, capture_output=True, env={"LIST": listing})
    assert proc.returncode == 65 and not proc.stdout


def test_reject_remote_provider(rig):
    client, ctx, _ = rig
    ctx.base_url = "https://example.org/v1"
    with pytest.raises(ValueError, match="loopback"):
        client.prepare(ctx)


@pytest.fixture
def server(rig, monkeypatch):
    client, ctx, _ = rig
    client.prepare(ctx)
    pid = os.getpid() + 1000000
    note = ctx.home / "goolux/server.json"
    note.write_text(json.dumps({"pid": pid, "url": "http://127.0.0.1:49153", "token": "a" * 43}))
    note.chmod(0o600)
    calls = []

    def fake_kill(target, sig):
        assert target == pid
        if calls:
            raise ProcessLookupError
        if sig:
            calls.append(sig)

    def inspect(*args):
        if args[0] == "/bin/ps":
            result = f"{os.getuid()} {client.executable()}\n"
        else:
            assert "-iTCP@127.0.0.1:49153" in args and "-sTCP:LISTEN" in args
            result = f"p{pid}\nf5\nn127.0.0.1:49153\n"
        return SimpleNamespace(returncode=0, stdout=result)

    monkeypatch.setattr(apple.os, "kill", fake_kill)
    monkeypatch.setattr(apple, "_inspect", inspect)
    return client, ctx, note, calls


@pytest.mark.parametrize("cut", [True, False])
def test_shutdown_checks_exact_listener_and_is_idempotent(server, cut):
    client, ctx, note, calls = server
    client.stop(ctx, interrupt=cut)
    assert not note.exists()
    apple.stop(ctx)
    assert calls == [signal.SIGKILL if cut else signal.SIGTERM]


@pytest.mark.parametrize("problem", ["port", "listener", "binary", "permissions", "pid", "symlink"])
def test_never_signal_unverified_server(server, problem, monkeypatch):
    client, ctx, note, calls = server
    if problem == "port":
        ctx.state["port"] += 1
    elif problem == "listener":
        inspect = apple._inspect
        monkeypatch.setattr(apple, "_inspect", lambda *args: inspect(*args) if args[0] == "/bin/ps"
                            else SimpleNamespace(returncode=0, stdout="n127.0.0.1:49154\n"))
    elif problem == "binary":
        ctx.state["sidecar"] = "/bin/false"
    elif problem == "permissions":
        note.chmod(0o644)
    elif problem == "pid":
        note.write_text(json.dumps(dict(json.loads(note.read_text()), pid=-1)))
    elif problem == "symlink":
        note.symlink_to(note.rename(note.with_suffix(".other")))
    with pytest.raises((RuntimeError, OSError)):
        client.stop(ctx, interrupt=True)
    assert calls == [] and note.exists()
