// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The chat contract over the provider registry (PLAN WP2.2; DECISIONS C11, C14, C119, C120, A8, A9; CHECKLIST I11.4, I11.9, X11).
// - Every call names an agent and checks that the account may use it (agents.canUse); otherwise the agent does not exist for it (404).
// - A session belongs to one account and one agent (C119). Run, tool and approval events go ONLY to the account that started the run.
// - A run needs the agent's connection to exist, be enabled and have a working adapter. A submission whose delivery became uncertain
//   is reported and never retried (A9); a provider-helper restart interrupts in-flight runs and never replays them (C120).
// - History is the provider's export merged with the local transcript mirror.
import crypto from 'node:crypto';
import { isExtKey } from '../agents.js';
import { LAZY_KEY } from './sessions.js';
import { mergeHistory } from './transcript.js';
import { HistoryTickets, displayPage, fingerprint } from './scrollback.js';
import { task as cleanTask, NATIVE_CALLS } from '../providers/bus.js';
import { connectionCaps } from '../providers/manifest.js';
import { fileEcho } from '../providers/file-drop.js';
import { kindOf, ZIP_MAX } from './extract.js';
import { mediaRoom } from '../mind/assistant.js';
import { isAv } from './attachments.js';
import { GROUP_MAX } from './groups.js';
import { withMarks } from './marks.js';
import { eyesLine } from '../senses/eye.js';
import { SPOKEN_LINE } from '../mind/prompt.js';

/** An adapter's error codes about the request itself, as HTTP statuses (any other error is the provider's: 502). */
const ADAPTER_STATUS = Object.freeze({ bad_request: 400, not_found: 404, forbidden: 403, conflict: 409, stale: 409, too_large: 413, attachment_refused: 415, bad_attachment: 400, drop_space: 507 });
/** What of its senses goes with a message (Free Will's check, server/free-will/moments.js: the groups it needs), or null:
 *  not checked — all of it, as its owner chose. */
const onlyOf = pre => (Array.isArray(pre?.relevant) ? new Set(pre.relevant) : null);
import { MODES, validZone } from '../agent-work/work.js';

const nameWords = s => String(s ?? '').replace(/[\u0000-\u001f«»\[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
const NOTE_HEAD = '[My Virtual World — ';
/** A message as its writer wrote it: without the note about the agent's body that went before it (server/senses/). */
export const withoutNote = t => String(t).replace(/^\[My Virtual World — [\s\S]*?\]\n\n/, '');
const TOLD = ['full', 'line', 'pointer', 'none'];
/** What an answer's agent knew — its senses with the message (docs/features/awareness.md §3) — as kept with the answer. */
function awareOf(x) {
  if (!x || typeof x !== 'object' || !TOLD.includes(x.told)) return undefined;
  return { mode: String(x.mode || '').slice(0, 12), together: x.together ? String(x.together).slice(0, 120) : null, told: x.told, text: String(x.text || '').slice(0, 1800),
    tokens: Number(x.tokens) || 0, looked: (Array.isArray(x.looked) ? x.looked : []).slice(0, 4).map(l => ({ tool: String(l?.tool || '').slice(0, 20), text: String(l?.text || '').slice(0, 900) })) };
}
const META_ROOM = 7800;   // (the transcript keeps a message's meta up to 8,000 bytes: server/chat/transcript.js)
/** A message's meta within what the transcript keeps: its reasoning is shortened first, then what it looked up, then what it knew. */
function fitMeta(meta) {
  const size = () => Buffer.byteLength(JSON.stringify(meta));
  while (size() > META_ROOM && meta.thinking) { meta.thinking = meta.thinking.slice(0, Math.floor(meta.thinking.length * 0.75)); if (meta.thinking.length < 200) delete meta.thinking; }
  if (size() > META_ROOM && meta.aware?.looked?.length) meta.aware.looked = meta.aware.looked.map(l => ({ ...l, text: l.text.slice(0, 240) }));
  if (size() > META_ROOM && meta.aware) meta.aware.text = meta.aware.text.slice(0, 500);
  if (size() > META_ROOM) delete meta.aware;
  return meta;
}

// A text digest is not a turn ID. Reconcile occurrences in order within the
// current page, counting plain sends too. If either history omitted a turn
// or another client added one, withhold uncertain chips and receipts.
function matchUploads(provider, mirror) {
  const pairs = new Map(), local = new Map(), aliases = new Map();
  for (const row of mirror) if (row.role === 'user' && row.meta?.attachments?.length) {
    const echo = row.meta.fileEcho;
    if (echo) aliases.set(echo, aliases.has(echo) && aliases.get(echo) !== row.text ? null : row.text);
    if (!local.has(row.text)) local.set(row.text, { sent: [], received: [] });
  }
  if (!local.size) return pairs;
  for (const row of mirror) if (row.role === 'user') local.get(row.text)?.sent.push(row);
  for (const row of provider) if (row.role === 'user') {
    const echo = fileEcho(row.text || '');
    const text = aliases.has(echo) ? aliases.get(echo) : row.text;
    local.get(text)?.received.push({ row, echo });
  }
  for (const { sent, received } of local.values()) {
    if (sent.length !== received.length) continue;
    for (let i = 0; i < sent.length; i++) {
      const x = sent[i], { row, echo } = received[i];
      if (!x.meta?.attachments?.length || row.meta?.historyPreview) continue;
      if (x.text !== row.text && x.meta.fileEcho !== echo) continue;
      pairs.set(row, x);
    }
  }
  return pairs;
}

export class ChatError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

const EVENT_BUFFER = 500;
const RUN_KEEP_MS = 5 * 60 * 1000;
// a conversation with an agent is going on while an answer is being written, and this long after its last line either way
// (its world commentary waits meanwhile: one agent, one voice — server/mind/mind.js speak)
export const CONVO_QUIET_MS = 2 * 60 * 1000;
const INPUT_MAX = 100000;   // (a pasted document or log)
const EFFORTS = ['off', 'low', 'medium', 'high'];
// (a provider names its own thinking levels per model — OpenClaw: off, minimal, low, medium, high, xhigh…; the provider
// checks the level against the model, this only that it is a level's name)
const EFFORT_NAME = /^[a-z][a-z0-9_-]{0,23}$/;
/** A provider session's own model and thinking for the page: the model and level; and where the provider names them (Hermes)
 *  the model and provider by its own names — the picker finds its row by them — and the level its route actually sends. */
const sessionView = x => {
  const t = v => (typeof v === 'string' && v ? v.slice(0, 300) : null);
  return { model: x.model, effort: x.effort, ...Object.fromEntries(['modelName', 'provider', 'effortWire'].filter(k => k in x).map(k => [k, t(x[k])])) };
};
const effortOk = (v, kind) => (kind && kind !== 'models' ? EFFORT_NAME.test(v) : EFFORTS.includes(v));
const DECISIONS = ['allow-once', 'allow-session', 'allow-always', 'deny'];
const SYNC_MS = 15000;   // a provider's own session list is read again at most this often per account and agent
const DEFAULT_LABEL = /^(New session|New chat)$/;
const VISITOR_HIDDEN = /^(tool\.|approval\.|question\.|plan\.|native$)/;   // a visitor sees the answer, not the agent's tools or what it asks its owner
const MAX_ATTACHMENTS = 10;
// only these event fields leave the server (the bus already whitelists them; this is the browser-facing subset)
const PUBLIC = ['type', 'ts', 'text', 'thinking', 'pct', 'status', 'error', 'toolId', 'name', 'input', 'ok', 'approvalId', 'tool', 'summary', 'approved',
  'model', 'effort', 'tokensIn', 'tokensOut', 'tokensCached', 'aware', 'cost', 'ms', 'title',
  // (Agent Providers: what a run is doing, a step's kind and how it ended, an approval's command and its choices, the context meter)
  'phase', 'replace', 'toolKind', 'exitCode', 'cwd', 'approvalKind', 'command', 'options', 'decision', 'expiresAt', 'used', 'size',
  'questionId', 'questions', 'answers', 'explanation', 'steps', 'markdown', 'media', 'steered',
  // (a provider's own stream for its chat view: one operation, rebuilt by its own whitelist on the bus)
  'ev', 'fileDelivery'];
const pub = e => Object.fromEntries(PUBLIC.filter(k => e[k] !== undefined).map(k => [k, e[k]]));
const zeroRecovery = 'Agent Zero did not confirm the original context. Check Agent Zero and open the original ID under Agent Providers → Contexts, or choose New chat to start separately.';

// Restore only this session's uploads before paging or merging a partial log.
// Identical (or identically shortened) messages must not share a receipt.
function zeroUploads(rows, mirror) {
  const uploads = new Map(), legacy = [];
  for (const m of mirror) if (m.role === 'user' && m.meta?.attachments) {
    if (m.meta.fileEcho) uploads.set(m.meta.fileEcho, m);
    else legacy.push(m);
  }
  return rows.map(({ fileEcho, ...row }) => {
    if (row.role !== 'user' || !fileEcho) return row;
    const sent = uploads.get(fileEcho);
    if (!sent) {
      // Keep old local file chips in their original order, never a delivery
      // confirmation inferred from message text rather than the upload digest.
      const i = legacy.findIndex(x => x.text === row.text);
      if (i < 0) return row;
      return { ...row, meta:{ attachments:legacy.splice(i, 1)[0].meta.attachments } };
    }
    uploads.delete(fileEcho);
    const { attachments, fileDelivery } = sent.meta;
    return { ...row, text:sent.text, meta:{ attachments, fileDelivery } };
  });
}

export class Chat {
  /**
   * @param {{ agents, connections, registry, host, bus, sessions, transcripts, attachments, references, agentOk: (key: string) => boolean,
   *   send: (accountId: number, frame: object) => void, log?: object, now?: () => number }} o
   */
  constructor({ agents, connections, registry, host, bus, sessions, transcripts, attachments, references, projects = null, work = null, agentOk, send, seeOf = null, groups = null, inproc = {}, media = null, log = null, now = () => Date.now() }) {
    this.groups = groups;   // (a group conversation's shared lines: server/chat/groups.js)
    this.historyTickets = new HistoryTickets();
    this.talkAt = new Map();   // agent id → ms of the last line of a conversation with it (a message to it, its answer): conversing
    this.seeOf = seeOf;     // (its eyes: one frame from where it stands when a message is about the world — server/senses/eye.js)
    this.media = media;     // the media of providers' answers (./provider-media.js): signed addresses, fetched once, cached
    this.inproc = inproc;   // kinds the server itself answers for (the connected agents of WP2.14): kind → async (connection, method, params)
    Object.assign(this, { agents, connections, registry, host, sessions, transcripts, attachments, references, projects, work, agentOk, send, log, now });
    this.working = new Map();   // connection id → provider agent key → its session keys running a turn (agent.activity)
    this.runs = new Map();   // runId → { accountId, agentId, agentKey, sessionId, kind, connectionId, seq, events, done, uncertain, at }
    this.watchers = new Map();   // `${connectionId}|${sessionKey}` → Map(accountId → { agentId, sessionId, until }) (Agent Providers: live activity)
    this.observed = new Map();   // a run of another channel being shown → { key, partial, thinking, seq }
    this.sides = new Map();      // a side task a chat started (Hermes' /btw, /bg) → { accountId, agentId, sessionId, at }: who its answer goes to
    bus.on(e => this.onEvent(e));
  }

  // ---------------------------------------------------------------- who and what
  /** The agent, if this principal may use it; else a 404 that confirms nothing. */
  agentFor(P, id) {
    const a = this.agents.get(id);
    if (!P || !P.account || !a || !a.enabled || !this.agents.canUse(P, a)) throw new ChatError(404, 'not_found', 'No such agent');
    // A remote API credential may grant access to the whole personal workspace. Never
    // let a desk share grant access to its native history, controls or model choices.
    const c = a.connectionId && this.connections?.get?.(a.connectionId);
    if (['agent-zero', 'letta', 'paperclip', 'nanobot'].includes(c?.kind) && this.connections.level(P, c) !== 'manage')
      throw new ChatError(403, 'forbidden', 'Only the connection manager can use this private desk.');
    return a;
  }
  need(P, agentId, sessionId) {
    const a = this.agentFor(P, agentId);
    const s = sessionId === undefined || sessionId === null ? null : this.sessions.get(P.account.id, sessionId);
    if (sessionId !== undefined && sessionId !== null && (!s || s.agentId !== a.id || s.kind === 'archived' || s.kind === 'hidden')) throw new ChatError(404, 'not_found', 'No such session');
    return { a, s };
  }
  /** Whether this person may manage the agent: its owner, or someone it is shared with to manage. */
  manages(P, a) { return !!(P?.account && a && (this.agents.isOwner(P, a) || (this.agents.level ? this.agents.level(P, a) === 'manage' : false))); }
  /**
   * The members of a group conversation a run is part of (server/chat/groups.js), from the agent ids the page sent: null
   * when none (or only the agent itself). Every member must be an agent this person may chat with (the check its own
   * agent passed: need()) and the run's agent one of them; repeats count once; at most GROUP_MAX. A talk in the city is
   * never part of one. Else a 400 (bad_group) that says nothing about whose an agent is.
   */
  groupOf(P, a, group, talk = null) {
    if (group === null || group === undefined) return null;
    const bad = msg => new ChatError(400, 'bad_group', msg);
    if (talk) throw bad('A talk in the city is not a group conversation');
    if (!Array.isArray(group) || group.length > GROUP_MAX * 4) throw bad(`A group is a list of at most ${GROUP_MAX} agents`);
    const ids = [...new Set(group.map(Number))];
    if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw bad('A group is a list of agents');
    if (ids.length > GROUP_MAX) throw bad(`A group has at most ${GROUP_MAX} agents`);
    if (!ids.includes(a.id)) throw bad('This agent is not in that group');
    if (ids.length < 2) return null;
    if (!this.groups) throw new ChatError(501, 'unsupported', 'Group conversations are not available on this server');
    return ids.map(id => {
      if (id === a.id) return a;
      try { return this.agentFor(P, id); } catch { throw bad('Everyone in a group must be an agent you can chat with'); }
    });
  }
  /** The connection an agent talks through, or the reason it cannot. */
  linkOf(a) {
    if (!this.agentOk(a.key)) throw new ChatError(403, 'licence_required', 'This agent is not active in demo mode. A licence key unlocks more agents.');
    const c = a.connectionId ? this.connections.get(a.connectionId) : null;
    if (!c) throw new ChatError(409, 'not_connected', 'This agent is not connected to an agent platform yet. Connect it in Settings → Connections.');
    if (!c.enabled) throw new ChatError(409, 'not_connected', 'The connection of this agent is switched off.');
    if (!this.registry.implemented(c.kind)) {
      const m = this.registry.manifest(c.kind);
      throw new ChatError(409, 'not_connected', `${m ? m.label : c.kind} isn't available on this server.`);
    }
    return c;
  }
  async call(c, method, params, opts) {
    if (this.inproc[c.kind]) {
      try { return await this.inproc[c.kind](c, method, params); }
      catch (e) {
        if (e instanceof ChatError) throw e;
        if (e.code === 'unsupported') throw new ChatError(501, 'unsupported', 'This agent does not do that');
        throw new ChatError(e.status || 502, e.code || 'provider_error', e.message);
      }
    }
    try { return await this.host.call(c.kind, method, { connectionId: String(c.id), config: c.config, secrets: this.connections.secretsFor(c.id), allowPrivate: this.connections.mayReachLocal(c), ...params }, opts); }
    catch (e) {
      if (e.code === 'host_down' || e.code === 'timeout' || e.code === 'run_uncertain') throw new ChatError(502, e.code, e.message);
      if (e.code === 'unsupported') throw new ChatError(501, 'unsupported', c.kind === 'openclaw' && /^This OpenClaw gateway does not support Send later/.test(e.message) ? e.message : 'This agent platform does not do that');
      // (the adapter's own answers about the request — not the provider failing)
      if (Object.hasOwn(ADAPTER_STATUS, e.code)) throw new ChatError(ADAPTER_STATUS[e.code], e.code, e.message);
      throw new ChatError(502, e.code || 'provider_error', e.message);
    }
  }

  // ---------------------------------------------------------------- sessions (C119)
  ocAccess(P, c) {
    const manage = this.connections.level?.(P, c) === 'manage';
    return { manage, full: manage && c.config?.access !== 'chat' };
  }
  ocWrite(P, c, s, observed, full = false) {
    const access = this.ocAccess(P, c);
    if (!(full ? access.full : access.manage)) throw new ChatError(403, 'forbidden', full ? 'Deleting an OpenClaw chat requires Full provider access.' : 'Only provider managers can change OpenClaw chats.');
    const guard = {};
    for (const k of ['nativeId', 'revision']) {
      const v = observed?.[k] ?? this.ocRows?.get(s.id)?.[k];
      if (typeof v === 'string' && v.length <= 512) guard[k] = v;
    }
    return guard;
  }
  ocMirror(P, a, x, options) {
    const s = this.sessions.syncNative(P.account.id, a.id, x, options);
    if (!s || s.kind) return null;
    this.ocRows ||= new Map();
    const facts = { main: x.main, nativeId: x.nativeId, revision: x.revision };
    this.ocRows.set(s.id, facts);
    if (this.ocRows.size > 3000) this.ocRows.delete(this.ocRows.keys().next().value);
    return { ...s, ...facts };
  }
  // An explicit target must resolve or fail, even beyond the recents window. Never choose a different chat.
  async openSession(P, agentId, { session, key }) {
    const { a, s } = this.need(P, agentId, session);
    if (s && !s.kind && key === undefined) return { session: { ...s, ...this.ocRows?.get(s.id) } };
    if (session != null || typeof key !== 'string' || !key.trim() || key.length > 300 || key === LAZY_KEY) throw new ChatError(404, 'not_found', 'No such chat');
    const c = this.linkOf(a);
    if (['agent-zero', 'letta', 'paperclip', 'nanobot'].includes(c.kind)) {
      const result = await this.call(c, 'sessions', { agentKey: a.nativeId, sessionKey: key });
      const row = result?.sessions?.find(x => x.key === key && !x.archived);
      if (!row) throw new ChatError(404, 'not_found', 'This native conversation is no longer available.');
      const session = this.sessions.byKey(P.account.id, a.id, key) ||
        this.sessions.adopt(P.account.id, a.id, key, (row.title || 'Chat').slice(0, 60), row.updatedAt || this.now());
      return { session };
    }
    if (c.kind !== 'openclaw' || !this.ocAccess(P, c).manage) {
      const own = this.sessions.byKey(P.account.id, a.id, key);
      if (own) return { session: own };
      throw new ChatError(404, 'not_found', 'No such chat');
    }
    const r = await this.call(c, 'sessions', { agentKey: a.nativeId || a.key, sessionKey: key });
    const row = r?.sessions?.find(x => x.key === key);
    if (!row) throw new ChatError(404, 'not_found', 'This exact OpenClaw chat could not be found.');
    const opened = this.ocMirror(P, a, row, { open: true });
    if (!opened) throw new ChatError(409, 'archived', 'Restore this chat in Agent Providers → Sessions before opening it.');
    return { session: opened };
  }
  // Settings and the drawer use the same account/agent mirror; never invalidate by raw key alone.
  menuSessionChange(P, id, method, params, result) {
    const c = this.connections.get(id);
    if (c?.kind !== 'openclaw' || !this.ocAccess(P, c).manage) return;
    for (const a of this.agents.list()) {
      if (a.connectionId !== c.id || (params.agentId && (a.nativeId || a.key) !== params.agentId)) continue;
      this.synced?.delete(`${P.account.id}:${a.id}`);
      if (!params.agentId || !params.key || result?.key !== params.key || result.ok !== true) continue;
      const s = this.sessions.mirror(P.account.id, a.id, params.key);
      if (!s) continue;
      this.ocRows?.delete(s.id);
      if (method === 'sessions.delete' && result?.deleted === true) {
        this.sessions.remove(P.account.id, s.id);
        this.transcripts.remove(P.account.id, a.id, s.id);
      } else if (method === 'sessions.patch' && result?.ok === true && result.entry) {
        const e = result.entry;
        this.sessions.syncNative(P.account.id, a.id, { key: s.key, title: e.label, updatedAt: e.updatedAt,
          archived: !!(e.archived || e.archivedAt), pinned: !!(e.pinned || e.pinnedAt) });
      }
    }
  }
  listSessions(P, agentId) { const { a } = this.need(P, agentId); return this.syncProvider(P, a).then(() => ({ sessions: this.sessions.list(P.account.id, a.id) })); }
  /**
   * A provider that keeps its own sessions (Agent Providers: OpenClaw — started here, in its Control UI or from its
   * channels): whoever manages its connection sees them all in the chat window, each kept as a chat of theirs here (made
   * when first seen, its title the provider's while it has the default one). Anyone else sees only the chats they start.
   * Read again at most every SYNC_MS; a provider that can't answer leaves the list as it is.
   */
  async syncProvider(P, a) {
    const c = a.connectionId ? this.connections.get(a.connectionId) : null;
    const m = c && this.registry.manifest(c.kind);
    if (!c || !c.enabled || !m || !m.live || (c.kind !== 'paperclip' && !this.capsOf(a, c, m).sessions) || !this.registry.implemented(c.kind) || !this.agentOk(a.key)) return;
    if (this.connections.level(P, c) !== 'manage') return;
    this.synced = this.synced || new Map();
    const k = `${P.account.id}:${a.id}`, token = { at: this.now() }, previous = this.synced.get(k);
    if (previous && token.at - previous.at < SYNC_MS) return;
    this.synced.set(k, token);
    let list;
    try { list = (await this.call(c, 'sessions', { agentKey: a.nativeId || a.key })).sessions; } catch { if (this.synced.get(k) === token) this.synced.delete(k); return; }
    if (!Array.isArray(list) || this.synced.get(k) !== token) return;
    for (const x of list.slice(0, 200)) {
      if (!x || typeof x.key !== 'string' || !x.key || x.key.length > 300) continue;
      if (c.kind === 'openclaw') { this.ocMirror(P, a, x); continue; }
      const s = this.sessions.byKey(P.account.id, a.id, x.key);
      const title = String(x.title || '').slice(0, 60) || 'Chat';
      const draft = !s && c.kind === 'paperclip' && this.sessions.byKey(P.account.id, a.id, LAZY_KEY);
      if (draft) this.sessions.setKey(draft.id, x.key);
      else if (!s) this.sessions.adopt(P.account.id, a.id, x.key, title, Number(x.updatedAt) || this.now());
      // (a provider whose own titles are the record — Hermes, which names its sessions and renames them as they go —: its
      // title; else only a chat still unnamed here takes it)
      else if (title !== 'Chat' && title !== s.label && (DEFAULT_LABEL.test(s.label) || m.capabilities?.titles)) this.sessions.rename(P.account.id, s.id, title);
    }
  }
  /**
   * A chat copied into a new one up to one of its answers (`upto`: the provider's own count of its record's entries
   * there), as Hermes Desktop's "Branch in new chat": the provider makes the new session (its title, from its lineage);
   * it is this person's chat here at once. Resolves { session }.
   */
  async branchSession(P, agentId, sessionId, upto, nested = false, observed, entryId) {
    const { a, s } = this.need(P, agentId, sessionId);
    const c = this.linkOf(a), m = this.registry.manifest(c.kind);
    if (!m?.capabilities?.branch || !s || s.key === LAZY_KEY) throw new ChatError(400, 'bad_request', 'This chat can\'t be branched');
    // (upto: up to one of its answers; none — the whole chat, as Desktop's chat menu branches it)
    if (upto !== undefined && upto !== null && !(Number.isInteger(upto) && upto > 0)) throw new ChatError(400, 'bad_request', 'Branch from which answer?');
    const forkInput = entryId !== undefined;
    if (forkInput && (c.kind !== 'openclaw' || nested || upto != null || typeof entryId !== 'string' || !entryId ||
        entryId.length > 512 || /[\s\u0000-\u001f\u007f]/.test(entryId) || entryId.startsWith('pending:') ||
        typeof observed?.nativeId !== 'string' || !observed.nativeId.trim() || observed.nativeId.length > 512)) {
      throw new ChatError(400, 'bad_request', 'Select a saved OpenClaw message to fork.');
    }
    if ([...this.runs.values()].some(r => r.sessionId === s.id && !r.done && !r.uncertain)) throw new ChatError(409, 'busy', 'Stop the current turn before branching this chat.');
    if (c.kind === 'openclaw' && upto) throw new ChatError(400, 'bad_request', 'Only whole-chat forks are supported here.');
    const r = await this.call(c, 'branch', { agentKey: a.nativeId || a.key, sessionKey: s.key, ...(upto ? { count: upto } : {}),
      ...(c.kind === 'openclaw' ? { ...this.ocWrite(P, c, s, observed), nested: nested === true, ...(forkInput ? { entryId } : {}) } : {}) });
    if (!r || typeof r.sessionKey !== 'string' || !r.sessionKey || r.sessionKey.length > 300) throw new ChatError(502, 'provider_error', 'Branch failed');
    const title = String(r.title || `${s.label} (${nested ? 'nested' : 'branch'})`).slice(0, 60);
    const ns = this.sessions.byKey(P.account.id, a.id, r.sessionKey) || this.sessions.adopt(P.account.id, a.id, r.sessionKey, title, this.now());
    return { session: this.sessions.get(P.account.id, ns.id),
      ...(forkInput ? { editorText: typeof r.editorText === 'string' ? r.editorText : '', reattach: !!r.reattach } : {}) };
  }
  /** Archives a chat on the provider (Hermes keeps it, out of its lists); here it leaves the list. */
  async archiveSession(P, agentId, sessionId, observed) {
    const { a, s } = this.need(P, agentId, sessionId);
    const c = this.linkOf(a), m = this.registry.manifest(c.kind);
    if (!m?.capabilities?.archive || !s || s.key === LAZY_KEY) throw new ChatError(400, 'bad_request', 'This chat can\'t be archived');
    if ([...this.runs.values()].some(r => r.sessionId === s.id && !r.done && !r.uncertain)) throw new ChatError(409, 'busy', 'Stop the running answer before archiving this chat');
    if (c.kind === 'openclaw') {
      const r = await this.call(c, 'archive', { agentKey: a.nativeId || a.key, sessionKey: s.key, ...this.ocWrite(P, c, s, observed) });
      if (!r?.archived) throw new ChatError(502, 'provider_error', 'OpenClaw did not confirm the archive.');
      this.synced?.delete(`${P.account.id}:${a.id}`);
      this.sessions.syncNative(P.account.id, a.id, { key: s.key, archived: true });
      return { archived: true };
    }
    await this.call(c, 'archive', { agentKey: a.nativeId || a.key, sessionKey: s.key });
    this.sessions.remove(P.account.id, s.id);
    return { archived: true };
  }
  /**
   * One of the provider's own calls for its chat view (Hermes: its slash commands as its Desktop runs them, its / and @
   * suggestions, its side questions and background tasks — server/providers/hermes/native.js), on this chat's session:
   * only one of that provider's calls, its arguments rebuilt, its answer too. Only for whoever manages the provider (a
   * command changes how the agent works — its approvals, its thinking —, reads its machine's files, runs its tools). A new
   * chat's session is made on the provider first and is this chat's from then on. Resolves { result, session }.
   */
  async native(P, agentId, sessionId, method, params = {}, preview = null) {
    const { a, s } = this.need(P, agentId, sessionId ?? undefined);
    const c = this.linkOf(a), m = this.registry.manifest(c.kind), calls = NATIVE_CALLS[c.kind];
    if (!m?.capabilities?.native || !calls || !this.patches(a)) throw new ChatError(400, 'not_supported', 'This agent\'s provider has no commands of its own here');
    if (this.connections.level(P, c) !== 'manage') throw new ChatError(403, 'forbidden', 'Only whoever manages this agent\'s provider runs its commands');
    const call = calls.call(method, params);
    if (!call) throw new ChatError(400, 'bad_request', 'That is not a command this agent takes here');
    if (call.session === 'need' && !s) throw new ChatError(400, 'bad_request', 'Which session?');
    // (a new chat's session is made with the chat's model and thinking level, as its first message would make it)
    const out = await this.call(c, 'native', { agentKey: a.nativeId || a.key, sessionKey: s ? s.key : null, method: call.method, params: call.params,
      ...(s && s.key === LAZY_KEY ? { model: s.model ?? null, effort: s.effort ?? null } : {}) }, { timeoutMs: call.timeoutMs + 15000 });
    const result = calls.result(call.method, out && out.result);
    // (a new chat: its session on the provider is this chat's now — named, until the provider names it, after the command
    // that began it, as Hermes Desktop's list shows such a chat)
    if (s && s.key === LAZY_KEY && out && typeof out.sessionKey === 'string' && out.sessionKey && out.sessionKey.length <= 300) {
      this.sessions.setKey(s.id, out.sessionKey);
      if (typeof preview === 'string' && preview.trim() && DEFAULT_LABEL.test(s.label || '')) { try { this.sessions.rename(P.account.id, s.id, preview.trim().slice(0, 60)); } catch { /* the session went */ } }
    }
    // (a side task: its answer comes later, outside any turn — to this person)
    if (s && result.task_id) {
      this.sides.set(result.task_id, { accountId: P.account.id, agentId: a.id, sessionId: s.id, at: this.now() });
      for (const [k, v] of this.sides) if (this.sides.size > 500 || this.now() - v.at > 6 * 3600000) this.sides.delete(k); else break;
    }
    // (renamed there — or named while compressing: its name here follows, as Hermes' titles do)
    const title = call.method === 'session.title' ? result.title : call.method === 'session.compress' ? result.title : null;
    if (s && title && m.capabilities?.titles) { try { this.sessions.rename(P.account.id, s.id, title.slice(0, 120)); } catch { /* the session went */ } }
    return { result, ...(s ? { session: this.sessions.get(P.account.id, s.id) } : {}) };
  }
  /** One of a session's own events, outside any turn (Hermes: a side question or background task answered): to whoever
   *  started it from a chat here, and whoever has that session open. */
  onSessionNative(e) {
    const to = new Map(), side = e.ev && e.ev.op === 'side' && e.ev.id ? this.sides.get(e.ev.id) : null;
    if (side) { to.set(side.accountId, { agentId: side.agentId, sessionId: side.sessionId }); this.sides.delete(e.ev.id); }
    const w = this.watchers.get(`${e.connectionId}|${e.sessionKey}`), now = this.now();
    if (w) for (const [accountId, x] of w) if (x.until >= now && !to.has(accountId)) to.set(accountId, { agentId: x.agentId, sessionId: x.sessionId });
    // (one that follows a turn — a review of it: to whoever's turn it was, still known for a while after its end)
    for (const r of this.runs.values()) {
      if (to.has(r.accountId) || String(r.connectionId) !== String(e.connectionId)) continue;
      const s = this.sessions.get(r.accountId, r.sessionId);
      if (s && s.key === e.sessionKey) to.set(r.accountId, { agentId: r.agentId, sessionId: r.sessionId });
    }
    for (const [accountId, x] of to) {
      try { this.send(accountId, { t: 'chat', agent: x.agentId, session: x.sessionId, side: e.ev }); } catch { /* gone with the page */ }
    }
  }
  /** New Session is lazy and non-destructive: the platform's own session is created with the first run. */
  createSession(P, agentId, label) {
    const { a } = this.need(P, agentId);
    // Paperclip has exactly one agent chat per board identity. Never present a second
    // local session as a fresh conversation with independent history.
    if (a.connectionId && this.connections.get(a.connectionId)?.kind === 'paperclip') {
      const existing = this.sessions.list(P.account.id, a.id)[0];
      if (existing) return existing;
      label = 'Paperclip · ' + a.name;
    }
    return this.sessions.create(P.account.id, a.id, LAZY_KEY, label);
  }
  switchSession(P, agentId, sessionId) { const { s } = this.need(P, agentId, sessionId); this.sessions.touch(s.id); return { session: this.sessions.get(P.account.id, s.id) }; }
  /** Renames a chat; a provider that keeps its own sessions is told too (its own list shows the same name). */
  async renameSession(P, agentId, sessionId, label, observed) {
    const { a, s } = this.need(P, agentId, sessionId);
    if (s.key !== LAZY_KEY && this.connections.get(a.connectionId)?.kind === 'openclaw') {
      if (typeof label !== 'string' || !label.trim() || label.trim().length > 60 || /[<>\u0000-\u001f]/.test(label)) throw new ChatError(400, 'bad_request', 'Choose a title of 1 to 60 characters.');
      const c = this.linkOf(a);
      const r = await this.call(c, 'patchSession', { agentKey: a.nativeId || a.key, sessionKey: s.key, label: label.trim(), ...this.ocWrite(P, c, s, observed) });
      if (!r?.ok) throw new ChatError(502, 'provider_error', 'OpenClaw did not confirm this title.');
      this.synced?.delete(`${P.account.id}:${a.id}`);
      return this.sessions.rename(P.account.id, s.id, label);
    }
    const out = this.sessions.rename(P.account.id, s.id, label);
    if (s.key !== LAZY_KEY && this.patches(a)) { try { await this.call(this.linkOf(a), 'patchSession', { agentKey: a.nativeId || a.key, sessionKey: s.key, label: out.label }); } catch { /* named here at least */ } }
    return out;
  }
  /** Whether an agent's provider takes a chat's settings into its own session at once (Agent Providers). */
  patches(a) {
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c && this.registry.manifest(c.kind);
    return !!(m && m.live && m.capabilities?.sessions && this.registry.implemented(c.kind));
  }
  /** Delete is the only destructive action: it removes the session, the local mirror and, where it can, the platform's own copy. */
  async deleteSession(P, agentId, sessionId, observed, hide = false, recentAuth = false) {
    const { a, s } = this.need(P, agentId, sessionId);
    if ([...this.runs.values()].some(r => r.sessionId === s.id && !r.done && !r.uncertain)) throw new ChatError(409, 'busy', 'Stop the running answer before deleting this session');
    if (hide || (s.key !== LAZY_KEY && this.connections.get(a.connectionId)?.kind === 'openclaw')) {
      const c = this.linkOf(a);
      if (c.kind !== 'openclaw' || s.key === LAZY_KEY) throw new ChatError(400, 'bad_request', 'Only OpenClaw chats can be hidden here.');
      const guard = this.ocWrite(P, c, s, observed, !hide);
      if (hide) {
        this.sessions.syncNative(P.account.id, a.id, { key: s.key, hidden: true });
        return { hidden: s.id };
      }
      if (!recentAuth) throw new ChatError(403, 'reauth_required', 'Confirm your identity to delete this OpenClaw chat.');
      const r = await this.call(c, 'deleteSession', { agentKey: a.nativeId || a.key, sessionKey: s.key, ...guard });
      if (!r?.deleted) throw new ChatError(502, 'provider_error', 'OpenClaw did not confirm deletion. Your local copy was kept.');
      this.synced?.delete(`${P.account.id}:${a.id}`);
      this.ocRows?.delete(s.id);
    } else if (s.key !== LAZY_KEY && this.connections.get(a.connectionId)?.kind === 'nanobot') {
      const c = this.linkOf(a);
      if (c.config?.access !== 'full') throw new ChatError(403, 'chat_only', 'Deleting nanobot chats requires Chat and management.');
      if (!recentAuth) throw new ChatError(403, 'reauth_required', 'Confirm your identity to delete this nanobot chat.');
      const r = await this.call(c, 'deleteSession', { agentKey: a.nativeId, sessionKey: s.key });
      if (r?.deleted !== true) throw new ChatError(502, 'provider_error', 'nanobot did not confirm deletion. Your local copy was kept.');
    } else if (s.key !== LAZY_KEY && this.connections.get(a.connectionId)?.kind === 'mausbot') {
      // A failed native deletion must not discard the local conversation or claim success.
      const r = await this.call(this.linkOf(a), 'deleteSession', { agentKey: a.nativeId || a.key, sessionKey: s.key });
      if (!r?.ok) throw new ChatError(502, 'provider_error', 'MausBot did not confirm deletion. Your local copy was kept.');
    } else if (s.key !== LAZY_KEY) { try { const c = this.linkOf(a); await this.call(c, 'deleteSession', { agentKey: a.nativeId || a.key, sessionKey: s.key }); } catch { /* the platform's copy may be gone or unsupported */ } }
    this.sessions.remove(P.account.id, s.id);
    this.transcripts.remove(P.account.id, a.id, s.id);
    return { deleted: s.id };
  }

  // ---------------------------------------------------------------- runs
  /**
   * Sends a message (or writes the last answer again: regenerate; or replaces one of the person's own messages and
   * everything after it: editFrom = its id). model / effort: this run's (else the session's own, else the agent's).
   */
  async startRun(P, { agent, session, input, attachments = [], model, effort, regenerate = false, editFrom = null, tz = null, queue = null, rewind = null, view = null, aware = true, group = null, groupSay = false, to = null, spoken = false }, talk = null) {
    let text = String(input ?? '').trim();
    if (text.length > INPUT_MAX) throw new ChatError(413, 'too_long', 'That message is too long');
    // (talk: a conversation with someone else's agent in the city — server/agent-talk/ found the agent and its session
    // and checked who may talk with it; such a run is always a visitor's: its tools and what it asks its owner unseen)
    const { a, s } = talk ? { a: talk.a, s: talk.s } : this.need(P, agent, session);
    if (!s) throw new ChatError(400, 'bad_request', 'Which session?');
    const members = this.groupOf(P, a, group, talk);
    const c = this.linkOf(a);
    if (this.reconnecting?.has(c.id)) throw new ChatError(409, 'busy', 'This provider is reconnecting. Wait for it to connect before sending.');
    // (a provider that takes messages while its agent works — OpenClaw: into the running turn, or after it — gets them;
    // anything else answers one message at a time. Writing again or editing waits for the answer either way.)
    const busy = [...this.runs.values()].some(r => r.sessionId === s.id && !r.done && !r.uncertain);
    const m = this.registry.manifest(c.kind);
    if (m?.managerRuns && (talk || this.connections.level(P, c) !== 'manage')) throw new ChatError(403, 'forbidden', 'Only the connection manager can run this agent');
    if (busy && (!m || !m.capabilities?.queue || regenerate || (editFrom !== null && editFrom !== undefined) || (rewind !== null && rewind !== undefined))) throw new ChatError(409, 'busy', 'This session is still answering; stop it or wait');
    // Agent Zero assigns a new context only in the reply. Never silently POST
    // into a second context when the original reply may have been lost.
    const newZero = c.kind === 'agent-zero' && s.key === LAZY_KEY;
    if (newZero && this.transcripts.read(P.account.id, a.id, s.id, 4).some(row => row.status === 'awaiting_context'))
      throw new ChatError(409, 'context_unconfirmed', 'Nothing else was sent. ' + zeroRecovery);
    if (newZero && regenerate) throw new ChatError(400, 'bad_request', 'There is no confirmed Agent Zero context to regenerate.');
    // (rewind: the provider's own record, rewound to before one of the person's messages — its row there — and this message
    // sent from that point: an edit, a checkpoint restored, an answer written again, as Hermes Desktop does them)
    if (rewind !== null && rewind !== undefined && (!m?.capabilities?.rewind || !(Number.isInteger(rewind) && rewind >= 0) || talk || s.key === LAZY_KEY)) throw new ChatError(400, 'bad_request', 'That message can\'t be gone back to');
    // (a message while it works: "later" — after this answer —, or "redirect" — into the turn under way, which stops at a
    // safe point and goes on with it: Hermes' session.redirect; a provider without one takes it as its own queue does)
    if (queue !== null && queue !== undefined && queue !== 'later' && queue !== 'redirect') throw new ChatError(400, 'bad_request', 'queue is "later", "redirect" or nothing');
    if (model !== undefined && model !== null && (typeof model !== 'string' || !model.trim() || model.length > 200 || /[\s\u0000-\u001f]/.test(model))) throw new ChatError(400, 'bad_model', 'That is not a model name');
    if (effort !== undefined && effort !== null && (typeof effort !== 'string' || !effortOk(effort, c.kind))) throw new ChatError(400, 'bad_effort', c.kind === 'models' ? 'Thinking effort is off, low, medium or high' : 'That is not a thinking level');
    if (tz !== null && tz !== undefined && (typeof tz !== 'string' || tz.length > 64)) throw new ChatError(400, 'bad_timezone', 'That is not a time zone');
    const zone = tz && validZone(tz) ? tz : null;   // (a zone this server's clock doesn't know: the agent goes by the server's)
    // what is written again: the last message the person sent, and its attachments, after what followed it is gone
    let ids = attachments, after = null;
    if (regenerate) {
      const list = this.transcripts.read(P.account.id, a.id, s.id, 400);
      const last = [...list].reverse().find(m => m.role === 'user');
      if (!last) throw new ChatError(400, 'nothing', 'There is nothing to answer again');
      text = last.text; ids = (last.meta?.attachments || []).map(f => f.id);
      after = list.find(m => m.id > last.id) || null;   // (what followed it goes once the request is known to be good)
    } else if (editFrom !== null && editFrom !== undefined) {
      const m = this.transcripts.get(P.account.id, s.id, editFrom);
      if (!m || m.role !== 'user') throw new ChatError(404, 'not_found', 'No such message');
    }
    if (!Array.isArray(ids) || ids.length > MAX_ATTACHMENTS) throw new ChatError(400, 'bad_attachments', `At most ${MAX_ATTACHMENTS} attachments`);
    if (!text && !ids.length) throw new ChatError(400, 'empty', 'Write something to send');
    const caps = this.capsOf(a,c,m);
    if (ids.length && !caps.attachments) throw new ChatError(415,'unsupported_file','This agent cannot receive attachments. Nothing was sent.');
    const files = ids.map(id => {
      const f = this.attachments.pathOf(P.account.id, id);
      if (!f) throw new ChatError(404, 'not_found', 'No such attachment');   // someone else's, or gone: not confirmed
      return { id: f.id, name: f.name, mime: f.mime, size: f.size, path: f.path, ...(f.sha256 ? {sha256:f.sha256} : {}) };
    });
    // (video and audio only where the provider takes any file — OpenClaw keeps it for the agent; a built-in brain can't watch it)
    const av = files.find(f => isAv(f.mime));
    if (av && !this.registry.manifest(c.kind)?.capabilities?.files) throw new ChatError(415, 'unsupported_file', `${a.name} can't take videos or recordings — ${av.name}. Send images, PDFs, documents or text files.`);
    if (regenerate && after) this.transcripts.truncateFrom(P.account.id, s.id, after.id);
    if (!regenerate && editFrom !== null && editFrom !== undefined) this.transcripts.truncateFrom(P.account.id, s.id, editFrom);
    // The Library accepts arbitrary bytes. A built-in model still needs a readable document or supported media.
    if (files.length && c.kind === 'models') {
      let room = mediaRoom(0);
      for (const f of files) {
        const how = kindOf(f.name);
        if (!how.kind) throw new ChatError(415, 'unsupported_file', how.why || 'This model cannot read the attachment.');
        if (how.kind === 'image' || how.kind === 'pdf') room -= f.size;
        if (room < 0 || f.size > ZIP_MAX) throw new ChatError(413, 'too_large', 'Files exceed this model’s input limit. Nothing was sent.');
      }
    }
    // nanobot and enhanced Agent Zero store the preset natively. After binding,
    // an old office preference must not undo a newer change in the other client.
    const nativePreset = s.key !== LAZY_KEY && (c.kind === 'nanobot' || (c.kind === 'agent-zero' && c.config?.enhanced === 'on'));
    const prefs = { model: model ?? (nativePreset ? null : s.model) ?? null, effort: effort ?? s.effort ?? null };
    const runId = `r${crypto.randomBytes(8).toString('hex')}`;
    const run = { accountId: P.account.id, agentId: a.id, agentKey: a.key, sessionId: s.id, kind: c.kind, connectionId: String(c.id), seq: 0, events: [], done: false, uncertain: false, at: this.now(),
      partial: '', thinking: '', label: s.label,
      // WP2.14: a connected agent's owner is not the one who wrote (a visitor); approvals then go to the owner only (C129)
      visitor: !!talk || (isExtKey(a.key) && !this.agents.isOwner(P, a)), ownerId: a.ownerId, approvals: new Map(), talk: !!talk };
    this.runs.set(runId, run);
    const meta = files.length ? { attachments: files.map(f => ({ id: f.id, name: f.name, mime: f.mime, size: f.size })) } : null;
    // (the one-chat marks, ./marks.js: a line said to several of a group — the companions' voice; `to`: the members it was
    // said to, else the whole group — keeps who, for the chat window's label; for the person only, never told to a brain)
    const toNames = members ? members.filter(x => !Array.isArray(to) || to.map(Number).includes(x.id)).map(x => String(x.name || '').slice(0, 40)).filter(Boolean) : [];
    const userMeta = toNames.length > 1 ? { ...(meta || {}), to: toNames } : meta;
    if (!regenerate) run.userMessage = this.transcripts.append(P.account.id, a.id, s.id, { role: 'user', text, runId, meta: userMeta, ...(newZero ? { status:'awaiting_context' } : {}) });
    this.talkAt.set(a.id, this.now());
    this.sessions.touch(s.id);
    // its owner's plain command — "follow me", "wait here", "let's go to the café", "you're dismissed" — is carried out at
    // once (the reflex, server/companions/); what happened is a line in the chat and goes to its brain with the message.
    // Anything less plain may be read by its decision service meanwhile (the answer is not held up for it).
    let companion = null, pre = null;
    if (!talk && !regenerate && text && this.companions && !run.visitor) {
      try {
        companion = this.companions.heard(P, a, text, { mode: s.mode || null });
        if (companion) this.transcripts.append(P.account.id, a.id, s.id, { role: 'system', text: companion.text, runId, status: companion.ok ? 'companion' : 'companion_refused' });
      } catch (e) { this.log?.warn?.('[chat] a command could not be carried out:', e.message); companion = null; }
      // its Free Will checks its owner's message before it answers (server/free-will/moments.js): something said about the
      // world is looked at, a request for its body is carried out, what its owner settles for this outing is kept — its
      // owner's or a manager's, not someone it is only shared with to chat (what they say settles nothing of its outing)
      if (this.moments && this.manages(P, a) && (s.mode || 'life') !== 'work' && !/^\s*[/[]/.test(text)) {
        try { pre = await this.moments.checkMessage(a, P.account.id, text, { reflexDone: !!companion, P }); } catch (e) { this.log?.warn?.('[chat] checking a message failed:', e.message); pre = null; }
        if (pre?.did && !companion) {
          companion = pre.did;
          try { this.transcripts.append(P.account.id, a.id, s.id, { role: 'system', text: companion.text, runId, status: companion.ok ? 'companion' : 'companion_refused' }); } catch { /* the chat may be gone */ }
        }
      }
      try {
        if (!companion && !pre) this.companions.understand(P, a, text).then(r => {
          if (!r) return;
          try { this.transcripts.append(P.account.id, a.id, s.id, { role: 'system', text: r.text, runId, status: r.ok ? 'companion' : 'companion_refused' }); } catch { /* the chat may be gone */ }
          this.send(P.account.id, { t: 'companion_note', agent: a.id, session: s.id, ok: r.ok, text: r.text });
        }).catch(e => this.log?.warn?.('[chat] reading a command failed:', e.message));
      } catch (e) { this.log?.warn?.('[chat] reading a command failed:', e.message); }
    }
    const outing = this.moments ? this.moments.outingLines(a.id) : [];
    try {
      // a kind the server answers for itself also gets who wrote, which agent, and the conversation so far (the mirror,
      // with each message's attachments where they are still stored)
      // Resolve the current account's saved instructions at send time. Never take them from a run payload,
      // send them to a different agent, or expose folder notes to a provider that didn't opt in.
      const proj = s.projectId && this.projects ? this.projects.get(P.account.id, s.projectId) : null;
      if (proj) this.projects.touch(proj.id);
      const project = proj && proj.agentId === a.id && (this.inproc[c.kind] || (!talk && caps.projectInstructions))
        ? { name: proj.name, instructions: proj.instructions } : null;
      // (its owner's chats with an agent whose brain is the Mind: the chat's Work or Life, and the writer's time zone — CHAT.md §13)
      // (and whether it switched between them: its earlier answers may be from the other)
      const recent = this.inproc[c.kind] ? this.transcripts.read(P.account.id, a.id, s.id, 80) : [];
      const inproc = this.inproc[c.kind] ? { sender: { id: P.account.id, name: P.account.displayName || P.account.login }, agentId: a.id,
        ...(s.mode ? { mode: s.mode } : {}), ...(zone ? { tz: zone } : {}),
        ...(recent.some(m => m.role === 'system' && m.status === 'mode') ? { switched: true } : {}),
        history: recent.filter(m => m.role !== 'system').map(m => ({ id: m.id, role: m.role, text: m.text,
          files: (m.meta?.attachments || []).map(f => this.attachments.pathOf(P.account.id, f.id)).filter(Boolean).map(f => ({ id: f.id, name: f.name, mime: f.mime, size: f.size, path: f.path })) })) } : {};
      // its senses (server/senses/, docs/features/awareness.md): what it can tell about the city right now, as much as its
      // owner chose — only in its owner's (or a manager's) own chats, never a visitor's, a talk in the city, someone it is
      // only shared with to chat (its surroundings — its owner among them — are its owner's to know) or its phone
      const sensing = aware !== false && !talk && !run.visitor && this.manages(P, a) && this.senses && this.senses.bodyOf(a) >= 0;
      const since = sensing ? [...(recent.length ? recent : this.transcripts.read(P.account.id, a.id, s.id, 20))].reverse().find(m => m.role === 'assistant')?.ts ?? null : null;
      // (a picture of the city they shared — 📷 Share my view —: what it shows, checked against the world)
      const seen = sensing && view && files.some(f => /^image\//.test(f.mime)) ? this.senses.viewNote(a, P.account.id, view) : null;
      // (agent: this installation's key for the agent, which its events carry; agentKey: the provider's own name for it)
      // (what its body just did: a built-in brain gets it apart from the message; another platform's agent with it, marked)
      let said = text, note = null;
      // a group conversation (server/chat/groups.js): who else is in it, and what was said, in order — the person's line kept
      // once, with the first answer of the turn (groupSay; not again when an answer is written again), and every agent's
      // answer kept when it ends (onEvent), before the run is seen as done: the next one hears it
      let groupNote = null;
      if (members) {
        const gk = this.groups.key(members.map(m => m.id)), person = nameWords(P.account.displayName || P.account.login) || 'the person';
        if (groupSay && !regenerate) this.groups.say(P.account.id, gk, { speaker: 'person', id: P.account.id, name: person, text });
        groupNote = this.groups.note(P.account.id, gk, { self: a.id, members: members.map(m => ({ id: m.id, name: m.name })), person });
        run.group = gk; run.groupName = a.name;
      }
      // its eyes (server/senses/eye.js): a message of the person's about the world (Free Will's check) — the page showing the
      // world where its body stands draws one frame from there, and it goes with the message (a small JPEG, inline: nothing
      // on disk). Only where it has its senses (its owner's or a manager's own chats), and only when its body is near their
      // character (Senses.eyesFor);
      // no page, or no answer in time: it is told it could not get a look, never shown someone else's view as its own.
      let eyesNote = null, eyes = null;
      const eyesAt = sensing && pre?.sight && this.seeOf && !isExtKey(a.key) && !files.some(f => /^image\//.test(f.mime)) ? this.senses.eyesFor?.(a, P.account.id) : null;
      if (eyesAt) {
        let shot = null;
        try { shot = await this.seeOf(P.account.id, { at: eyesAt }); } catch (e) { this.log?.warn?.('[chat] its eyes failed:', e.message); shot = null; }
        eyesNote = eyesLine(shot, nameWords(P.account.displayName || P.account.login) || 'your owner');
        if (shot?.ok) eyes = { mime: shot.mime, data: shot.data, size: Math.floor(shot.data.length * 3 / 4) };
      }
      // (another platform's agent — OpenClaw, Hermes —: the note about its body goes with the message as `note`, and its
      //  platform's adapter puts it before the words, unless they are one of the platform's own commands; a connected
      //  agent — its own app — has its facts and its look with its messages already)
      if (c.kind !== 'models' && !isExtKey(a.key)) {
        const did = companion ? (companion.ok && companion.brain ? `Already done because of this message: ${companion.brain}.` : companion.ok === false ? `Your body tried because of this message, but could not: ${companion.brain || companion.text}. Say so — never that you did it.` : `${companion.text}.`) : '';
        // (not with a platform's own words — a slash command, a skill's expanded instructions in [ … ] — nor with a message
        //  steered into a turn already running: that turn was told when it started)
        const own = /^\s*[/[]/.test(text);
        const sense = sensing && !own && !busy ? this.senses.pack(a, P.account.id, { since, canLook: false, answering: true, only: onlyOf(pre) }) : null;
        // (what Free Will's check found is what its senses showed: only where it has its senses — not on its phone)
        const checked = sensing ? (sense?.told === 'full' ? pre?.brief : pre?.checked) : null;
        // (out together, another platform's agent has no instructions of ours: one line on how what it notices is used)
        const talk = sense?.told === 'full' && sense.together ? 'This is what you notice, not what to talk about: mention it only when it matters to what was said — talk like a friend beside them, briefly.' : '';
        const body = [did, seen, sense?.text, talk, eyesNote, checked, outing.length ? `This outing, your owner settled (keep to it; don't bring it up again unless asked): ${outing.join('; ')}` : '', spoken === true && !own ? SPOKEN_LINE : ''].filter(Boolean);
        const lines = [...body, ...(own ? [] : [groupNote])].filter(Boolean);
        if (sense) run.aware = { mode: sense.mode, together: sense.together, told: sense.told, text: lines.join('\n').slice(0, 1800), tokens: Math.ceil(lines.join('\n').length / 4), looked: [] };
        const by = nameWords(P.account.displayName || P.account.login) || 'your owner';
        if (lines.length) note = `[My Virtual World — ${sense ? `from your body in the city, not written by ${by}` : body.length ? 'your body in the city' : `not written by ${by}`}:\n${lines.join('\n')}]`;
      } else if (c.kind !== 'models') {
        // (a connected agent — its own app —: what its body just did and the group's thread, after the words, marked)
        const add = [companion ? (companion.ok && companion.brain ? `already done because of this message — ${companion.brain}.` : `${companion.text}.`) : '', run.visitor ? '' : groupNote].filter(Boolean);
        if (add.length) said = `${text}\n\n[My Virtual World: ${add.join('\n')}]`;
      }
      // (the frame of its eyes: a built-in brain takes it apart — it decides whether its chat may use it —, another
      //  platform's agent as one more picture with the message)
      const eyeFile = eyes && c.kind !== 'models' ? { id: `eyes-${runId}`, name: 'what-you-see.jpg', mime: eyes.mime, size: eyes.size, data: eyes.data } : null;
      const out = await this.call(c, 'run', { runId, agent: a.key, agentKey: a.nativeId || a.key, sessionKey: s.key, input: said, ...(note ? { note } : {}), attachments: eyeFile ? [...files, eyeFile] : files, ...prefs, ...inproc, ...(project ? { project } : {}),
        ...(c.kind === 'models' ? { since: Number.isFinite(since) ? since : null, senses: sensing, ...(seen ? { viewNote: seen } : {}), ...(eyesNote ? { eyesNote } : {}), ...(eyes ? { eyes: { mime: eyes.mime, data: eyes.data } } : {}), ...(groupNote ? { groupNote } : {}), ...(sensing && pre?.checked ? { checkNote: pre.checked, checkBrief: pre.brief } : {}), ...(sensing && Array.isArray(pre?.relevant) ? { relevant: pre.relevant } : {}), ...(outing.length ? { outing } : {}), ...(spoken === true ? { spoken: true } : {}) } : {}),
        ...(companion && c.kind === 'models' ? { worldNote: companion.brain || companion.text, worldAction: { ok: companion.ok, action: companion.action, text: companion.text } } : {}), ...(busy && queue ? { queue } : {}),
        ...(rewind !== null && rewind !== undefined ? { rewind } : {}) }, files.length ? {timeoutMs:150000} : undefined);
      const receipt=out?.fileDelivery;
      if (!eyeFile && files.length && receipt && [receipt.native,receipt.shared].every(n=>Number.isSafeInteger(n)&&n>=0) &&
          receipt.native+receipt.shared===files.length && !out.queued && !out.uncertain) {
        run.fileDelivery={native:receipt.native,shared:receipt.shared};
        // Never treat a mirror update failure as a failed send: the provider already took the turn.
        if (run.userMessage?.id && !busy && !queue) {
          const saved = { ...userMeta, fileDelivery:run.fileDelivery };
          if (/^[0-9a-f]{64}$/.test(out.fileEcho || '')) saved.fileEcho=out.fileEcho;
          try { this.transcripts.update?.(P.account.id,s.id,run.userMessage.id,{meta:saved}); }
          catch { this.log?.warn?.('Could not save the attachment receipt'); }
        }
      }
      if (out && out.sessionKey && s.key === LAZY_KEY) { this.sessions.setKey(s.id, out.sessionKey); }
      this.tellRun(run);
    } catch (e) {
      // ZeroChat.run only rejects during preflight. After dispatch the adapter
      // reports via run.end; lost helper submissions are always run_uncertain.
      if (newZero && e.code !== 'run_uncertain' && run.userMessage?.id)
        this.transcripts.update(P.account.id, s.id, run.userMessage.id, { status:null });
      if (e.code === 'run_uncertain') {
        run.uncertain = true;
        this.transcripts.append(P.account.id, a.id, s.id, { role: 'system', text: 'Delivery of this message is uncertain. It may or may not have reached the agent. Check before sending it again.', runId, status: 'uncertain' });
        this.finish(runId, run, { type: 'run.end', runId, status: 'error', error: e.message });
      } else { this.runs.delete(runId); this.transcripts.append(P.account.id, a.id, s.id, { role: 'system', text: e.message, runId, status: 'failed' }); }
      throw e;
    }
    return { runId, session: this.sessions.get(P.account.id, s.id), message: run.userMessage || null, ...(run.fileDelivery ? {fileDelivery:run.fileDelivery} : {}), ...(companion ? { companion: { ok: companion.ok, text: companion.text, action: companion.action } } : {}) };
  }
  /**
   * Whether someone is in a conversation with agent agentId now: an answer of its is being written, or the last line
   * either way was less than `ms` ago (2026-11-18, the product owner: "if there is an active conversation, the live commentary shouldn't
   * be active … the same agent in two places at once"). Any conversation: its chat, the companions' voice, a talk in the city.
   */
  conversing(agentId, ms = CONVO_QUIET_MS) {
    const id = Number(agentId);
    for (const r of this.runs.values()) if (r.agentId === id && !r.done && !r.uncertain) return true;
    return this.now() - (this.talkAt.get(id) || 0) < ms;
  }
  finish(runId, run, e) {
    if (run.done) return;
    run.done = true; run.at = this.now();
    this.talkAt.set(run.agentId, this.now());
    this.push(run, runId, { ...e, ts: this.now() });
    this.tellRun(run);
    const t = setTimeout(() => this.runs.delete(runId), RUN_KEEP_MS); t.unref?.();
  }
  push(run, runId, e) {
    run.seq += 1;
    const item = { seq: run.seq, event: pub(e) };
    run.events.push(item); if (run.events.length > EVENT_BUFFER) run.events.shift();
    try {
      const frame = { t: 'chat', run: runId, agent: run.agentId, session: run.sessionId, seq: item.seq, event: item.event };
      if (!run.visitor || !VISITOR_HIDDEN.test(e.type)) this.send(run.accountId, frame);
      if (run.visitor && /^approval\./.test(e.type) && run.ownerId) this.send(run.ownerId, { ...frame, visitorRun: true });
    } catch (err) { this.log?.warn?.('[chat] could not send an event:', err.message); }
  }
  /** Events from the provider bus: to the run's own account only, and the assistant's reply into the transcript mirror. */
  onEvent(e) {
    if (e.type === 'session.card') { this.onCard(e); return; }
    if (e.type === 'session.task') { this.onTask(e); return; }
    if (e.type === 'session.native') { this.onSessionNative(e); return; }
    if (e.type === 'agent.activity') { this.onActivity(e); return; }
    if (e.type === 'provider.disconnected') { this.dropWorking(e.connectionId); return; }
    if (!e.runId) return;
    const run = this.runs.get(e.runId);
    if (!run) { this.onObserved(e); return; }
    if (run.done) return;
    if (e.type === 'run.delta') {
      // a piece of the answer as it is written: sent on, and kept whole (a page that reconnects gets it with events());
      // never in the event buffer (an answer is thousands of pieces). Each piece says where it starts (at, tat), so a page
      // that also read the whole so far (the events route) never adds a piece twice. replace: the provider rewrote the
      // answer so far — the piece is all of it, from 0.
      if (e.replace && typeof e.text === 'string') {
        run.partial = e.text.slice(0, 100000);
        try { this.send(run.accountId, { t: 'chat', run: e.runId, agent: run.agentId, session: run.sessionId, seq: run.seq, delta: { text: run.partial, at: 0, replace: true } }); } catch { /* the page catches up with events() */ }
        return;
      }
      const at = run.partial.length, tat = run.thinking.length;
      if (e.text) run.partial = (run.partial + e.text).slice(0, 100000);
      if (e.thinking) run.thinking = (run.thinking + e.thinking).slice(0, 100000);
      try { this.send(run.accountId, { t: 'chat', run: e.runId, agent: run.agentId, session: run.sessionId, seq: run.seq, delta: { ...(e.text ? { text: e.text, at } : {}), ...(e.thinking ? { thinking: e.thinking, tat } : {}) } }); }
      catch (err) { this.log?.warn?.('[chat] could not send a piece of an answer:', err.message); }
      return;
    }
    if (e.type === 'run.end') {
      const zeroFirst = run.kind === 'agent-zero' && e.kind === run.kind && e.connectionId === run.connectionId &&
        run.userMessage?.status === 'awaiting_context';
      if (zeroFirst && e.status === 'error' && e.refused === true)
        this.transcripts.update(run.accountId, run.sessionId, run.userMessage.id, { status:null });
      // Letta confirms image delivery with its reply. Agent Zero also returns its new context ID at that point.
      // Only bind the original account, desk and run. A failed upload can still have created a chat.
      if (['agent-zero', 'letta'].includes(run.kind) && e.kind === run.kind && e.connectionId === run.connectionId &&
          typeof e.sessionKey === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(e.sessionKey)) {
        const s = this.sessions.get(run.accountId, run.sessionId);
        if (s && s.agentId === run.agentId && (s.key === LAZY_KEY || s.key === e.sessionKey)) {
          if (s.key === LAZY_KEY) {
            this.sessions.setKey(s.id, e.sessionKey);

          }
          const fileDelivery = e.fileDelivery, msg = run.userMessage;
          if (zeroFirst) this.transcripts.update(run.accountId, s.id, msg.id, { status:null });
          if (e.status === 'ok' && msg?.meta?.attachments?.length && fileDelivery?.shared === 0 &&
              fileDelivery.native === msg.meta.attachments.length) {
            run.fileDelivery = fileDelivery;
            const saved = { ...msg.meta, fileDelivery };
            if (run.kind === 'agent-zero' && /^[0-9a-f]{64}$/.test(e.fileEcho || '')) saved.fileEcho = e.fileEcho;
            try { this.transcripts.update(run.accountId, s.id, msg.id, { meta:saved }); }
            catch { this.log?.warn?.('Could not save the native attachment receipt'); }
          }
        }
      }
      // (the media it attached, as the page gets them: signed addresses here, never the provider's own references)
      const media = e.media && this.media ? this.media.view(run.agentId, run.sessionId, e.media) : [];
      e = { ...e, media: media.length ? media : undefined };
      // Paperclip live projections are drafts. Never promote them into history
      // when a helper disconnects or the board does not confirm the reply.
      if (run.kind === 'paperclip') run.partial = '';
      // Some adapters finish with a status only. Never discard their streamed
      // answer, but respect an explicit revision, a steered turn or a media-only final.
      if (run.partial && !e.steered && !media.length && (e.text == null || (!e.text && e.status !== 'ok'))) {
        e = { ...e, text: run.partial, ...(run.preview ? { historyPreview: 'oversized' } : {}) };
      }
      const role = e.status === 'ok' && (e.text || media.length) ? 'assistant' : 'system';
      // (a message the provider took into the turn already running: its answer comes in that turn — nothing of its own)
      if (e.steered && e.status === 'ok' && !e.text && !media.length) { this.sessions.touch(run.sessionId); this.finish(e.runId, run, e); return; }
      // (an approval the answer filed — an agent's payment waiting for its owner's OK — stays with the answer, by its id)
      const approvals = run.visitor ? [] : [...run.approvals].map(([id, a]) => ({ id, tool: a.tool, summary: a.summary })).slice(0, 4);
      const meta = Object.fromEntries(Object.entries({ model: e.model, effort: e.effort, tokensIn: e.tokensIn, tokensOut: e.tokensOut, cachedIn: Number.isFinite(e.tokensCached) ? e.tokensCached : undefined, cost: e.cost, ms: e.ms,
        thinking: e.thinking ? e.thinking.slice(0, 6000) : undefined, approvals: approvals.length ? approvals : undefined, media: e.media,
        // (what it knew: its senses with this message — docs/features/awareness.md §3)
        aware: awareOf(e.aware || run.aware) }).filter(([, v]) => v !== undefined));
      const m = Object.keys(meta).length ? fitMeta(meta) : null;
      // whatever the agent wrote is the person's to read, however the run ended (the product owner 19:27: a listener sent its answer and ended the run 'interrupted')
      const written = e.text || (e.status !== 'ok' ? run.partial : '');
      if (e.status !== 'ok' && written) this.transcripts.append(run.accountId, run.agentId, run.sessionId, { role: 'assistant', text: written, runId: e.runId, status: e.status, meta: m });
      const text = zeroFirst && e.status === 'interrupted' ? zeroRecovery :
        e.status === 'ok' ? (e.text || (media.length ? '' : 'The agent finished without sending an answer.')) : e.status === 'interrupted' ? (e.error || !written ? `The answer was interrupted: ${e.error || 'no reason was given'}. Send it again if you still want it.` : 'The agent ended the run before finishing.') : e.status === 'stopped' ? (written ? '' : 'Stopped.') : `The agent could not answer: ${e.error || 'unknown error'}`;
      if (text || media.length) this.transcripts.append(run.accountId, run.agentId, run.sessionId, { role, text, runId: e.runId, status: e.status, meta: role === 'assistant' ? m : null });
      // (a group's shared thread: this answer — kept before the run is seen as done (finish, below), so whoever speaks next
      //  in it, started the moment this one is done, is told what was just said)
      if (run.group && role === 'assistant' && text) { try { this.groups?.say(run.accountId, run.group, { speaker: 'agent', id: run.agentId, name: run.groupName || '', text }); } catch { /* the group's own */ } }
      // the first answer names a new chat (the agent's own short title for it)
      if (e.title && (DEFAULT_LABEL.test(run.label || '') || this.registry.manifest(run.kind)?.capabilities?.titles)) { try { this.sessions.rename(run.accountId, run.sessionId, e.title); } catch { /* the session went */ } }
      this.sessions.touch(run.sessionId);
      // (a talk in the city is answered in the talker's bubble while they are there: nothing to tell them later)
      if (!run.talk) { try { this.onAnswer?.(run, { ...e, text: written || e.text }); } catch (err) { this.log?.warn?.('[chat] the answer hook failed:', err.message); } }
      this.finish(e.runId, run, { ...e, ...(written && !e.text ? { text: written } : {}) });
      return;
    }
    if (e.type === 'approval.requested') run.approvals.set(e.approvalId, { tool: e.tool || '', summary: e.summary || '', title: e.title || '', command: e.command || '', options: e.options || null });
    // (a chat waiting for the person, or no longer: its mark in the Sidebar)
    if (/^(approval|question)\.(requested|resolved)$/.test(e.type)) queueMicrotask(() => this.tellRun(run));
    if (e.type === 'question.requested') (run.questions = run.questions || new Map()).set(e.questionId, e.questions);
    if (e.type === 'question.resolved') run.questions?.delete(e.questionId);
    if (e.type === 'approval.resolved' && !/^econ:/.test(e.approvalId)) run.approvals.delete(e.approvalId);
    this.push(run, e.runId, e);
  }
  // ---------------------------------------------------------------- live activity (Agent Providers)
  /**
   * A page has one of its provider sessions open: the provider's activity in it that this installation didn't start (the
   * agent answering on another channel, a scheduled job) is shown there as it happens. Only for whoever manages the
   * provider (its other channels' conversations are theirs); a lease the page renews while the chat stays open.
   */
  async watch(P, agentId, sessionId, on = true) {
    const { a, s } = this.need(P, agentId, sessionId);
    if (!s || s.key === LAZY_KEY) return { ok: false };
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c && this.registry.manifest(c.kind);
    if (!c || !m || !m.capabilities?.observe || !this.patches(a) || this.connections.level(P, c) !== 'manage') return { ok: false };
    const k = `${c.id}|${s.key}`;
    let w = this.watchers.get(k);
    if (!on) {
      w?.delete(P.account.id);
      if (w && !w.size) { this.watchers.delete(k); try { await this.call(this.linkOf(a), 'unwatch', { sessionKey: s.key }); } catch { /* it lapses by itself */ } }
      return { ok: true };
    }
    if (!w) { w = new Map(); this.watchers.set(k, w); }
    // (this account newly opening it: the provider sends the questions already waiting there, for it to answer)
    const fresh = !w.has(P.account.id) || w.get(P.account.id).sessionId !== s.id;
    w.set(P.account.id, { agentId: a.id, sessionId: s.id, until: this.now() + 150000 });
    await this.call(this.linkOf(a), 'watch', { agent: a.key, agentKey: a.nativeId || a.key, sessionKey: s.key, ms: 150000, visible: true, ...(fresh ? { pending: true } : {}) });
    return { ok: true };
  }
  /**
   * One of an agent's sessions on its provider — any, not only a chat here: one it works in on another channel or a
   * schedule — followed for its screens while its owner watches its PC (server/pc/screen-watch.js): its runs' events go to
   * the provider bus like a watched chat's. The same rights as watch() (its owner, managing the connection); a lease that
   * lapses by itself (150 s) unless followed again. Returns whether it is followed.
   */
  async followKey(P, agentId, sessionKey) {
    if (typeof sessionKey !== 'string' || !sessionKey || sessionKey === LAZY_KEY || sessionKey.length > 300) return false;
    const { a } = this.need(P, agentId);
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c && this.registry.manifest(c.kind);
    if (!c || !m || !m.capabilities?.observe || !this.patches(a) || this.connections.level(P, c) !== 'manage') return false;
    await this.call(this.linkOf(a), 'watch', { agent: a.key, agentKey: a.nativeId || a.key, sessionKey, ms: 150000, visible: false });
    return true;
  }
  /** A session's progress card changed with no run of ours there: to whoever has that session open. */
  onCard(e) {
    const w = this.watchers.get(`${e.connectionId}|${e.sessionKey}`);
    if (!w) return;
    const now = this.now(), card = { steps: e.steps || [], markdown: e.markdown || '', ...(e.revision ? { revision: e.revision } : {}), ...(e.updatedAt ? { updatedAt: e.updatedAt } : {}) };
    for (const [accountId, x] of w) {
      if (x.until < now) continue;
      try { this.send(accountId, { t: 'chat', agent: x.agentId, session: x.sessionId, card }); } catch { /* it is read again with the history */ }
    }
  }
  // ---------------------------------------------------------------- background tasks (Agent Providers' side panel)
  /**
   * The background tasks a provider's agent started from a chat (subagents, jobs): for whoever manages the provider, as
   * its own sessions and live activity are — the tasks run with the provider's tools and see its other channels' work.
   */
  /** The agent and chat a task request is about (scope 'chat': the chat's tasks — it must be given; 'agent': all of the
   *  agent's, wherever they started — its scheduled jobs and command runs belong to no chat), and how the provider is asked. */
  managed(P, agentId, sessionId, scope = 'chat') {
    const all = scope === 'agent';
    const { a, s } = this.need(P, agentId, sessionId ?? undefined);
    if (!s && !all) throw new ChatError(400, 'bad_request', 'Which session?');
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c && this.registry.manifest(c.kind);
    if (!c || !m || !this.capsOf(a,c,m).tasks || !this.patches(a) || (c.kind==='nanobot' && (!c.enabled || all))) throw new ChatError(400, 'not_supported', 'This agent\'s provider has no background tasks');
    if (this.connections.level(P, c) !== 'manage') throw new ChatError(403, 'forbidden', 'Only whoever manages this provider sees its tasks');
    return { a, s, at: { agentKey: a.nativeId || a.key, ...(s && s.key !== LAZY_KEY ? { sessionKey: s.key } : {}), scope: all ? 'agent' : 'chat' } };
  }
  tasksOf(list) { return (Array.isArray(list) ? list : []).flatMap(t => { try { const x = cleanTask('task', t); delete x.prompt; delete x.result; return [x]; } catch { return []; } }); }
  async tasks(P, agentId, sessionId, scope = 'chat') {
    const { a, at } = this.managed(P, agentId, sessionId, scope);
    if (at.scope === 'chat' && !at.sessionKey) return { active: [], recent: [] };
    const r = await this.call(this.linkOf(a), 'tasks', at);
    return { active: this.tasksOf(r && r.active), recent: this.tasksOf(r && r.recent) };
  }
  /** One task with its prompt and result. */
  async task(P, agentId, sessionId, taskId, scope = 'chat') {
    const { a, at } = this.managed(P, agentId, sessionId, scope);
    const r = await this.call(this.linkOf(a), 'task', { ...at, taskId: String(taskId || '') });
    try { return { task: cleanTask('task', r && r.task) }; } catch { throw new ChatError(404, 'not_found', 'This task is no longer available.'); }
  }
  /** A page of a task's transcript (its own session), read as a chat's history is. */
  async taskHistory(P, agentId, sessionId, taskId, cursor = null, scope = 'chat') {
    const { a, at } = this.managed(P, agentId, sessionId, scope);
    const r = await this.call(this.linkOf(a), 'taskHistory', { ...at, taskId: String(taskId || ''), ...(typeof cursor === 'string' && cursor ? { cursor } : {}) });
    const messages = (Array.isArray(r && r.messages) ? r.messages : []).slice(0, 200).map(m => ({ role: m.role, text: String(m.text || '').slice(0, 20000),
      ...(m.ts ? { ts: m.ts } : {}), ...(m.meta && Array.isArray(m.meta.steps) && m.meta.steps.length ? { steps: m.meta.steps.slice(0, 200).map(x => ({ title: String(x.title || x.name || 'Step').slice(0, 200), status: x.status })) } : {}) }));
    return { messages, ...(r && typeof r.nextCursor === 'string' ? { nextCursor: r.nextCursor } : {}) };
  }
  /** Words for a running task (a provider's subagent), taken into its next step — where the provider offers it. */
  async steerTask(P, agentId, sessionId, taskId, text, scope = 'chat') {
    const { a, at } = this.managed(P, agentId, sessionId, scope);
    if (typeof text !== 'string' || !text.trim() || text.length > 4000) throw new ChatError(400, 'bad_request', 'What should it do? (at most 4000 characters)');
    const r = await this.call(this.linkOf(a), 'steerTask', { ...at, taskId: String(taskId || ''), text });
    return { steered: !!(r && r.steered), ...(r && r.reason ? { reason: String(r.reason).slice(0, 300) } : {}) };
  }
  /** Stops a running task. */
  async cancelTask(P, agentId, sessionId, taskId, scope = 'chat') {
    const { a, at } = this.managed(P, agentId, sessionId, scope);
    const r = await this.call(this.linkOf(a), 'cancelTask', { ...at, taskId: String(taskId || '') });
    let t = null; try { t = r && r.task ? cleanTask('task', r.task) : null; } catch { /* not shown */ }
    if (t) { delete t.prompt; delete t.result; }
    return { cancelled: !!(r && r.cancelled), ...(r && r.reason ? { reason: String(r.reason).slice(0, 500) } : {}), ...(t ? { task: t } : {}) };
  }
  // ---------------------------------------------------------------- the agents' browser (Agent Providers' side panel)
  /** The provider's own browser — the one its agents browse with: for whoever manages the provider (it may show pages
   *  the agents are signed in to), through an agent of it. */
  browserOf(P, agentId) {
    const a = this.agentFor(P, agentId);
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c && this.registry.manifest(c.kind);
    if (!c || !m || !m.capabilities?.browser || !this.patches(a)) throw new ChatError(400, 'not_supported', 'This agent\'s provider has no browser');
    if (this.connections.level(P, c) !== 'manage') throw new ChatError(403, 'forbidden', 'Only whoever manages this provider sees its browser');
    return a;
  }
  async browser(P, agentId, tab = null) {
    const a = this.browserOf(P, agentId);
    return this.call(this.linkOf(a), 'browserState', { ...(tab ? { tab: String(tab) } : {}) });
  }
  /** One of the panel's actions (start, open, focus, close, navigate, reload, back, forward, click, scroll, key, text). */
  async browserAct(P, agentId, b) {
    const a = this.browserOf(P, agentId);
    const pick = ['action', 'tab', 'url', 'fx', 'fy', 'double', 'dx', 'dy', 'key', 'text'];
    return this.call(this.linkOf(a), 'browserAct', Object.fromEntries(pick.filter(k => b[k] !== undefined).map(k => [k, b[k]])));
  }
  /** The tab's next picture after `after` ({ seq, head, jpeg } or { seq }: no change), waiting a few seconds for one. */
  async browserFrame(P, agentId, tab, after = 0) {
    const a = this.browserOf(P, agentId);
    return this.call(this.linkOf(a), 'browserFrame', { tab: String(tab || ''), after: Number(after) || 0, waitMs: 4000 }, { timeoutMs: 15000 });
  }
  // ---------------------------------------------------------------- the agent's own screen (Hermes' Bot Desktop)
  /** A provider agent's own screen — where its browser opens and its computer use acts (docs/features/agent-pc.md §4.2):
   *  for whoever manages the provider, as its browser is. Each person is their own viewer there (viewer: their account). */
  screenOf(P, agentId) {
    const a = this.agentFor(P, agentId);
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c && this.registry.manifest(c.kind);
    if (!c || !m || !m.capabilities?.screen || !this.patches(a)) throw new ChatError(400, 'not_supported', 'This agent has no screen of its own');
    if (this.connections.level(P, c) !== 'manage') throw new ChatError(403, 'forbidden', 'Only whoever manages this provider sees its agents\' screens');
    return { a, at: { agentKey: a.nativeId || a.key, viewer: String(P.account.id) } };
  }
  async screen(P, agentId) {
    const { a, at } = this.screenOf(P, agentId);
    return this.call(this.linkOf(a), 'screenState', at, { timeoutMs: 20000 });
  }
  /** start, stop, take (take over), release (hand back), browser (its browser on its screen: on true / false). */
  async screenAct(P, agentId, b) {
    const { a, at } = this.screenOf(P, agentId);
    const action = String(b.action || '');
    if (!['start', 'stop', 'take', 'release', 'browser'].includes(action)) throw new ChatError(400, 'bad_request', 'Not something the screen does');
    return this.call(this.linkOf(a), 'screenAct', { ...at, action, ...(b.on !== undefined ? { on: b.on === true } : {}), ...(b.force === true ? { force: true } : {}) }, { timeoutMs: 45000 });
  }
  /** One picture of it now: { jpeg (base64) | null }. */
  async screenThumb(P, agentId) {
    const { a, at } = this.screenOf(P, agentId);
    return this.call(this.linkOf(a), 'screenThumb', at, { timeoutMs: 20000 });
  }
  /** Where this person's viewer connects, once: { url (the provider's own address — nothing else), allowPrivate }. */
  async screenTicket(P, agentId) {
    const { a, at } = this.screenOf(P, agentId);
    const c = this.linkOf(a);
    const r = await this.call(c, 'screenTicket', at, { timeoutMs: 20000 });
    let u, own;
    try { u = new URL(String(r && r.url)); own = new URL(String(c.config && c.config.url)); } catch { throw new ChatError(502, 'provider_error', 'The provider did not open its screen'); }
    // (the relay dials the connection's own address, never one the answer names)
    if (!/^wss?:$/.test(u.protocol) || u.host !== own.host || (u.protocol === 'wss:') !== (own.protocol === 'https:')) throw new ChatError(502, 'provider_error', 'The provider named another address for its screen');
    return { url: u.href, allowPrivate: this.connections.mayReachLocal(c), account: P.account.id };
  }
  // ---------------------------------------------------------------- which chats are working (the Sidebar's marks)
  /** Whether a chat is working now: an answer of this installation's being written in it, or — a provider session — the
   *  provider running a turn there (its activity feed: another channel, a job, a task). */
  /** Whether a chat works now: true, 'waiting' (for the person: an approval, a question), or false. */
  isWorking(s, a = this.agents.get(s.agentId)) {
    for (const r of this.runs.values()) if (r.sessionId === s.id && !r.done && !r.uncertain) return r.approvals.size || (r.questions && r.questions.size) ? 'waiting' : true;
    const per = a && a.connectionId && s.key ? this.working.get(String(a.connectionId)) : null, keys = per?.get(a.nativeId || a.key);
    if (!(keys && keys.has(s.key))) return false;
    return this.waitingKeys?.get(String(a.connectionId))?.get(a.nativeId || a.key)?.has(s.key) ? 'waiting' : true;
  }
  withWorking(list) { return list.map(s => { const w = this.isWorking(s); return w ? { ...s, working: w } : s; }); }
  /** The provider says which of an agent's sessions run a turn (agent.activity): the chats whose state changed are told. */
  onActivity(e) {
    const conn = String(e.connectionId), per = this.working.get(conn) || new Map();
    const was = per.get(e.agentKey) || new Set(), now = new Set(e.active && Array.isArray(e.keys) ? e.keys : []);
    // (which of them wait for the person)
    this.waitingKeys = this.waitingKeys || new Map();
    const wper = this.waitingKeys.get(conn) || new Map(), wwas = wper.get(e.agentKey) || new Set(), wnow = new Set(e.active && Array.isArray(e.waiting) ? e.waiting : []);
    if (wnow.size) wper.set(e.agentKey, wnow); else wper.delete(e.agentKey);
    if (wper.size) this.waitingKeys.set(conn, wper); else this.waitingKeys.delete(conn);
    if (now.size) per.set(e.agentKey, now); else per.delete(e.agentKey);
    if (per.size) this.working.set(conn, per); else this.working.delete(conn);
    const changed = [...new Set([...was, ...now, ...wwas, ...wnow])].filter(k => was.has(k) !== now.has(k) || wwas.has(k) !== wnow.has(k));
    if (changed.length) this.tellKeys(conn, e.agentKey, changed);
  }
  dropWorking(connectionId) {
    const per = this.working?.get(String(connectionId));
    if (!per) return;
    this.working.delete(String(connectionId));
    for (const [agentKey, keys] of per) this.tellKeys(String(connectionId), agentKey, [...keys]);
  }
  /** Tells every account with a chat on these provider sessions whether it works now. */
  tellKeys(conn, agentKey, keys) {
    const agents = this.agents.list().filter(a => a.connectionId && String(a.connectionId) === conn && (a.nativeId || a.key) === agentKey);
    for (const a of agents) for (const key of keys) for (const row of this.sessions.withKey(a.id, key)) {
      try { this.send(row.accountId, { t: 'chat', agent: a.id, session: row.id, working: this.isWorking({ id: row.id, key, agentId: a.id }, a) }); } catch { /* read with the list */ }
    }
  }
  /** An answer of this installation's began or ended in a chat: its account is told whether the chat works now. */
  tellRun(run) {
    const s = this.sessions.get(run.accountId, run.sessionId);
    if (!s) return;
    try { this.send(run.accountId, { t: 'chat', agent: run.agentId, session: s.id, working: this.isWorking(s) }); } catch { /* read with the list */ }
  }
  /** A background task of a session someone has open changed: to each of them (they manage the provider: see watch). */
  onTask(e) {
    const w = this.watchers.get(`${e.connectionId}|${e.sessionKey}`);
    if (!w) return;
    const t = e.task ? { ...e.task } : null;
    if (t) { delete t.prompt; delete t.result; }
    const now = this.now(), change = { change: e.change, ...(t ? { task: t } : {}), ...(e.taskId ? { taskId: e.taskId } : {}), ...(typeof e.here === 'boolean' ? { here: e.here } : {}) };
    for (const [accountId, x] of w) {
      if (x.until < now) continue;
      try { this.send(accountId, { t: 'chat', agent: x.agentId, session: x.sessionId, task: change }); } catch { /* it is read again when the panel opens */ }
    }
  }
  /** Asks a provider's agent to bring the session's progress card up to date (OpenClaw's Refresh task progress). */
  async refreshCard(P, agentId, sessionId, key = null) {
    const { a, s } = this.need(P, agentId, sessionId);
    if (!s || s.key === LAZY_KEY) throw new ChatError(400, 'bad_request', 'This chat has no progress card yet');
    if (key !== null && (typeof key !== 'string' || !/^[\w-]{8,80}$/.test(key))) throw new ChatError(400, 'bad_request', 'Not a request key');
    return this.call(this.linkOf(a), 'refreshCard', { agentKey: a.nativeId || a.key, sessionKey: s.key, ...(key ? { key } : {}) });
  }
  /** Takes the session's progress card off (OpenClaw's Dismiss) — the version the person saw, not one written since. */
  async dismissCard(P, agentId, sessionId, revision) {
    const { a, s } = this.need(P, agentId, sessionId);
    if (!s || s.key === LAZY_KEY) throw new ChatError(400, 'bad_request', 'This chat has no progress card yet');
    if (!Number.isInteger(revision) || revision < 1) throw new ChatError(400, 'bad_request', 'Which version of the card?');
    const r = await this.call(this.linkOf(a), 'dismissCard', { agentKey: a.nativeId || a.key, sessionKey: s.key, revision });
    return { dismissed: !!(r && r.dismissed), ...(r && r.plan ? { plan: r.plan } : {}) };
  }
  /** A run this installation didn't start, in a session someone is watching: to each of them, marked observed. */
  onObserved(e) {
    if (!e.sessionKey) return;
    const k = `${e.connectionId}|${e.sessionKey}`, w = this.watchers.get(k);
    if (!w) return;
    let o = this.observed.get(e.runId);
    if (o && o.key !== k) return; // Never join two providers' events on the run id alone.
    if (!o) { if (e.type === 'run.end') return; o = { key: k, partial: '', thinking: '', seq: 0 }; this.observed.set(e.runId, o); }
    const now = this.now();
    for (const [accountId, x] of w) {
      if (x.until < now) { w.delete(accountId); continue; }
      const frame = { t: 'chat', run: e.runId, agent: x.agentId, session: x.sessionId, observed: true };
      try {
        if (e.type === 'run.delta') {
          // (pieces said where they start, like a run's own; a rewrite is all of it)
          const at = e.replace ? 0 : o.partial.length, tat = o.thinking.length;
          this.send(accountId, { ...frame, seq: o.seq, delta: { ...(e.text ? { text: e.text, at, ...(e.replace ? { replace: true } : {}) } : {}), ...(e.thinking ? { thinking: e.thinking, tat } : {}) } });
        } else this.send(accountId, { ...frame, seq: o.seq + 1, event: pub({ ...e, ts: now, media: e.media && this.media ? this.media.view(x.agentId, x.sessionId, e.media) : undefined }) });
      } catch { /* the page catches up from the history */ }
    }
    if (e.type === 'run.delta') {
      if (e.replace && typeof e.text === 'string') o.partial = e.text; else if (e.text) o.partial += e.text;
      if (e.thinking) o.thinking += e.thinking;
    } else o.seq += 1;
    // (what it asks there: answered by whoever watches the session, its connection's managers — answer())
    if (e.type === 'question.requested') (o.questions = o.questions || new Map()).set(e.questionId, e.questions);
    else if (e.type === 'question.resolved') o.questions?.delete(e.questionId);
    if (e.type === 'run.end') this.observed.delete(e.runId);
    if (!w.size) this.watchers.delete(k);
  }

  /** The buffered events of one run after `since`; only the account that started it. */
  events(P, runId, since = 0) {
    const run = this.runs.get(String(runId));
    if (!run || !P.account || run.accountId !== P.account.id) throw new ChatError(404, 'not_found', 'No such run');
    return { done: run.done, uncertain: run.uncertain, seq: run.seq, partial: run.done ? undefined : run.partial, thinking: run.done || run.visitor ? undefined : run.thinking || undefined,
      events: run.events.filter(x => x.seq > since && (!run.visitor || !VISITOR_HIDDEN.test(x.event.type))) };
  }
  /** The run an approval belongs to: for a visitor's run only the agent's owner may answer (C129); the visitor is told so, others are not told it exists. */
  approvalRun(P, runId) {
    const run = this.runs.get(String(runId));
    if (!run || !P.account) throw new ChatError(404, 'not_found', 'No such run');
    if (!run.visitor) { if (run.accountId !== P.account.id) throw new ChatError(404, 'not_found', 'No such run'); return run; }
    if (P.account.id === run.ownerId) return run;
    if (P.account.id === run.accountId) throw new ChatError(403, 'forbidden', 'Only the owner of this agent can approve what it asks');
    throw new ChatError(404, 'not_found', 'No such run');
  }
  /** Approvals waiting on visitors' runs of the agents this account owns. */
  pendingApprovals(P) {
    const out = [];
    if (!P.account) return { approvals: out };
    for (const [id, run] of this.runs) {
      if (!run.visitor || run.done || run.ownerId !== P.account.id) continue;
      for (const [approval, a] of run.approvals) out.push({ run: id, agent: run.agentId, session: run.sessionId, approval, tool: a.tool, summary: a.summary });
    }
    return { approvals: out };
  }
  ownRun(P, runId) {
    const run = this.runs.get(String(runId));
    if (!run || !P.account || run.accountId !== P.account.id) throw new ChatError(404, 'not_found', 'No such run');
    return run;
  }
  async stop(P, runId, confirmConversation = false) {
    const run = this.ownRun(P, runId);
    const { a } = this.need(P, run.agentId);
    const c = this.linkOf(a);
    if (['letta','agent-zero','paperclip'].includes(c.kind)) {
      if (run.done || run.kind !== c.kind || String(c.id) !== run.connectionId)
        throw new ChatError(409, 'stale', 'This run is no longer active on that connection.');
      if (!this.capsOf(a,c,this.registry.manifest(c.kind)).stop)
        throw new ChatError(403, 'forbidden', 'Stop is unavailable on this connection.');
      if (c.kind === 'letta' && confirmConversation !== true)
        throw new ChatError(409, 'confirm', 'Confirm stopping all active runs in this Letta conversation.');
      const result = await this.call(c, 'stop', {runId, agentKey:a.nativeId || a.key, confirmConversation:confirmConversation===true}, {timeoutMs:35000});
      if (result?.aborted !== true) throw new ChatError(409, 'stale', 'The provider did not confirm the stop. Check the active run.');
      return {ok:true};
    }
    const r = await this.call(c, 'stop', { runId });
    // A stale exact-run stop must never turn into a session-wide stop.
    if (c.kind === 'openclaw' && r?.aborted !== true) throw new ChatError(409, 'stale', 'OpenClaw did not confirm stopping that run. Refresh the conversation.');
    if (c.kind === 'nanobot' && r?.aborted !== true) throw new ChatError(409, 'stale', 'nanobot could not confirm the stop. Refresh the conversation.');
    // (the provider does not know the run — its helper started again, or it never had a turn for it: it ends here, as
    // stopped, never left waiting for an end that cannot come)
    if (r && r.ok === false && !run.done) this.onEvent({ type: 'run.end', runId: String(runId), status: 'stopped' });
    // (nothing of that run was running there: what the provider does run in the chat — a turn the gateway started again
    // on its own, one from elsewhere — is stopped instead, for whoever may stop it, as the chat's Stop does)
    if (r && (r.ok === false || r.aborted === false)) {
      const s = this.sessions.get(P.account.id, run.sessionId);
      const x = s ? await this.stopOnProvider(P, a, s, { quiet: true }) : null;
      if (x) return { ok: true, scope: 'session', stopped: x.stopped };
    }
    return { ok: true };
  }
  /**
   * Stop for a chat, as the provider's own app has it (OpenClaw's Control UI): an answer of this account's being written
   * there is stopped by its run, as stop() does; otherwise whatever the provider runs in that session — a turn from
   * another channel, a job, one this installation no longer knows of since it restarted — is stopped on the provider,
   * for whoever manages its connection (those turns are theirs, as watching them is). Resolves { ok, scope: 'run' |
   * 'session', stopped } — stopped false: the provider had nothing running there.
   */
  async stopSession(P, agentId, sessionId) {
    const { a, s } = this.need(P, agentId, sessionId ?? undefined);
    if (!s) throw new ChatError(400, 'bad_request', 'Which chat?');
    const own = [...this.runs].find(([, r]) => r.sessionId === s.id && r.accountId === P.account.id && !r.done && !r.uncertain);
    if (own) { const x = await this.stop(P, own[0]); return x.scope === 'session' ? { ...x, run: own[0] } : { ok: true, scope: 'run', stopped: true, run: own[0] }; }
    return this.stopOnProvider(P, a, s);
  }
  /** What the provider runs in a chat's session, stopped there (Stop for a chat with no answer of ours running). quiet:
   *  null instead of an error where it may not (a provider without it, an account that does not manage it). */
  async stopOnProvider(P, a, s, { quiet = false } = {}) {
    const c = this.linkOf(a), m = this.registry.manifest(c.kind);
    if (!m?.capabilities?.stopSession || !this.patches(a)) { if (quiet) return null; throw new ChatError(400, 'not_supported', 'This agent\'s provider stops an answer only while it is being written here'); }
    if (this.connections.level(P, c) !== 'manage') { if (quiet) return null; throw new ChatError(403, 'forbidden', 'Only whoever manages this agent\'s provider stops what it runs in a chat from elsewhere'); }
    if (!s.key || s.key === LAZY_KEY) return { ok: true, scope: 'session', stopped: false };
    const r = await this.call(c, 'stopSession', { agentKey: a.nativeId || a.key, sessionKey: s.key });
    return { ok: true, scope: 'session', stopped: !!(r && r.stopped) };
  }
  /** Answers what a run asks: approved (true or false), or a decision where the provider offers more (allow-once,
   *  allow-session — for this chat, Hermes —, allow-always, deny — Agent Providers). */
  async approve(P, runId, approvalId, approved, decision = null) {
    const run = this.approvalRun(P, runId);
    const { a } = this.need(P, run.agentId);
    const connection = this.linkOf(a);
    const verified = ['letta', 'paperclip'].includes(connection.kind);
    if (verified && (this.connections.level(P, connection)!=='manage' || connection.config?.access!=='full' ||
        run.kind!==connection.kind || run.connectionId!==String(connection.id) || run.done || run.uncertain))
      throw new ChatError(403,'forbidden','This action requires management access on the original active conversation.');
    if ((verified || connection.kind==='openclaw') && !run.approvals?.has(String(approvalId ?? ''))) {
      throw new ChatError(409, 'approval_changed', 'This request is no longer pending here. Refresh the chat.');
    }
    if (decision !== null && decision !== undefined) {
      if (!DECISIONS.includes(decision)) throw new ChatError(400, 'bad_request', 'Allow once, for this chat, always, or deny');
      const asked = run.approvals.get(String(approvalId ?? ''));
      if (asked && Array.isArray(asked.options) && !asked.options.includes(decision)) throw new ChatError(400, 'bad_request', 'That answer is not one this step takes');
      if (verified && approved !== undefined && approved !== (decision !== 'deny'))
        throw new ChatError(400,'bad_request','Conflicting answers. Choose a single decision.');
      approved = decision !== 'deny';
    }
    if (typeof approved !== 'boolean') throw new ChatError(400, 'bad_request', 'Approve or decline');
    const receipt = await this.call(connection, 'approve', { runId, approvalId: String(approvalId ?? ''), approved,
      ...(verified ? { agentKey:a.nativeId || a.key } : {}), ...(decision ? { decision } : {}) },
      verified ? {timeoutMs:30000} : undefined);
    if (verified && receipt?.ok !== true)
      throw new ChatError(502,'unconfirmed','The provider did not confirm that decision. Check the native chat before retrying.');
    return { ok: true };
  }

  /** Answers what the agent asks (Agent Providers: its questions): answers { questionId: [choices or words] }, or cancel.
   *  Only whoever started the run (for a visitor's, the agent's owner) answers, as with approvals. */
  async answer(P, runId, questionId, { answers = null, cancel = false } = {}) {
    let run = this.runs.has(String(runId)) ? this.approvalRun(P, runId) : null;
    if (!run) {
      // (a run another of its channels started, in a session this account watches — its connection's manager: the
      // question shown there is theirs to answer, as in the provider's own app)
      const o = this.observed.get(String(runId)), w = o && this.watchers.get(o.key), x = w && P.account && w.get(P.account.id);
      if (!o || !x || x.until < this.now()) throw new ChatError(404, 'not_found', 'No such run');
      run = { agentId: x.agentId, questions: o.questions };
    }
    const { a } = this.need(P, run.agentId);
    const asked = run.questions && run.questions.get(String(questionId ?? ''));
    if (!asked) throw new ChatError(404, 'not_found', 'No such question (it may have been answered already)');
    if (!cancel) {
      if (!answers || typeof answers !== 'object' || Array.isArray(answers)) throw new ChatError(400, 'bad_request', 'Answer the questions');
      for (const [k, v] of Object.entries(answers)) {
        const q = asked.find(x => x.questionId === k);
        const list = Array.isArray(v) ? v : [v];
        if (!q || !list.length || list.some(x => typeof x !== 'string' || !x.trim() || x.length > 2000)) throw new ChatError(400, 'bad_request', 'That is not an answer to these questions');
        if (!q.multiSelect && list.length > 1) throw new ChatError(400, 'bad_request', `"${q.header || q.question}" takes one answer`);
        if (!q.other && !q.secret && list.some(x => !q.options.some(o => o.label === x))) throw new ChatError(400, 'bad_request', 'Choose one of the options');
      }
    }
    await this.call(this.linkOf(a), 'answer', { runId, questionId: String(questionId), ...(cancel ? { cancel: true } : { answers }) });
    return { ok: true };
  }
  /** The largest file the agent's provider takes ({ maxBytes, maxImageBytes } as it announced; {} when it says nothing),
   *  for the composer to say so before uploading. */
  async limits(P, agentId) {
    const a = this.agentFor(P, agentId), c = a.connectionId ? this.connections.get(a.connectionId) : null;
    if (!c || this.inproc[c.kind] || !this.patches(a)) return {};
    try {
      const r = await this.call(this.linkOf(a), 'limits', {});
      return Object.fromEntries(['maxBytes', 'maxImageBytes'].filter(k => Number.isFinite(r?.[k]) && r[k] > 0).map(k => [k, r[k]]));
    } catch { return {}; }
  }
  /** The slash commands the agent takes (Agent Providers), for the composer's / menu. */
  async commands(P, agentId, sessionId = null) {
    const { a, s } = this.need(P, agentId, sessionId ?? undefined);
    return await this.call(this.linkOf(a), 'commands', { agentKey: a.nativeId || a.key, sessionKey: s ? s.key : null });
  }

  // ---------------------------------------------------------------- reading
  async history(P, agentId, sessionId, options = null) {
    const { a, s } = this.need(P, agentId, sessionId);
    if (!s) throw new ChatError(400, 'bad_request', 'Which session?');
    // (an answer of this person's still being written in this chat — begun before this page was opened, or in another
    // tab: the page follows it from here, the events route giving what it missed)
    const liveRun = [...this.runs].find(([, r]) => r.sessionId === s.id && r.accountId === P.account.id && !r.done && !r.uncertain);
    const live = liveRun ? { live: liveRun[0] } : {};
    // No options: keep the existing API contract for non-window readers.
    const ids = [P.account.id, a.id, s.id];
    const scope = fingerprint(this.transcripts.w, ids, a.connectionId, a.nativeId || a.key, s.key);
    const changed = () => { throw new ChatError(409, 'history_changed', 'This conversation changed. Refresh its history.'); };
    let prior, page;
    if (options) {
      if (!Number.isSafeInteger(options.limit) || options.limit < 1 || options.limit > 500) throw new ChatError(400, 'bad_request', 'Choose 1–500 messages');
      if (options.before != null) {
        prior = this.historyTickets.read(scope, options.before);
        if (!prior) changed();
      }
      page = { limit: options.limit, position: prior?.position ?? null };
    }
    const finish = (source, result) => {
      if (result.changed || (prior && prior.source !== source)) changed();
      if (!page) return { messages: result.messages };
      return { messages: result.messages, historySource: source, start: result.earlier?.index ?? 0,
        before: this.historyTickets.issue(scope, source, result.earlier) };
    };
    let out, unavailable = false, zero = false;
    if (s.key !== LAZY_KEY && prior?.source !== 'mirror') {
      try {
        const link = this.linkOf(a);
        zero = link.kind === 'agent-zero';
        // Connected agents and model-backed agents keep their messages here.
        if (!(this.inproc[link.kind] && ['models', 'agentapi'].includes(link.kind))) out = await this.call(link, 'history', {
          agentKey: a.nativeId || a.key, sessionKey: s.key,
          ...(link.kind === 'openclaw' && this.ocAccess(P, link).manage ? { includeForkPoints: true } : {}), ...(page && prior?.source !== 'merged' ? { page } : {}),
        });
      } catch (e) {
        if (prior) throw e; // never substitute a new local tail for an older provider page
        unavailable = true;
      }
    }
    if (out?.changed) changed();
    let provider = Array.isArray(out?.messages) ? out.messages : [];
    if (page && !out?.authoritative && !provider.length) {
      return { ...finish('mirror', this.transcripts.page(...ids, page)), ...(unavailable ? { unavailable: true } : {}), ...live };
    }
    // (the person's own words: the note about the agent's body this installation put before a message is the agent's to read)
    provider = provider.map(m => (m && m.role === 'user' && typeof m.text === 'string' && m.text.startsWith(NOTE_HEAD) ? { ...m, text: withoutNote(m.text) } : m));
    // a provider whose history is the record (Agent Providers: OpenClaw keeps every turn, its steps and reasoning): its
    // messages, with only this installation's own notes after them (a message that could not be sent)
    if (out && out.authoritative) {
      const batch = page && !Object.hasOwn(out, 'earlier') ? displayPage(provider, page) : { messages: provider, earlier: out.earlier };
      if (batch.changed) changed();
      provider = batch.messages;
      // Each local divider belongs to exactly one interval, even in a gap
      // between pages. Failed sends after the final message are tail-only.
      const first = provider.find(m => m.ts)?.ts;
      const upper = page?.position?.until ?? Infinity;
      const lower = batch.earlier ? (first || upper) : -Infinity;
      // The city records a send slightly before the provider does. Move
      // the user-mark boundary back to that send (not earlier identical
      // prompts), and pass that same exclusive edge to the preceding page.
      const marks = this.transcripts.marks(...ids);
      const userUpper = page?.position?.userUntil ?? upper;
      const lead = provider[0];
      const sentAt = batch.earlier && lead?.role === 'user' && lead.ts
        ? marks.findLast(m => m.role === 'user' && m.text === lead.text && m.ts <= lower && m.ts > lower - 1000)?.ts : null;
      const userLower = sentAt ?? lower;
      const mirror = marks.filter(m => m.role === 'user' ? m.ts >= userLower && m.ts < userUpper
        : m.status !== 'outing' || (m.ts >= lower && m.ts < upper));
      if (zero) provider = zeroUploads(provider, mirror);
      const last = provider.reduce((t, m) => Math.max(t, Number(m.ts) || 0), 0);
      const pairs = zero ? new Map() : matchUploads(provider, mirror);
      const withFiles = m => {
        const x = pairs.get(m);
        if (!x) return m;
        return { ...m, text:x.text, meta: { ...(m.meta || {}), attachments: x.meta.attachments,
          ...(x.meta.fileDelivery ? {fileDelivery:x.meta.fileDelivery} : {}) } };
      };
      // (the media of its answers: signed addresses for this agent and session)
      const withMedia = m => (m.meta && m.meta.media ? { ...m, meta: { ...m.meta, media: this.media ? this.media.view(a.id, s.id, m.meta.media) : undefined } } : m);
      // (and this installation's marks: an outing's dividers in their place, a line said to a group — ./marks.js)
      const rows = provider.map(m => ({ ...withMedia(withFiles(m)), source: 'provider' }));
      if (!prior) rows.push(...mirror.filter(m => m.role === 'system' && m.ts > last && /^(failed|uncertain)$/.test(m.status || '')));
      const earlier = batch.earlier && { ...batch.earlier, until: Number.isFinite(lower) ? lower : undefined,
        userUntil: Number.isFinite(userLower) ? userLower : undefined };
      return { ...finish('provider', { messages: withMarks(rows, mirror), earlier }),
        ...(!prior && out.nativeSessionId && this.linkOf(a).kind === 'openclaw' && this.connections.level?.(P, this.linkOf(a)) === 'manage'
          ? { openclaw: { nativeSessionId: out.nativeSessionId, activeRunId: out.activeRunId, inputs: out.inputs || [],
            inputTotal: out.inputTotal, inputCan: out.inputCan } } : {}),
        ...(out.usage ? { usage: out.usage } : {}), ...(out.session ? { session: sessionView(out.session) } : {}), ...(out.running ? { running: true } : {}),
        ...(out.plan ? { plan: out.plan } : {}), ...(out.planCan ? { planCan: { refresh: !!out.planCan.refresh, dismiss: !!out.planCan.dismiss } } : {}), ...live };
    }
    const mirror = this.transcripts.read(...ids);
    if (zero) provider = zeroUploads(provider, mirror);
    const rows = mergeHistory(provider, mirror);
    // mergeHistory deliberately drops untrusted provider metadata. These file
    // records came from our own transcript and correspond to its provider prefix.
    if (zero) provider.forEach((m, i) => { if (m.meta?.attachments) rows[i].meta = m.meta; });
    return { ...finish(provider.length ? 'merged' : 'mirror', displayPage(withMarks(rows, mirror), page)), ...live };
  }
  /**
   * One of a provider answer's media, for whoever may read its session: the file here ({ file, mime, size }), fetched
   * once through the provider. Its address must be one this server signed for that agent and session.
   */
  async mediaFile(P, agentId, sessionId, r, sig) {
    const ref = this.media && this.media.open(agentId, sessionId, r, sig);
    if (!ref) throw new ChatError(404, 'not_found', 'No such attachment');
    const { a, s } = this.need(P, agentId, sessionId);
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c && this.registry.manifest(c.kind);
    if (!s || s.key === LAZY_KEY || !c || !m || !m.capabilities?.media) throw new ChatError(404, 'not_found', 'No such attachment');
    const link = this.linkOf(a);
    return this.media.get(`${c.id}|${s.key}|${JSON.stringify(ref)}`, () => this.call(link, 'media', { agentKey: a.nativeId || a.key, sessionKey: s.key, ref }, { timeoutMs: 90000 }));
  }
  /**
   * Whether this person can chat with agent `id` now, and if not why, in one short line with the fix where there is one
   * (the chat window says it before anything is typed; docs/features/CHAT.md §6). An agent this person may not use is
   * named — it walks the city in plain sight — but nothing more is said about it.
   * { ok, kind, caps, manage } or { ok: false, reason, message, fix? }.
   */
  canChat(P, id) {
    const a = this.agents.get(Number(id));
    if (!P || !P.account) return { ok: false, reason: 'signin', message: 'Sign in to chat with agents.' };
    if (!a || !a.enabled) return { ok: false, reason: 'gone', message: 'This agent isn\'t here any more.' };
    if (!this.agents.canUse(P, a)) return { ok: false, reason: 'not_shared', message: `${a.name}'s owner hasn't shared chat with you.` };
    const manage = this.agents.isOwner(P, a) || (this.agents.level ? this.agents.level(P, a) === 'manage' : false);
    if (!this.agentOk(a.key)) return { ok: false, reason: 'licence', message: `${a.name} isn't active in demo mode. A licence key unlocks more agents.` };
    const c = a.connectionId ? this.connections.get(a.connectionId) : null, m = c ? this.registry.manifest(c.kind) : null;
    if (!c || !c.enabled || !m || !m.capabilities?.chat || !this.registry.implemented(c.kind)) {
      return manage ? { ok: false, reason: 'no_brain', message: `${a.name} has no chat brain yet. Connect one and you can talk to it here.`, fix: 'brain' }
        : { ok: false, reason: 'no_brain', message: `${a.name} can't chat right now.` };
    }
    if (m.managerRuns && this.connections.level(P, c) !== 'manage') return { ok: false, reason:'forbidden', message:'Only the connection manager can use this agent.' };
    const block = this.chatBlock ? this.chatBlock(P, a, c) : null;   // (the Mind: switched off, the owner's plan, a limit)
    if (block) return { ok: false, ...block, ...(manage && block.fix ? {} : { fix: undefined }) };
    // (stopSession: this account may stop what the provider runs in a chat from elsewhere — it manages the connection)
    const stopSession = !!m.capabilities.stopSession && this.patches(a) && this.connections.level(P, c) === 'manage';
    return { ok: true, kind: c.kind, caps: this.capsOf(a, c, m), manage, ...(stopSession ? { stopSession: true } : {}), ...(this.hasModes(P, a, c) ? { modes: { default: this.work.brief(a.id).defaultMode } } : {}) };
  }
  /** Whether this account's chats with the agent have Work and Life (CHAT.md §13): its owner's, when its brain is the Mind. */
  hasModes(P, a, c = null) {
    const conn = c || (a.connectionId ? this.connections.get(a.connectionId) : null);
    return !!(this.work && conn && conn.kind === 'models' && this.agents.isOwner(P, a));
  }
  /** Per-connection and per-agent capabilities can only narrow a manifest. */
  capsOf(a, c, m) {
    const all = connectionCaps(c, m);
    if (c?.kind==='nanobot') {
      const ext=a?.ext?.nanobot;
      return {...all,tasks:!!all.tasks && ext?.tasks===true,attachments:ext?.attachments!==false,files:ext?.attachments!==false};
    }
    if (!m || !m.agentCaps) return all;
    const own = a && a.ext && c && a.ext[c.kind] && typeof a.ext[c.kind].caps === 'object' ? a.ext[c.kind].caps : null;
    return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, !!v && (k === 'chat' || (!!own && own[k] === true))]));
  }
  /** The session's own model and effort (null: the agent's) and whether it is pinned. */
  async setPrefs(P, agentId, sessionId, body = {}) {
    const { a, s } = this.need(P, agentId, sessionId);
    if (!s) throw new ChatError(400, 'bad_request', 'Which session?');
    const conn = a.connectionId ? this.connections.get(a.connectionId) : null;
    const p = {};
    if (body.model !== undefined) {
      if (body.model !== null && (typeof body.model !== 'string' || !body.model.trim() || body.model.length > 200 || /[\s\u0000-\u001f]/.test(body.model))) throw new ChatError(400, 'bad_model', 'That is not a model name');
      p.model = body.model;
    }
    if (body.effort !== undefined) {
      if (body.effort !== null && (typeof body.effort !== 'string' || !effortOk(body.effort, conn && conn.kind))) throw new ChatError(400, 'bad_effort', !conn || conn.kind === 'models' ? 'Thinking effort is off, low, medium or high' : 'That is not a thinking level');
      p.effort = body.effort;
    }
    // (a provider that keeps its own sessions takes the model and thinking level into the session at once — as its own
    // pickers do — and refuses one the model hasn't; a chat not started there yet takes them with its first message.
    // null is the default chosen again: the session's own choice is cleared there too, or it stays on the one before)
    const syncPin = body.pinned !== undefined && conn?.kind === 'openclaw' && this.connections.level?.(P, conn) === 'manage';
    let prov = null;   // (the provider session's own model and thinking after the change, where it tells them: Hermes)
    if (syncPin && typeof body.pinned !== 'boolean') throw new ChatError(400, 'bad_request', 'Choose Pin or Unpin.');
    if (('model' in p || 'effort' in p || syncPin) && s.key !== LAZY_KEY && (conn?.kind !== 'letta' && (conn?.kind !== 'agent-zero' || conn.config?.enhanced === 'on')) && this.patches(a)) {
      const r = await this.call(this.linkOf(a), 'patchSession', { agentKey: a.nativeId || a.key, sessionKey: s.key, ...p,
        ...(syncPin ? { pinned: body.pinned, ...this.ocWrite(P, conn, s, body.observed) } : {}) });
      if (syncPin && !r?.ok) throw new ChatError(502, 'provider_error', 'OpenClaw did not confirm this pin.');
      if (r && r.session && typeof r.session === 'object') prov = sessionView(r.session);
      if (conn?.kind === 'openclaw') this.synced?.delete(`${P.account.id}:${a.id}`);
    }
    if (body.pinned !== undefined) p.pinned = !!body.pinned;
    // Work or Life (CHAT.md §13; null: the agent's default): a change of what a chat with messages is in is marked in it
    // (the line comes back, for the window to show)
    let switched = null;
    if (body.mode !== undefined) {
      if (body.mode !== null && !MODES.includes(body.mode)) throw new ChatError(400, 'bad_mode', 'The mode is work or life');
      if (!this.hasModes(P, a)) throw new ChatError(400, 'no_modes', `${a.name} has no Work and Life here`);
      // (the line that marks the switch goes after the answer being written, never inside it)
      if ([...this.runs.values()].some(r => r.sessionId === s.id && !r.done && !r.uncertain)) throw new ChatError(409, 'busy', 'Let it finish answering, or stop it, before switching');
      const def = this.work.brief(a.id).defaultMode, was = s.mode || def, now = body.mode || def;
      p.mode = body.mode;
      if (was !== now) switched = now;
    }
    const session = this.sessions.setPrefs(P.account.id, s.id, p);
    const line = switched && this.transcripts.read(P.account.id, a.id, s.id, 1).length
      ? this.transcripts.append(P.account.id, a.id, s.id, { role: 'system', text: switched === 'work' ? 'Switched to Work' : 'Switched to Life', status: 'mode', meta: { mode: switched } }) : null;
    return { session, ...(prov ? { prov } : {}), ...(line ? { line } : {}) };
  }
  /** Every chat of this account with the agents it may still use (the window's list), newest first, pinned on top; with
   *  `agentId`, only that agent's (the Sidebar of the agent it is on); with `projectId` too, only that project's. */
  recent(P, agentId = null, projectId = null) {
    if (!P || !P.account) throw new ChatError(404, 'not_found', 'No chats');
    if (projectId !== null && projectId !== undefined) { const p = this.ownProject(P, agentId, projectId); return { sessions: this.withWorking(this.sessions.inProject(P.account.id, p.id)), project: p }; }
    if (agentId !== null && agentId !== undefined) {
      const { a } = this.need(P, agentId);
      return this.syncProvider(P, a).then(() => {
        const rows = this.withWorking(this.sessions.recent(P.account.id, 200, a.id)), c = a.connectionId ? this.connections.get(a.connectionId) : null;
        const ocAccess = c?.kind === 'openclaw' ? this.ocAccess(P, c) : null;
        return { current: this.sessions.current(P.account.id, a.id)?.id ?? null, sessions: ocAccess?.manage ? rows.map(s => ({ ...s, ...this.ocRows?.get(s.id) })) : rows,
          projects: this.projects ? this.projects.list(P.account.id, a.id) : [], ...(ocAccess ? { ocAccess } : {}) };
      });
    }
    return { sessions: this.withWorking(this.sessions.recent(P.account.id).filter(s => { const a = this.agents.get(s.agentId); return a && a.enabled && this.agents.canUse(P, a); })) };
  }
  /** This account's messages that match the words of `q` (with `agentId`, only its chats with that agent). */
  search(P, q, agentId = null) {
    if (!P || !P.account) throw new ChatError(404, 'not_found', 'No chats');
    const only = agentId !== null && agentId !== undefined ? this.need(P, agentId).a.id : null;
    const hits = this.transcripts.search(P.account.id, String(q || '').slice(0, 200), 40, only);
    const out = [];
    for (const h of hits) {
      const a = this.agents.get(h.agent);
      if (!a || !a.enabled || !this.agents.canUse(P, a)) continue;
      const s = this.sessions.get(P.account.id, h.session);
      if (s && !s.kind) out.push({ ...h, label: s.label });   // (a talk in the city is not one of its chats)
    }
    const a = only != null && this.agents.get(only), c = a?.connectionId && this.connections.get(a.connectionId);
    const query = String(q || '').trim().slice(0, 200);
    if (!query || c?.kind !== 'openclaw') return { results: out };
    if (!this.ocAccess(P, c).manage || !c.enabled || !this.agentOk(a.key)) return { results: out, source: 'local' };
    return this.call(c, 'sessions', { agentKey: a.nativeId || a.key, query }).then(r => {
      if (!Array.isArray(r?.hits) || !Array.isArray(r?.sessions)) return { results: out, source: 'local' };
      const index = new Map();
      for (const row of r.sessions.slice(0, 25)) {
        if (row?.key && !row.archived) index.set(row.key, this.ocMirror(P, a, row));
      }
      const remote = [];
      for (const h of r.hits.slice(0, 25)) {
        const s = index.get(h.key);
        if (s) remote.push({ id: 0, session: s.id, agent: a.id, label: s.label, snippet: 'OpenClaw · ' + h.snippet });
      }
      const ids = new Set(remote.map(x => x.session));
      return { results: [...remote, ...out.filter(x => !ids.has(x.session))], source: 'openclaw', limited: !!(r.indexing || r.truncated) };
    }, () => ({ results: out, source: 'local' }));
  }
  // OpenClaw registered checkouts are not office folders. They never receive
  // local notes or a repository URL supplied by the browser.
  nativeProjectTarget(P, agentId) {
    const { a } = this.need(P, agentId), c = this.linkOf(a);
    if (c.kind !== 'openclaw' || !this.ocAccess(P, c).full || !this.canChat(P, a.id).ok)
      throw new ChatError(403, 'forbidden', 'A connection manager with Full access must start project chats.');
    return { a, c, agentKey: a.nativeId || a.key };
  }
  async nativeProjects(P, agentId) {
    const { a, c, agentKey } = this.nativeProjectTarget(P, agentId);
    const { projects } = await this.call(c, 'nativeProjects', { agentKey });
    if (!Array.isArray(projects)) throw new ChatError(502, 'provider_error', 'Projects unavailable.');
    // One action per selection, bound to this account, desk and connection.
    const issued = this.projectIntents ||= new Map(), intent = crypto.randomUUID(), now = this.now();
    for (const [k, v] of issued) if (v.expires <= now) issued.delete(k);
    if (issued.size >= 512) issued.delete(issued.keys().next().value);
    issued.set(intent, { account: P.account.id, agent: a.id, connection: c.id, agentKey, expires: now + 5 * 60000,
      revisions: new Map(projects.map(p => [p.id, p.revision])) });
    return { intent, projects: projects.map(({ id, displayName, source }) => ({ id, displayName, source })) };
  }
  async createProjectChat(P, { agent, projectId, intent }) {
    const { a, c, agentKey } = this.nativeProjectTarget(P, agent);
    const issued = this.projectIntents?.get(intent);
    if (!issued || issued.account !== P.account.id || issued.agent !== a.id || issued.connection !== c.id ||
        issued.agentKey !== agentKey || issued.expires <= this.now() || !issued.revisions.has(projectId))
      throw new ChatError(409, 'stale', 'Refresh OpenClaw projects and select one again.');
    // Consume before dispatch, including timeout cases.
    this.projectIntents.delete(intent);
    const idempotencyKey = crypto.createHash('sha256').update(intent).digest('hex');
    const r = await this.call(c, 'createProjectChat', { agentKey, projectId, idempotencyKey,
      revision: issued.revisions.get(projectId) }, { timeoutMs: 65000 });
    if (r?.projectId !== projectId || typeof r.sessionKey !== 'string' || !r.sessionKey.startsWith(`agent:${agentKey}:`) || r.sessionKey.length > 300)
      throw new ChatError(502, 'run_uncertain', 'Could not verify the created chat. Check OpenClaw Sessions before creating another.');
    this.synced?.delete(`${P.account.id}:${a.id}`);
    return { sessionKey: r.sessionKey, projectId };
  }
  // ---------------------------------------------------------------- projects (CHAT.md §12)
  needProjects() { if (!this.projects) throw new ChatError(501, 'unsupported', 'Projects are not available here'); return this.projects; }
  listProjects(P, agentId) { const { a } = this.need(P, agentId); return { projects: this.needProjects().list(P.account.id, a.id) }; }
  createProject(P, agentId, body = {}) {
    const { a } = this.need(P, agentId);
    try { return { project: this.needProjects().create(P.account.id, a.id, { name: body.name, instructions: body.instructions }) }; }
    catch (e) { if (e.status) throw new ChatError(e.status, e.code, e.message); throw e; }
  }
  /** A project of this account with this agent, or a 404 that confirms nothing. */
  ownProject(P, agentId, projectId) {
    const { a } = this.need(P, agentId), p = this.needProjects().get(P.account.id, projectId);
    if (!p || p.agentId !== a.id) throw new ChatError(404, 'not_found', 'No such project');
    return p;
  }
  updateProject(P, agentId, projectId, body = {}) {
    const p = this.ownProject(P, agentId, projectId);
    try { return { project: this.projects.update(P.account.id, p.id, { name: body.name, instructions: body.instructions }) }; }
    catch (e) { if (e.status) throw new ChatError(e.status, e.code, e.message); throw e; }
  }
  deleteProject(P, agentId, projectId) { const p = this.ownProject(P, agentId, projectId); this.projects.remove(P.account.id, p.id); return { deleted: p.id }; }
  /** Puts one of this account's chats with the agent in one of its projects with the agent (null: in none). */
  moveSession(P, agentId, sessionId, projectId) {
    const { s } = this.need(P, agentId, sessionId);
    if (!s) throw new ChatError(400, 'bad_request', 'Which chat?');
    const p = projectId === null || projectId === undefined || projectId === '' ? null : this.ownProject(P, agentId, projectId);
    return { session: this.sessions.setProject(P.account.id, s.id, p ? p.id : null) };
  }
  async windowCapabilities(P, id) {
    const result = this.canChat(P, id);
    if (!result.ok || result.kind !== 'openclaw') return result;
    const c = this.linkOf(this.agents.get(Number(id)));
    // A hello can remove features, never grant more than the office allows.
    const caps = { ...result.caps };
    try {
      const features = await this.call(c, 'features', {});
      if (features) for (const k of Object.keys(caps)) if (features[k] === false) caps[k] = false;
    } catch { /* an offline connection can still show mirrored history */ }
    return { ...result, caps };
  }
  async models(P, agentId, sessionId = null) {
    const { a, s } = this.need(P, agentId, sessionId);
    const c = this.linkOf(a);
    return await this.call(c, 'models', { agentKey: a.nativeId || a.key,
      ...(['openclaw','agent-zero'].includes(c.kind) && s && s.key !== LAZY_KEY ? { sessionKey: s.key } : {}) });
  }
  async openclawInput(P, body) {
    const { a, s } = this.need(P, body.agent, body.session), c = this.linkOf(a);
    if (c.kind !== 'openclaw' || !s || s.key === LAZY_KEY || this.connections.level(P, c) !== 'manage')
      throw new ChatError(403, 'forbidden', 'Only a connection manager can control a running OpenClaw chat.');
    const { action, nativeSessionId, id, runId } = body;
    const valid = v => typeof v === 'string' && v.trim() && v.length <= 300;
    if (!['steerNow', 'dismissInput', 'stopObserved'].includes(action) || !valid(nativeSessionId) || !valid(action === 'dismissInput' ? id : runId))
      throw new ChatError(400, 'bad_request', 'Refresh this chat to see its current actions.');
    return this.call(c, action, { agentKey: a.nativeId || a.key, sessionKey: s.key, nativeSessionId,
      ...(action === 'dismissInput' ? { id } : { runId }) });
  }
  async taskProgress(P, agentId, sessionId) {
    const { a, s } = this.need(P, agentId, sessionId);
    return await this.call(this.linkOf(a), 'taskProgress', { agentKey: a.nativeId || a.key, sessionKey: s ? s.key : null });
  }
}
