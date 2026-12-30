"""Desktop pairing through the real local HTTP guard and an isolated HTTPS transport."""
import asyncio
import json
import tarfile
from functools import partialmethod

import httpx
import pytest
from conftest import BASE

from xnloom import care, config
from xnloom.server.devices import Devices
from xnloom.server.runtime import Refused
from xnloom.server.shared import Shared, pair_desktop

URL = "https://build-box.example/profile"
SHARED = BASE + "/shared"


class Host:
    def __init__(self, store):
        self.devices = Devices(store)
        self.requests = []
        self.offline = self.redirect = False
        self.token = self.secret = None
        self.start()

    def start(self):
        self.form = {"url": URL + "/", "code": self.devices.start("Desktop")["code"], "name": "Desktop"}

    def __call__(self, request):
        assert request.url.scheme == "https" and request.url.host == "build-box.example"
        assert request.url.path.startswith("/profile/")
        path = request.url.path.removeprefix("/profile")
        self.requests.append(request)
        if self.offline:
            raise httpx.ConnectTimeout("offline")
        if self.redirect:
            return httpx.Response(307, headers={"location": "https://elsewhere.example/"})
        try:
            if path == BASE + "/devices/pair":
                assert "authorization" not in request.headers
                data = self.devices.pair(**json.loads(request.content), address="192.0.2.1")
                self.secret = data["secret"]
                return httpx.Response(201, json=data, headers={"set-cookie": "test=redacted"})
            if path == BASE + "/devices/token":
                assert "authorization" not in request.headers
                data = self.devices.token(**json.loads(request.content), address="192.0.2.1")
                self.token = data["token"]
                return httpx.Response(200, json=data)
        except Refused as exc:
            return httpx.Response(exc.status, json={"error": {"code": exc.code}})
        auth = request.headers["authorization"].removeprefix("Bearer ")
        assert auth != "right-token"
        device = self.devices.check(auth.encode(), "192.0.2.1")
        if not device:
            return httpx.Response(401)
        if path == BASE + "/devices/sign-out":
            self.devices.revoke(device["id"])
            return httpx.Response(204)
        if path == BASE + "/info":
            return httpx.Response(200, json={"device": self.devices.get(device["id"])})
        if path.endswith("/events"):
            return httpx.Response(200, content=b'data: {"seq":1}\n\n', headers={"content-type": "text/event-stream"})
        return httpx.Response(200, json={"path": path}, headers={"set-cookie": "remote=redacted", "cache-control": "public"})


@pytest.fixture
def host(harness, monkeypatch):
    remote = Host(harness.store)

    monkeypatch.setattr(Shared, "__init__", partialmethod(Shared.__init__, transport=httpx.MockTransport(remote)))
    return remote


def join(server, host):
    paired = server.post(SHARED, json=host.form)
    assert paired.status_code == 201, paired.text
    assert paired.json()["url"] == URL
    assert host.secret not in paired.text and host.token not in paired.text
    return paired.json()["device"]["id"]


def test_owner_pairing_stays_private_and_out_of_backups(host, server, home):
    assert server.get(SHARED).json() == {"url": None, "device": None}
    device = join(server, host)
    first = list(host.requests)
    assert server.post(SHARED, json=host.form).status_code == 409
    response = server.get(SHARED)
    assert response.json()["device"]["id"] == device and response.headers["cache-control"] == "private, no-store"
    assert host.secret not in response.text and host.token not in response.text
    assert host.requests == first
    credentials = home / "shared/credentials.json"
    assert credentials.stat().st_mode & 0o777 == 0o600
    archive = home / "example.tar.gz"
    care.backup(archive)
    with tarfile.open(archive) as saved:
        assert all("credentials" not in member.name for member in saved)
    for headers in ({"Authorization": "Bearer invalid"}, {"x-xnloom-device-policy": "1"}, {"X-Forwarded-For": "192.0.2.9"},
                    {"Authorization": "Bearer " + host.token}):
        assert server.get(SHARED, headers=headers).status_code in (401, 403)
        assert server.post(SHARED, headers=headers, json=host.form).status_code in (401, 403)
        assert server.delete(SHARED + "?device_id=" + device, headers=headers).status_code in (401, 403)
        assert server.get(SHARED + "/" + device + BASE + "/info", headers=headers).status_code in (401, 403)
    assert host.requests == first


def test_only_allowed_device_requests_and_safe_headers_cross_the_bridge(host, server):
    prefix = SHARED + "/" + join(server, host)
    calls = len(host.requests)
    for method, path in [("POST", "/devices/sign-out"), ("POST", "/devices/pair"), ("GET", "/terminals"),
                         ("GET", "/shared"), ("POST", "/settings/profiles/box/login"), ("GET", "/sessions/%252e%252e")]:
        assert server.request(method, prefix + BASE + path).status_code == 403
    assert server.get(prefix + "/connect/remote" + BASE + "/providers").status_code == 403
    assert len(host.requests) == calls
    path = "/connect/remote" + BASE + "/sessions/sample/messages"
    response = server.post(prefix + path + "?page=1&page=2", json={"text": "Test"}, headers={
        "Cookie": "local=private", "Idempotency-Key": "sample", "X-Private": "private", "Origin": "tauri://localhost"})
    assert response.json()["path"] == path and "set-cookie" not in response.headers
    assert response.headers["cache-control"] == "private, no-store"
    sent = host.requests[-1]
    assert sent.url.query == b"page=1&page=2" and json.loads(sent.content) == {"text": "Test"}
    assert sent.headers["Authorization"] == "Bearer " + host.token and sent.headers["Idempotency-Key"] == "sample"
    assert all(not set(("cookie", "x-private", "origin")) & set(r.headers) for r in host.requests)
    events = server.get(prefix + BASE + "/tasks/example/events?after=0")
    assert events.text == 'data: {"seq":1}\n\n' and events.headers["content-type"].startswith("text/event-stream")
    assert server.get(prefix + BASE + "/providers").status_code == 200
    assert server.get(prefix + BASE + "/workflows").status_code == 200


def test_reconnect_stale_identity_revocation_and_unpair(host, server, home):
    device = join(server, host)
    path = SHARED + "/" + device + BASE + "/settings"
    old = host.token
    host.devices = Devices(host.devices.store)  # the remote process restarted
    assert server.get(path).status_code == 200 and host.token != old
    for query in ("", "?device_id=stale"):
        assert server.delete(SHARED + query).status_code == 409
    assert server.get(SHARED + "/stale" + BASE + "/providers").status_code == 409
    host.devices.revoke(device)
    response = server.get(path)
    assert response.status_code == 403 and response.json()["error"]["code"] == "signed_out"
    assert server.get(SHARED).json()["revoked"] is True
    assert host.secret not in (home / "shared/credentials.json").read_text()
    count = len(host.requests)
    assert server.get(path).status_code == 403 and len(host.requests) == count
    assert server.delete(SHARED + "?device_id=" + device).json()["revoked"] is True
    host.start()
    second = join(server, host)
    assert second != device and server.get(path).status_code == 409
    host.devices = Devices(host.devices.store)
    assert server.delete(SHARED + "?device_id=" + second).json()["revoked"] is True
    assert host.devices.count() == 0 and not (home / "shared/credentials.json").exists()


def test_secure_addresses_no_redirects_or_local_fallback(host, server):
    for address in ("http://example.org", "https://user:secret@example.org/", "https://example.org?token",
                    "https://example.org/%2e%2e", "https://example.org/#pair", "file:///tmp"):
        assert server.post(SHARED, json={**host.form, "url": address}).status_code == 400
    assert not host.requests
    host.redirect = True
    assert server.post(SHARED, json=host.form).status_code == 502 and len(host.requests) == 1
    host.redirect = False
    device = join(server, host)
    host.offline = True
    assert server.get(SHARED + "/" + device + BASE + "/settings").status_code == 502
    assert server.get(SHARED).json()["device"]["id"] == device
    assert server.delete(SHARED + "?device_id=" + device).json()["revoked"] is False
    assert not server.get(SHARED).json()["device"]


def test_startup_pairing_uses_keyring_and_pins_destination(home, host, server, monkeypatch):
    class Ring:
        def set_password(self, service, key, value):
            self.value = value

        def get_password(self, service, key):
            return self.value

        def delete_password(self, service, key):
            self.value = None

    ring = Ring()
    monkeypatch.setattr(config, "_keyring", lambda: ring)
    paired = asyncio.run(pair_desktop(**host.form))
    assert host.secret in ring.value
    assert server.get(SHARED).json() == paired
    with pytest.raises(Refused, match="Disconnect"):
        asyncio.run(pair_desktop(**host.form))
    path = home / "shared/credentials.json"
    assert host.secret not in path.read_text() and host.token not in path.read_text()
    forward = SHARED + "/" + paired["device"]["id"] + BASE + "/settings"
    assert server.get(forward).status_code == 200
    path.write_text(path.read_text().replace("build-box.example", "other.example"))
    before = len(host.requests)
    assert server.get(forward).status_code == 409 and len(host.requests) == before


def test_keyring_unavailable_preserves_an_existing_profile_and_keeps_the_pairing_private(home, host, server, monkeypatch):
    class Unavailable:
        def set_password(self, service, key, value):
            pass

        def get_password(self, service, key):
            return None

    monkeypatch.setattr(config, "_keyring", lambda: Unavailable())
    settings = (home / "config.yaml").read_bytes()
    local = home / "secrets.json"
    local.write_text("{}")
    device = asyncio.run(pair_desktop(**host.form))["device"]
    assert server.get(SHARED + "/" + device["id"] + BASE + "/providers").status_code == 200
    assert (home / "shared/credentials.json").stat().st_mode & 0o777 == 0o600
    assert (home / "config.yaml").read_bytes() == settings and local.read_text() == "{}"
