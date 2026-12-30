"""Team jobs share a chat's identity without importing or exporting its conversation."""
import json
import threading
from urllib.parse import quote

import pytest
from conftest import BASE, wait
from test_workflows import job

from xnloom.server.app import _device_may
from xnloom.server.runtime import Harness
from xnloom.server.workflows import Workflows


def team(session, profile="Local Harness", **kw):
    return {**job(**kw), "chat": {"profile": profile, "session_id": session}}


def test_chat_owned_job_keeps_one_turn_and_no_implicit_context(server, model, harness):
    session, previous = server.say("Earlier private context")
    wait(harness, previous)
    data = team(session, workers=1)
    data["plan"]["coordinator"]["instructions"] = "Only this excerpt"
    data["request"] = "Explicit team request"

    def answer(request):
        text = json.dumps(request["messages"])
        assert "Earlier private context" not in text
        if "Worker instructions in order" in text:
            return '{"tasks":["Assigned task"]}'
        return "Team result" if "Worker reports:" in text else "Internal worker text"

    model.answer = answer
    first = server.ok("POST", "/workflows", json=data)
    assert first["session_id"] == session and first["chat"]["after_turn"] == previous
    assert wait(harness, first["id"])["answer"] == "Team result"
    replay = server.ok("POST", "/workflows", json=data)
    assert replay["id"] == first["id"] and len(replay["children"]) == 3
    assert "Only this excerpt" in json.dumps(model.requests[1]["messages"])
    turns = server.ok("GET", f"/sessions/{session}")["turns"]
    assert [t["id"] for t in turns] == [previous, first["id"]] and not turns[1]["helpers"]
    messages = f"/sessions/{session}/messages"
    server.ok("POST", messages, json={"replace": first["id"]}, expect=(409,))
    server.ok("POST", messages, json={"idempotency_key": "workflow:" + data["key"]}, expect=(409,))
    assert server.ok("GET", "/workflows")["plan"] is None
    summary, = server.ok("GET", f"/workflows/chat/{session}")["jobs"]
    assert summary["plan"] == data["plan"] and not summary["events"] and not summary["children"]
    path = f"/workflows/{first['id']}"
    events = replay["events"]
    tail = server.ok("GET", path, params={"after": events[-2]["seq"]})
    assert tail["events"] == events[-1:] and len(tail["children"]) == 3
    assert not server.ok("GET", path, params={"after": events[-1]["seq"]})["events"]
    server.ok("GET", path, params={"after": "-1"}, expect=(400,))
    for number in range(501):
        harness.store.add_event(first["id"], "progress", {"n": number})
    seq = events[-1]["seq"]
    for page, size in enumerate((250, 250, 1)):
        batch = server.ok("GET", path, params={"after": seq})
        assert [e["data"]["n"] for e in batch["events"]] == list(range(page * 250, page * 250 + size))
        assert batch["more"] == (page != 2) and batch["last_seq"] == seq + size
        seq = batch["last_seq"]
    assert len(server.ok("GET", path)["events"]) == 250
    model.answer = lambda _: "Normal"
    wait(harness, server.say("Normal message", session)[1])
    for private in ("Internal worker text", "Explicit team request", "Team result", "Only this excerpt"):
        assert private not in json.dumps(model.requests[-1]["messages"])
    restarted = Harness()
    try:
        assert Workflows(restarted).chat(session)["jobs"][0]["id"] == first["id"]
    finally:
        restarted.close()


def test_session_grants_and_replay_are_not_interchangeable(server, harness, project, model):
    workspace = server.ok("POST", "/workspaces", json={"path": str(project)})["id"]
    session = server.ok("POST", "/sessions", json={"workspace_id": workspace, "settings": {"tools": [], "skills": []}})["id"]
    other = server.ok("POST", "/sessions", json={})["id"]
    server.ok("POST", "/workflows", json=team(session, "Other"), expect=(409,))
    data = team(session)
    data["plan"]["workspace_id"] = workspace
    data["plan"]["coordinator"]["tools"] = ["read_file"]
    server.ok("POST", "/workflows", json=data, expect=(403,))
    data["plan"]["coordinator"]["tools"] = []
    data["chat"]["session_id"] = other
    server.ok("POST", "/workflows", json=data, expect=(403,))
    assert not model.requests
    blocked, release = threading.Event(), threading.Event()

    def hold(request):
        blocked.set()
        release.wait(8)
        return "Done"

    model.answer = hold
    try:
        first = server.ok("POST", "/workflows", json=team(session))
        assert blocked.wait(5)
        assert server.ok("GET", "/queue")["team_jobs"] == 1
        server.ok("POST", "/workflows", json=team(session, key="another"), expect=(409,))
        server.ok("POST", "/workflows", json=team(other), expect=(409,))
        server.ok("POST", f"/sessions/{session}/messages", json={"text": "Wait"}, expect=(409,))
    finally:
        release.set()
    assert wait(harness, first["id"])["status"] == "completed" and len(model.requests) == 1
    assert server.ok("GET", "/queue")["team_jobs"] == 0
    assert server.ok("GET", f"/sessions/{session}")["title"] == "Check this build"


def test_chat_retry_keeps_original_session(server, harness, model):
    session = server.ok("POST", "/sessions", json={})["id"]
    model.answer = lambda _: 403
    first = server.ok("POST", "/workflows", json=team(session))
    assert wait(harness, first["id"])["status"] == "failed"
    model.answer = lambda _: "Recovered"
    retry = server.ok("POST", f"/workflows/{first['id']}/retry", json={"key": "second"})
    assert retry["session_id"] == session and retry["chat"]["after_turn"] == first["id"]
    assert wait(harness, retry["id"])["answer"] == "Recovered"
    assert [j["id"] for j in server.ok("GET", f"/workflows/chat/{session}")["jobs"]] == [first["id"], retry["id"]]


@pytest.fixture
def connected(server, model, monkeypatch):
    handler = model.http.RequestHandlerClass
    original = handler.do_GET
    checks = {"requests": [], "deny": False, "session": "remote-chat"}

    def remote(self):
        if self.path == "/v1/models":
            return original(self)
        checks["requests"].append((self.path, self.headers.get("authorization")))
        if checks["deny"] or self.path != BASE + "/sessions/" + quote(checks["session"], safe="") or self.headers.get("authorization") != "Bearer session-fixture":
            return self._json({"detail": "private remote data"}, 403)
        self._json({"id": checks["session"], "turns": [{"id": "first", "request": "remote context"},
                                                    {"id": "visible"}, {"id": "old-hidden", "hidden": True}]})

    monkeypatch.setattr(handler, "do_GET", remote)
    server.ok("PUT", "/settings/profiles/Other", json={"url": model.url.removesuffix("/v1"), "secret": "session-fixture"})
    server.ok("PATCH", "/settings", json={"profile": "Other"})
    return checks


def test_connected_private_history_uses_active_verified_profile(server, connected, harness, model):
    data = team("remote-chat", "Other")
    first = server.ok("POST", "/workflows", json=data)
    assert first["session_id"] == "remote-chat" and first["chat"]["after_turn"] == "visible"
    assert wait(harness.connected_team, first["id"])["status"] == "completed"
    assert not harness.store.task(first["id"]) and not server.ok("GET", "/sessions")["sessions"]
    server.ok("GET", "/tasks/" + first["id"], expect=(404,))
    assert not server.ok("GET", "/workflows")["jobs"]
    path = "/workflows/chat/remote-chat"
    again = server.ok("GET", path, params={"profile": "Other"})["jobs"]
    assert [j["id"] for j in again] == [first["id"]]
    assert len(connected["requests"]) == 2
    assert "remote context" not in json.dumps([model.requests, again])
    assert "session-fixture" not in json.dumps(again)
    assert all(t == "Bearer session-fixture" for _, t in connected["requests"])
    assert _device_may("GET", BASE + path)
    assert not _device_may("GET", "/connect/Other" + BASE + path)
    other = team("forbidden", "Other", key="forbidden")
    server.ok("POST", "/workflows", json=other, expect=(403,))
    assert not server.ok("GET", "/workflows/chat/forbidden")["jobs"]
    assert len(connected["requests"]) == 3
    connected["deny"] = True
    server.ok("GET", path, expect=(403,))
    direct = "/workflows/" + first["id"]
    server.ok("GET", direct, expect=(403,))
    for operation in ("/control", "/retry", "/cancel"):
        server.ok("POST", direct + operation, json={}, expect=(403,))
    connected["deny"] = False
    assert len(model.requests) == 1
    restarted = Harness()
    try:
        api = Workflows(restarted)
        api.confirm = lambda profile, session: "visible"
        assert api.chat("remote-chat")["jobs"][0]["id"] == first["id"]
    finally:
        restarted.close()
    profile = next(p for p in harness.config.profiles if p.name == "Other")
    for field, change in (("user", "someone-else"), ("url", model.url), ("channel", "test")):
        old = getattr(profile, field)
        setattr(profile, field, change)
        server.ok("GET", "/workflows/" + first["id"], expect=(404,))
        setattr(profile, field, old)
    server.ok("PATCH", "/settings", json={"profile": "Local Harness"})
    server.ok("GET", "/workflows/" + first["id"], expect=(404,))
    server.ok("GET", path, params={"profile": "Other"}, expect=(409,))


def test_connected_worker_cannot_be_steered_after_a_settings_change(server, model, connected, harness):
    stopped, release = threading.Event(), threading.Event()

    def respond(request):
        text = json.dumps(request["messages"])
        if "Worker instructions in order" in text:
            return '{"tasks":["Assigned task"]}'
        stopped.set()
        release.wait(10)
        return "Initial report"

    model.answer = respond
    root = server.ok("POST", "/workflows", json=team("remote-chat", "Other", workers=1))
    path = "/workflows/" + root["id"]
    try:
        assert stopped.wait(5)
        worker = next(c for c in server.ok("GET", path)["children"] if c["role"] == "worker")
        queue = server.ok("GET", "/queue")
        assert queue["team_jobs"] == 1 and worker["id"] not in json.dumps(queue)
        pause = {"key": "pause", "child": worker["id"], "action": "pause"}
        server.ok("POST", path + "/control", json=pause)
        server.ok("PATCH", "/settings", json={"local_only": True})
        server.ok("POST", path + "/control", json={**pause, "key": "again", "action": "steer", "text": "New guidance"}, expect=(409,))
    finally:
        release.set()
    assert wait(harness.connected_team, root["id"])["status"] == "failed"
    assert server.ok("GET", "/queue")["team_jobs"] == 0
    assert "New guidance" not in json.dumps(model.requests)


def test_connected_namespaced_key_remains_a_single_authorized_segment(server, connected, harness):
    session = "web:build-assistant:00000000-0000-4000-8000-000000000010"
    connected["session"] = session
    first = server.ok("POST", "/workflows", json=team(session, "Other"))
    assert wait(harness.connected_team, first["id"])["status"] == "completed"
    encoded = quote(session, safe="")
    jobs = server.ok("GET", "/workflows/chat/" + encoded, params={"profile": "Other"})["jobs"]
    assert [j["id"] for j in jobs] == [first["id"]]
    assert server.ok("GET", "/workflows/" + first["id"])["chat"]["session_id"] == session
    assert [path for path, _ in connected["requests"]] == [BASE + "/sessions/" + encoded] * 3
    for bad in ("..", "web:a/b", "x%2fy", "x?other", "x#part", "x" * 301):
        server.ok("POST", "/workflows", json=team(bad, "Other"), expect=(400,))
    assert len(connected["requests"]) == 3
