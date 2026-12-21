// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// The chat over one Hermes connection (docs/features/agent-providers.md §9), inside the provider helper.
// - A chat's session is a Hermes stored session (its id is the session key here). Hermes runs a turn in a *live* session
//   of its backend process: made with session.create (a new chat: Desktop source 'gui' on an authority, for the agent's
//   profile) or attached with session.resume (an existing one; it also brings this connection that session's events),
//   again after every reconnect. Events name the live id; this keeps which stored session each is.
// - A run is one message: prompt.submit. Hermes answers it at once (streaming), after the turn in progress (queued:
//   its turn comes with a later message.start), or takes it into that turn (steered, redirected: its own run ends empty,
//   the running turn answers it) — as its busy_input_mode says, or queued when the person asked for "after this answer".
// - Hermes' requests to the client in a session with a run of ours (approvals, its clarify questions, masked prompts)
//   become that run's approvals and questions; the person's answer is the response to that request (or, if the socket
//   that brought it is gone, Hermes' approval.respond / request.answer).
import { extendsPreview } from '../../chat/reply-text.js';
import { displayPage } from '../../chat/scrollback.js';
import { pageMessages } from '../../chat/history-pages.js';
import { nativeBytes, fileEcho } from '../file-drop.js';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { adopt, control, createParams, mutate, respond, submit } from './session-wire.js';
import { RunTranslator, approvalOf, questionsOf, answerFor, DECISION_TO_CHOICE, historyOf, modelsOf, sessionOf, commandsOf, parseModelRef, stepsOf, modelRef } from './translate.js';
import { nativeCall, nativeResult, sideOf, controlOf } from './native.js';

export const LAZY = '@new';
export const SOURCE = 'myvirtualworld';
const DOWN_GRACE_MS = 120000;        // a run whose connection is down this long is ended as interrupted
// Hermes' live transcript of a session (session.history: the whole session, every time — megabytes for a long one) is read
// only to show a turn its store keeps hidden; read once per change of the stored record, kept a short while, one read at a
// time per session, a few sessions and a bounded size kept.
const TRANSCRIPT_TTL_MS = 2 * 60 * 1000, TRANSCRIPT_KEEP = 16, TRANSCRIPT_MAX_CHARS = 4 * 1024 * 1024;
const SESSIONS_MAX = 100;   // Hermes' /api/sessions takes at most 100 at a time (it refuses more: 422)
const FOREIGN_QUIET_MS = 600000;     // another client's turn with nothing new this long is let go
const ASKS = new Set(['approval', 'clarify', 'secret', 'sudo']);
// (My Virtual World) the steps of a turn going on that start following it midway, for the office floor (not its end or
// its bookkeeping: a late usage or title after a turn's end is no new turn)
const MIDWAY = new Set(['message.delta', 'message.interim', 'reasoning.delta', 'thinking.delta', 'tool.start', 'tool.generating']);
const TURN_EVENTS = new Set(['message.start', 'message.delta', 'message.interim', 'message.complete', 'reasoning.delta', 'reasoning.available', 'thinking.delta',
  'tool.start', 'tool.generating', 'tool.complete', 'status.update', 'todo.updated', 'moa.reference', 'error',
  // (as its Desktop: the session named or renamed as it goes, and its usage — while a turn of ours is there)
  'session.title', 'session.usage']);
const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
const IMAGE = /^image\/(png|jpe?g|gif|webp|bmp)$/i;

/** Hermes' session info (and, where it has none, the stored row: its model, the provider it was billed to) as the page gets
 *  it: the picker's id where the provider is known, the model and provider by Hermes' own names, the level ("none" off) and
 *  the level its route sends where Hermes said. */
function infoView(i, row) {
  const name = i.model || (row && row.model ? String(row.model) : ''), provider = i.model ? (i.provider || '') : (row && row.billing_provider ? String(row.billing_provider) : '');
  return { model: name ? (provider ? modelRef(provider, name) : name) : null, modelName: name || null, provider: provider || null,
    effort: i.effort ? i.effort : null, effortWire: i.effort && i.wire ? i.wire : null };
}
export class LinkChat {
  /** @param {import('./link.js').HermesLink} link  @param {{ emit: (e: object) => void, kind: string }} o */
  constructor(link, { emit, kind }) {
    this.link = link; this.emit = emit; this.kind = kind;
    this.live = new Map();       // stored key → { sid, profile, gen }: the live session this connection has for it
    this.byLive = new Map();     // live id → stored key
    this.runs = new Map();       // our run id → { key, profile, base, tr, started, approvals, questions, followup, ended }
    this.turns = new Map();      // stored key → [run ids], in the order Hermes answers them
    this.asks = new Map();       // Hermes' request id → { runId, method, params, gen, sid }
    this.prefs = new Map();      // stored key → { model, effort } last applied
    this.todos = new Map();      // stored key → the latest todo list (the progress card)
    this.watched = new Map();    // stored key → { agentKey, agent, until }: sessions a page has open
    this.foreign = new Map();    // stored key → { tr, at, runId }: a turn there that isn't ours (another client)
    this.renamed = new Map();    // a stored key → the id Hermes continued it under (a compaction rotated it)
    this.usage = new Map();      // stored key → { used, size }: its context use, as its latest turn reported it
    this.downTimer = null; this.seq = 0;
    this.infos = new Map();            // stored key → { provider, model, effort, wire }: Hermes' live session info, last told
    this.transcripts = new Map();      // stored key → { mark, at, sid, gsid, live, chars }: its live transcript, last read
    this.transcriptReads = new Map();  // stored key → { mark, promise }: the read under way
  }

  // ---------------------------------------------------------------- live sessions
  /** The live session for a stored one on this connection (attached once per socket: session.resume). */
  async liveFor(key, profile) {
    await this.link.whenConnected?.();
    const l = this.link, have = this.live.get(key);
    if (have && have.gen === l.gen) {
      if (have.profile !== profile) throw fail('bad_request', 'This chat belongs to another Hermes profile.');
      return have.sid;
    }
    const r = await this.resume(key, profile);
    if (!r || !r.session_id) throw fail('provider_error', 'Hermes did not open the session');
    this.bind(key, String(r.session_id), profile, r);
    if (r.info && typeof r.info === 'object') this.noteInfo(key, r.info);
    if (r.todo_state && Array.isArray(r.todo_state.todos)) this.todos.set(key, { steps: stepsOf(r.todo_state.todos), revision: r.todo_state.revision });
    return String(r.session_id);
  }
  resume(key, profile) {
    const l = this.link;
    return l.request('session.resume', { session_id: this.renamed.get(key) || key, profile,
      ...(!l.canonical ? { lazy: true } : {}), omit_messages: true }, { gen: l.gen });
  }
  async create(profile, model, effort) {
    const l = this.link;
    const c = await l.request('session.create', createParams(l.canonical, SOURCE, profile, model ? parseModelRef(model) : null, effort), { gen: l.gen });
    if (!c?.session_id || !c.stored_session_id) throw fail('provider_error', 'Hermes did not make the session');
    const key = String(c.stored_session_id), sid = String(c.session_id);
    this.bind(key, sid, profile, c);
    if (c.info && typeof c.info === 'object') this.noteInfo(key, c.info);
    this.prefs.set(key, { model: model || null, effort: effort || null });
    return { key, sid };
  }
  bind(key, sid, profile, snapshot = {}) {
    const old = this.live.get(key);
    if (old && old.profile !== profile) throw fail('bad_request', 'This chat belongs to another Hermes profile.');
    if (old) this.byLive.delete(old.sid);
    const live = { sid, profile, gen: this.link.gen };
    if (this.link.canonical) {
      adopt(live, snapshot);
      live.epoch = snapshot.replay_epoch;
      live.promptFloor = snapshot.last_sequence;
      this.notePending(key, live, snapshot.pending);
      if (old?.epoch !== live.epoch) this.link.forget?.(sid);
    }
    this.live.set(key, live);
    this.byLive.set(sid, key);
  }

  // ---------------------------------------------------------------- the connection's own life
  /** Connected again: open runs are reattached to their sessions; one that ended meanwhile is finished from the history. */
  onReady() {
    clearTimeout(this.downTimer); this.downTimer = null;
    for (const key of new Set([...this.runs.values()].filter(r => !r.ended).map(r => r.key))) this.reattach(key).catch(() => {});
    for (const [key, w] of this.watched) if (!this.turns.get(key)?.length) this.liveFor(key, w.profile).catch(() => {});
  }
  onDown() {
    // (Hermes' requests on the lost socket can no longer be answered there: Hermes' own request.answer takes them)
    if (this.downTimer || ![...this.runs.values()].some(r => !r.ended)) return;
    this.downTimer = setTimeout(() => {
      this.downTimer = null;
      for (const [, r] of this.runs) if (!r.ended) r.tr.end('interrupted', { error: 'The connection to Hermes was lost' });
    }, DOWN_GRACE_MS);
    this.downTimer.unref?.();
  }
  /** The connection is closed for good (Reconnect, switched off, removed, the helper stopping): every answer still
   *  being written here ends now, with why — never left waiting. */
  close(why) {
    clearTimeout(this.downTimer); this.downTimer = null;
    this.transcripts?.clear(); this.transcriptReads?.clear(); this.infos?.clear();
    for (const [, r] of this.runs) if (!r.ended) r.tr.end('interrupted', { error: why });
    for (const [key, o] of this.foreign) { o.tr.end('interrupted', { error: why }); this.foreign.delete(key); }
  }
  async reattach(key) {
    const runs = (this.turns.get(key) || []).map(id => this.runs.get(id)).filter(Boolean);
    if (!runs.length) return;
    const profile = runs[0].profile;
    // (as Hermes' own client: the session attached again — its live events wait —, then every event missed while the
    // socket was down fetched again and delivered in order, then the waiting ones: nothing lost, nothing twice)
    const oldSid = this.live.get(key)?.sid, canReplay = this.link.canReplay(oldSid);
    if (canReplay) this.link.holdFor(oldSid);
    let r;
    try { r = await this.resume(key, profile); }
    catch (e) { if (canReplay) this.link.release(oldSid); throw e; }
    if (r && r.session_id) this.bind(key, String(r.session_id), profile, r);
    const live = this.live.get(key);
    if (this.link.canonical && r) {
      // The snapshot, not a historical request frame, decides what is still waiting.
      const open = Array.isArray(r.prompts) ? r.prompts : [];
      for (const [id, ask] of this.asks) {
        if (ask.promptId && runs.some(x => x.id === ask.runId) &&
            !open.some(q => q.prompt_id === ask.promptId && q.execution_generation === ask.generation && q.kind === ask.method))
          this.cancelled(id);
      }
      if (r.info) this.noteInfo(key, r.info);
      for (const q of open) this.prompt(key, q.kind, q, live.active);
    }
    let rp = null;
    if (canReplay) {
      if (r && String(r.session_id) === String(oldSid) && this.link.canReplay(oldSid))
        rp = await this.link.replay(oldSid, { profile, replayEpoch: live.epoch });
      else this.link.release(oldSid);
    }
    if (r && (r.running || r.prompts?.length || (this.link.canonical && r.pending?.some?.(a =>
        a.status === 'queued' && runs.some(x => x.admission === a.admission_id))))) {
      // (still answering: its questions still open are asked again)
      const open = new Map([...(Array.isArray(r.open_requests) ? r.open_requests : []), ...(rp && rp.open ? rp.open : [])].filter(q => q && q.id).map(q => [String(q.id), q]));
      for (const q of open.values()) this.onRequest({ id: q.id, method: q.method, params: q.params || {} }, { replay: true });
      return;
    }
    // (the replay brought its end: nothing more to do)
    if (!runs.some(x => !x.ended)) return;
    // ended while the connection was down: its answer is in the history — what Hermes stored after this message (its
    // own row), never an earlier answer; none there: Hermes stopped before it answered (a restart)
    const head = runs.find(x => x.started) || runs[0];
    const raw = await this.link.rest('GET', `/api/sessions/${encodeURIComponent(this.renamed.get(key) || key)}/messages`, { query: { profile } }).catch(() => null);
    const rows = (raw && Array.isArray(raw.messages) ? raw.messages : []).filter(m => Number.isFinite(head.userRow) ? Number(m.id) > head.userRow : false);
    const ans = historyOf(rows).filter(m => m.role === 'assistant').pop();
    if (ans && (ans.text || (ans.meta && ans.meta.media))) head.tr.feed({ type: 'message.complete', payload: { text: ans.text, status: 'complete' } });
    else head.tr.end('interrupted', { error: 'Hermes stopped before it answered (it restarted, or the turn was cut off)' });
    for (const x of runs) if (x !== head && !x.ended) x.tr.end('interrupted', { error: 'Hermes restarted before this message was answered' });
  }

  // ---------------------------------------------------------------- events
  /** Hermes' session info for a chat (session.info, session.resume's info): the model and provider the session runs on,
   *  its thinking level ("" its default, "none" off) and the level its route actually sends (reasoning_effort_wire — "ultra"
   *  sends "max" on most routes), as its Desktop shows them. Only what Hermes said is kept; a field it left out stays. */
  noteInfo(key, p) {
    if (!key || !p || typeof p !== 'object') return;
    const infos = this.infos || (this.infos = new Map());
    const was = infos.get(key) || {}, s = v => typeof v === 'string' ? v.slice(0, 200) : undefined;
    const next = { provider: s(p.provider) ?? was.provider, model: s(p.model) ?? was.model,
      effort: s(p.reasoning_effort) ?? was.effort, wire: s(p.reasoning_effort_wire) ?? was.wire };
    // (a new level not yet stamped by Hermes: its old wire level no longer applies)
    if (s(p.reasoning_effort) !== undefined && s(p.reasoning_effort_wire) === undefined && next.effort !== was.effort) next.wire = undefined;
    infos.delete(key); infos.set(key, next);
    if (infos.size > 500) infos.delete(infos.keys().next().value);
    // (a chat open on it follows at once, as Hermes' Desktop does: the model, the level, the level its route sends)
    if (['provider', 'model', 'effort', 'wire'].some(k => next[k] !== was[k])) {
      try { this.emit({ kind: this.kind, connectionId: this.link.connectionId, sessionKey: key, type: 'session.native', ev: { op: 'info', ...infoView(next, null) } }); } catch { /* the bus refused it */ }
    }
  }
  // A burst of queued messages can become ONE turn. Only the owner's claim
  // identifies which submissions actually ran together. A resumed snapshot can
  // also restore a start that happened while this viewer was disconnected.
  notePending(key, live, pending) {
    if (!Array.isArray(pending)) return;
    const started = pending.filter(a => a?.status === 'started' && !a.steering && a.execution_generation === live.generation);
    live.active = started[0]?.admission_id;
    if (!live.active) return;
    for (const id of this.turns.get(key) || []) {
      const run = this.runs.get(id);
      if (!run?.admission || !started.some(a => a.admission_id === run.admission)) continue;
      run.batch = live.active;
      if (run.admission === live.active) run.started = true;
    }
  }
  onEvent(evt) {
    const p = evt.payload || {};
    const key = this.byLive.get(String(evt.session_id || ''));
    if (key && this.link.canonical) {
      const live = this.live.get(key);
      if (!live || live.gen !== this.link.gen || (evt.profile && evt.profile !== live.profile)) return;
      // A receipt and its first events can share a WebSocket read. Correlate them
      // *after* submit resolves, before presenting a card or finishing a run.
      if (evt.admission_id) {
        const runs = (this.turns.get(key) || []).map(id => this.runs.get(id));
        const waiting = runs.find(r => r?.early);
        if (waiting && !runs.some(r => r?.admission === evt.admission_id)) {
          if (waiting.early.length >= 256 || (waiting.earlyBytes += JSON.stringify(evt).length) > 4194304)
            waiting.overflow = true;
          else waiting.early.push(evt);
          return;
        }
      }
      const session = evt.type === 'session.info' || evt.type === 'session.updated';
      if (session && p.session_id && p.session_id !== live.sid) return;
      const generation = evt.execution_generation ?? p.execution_generation;
      const old = live.generation;
      if (!adopt(live, p, generation, session)) return;
      if (old !== live.generation) {
        for (const [id, a] of this.asks) if (a.promptId && a.sid === live.sid && a.generation !== live.generation) this.cancelled(id);
      }
      if (evt.type === 'message.start') live.active = evt.admission_id;
      if (evt.type === 'session.info') this.notePending(key, live, p.pending);
      if (evt.type === 'approval.request' || evt.type === 'clarify.request') {
        if (!(evt.seq <= live.promptFloor)) this.prompt(key, evt.type.split('.')[0], p, evt.admission_id || live.active);
        return;
      }
      if (evt.type === 'approval.settled' || evt.type === 'clarify.settled') {
        for (const [id, a] of this.asks) if (a.promptId && a.sid === live.sid && a.promptId === p.prompt_id &&
            a.method + '.settled' === evt.type && a.generation === generation) {
          // Hermes may broadcast settlement before answering our RPC. Only its receipt says who answered.
          if (a.sending) a.settled = true; else this.cancelled(id);
        }
        return;
      }
    }
    if (evt.type === 'session.info' && p.stored_session_id) {
      // (a compaction continues the conversation under a new stored id: the chat keeps its own, Hermes' is followed)
      if (key && p.stored_session_id !== key && p.stored_session_id !== this.renamed.get(key)) this.renamed.set(key, String(p.stored_session_id));
    }
    if (evt.type === 'request.cancel') { this.cancelled(String(p.id || ''), p.reason); return; }
    if (evt.type === 'approval.cancelled') { for (const id of Array.isArray(p.request_ids) ? p.request_ids : []) this.cancelled(String(id), p.reason, true); return; }
    if (!key) return;
    if (evt.type === 'session.info') this.noteInfo(key, p);
    // (a side question or a background task the chat started, answered: the session's, whatever turn runs)
    const side = sideOf(evt);
    if (side) { try { this.emit({ kind: this.kind, connectionId: this.link.connectionId, sessionKey: key, type: 'session.native', ev: side }); } catch { /* the bus refused it */ } return; }
    // (its goal, loop or heartbeat changed — set, a turn counted, paused, done: the status stack follows)
    if (evt.type === 'session.control.update') { try { this.emit({ kind: this.kind, connectionId: this.link.connectionId, sessionKey: key, type: 'session.native', ev: { op: 'control', control: controlOf(p.control) } }); } catch { /* the bus refused it */ } return; }
    if (evt.type === 'todo.updated') this.todos.set(key, { steps: stepsOf(p.todos), revision: p.revision });
    if (!TURN_EVENTS.has(evt.type) && evt.type !== 'session.info') return;
    const admission = this.link.canonical && (evt.admission_id || p.admission_id);
    if (admission && evt.type === 'message.complete') {
      for (const id of this.turns.get(key) || []) {
        const other = this.runs.get(id);
        if (other?.batch === admission && other.admission !== admission) {
          other.tr.ended = true;
          this.finish(other, { type: 'run.end', status: p.status === 'error' ? 'error' : p.status === 'interrupted' ? 'stopped' : 'ok',
            text: '', steered: true });
        }
      }
    }
    const r = this.current(key, evt.type === 'message.start', admission);
    if (r) { r.tr.feed(evt); return; }
    if (evt.type !== 'session.info') this.observe(key, evt);
  }
  /** The run Hermes' turn in a session belongs to: the one answering, or — a turn beginning — the next one waiting. */
  current(key, starting, admission) {
    const list = this.turns.get(key) || [];
    for (const id of list) {
      const r = this.runs.get(id);
      if (!r || r.ended || (admission && r.admission && admission !== r.admission)) continue;
      if (r.started) return r;
      if (starting) { r.started = true; return r; }
      return null;
    }
    return null;
  }
  /** A turn in a session a page has open that isn't ours (Hermes Desktop or its dashboard answering there): shown to
   *  whoever watches, like ours, under its own run id. */
  observe(key, evt) {
    const w = this.watched.get(key);
    if (!w) return;
    if (w.until < Date.now()) { this.unwatch({ sessionKey: key }); return; }
    let o = this.foreign.get(key);
    const now = Date.now();
    if (o && now - o.at > FOREIGN_QUIET_MS) { o.tr.end('error', { error: 'Lost track of this turn' }); this.foreign.delete(key); o = null; }
    if (!o) {
      // (only a turn's beginning starts following it — or, for the office floor, which starts watching a session when it is
      // already working (agent.activity), any step of the turn going on but its end)
      if (evt.type !== 'message.start' && !(w.midway && MIDWAY.has(evt.type))) return;
      const runId = `h${Date.now().toString(36)}${(++this.seq).toString(36)}`;
      const base = { kind: this.kind, connectionId: this.link.connectionId, agentKey: String(w.agent || w.agentKey), sessionKey: key, runId };
      o = { at: now, runId, tr: new RunTranslator({ emit: e => { try { this.emit({ ...base, ...e }); } catch { /* the bus refused one */ } if (e.type === 'run.end') this.foreign.delete(key); } }) };
      this.foreign.set(key, o);
      this.emit({ ...base, type: 'run.start', outside: true });
      this.inputOf(base, w.profile);
    }
    o.at = now;
    o.tr.feed(evt);
  }
  /** Canonical approvals and single questions are events, not server RPCs. Use a local card id
   *  so even equal remote prompt ids cannot collide with an RPC or another session's prompt. */
  prompt(key, method, p, admission) {
    const live = this.live.get(key);
    if (!live || !['approval', 'clarify'].includes(method) || typeof p.prompt_id !== 'string' || !p.prompt_id ||
        !Number.isSafeInteger(p.execution_generation) || p.execution_generation !== live.generation) return;
    const run = this.current(key, false, admission);
    if (!run || (admission && run.admission !== admission)) return;
    for (const a of this.asks.values()) {
      if (a.runId === run.id && a.sid === live.sid && a.promptId === p.prompt_id && a.method === method && a.generation === live.generation) {
        a.gen = live.gen;
        return;
      }
    }
    const id = randomUUID();
    const params = { ...p, session_id: live.sid, request_id: id };
    if (method === 'clarify') params.questions = [{ qid: id, question: p.question, choices: p.choices, multi_select: p.multi_select }];
    this.onRequest({ id, method, params }, { promptId: p.prompt_id, generation: live.generation, owner: run });
  }
  /** A request from Hermes to this client. Returns undefined (answered later, by the person), or null (not answered
   *  here: Hermes is told so at once) — only in a session where we have a run; in another one it is left to Hermes' other
   *  clients. */
  onRequest(rq, { replay = false, promptId, generation, owner } = {}) {
    const p = rq.params || {};
    const key = this.byLive.get(String(p.session_id || ''));
    const r = key ? owner || this.current(key, false) || (this.turns.get(key) || []).map(id => this.runs.get(id)).find(x => x && !x.ended) : null;
    if (!r) return key && !ASKS.has(rq.method) ? null : undefined;
    if (!ASKS.has(rq.method)) return null;
    const id = String(rq.id);
    const prior = this.asks.get(id);
    if (prior && (!replay || prior.runId !== r.id || prior.method !== rq.method || prior.promptId)) return undefined;
    this.asks.set(id, { runId: r.id, method: rq.method, params: p, promptId, generation, gen: this.link.gen, sid: String(p.session_id || '') });
    if (rq.method === 'approval') {
      const a = approvalOf(rq);
      r.approvals.set(a.approvalId, id);
      if (!r.shown.has(a.approvalId)) { r.shown.add(a.approvalId); r.tr.status('Waiting for your approval'); this.out(r, a); }
    } else {
      const questions = questionsOf(rq);
      if (!questions.length) { this.asks.delete(id); return null; }
      r.questions.add(id);
      if (!r.shown.has(id)) {
        r.shown.add(id); r.tr.status('Waiting for your answer');
        // (the Hermes view: what the request says beyond its questions — the command a sudo password is for, the
        // variable a secret goes into — drawn as Hermes Desktop's dialogs draw them)
        this.out(r, { type: 'native', ev: { op: 'ask', id, kind: rq.method, ...(p.command ? { command: String(p.command) } : {}), ...(p.env_var ? { env: String(p.env_var) } : {}),
          ...(p.prompt ? { prompt: String(p.prompt) } : {}), ...(p.description ? { desc: String(p.description) } : {}) } });
        this.out(r, { type: 'question.requested', questionId: id, questions });
      }
    }
    return undefined;
  }
  /** Hermes withdrew one of its requests (answered elsewhere, timed out, the turn stopped). */
  cancelled(id, reason, approval = false) {
    let ask = this.asks.get(id), approvalId = id;
    if (!ask && approval) {
      // (approval.cancelled names Hermes' approval ids, not its request ids)
      for (const [rid, a] of this.asks) if (a.method === 'approval' && String(a.params.request_id || '') === id) { ask = a; approvalId = id; this.asks.delete(rid); break; }
    } else this.asks.delete(id);
    if (!ask) return;
    const r = this.runs.get(ask.runId);
    if (!r || r.ended) return;
    r.tr.lastPhase = null;
    if (ask.method === 'approval') {
      const aid = String(ask.params.request_id || approvalId);
      r.approvals.delete(aid);
      this.out(r, { type: 'approval.resolved', approvalId: aid, approved: false, decision: 'cancelled' });
    } else { r.questions.delete(id); this.out(r, { type: 'question.resolved', questionId: id, status: /time/i.test(String(reason || '')) ? 'expired' : 'cancelled' }); }
  }
  out(r, e) { try { this.emit({ ...r.base, ...e }); } catch { /* the bus refused one event */ } }

  // ---------------------------------------------------------------- what the chat asks
  /**
   * Sends the person's message as a turn of the agent's session (a new chat: a new Hermes session for the agent's profile).
   * p: { runId, agent, agentKey (the Hermes profile), sessionKey, input, attachments [{ name, mime, size, path }], model,
   * effort, queue }. Resolves { runId, sessionKey } once Hermes has the message.
   */
  async run(p) {
    const l = this.link;
    await l.whenConnected();
    const profile = String(p.agentKey || '');
    if (!profile) throw fail('bad_request', 'Which agent?');
    let key = p.sessionKey && p.sessionKey !== LAZY ? String(p.sessionKey) : null, sid;
    if (!key) {
      if (p.rewind != null) throw fail('bad_request', 'Nothing to edit yet.');
      ({ key, sid } = await this.create(profile, p.model, p.effort));
    } else {
      sid = await this.liveFor(key, profile);
      await this.prefsFor(key, sid, profile, p.model, p.effort);
    }
    const runId = String(p.runId);
    const base = { kind: this.kind, connectionId: l.connectionId, agentKey: String(p.agent || profile), sessionKey: key, runId };
    const busy = (this.turns.get(key) || []).some(id => { const x = this.runs.get(id); return x && !x.ended; }) || this.foreign.has(key);
    const live = this.live.get(key);
    if (p.rewind != null && (busy || !Number.isSafeInteger(p.rewind) || p.rewind < 0 || (l.canonical && !p.rewind)))
      throw fail('bad_request', 'Wait for the turn to finish and the message to be saved before editing.');
    const r = { id: runId, key, profile, base, started: false, ended: false, followup: busy, approvals: new Map(), questions: new Set(), shown: new Set(), tr: null };
    r.tr = new RunTranslator({ emit: e => this.fromRun(r, e) });
    this.runs.set(runId, r);
    const list = this.turns.get(key) || [];
    list.push(runId); this.turns.set(key, list);
    // (the note about the agent's body in the city — server/senses/ — before the person's words; never with a slash command
    //  or a skill's expanded instructions, which Hermes reads as they are)
    const words = String(p.input || ''), note = typeof p.note === 'string' && !/^\s*[/[]/.test(words) ? p.note.slice(0, 4000) : '';
    let text = note ? `${note}\n\n${words}` : words;
    const counts={native:0,shared:0};
    let echo;
    try {
      text = await this.files(sid, profile, p.attachments || [], text,counts);
      // (Hermes Desktop's Enter while a turn runs: redirect it — the turn stops at a safe point and goes on with these
      // words, recorded as the person's message after what it wrote so far. Hermes queues it for the next turn while the
      // turn is still being built; one it can't redirect goes as an ordinary message, queued for the next turn.)
      let sent = null;
      if (busy && p.queue === 'redirect' && !(p.attachments || []).length && text.trim()) {
        if (l.canonical) {
          sent = await l.request('session.redirect', { ...control(l, live), text }, { gen: live.gen });
          if (!['queued', 'redirected', 'rejected'].includes(sent?.status) || (sent.status === 'rejected' && sent.delivered !== false))
            throw fail('run_uncertain', 'Hermes could not confirm the redirect. Check the conversation before trying again.');
          // A latched correction belongs to this turn, not a separate queued admission.
          if (sent.status === 'queued') sent = { ...sent, status: 'steered' };
        } else {
          sent = await l.request('session.redirect', { session_id: sid, profile, text }, { gen: live.gen })
            .catch(e => (e.rpcCode === 4010 ? { status: 'rejected' } : Promise.reject(e)));
        }
        if (sent && sent.status === 'rejected') sent = null;
      }
      if (!sent) {
        if (l.canonical) { r.early = []; r.earlyBytes = 0; }
        sent = await submit(l, live, { session_id: sid, profile, text, ...(busy && p.queue ? { queued: true } : {}) }, p.rewind);
        if (r.overflow) throw fail('run_uncertain', 'Hermes started sending too much before confirming. Check the conversation before trying again.');
      }
      const st = sent && sent.status;
      if (l.canonical && sent?.admission_id) r.admission = sent.admission_id;
      if (counts.native+counts.shared) {
        if (st === 'rejected') throw fail('attachment_refused','Hermes rejected this message.');
        if (!['queued','steered','redirected','streaming','started','ok','accepted'].includes(st) && !Number.isFinite(sent?.user_row_id))
          throw fail('run_uncertain','Hermes did not confirm this message. Check the conversation before sending again.');
        echo=fileEcho(text);
      }
      if (sent && Number.isFinite(sent.user_row_id)) r.userRow = sent.user_row_id;
      if (st === 'steered' || st === 'redirected') {
        // (redirected: what the turn wrote so far is a section of its own — the person's words come after it, the rest
        // of the turn after them)
        const cur = st === 'redirected' ? list.map(id => this.runs.get(id)).find(x => x && x !== r && x.started && !x.ended) : null;
        if (cur) { if (cur.tr.text) { cur.tr.segments.push(cur.tr.text); cur.tr.text = ''; } cur.tr.seg = null; }
        // (taken into the turn in progress, which answers it: this message's own run ends with nothing of its own)
        this.emit({ ...base, type: 'run.start', ...(p.input ? { input: String(p.input) } : {}) });
        r.tr.ended = true;
        this.finish(r, { type: 'run.end', status: 'ok', text: '', steered: true });
        return { runId, sessionKey: key };
      }
      // (queued behind another message of ours still waiting: Hermes merges text-only messages into that one waiting
      // turn — one answer for both — so this one is taken into it, as a steered one is; a message with pictures waits
      // for a turn of its own)
      const pictures = (p.attachments || []).some(f => IMAGE.test(f.mime || ''));
      const waiting = !l.canonical && st === 'queued' && !pictures && list.some(id => { const x = this.runs.get(id); return x && x !== r && !x.ended && !x.started && !x.pictures; });
      if (waiting) {
        this.emit({ ...base, type: 'run.start', ...(p.input ? { input: String(p.input) } : {}) });
        r.tr.ended = true;
        this.finish(r, { type: 'run.end', status: 'ok', text: '', steered: true });
        return { runId, sessionKey: key };
      }
      r.pictures = pictures;
      if (st !== 'queued' && !busy) r.started = true;
    } catch (e) { this.drop(r); throw e; }
    this.emit({ ...base, type: 'run.start', ...(p.input ? { input: String(p.input) } : {}) });
    const early = r.early;
    delete r.early;
    if (early) for (const event of early) this.onEvent(event);
    return { runId, sessionKey: key, ...(!r.started ? {queued:true} : counts.native+counts.shared ? {fileDelivery:counts,fileEcho:echo} : {}) };
  }
  fromRun(r, e) {
    if (e.type === 'run.end') { this.finish(r, e); return; }
    if (e.type === 'usage.update') this.usage.set(r.key, { used: e.used ?? null, size: e.size ?? null });
    this.out(r, e);
  }
  finish(r, e) {
    if (r.ended && !e.steered) return;
    r.ended = true;
    this.out(r, e);
    this.drop(r);
  }
  drop(r) {
    for (const [id, a] of this.asks) if (a.runId === r.id) this.asks.delete(id);
    this.runs.delete(r.id);
    const list = (this.turns.get(r.key) || []).filter(id => id !== r.id);
    if (list.length) this.turns.set(r.key, list); else this.turns.delete(r.key);
  }
  /** The chat's model and thinking level as the session's own on Hermes — for that chat only (`--session`), as Hermes
   *  Desktop sets a secondary chat's — never the profile's default. A chat that names none leaves the session's. */
  async prefsFor(key, sid, profile, model, effort) {
    const last = this.prefs.get(key) || {};
    const live = this.live.get(key);
    if (this.link.canonical) {
      if (model && model !== last.model) {
        const m = parseModelRef(model);
        await mutate(this.link, live, 'model', { model: m.model, ...(m.provider ? { provider: m.provider } : {}) });
      }
      if (effort && effort !== last.effort) await mutate(this.link, live, 'reasoning', { effort: String(effort) });
    } else if (model && model !== last.model) {
      const m = parseModelRef(model);
      const r = await this.link.request('config.set', { session_id: sid, profile, key: 'model', value: `${m.model}${m.provider ? ` --provider ${m.provider}` : ''} --session` });
      if (r && r.confirm_required) throw fail('confirm_required', String(r.confirm_message || 'Hermes asks to confirm this model (it is expensive); choose it in Hermes first').slice(0, 300));
    }
    if (!this.link.canonical && effort && effort !== last.effort) await this.link.request('config.set', { session_id: sid, profile, key: 'reasoning', value: String(effort) });
    this.prefs.set(key, { model: model || last.model || null, effort: effort || last.effort || null });
  }
  /** The person's files, as Hermes takes them from a remote client: pictures queued for the turn (image.attach_bytes),
   *  any other file staged into the session's workspace (file.attach), its @file: reference added to the message. */
  async files(sid, profile, list, text,counts={}) {
    const frame=256*1048576, oversized=list.filter(f=>f.size>frame);
    if (oversized.length) throw fail('too_large', 'These files exceed the direct attachment limit. Your originals remain in MVW. No message was sent.');
    const refs = [];
    counts.shared = 0;
    counts.native = list.length;
    for (const f of list) {
      const buf = await nativeBytes(f,frame);
      if (IMAGE.test(f.mime || '')) {
        const r = await this.link.request('image.attach_bytes', { session_id: sid, profile, content_base64: buf.toString('base64'), filename: f.name, ext: path.extname(f.name || '').replace('.', '') || undefined }, { timeoutMs: 60000 });
        if (r?.attached !== true) throw fail('attachment_refused', 'Hermes did not accept the picture.');
      } else {
        const r = await this.link.request('file.attach', { session_id: sid, profile, name: f.name, data_url: `data:${f.mime || 'application/octet-stream'};base64,${buf.toString('base64')}` }, { timeoutMs: 120000 });
        if (!r || r.attached === false) throw fail('attachment_refused', `Hermes did not take ${f.name}`);
        if (typeof r.ref_text!=='string' || !r.ref_text.trim()) throw fail('attachment_refused','Hermes did not return a file reference. No turn was sent.');
        refs.push(r.ref_text);
      }
    }
    return refs.length ? `${text}${text ? '\n\n' : ''}${refs.join('\n')}` : text;
  }
  async stop({ runId }) {
    const r = this.runs.get(String(runId));
    if (!r) return { ok: false };
    const live = this.live.get(r.key);
    if (!live) return { ok: false };
    if (this.link.canonical && r.admission && (!r.started || (live.active && live.active !== r.admission))) {
      // Cancel exactly this queued admission, never interrupt the unrelated turn ahead of it.
      const result = await this.link.request('prompt.cancel', { session_id: live.sid, profile: r.profile, admission_id: r.admission }, { gen: live.gen });
      if (result?.ref?.session_id !== live.sid || result.admission_id !== r.admission) throw fail('run_uncertain', 'Hermes did not confirm Stop.');
      if (!r.ended && result.status === 'terminal') r.tr.end('stopped');
      return { ok: true };
    }
    await this.link.request('session.interrupt', this.link.canonical ? control(this.link, live) :
      { session_id: live.sid, profile: r.profile }, { gen: live.gen });
    // (a message still waiting its turn: Hermes keeps it queued — it is ended here, and the interrupt answers the running one)
    if (!r.started) r.tr.end('stopped');
    return { ok: true };
  }
  /** Answers an approval: allow once, for this chat, always, or deny. */
  async approve({ runId, approvalId, approved, decision }) {
    const r = this.runs.get(String(runId));
    const rqId = r && r.approvals.get(String(approvalId));
    const ask = rqId && this.asks.get(rqId);
    if (!r || !ask || ask.runId !== r.id || ask.method !== 'approval' || ask.settled) throw fail('not_found', 'That approval is no longer waiting');
    const d = Object.hasOwn(DECISION_TO_CHOICE, decision) ? decision : approved ? 'allow-once' : 'deny';
    const choice = DECISION_TO_CHOICE[d];
    if (ask.promptId) {
      if (!Array.isArray(ask.params.choices) || !ask.params.choices.includes(choice)) throw fail('bad_request', 'Hermes did not offer that choice.');
      try { await respond(this.link, this.live.get(r.key), ask, { choice }); }
      catch (e) { if (ask.settled) this.cancelled(rqId); throw e; }
    } else if (!this.link.respond(rqId, { choice }, ask.gen)) {
      const live = this.live.get(r.key);
      if (this.link.canonical) throw fail('not_connected', 'Reopen this Hermes chat to check its pending approvals.');
      await this.link.request('approval.respond', { session_id: live ? live.sid : ask.sid, profile: r.profile, choice, request_id: String(ask.params.request_id || '') }, { gen: this.link.gen });
    }
    this.asks.delete(rqId); r.approvals.delete(String(approvalId)); r.tr.lastPhase = null;
    this.out(r, { type: 'approval.resolved', approvalId: String(approvalId), approved: d !== 'deny', decision: d });
    return { ok: true, decision: d };
  }
  /** Answers the agent's questions (clarify: { qid: [choices or words] }; a masked prompt: { value }), or cancels them. */
  async answer({ runId, questionId, answers, cancel }) {
    const id = String(questionId || '');
    const ask = this.asks.get(id), r = this.runs.get(String(runId));
    if (!ask || !r || ask.runId !== r.id || !r.questions.has(id)) throw fail('not_found', 'That question is no longer waiting');
    const result = answerFor({ method: ask.method }, answers, cancel);
    if (ask.promptId) {
      try { await respond(this.link, this.live.get(r.key), ask, { answer: result.answers?.[id] || '' }); }
      catch (e) { if (ask.settled) this.cancelled(id); throw e; }
    } else if (!this.link.respond(id, result, ask.gen)) await this.link.request('request.answer', { id, result, profile: r.profile });
    this.asks.delete(id); r.questions.delete(id); r.tr.lastPhase = null;
    const secret = ask.method !== 'clarify';
    const shown = !cancel && !secret ? Object.fromEntries(Object.entries(answers || {}).map(([k, v]) => [k, Array.isArray(v) ? v : [v]])) : undefined;
    this.out(r, { type: 'question.resolved', questionId: id, status: cancel ? 'cancelled' : 'answered', ...(shown ? { answers: shown } : {}) });
    return { ok: true };
  }
  /** Hermes' live transcript of a session — its assistant rows only — for this mark of its stored record (null: always read
   *  afresh). Kept while the record is unchanged (a short while); one read at a time per session and mark. */
  async transcript(key, profile, mark) {
    // (made on first use too: a chat built without the constructor — a subclass, a test double — keeps working)
    const kept = this.transcripts || (this.transcripts = new Map()), reads = this.transcriptReads || (this.transcriptReads = new Map());
    const have = mark !== null && kept.get(key);
    if (have && have.mark === mark && Date.now() - have.at < TRANSCRIPT_TTL_MS) { kept.delete(key); kept.set(key, have); return have; }
    const busy = reads.get(key);
    if (busy && busy.mark === mark) return busy.promise;
    const promise = (async () => {
      const sid = await this.liveFor(key, profile);
      const g = await this.link.request('session.history', { session_id: sid, profile }, { timeoutMs: 20000 });
      const live = (g && Array.isArray(g.messages) ? g.messages : []).filter(x => x && x.role === 'assistant' && Number.isFinite(x.row_id) && x.text);
      const chars = live.reduce((n, x) => n + String(x.text).length + String(x.reasoning || '').length, 0);
      const got = { mark, at: Date.now(), sid, gsid: g && g.session_id ? String(g.session_id) : null, live, chars };
      if (mark !== null && chars <= TRANSCRIPT_MAX_CHARS) {
        kept.delete(key); kept.set(key, got);
        let total = 0;
        for (const [, x] of kept) total += x.chars;
        for (const [k, x] of kept) { if (kept.size <= TRANSCRIPT_KEEP && total <= TRANSCRIPT_MAX_CHARS) break; kept.delete(k); total -= x.chars; }
      }
      return got;
    })();
    const entry = { mark, promise };
    reads.set(key, entry);
    try { return await promise; } finally { if (reads.get(key) === entry) reads.delete(key); }
  }
  /** The session's own model and thinking as the chat window shows them: from Hermes' live session info (its provider and
   *  model, level and the level its route sends) where this connection has it, else from its stored row (the model, the
   *  provider it was billed to). `model` is the picker's id (provider:model) where the provider is known; `modelName` and
   *  `provider` let the page find the picker's row by Hermes' own names for it (slug, display name, aliases). */
  sessionInfo(key, row) {
    const i = (this.infos && this.infos.get(key)) || {};
    if (!row && !i.model) return null;
    return infoView(i, row);
  }
  /** The session's history as the chat window draws it (Hermes' stored messages: its record), with its context use, model
   *  and the agent's todo list. */
  async history({ agentKey, sessionKey, historyPage, page }) {
    if (!sessionKey || sessionKey === LAZY) return { messages: [], authoritative: true };
    const profile = String(agentKey || '');
    let id = this.renamed.get(sessionKey) || sessionKey;
    const read = x => Promise.all([this.link.rest('GET', `/api/sessions/${encodeURIComponent(x)}/messages`, { query: { profile } }),
      this.link.rest('GET', `/api/sessions/${encodeURIComponent(x)}`, { query: { profile } }).catch(() => null)]);
    let h, row;
    try { [h, row] = await read(id); }
    catch (e) {
      // (the id Hermes continued it under is not there: the chat's own)
      if (e.code !== 'not_found' || id === sessionKey) throw e;
      this.renamed.delete(sessionKey); id = sessionKey; [h, row] = await read(id);
    }
    const s = row && (row.session || row);
    const running = (this.turns.get(sessionKey) || []).some(x => this.runs.get(x) && !this.runs.get(x).ended) || this.foreign.has(sessionKey);
    // (a turn stopped or redirected part-way: Hermes' store keeps its row hidden and empty; what it wrote is in Hermes'
    // live transcript — session.history, which its Desktop reads — fetched only then)
    // (also when the store ends on the person's message: a turn just stopped may not be stored yet — its live transcript
    // has it; an answer there that the store doesn't have yet is taken, in its place by row)
    let visible = null, rows = h && Array.isArray(h.messages) ? h.messages : [];
    const shown = rows.filter(m => m && m.active !== 0 && m.display_kind !== 'hidden' && (m.role === 'user' || m.role === 'assistant'));
    const needsRows = rows.some(m => m && m.role === 'assistant' && m.display_kind === 'hidden' && !String(m.content || '').trim()) ||
      (shown.length && shown.at(-1).role === 'user' && !running);
    const capped = shown.some(m => m.role === 'assistant' && m.truncated === true && Number.isSafeInteger(m.id));
    if (needsRows || capped) {
      try {
        // (the stored record as read now: the same record, the same transcript — never kept while a turn runs or the record
        //  ends on the person's message, when the transcript can have an answer the store does not have yet)
        const mark = running || shown.at(-1)?.role === 'user' ? null : JSON.stringify([id, rows.length, rows.length ? rows.at(-1)?.id ?? null : null, s?.transcript_revision ?? null, s?.message_count ?? null]);
        const t = await this.transcript(sessionKey, profile, mark);
        const sid = t.sid, live = t.live;
        visible = new Map(live.map(x => [x.row_id, x]));
        // A flagged stored preview can use the same session's live row. Never
        // infer identity from order or import extra rows just to repair text.
        if (capped && (!t.gsid || t.gsid === sid) && (this.renamed.get(sessionKey) || sessionKey) === id) {
          rows = rows.map(m => {
            if (m?.role !== 'assistant' || m.truncated !== true || m.active === 0 || m.display_kind === 'hidden') return m;
            const v = visible.get(m.id);
            if (v?.truncated || typeof v?.text !== 'string' || typeof m.content !== 'string' || !extendsPreview(m.content, v.text)) return m;
            return { ...m, content: v.text, truncated: false };
          });
        }
        if (needsRows) {
          const ids = new Set(rows.map(m => Number(m.id)));
          const extra = live.filter(x => !ids.has(x.row_id)).map(x => ({ id: x.row_id, role: 'assistant', content: x.text, reasoning: x.reasoning || null, timestamp: x.timestamp, active: 1 }));
          if (extra.length) rows = [...rows, ...extra].sort((a, b) => Number(a.id) - Number(b.id));
        }
      } catch { /* the stored messages still show */ }
    }
    const used = this.usage.get(sessionKey) || null;
    const todo = this.todos.get(sessionKey);
    const messages = historyOf(rows, { visible });
    return { ...(page && !historyPage ? displayPage(messages, page) : pageMessages(messages, historyPage)), authoritative: true, ...(used ? { usage: used } : {}),
      session: this.sessionInfo(sessionKey, s), running,
      ...(todo && todo.steps.length ? { plan: { steps: todo.steps, markdown: '', ...(Number.isInteger(todo.revision) ? { revision: todo.revision } : {}) } } : {}),
      planCan: { refresh: false, dismiss: false } };
  }
  /** The slash commands this agent takes, for the composer's / menu. */
  async commands({ agentKey, sessionKey }) {
    const live = sessionKey && sessionKey !== LAZY ? this.live.get(sessionKey) : null;
    const r = await this.link.request('commands.catalog', { profile: String(agentKey || ''), ...(live && live.gen === this.link.gen ? { session_id: live.sid } : {}) });
    return { commands: commandsOf(r) };
  }
  /**
   * One of Hermes' own calls for the chat's view (native.js: its slash commands, its completions, its side questions), on
   * the chat's session — a new chat's made on Hermes first, as its Desktop makes one for a command typed into a new chat.
   * Resolves { result (rebuilt), sessionKey (the chat's on Hermes, when it has one) }.
   */
  async native({ agentKey, sessionKey, method, params, model = null, effort = null }) {
    const c = nativeCall(method, params);
    if (!c) throw fail('bad_request', 'Hermes does not take that here');
    const l = this.link;
    await l.whenConnected();
    const profile = String(agentKey || '');
    if (!profile) throw fail('bad_request', 'Which agent?');
    let key = sessionKey && sessionKey !== LAZY ? String(sessionKey) : null, sid = null;
    // (only a chat with its session on Hermes has this: none yet — nothing to ask)
    if (c.session === 'have' && !key) return { result: nativeResult(c.method, {}) };
    if (c.session === 'need' && !key) {
      ({ key, sid } = await this.create(profile, model, effort));
    } else if (c.session !== 'none' && key) sid = await this.liveFor(key, profile);
    const live = sid ? this.live.get(key) : null;
    let r;
    if (l.canonical && c.method === 'session.title') r = await mutate(l, live, 'rename', { title: c.params.title });
    else if (l.canonical && c.method === 'session.compress') r = await mutate(l, live, 'compress',
      c.params.focus_topic ? { focus: c.params.focus_topic } : {}, c.timeoutMs);
    else if (l.canonical && c.method === 'config.set' && c.params.key === 'reasoning' && c.params.scope !== 'global' &&
        ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'].includes(c.params.value)) {
      const change = await mutate(l, live, 'reasoning', { effort: c.params.value });
      r = { ...change, ok: true, value: change.effort };
    } else {
      const params = l.canonical && c.method === 'session.interrupt' ? control(l, live) : { ...c.params, ...(sid ? { session_id: sid } : {}), profile };
      r = await l.request(c.method, params, { timeoutMs: c.timeoutMs, gen: l.gen });
    }
    const result = nativeResult(c.method, r);
    // (compressed: the context it uses now is the meter's)
    if (c.method === 'session.compress' && key && result.usage) this.usage.set(key, { used: result.usage.used ?? null, size: result.usage.size ?? null });
    return { result, ...(key ? { sessionKey: key } : {}) };
  }
  async models({ agentKey, sessionKey }) {
    const live = sessionKey && sessionKey !== LAZY ? this.live.get(sessionKey) : null;
    const r = await this.link.request('model.options', { profile: String(agentKey || ''), ...(live && live.gen === this.link.gen ? { session_id: live.sid } : {}) }, { timeoutMs: 45000 });
    return modelsOf(r, { version: this.link.info && this.link.info.version });
  }
  /** The agent's stored sessions on Hermes, newest first — from every channel (its Desktop, Telegram…), not its scheduled
   *  jobs' — for whoever manages the provider. */
  async sessions({ agentKey, limit = 100 }) {
    const r = await this.link.rest('GET', '/api/sessions', { query: { profile: String(agentKey || ''), limit: Math.max(1, Math.min(SESSIONS_MAX, Number(limit) || SESSIONS_MAX)) } });
    const rows = (r && Array.isArray(r.sessions) ? r.sessions : []).filter(s => s && s.id && s.source !== 'cron' && !s.parent_session_id && !s.hidden && !s.archived);
    return { sessions: rows.map(sessionOf) };
  }
  async patchSession({ agentKey, sessionKey, model, effort, label }) {
    if (!sessionKey || sessionKey === LAZY) return { ok: false };
    const profile = String(agentKey || '');
    if (label !== undefined) await this.link.rest('PATCH', `/api/sessions/${encodeURIComponent(this.renamed.get(sessionKey) || sessionKey)}`, { query: { profile }, body: { title: label || '' } });
    // (a default chosen again, null, is not set here: Hermes' session keeps what it has)
    if (model || effort) {
      const sid = await this.liveFor(sessionKey, profile);
      await this.prefsFor(sessionKey, sid, profile, model || null, effort || null);
      // (Hermes tells the session's info before it answers a change — its model, the level and the level its route sends:
      //  the page shows them at once, as its Desktop does)
      return { ok: true, session: this.sessionInfo(sessionKey, null) };
    }
    return { ok: true };
  }
  /** A new session copied from this one up to `count` entries of Hermes' record (Hermes Desktop's "Branch in new chat";
   *  Hermes names it from its lineage). Resolves { sessionKey, title }. */
  async branch({ agentKey, sessionKey, count }) {
    if (!sessionKey || sessionKey === LAZY) throw fail('bad_request', 'Nothing to branch yet');
    const profile = String(agentKey || '');
    const sid = await this.liveFor(sessionKey, profile);
    // (a count: up to an answer; none: the whole chat — session.branch_whole, as its Desktop's chat menu)
    const r = await this.link.request(count ? 'session.branch' : 'session.branch_whole', { session_id: sid, profile, ...(count ? { count: Number(count) } : {}) }, { timeoutMs: 30000 });
    if (!r || !r.stored_session_id) throw fail('provider_error', 'Hermes did not make the branch');
    // (the branch's live session is Hermes' own until a message goes there: closed here, taken up again when needed)
    if (r.session_id) this.link.request('session.close', { session_id: String(r.session_id), profile }).catch(() => {});
    return { sessionKey: String(r.stored_session_id), title: r.title ? String(r.title) : '' };
  }
  /** Archives a session on Hermes (session.archive: kept, out of its lists). */
  async archive({ agentKey, sessionKey }) {
    if (!sessionKey || sessionKey === LAZY) throw fail('bad_request', 'Nothing to archive yet');
    const r = await this.link.request('session.archive', { session_key: this.renamed.get(sessionKey) || sessionKey, archived: true, profile: String(agentKey || '') });
    return { archived: !!(r && r.archived !== false) };
  }
  async deleteSession({ agentKey, sessionKey }) {
    if (!sessionKey || sessionKey === LAZY) return { ok: true };
    const profile = String(agentKey || '');
    const live = this.live.get(sessionKey);
    // (Hermes refuses to delete a session that is live in its process: it is closed first)
    if (live && live.gen === this.link.gen) { await this.link.request('session.close', { session_id: live.sid, profile }).catch(() => {}); this.byLive.delete(live.sid); }
    if (live) this.link.forget?.(live.sid);
    this.live.delete(sessionKey);
    await this.link.rest('DELETE', `/api/sessions/${encodeURIComponent(this.renamed.get(sessionKey) || sessionKey)}`, { query: { profile } });
    this.prefs.delete(sessionKey); this.todos.delete(sessionKey); this.renamed.delete(sessionKey);
    return { ok: true };
  }
  /** A page has a session open: its live activity is followed for it (Hermes sends a resumed session's events to every
   *  client attached to it) — a lease, renewed while it stays open. */
  async watch({ agentKey, agent, sessionKey, ms = 150000, midway = false }) {
    if (!sessionKey || sessionKey === LAZY) return { ok: false };
    const profile = String(agentKey || '');
    // (several watch it — pages, the office floor (midway): the longest lease holds)
    const was = this.watched.get(sessionKey);
    this.watched.set(sessionKey, { agentKey: profile, agent: String(agent || profile), profile, until: Math.max(was ? was.until : 0, Date.now() + Math.min(600000, ms)),
      midway: !!(midway || (was && was.midway)) });
    try { await this.liveFor(sessionKey, profile); } catch (e) { this.watched.delete(sessionKey); throw e; }
    return { ok: true };
  }
  unwatch({ sessionKey }) { this.watched.delete(sessionKey); return { ok: true }; }
  /** (My Virtual World) the person's message that started a turn of another client (the floor's chat bubbles show it):
   *  the session's last message from the person, from its stored messages, once. */
  inputOf(base, profile) {
    this.link.rest('GET', `/api/sessions/${encodeURIComponent(this.renamed.get(base.sessionKey) || base.sessionKey)}/messages`, { query: { profile } }).then(raw => {
      const said = historyOf(raw && Array.isArray(raw.messages) ? raw.messages.slice(-12) : []).reverse().find(m => m && m.role === 'user' && m.text);
      if (said) this.emit({ ...base, type: 'run.input', text: said.text });
    }).catch(() => {});
  }
}
