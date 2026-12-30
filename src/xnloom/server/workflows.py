"""Desktop-owned provider inventory and durable workflows on the harness's sessions, tasks and events."""
from __future__ import annotations

import hashlib
import json
import re
import time
from dataclasses import asdict
from urllib.parse import urlsplit

from xnloom import config
from xnloom.harness import loop
from xnloom.providers.factory import KINDS
from xnloom.routing import router
from xnloom.server.runtime import Harness, Refused
from xnloom.sessions.store import LIVE, Store


class _Connected:
    """Share the host's scheduler and limits. Connected records stay separate from its local chats and raw task APIs."""
    cancel, event, _written = Harness.cancel, Harness.event, Harness._written

    def __init__(self, desktop, path):
        self.desktop, self.store = desktop, Store(path)
        with self.store.atomic():
            for task_id in self.store.interrupted():
                self.store.add_event(task_id, "finished", {"status": "interrupted", "reason": "The desktop stopped."})
                self.store.drop_deltas(task_id)

    def __getattr__(self, name):
        return getattr(self.desktop, name)


def _profile(h):
    profile = next((p for p in h.config.profiles if p.name == h.config.profile), None)
    if profile is None:
        raise Refused("no_connection", "Choose an active connection.", 409)
    return profile


def _scope(profile):
    # A signed-in user's refresh token rotates. Only anonymous, fixed-token profiles depend on the stored credential.
    fixed = None
    if not profile.user and profile.url != "local" and not profile.url.startswith("ssh://"):
        fixed = config.get_secret(f"connection:{profile.name}")
    return hashlib.sha256(json.dumps([profile.name, profile.url, profile.channel, profile.user, fixed]).encode()).hexdigest()


def check_chat(h, plan, role):
    """Recheck explicit grants after waits and before every file or model call."""
    if "_scope" not in plan:
        return
    if plan["_scope"] != _scope(_profile(h)):
        raise Refused("changed", "The active connection changed. Reopen the conversation.", 409)
    if isinstance(h, _Connected):
        if plan["workspace_id"] or role["tools"]:
            raise Refused("scope", "Connected chats cannot use desktop folders.", 403)
        return
    session = h.store.session(plan["_session"])
    if not session or session["agent"] != plan["agent"] or (plan["workspace_id"] and session["workspace_id"] != plan["workspace_id"]):
        raise Refused("scope", "Use the conversation’s assistant and folder.", 403)
    settings = session.get("settings") or {}
    for name in ("tools", "skills"):
        granted = settings.get(name)
        if granted is not None and set(role[name]) - set(granted):
            raise Refused("scope", f"The conversation does not allow these {name}.", 403)


def provider_problem(message):
    """A provider may echo headers or a private URL in its failure response."""
    reason = message.lower()
    if "sign in" in reason:
        return "Please sign in to this provider."
    if "401" in reason or "403" in reason or "key" in reason:
        return "Authentication failed. Check the provider key or account access."
    if "429" in reason:
        return "Provider rate limit reached. Try again later."
    return "Model list unavailable. Check the endpoint and its connection."


def registry(h, fresh=False, *, paired=False):
    """The desktop owns these credentials, even while a different harness serves the chat."""
    models, problems = h.models(fresh, local_only=bool(paired and h.config.local_only))
    providers = []
    for p in h.config.providers:
        kind = KINDS[p.kind]
        found = [m for m in models if m.provider == p.name]
        auth = "account" if kind.sign_in else "api-key" if kind.needs_key else "none" if p.kind == "ollama" else "optional-key"
        configured = bool(p.account() if kind.sign_in else config.get_secret(f"provider:{p.name}"))
        host = urlsplit(p.base_url or "").hostname
        ops = p.kind == "openai-compatible" and (p.name == "ops-center" or
              (host and any(pr.name.lower() == "ops center" and urlsplit(pr.url).hostname == host for pr in h.config.profiles)))
        capabilities = [name for name, supported in (
            ("chat", any(not m.embeddings and not m.pictures for m in found)), ("tools", any(m.tools for m in found)),
            ("vision", any(m.vision for m in found)), ("images", any(m.pictures for m in found)),
            ("embeddings", any(m.embeddings for m in found))) if supported]
        providers.append({"name": p.name, "kind": p.kind, "owner": "desktop", "enabled": p.enabled,
                          "origin": "ops-center" if ops else "local" if p.is_local else "external",
                          "models": [m.name for m in found], "latency_ms": h.provider_latency.get(p.name),
                          "problem": provider_problem(problems[p.name]) if p.name in problems else None,
                          "auth": auth, "configured": configured, "capabilities": capabilities})
    return {"providers": providers, "models": [{"name": m.name, **asdict(m), "cost": m.cost} for m in models],
            "default": h.config.default_model, "local_only": h.config.local_only}


def resolve(h, plan, model: str) -> router.Model:
    """Re-check the exact target on every call. Never reroute a failed or revoked assignment."""
    name, _, model_id = model.partition("/")
    models, _ = h.models(local_only=not plan["allow_remote"] or h.config.local_only or h._agent(plan).local_only)
    with h._lock:
        if plan.get("_era", h._era) != h._era:
            raise Refused("changed", "Settings changed during the workflow. Check the providers and retry.", 409)
        target = next((m for m in models if m.provider == name and m.id == model_id and not m.embeddings and not m.pictures), None)
        provider = next((p for p in h.config.providers if p.name == name), None)
        if provider and not provider.is_local and (h.config.local_only or h._agent(plan).local_only or not plan["allow_remote"]):
            raise Refused("local_only", "This job is limited to local models.", 409)
        if not target or not provider or not provider.enabled:
            raise Refused("model_unavailable", f"{model} is unavailable. Check its provider.", 409)
        if not target.local:
            limit = h.config.max_cost
            if limit is not None and (target.cost is None or target.cost > limit):
                raise Refused("cost", "The model price is unknown or above your cost limit.", 409)
        return target


def _text(value, maximum=2000, *, optional=False):
    if not isinstance(value, str) or len(value) > maximum or not (optional or value.strip()):
        raise Refused("bad_field", f"Provide text of up to {maximum} characters.")
    return value.strip()


def _key(data):
    value = data.get("key")
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", value):
        raise Refused("bad_key", "Provide a unique request ID.")
    return value


def _check_plan(h, plan, text):
    from xnloom.server.workflow_run import READ_TOOLS

    if not isinstance(plan, dict) or set(plan) != {"agent", "coordinator", "reviewer", "workers", "concurrency",
                                                  "budget", "timeout", "workspace_id", "allow_remote"}:
        raise Refused("invalid_plan", "Provide the workflow roles, agent, scope and limits.")
    for name, low, high in (("budget", 1, 100), ("timeout", 20, 1800), ("concurrency", 1, 4)):
        if type(plan[name]) is not int or not low <= plan[name] <= high:
            raise Refused("bad_limit", f"{name} must be between {low} and {high}.")
    if not isinstance(plan["allow_remote"], bool) or not isinstance(plan["workers"], list) or len(plan["workers"]) > 6:
        raise Refused("invalid_plan", "Choose up to six workers and a sharing policy.")
    agent = h._agent({"agent": _text(plan["agent"], 64)})
    workspace = plan["workspace_id"]
    if workspace is not None and not h.workspace(_text(workspace, 100)):
        raise Refused("scope", "Choose an existing workspace.")
    if plan["reviewer"] is not None and not plan["workers"]:
        raise Refused("invalid_plan", "A reviewer needs a worker.")
    roles = [plan["coordinator"], *plan["workers"]]
    if plan["reviewer"] is not None:
        roles.append(plan["reviewer"])
    private = bool(workspace or router.PRIVATE.search(text))
    available = {s["name"] for s in h.library.usable()}
    remote = False
    for role in roles:
        if not isinstance(role, dict) or set(role) != {"model", "instructions", "tools", "skills"}:
            raise Refused("invalid_role", "Choose each role's model, instructions, tools and skills.")
        if not all(isinstance(role[k], list) and len(role[k]) <= 20 and all(isinstance(v, str) for v in role[k])
                   for k in ("tools", "skills")):
            raise Refused("invalid_role", "Use a list of tool or skill names.")
        tools = set(role["tools"])
        if tools and (not workspace or not tools <= READ_TOOLS or agent.tools is not None and not tools <= set(agent.tools)):
            raise Refused("tool_scope", "Only granted read tools in a selected workspace are available.", 403)
        if not set(role["skills"]) <= available:
            raise Refused("unavailable_skill", "Select enabled skills.")
        instructions = _text(role["instructions"], optional=True)
        private |= bool(tools or role["skills"] or router.PRIVATE.search(instructions))
        model = _text(role["model"], 512)
        if "/" not in model or model != role["model"]:
            raise Refused("model", "Choose a provider and a model.")
        if not h.config.provider(model.partition("/")[0]).is_local:
            remote = True
    if remote and (private or not plan["allow_remote"] or agent.local_only or h.config.local_only):
        raise Refused("local_only", "Remote inference needs explicit permission and cannot use a private request, workspace, tools or skills.", 403)
    return remote


def _controls(h, child):
    """Controls belong to a single child. Rebuild their receipts after a reconnect."""
    changes, paused, closed = {}, False, False
    for row in h.store.rows("SELECT type,at,data FROM events WHERE task_id=? AND type IN ('control','applied','closed') ORDER BY seq", child["id"]):
        data = json.loads(row["data"])
        if row["type"] == "control":
            changes[data["key"]] = {**data, "at": row["at"], "status": "pending"}
            if data["action"] != "steer":
                paused = data["action"] == "pause"
        elif row["type"] == "closed":
            closed = True
        else:
            changes[data["key"]]["status"] = "applied"
    if child["status"] not in LIVE:
        closed, paused = True, False
        for item in changes.values():
            if item["status"] == "pending":
                item["status"] = "interrupted"
    return changes, paused, closed


def paused(h, child_id):
    return _controls(h, h.store.task(child_id))[1]


def checkpoint(h, root_id, child_id, deadline, closing=False):
    """Consume guidance once, atomically with closing the last opportunity to steer."""
    generation = h.store.task(root_id)["details"].get("chat_generation")
    while True:
        with h._lock:
            if h.stopping(root_id) or h.stopping(child_id):
                raise loop.Cancelled()
            if generation is not None and generation != h._era:
                raise Refused("changed", "Settings changed. Check the conversation and retry.", 409)
            if time.monotonic() >= deadline:
                raise Refused("timeout", "The workflow reached its time limit.", 409)
            child = h.store.task(child_id)
            pending, paused, _ = _controls(h, child)
            messages = []
            for item in pending.values():
                if item["status"] != "pending":
                    continue
                if item["action"] == "steer":
                    if paused:
                        continue
                    messages.append(item["text"])
                h.event(child_id, "applied", {"key": item["key"]})
            if not paused:
                if closing and not messages:
                    h.event(child_id, "closed", {})
                return messages
        time.sleep(0.1)


def _step(h, task):
    details, child_id = task["details"], task["id"]
    controls, paused, _ = _controls(h, task)
    calls = details.get("calls") or []
    last = calls[-1] if calls else {}
    start = task.get("started_at")
    answer = task["answer"] or ""
    if task["status"] in LIVE:
        fragments = h.store.rows("SELECT data FROM events WHERE task_id=? AND type='delta' ORDER BY seq DESC LIMIT 512", child_id)
        answer = "".join(d.get("text", "") for d in map(json.loads, (r["data"] for r in reversed(fragments))) if d.get("kind") == "text")
    return {"id": child_id, "role": details.get("role"), "phase": details.get("phase"), "worker": details.get("worker"),
            "model": task["model"], "status": task["status"], "request": task["request"], "reason": task["reason"],
            "summary": (task["answer"] or "")[:2000], "output": answer, "local": details.get("local"),
            "ttft_ms": last.get("ttft_ms"), "tokens_per_second": last.get("gen_tps") or last.get("e2e_tps"),
            "elapsed_ms": round(1000 * ((task["finished_at"] or time.time()) - start)) if start else None,
            "cost": sum(c["cost"] for c in calls) if calls and all(c.get("cost") is not None for c in calls) else None,
            "tokens": sum((task.get("usage") or {}).get(k, 0) or 0 for k in ("input_tokens", "output_tokens")) or None,
            "paused": paused, "controls": list(controls.values())}


class Workflows:
    def __init__(self, h):
        self.h = h
        self.confirm = None  # server callback, authenticated GET only

    def _connected(self, create=False):
        with self.h._lock:
            path = self.h.store.path.with_name("connected-team.db")
            if self.h.connected_team is None and (create or path.exists()):
                self.h.connected_team = _Connected(self.h, path)
            return self.h.connected_team

    def _authorize(self, chat, *, verify=True):
        if not isinstance(chat, dict) or set(chat) != {"profile", "session_id"}:
            raise Refused("bad_chat", "Choose an active connection and conversation.")
        session_id = chat["session_id"]
        # A remote conversation may have a namespaced key such as web:assistant:uuid.
        # It must still fit a single path component, without separators or URL escapes.
        if not isinstance(session_id, str) or not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_:@.+-]{0,299}", session_id):
            raise Refused("bad_chat", "Choose a conversation.")
        profile = _profile(self.h)
        if profile.name != chat["profile"]:
            raise Refused("changed", "The active connection changed. Reopen the conversation.", 409)
        scope = _scope(profile)
        if profile.url == "local":
            if not self.h.store.session(session_id):
                raise Refused("no_session", "The conversation does not exist.", 404)
            last = self.h.store.one("SELECT id FROM tasks WHERE session_id=? AND parent_id IS NULL AND NOT hidden "
                                    "ORDER BY created_at DESC, rowid DESC LIMIT 1", session_id)
            anchor = last["id"] if last else None
        elif verify:
            if not self.confirm:
                raise Refused("not_allowed", "The connection could not be verified.", 403)
            anchor = self.confirm(profile, session_id)
        else:
            anchor = None
        if scope != _scope(_profile(self.h)):
            raise Refused("changed", "The active connection changed. Reopen the conversation.", 409)
        return scope, profile.url != "local", anchor

    def _root(self, job_id):
        h = self.h
        task = h.store.task(job_id)
        if not task and _profile(h).url != "local":
            if connected := self._connected():
                h, task = connected, connected.store.task(job_id)
        if (not task or task["hidden"] or task["parent_id"] or "workflow" not in task["details"] or
                ("chat" in task["details"] and task["details"].get("chat_scope") != _scope(_profile(h)))):
            raise Refused("no_workflow", "Unknown workflow.", 404)
        return h, task

    @staticmethod
    def _child(h, job_id, child_id):
        task = h.store.task(_text(child_id, 100))
        if not task or task["parent_id"] != job_id:
            raise Refused("no_step", "Unknown workflow step.", 404)
        return task

    def chat(self, session_id, profile=None):
        chat = {"profile": profile if profile is not None else self.h.config.profile, "session_id": session_id}
        scope, remote, _ = self._authorize(chat, verify=False)
        h = self._connected() if remote else self.h
        if not h:
            return {"jobs": []}
        rows = h.store.rows("""SELECT id,session_id,status,request,answer,reason,model,created_at,finished_at,details
            FROM tasks WHERE parent_id IS NULL AND NOT hidden AND idempotency_key LIKE 'workflow:%' AND json_valid(details)
            AND json_extract(details, '$.chat_scope')=? AND json_extract(details, '$.chat.session_id')=?
            ORDER BY created_at, rowid""", scope, session_id)
        if rows and remote and self._authorize(chat)[0] != scope:
            raise Refused("changed", "Reopen the conversation.", 409)
        return {"jobs": [self._summary({**row, "details": json.loads(row["details"])}) for row in rows]}

    def active(self):
        """Include paused work between calls. No titles or remote identifiers go into the local queue summary."""
        return sum(h.store.one("""SELECT count(*) AS count FROM tasks WHERE parent_id IS NULL AND status IN (?, ?, ?)
            AND idempotency_key LIKE 'workflow:%' AND json_type(details,'$.workflow')='object'""", *LIVE)["count"]
                   for h in (self.h, self.h.connected_team) if h)

    def index(self, *, paired=False):
        from xnloom.server.workflow_run import READ_TOOLS
        h = self.h
        # The host's legacy standalone jobs and saved role instructions have no shared chat identity.
        ids = [] if paired else h.store.rows(
            "SELECT id FROM tasks WHERE parent_id IS NULL AND idempotency_key LIKE 'workflow:%' "
            "AND NOT hidden AND json_valid(details) AND json_type(details,'$.workflow')='object' "
            "AND json_type(details,'$.chat') IS NULL ORDER BY created_at DESC LIMIT 30")
        jobs = [self.get(row["id"], summary=True) for row in ids]
        plan = {**jobs[0]["plan"], "allow_remote": False} if jobs else None
        agents = [{"name": a.name, "title": a.title, "local_only": a.local_only, "tools": a.tools} for a in h.config.agents]
        limits = h.scheduler.state()["limits"]
        return {"jobs": jobs, "plan": plan, "agents": agents,
                "limits": {key: limits[key] for key in ("running", "local_model", "models")},
                "workspaces": h.store.rows("SELECT id,name AS title FROM workspaces ORDER BY name"),
                "tools": sorted(READ_TOOLS), "skills": [s["name"] for s in h.library.usable()]}

    @staticmethod
    def _summary(task):
        chat = task["details"].get("chat")
        return {**{k: task[k] for k in ("id", "session_id", "status", "request", "answer", "reason", "model", "created_at", "finished_at")},
                "plan": task["details"]["workflow"], "retry_of": task["details"].get("retry_of"), "children": [], "events": [],
                **({"chat": chat, "session_id": chat["session_id"]} if chat else {})}

    def authorized(self, job_id, *, paired=False):
        # Check the remote grant for direct links and controls too. Do network I/O outside the scheduler lock.
        h, task = self._root(job_id)
        if paired and not task["details"].get("chat"):
            raise Refused("not_allowed", "Only teams in a shared conversation are available here.", 403)
        if isinstance(h, _Connected):
            chat = task["details"]["chat"]
            scope, _, _ = self._authorize({k: chat[k] for k in ("profile", "session_id")})
            if scope != task["details"]["chat_scope"]:
                raise Refused("changed", "Reopen the conversation.", 409)
        return job_id

    def get(self, job_id, summary=False, after=None):
        h, task = self._root(job_id)
        if after is not None and not re.fullmatch(r"[0-9]{1,18}", str(after)):
            raise Refused("bad_field", "after must be a non-negative event number.")
        result = self._summary(task)
        if summary:
            return result
        for row in h.store.rows("SELECT id FROM tasks WHERE parent_id=? ORDER BY created_at", job_id):
            child = h.store.task(row["id"])
            if child and child["details"].get("role"):
                result["children"].append(_step(h, child))
        # Preserve the original latest-window API. Cursor requests page forward without skipping bursts.
        query = "SELECT seq, at, type, data FROM events WHERE task_id=? AND seq>? ORDER BY seq "
        rows = h.store.rows(query + ("DESC LIMIT 250" if after is None else "ASC LIMIT 251"), job_id, int(after or 0))
        if after is None:
            rows.reverse()
        result["events"] = [{**r, "data": json.loads(r["data"])} for r in rows[:250]]
        result["more"] = len(rows) > 250
        result["last_seq"] = result["events"][-1]["seq"] if rows else int(after or 0)
        return result

    def start(self, data, retry_of=None, *, paired=False):
        if paired and not data.get("chat"):
            raise Refused("not_allowed", "Start a team in a conversation.", 403)
        key = "workflow:" + _key(data)
        request, plan = _text(data.get("request"), 12000), data.get("plan")
        chat = data.get("chat")
        scope, connected, anchor = self._authorize(chat) if "chat" in data else (None, False, None)
        h = self._connected(create=True) if connected else self.h
        with h._lock:
            if scope and scope != _scope(_profile(h)):
                raise Refused("changed", "Reopen the conversation.", 409)
            prior = h.store.one("SELECT id FROM tasks WHERE idempotency_key=? AND parent_id IS NULL AND json_valid(details) "
                                "AND json_type(details,'$.workflow')='object'", key)
            if prior:
                job = self.get(prior["id"])
                previous = job.get("chat")
                source = {k: previous[k] for k in ("profile", "session_id")} if previous else None
                if (job["request"], job["plan"], job["retry_of"], source) != (request, plan, retry_of, chat):
                    raise Refused("conflict", "This request ID belongs to different work.", 409)
                return job
            remote = _check_plan(h, plan, request)
            model = plan["coordinator"]["model"]
            execution = {**plan, "_era": h._era}
            details = {"workflow": plan, "remote": remote, "retry_of": retry_of}
            if chat:
                execution.update(_scope=scope, _session=chat["session_id"])
                details.update(chat={**chat, "after_turn": anchor}, chat_scope=scope, chat_generation=h._era)
                for role in [plan["coordinator"], *plan["workers"], plan["reviewer"]]:
                    if role:
                        check_chat(h, execution, role)
            with h.store.atomic():
                if chat and not connected:
                    session = h.store.session(chat["session_id"])
                    if h.store.one("SELECT 1 FROM tasks WHERE session_id=? AND parent_id IS NULL AND status IN (?, ?, ?)",
                                   session["id"], *LIVE):
                        raise Refused("busy", "The conversation is already working.", 409)
                    if h.store.one("SELECT 1 FROM tasks WHERE session_id=? AND idempotency_key=?", session["id"], key):
                        raise Refused("conflict", "This request ID is in use.", 409)
                    if not anchor and session["title"] == "New session":
                        h.store.update("sessions", session["id"], title=" ".join(request.split())[:70])
                else:
                    if connected and h.store.one("""SELECT 1 FROM tasks WHERE parent_id IS NULL AND status IN (?, ?, ?)
                            AND json_extract(details, '$.chat_scope')=? AND json_extract(details, '$.chat.session_id')=?""",
                                                  *LIVE, scope, chat["session_id"]):
                        raise Refused("busy", "The conversation is already working.", 409)
                    title = "Team" if connected else "Workflow · " + request[:65]
                    session = h.store.create_session(plan["agent"], title, plan["workspace_id"], model)
                root = h.store.create_task(session["id"], request, idempotency_key=key)
                h.store.update("tasks", root["id"], model=model, details=json.dumps(details))
            h._pool.submit(self._execute, h, root, session, execution)
        return self.get(root["id"])

    def _execute(self, h, root, session, plan):
        from xnloom.server.workflow_run import run
        job_id = root["id"]
        h.store.update("tasks", job_id, status="running", started_at=time.time())
        h.event(job_id, "started", {"agent": plan["agent"]})
        try:
            answer = run(h, root, session, plan, lambda kind, data: h.event(job_id, kind, data))
            if h.stopping(job_id):
                raise loop.Cancelled()
            withdrawn = h.store.one("SELECT id FROM tasks WHERE parent_id=? AND status='cancelled' LIMIT 1", job_id)
            result = {"status": "cancelled" if withdrawn else "completed", "answer": answer}
            if withdrawn:
                result["reason"] = "A worker was stopped. This report only covers the remaining assignments."
        except loop.Cancelled:
            result = {"status": "cancelled", "reason": "Stopped by you"}
        except (Refused, config.ConfigError) as exc:
            result = {"status": "failed", "reason": str(exc)}
        except Exception as exc:  # leave an actionable state even if an adapter failed unexpectedly
            result = {"status": "failed", "reason": f"Workflow failed ({type(exc).__name__})."}
        with h._lock:
            if h.stopping(job_id):
                result = {"status": "cancelled", "reason": "Stopped by you"}
            with h.store.atomic():
                h.store.update("tasks", job_id, finished_at=time.time(), **result)
                h.store.update("sessions", session["id"], updated_at=time.time())
                event = h.store.add_event(job_id, "finished", result)
            h._notify(job_id, "finished", result, event)
            h._stop.discard(job_id)

    def control(self, job_id, data):
        with self.h._lock:
            h, root = self._root(job_id)
            child = self._child(h, job_id, data.get("child"))
            if child["details"].get("role") != "worker":
                raise Refused("not_worker", "Only assigned workers accept instructions.", 403)
            key, action = _key(data), data.get("action")
            if action not in ("steer", "pause", "resume"):
                raise Refused("action", "Choose steer, pause or resume.")
            text = _text(data.get("text")) if action == "steer" else ""
            if root["details"]["remote"] and router.PRIVATE.search(text):
                raise Refused("local_only", "Private instructions must stay local.", 403)
            item = {"key": key, "action": action, "text": text}
            changes, _, closed = _controls(h, child)
            if key in changes:
                if not all(changes[key][k] == v for k, v in item.items()):
                    raise Refused("conflict", "This instruction ID is already in use.", 409)
            elif closed or root["status"] not in LIVE or h.stopping(job_id) or h.stopping(child["id"]):
                raise Refused("finished", "The worker is no longer accepting changes.", 409)
            elif len(changes) >= 100:
                raise Refused("limit", "Too many changes to this worker.", 409)
            else:
                details = root["details"]
                if "chat" in details:
                    if details["chat_generation"] != h._era:
                        raise Refused("changed", "Settings changed. Check the conversation and retry.", 409)
                    plan = {**details["workflow"], "_scope": details["chat_scope"], "_session": details["chat"]["session_id"]}
                    check_chat(h, plan, plan["workers"][child["details"]["worker"] - 1])
                h.event(child["id"], "control", item)
        return self.get(job_id)

    def cancel(self, job_id, data):
        with self.h._lock:
            h, _ = self._root(job_id)
            target = self._child(h, job_id, data["child"])["id"] if "child" in data else job_id
            h.cancel(target)
        return self.get(job_id)

    def retry(self, job_id, data):
        job = self.get(job_id)
        if job["status"] not in ("failed", "cancelled", "interrupted"):
            raise Refused("retry", "Only a stopped or failed job can be retried.", 409)
        plan = {**job["plan"], "allow_remote": data.get("allow_remote", False)}
        request = {"plan": plan, "request": job["request"], "key": _key(data)}
        if chat := job.get("chat"):
            request["chat"] = {k: chat[k] for k in ("profile", "session_id")}
        return self.start(request, retry_of=job_id)
