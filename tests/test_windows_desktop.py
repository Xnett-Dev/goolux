import sys
import time
from types import SimpleNamespace

import pytest

from xnloom import windows


def test_scoped_graceful_stop(tmp_path):
    server = SimpleNamespace(should_exit=False)
    done = windows.watch_stop(tmp_path, "first", server)
    try:
        windows.stop_file(tmp_path, "other").touch()
        time.sleep(.35)
        assert not server.should_exit
        request = windows.stop_file(tmp_path, "first")
        request.touch()
        for _ in range(40):
            if server.should_exit:
                break
            time.sleep(.05)
        assert server.should_exit and not request.exists()
    finally:
        done.set()


def test_reject_unprotected_file():
    with pytest.raises(ValueError):
        windows.unseal("{}")


@pytest.mark.skipif(sys.platform != "win32", reason="Windows DPAPI")
def test_windows_secrets(tmp_path, monkeypatch):
    from xnloom import config
    monkeypatch.setenv("GOOLUX_HOME", str(tmp_path))
    secret = "synthetic prøve" * 512
    config.set_secret("demo", secret)
    assert config.get_secret("demo") == secret
    assert (tmp_path / "secrets.json").read_bytes().startswith(b"DPAPI1:")
    config.set_secret("demo", None)
    assert config.get_secret("demo") is None
