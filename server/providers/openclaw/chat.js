// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// The chat over one OpenClaw connection (docs/features/agent-providers.md §4–§5), inside the provider helper: a run is a
// chat.send into the agent's session (made with sessions.create when the chat is new), followed through the session's
// own events — the connection asks only for the sessions it follows (the session-scoped-events capability:
// sessions.messages.subscribe with approvals, counted per session, sent with only the documented fields so gateways
// older and newer than the client take it: the client's own coordinator adds fields a 2026.9 gateway refuses) — and
// translated (./translate.js) into the provider bus's events. Following OpenClaw's guide for clients: after a reconnect every followed session is subscribed again and
// a run that ended meanwhile is finished from the history; a run whose connection stays down is ended as interrupted.
import { canReview, SessionReviews } from './reviews.js';
import { abortExact, dismissInput, inputState, inputView, steerNow, stopObserved } from './delivery.js';
import { fullMessages, isPreview } from './full-messages.js';
import { historyKey } from '../../chat/history-pages.js';
import { displayPage, fingerprint } from '../../chat/scrollback.js';
import { fileEcho } from '../file-drop.js';
import { prepareFiles } from './file-drop.js';
import crypto from 'node:crypto';
import { normalizeSessionProjectionRunId } from '@openclaw/gateway-client';
import { RunTranslator, historyOf, forkInputId, modelsOf, sessionOf, usageOf, usageFromTranscript, textOf, commandsOf, mediaOf, mergeMedia } from './translate.js';

export const LAZY = '@new';
const UNCONFIRMED = 'OpenClaw could not confirm the outcome of this message. Check the conversation before sending it again.';
const SEND_TIMEOUT_MS = 30000;
const DOWN_GRACE_MS = 120000;   // a run whose connection is down this long is ended as interrupted
const FOREIGN_QUIET_MS = 600000; // another channel's run with nothing new this long is let go
const fail = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });

/** A progress card as the chat window shows it: its steps, its notes, which version it is and when it was written. */
function cardOf(c) {
  return { steps: c && Array.isArray(c.steps) ? c.steps : [], markdown: (c && c.markdown) || '',
    ...(c && Number.isInteger(c.revision) ? { revision: c.revision } : {}), ...(c && Number.isFinite(c.updatedAt) ? { updatedAt: c.updatedAt } : {}) };
}

// (the note about the agent's body in the city this installation sends with a message — server/senses/ — goes before the
//  person's words; never with a command of OpenClaw's own: a slash command, or a stop phrase OpenClaw takes on its own
//  ("stop", "please stop": docs/web/control-ui/chat.md), which only works as the whole message)
const STOP_PHRASE = /^\s*(stop|stop run|stop action|stop openclaw|please stop|abort|halt)\s*[.!]?\s*$/i;
const withNote = p => { const t = String(p.input || ''), n = typeof p.note === 'string' ? p.note.slice(0, 4000) : ''; return n && !/^\s*[/[]/.test(t) && !STOP_PHRASE.test(t) ? `${n}\n\n${t}` : t; };

// Native limits count raw events (and bytes), not the turns left after
// combining tool activity. Prefer a stable cursor over a moving tail offset.
const rawKey = row => row?.__openclaw?.id ? fingerprint(row.__openclaw.id)
  : row?.timestamp ? fingerprint(row.role, row.timestamp, row.content) : null;
function nativeWindow(h, pos) {
  let rows = Array.isArray(h?.messages) ? h.messages : [];
  const cursor = typeof h?.olderCursor === 'string' && h.olderCursor.length <= 8192 && h.olderCursor;
  const offset = h?.hasMore && Number.isSafeInteger(h.nextOffset) && h.nextOffset > 0 ? h.nextOffset : null;
  if ((h?.hasMore && !cursor && !offset) || (pos && (h?.windowReset || !Array.isArray(h?.messages)
      || (pos.session && h.sessionId !== pos.session) || (cursor && cursor === pos.cursor)
      || (!cursor && offset && offset <= (pos.offset || 0))))) return { changed: true };
  if (pos?.edge) {
    // A reply can push an offset into the previous page. Only trim an
    // actual overlap; never deduplicate merely because the words match.
    const boundary = rows.findIndex(row => rawKey(row) === pos.edge);
    if (boundary >= 0) rows = rows.slice(0, boundary);
    else if (pos.offset && pos.time && rows[0]?.timestamp > pos.time) return { changed: true };
    if (!rows.length && h.messages.length && (!offset || cursor)) return { changed: true };
  }
  return { rows, earlier: cursor || offset ? {
    session: h.sessionId, edge: rawKey(rows[0]) || pos?.edge, time: rows[0]?.timestamp || pos?.time,
    ...(cursor ? { cursor } : { offset }),
  } : null };
}

async function gatewayPage(h, page, read, forkSessionId) {
  const rows = Array.isArray(h?.messages) ? h.messages : [];
  if (!page) return { messages: historyOf(rows) };
  const pos = page.position;
  if (pos?.index != null || (!pos && !h?.olderCursor && !h?.hasMore)) {
    // Exports and pre-cursor gateways: re-read the same window, even if
    // the next display page asks for a different number of messages.
    const result = displayPage(historyOf(rows, { forkSessionId }), page);
    if (result.earlier) result.earlier.window = pos?.window || page.limit;
    return result;
  }
  const batch = nativeWindow(h, pos);
  if (batch.changed) return batch;
  // A byte cut can start inside a tool call. Bring the preceding step
  // into the same translation, with strictly bounded extra work.
  for (let n = 0; n < 2 && batch.earlier && ['custom', 'toolResult'].includes(batch.rows[0]?.role); n++) {
    const more = nativeWindow(await read(batch.earlier, 8), batch.earlier);
    if (more.changed) return more;
    batch.rows = more.rows.concat(batch.rows);
    batch.earlier = more.earlier;
  }
  return { messages: historyOf(batch.rows, { identify: rawKey, forkSessionId }), earlier: batch.earlier };
}

export class LinkChat {
  /** @param {import('./link.js').GatewayLink} link  @param {{ emit: (e: object) => void, kind: string }} o */
  constructor(link, { emit, kind }) {
    this.link = link; this.emit = emit; this.kind = kind;
    this.reviews = new SessionReviews(this);
    this.runs = new Map();     // our run id → { tr, key, agentId, base, approvals: Map(id → kind) }
    this.alias = new Map();    // the gateway's run id, when it is not ours → ours
    this.subs = new Map();     // session key → { refs, sub, agentId, client }
    this.prefs = new Map();    // session key → { model, effort } last applied
    this.watched = new Map();  // session key → { agentId, agent, until }: sessions a page has open (live activity from other channels)
    this.foreign = new Map();  // a run in a watched session that isn't ours → { tr, key, at, asking }
    this.asked = new Map();    // a question shown in a watched session from a run that isn't ours → { run, key }
    this.outside = new Map();  // (My Virtual World) an approval or question of a run that isn't ours, open → its agent
    this.done = new Map();     // our runs that ended lately → when (a late frame of one is never taken for another channel's)
    this.downTimer = null;
  }

  // ---------------------------------------------------------------- following sessions
  visible(key) {
    return this.subs.get(key)?.local > 0 || this.watched.get(key)?.visibleUntil > Date.now();
  }
  async hold(key, agentId, own = false) {
    let s = this.subs.get(key);
    if (!s) { s = { refs: 0, local: 0, on: false, agentId, client: null }; this.subs.set(key, s); }
    s.refs++;
    if (own) s.local++;
    if (!s.on || s.client !== this.link.client || this.visible(key) !== s.live) {
      try { await this.subscribe(key, s); }
      catch (e) { this.letGo(key, own); throw e; }
    }
  }
  async subscribe(key, s, repeat = false) {
    const ticket = s.ticket = Symbol();
    const current = () => this.subs.get(key) === s && s.ticket === ticket;
    s.client = this.link.client;
    const live = this.visible(key);
    const version = this.reviews.version;
    const args = { key, ...(s.agentId ? { agentId: s.agentId } : {}),
      ...(canReview(this.link) ? { includeApprovals: true } : {}), ...(live ? { includeLiveToolOutput: true } : {}) };
    let r;
    try {
      try { r = await this.link.request('sessions.messages.subscribe', args); }
      catch (e) {
        if (!current() || !args.includeApprovals || !/includeApprovals requires a paired device/i.test(e.message)) throw e;
        // Review is optional. A chat link need not acquire a device or admin rights.
        delete args.includeApprovals;
        r = await this.link.request('sessions.messages.subscribe', args);
      }
    } catch (e) {
      if (current()) s.on = false;
      throw fail('provider_error', `Could not follow the session: ${e.message}`);
    }
    if (!current()) return;
    s.on = true;
    s.live = live;
    if (args.includeApprovals) this.reviews.replay(key, r?.approvalReplay, version, repeat);
  }
  letGo(key, own = false) {
    const s = this.subs.get(key);
    if (!s) return;
    s.refs--;
    if (own) s.local--;
    if (s.refs > 0) {
      if (this.visible(key) !== s.live) this.subscribe(key, s).catch(() => {});
      return;
    }
    this.subs.delete(key);
    if (s.client === this.link.client && this.link.connected) this.link.request('sessions.messages.unsubscribe', { key, ...(s.agentId ? { agentId: s.agentId } : {}) }).catch(() => {});
  }

  // ---------------------------------------------------------------- the connection's own life
  /** Connected again: every followed session is subscribed again, and a run that ended meanwhile is finished. */
  async onHello() {
    clearTimeout(this.downTimer); this.downTimer = null;
    for (const [key, s] of this.subs) { s.on = false; this.subscribe(key, s).catch(() => {}); }
    for (const [runId, r] of this.runs) this.reconcile(runId, r).catch(() => {});
  }
  onDown() {
    if (this.downTimer || !this.runs.size) return;
    this.downTimer = setTimeout(() => {
      this.downTimer = null;
      for (const [, r] of this.runs) r.tr.feed({ event: 'chat', payload: { state: 'error', errorMessage: 'The connection to OpenClaw was lost' } });
    }, DOWN_GRACE_MS);
    this.downTimer.unref?.();
  }
  /** The connection is closed for good (Reconnect, switched off, removed, the helper stopping): every answer still being
   *  written here ends now, with why — never left waiting. */
  close(why) {
    clearTimeout(this.downTimer); this.downTimer = null;
    for (const w of this.watched.values()) clearTimeout(w.timer);
    for (const x of this.reviews.open.values()) this.reviews.close(x, 'closed');
    for (const [, r] of [...this.runs]) r.tr.feed({ event: 'chat', payload: { state: 'error', errorMessage: why } });
    for (const [, f] of [...this.foreign]) f.tr.feed({ event: 'chat', payload: { state: 'error', errorMessage: why } });
  }
  /** Reconnects must not turn an older answer (or a missing answer) into success. */
  async reconcile(runId, r) {
    clearTimeout(r.check);
    const ticket = r.ticket = Symbol();
    const current = () => this.runs.get(runId) === r && ticket === r.ticket && !r.tr.ended;
    const ids = [...new Set([runId, r.nativeId].filter(Boolean))];
    const query = { sessionKey: r.key, agentId: r.agentId, limit: 60, inputRunIds: ids };
    const version = r.version;
    try {
      const h = await this.link.request('chat.history', query, { timeoutMs: 10000 });
      if (!current()) return;
      const live = h?.inFlightRun;
      if (this.ours(live?.runId) === runId) {
        if (version === r.version) {
          if (live.text && live.text !== r.tr.text && live.text.startsWith(r.tr.text)) {
            r.tr.feed({ event: 'chat', payload: { state: 'delta', deltaText: live.text, replace: true } });
          }
          for (const p of Array.isArray(live.events) ? live.events : []) {
            if (p?.stream === 'tool' && (!p.runId || this.ours(p.runId) === runId)) this.feed(r, { event: 'agent', payload: p });
          }
        }
        // A failed resubscription must not leave the run waiting indefinitely.
        if (!this.subs.get(r.key)?.on) this.checkAgain(runId, r);
        return;
      }
      if (version !== r.version) { this.checkAgain(runId, r); return; }
      const state = inputState(h, ids);
      if (state === 'pending') { this.checkAgain(runId, r); return; }
      if (state === 'cancelled' || state === 'interrupted') {
        r.tr.feed({ event: 'chat', payload: { state: 'aborted' } }); return;
      }
      const rows = Array.isArray(h?.messages) ? h.messages : [];
      const last = rows.findLast(m => m?.role === 'assistant' && this.ours(m.__openclaw?.runId) === runId &&
        !['toolUse', 'tool_calls'].includes(m.stopReason));
      if (last) {
        const [message] = await fullMessages(this.link, query, h, [last]);
        if (!current()) return;
        if (version !== r.version) { this.checkAgain(runId, r); return; }
        if (message) {
          const stopped = ['aborted', 'cancelled'].includes(last.stopReason);
          const failed = last.stopReason === 'error' || last.isError === true;
          r.tr.feed({ event: 'chat', payload: { state: failed ? 'error' : stopped ? 'aborted' : 'final', message,
            ...(failed ? { errorMessage: last.errorMessage || 'OpenClaw reported a failed turn.' } : {}) } });
          return;
        }
      }
      if (state === 'consumed' && r.followup) {
        r.consumed = true;
        r.tr.feed({ event: 'chat', payload: { state: 'final' } });
        return;
      }
    } catch {
      if (!current()) return;
      if (!r.readFailed) { r.readFailed = true; this.checkAgain(runId, r); return; }
    }
    if (current()) r.tr.feed({ event: 'chat', payload: { state: 'error', errorMessage: UNCONFIRMED } });
  }
  checkAgain(runId, r) {
    clearTimeout(r.check);
    r.check = setTimeout(() => {
      if (this.runs.get(runId) === r && !r.tr.ended) this.reconcile(runId, r).catch(() => {});
    }, 10000);
    r.check.unref?.();
  }

  // ---------------------------------------------------------------- events
  /** One gateway event: to the run it belongs to (by its run id, or for an approval in a session, by the session's run). */
  onEvent(evt) {
    const p = evt && evt.payload;
    if (!p) return;
    if (evt.event === 'session.approval') { this.reviews.frame(p); return; }
    if (/^(exec|plugin)\.approval\.(requested|resolved)$/.test(evt.event)) { this.reviews.legacy(evt); return; }
    if (evt.event === 'session.tool') {
      if (!this.visible(p.sessionKey)) return;
      evt = { event: 'agent', payload: { ...p, stream: 'tool' } };
    }
    if (evt.event === 'session.operation' || evt.event === 'session.observer') {
      if (!this.visible(p.sessionKey)) return;
      const id = p.runId ? this.ours(p.runId) : this.bySession(p.sessionKey);
      const r = this.runs.get(id) || this.foreign.get(p.runId);
      if (!r || r.key !== p.sessionKey || r.tr.ended) return;
      const phase = evt.event === 'session.operation' && p.operation === 'compact'
        ? (p.phase === 'start' ? 'Compacting context' : p.completed ? 'Context compacted' : 'Compaction ended')
        : typeof p.headline === 'string' ? p.headline.slice(0, 120) : '';
      if (phase) r.tr.emit({ type: 'run.status', phase });
      return;
    }
    let runId = null;
    if (evt.event === 'chat' || evt.event === 'agent') runId = this.ours(p.runId);
    else if (evt.event === 'question.requested' || evt.event === 'question.resolved') runId = this.ours(p.runId) || this.question(p.id) || this.bySession(p.sessionKey);
    else if (evt.event === 'progressCard.changed') {
      // (the session's progress card changed: read it, for the run going on there)
      const rid = this.bySession(p.sessionKey), r = rid && this.runs.get(rid);
      if (r) { this.link.request('progressCard.get', { sessionKey: p.sessionKey, agentId: r.agentId }).then(x => { if (this.runs.get(rid) === r) r.tr.feed({ event: 'progress.card', payload: x && x.card }); }, () => {}); return; }
      // (no run of ours there — its other channels, a refresh, a job: the card itself, for whoever has the session open)
      if (p.sessionKey) {
        this.link.request('progressCard.get', { sessionKey: p.sessionKey, ...(p.agentId ? { agentId: p.agentId } : {}) }).then(x => {
          const c = x && x.card;
          try { this.emit({ type: 'session.card', kind: this.kind, connectionId: this.link.connectionId, sessionKey: p.sessionKey, ...(p.agentId ? { agentKey: String(p.agentId) } : {}), ...cardOf(c) }); } catch { /* the bus refused it */ }
        }, () => {});
      }
      return;
    }
    if (!runId) {
      if (evt.event === 'chat' || evt.event === 'agent') this.observe(evt);
      else if (evt.event === 'question.requested' || evt.event === 'question.resolved') this.observeQuestion(evt);
      this.outsideNeed(evt);
      return;
    }
    const r = this.runs.get(runId);
    if (!r || (p.sessionKey && r.key !== p.sessionKey)) return;
    if (evt.event === 'question.requested' && p.id) r.questions.add(String(p.id));
    this.feed(r, evt);
  }
  // The gateway can project the same tool event to a session and an agent.
  // Output-only updates are cumulative snapshots, not command deltas.
  feed(r, evt) {
    if (r.tr.ended) return;
    r.version = (r.version || 0) + 1;
    const p = evt.payload, d = p.data;
    if (evt.event === 'agent' && p.stream === 'tool' && d?.toolCallId) {
      if (d.outputOnly && !this.visible(r.key)) return;
      const t = r.tr.tool(String(d.toolCallId), d.name);
      if (t.done || t.hidden) return;
      if (Number.isFinite(p.seq)) {
        if (p.seq <= t.lastToolSeq) return;
        t.lastToolSeq = p.seq;
      }
      if (d.outputOnly && d.phase === 'update') {
        const text = textOf(d.partialResult?.content ?? d.content).slice(-4000);
        if (!text || text === t.liveTail) return;
        if (!t.started) r.tr.startTool(t);
        t.liveTail = text;
        r.tr.emit({ type: 'tool.update', toolId: t.id, text, status: 'running', replace: true });
        return;
      }
    }
    r.tr.feed(evt);
  }
  /** (My Virtual World) an approval or a question from a run that isn't ours (another channel's, a job's): the office's
   *  needs-you sign hears of it as agent.need (no chat shows it; the gateway's resolved event closes it). */
  outsideNeed(evt) {
    const p = evt.payload || {};
    const approval = /^(exec|plugin)\.approval\.(requested|resolved)$/.test(evt.event), question = /^question\.(requested|resolved)$/.test(evt.event);
    if ((!approval && !question) || !p.id) return;
    const id = String(p.id), open = /requested$/.test(evt.event), req = p.request || {};
    const sessionKey = String(req.sessionKey || p.sessionKey || '');
    const m = /^agent:([^:]+):/.exec(sessionKey);
    let agentKey = String(req.agentId || p.agentId || (m ? m[1] : '') || '');
    if (open) {
      if (this.outside.has(id)) return;
      this.outside.set(id, agentKey);
      if (this.outside.size > 500) this.outside.delete(this.outside.keys().next().value);
    } else {
      if (!this.outside.has(id)) return;
      agentKey = agentKey || this.outside.get(id); this.outside.delete(id);
    }
    try {
      this.emit({ type: 'agent.need', kind: this.kind, connectionId: this.link.connectionId, needId: id, need: question ? 'question' : 'approval', state: open ? 'open' : 'closed',
        ...(agentKey ? { agentKey } : {}), ...(sessionKey ? { sessionKey } : {}),
        ...(open ? (Number.isFinite(p.expiresAtMs) ? { expiresAt: p.expiresAtMs } : {}) : { outcome: String(p.decision || p.status || 'answered').slice(0, 60) }) });
    } catch { /* the bus refused it */ }
  }
  /** A run in a session a page has open that isn't ours (the agent answering on another channel, a scheduled job):
   *  followed and translated like ours, its events marked by its own run id — the server sends them to whoever watches. */
  observe(evt) {
    const p = evt.payload, key = p.sessionKey, w = key && this.watched.get(key);
    if (!w || !p.runId) return;
    if (w.until < Date.now()) { this.unwatch({ sessionKey: key }); return; }
    const id = normalizeSessionProjectionRunId(p.runId) || String(p.runId);
    if (this.done.has(id) || this.alias.has(id)) return;
    // (only a run's beginning starts following it: a heartbeat's frames, say, are not a conversation to show)
    if (!this.foreign.has(id) && evt.event === 'agent' && p.isHeartbeat) return;
    const o = this.follow(key, w, id);
    if (o.key === key && !o.synthetic) this.feed(o, evt);
  }
  /** Another channel's run in a watched session, followed (made when it is first seen). */
  follow(key, w, id, synthetic = false) {
    const now = Date.now();
    // (one that went quiet — its end missed — is let go: a run is never shown going on for ever; one waiting for an answer is not quiet)
    for (const [fid, f] of this.foreign) if (now - f.at > FOREIGN_QUIET_MS && !f.asking.size && !f.approvals.size) { this.foreign.delete(fid); f.tr.feed({ event: 'chat', payload: { state: 'error', errorMessage: 'Lost track of this run' } }); }
    let o = this.foreign.get(id);
    if (!o) {
      const base = { kind: this.kind, connectionId: this.link.connectionId, agentKey: String(w.agent || w.agentId), sessionKey: key, runId: id };
      const end = () => {
        if (this.foreign.get(id) === o) this.foreign.delete(id);
        this.reviews.forget(o);
      };
      o = { key, at: now, synthetic, asking: new Set(), approvals: new Map(), tr: new RunTranslator({ itemEnds: true,
        emit: e => synthetic ? this.emit({ ...base, ...e }) : this.out(base, e, end, () => [id]) }) };
      this.foreign.set(id, o);
      this.emit({ ...base, type: 'run.start', outside: true });
      if (!synthetic) this.inputOf(base, w);
    }
    o.at = now;
    return o;
  }
  /** (My Virtual World) the person's message that started another channel's run (the floor's chat bubbles show it): the
   *  session's last message from the person after any earlier run's answer, from the history — read again a few times
   *  while it is not written yet (the run can be followed before its message is in the history). */
  inputOf(base, w, tries = 0) {
    this.link.request('chat.history', { sessionKey: base.sessionKey, ...(w.agentId ? { agentId: w.agentId } : {}), limit: 8 }, { timeoutMs: 8000 }).then(h => {
      const msgs = h && Array.isArray(h.messages) ? h.messages : [];
      const mine = new Set([base.runId, h && h.inFlightRun && (normalizeSessionProjectionRunId(h.inFlightRun.runId) || String(h.inFlightRun.runId))].filter(Boolean));
      let said = null;
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i], rid = m && m.__openclaw && m.__openclaw.runId;
        if (!m) continue;
        if (m.role === 'user') { said = m; break; }
        if (m.role === 'assistant' && rid && !mine.has(normalizeSessionProjectionRunId(rid) || String(rid))) break;   // (an earlier run's answer)
      }
      const text = said ? (historyOf([said])[0] || {}).text : '';
      if (text) { this.emit({ ...base, type: 'run.input', text }); this.stepsSoFar(base, msgs.slice(msgs.indexOf(said) + 1)); }
      else if (tries < 8 && this.foreign.has(base.runId)) setTimeout(() => this.inputOf(base, w, tries + 1), 600).unref?.();
    }).catch(() => {});
  }
  /** (My Virtual World) the steps the run took before it was followed (the floor starts following when the provider says
   *  the session works: a step can be over by then), from the history after the person's message, to its translator as
   *  the gateway's own items would have come: each step shown once, ended when its result is there. */
  stepsSoFar(base, after) {
    const o = this.foreign.get(base.runId);
    if (!o) return;
    const item = (d) => o.tr.feed({ event: 'agent', payload: { runId: base.runId, sessionKey: base.sessionKey, stream: 'item', data: { kind: 'tool', ...d } } });
    for (const m of after) {
      if (!m) continue;
      if (m.role === 'assistant' && Array.isArray(m.content)) {
        for (const c of m.content) if (c && c.type === 'toolCall' && c.id && !o.tr.tools.get(String(c.id))?.started) {   // (an item of it seen already — its end — but never its start)
          o.tr.feed({ event: 'agent', payload: { runId: base.runId, sessionKey: base.sessionKey, stream: 'tool', data: { phase: 'start', name: c.name, toolCallId: c.id, args: c.arguments || {} } } });
        }
      } else if (m.role === 'toolResult' && m.toolCallId) {
        item({ toolCallId: m.toolCallId, name: m.toolName, phase: 'end', status: m.isError ? 'failed' : 'completed' });
      }
    }
  }
  /** The agent asks in a watched session, in a run that isn't ours (another channel's, a job's), or asked before the page
   *  opened (question.list): shown with the run it belongs to, for whoever has the session open to answer. */
  observeQuestion(evt) {
    const p = evt.payload, key = p.sessionKey || (p.id && this.asked.get(String(p.id))?.key), w = key && this.watched.get(key);
    if (!w || !p.id) return;
    const qid = String(p.id), was = this.asked.get(qid);
    const id = was ? was.run : p.runId ? normalizeSessionProjectionRunId(p.runId) || String(p.runId) : `question-${qid}`;
    if (evt.event === 'question.requested') {
      if (was) return;   // (shown already: the list brings what the event brought)
      if (this.done.has(id) || this.alias.has(id)) return;
      this.asked.set(qid, { run: id, key });
    } else this.asked.delete(qid);
    const o = this.follow(key, w, id);
    if (evt.event === 'question.requested') o.asking.add(qid); else o.asking.delete(qid);
    o.tr.feed(evt);
  }
  /** The questions waiting in a session (OpenClaw's question.list): to the page that opens it, as if they were just asked. */
  async pendingQuestions(sessionKey) {
    let r;
    try { r = await this.link.request('question.list', {}); } catch { return 0; }
    let n = 0;
    for (const q of (r && Array.isArray(r.questions) ? r.questions : [])) {
      if (!q || q.sessionKey !== sessionKey || (q.status && q.status !== 'pending')) continue;
      if (q.runId && this.ours(q.runId)) continue;   // (one of our runs: its page has it from the run itself)
      this.observeQuestion({ event: 'question.requested', payload: q });
      n++;
    }
    return n;
  }
  /** A page has a session open: its live activity is followed for it (a lease, renewed while it stays open). */
  async watch({ agentKey, agent, sessionKey, ms = 150000, pending = false, midway = false, visible = !midway }) {
    if (!sessionKey || sessionKey === LAZY) return { ok: false };
    const was = this.watched.get(sessionKey);
    const until = Date.now() + Math.min(600000, ms);
    const w = { agentId: String(agentKey || ''), agent: String(agent || agentKey || ''),
      until: Math.max(was?.until || 0, until), visibleUntil: Math.max(was?.visibleUntil || 0, visible ? until : 0) };
    // Floor watches are allowed to outlast a page, but do not keep its live output opt-in.
    clearTimeout(was?.timer);
    this.watched.set(sessionKey, w);
    const lapse = () => {
      if (this.watched.get(sessionKey) !== w) return;
      const now = Date.now();
      if (w.until <= now) { this.unwatch({ sessionKey }); return; }
      const s = this.subs.get(sessionKey);
      if (s?.live && !this.visible(sessionKey)) this.subscribe(sessionKey, s).catch(() => {});
      w.timer = setTimeout(lapse, (w.visibleUntil > now ? w.visibleUntil : w.until) - now);
      w.timer.unref?.();
    };
    lapse();
    const s = this.subs.get(sessionKey);
    if (!was) {
      try { await this.hold(sessionKey, String(agentKey || '')); }
      catch (e) { clearTimeout(w.timer); this.watched.delete(sessionKey); throw e; }
    } else if (s && (pending || !s.on || this.visible(sessionKey) !== s.live)) await this.subscribe(sessionKey, s, pending);
    // (a page newly open on it: the agent's questions already waiting there — a page that opens later must still be able to answer)
    if (!was || pending) {
      if (pending) for (const [qid, a] of this.asked) if (a.key === sessionKey) this.asked.delete(qid);   // (shown again, to the new page)
      await this.pendingQuestions(sessionKey);
    }
    return { ok: true };
  }
  unwatch({ sessionKey }) {
    if (!this.watched.has(sessionKey)) return { ok: true };
    clearTimeout(this.watched.get(sessionKey).timer);
    this.watched.delete(sessionKey);
    for (const r of this.foreign.values()) if (r.key === sessionKey) this.reviews.forget(r);
    for (const [qid, a] of this.asked) if (a.key === sessionKey) this.asked.delete(qid);
    this.letGo(sessionKey);
    return { ok: true };
  }
  ours(id) {
    if (!id) return null;
    const n = normalizeSessionProjectionRunId(id) || String(id);
    if (this.runs.has(n)) return n;
    return this.alias.get(n) || null;
  }
  question(id) {
    if (!id) return null;
    for (const [runId, r] of this.runs) if (r.questions.has(String(id))) return runId;
    return null;
  }
  bySession(key) {
    if (!key) return null;
    for (const [runId, r] of this.runs) if (r.key === key) return runId;
    return null;
  }

  // ---------------------------------------------------------------- what the chat asks
  /**
   * Sends the person's message as a turn of the agent's session (a new chat: a new session, as OpenClaw's own new chats).
   * p: { runId, agent (this installation's agent key), agentKey (the OpenClaw agent), sessionKey, input, attachments
   * [{ name, mime, size, path }], model, effort }. Resolves { runId, sessionKey } once the gateway has the turn.
   */
  async run(p) {
    const l = this.link;
    await l.whenConnected();
    const agentId = String(p.agentKey || '');
    if (!agentId) throw fail('bad_request', 'Which agent?');
    let key = p.sessionKey && p.sessionKey !== LAZY ? String(p.sessionKey) : null;
    const creating = !key;
    if (creating) {
      const c = await l.request('sessions.create', { agentId });
      if (!c || !c.key) throw fail('provider_error', 'OpenClaw did not make the session');
      key = String(c.key);
    }
    await this.hold(key, agentId, true);
    const runId = String(p.runId);
    const base = { kind: this.kind, connectionId: l.connectionId, agentKey: String(p.agent || agentId), sessionKey: key, runId };
    // (sent while the agent works in this session — a run of ours, or one from another channel: OpenClaw takes it as its
    // queue is set up; steered into that turn, its own run ends empty and its answer comes in that turn)
    const followup = [...this.runs.values()].some(x => x.key === key && !x.tr.ended) || [...this.foreign.values()].some(f => f.key === key && !f.synthetic);
    const r = { key, agentId, base, approvals: new Map(), questions: new Set(), tr: null, followup, version: 0 };
    r.tr = new RunTranslator({ emit: e => this.out(base, e, () => this.finish(runId), () => [runId, ...[...this.alias].filter(([, o]) => o === runId).map(([t]) => t)], r) });
    this.runs.set(runId, r);
    const typedStop = /^\s*\/stop\s*$/i.test(String(p.input || '')) && !p.attachments?.length && l.offers('sessions.abort') && key.trim().toLowerCase() !== 'global';
    try {
      if (typedStop) {
        await l.request('sessions.abort', { key, agentId, clearQueued: true });
        r.stopCommand = 'typed';
      } else {
        // An existing session owns its preferences. A saved draft from another
        // tab must never undo a change made in OpenClaw.
        if (creating) await this.prefsFor(key, agentId, p.model, p.effort);
        // (how a message sent while the agent works is taken: the gateway's own setting — messages.queue, steer by default —
        // as OpenClaw's Control UI sends it; queue 'later': after the running turn, whatever that setting)
        const { attachments, message, fileDelivery } = await prepareFiles(l, { ...p, input: withNote(p) }, key, agentId);
        r.sending = true;
        const sent = await l.request('chat.send', { sessionKey: key, agentId, message, idempotencyKey: runId, ...(p.queue === 'later' ? { queueMode: 'followup' } : {}),
          ...(attachments.length ? { attachments } : {}) }, { timeoutMs: SEND_TIMEOUT_MS, ...(fileDelivery ? { againMs:0 } : {}) });
        if (fileDelivery && (typeof sent?.runId !== 'string' || !sent.runId || (sent.sessionKey && sent.sessionKey !== key)))
          throw fail('run_uncertain', UNCONFIRMED);
        if (fileDelivery && !followup && p.queue !== 'later' && sent?.status !== 'queued' && !sent?.queued) {
          r.fileDelivery = fileDelivery;
          r.fileEcho = fileEcho(message);
        }
        const theirs = sent && sent.runId ? normalizeSessionProjectionRunId(sent.runId) : null;
        if (this.runs.get(runId) === r && theirs && theirs !== runId && !this.ours(theirs)) {
          r.nativeId = theirs;
          this.alias.set(theirs, runId);
        }
        r.stopCommand = !!sent && !sent.runId && typeof sent.aborted === 'boolean' ? 'sent' : null;
      }
    } catch (e) {
      this.finish(runId);
      if (r.sending && /timed? ?out|timeout|socket closed|gateway closed|connection (lost|closed)|disconnected/i.test(e.message || e.code)) {
        throw fail('run_uncertain', UNCONFIRMED);
      }
      if (p.queue === 'later' && /unexpected property 'queueMode'/.test(e.message)) {
        throw fail('unsupported', 'This OpenClaw gateway does not support Send later. Your message was not sent.');
      }
      throw e;
    }
    this.emit({ ...base, type: 'run.start', ...(p.input ? { input: String(p.input) } : {}) });
    if (r.stopCommand) {
      // (a stop the gateway took as a message: the session's queued follow-ups — background results, a subagent's —
      // discarded too, as a typed /stop does, so they cannot start the agent again right after)
      if (r.stopCommand === 'sent' && l.offers('sessions.abort') && key.trim().toLowerCase() !== 'global') { try { await l.request('sessions.abort', { key, agentId, clearQueued: true }); } catch { /* stopped all the same */ } }
      r.tr.chat({ state: 'aborted' });
    }
    return { runId, sessionKey: key, ...(r.fileDelivery ? { fileDelivery:r.fileDelivery, fileEcho:r.fileEcho } : {}) };
  }
  /** A run's event on its way out. Its end waits a moment for the run's media: OpenClaw attaches them in its history (an
   *  agent's MEDIA lines become media blocks there, not in the live answer), so the answer arrives whole. */
  out(base, e, after, ids, r = null) {
    const send = x => { try { this.emit({ ...base, ...x }); } catch { /* the bus refused one event */ } };
    if (e.type !== 'run.end') { send(e); return; }
    const check = r?.followup && e.status === 'ok' && !e.text && !e.media?.length;
    this.withMedia(base.sessionKey, ids(), e, r?.agentId || this.watched.get(base.sessionKey)?.agentId, check ? r : null).then(x => {
      if (check && !x.text && !x.media?.length) {
        if (r.consumed) x = { ...x, steered: true };
        else if (r.cancelled) x = { ...x, status: 'stopped' };
        else x = { ...x, status: 'error', error: UNCONFIRMED };
      }
      send(x); after();
    });
  }
  async withMedia(sessionKey, runIds, e, agentId, followup = null) {
    if (e.status !== 'ok' || !this.link.offers('chat.history')) return e;
    try {
      const query = { sessionKey, ...(agentId ? { agentId } : {}), limit: 8, ...(followup ? { inputRunIds: runIds } : {}) };
      const h = await this.link.request('chat.history', query, { timeoutMs: 5000 });
      if (followup) {
        const state = inputState(h, runIds);
        if (state === 'consumed') followup.consumed = true;
        if (state === 'cancelled' || state === 'interrupted') followup.cancelled = true;
      }
      const ofRun = m => m && m.role === 'assistant' && m.__openclaw && m.__openclaw.runId && runIds.includes(normalizeSessionProjectionRunId(m.__openclaw.runId) || String(m.__openclaw.runId));
      const rows = (Array.isArray(h?.messages) ? h.messages : []).filter(ofRun);
      // A final frame may itself be a preview. Never replace a complete or revised
      // live answer with a shorter history row, or use a different run's words.
      const match = rows.findLast(m => isPreview(m) && mediaOf(m.content).text === e.text);
      if (match) {
        const [row] = await fullMessages(this.link, query, h, [match]);
        if (!isPreview(row)) {
          const full = mediaOf(row.content);
          e = { ...e, text: full.text, media: mergeMedia(e.media || [], full.media) };
          if (e.historyPreview === 'unavailable') delete e.historyPreview;
        }
      }
      const media = mergeMedia(e.media || [], ...rows.map(m => mediaOf(m.content).media));
      return media.length ? { ...e, media } : e;
    } catch { return e; }   // (its words still arrive; the media show when the history is read again)
  }
  finish(runId) {
    const r = this.runs.get(runId);
    if (!r) return;
    clearTimeout(r.check);
    this.runs.delete(runId);
    const now = Date.now();
    this.done.set(runId, now);
    for (const [id, t] of this.done) if (now - t > 600000) this.done.delete(id);
    for (const [a, ours] of this.alias) if (ours === runId) { this.done.set(a, now); this.alias.delete(a); }
    this.reviews.forget(r);
    this.letGo(r.key, true);
  }
  /** The chat's model and thinking level as the session's own on the gateway (what OpenClaw's Control UI sets); a chat
   *  that names none leaves the session's as they are. */
  async prefsFor(key, agentId, model, effort) {
    const last = this.prefs.get(key) || {};
    const patch = {};
    if (model && model !== last.model) patch.model = String(model);
    if (effort && effort !== last.effort) patch.thinkingLevel = String(effort);
    if (!Object.keys(patch).length) return;
    await this.link.request('sessions.patch', { key, agentId, ...patch });
    this.prefs.set(key, { model: model || last.model, effort: effort || last.effort });
  }
  async stop({ runId }) {
    const r = this.runs.get(String(runId));
    if (!r) return { ok: false };
    try {
      return await abortExact(this.link, { sessionKey: r.key, agentId: r.agentId, runId: r.nativeId || String(runId) });
    } catch (e) {
      // The gateway explicitly refused the run id. Do not turn this into a
      // broad session abort; a manager can stop that session deliberately.
      if (e.code === 'stale' && !r.tr.ended && this.runs.get(String(runId)) === r) {
        r.tr.ended = true;
        r.tr.emit({ type:'run.end', status:'interrupted', error:e.message });
      }
      throw e;
    }
  }
  /**
   * Stops what the gateway runs in a session with no run of ours to name, with the call its own Control UI makes for
   * the chat it has open (docs web/control-ui/chat.md, Stop and abort; its rC / oC):
   *  - the gateway names a run in flight there (chat.history's inFlightRun, as that page learns of it on opening the
   *    chat): that run, by its id — chat.abort { sessionKey, agentId, runId }; one it marks sessionAbortable (a run
   *    with no chat controller): sessions.abort { key, agentId, runId };
   *  - it names none, yet reports the session working: sessions.abort { key, agentId, clearQueued } — the queued
   *    follow-ups discarded so they cannot start it again (not for the literal global session, as there).
   * A gateway without sessions.abort: chat.abort for the session. Resolves { ok, stopped, how } — stopped false:
   * the gateway had nothing running there (aborted false, no-active-run).
   */
  async stopSession({ sessionKey, agentKey }) {
    const key = String(sessionKey || '');
    if (!key) return { ok: false, stopped: false };
    const agent = agentKey ? { agentId: String(agentKey) } : {};
    let run = null;
    try {
      const h = await this.link.request('chat.history', { sessionKey: key, ...agent, limit: 1 });
      const f = h && h.inFlightRun, ids = h && h.sessionInfo && h.sessionInfo.activeRunIds;
      // (taken as that page takes it: not one the session's exact active set, when given, no longer has)
      if (f && f.runId && (!Array.isArray(ids) || ids.includes(f.runId))) run = { id: String(f.runId), bySession: f.sessionAbortable === true };
    } catch { /* not known: stopped as a session */ }
    let how, r;
    if (run && !run.bySession) { how = 'chat.abort'; r = await this.link.request('chat.abort', { sessionKey: key, ...agent, runId: run.id }); }
    else if (this.link.offers('sessions.abort')) {
      how = 'sessions.abort';
      r = await this.link.request('sessions.abort', { key, ...agent, ...(run ? { runId: run.id } : key.trim().toLowerCase() === 'global' ? {} : { clearQueued: true }) });
    } else { how = 'chat.abort'; r = await this.link.request('chat.abort', { sessionKey: key, ...agent, ...(run ? { runId: run.id } : {}) }); }
    const none = !!r && (r.aborted === false || r.status === 'no-active-run');
    return { ok: true, stopped: !none, how, ...(run ? { runId: run.id } : {}) };
  }
  stopObserved(p) { return stopObserved(this.link, p); }
  steerNow(p) { return steerNow(this.link, p); }
  dismissInput(p) { return dismissInput(this.link, p); }
  /** Answers an approval: decision allow-once, allow-always or deny (approved: true/false is once or deny). */
  approve(p) { return this.reviews.approve(p); }
  /** Answers the agent's questions: answers { questionId: [the options chosen, or the words written] }, or cancel. */
  async answer({ questionId, answers, cancel }) {
    const id = String(questionId || '');
    if (!id) throw fail('bad_request', 'Which question?');
    if (cancel) return this.link.request('question.resolve', { id, cancel: true });
    const a = Object.fromEntries(Object.entries(answers || {}).slice(0, 3).map(([k, v]) => [String(k), (Array.isArray(v) ? v : [v]).slice(0, 8).map(x => String(x).slice(0, 2000))]));
    return this.link.request('question.resolve', { id, answers: { answers: a } });
  }
  /** The session's history as the chat window draws it, with its context use, model and progress card. The gateway's is the record. */
  async cityHistory({ agentKey, sessionKey, page, includeForkPoints }) {
    if (!sessionKey || sessionKey === LAZY) return { messages: [], authoritative: true };
    const pos = page?.position;
    const read = args => this.link.request('chat.history', { sessionKey, agentId: agentKey, ...args });
    const window = (position, limit) => read({ limit, maxBytes: 1048576,
      ...(position?.cursor ? { cursor: position.cursor } : { offset: position?.offset || 0 }) });
    const request = async () => {
      if (!page) return read({ limit: 300 });
      const limit = pos?.window || page.limit;
      try { return await window(pos, limit); }
      catch (e) {
        // Gateways predating the pagination fields can still serve their tail.
        if ((pos && !pos.window) || !/invalid.params|unexpected property|additional properties/i.test(e.code + ' ' + e.message)) throw e;
        return read({ limit });
      }
    };
    const [h, card] = await Promise.all([request(),
      !pos && this.link.offers('progressCard.get') ? this.link.request('progressCard.get', { sessionKey, agentId: agentKey }).catch(() => null) : null]);
    const info = h && h.sessionInfo, c = card && card.card;
    const query = { sessionKey, agentId: agentKey, limit: pos?.window || page.limit };
    const raw = Array.isArray(h?.messages) ? h.messages : [];
    const messages = await fullMessages(this.link, query, h, raw);
    const usage = usageOf(info);
    const forkSessionId = includeForkPoints && this.canForkInput() && typeof h?.sessionId === 'string' ? h.sessionId : null;
    return { ...await gatewayPage({ ...h, messages }, page, window, forkSessionId), authoritative: true,
      ...(!pos ? inputView(h, this.link) : {}), usage: Number.isFinite(usage?.used) ? usage : usageFromTranscript(messages, info) || usage, session: info ? sessionOf(info) : null,
      running: !!(h && h.inFlightRun), ...(c ? { plan: cardOf(c) } : {}),
      planCan: { refresh: this.link.offers('progressCard.refresh'), dismiss: this.link.offers('progressCard.put') } };
  }
  async history({ agentKey, sessionKey, historyPage, page: cityPage, includeForkPoints = false }) {
    if (cityPage && !historyPage) return this.cityHistory({ agentKey, sessionKey, page: cityPage, includeForkPoints });
    if (!sessionKey || sessionKey === LAZY) return { messages: [], authoritative: true };
    const before = historyPage?.before;
    // Byte limits can end a page well before 'limit'. Use the gateway's position,
    // not the number of visible rows (tools may collapse into one answer).
    const paging = historyPage ? { limit: historyPage.limit, maxBytes: 1048576,
      ...(before?.cursor ? { cursor: before.cursor } : { offset: before?.offset || 0 }) } : { limit: 300 };
    const query = { sessionKey, agentId: agentKey, ...paging };
    const [h, card] = await Promise.all([this.link.request('chat.history', query),
      !before && this.link.offers('progressCard.get') ? this.link.request('progressCard.get', { sessionKey, agentId: agentKey }).catch(() => null) : null]);
    const info = h && h.sessionInfo, c = card && card.card;
    // (no total on the row yet, OpenClaw 2026.11 after a session's first turn: the transcript's own usage)
    const u = usageOf(info), usage = u && Number.isFinite(u.used) ? u : (usageFromTranscript(h && h.messages, info) || u);
    let rows = Array.isArray(h?.messages) ? h.messages : [];
    let page;
    if (historyPage) {
      const sid = h?.sessionId || before?.sid;
      const cursor = typeof h?.olderCursor === 'string' && h.olderCursor.length <= 8192 ? h.olderCursor : '';
      const offset = h?.hasMore && Number.isSafeInteger(h.nextOffset) ? h.nextOffset : 0;
      const previous = before?.offset || 0;
      if (before && (h?.windowReset || !Array.isArray(h?.messages) || (before.sid && sid !== before.sid) ||
          (cursor && cursor === before.cursor) || (!cursor && offset && offset <= previous))) {
        return { messages: [], authoritative: true, historyPage: { reset: true } };
      }
      // Offset-only gateways count backwards from a moving tail. A new reply
      // can cause overlap: trim at the prior exclusive boundary, by native id.
      const rawId = m => m?.__openclaw?.id || (m?.timestamp && historyKey({ role: m.role, ts: m.timestamp, text: m.content }));
      if (before?.first) {
        const overlap = rows.findIndex(m => rawId(m) === before.first);
        if (overlap >= 0) rows = rows.slice(0, overlap);
      }
      const first = rawId(rows[0]) || before?.first;
      const next = cursor ? { cursor, sid, first } : offset ? { offset, sid, first } : null;
      page = { next };
    }
    rows = await fullMessages(this.link, query, h, rows);
    const forkSessionId = includeForkPoints && this.canForkInput() && typeof h?.sessionId === 'string' ? h.sessionId : null;
    return { messages: historyOf(rows, { forkSessionId }), ...(page ? { historyPage: page } : {}), authoritative: true, usage, session: info ? sessionOf(info) : null,
      ...(!before ? inputView(h, this.link) : {}), running: !!(h && h.inFlightRun), ...(c ? { plan: cardOf(c) } : {}),
      planCan: { refresh: this.link.offers('progressCard.refresh'), dismiss: this.link.offers('progressCard.put') } };
  }
  /** Asks the agent to bring its progress card up to date with its work (OpenClaw's Refresh task progress: no message
   *  in the chat; the card changes when it has). */
  async refreshCard({ agentKey, sessionKey, key }) {
    if (!sessionKey || sessionKey === LAZY) throw fail('bad_request', 'This chat has no progress card yet');
    // (a retry after a refresh that failed or got no answer is the same request: the gateway answers it once)
    const r = await this.link.request('progressCard.refresh', { sessionKey, agentId: agentKey, idempotencyKey: key || crypto.randomUUID() });
    return { accepted: !!(r && r.status === 'accepted'), revision: r && Number.isInteger(r.revision) ? r.revision : null };
  }
  /** Takes the progress card off the chat (OpenClaw's Dismiss): only the card as the person saw it — one the agent has
   *  written since is kept, and said so. */
  async dismissCard({ agentKey, sessionKey, revision }) {
    if (!sessionKey || sessionKey === LAZY) throw fail('bad_request', 'This chat has no progress card yet');
    const r = await this.link.request('progressCard.put', { sessionKey, agentId: agentKey, expectedRevision: revision });
    const c = r && r.card;
    return { dismissed: !c, ...(c ? { plan: cardOf(c) } : {}) };
  }
  /** The slash commands this agent takes, for the composer's / menu. */
  async commands({ agentKey, sessionKey }) {
    const r = await this.link.request('commands.list', { agentId: agentKey, ...(sessionKey && sessionKey !== LAZY ? { sessionKey } : {}), includeArgs: true });
    return { commands: commandsOf(r) };
  }
  async models({ agentKey, sessionKey }) {
    const r = await this.link.request('models.list', { agentId: agentKey, ...(sessionKey && sessionKey !== LAZY ? { sessionKey } : {}) });
    return modelsOf(r);
  }
  /** The agent's sessions on the gateway, newest first (the chat window's list, for those who manage the provider). */
  async sessions(p) { return nativeSessions(this.link, p); }

  canForkInput() {
    const link = this.link;
    return ['sessions.fork', 'sessions.describe', 'chat.message.get'].every(m => link.offers?.(m)) &&
      (link.grants?.('operator.write') || link.grants?.('operator.admin'));
  }
  async branch(p) {
    const { agentKey: agentId, sessionKey: parentSessionKey, nested } = p;
    const target = await current(this.link, p, 'branch');
    if (p.entryId !== undefined) {
      const { entryId, nativeId } = p;
      if (nested || p.count != null || !nativeId || typeof entryId !== 'string' || !entryId || entryId.length > 512) {
        throw fail('bad_request', 'Select an original message and refresh the chat.');
      }
      if (!this.canForkInput()) throw fail('unsupported', 'This gateway does not offer message forks.');
      // Confirm the exact input in the observed transcript, then check its generation
      // once more. sessions.fork enforces its own active-path and lifecycle checks.
      const at = { agentId, sessionKey: parentSessionKey };
      const read = await this.link.request('chat.message.get', { ...at, sessionId: nativeId, messageId: entryId });
      if (!read?.ok || (read.sessionId && read.sessionId !== nativeId) || forkInputId(read.message) !== entryId) {
        throw fail('conflict', 'This message is no longer available to fork. Refresh the conversation.');
      }
      await current(this.link, { ...p, revision: target.expectedLifecycleRevision }, 'branch');
      // A timeout can mean that creation succeeded. Do not replay or fall back to
      // sessions.create, which cannot target an arbitrary message.
      const r = await this.link.request('sessions.fork', { ...at, entryId }, { againMs: 0 });
      const key = r?.sessionKey;
      if (r?.ok === false || typeof key !== 'string' || key.length > 300 || !key.trim() || key.trim() !== key || key === '@new' ||
          key === parentSessionKey || (/^agent:/i.test(key) && key.split(':')[1] !== agentId)) {
        throw fail('provider_error', 'OpenClaw did not confirm a new chat. Check Sessions before trying again.');
      }
      return { sessionKey: key, editorText: typeof r.editorText === 'string' ? r.editorText : '',
        reattach: !!r.editorAttachments?.length };
    }
    const r = await this.link.request('sessions.create', { agentId, parentSessionKey, fork: !nested, idempotencyKey: crypto.randomUUID() });
    if (r?.ok !== true || !r.key || r.key === parentSessionKey || typeof r.key !== 'string' || r.key.length > 300 ||
        (/^agent:/i.test(r.key) && r.key.split(':')[1] !== agentId)) throw fail('provider_error', 'OpenClaw did not confirm the new chat.');
    return { sessionKey: r.key, title: r.entry?.label || r.label || null };
  }
  async archive(p) {
    const target = await current(this.link, p, 'archive');
    const r = await this.link.request('sessions.patch', { ...target, archived: true });
    confirmed(r, p.sessionKey);
    if (!r.entry.archivedAt && !r.entry.archived) throw fail('provider_error', 'OpenClaw did not confirm the archive.');
    return { archived: true };
  }
  async patchSession(p) {
    const { agentKey, sessionKey, model, effort, label, pinned } = p;
    if (!sessionKey || sessionKey === LAZY) return { ok: false };
    const patch = {};
    if (model !== undefined) patch.model = model || null;
    if (effort !== undefined) patch.thinkingLevel = effort || null;
    if (label !== undefined) patch.label = label || null;
    if (pinned !== undefined) patch.pinned = !!pinned;
    const guard = label !== undefined || pinned !== undefined;
    const target = guard ? await current(this.link, p, 'edit') : { key: sessionKey, agentId: agentKey };
    const r = await this.link.request('sessions.patch', { ...target, ...patch });
    if (guard) {
      confirmed(r, sessionKey);
      if ((label !== undefined && r.entry.label !== label) || (pinned !== undefined && !!(r.entry.pinned || r.entry.pinnedAt) !== !!pinned)) {
        throw fail('provider_error', 'OpenClaw did not confirm the new chat settings.');
      }
    }
    const last = this.prefs.get(sessionKey) || {};
    this.prefs.set(sessionKey, { model: model !== undefined ? model || null : last.model, effort: effort !== undefined ? effort || null : last.effort });
    return { ok: true };
  }
  async deleteSession(p) {
    const target = await current(this.link, p, 'delete');
    const r = await this.link.request('sessions.delete', { ...target, deleteTranscript: true });
    if (r?.ok !== true || r.deleted !== true || r.key !== p.sessionKey) throw fail('provider_error', 'OpenClaw did not confirm deletion. Your local copy was kept.');
    this.prefs.delete(p.sessionKey);
    return { ok: true, deleted: true };
  }
}
import { nativeSessions, current, confirmed } from './session-manager.js';
export { textOf };
