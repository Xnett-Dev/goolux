"""Check two installed Core processes in fresh profiles using the synthetic HTTP model."""
import argparse
import json
import os
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))
from conftest import Client, ModelServer  # noqa: E402


@contextmanager
def running(command, folder, version):
    env = {**os.environ, "GOOLUX_HOME": str(folder)}

    def run(*args):
        return subprocess.check_output([*command, *args], timeout=60, env=env, text=True)

    row = json.loads(run("serve", "--background"))
    try:
        assert urlsplit(row["url"]).hostname in ("127.0.0.1", "::1")
        with Client(base_url=row["url"], headers={"Authorization": "Bearer " + row["token"]}, trust_env=False) as client:
            assert client.ok("GET", "/info")["version"] == version
            yield client, row
    finally:
        run("stop")
        assert not (folder / "server.json").exists()


def exercise(command, version):
    with tempfile.TemporaryDirectory() as tmp:
        profile = Path(tmp) / "Profile å"
        fixture = ModelServer()
        try:
            with running(command, profile, version) as (client, _):
                client.ok("PUT", "/settings/providers/fixture", json={"kind": "openai-compatible", "base_url": fixture.url})
                session, task = client.say("Hello", model="fixture/test-model")
                assert client.events(task)[-1]["data"]["answer"] == "Hello from the model"
            with running(command, profile, version) as (client, _), running(command, Path(tmp) / "peer", version) as (peer, row):
                assert client.ok("GET", "/sessions/" + session)["turns"][0]["answer"] == "Hello from the model"
                client.ok("PUT", "/settings/profiles/Peer", json={"url": row["url"], "secret": row["token"]})
                client.ok("PATCH", "/settings", json={"profile": "Peer"})
                remote = client.post("/connect/Peer/harness/v1/sessions", json={})
                remote.raise_for_status()
                sid = remote.json()["id"]
                assert sid != session and peer.ok("GET", "/sessions/" + sid)["id"] == sid
        finally:
            fixture.http.shutdown()
            fixture.http.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("version")
    parser.add_argument("command", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    if not args.command or not __debug__:
        parser.error("A packaged command and enabled assertions are required")
    exercise(args.command, args.version)
