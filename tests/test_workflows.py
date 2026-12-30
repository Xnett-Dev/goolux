"""Workflows through the local Harness Protocol, including closed and re-opened clients."""
import json
import threading
import time

import pytest
from conftest import BASE, last_text, wait

from xnloom.server.app import _device_may
from xnloom.server.runtime import Harness
from xnloom.server.workflows import Workflows


def job(key="first", workers=0):
    def role():
        return {"model": "test/test-model", "instructions": "", "tools": [], "skills": []}

    return {"key": key, "request": "Check this build", "plan": {
        "agent": "assistant", "workspace_id": None, "budget": 12, "concurrency": 3, "timeout": 60, "allow_remote": False,
        "coordinator": role(), "workers": [role() for _ in range(workers)], "reviewer": None}}


def test_provider_registry_has_qualified_ids_and_does_not_export_secrets(server, model):
    server.ok("PUT", "/settings/providers/other", json={"kind": "openai-compatible", "base_url": model.url, "secret": "test-entry"})
    catalog = server.ok("GET", "/providers?fresh=1")
    assert {p["name"] for p in catalog["models"]} == {"test/test-model", "other/test-model"}
    assert all(p["latency_ms"] is not None and p["owner"] == "desktop" and p["origin"] == "local" for p in catalog["providers"])
    assert "test-entry" not in json.dumps(catalog)
    server.ok("PUT", "/settings/providers/other", json={"kind": "openai-compatible", "base_url": model.url, "enabled": False})
    disabled = server.ok("GET", "/providers")
    assert [m["provider"] for m in disabled["models"]] == ["test"]
    old = next(p for p in disabled["providers"] if p["name"] == "other")
    assert old["configured"] and not old["enabled"] and not old["models"] and old["latency_ms"] is None
    server.ok("DELETE", "/settings/providers/other")
    assert [p["name"] for p in server.ok("GET", "/providers")["providers"]] == ["test"]


def test_environment_key_cannot_move_to_another_destination(server, model, monkeypatch):
    monkeypatch.setenv("GOOLUX_TEST_KEY", "example-override")
    unchanged = {"kind": "openai-compatible", "base_url": model.url}
    server.ok("PUT", "/settings/providers/test", json={**unchanged, "enabled": False})
    for update in ({"secret": "replace"}, {"base_url": "https://api.example.org/v1"}):
        server.ok("PUT", "/settings/providers/test", json={**unchanged, **update}, expect=(409,))
    server.ok("DELETE", "/settings/providers/test")
    server.ok("PUT", "/settings/providers/test", json=unchanged, expect=(409,))


def test_provider_diagnostics_never_echo_untrusted_response(server, harness, monkeypatch):
    from xnloom.providers.base import ProviderError

    def failure():
        raise ProviderError("401 authorization failed: example-value")

    monkeypatch.setattr(harness, "connect", lambda _: type("Unavailable", (), {"models": staticmethod(failure)})())
    for result in (server.ok("GET", "/providers"), server.ok("GET", "/models"),
                   server.ok("POST", "/settings/providers/test/test", json={})):
        message = json.dumps(result)
        assert "Authentication failed" in message and "example-value" not in message


def test_replay_restart_and_ordinary_chat(server, harness, model):
    data = job()
    saved = server.ok("POST", "/workflows", json=data)
    assert wait(harness, saved["id"])["status"] == "completed"
    again = server.ok("POST", "/workflows", json=data)
    assert again["id"] == saved["id"] and len(model.requests) == 1
    assert again["children"][0]["phase"] == "answer"
    server.ok("POST", "/workflows", json={**data, "request": "different"}, expect=(409,))
    server.ok("POST", f"/workflows/{saved['id']}/retry", json={"key": "retry"}, expect=(409,))
    _, task = server.say("Normal conversation")
    assert wait(harness, task)["answer"] == "Hello from the model"
    assert len(model.requests) == 2
    restarted = Harness()
    try:
        api = Workflows(restarted)
        assert api.index()["plan"] == data["plan"]
        assert api.get(saved["id"])["answer"] == again["answer"]
        assert api.start(data)["id"] == saved["id"]
        assert len(model.requests) == 2
    finally:
        restarted.close()


def test_external_worker_does_not_inherit_context_or_permissions(server, harness, model):
    server.ok("PUT", "/settings/providers/cloud", json={"kind": "openai-compatible", "base_url": model.url, "local": False})
    data = job(workers=1)
    data["plan"]["workers"][0]["model"] = "cloud/test-model"
    server.ok("POST", "/workflows", json=data, expect=(403,))
    data["plan"]["allow_remote"] = True
    server.ok("POST", "/workflows", json={**data, "request": "my password"}, expect=(403,))
    harness.config.local_only = True
    server.ok("POST", "/workflows", json=data, expect=(403,))
    harness.config.local_only = False
    harness.config.agents[0].local_only = True
    server.ok("POST", "/workflows", json=data, expect=(403,))
    harness.config.agents[0].local_only = False
    harness.config.agents[0].instructions = "private instruction"
    harness.memory.save("user", "", "private", "private memory")
    assert not model.requests
    model.answer = lambda r: '{"tasks":["Inspect label"]}' if "Worker instructions" in last_text(r) else "Checked"
    root = server.ok("POST", "/workflows", json=data)
    assert wait(harness, root["id"])["status"] == "completed"
    assert len(model.requests) == 3
    outbound = json.dumps(model.requests)
    assert "private instruction" not in outbound and "private memory" not in outbound
    assert server.ok("GET", "/workflows")["plan"]["allow_remote"] is False


def test_worker_checkpoint_steering_scope_pause_and_reconnect(server, model, harness):
    started, resume = threading.Event(), threading.Event()

    def reply(r):
        text = last_text(r)
        if "Worker instructions in order" in text:
            return '{"tasks":["Run A","Run B","Run C"]}'
        if "Worker reports:" in text:
            assert "use revised input" in text and "Revised" in text
            return "All checked"
        if "use revised input" in json.dumps(r["messages"]):
            return "Revised"
        if "Run A" in text:
            started.set()
            resume.wait(10)
        return "First pass"

    model.answer = reply
    root = server.ok("POST", "/workflows", json=job(workers=3))
    path = f"/workflows/{root['id']}"
    assert started.wait(5)
    current = server.ok("GET", path)
    worker = next(t for t in current["children"] if t["worker"] == 1)
    pause = {"key": "hold", "action": "pause", "child": worker["id"]}
    try:
        server.ok("POST", path + "/cancel", json={"child": ""}, expect=(400,))
        server.ok("POST", path + "/control", json={**pause, "child": root["id"]}, expect=(404,))
        server.ok("POST", path + "/control", json={**pause, "child": current["children"][0]["id"]}, expect=(403,))
        server.ok("POST", path + "/control", json=pause)
        guide = {**pause, "key": "guide", "action": "steer", "text": "use revised input"}
        for _ in range(2):
            server.ok("POST", path + "/control", json=guide)
        server.ok("POST", path + "/control", json={**guide, "text": "different"}, expect=(409,))
    finally:
        resume.set()
    time.sleep(0.2)
    state = Workflows(harness).get(root["id"])
    current = next(t for t in state["children"] if t["worker"] == 1)
    assert current["paused"] and len(current["controls"]) == 2 and current["controls"][1]["status"] == "pending"
    server.ok("POST", path + "/control", json={**pause, "action": "resume", "key": "continue"})
    assert wait(harness, root["id"])["answer"] == "All checked"
    completed = server.ok("GET", path)
    assert sorted(c["worker"] for c in completed["children"] if c["role"] == "worker") == [1, 2, 3]
    assert len(model.requests) == 6
    assert all(c["status"] == "applied" for step in completed["children"] for c in step["controls"])
    server.ok("POST", path + "/control", json={**guide, "key": "late"}, expect=(409,))


def test_disabled_provider_fails_closed_retry_is_idempotent(server, harness, model):
    data = job()
    server.ok("PUT", "/settings/providers/test", json={"kind": "openai-compatible", "base_url": model.url, "enabled": False})
    first = server.ok("POST", "/workflows", json=data)
    assert wait(harness, first["id"])["status"] == "failed" and not model.requests
    server.ok("PUT", "/settings/providers/test", json={"kind": "openai-compatible", "base_url": model.url})
    path = f"/workflows/{first['id']}/retry"
    second = server.ok("POST", path, json={"key": "retry"})
    assert second["retry_of"] == first["id"] and wait(harness, second["id"])["status"] == "completed"
    assert server.ok("POST", path, json={"key": "retry"})["id"] == second["id"] and len(model.requests) == 1


@pytest.mark.parametrize("method,path", [("GET", "/providers"), ("PUT", "/settings/providers/test"),
                                         ("DELETE", "/settings/providers/test"), ("POST", "/settings/providers/test/test"),
                                         ("GET", "/workflows"), ("POST", "/workflows"), ("GET", "/workflows/job"),
                                         ("POST", "/workflows/job/control"), ("POST", "/workflows/job/cancel"),
                                         ("POST", "/workflows/job/retry")])
def test_paired_controls_are_only_available_on_the_pairing_host(method, path):
    assert _device_may(method, BASE + path)
    assert not _device_may(method, "/connect/Test" + BASE + path)
