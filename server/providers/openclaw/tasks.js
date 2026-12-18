// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// A chat's background tasks on an OpenClaw gateway (docs/features/agent-providers.md §4, the side panel): the work its
// agent started from that session — subagents, scheduled jobs, CLI and ACP runs — from OpenClaw's task ledger, as its
// Control UI shows them beside a chat: the running ones and the latest finished, each with what it is doing or waiting
// for; one task's prompt, result and transcript; Stop. Or all of the agent's — as OpenClaw's Tasks page lists them for
// one agent: its scheduled jobs and command runs belong to no chat (2026-10-16, a real gateway: 2,435 of 2,669 tasks were
// jobs with no session). The gateway announces every change (`task` events); those of an agent with a chat open on a page
// go to the provider bus as session.task — marked `here` when the task is that chat's — at most a few a second per task.
import { fullMessages } from './full-messages.js';
import { historyOf } from './translate.js';

const ACTIVE = ['queued', 'running'];
const FINISHED = ['completed', 'failed', 'timed_out', 'cancelled'];
const ACTIVE_LIMIT = 200;   // (OpenClaw's Control UI: 200 running, the latest 100 finished, a transcript 100 messages a page)
const RECENT_LIMIT = 100;
const HISTORY_LIMIT = 100;
const SETTLE_MS = 400;      // a running task's changes (each tool it calls) are reported at most this often
const fail = (code, message) => Object.assign(new Error(message), { code });
// (OpenClaw 2026.11 removed its task ledger: no tasks.* methods, no `task` events; its own Control UI lists no tasks
//  either. A gateway that does not offer tasks.list answers an empty list that says so, never an error.)
export const NO_LEDGER = 'This OpenClaw keeps no background task list (OpenClaw 2026.11 removed it). Subagents still report back in the chat.';

// (The office, v0.13: with no ledger a chat's helpers are still there — its child sessions. OpenClaw runs each helper an agent
//  spawns in a session of that agent, agent:<id>:subagent:<uuid> (sessions_spawn, collectors) or agent:<id>:acp:<uuid>, and
//  sessions.list gives each its parent (spawnedBy / parentSessionKey), status, hasActiveRun, start, end and label: those are
//  the chat's background tasks then, task id `session:<child key>`, live from the sessions feed (sessions.changed).)
const HELPER_KEY = /^agent:([^:]+):(subagent|acp):/i;
const SESSION_PREFIX = 'session:';
const SESSION_STATUS = { done: 'completed', completed: 'completed', ended: 'completed', ok: 'completed', failed: 'failed', error: 'failed',
  killed: 'cancelled', aborted: 'cancelled', cancelled: 'cancelled', canceled: 'cancelled', timeout: 'timed_out', timed_out: 'timed_out' };
const CHILD_LIMIT = 200;
const num = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
/** The parent session of a helper's session row ('' when the row does not say). */
export function parentOf(row) {
  if (!row) return '';
  for (const v of [row.spawnedBy, row.parentSessionKey, ...(Array.isArray(row.childOwnerSessionKeys) ? row.childOwnerSessionKeys : [])]) if (typeof v === 'string' && v) return v;
  return '';
}
/** A helper's session row as a background task (null for a session that is no helper's). */
export function sessionTask(row) {
  const key = row && typeof row.key === 'string' ? row.key : '';
  const m = HELPER_KEY.exec(key);
  if (!m) return null;
  const st = String(row.status || '').toLowerCase();
  const running = row.hasActiveRun === true || (row.hasActiveRun !== false && (st === 'running' || st === 'queued'));
  const status = running ? (st === 'queued' ? 'queued' : 'running') : SESSION_STATUS[st] || 'completed';
  const parent = parentOf(row), started = num(row.startedAt) || num(row.createdAt);
  const ended = running ? undefined : num(row.endedAt) || num(row.updatedAt) || num(row.lastActivityAt);
  return { id: SESSION_PREFIX + key, title: String(row.label || row.displayName || row.derivedTitle || 'Helper').slice(0, 200), status,
    runtime: m[2].toLowerCase(), agentId: String(row.agentId || m[1]).toLowerCase(), childSessionKey: key,
    ...(parent ? { sessionKey: parent, ownerKey: parent } : {}), ...(started ? { createdAt: started, startedAt: started } : {}),
    ...(ended ? { endedAt: ended } : {}), updatedAt: num(row.updatedAt) || num(row.lastActivityAt) || started,
    ...(running ? { progressSummary: 'Working' } : {}),   // (a running helper's own row has hasActiveSubagentRun too: it says nothing of its children)
    ...(status === 'failed' && typeof row.error === 'string' && row.error ? { error: row.error.slice(0, 500) } : {}),
    hasTranscript: true, source: 'session' };
}

/** Whether a task was started from this session of this agent (its requester); anything else is not this chat's to see. */
export function belongs(t, agentKey, sessionKey) {
  if (!t || !sessionKey) return false;
  if (t.sessionKey !== sessionKey && t.ownerKey !== sessionKey) return false;
  return !t.agentId || !agentKey || String(t.agentId).toLowerCase() === String(agentKey).toLowerCase();
}
/** Whether a task is this agent's (as OpenClaw's Tasks page decides: its agent, else the agent its sessions are under). */
export function agentOf(t) {
  if (!t) return '';
  if (t.agentId) return String(t.agentId).toLowerCase();
  for (const k of [t.sessionKey, t.childSessionKey, t.ownerKey]) { const m = /^agent:([^:]+):/.exec(String(k || '')); if (m) return m[1].toLowerCase(); }
  return '';
}
const isAgents = (t, agentKey) => !!agentKey && agentOf(t) === String(agentKey).toLowerCase();

export class LinkTasks {
  /** @param {import('./link.js').GatewayLink} link  @param {{ emit: (e: object) => void, kind: string, watched: () => Map<string, object> }} o */
  constructor(link, { emit, kind, watched }) {
    Object.assign(this, { link, emit, kind, watched });
    this.pending = new Map();   // 'task id|session key' → { timer, event }: a running task's latest change, waiting to be reported
    this.sent = new Map();      // a helper session's task id → what was last reported of it (status, title, end): the feed repeats rows
    this.parents = new Map();   // a helper's session key → its parent's, as the last listing had it (a feed row that omits it)
  }
  /** The helpers of a chat (all: of the agent) from its child sessions, as tasks — for a gateway with no task ledger. */
  async children({ agentKey, sessionKey, all }) {
    const base = { limit: CHILD_LIMIT, ...(agentKey ? { agentId: agentKey } : {}) };
    let rows;
    if (!all && sessionKey) {
      try { rows = await this.link.request('sessions.list', { ...base, spawnedBy: sessionKey }); }
      catch (e) { if (e.code !== 'INVALID_REQUEST') throw e; }   // (a gateway without the filter: every session of the agent, filtered here)
    }
    if (!rows) rows = await this.link.request('sessions.list', { ...base, sortBy: 'activity' });
    const list = rows && Array.isArray(rows.sessions) ? rows.sessions : [];
    const tasks = list.map(sessionTask).filter(Boolean);
    for (const t of tasks) if (t.sessionKey) { this.parents.set(t.childSessionKey, t.sessionKey); if (this.parents.size > 1000) this.parents.delete(this.parents.keys().next().value); }
    return tasks.filter(t => all ? isAgents(t, agentKey) : belongs(t, agentKey, sessionKey));
  }
  need(sessionKey, scope) { if (scope !== 'agent' && !sessionKey) throw fail('bad_request', 'This chat has no tasks yet'); }

  /**
   * The tasks: { active, recent } — running and queued; the latest finished, the most recent first. scope 'chat': the
   * session's; 'agent': all of the agent's, each marked `here` when it is the session's.
   */
  async list({ agentKey, sessionKey, scope = 'chat' }) {
    this.need(sessionKey, scope);
    const all = scope === 'agent';
    if (all && !agentKey) throw fail('bad_request', 'Which agent?');
    if (!this.link.offers('tasks.list')) {
      if (!this.link.offers('sessions.list')) return { active: [], recent: [], unavailable: NO_LEDGER };
      const tasks = (await this.children({ agentKey, sessionKey, all })).map(t => ({ ...t, here: belongs(t, agentKey, sessionKey) }));
      return { active: tasks.filter(t => ACTIVE.includes(t.status)),
        recent: tasks.filter(t => !ACTIVE.includes(t.status)).sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0)).slice(0, RECENT_LIMIT) };
    }
    const base = all ? { agentId: agentKey } : { sessionKey, ...(agentKey ? { agentId: agentKey } : {}) };
    const [a, r] = await Promise.all([this.link.request('tasks.list', { ...base, status: ACTIVE, limit: ACTIVE_LIMIT }),
      this.link.request('tasks.list', { ...base, status: FINISHED, sortBy: 'endedAt', limit: RECENT_LIMIT })]);
    const of = x => (x && Array.isArray(x.tasks) ? x.tasks : []).filter(t => (all ? isAgents(t, agentKey) : belongs(t, agentKey, sessionKey)))
      .map(t => ({ ...t, here: belongs(t, agentKey, sessionKey) }));
    return { active: of(a), recent: of(r) };
  }
  /** One of the session's tasks (scope 'agent': of the agent's), as the gateway has it now — with its prompt and result. */
  async mine({ agentKey, sessionKey, taskId, scope = 'chat' }) {
    this.need(sessionKey, scope);
    if (typeof taskId !== 'string' || !taskId) throw fail('bad_request', 'Which task?');
    if (taskId.startsWith(SESSION_PREFIX)) {
      const t = (await this.children({ agentKey, sessionKey, all: scope === 'agent' })).find(x => x.id === taskId);
      if (!t || !(scope === 'agent' ? isAgents(t, agentKey) : belongs(t, agentKey, sessionKey))) throw fail('not_found', 'This task is no longer available.');
      return t;
    }
    let r;
    try { r = await this.link.request('tasks.get', { taskId }); } catch (e) { if (e.code === 'INVALID_REQUEST' || e.code === 'NOT_FOUND') throw fail('not_found', 'This task is no longer available.'); throw e; }
    const t = r && r.task;
    if (!(scope === 'agent' ? isAgents(t, agentKey) : belongs(t, agentKey, sessionKey))) throw fail('not_found', 'This task is no longer available.');
    return t;
  }
  async get(p) { return { task: await this.mine(p) }; }
  /** A page of the task's own transcript (its child session), oldest first, read as the chat reads a history. */
  async history(p) {
    const t = await this.mine(p);
    if (t.hasTranscript === false) return { messages: [] };
    if (t.source === 'session') {   // (a helper's session: its own chat history)
      const query = { sessionKey: t.childSessionKey, agentId: t.agentId, limit: HISTORY_LIMIT };
      const r = await this.link.request('chat.history', query);
      return { messages: historyOf(await fullMessages(this.link, query, r)) };
    }
    const r = await this.link.request('tasks.history', { taskId: t.id, limit: HISTORY_LIMIT, ...(typeof p.cursor === 'string' && p.cursor ? { cursor: p.cursor.slice(0, 8192) } : {}) });
    return { messages: historyOf(r && r.messages), ...(r && typeof r.nextCursor === 'string' && r.nextCursor ? { nextCursor: r.nextCursor } : {}) };
  }
  /** Stops a running task (OpenClaw's tasks.cancel): { cancelled, reason, task }. */
  async cancel(p) {
    const t = await this.mine(p);
    if (t.source === 'session') {   // (a helper's session: its running turn is aborted)
      if (!ACTIVE.includes(t.status)) return { cancelled: false, reason: 'This task has already finished.', task: t };
      const r = await this.link.request('chat.abort', { sessionKey: t.childSessionKey, agentId: t.agentId });
      const done = !!(r && (r.aborted || r.ok || r.cancelled || (Array.isArray(r.runIds) && r.runIds.length)));
      return { cancelled: done, ...(done ? {} : { reason: 'Nothing was running in that helper.' }), task: { ...t, ...(done ? { status: 'cancelled', endedAt: Date.now() } : {}) } };
    }
    const r = await this.link.request('tasks.cancel', { taskId: t.id, reason: 'Stopped from My Virtual World' });
    return { cancelled: !!(r && r.cancelled), ...(r && r.reason ? { reason: String(r.reason) } : {}), ...(r && r.task ? { task: r.task } : {}) };
  }

  /** A `task` event: a change in a task of an agent with a chat open on a page goes to the bus for that chat, marked `here`
   *  when the task is the chat's (a running task's at most every SETTLE_MS; one that ends, at once). A task gone, or the
   *  list restored, concerns every open chat of this gateway. */
  onEvent(evt) {
    if (evt && evt.event === 'sessions.changed' && evt.payload) { this.onSession(evt.payload); return; }
    if (!evt || evt.event !== 'task' || !evt.payload) return;
    const p = evt.payload, open = this.watched();
    if (!open.size) return;
    if (p.action === 'upserted' && p.task && p.task.id) {
      const t = p.task;
      for (const [key, w] of open) {
        if (!isAgents(t, w.agentId)) continue;
        const e = { sessionKey: key, change: 'upserted', task: t, here: belongs(t, w.agentId, key) };
        const id = `${t.id}|${key}`, was = this.pending.get(id);
        if (ACTIVE.includes(t.status)) {
          if (was) { was.event = e; continue; }
          const x = { event: e, timer: setTimeout(() => { this.pending.delete(id); this.send(x.event); }, SETTLE_MS) };
          this.pending.set(id, x);
          continue;
        }
        if (was) { clearTimeout(was.timer); this.pending.delete(id); }
        this.send(e);
      }
    } else if (p.action === 'deleted' && p.taskId) {
      for (const [id, was] of this.pending) if (id.startsWith(`${p.taskId}|`)) { clearTimeout(was.timer); this.pending.delete(id); }
      for (const key of open.keys()) this.send({ sessionKey: key, change: 'deleted', taskId: String(p.taskId) });
    } else if (p.action === 'restored') {
      for (const key of open.keys()) this.send({ sessionKey: key, change: 'restored' });
    }
  }
  /** A sessions.changed of a helper's session (no task ledger): its task, to the open chats of its agent, when its status,
   *  title or end changed — its parent chat's marked `here`. */
  onSession(p) {
    if (this.link.offers('tasks.list')) return;   // (the ledger's own `task` events say it)
    const row = p.session && typeof p.session === 'object' ? { ...p.session } : { ...p };
    row.key = row.key || p.sessionKey || p.key;
    if (typeof row.hasActiveRun !== 'boolean' && typeof p.hasActiveRun === 'boolean') row.hasActiveRun = p.hasActiveRun;
    for (const k of ['spawnedBy', 'parentSessionKey', 'agentId', 'status', 'label']) if (row[k] == null && p[k] != null) row[k] = p[k];
    const t = sessionTask(row);
    if (!t) return;
    if (!t.sessionKey && this.parents.has(t.childSessionKey)) t.sessionKey = t.ownerKey = this.parents.get(t.childSessionKey);
    const sig = `${t.status}|${t.title}|${t.endedAt || ''}|${t.sessionKey || ''}`;
    if (this.sent.get(t.id) === sig) return;
    this.sent.set(t.id, sig);
    if (this.sent.size > 500) this.sent.delete(this.sent.keys().next().value);
    const open = this.watched();
    for (const [key, w] of open) {
      if (!isAgents(t, w.agentId)) continue;
      this.send({ sessionKey: key, change: 'upserted', task: t, here: belongs(t, w.agentId, key) });
    }
  }
  send(e) {
    try { this.emit({ type: 'session.task', kind: this.kind, connectionId: this.link.connectionId, ...e }); } catch { /* the bus refused it */ }
  }
  onDown() { for (const x of this.pending.values()) clearTimeout(x.timer); this.pending.clear(); this.sent.clear(); }
}
