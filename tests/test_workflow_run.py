"""A real harness, SQLite store, scheduler and loop with an in-process model stand-in."""
import json
import threading
import time
from unittest.mock import Mock

import pytest

from xnloom import config
from xnloom.harness import loop
from xnloom.providers.base import AIProvider, ProviderError, ProviderResult, ToolCall
from xnloom.providers.transport import BEFORE_REQUEST, BUDGETED_CALL, DEADLINE
from xnloom.server import runtime, workflow_run, workflows
from xnloom.server.runtime import Harness, Refused
from xnloom.server.scheduler import Entry


class Script(AIProvider):
    def __init__(self):
        self.calls = []
        self.reply = lambda call: "Answer"

    def models(self):
        return [{"id": n, "tools": True, "context": 16000} for n in ("one", "two", "three")]

    def chat(self, *, system, messages, tools, model, on_delta, **options):
        assert BUDGETED_CALL.get() and DEADLINE.get()
        BEFORE_REQUEST.get()()
        call = {"model": model, "system": system, "messages": [*messages], "tools": [t["name"] for t in tools]}
        self.calls.append(call)
        answer = self.reply(call)
        on_delta("thinking", "hidden reasoning")
        if isinstance(answer, ToolCall):
            return ProviderResult("", [answer], "tool_use", {"role": "assistant", "content": ""}, 10, 5)
        on_delta("text", answer[:3])
        on_delta("text", answer[3:])
        return ProviderResult(answer, assistant_message={"role": "assistant", "content": answer}, input_tokens=10, output_tokens=5)

    def tool_result_messages(self, tool_calls, results):
        return [{"role": "tool", "content": r} for r in results]


def role(model="one", **fields):
    return {"model": f"test/{model}", "tools": [], "skills": [], "instructions": "", **fields}


@pytest.fixture
def job(home, monkeypatch):
    # A workflow must never discover or invoke MCP tools.
    monkeypatch.setattr(runtime, "McpTools", lambda: Mock(spec=["close"]))
    h = Harness()
    h.config.providers = [config.ProviderConfig("test", "openai-compatible", "http://localhost:9000/v1", local=True)]
    script = Script()
    monkeypatch.setattr(h, "connect", lambda name: script)
    plan = {"coordinator": role(), "workers": [], "reviewer": None, "agent": "assistant", "workspace_id": None,
            "concurrency": 2, "budget": 10, "timeout": 60, "allow_remote": False, "_era": h._era}
    session = h.store.create_session("assistant")
    root = h.store.create_task(session["id"], "Explain the result")
    events = []

    def run():
        return workflow_run.run(h, root, session, plan, lambda kind, data: events.append((kind, data)))

    yield h, script, root, plan, events, run
    h.close()


def children(h, root):
    return [h.store.task(row["id"]) for row in h.store.rows("SELECT id FROM tasks WHERE parent_id=? ORDER BY rowid", root["id"])]


def test_parallel_assembly_and_review_are_accounted_once(job):
    h, script, root, plan, events, run = job
    plan.update(workers=[role("two"), role("three")], reviewer=role("two"), budget=5)
    together = threading.Barrier(2, timeout=4)

    def reply(call):
        if "Plan exactly" in call["system"]:
            return '{"tasks":["Part A","Part B"]}'
        if "Complete only" in call["system"]:
            together.wait()
            return f"Report {call['model']}"
        evidence = call["messages"][0]["content"]
        assert "Report two" in evidence and "Report three" in evidence
        if "Verify the draft" in call["system"]:
            assert "Draft answer" in evidence
            return "Reviewed"
        return "Draft answer"

    script.reply = reply
    assert run() == "Reviewed"
    rows = children(h, root)
    assert [t["details"]["phase"] for t in rows] == ["plan", "work", "work", "assemble", "review"]
    assert {t["details"]["worker"] for t in rows[1:3]} == {1, 2}
    assert all(t["model"].startswith("test/") and t["status"] == "completed" and len(t["details"]["calls"]) == 1 for t in rows)
    assert len(h.store.rows("SELECT * FROM model_calls")) == len(script.calls) == 5
    totals = h.store.totals([root["session_id"]])[root["session_id"]]
    assert (totals["input_tokens"], totals["output_tokens"]) == (50, 25)
    assert [t["id"] for t in h.store.turns(root["session_id"])] == [root["id"]]
    assert not h.scheduler.state()["running"]
    assert len([d for k, d in events if k == "stage" and d["status"] == "completed"]) == 5


def test_single_model_streams_visible_text_only_and_drops_deltas(job, monkeypatch):
    h, script, root, _, events, run = job
    h.config.agents[0].instructions = "private saved note"
    h.store.update("sessions", root["session_id"], settings=json.dumps({"instructions": "saved session note"}))
    seen = []
    original = h.event

    def capture(child, kind, data):
        if kind == "delta":
            seen.append(data)
        original(child, kind, data)

    monkeypatch.setattr(h, "event", capture)
    script.reply = lambda call: "Live answer<think>unwanted text</think>"
    assert run() == "Live answer"
    assert all(d["kind"] == "text" for d in seen) and "".join(d["text"] for d in seen) == "Live answer"
    assert "saved" not in json.dumps(script.calls) and len(script.calls) == 1
    row, = children(h, root)
    persisted = json.dumps([h.store.events(row["id"]), row, events])
    assert "hidden reasoning" not in persisted and "unwanted text" not in persisted
    assert all(e["type"] != "delta" for e in h.store.events(row["id"]))


def test_selected_skill_and_workspace_read_only(job, project, monkeypatch):
    h, script, root, plan, events, run = job
    plan.update(coordinator=role(tools=["read_file"], skills=["alpha"]), workspace_id=h.open_workspace(str(project))["id"])
    monkeypatch.setattr(h.library, "usable", lambda: [{"name": "alpha", "body": "A short hint"}, {"name": "beta", "body": "Other hint"}])
    h.config.agents[0].tools = ["read_file"]

    def reply(call):
        assert "A short hint" in call["system"] and "Other hint" not in call["system"]
        assert call["tools"] == ["read_file"]
        if len(script.calls) == 1:
            return ToolCall("one", "read_file", {"path": "main.py"})
        if len(script.calls) == 2:
            assert "print(" in call["messages"][-1]["content"]
            return ToolCall("two", "read_file", {"path": ".env"})
        assert "denied" in call["messages"][-1]["content"]
        return "Checked"

    script.reply = reply
    assert run() == "Checked"
    row, = children(h, root)
    assert [e["status"] for e in row["details"]["tools"]] == ["executed", "denied"]
    assert len([d for k, d in events if k == "progress" and d["event"] == "tool_finished"]) == 2
    assert "print(" not in json.dumps([h.store.events(row["id"]), events])
    assert "very-secret" not in json.dumps(script.calls)


@pytest.mark.parametrize("tool", ["open_folder", "write_file", "run_command", "web_search", "search_memory", "read_file"])
def test_tool_scope_cannot_expand_assistant_permissions(job, project, tool):
    h, script, _, plan, _, run = job
    h.config.agents[0].tools = []
    plan.update(workspace_id=h.open_workspace(str(project))["id"], coordinator=role(tools=[tool]))
    with pytest.raises(Refused) as error:
        run()
    assert error.value.code == "tool_scope" and not script.calls


def test_steering_before_and_after_answer_revises_same_worker_and_reaches_coordinator(job, monkeypatch):
    h, script, root, plan, _, run = job
    plan.update(workers=[role("two")], budget=4)
    checkpoints = []

    def steer(harness, parent_id, child_id, deadline, closing=False):
        assert parent_id == root["id"] and deadline > time.monotonic()
        assert harness.store.task(child_id)["details"]["worker"] == 1
        checkpoints.append(closing)
        if len(checkpoints) == 1:
            return ["Focus on the first item"]
        if closing and checkpoints.count(True) == 1:
            return ["Also cover the second item"]
        return []

    def reply(call):
        if len(script.calls) == 1:
            return '{"tasks":["Check both items"]}'
        if len(script.calls) == 2:
            assert "Focus on the first item" in call["system"]
            return "First draft"
        if len(script.calls) == 3:
            assert "Also cover the second item" in call["system"] and "First draft" in str(call["messages"])
            return "Revised report"
        assert "Also cover the second item" in str(call["messages"]) and "Revised report" in str(call["messages"])
        return "Assembled"

    monkeypatch.setattr(workflows, "checkpoint", steer)
    script.reply = reply
    assert run() == "Assembled"
    rows = children(h, root)
    assert len(rows) == 3 and rows[1]["answer"] == "Revised report"
    assert rows[1]["usage"]["model_calls"] == 2 and checkpoints.count(True) == 2


def test_shared_budget_stops_before_an_extra_model_call(job, project):
    h, script, root, plan, _, run = job
    plan.update(budget=1, workspace_id=h.open_workspace(str(project))["id"], coordinator=role(tools=["list_files"]))
    script.reply = lambda _: ToolCall("call", "list_files", {})
    with pytest.raises(Refused) as error:
        run()
    assert error.value.code == "budget" and len(script.calls) == 1
    assert not h.scheduler.state()["running"] and children(h, root)[0]["status"] == "failed"


def test_queued_workflow_times_out_and_releases_waiter(job):
    h, script, root, plan, _, run = job
    h.scheduler.wait(Entry("other", "busy", "Busy", "test/one", "test", True), lambda: False, lambda *_: None)
    plan["timeout"] = 0.15
    try:
        with pytest.raises(Refused) as error:
            run()
        assert error.value.code == "timeout" and not script.calls
        assert not h.scheduler.state()["waiting"] and children(h, root)[0]["status"] == "failed"
    finally:
        h.scheduler.release("other")


@pytest.mark.parametrize("cancel_root", [True, False])
def test_cancellation_stops_the_team_without_another_call(job, cancel_root):
    h, script, root, plan, _, run = job
    plan["workers"] = [role("two")]

    def reply(call):
        if call["model"] == "one":
            return '{"tasks":["Read this"]}'
        h.cancel(root["id"] if cancel_root else children(h, root)[-1]["id"])
        return "Too late"

    script.reply = reply
    with pytest.raises(loop.Cancelled):
        run()
    assert [t["status"] for t in children(h, root)] == ["completed", "cancelled"]
    assert len(script.calls) == 2 and not h.scheduler.state()["running"]


def test_provider_failure_has_no_fallback_retry_or_raw_error(job):
    h, script, root, _, events, run = job

    def fail(_):
        raise ProviderError("provider's private error")

    script.reply = fail
    with pytest.raises(Refused) as error:
        run()
    row, = children(h, root)
    assert error.value.code == "provider_error" and len(script.calls) == 1
    assert row["status"] == "failed" and len(row["details"]["calls"]) == 1
    assert "private error" not in json.dumps([row, events, h.store.events(row["id"])])


@pytest.mark.parametrize("malformed", ["A free text plan", '{"tasks":[]}', '{"tasks":["", "B"]}', '{"tasks":[1, 2]}'])
def test_malformed_plan_stops_before_worker_calls(job, malformed):
    h, script, root, plan, _, run = job
    plan["workers"] = [role("two"), role("three")]
    script.reply = lambda _: malformed
    with pytest.raises(Refused) as error:
        run()
    assert error.value.code == "invalid_plan" and len(script.calls) == 1
    assert children(h, root)[0]["status"] == "failed"


def test_ollama_parse_failure_cannot_spend_a_second_request(job, monkeypatch, project):
    from xnloom.providers import ollama

    h, script, root, plan, _, run = job
    plan.update(budget=1, workspace_id=h.open_workspace(str(project))["id"], coordinator=role(tools=["read_file"]))
    h.config.limits = {"per_minute": {"test": 10}}
    adapter = ollama.OllamaProvider("http://localhost:9000")
    monkeypatch.setattr(adapter, "models", script.models)
    monkeypatch.setattr(h, "connect", lambda name: adapter)
    sent = []

    def attempt(*args, **kwargs):
        BEFORE_REQUEST.get()()
        sent.append(True)
        raise ollama._ToolParseError("malformed tool call")

    monkeypatch.setattr(adapter, "_post", attempt)
    with pytest.raises(Refused) as error:
        run()
    assert error.value.code == "provider_error"
    assert sent == [True] and len(h.scheduler._calls["test"]) == 1
    assert len(children(h, root)[0]["details"]["calls"]) == 1
    assert BEFORE_REQUEST.get() is None and not BUDGETED_CALL.get() and DEADLINE.get() is None


def test_provider_change_after_tool_aborts_before_another_call(job, project):
    h, script, root, plan, _, run = job
    plan.update(workspace_id=h.open_workspace(str(project))["id"], coordinator=role(tools=["list_files"]))

    def revoke(_):
        h.config.providers[0].enabled = False
        h.save_config()
        return ToolCall("one", "list_files", {})

    script.reply = revoke
    with pytest.raises(Refused) as error:
        run()
    assert error.value.code == "changed" and len(script.calls) == 1
    assert children(h, root)[0]["status"] == "failed" and not h.scheduler.state()["running"]


@pytest.mark.parametrize("reason", ["global", "agent", "no_consent", "workspace", "skill", "private_prompt"])
def test_external_model_never_receives_private_inputs(job, reason, project):
    h, script, root, plan, _, run = job
    h.config.providers[0].local = False
    h.config.local_only = reason == "global"
    h.config.agents[0].local_only = reason == "agent"
    plan["allow_remote"] = reason != "no_consent"
    if reason == "workspace":
        plan["workspace_id"] = h.open_workspace(str(project))["id"]
    if reason == "skill":
        plan["coordinator"]["skills"] = ["local-notes"]
    if reason == "private_prompt":
        root["request"] = "Summarize confidential information"
    with pytest.raises(Refused) as error:
        run()
    assert error.value.code == "local_only" and not script.calls


def test_external_model_can_assemble_an_explicit_public_request_without_saved_context(job):
    h, script, _, plan, _, run = job
    h.config.providers.append(config.ProviderConfig("remote", "openai-compatible", "https://example.test/v1", local=False))
    h.config.agents[0].instructions = "Saved content"
    plan.update(allow_remote=True, coordinator=role(model="one") | {"model": "remote/one"}, workers=[role("two")])
    script.reply = lambda _: ['{"tasks":["Check input"]}', "Report", "Final"][len(script.calls) - 1]
    assert run() == "Final"
    assert "Saved content" not in str(script.calls)
    assert all(not c["tools"] for c in script.calls)


def test_failure_wakes_paused_sibling(job, monkeypatch):
    h, script, root, plan, _, run = job
    plan.update(workers=[role("two"), role("three")], timeout=5)
    paused = threading.Event()
    actual = workflows.checkpoint

    def pause(harness, root_id, child_id, deadline, closing=False):
        if harness.store.task(child_id)["details"]["worker"] == 1:
            harness.event(child_id, "control", {"action": "pause", "key": "hold", "text": ""})
            paused.set()
        return actual(harness, root_id, child_id, deadline, closing=closing)

    def reply(call):
        if call["model"] == "one":
            return '{"tasks":["First","Second"]}'
        assert paused.wait(1)
        raise ProviderError("Worker failed")

    monkeypatch.setattr(workflows, "checkpoint", pause)
    script.reply = reply
    with pytest.raises(Refused) as error:
        run()
    assert error.value.code == "provider_error"
    assert sorted(t["status"] for t in children(h, root)) == ["cancelled", "completed", "failed"]
    assert len(script.calls) == 2 and not h.scheduler.state()["running"]


def test_chat_stop_one_worker_preserves_sibling_and_excludes_partial(job):
    h, script, root, plan, _, run = job
    plan.update(workers=[role("two"), role("three")], _session=root["session_id"])
    together = threading.Barrier(2, timeout=4)

    def reply(call):
        if "Plan exactly" in call["system"]:
            return '{"tasks":["Part A","Part B"]}'
        if "Complete only" in call["system"]:
            together.wait()
            if call["model"] == "two":
                h.cancel(next(t["id"] for t in children(h, root) if t["model"] == "test/two"))
                return "Excluded draft"
            return "Independent result"
        evidence = call["messages"][0]["content"]
        assert "Independent result" in evidence and "Excluded draft" not in evidence and "cancelled" in evidence
        return "Summary"

    script.reply = reply
    assert run() == "Partial report · Stopped workers: 1\n\nSummary"
    assert sorted(t["status"] for t in children(h, root)) == ["cancelled", "completed", "completed", "completed"]
