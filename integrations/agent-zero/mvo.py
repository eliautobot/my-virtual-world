# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
# My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
"""Optional Agent Zero v2.16 custom API handler. Install in usr/api/mvo.py.

Requires a trusted, private Agent Zero installation. Its External Services key
is operator-level: installing this file lets that key list active user chats
and select existing profiles and model presets. No web sessions or passthrough.
"""
import base64
import hashlib
import hmac
import re
import secrets
import threading
from concurrent.futures import Future
from datetime import datetime, timezone
from pathlib import Path

from agent import AgentContext, AgentContextType, UserMessage
from helpers import files, projects, subagents
from helpers.api import ApiHandler, Response
from initialize import initialize_agent
from plugins._model_config.helpers import model_config

_PROTOCOL = "mvo.agent-zero.v1"
_LOCK = threading.RLock()
_MAX_BYTES = 24 * 1024 * 1024
_TYPES = {"agent", "tool", "subagent", "browser", "code_exe", "response", "mcp", "input"}


def _reject(status=400):
    return Response('{"error":"Request not accepted"}', status=status, mimetype="application/json")


def _name(s):
    return isinstance(s, str) and s == s.strip() and bool(re.fullmatch(r"[\w -][\w .-]{0,127}", s))


def _context(key):
    if not isinstance(key, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", key):
        return None
    ctx = AgentContext.get(key)
    return ctx if ctx and ctx.type == AgentContextType.USER else None


def _presets():
    # Offer only saved native presets. Never serialize an override, URL or credential.
    return {"preset-" + hashlib.sha256(n.encode()).hexdigest(): n
            for p in model_config.get_presets() if isinstance(p, dict)
            and isinstance(n := p.get("name"), str) and 0 < len(n) <= 180 and n == n.strip()}


def _profile_list(project):
    return sorted(k for k in subagents.get_available_agents_dict(project) if _name(k))


def _projects():
    try:
        return sorted(p["name"] for p in projects.get_active_projects_list() if _name(p.get("name")))
    except FileNotFoundError:
        return []


def _status(ctx):
    if ctx.paused:
        return "paused"
    tail = ctx.log.logs[-1:]
    if not tail:
        return "working"
    row = tail[0]
    return "subagent" if row.agentno else row.type if row.type in _TYPES else "working"


def _entry(ctx):
    return dict(id=ctx.id, name=str(ctx.name or "")[:100], profile=ctx.agent0.config.profile,
                project=ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT) or "", running=bool(ctx.is_running()),
                updated=int(ctx.last_message.timestamp() * 1000))


def _usage(ctx):
    try:
        from agent import Agent
        window = ctx.agent0.get_data(Agent.DATA_NAME_CTX_WINDOW)
        used = window.get("tokens") if isinstance(window, dict) else None
        size = model_config.get_chat_model_config(ctx.agent0).get("ctx_length")
        if type(size) is int and size > 0 and type(used) is int and used >= 0:
            return dict(used=used, size=size)
    except (AttributeError, ImportError):
        pass
    return None


def _skills(ctx):
    # Never accept paths from a client. Only unique, visible skills from
    # the current profile and project can change. Inherited entries are locked.
    from helpers import skills
    from collections import Counter
    catalog = skills.list_skill_catalog(project_name=ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT) or "", agent=ctx.agent0)
    active = skills.get_active_skills(ctx.agent0)
    inherited = skills.get_scope_active_skills(ctx.agent0)
    counts = Counter(row["name"].casefold() for row in catalog)
    for row in catalog:
        path, name = row["path"], row["name"]
        if row.get("hidden") or not path or not name or len(name) > 150:
            continue
        def matches(entry):
            return entry.get("path") == path or str(entry.get("name", "")).casefold() == name.casefold()
        token = hashlib.sha256((ctx.id + "\0" + ctx.agent0.config.profile + "\0" +
                               (ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT) or "") + "\0" + path + "\0" + name).encode()).hexdigest()
        yield dict(id=token, name=name, active=any(map(matches, active)),
                   locked=counts[name.casefold()] != 1 or any(map(matches, inherited))), path


def _attachments(items):
    if not isinstance(items, list) or len(items) > 10:
        raise ValueError()
    budget = _MAX_BYTES
    selected = {}
    for item in items:
        if not isinstance(item, dict):
            raise ValueError()
        name, content = item.get("filename"), item.get("base64")
        if (not isinstance(name, str) or not re.fullmatch(r"mvo-[0-9a-f-]{36}-[\w.-]{1,160}", name, re.ASCII)
                or name in selected or not isinstance(content, str) or len(content) > (budget + 2) // 3 * 4):
            raise ValueError()
        raw = base64.b64decode(content, validate=True)
        budget -= len(raw)
        if budget < 0:
            raise ValueError()
        selected[name] = raw
    return selected


async def _preset(handler, req, ctx, selected):
    from plugins._model_config.api.model_override import ModelOverride

    if ctx.is_running() or not model_config.is_chat_override_allowed(ctx.agent0):
        return False
    args = {"context_id": ctx.id, "action": "clear"}
    if selected is not None:
        name = _presets().get(selected)
        if name is None:
            return False
        args.update(action="set_preset", preset_name=name)
    result = await ModelOverride(handler.app, handler.thread_lock).process(args, req)
    if not isinstance(result, dict) or not result.get("ok"):
        return False
    override = ctx.get_data("chat_model_override")
    if selected is None:
        return not override
    return (override == {"preset_name": name}
            and model_config.get_effective_preset_name(ctx.agent0) == name)


async def _start(handler, req, args):
    message, hours = args.get("message"), args.get("lifetime_hours")
    if (not isinstance(message, str) or not message.strip() or len(message) > 1_000_000
            or type(hours) is not int or not 1 <= hours <= 8760):
        return _reject()
    try:
        uploads = _attachments(args.get("attachments", []))
    except (ValueError, TypeError):
        return _reject()
    selected = args.get("model")
    if selected is not None and (not isinstance(selected, str) or selected not in _presets()):
        return _reject()
    if "context_id" in args:
        ctx = _context(args["context_id"])
        if not ctx:
            return _reject(404)
        if ctx.is_running() or ctx.paused:
            return _reject(409)
        if "agent_profile" in args or "project_name" in args:
            return _reject()
    else:
        project, profile = args.get("project_name"), args.get("agent_profile")
        if project is not None and project not in _projects():
            return _reject()
        if profile is not None and profile not in _profile_list(project):
            return _reject()
        config = initialize_agent(override_settings={"agent_profile": profile} if profile else {})
        ctx = AgentContext(config=config, type=AgentContextType.USER)
        if project:
            projects.activate_project(ctx.id, project)
        if profile and ctx.agent0.config.profile != profile:
            return _reject(409)
    AgentContext.use(ctx.id)
    if selected is not None:
        expected = {"preset_name": _presets()[selected]}
        if ctx.get_data("chat_model_override") != expected:
            # Existing contexts use an explicit preset write. A mirrored MVO
            # selection must not overwrite a newer change from Agent Zero.
            if "context_id" in args or not await _preset(handler, req, ctx, selected):
                return _reject(409)
    paths = []
    if uploads:
        directory = Path(files.get_abs_path(files.USER_DIR, "uploads"))
        directory.mkdir(exist_ok=True, parents=True)
        for name, data in uploads.items():
            with (directory / name).open("xb") as target:
                target.write(data)
            paths.append(files.get_abs_path_dockerized(files.USER_DIR, "uploads", name))
    if ctx.is_running() or ctx.paused or _context(ctx.id) is not ctx:
        return _reject(409)
    ctx.set_data("lifetime_hours", hours)
    ctx.last_message = datetime.now(timezone.utc)
    mid = secrets.token_hex(16)
    item = ctx.log.log(type="user", heading="", content=message, kvps={"attachments": list(uploads)}, id=mid)
    user = UserMessage(message=message, id=mid, attachments=paths)
    prior = getattr(ctx.task, "_future", None)
    task = ctx.communicate(user)
    future = getattr(task, "_future", None)
    # Concurrent clients may have caused an intervention. Do not issue
    # control over an active task unless it started with this exact message.
    if (task is not ctx.task or not isinstance(future, Future) or future is prior
            or (not any(a is user for a in task.args) and not future.done())):
        return _reject(500)
    # A0 recycles DeferredTask. A reference to the *specific* Future, not
    # context.kill_process(), is required so a late Stop cannot hit a later turn.
    ticket = secrets.token_hex(32)
    ctx._mvo_turn = (ticket, future, ctx.log.guid, item.no, mid)
    return dict(context_id=ctx.id, ticket=ticket, message_id=mid)


def _observe(ctx, args, stop):
    ticket = args.get("ticket")
    turn = getattr(ctx, "_mvo_turn", None)
    if (not turn or not isinstance(ticket, str) or not re.fullmatch("[a-f0-9]{64}", ticket)
            or not hmac.compare_digest(turn[0], ticket)):
        return _reject(409)
    _, future, guid, offset, mid = turn
    if (ctx.log.guid != guid or getattr(ctx.task, "_future", None) is not future or not future
            or _context(ctx.id) is not ctx):
        return _reject(409)
    rows = ctx.log.logs[offset:]
    if not rows or rows[0].id != mid or any(r.type == "user" for r in rows[1:]):
        return _reject(409)
    result = dict(context_id=ctx.id, message_id=mid)
    if stop:
        if future.done() or not future.cancel() or not future.cancelled():
            return _reject(409)
        if getattr(ctx.task, "_future", None) is future:
            ctx.paused = False
            ctx.log.set_progress("", active=False)
            ctx.log.log(type="info", content="Stopped from My Virtual Office.", finished=True)
        return dict(result, state="stopped")
    if future.done():
        if future.cancelled():
            return dict(result, state="stopped")
        if future.exception():
            return dict(result, state="error")
        text = future.result()
        if not isinstance(text, str) or not text.strip():
            return dict(result, state="error")
        return dict(result, state="ok", text=text)
    # Only show top-level public response bubbles and allow-listed activity.
    # A0's LiveResponse updates an existing log message as tokens arrive.
    preview = next((r.content for r in reversed(rows) if r.type == "response" and r.agentno == 0), "")
    tools = [{"no": row.no, "type": row.type,
              "finished": (row.kvps or {}).get("finished") is True}
             for row in rows if row.type in {"tool", "code_exe", "browser", "mcp", "subagent"}]
    return dict(result, state="running", text=preview, activity=_status(ctx), tools=tools[-100:])


class Mvo(ApiHandler):
    @classmethod
    def requires_api_key(cls):
        return True

    @classmethod
    def requires_auth(cls):
        return False  # External Services key, never browser cookies

    @classmethod
    def requires_csrf(cls):
        return False

    async def process(self, input, request):
        from helpers.settings import get_settings
        # Also enforce the header at the handler boundary. Upstream permits a
        # JSON-body key, which this extension deliberately does not accept.
        key = request.headers.get("X-API-KEY")
        expected = get_settings().get("mcp_server_token")
        if (not isinstance(key, str) or not key or not isinstance(expected, str)
                or not hmac.compare_digest(key.encode(), expected.encode())):
            return _reject(401)
        if not isinstance(input, dict) or input.get("protocol") != _PROTOCOL:
            return _reject()
        try:
            # Native API route handlers execute in worker threads. Only use
            # short synchronous operations here, never wait on an agent turn.
            with _LOCK:
                out = await self._dispatch(input, request)
            return {"protocol": _PROTOCOL, **out} if isinstance(out, dict) else out
        except Exception:
            return _reject(500)  # no server errors, filenames, or secrets on the wire

    async def _dispatch(self, args, req):
        op = args.get("op")
        if op == "probe":
            # Fail before enabling controls on incompatible installations. No
            # context, agent, model request or task is created by this check.
            try:
                from api.agent_profile_set import SetAgentProfile
                from helpers import skills
                from helpers.defer import DeferredTask
                from helpers.persist_chat import save_tmp_chat
                from plugins._model_config.api.model_override import ModelOverride
                required = (
                    AgentContext.all, AgentContext.get, AgentContext.use, AgentContext.communicate,
                    AgentContext.is_running, DeferredTask.is_alive, DeferredTask.start_task,
                    SetAgentProfile.process, ModelOverride.process, save_tmp_chat,
                    files.get_abs_path, files.get_abs_path_dockerized, subagents.get_available_agents_dict,
                    projects.activate_project, projects.deactivate_project, projects.get_active_projects_list,
                    model_config.get_presets, model_config.get_configured_preset_name,
                    model_config.get_effective_preset_name, model_config.is_chat_override_allowed,
                    skills.list_skill_catalog, skills.get_active_skills, skills.get_scope_active_skills,
                    skills.activate_chat_skill, skills.deactivate_chat_skill,
                )
                if not all(map(callable, required)) or not files.USER_DIR or not projects.CONTEXT_DATA_KEY_PROJECT:
                    return _reject(501)
            except (ImportError, AttributeError):
                return _reject(501)
            return dict(version=1)
        if op == "info":
            project = args.get("project") or None
            names = _projects()
            if project and project not in names:
                return _reject(404)
            profile = args.get("profile") or None
            profiles = _profile_list(project)
            if profile and profile not in profiles:
                return _reject(404)
            preset_names = _presets()
            chat_models = {}
            for row in model_config.get_presets():
                slot = row.get("chat")
                if isinstance(slot, dict) and isinstance(slot.get("name"), str):
                    chat_models[row["name"]] = slot["name"][:140]
            return dict(profiles=profiles, projects=names, presets=preset_names, chat_models=chat_models,
                        configured=model_config.get_configured_preset_name(project_name=project, agent_profile=profile))
        if op in ("list", "activity"):
            rows = [ctx for ctx in AgentContext.all() if ctx.type == AgentContextType.USER]
            if op == "activity":
                # Match configured defaults; no text, IDs or metadata leave the server.
                local = args.get("exclude", [])
                if not isinstance(local, list) or len(local) > 100 or any(not isinstance(k, str) for k in local):
                    raise ValueError("Invalid context filter")
                states = [_status(ctx) for ctx in rows if ctx.is_running() and ctx.id not in local
                          and (not args.get("project") or ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT) == args["project"])
                          and (not args.get("profile") or ctx.agent0.config.profile == args["profile"])]
                return dict(active=states[:100])
            rows.sort(key=lambda c: c.last_message, reverse=True)
            return dict(contexts=[_entry(c) for c in rows[:200]])
        if op == "start":
            return await _start(self, req, args)
        ctx = _context(args.get("context_id"))
        if not ctx:
            return _reject(404)
        if op in ("poll", "stop"):
            return _observe(ctx, args, op == "stop")
        if op == "details":
            override = ctx.get_data("chat_model_override")
            effective = model_config.get_effective_preset_name(ctx.agent0)
            selected = None
            if isinstance(override, dict) and override.get("preset_name") == effective:
                selected = "preset-" + hashlib.sha256(effective.encode()).hexdigest()
            return dict(context=_entry(ctx), profiles=_profile_list(ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT)),
                        configured=model_config.get_configured_preset_name(agent=ctx.agent0),
                        effective="Custom override" if override and not selected else effective,
                        selected=selected, usage=_usage(ctx), projects=_projects())
        if op == "skills":
            return dict(context_id=ctx.id, skills=[row for row, path in _skills(ctx)][:300])
        if ctx.is_running() or ctx.paused:
            return _reject(409)
        if op == "skill":
            from helpers import skills
            from helpers.persist_chat import save_tmp_chat
            target = args.get("active")
            if type(target) is not bool:
                return _reject()
            for row, path in _skills(ctx):
                if row["id"] != args.get("skill"):
                    continue
                if row["locked"] or row["active"] == target:
                    return _reject(409)
                action = skills.activate_chat_skill if target else skills.deactivate_chat_skill
                try:
                    action(ctx.agent0, {"name": row["name"], "path": path})
                except ValueError:
                    return _reject(409)
                save_tmp_chat(ctx)
                return dict(context_id=ctx.id)
            return _reject(404)
        if op == "project":
            project = args.get("project")
            if (ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT) or "") != args.get("expected"):
                return _reject(409)
            if project == "":
                projects.deactivate_project(ctx.id)
            elif project in _projects():
                projects.activate_project(ctx.id, project)
            else:
                return _reject()
            if (ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT) or "") != project:
                return _reject(409)
            return dict(context=_entry(ctx))
        if op == "profile":
            from api.agent_profile_set import SetAgentProfile
            profile = args.get("profile")
            if ctx.agent0.config.profile != args.get("expected"):
                return _reject(409)
            if profile not in _profile_list(ctx.get_data(projects.CONTEXT_DATA_KEY_PROJECT)):
                return _reject()
            data = {"context_id": ctx.id, "agent_profile": profile}
            result = await SetAgentProfile(self.app, self.thread_lock).process(data, req)
            if not isinstance(result, dict) or not result.get("ok") or ctx.agent0.config.profile != profile:
                return _reject(409)
            return dict(context=_entry(ctx))
        if op == "preset" and "model" in args:
            if not await _preset(self, req, ctx, args["model"]):
                return _reject(409)
            return dict(context_id=ctx.id, model=args["model"])
        return _reject()
