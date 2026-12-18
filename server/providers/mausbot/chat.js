// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// One native task = one session (key: threadId), sent to explicitly without switching tasks on other clients.
import { worldPage } from '../world-page.js';
import { randomUUID } from 'node:crypto';
import { nativeBytes } from '../file-drop.js';
import { PAGE_BYTES } from '../../chat/history-pages.js';
import { LinkActivity } from './activity.js';
import { Turn, list, str, valid, fail, modelRef, effortOf, busy, sessionOf, catalog, historyOf, userText, projectTurn, attribute, mediaOf, answerText } from './translate.js';

const lazy = key => !key || key === '@new';
function id(value) {
  if (!valid(value)) throw fail('bad_request', 'Invalid MausBot identifier.');
  return value;
}
const botPath = bot => '/api/bots/' + id(bot);
const threadPath = key => '/api/threads/' + id(key);
const taskPath = (bot, key) => botPath(bot) + '/tasks/' + id(key);
const unavailable = () => fail('not_found', 'This MausBot thread is no longer available to that bot.');
const lost = () => fail('not_found', 'This request is no longer waiting.');
const later = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; };
const ACTIVE_CHECK_MS = 12000, OFFLINE_GRACE_MS = 120000;

export class LinkChat {
  constructor(link, { emit, kind = 'mausbot' }) {
    Object.assign(this, { link, emit, kind });
    this.activity = new LinkActivity(link, { emit, kind });
    this.runs = new Map();    // office run id -> turn
    this.current = new Map(); // native thread id -> turn
    this.watched = new Map();
  }

  // The generic thread endpoints also address channels and other bots. Check the authenticated
  // bot-specific read before entering one, even for media, history and an observed external chat.
  async task(bot, key) {
    id(key);
    // The app's paired 'client' scope includes the bot's own task list but not the
    // separate paged thread route. Either source must attest membership before use.
    const task = this.link.admin
      ? (await this.link.request('GET', botPath(bot) + '/threads/' + key))?.thread
      : list((await this.bot(bot)).tasks).find(t => t?.threadId === key);
    if (task?.threadId !== key) throw unavailable();
    return task;
  }
  async bot(agentKey) {
    const { bot } = await this.link.request('GET', botPath(agentKey) + '?messages=0');
    if (bot?.id !== agentKey || bot.hidden) throw unavailable();
    return bot;
  }
  async sessions({ agentKey, limit = 200 }) {
    const bot = await this.bot(agentKey);
    const sessions = list(bot.tasks).filter(t => valid(t?.threadId) && t.archivedAt == null && !t.routineRunId)
      .map(sessionOf).sort((a, b) => b.updatedAt - a.updatedAt);
    return { sessions: sessions.slice(0, Math.min(200, limit)) };
  }
  async models({ agentKey }) {
    const [bot, data] = await Promise.all([this.bot(agentKey), this.link.request('GET', '/api/instances')]);
    return { default: modelRef(bot.modelSelection), models: [...catalog(data.instances).values()].map(m => m.view) };
  }
  async change({ agentKey, model, effort, label }, task) {
    const body = {};
    if (label !== undefined) body.title = str(label);
    if (model !== undefined || effort !== undefined) {
      const current = task.modelSelection;
      const target = model === null ? (await this.bot(agentKey)).modelSelection : current;
      const ref = model || modelRef(target);
      const level = effort === undefined && ref === modelRef(target) ? effortOf(target) : effort;
      if (ref !== modelRef(current) || (level || null) !== effortOf(current)) {
        const fields = catalog((await this.link.request('GET', '/api/instances')).instances).get(ref);
        if (!fields || (level && !fields.view.effort?.some(x => x.id === level))) throw fail('bad_request', 'Choose an available MausBot model and thinking level.');
        body.modelSelection = { ...fields.selection, ...(level ? { [fields.field]: level } : {}) };
        body.requireAvailableModel = true;
      }
    }
    if (!Object.keys(body).length) return task;
    const res = await this.link.request('PATCH', taskPath(agentKey, task.threadId), body);
    if (!res?.task || res.task.threadId !== task.threadId) throw unavailable();
    return res.task;
  }
  async patchSession(p) {
    if (lazy(p.sessionKey)) return { ok: false };
    await this.change(p, await this.task(p.agentKey, p.sessionKey));
    return { ok: true };
  }
  async archive({ agentKey, sessionKey }) {
    const res = await this.link.request('PATCH', taskPath(agentKey, sessionKey), { archivedAt: Date.now() });
    if (res?.task?.threadId !== sessionKey || !res.task.archivedAt) throw fail('unavailable', 'MausBot did not archive that thread.');
    return { archived: true };
  }
  async deleteSession({ agentKey, sessionKey }) {
    if (!lazy(sessionKey)) {
      await this.link.request('DELETE', taskPath(agentKey, sessionKey));
      this.unwatch({ sessionKey });
    }
    return { ok: true };
  }

  // The wire pages include *all* branches. Follow parentId from the active leaf, carrying that
  // branch cursor (not just the timestamp) across pages. A stale boundary asks the client to reload.
  async history({ agentKey, sessionKey: key, historyPage, page }) {
    if (page && !historyPage) return worldPage(page, h => this.history({agentKey,sessionKey:key,historyPage:h}));
    if (lazy(key)) return { messages: [], authoritative: true };
    const task = await this.task(agentKey, key);
    const reset = { messages: [], authoritative: true, historyPage: { reset: true } };
    let { before, parent } = historyPage?.before || {};
    const messages = [], seen = new Set(), cursors = new Set();
    let bytes = 0, next = null;
    do {
      if (cursors.has(before)) return reset;
      cursors.add(before);
      const page = await this.link.request('GET', threadPath(key) + '/messages?limit=200' + (before ? '&before=' + id(before) : ''));
      if (!Array.isArray(page?.messages)) throw unavailable();
      if (!before) parent = page.activeLeafId || page.messages.at(-1)?.id;
      for (const m of page.messages.reverse()) {
        if (!valid(m?.id) || (parent && m.id !== parent)) continue;
        if (seen.has(m.id)) return reset;
        seen.add(m.id);
        const row = historyOf(m);
        if (row) {
          bytes += Buffer.byteLength(JSON.stringify(row));
          if (historyPage && messages.length && (messages.length >= historyPage.limit || bytes > PAGE_BYTES)) {
            next = { before, parent: m.id }; break;
          }
          messages.push(row);
        }
        before = m.id;
        parent = m.parentId;
        if (parent === null) break;
      }
      if (next || parent === null || !page.hasMore) break;
      const cursor = page.messages.at(-1)?.id;
      if (!valid(cursor)) return reset;
      before = cursor;
    } while (true);
    if (!next && parent && historyPage?.before) return reset;
    return { messages: messages.reverse(), authoritative: true, ...(historyPage ? { historyPage: { next } } : {}),
      session: { model: modelRef(task.modelSelection), effort: effortOf(task.modelSelection) },
      running: busy(task) || this.current.has(key) };
  }

  async media({ agentKey, sessionKey: key, ref }) {
    const match = /^([\w-]+):(screen|\d+)$/.exec(str(ref?.source));
    if (!match) throw fail('bad_request', 'Invalid MausBot media reference.');
    await this.task(agentKey, key);
    const [, mid, part] = match, path = threadPath(key) + '/messages/' + id(mid);
    if (part === 'screen') return this.link.bytes(path + '/image');
    const page = await this.link.request('GET', threadPath(key) + '/messages?limit=1&around=' + mid);
    const file = list(page?.messages).find(m => m?.id === mid && m.role === 'bot')?.attachments?.[Number(part)];
    if (!str(file?.path)) throw fail('not_found', 'That message no longer shares this file.');
    return this.link.request('POST', path + '/file', { path: file.path }, { bytes: true, timeoutMs: 80000 });
  }
  async upload(files) {
    const refs = [];
    for (const f of list(files)) {
      const image = /^image\//.test(f.mime), name = str(f.name) || 'attachment';
      if (f.size > (image ? 10 : 100) * 1024 * 1024) throw fail('too_large', 'This file exceeds MausBot’s upload limit.');
      const url = (image ? '/api/attachments?' : '/api/files?name=' + encodeURIComponent(name) + '&') + 'uploadId=' + randomUUID();
      const saved = await this.link.request('POST', url, await nativeBytes(f,(image ? 10 : 100)*1024*1024), { mime: f.mime, timeoutMs: 60000 });
      if (!str(saved?.path) || (Number.isFinite(saved.size) && saved.size!==f.size)) throw fail('unavailable', 'MausBot did not accept this attachment.');
      refs.push('<attached-' + (image ? 'image' : 'file') + ' path="' + attribute(saved.path) + '" name="' + attribute(name) + '" />');
    }
    return refs;
  }

  // Create a native thread lazily. The user's active desktop thread is never changed. The send id
  // is one-shot: an ambiguous network failure must not create another turn or a second thread.
  async run(p) {
    const bot = id(p.agentKey), runId = String(p.runId);
    const files = list(p.attachments);
    if (files.some(f=>f.size>(/^image\//.test(f.mime) ? 10 : 100)*1024*1024))
      throw fail('too_large', 'MausBot accepts files up to 100 MB and images up to 10 MB. Your originals are in MVW. Nothing was sent.');
    if (files.filter(f => /^image\//.test(f.mime)).reduce((n, f) => n + f.size, 0) > 40 * 1024 * 1024) {
      throw fail('too_large', 'MausBot takes at most 40 MB of pictures in a turn.');
    }
    const fresh = lazy(p.sessionKey);
    let task = fresh ? null : await this.task(bot, p.sessionKey);
    if (task && (busy(task) || this.current.has(p.sessionKey))) throw fail('busy', 'Wait for the current MausBot turn to finish.');
    const input = [str(p.input), ...await this.upload(files)].filter(Boolean).join('\n\n');
    if (!input.trim()) throw fail('bad_request', 'Write something to send.');
    const { sendId, text } = projectTurn(p.project, randomUUID(), input);
    if (fresh) {
      const res = await this.link.request('POST', botPath(bot) + '/tasks', { select: false, sendId });
      task = res?.task;
      if (!valid(task?.threadId) || res.bot?.id !== bot) throw unavailable();
    }
    const key = task.threadId;
    // Null preferences on run mean use the native thread's own model, not reset its choices.
    if (p.model || p.effort) task = await this.change({ agentKey: bot, ...(p.model ? { model: p.model } : {}), ...(p.effort ? { effort: p.effort } : {}) }, task);
    if (this.current.has(key)) throw fail('busy', 'MausBot is already answering in this thread.');
    const r = this.register(bot, p.agent, key, runId);
    r.sendId = sendId;
    r.early = [];
    try {
      // Do not interpret ordinary chat text ("yes", "ok") as a pending tool decision.
      const reply = await this.link.request('POST', botPath(bot) + '/messages', { text, threadId: key, sendId, answer: 'never', followUp: 'queue' });
      if (r.done) throw fail('run_uncertain', 'The connection closed while sending the message.');
      if (reply?.threadId !== key || (!valid(reply?.message?.id) && !valid(reply?.queueId))) {
        throw fail('run_uncertain', 'MausBot did not confirm the message in the requested thread.');
      }
      r.messageId = reply.message?.id;
      r.queueId = reply.queueId;
      this.out(r, { type: 'run.start', input: str(p.input) });
      const early = r.early;
      r.early = null;
      for (const event of early) if (!r.done) this.feed(r, event);
      if (!r.done) this.checkSoon(r, ACTIVE_CHECK_MS);
      return { runId, sessionKey: key, ...(r.queueId ? {queued:true} : files.length ? {fileDelivery:{native:files.length,shared:0}} : {}) };
    } catch (e) {
      this.drop(r);
      if (e.code === 'timeout' || e.code === 'unreachable') throw fail('run_uncertain', 'Lost contact with MausBot while sending this message.');
      throw e;
    }
  }
  register(bot, agent, key, runId, outside = false) {
    const base = { kind: this.kind, connectionId: this.link.connectionId, agentKey: String(agent || bot), sessionKey: key, runId };
    const r = { base, bot, key, runId, outside, early: null, done: false, checks: 0, seq: new Set() };
    r.turn = new Turn(e => this.out(r, e));
    this.current.set(key, r); this.runs.set(runId, r);
    return r;
  }
  out(r, e) { if (!r.done) this.emit({ ...r.base, ...e }); }
  drop(r) {
    clearTimeout(r.timer);
    r.done = true;
    this.runs.delete(r.runId);
    if (this.current.get(r.key) === r) this.current.delete(r.key);
  }
  finish(r, status, error, details = {}) {
    if (r.done) return;
    for (const ask of r.turn.pending.keys()) r.turn.resolve(ask, 'cancelled');
    this.out(r, { type: 'run.end', status, text: r.turn.text,
      ms: Date.now() - r.turn.startedAt, ...(r.turn.thinking ? { thinking: r.turn.thinking } : {}),
      ...(error ? { error } : {}), ...r.turn.meter, ...details });
    this.drop(r);
  }
  onReady() {
    clearTimeout(this.offline);
    this.activity.onReady();
    for (const r of this.runs.values()) this.checkSoon(r, 150);
  }
  onDown() {
    this.activity.onDown();
    clearTimeout(this.offline);
    for (const r of this.runs.values()) { clearTimeout(r.timer); r.timer = null; }
    if (this.runs.size) this.offline = later(() => this.close('MausBot was disconnected.'), OFFLINE_GRACE_MS);
  }
  close(reason) {
    this.activity.onDown();
    clearTimeout(this.offline);
    for (const r of this.runs.values()) this.finish(r, 'interrupted', reason);
    this.watched.clear();
  }
  onEvent(frame) {
    if (frame.kind === 'bot.deleted') {
      this.activity.onEvent(frame);
      for (const r of this.runs.values()) if (r.bot === frame.botId) this.finish(r, 'interrupted', 'The bot was removed.');
      return;
    }
    if (frame.kind === 'bot') {
      this.activity.onEvent(frame);
      for (const t of list(frame.bot?.tasks)) {
        const r = this.current.get(t?.threadId);
        if (r && r.bot === frame.bot.id && !r.early && !busy(t)) this.checkSoon(r, 200);
      }
      return;
    }
    if (!['runtime', 'message', 'message.patch'].includes(frame.kind)) return;
    const event = frame.kind === 'runtime' ? frame.event : null;
    const key = event?.threadId || frame.threadId;
    const w = this.watched.get(key);
    if (w && w.until < Date.now()) this.watched.delete(key);
    let r = this.current.get(key);
    if (!r && this.watched.has(key)) {
      if (frame.kind === 'message' && frame.message?.role === 'user') w.input = frame.message;
      if (event?.type !== 'turn.started' && !(w.midway && ['item.started', 'content.delta'].includes(event?.type))) return;
      r = this.register(w.bot, w.agent, key, randomUUID(), true);
      r.messageId = w.input?.id;
      this.out(r, { type: 'run.start', outside: true, input: userText(w.input) });
      w.input = null;
      this.checkSoon(r, ACTIVE_CHECK_MS);
    }
    if (!r) return;
    // The stream is independent of the HTTP receipt, and may be faster than it.
    if (r.early) { if (r.early.length < 512) r.early.push(frame); return; }
    this.feed(r, frame);
  }
  feed(r, frame) {
    if (frame.kind === 'runtime') {
      const e = frame.event;
      if (!e || r.queueId || (r.turnId && e.turnId && r.turnId !== e.turnId)) return;
      if (e.eventId) {
        if (r.seq.has(e.eventId)) return;
        r.seq.add(e.eventId);
        if (r.seq.size > 4096) r.seq.delete(r.seq.values().next().value);
      }
      if (e.turnId && !r.turnId) r.turnId = e.turnId;
      r.turn.feed(e);
      if (r.turn.end || e.type === 'runtime.error') this.checkSoon(r, 160);
      return;
    }
    const m = frame.message;
    if (!m) return;
    if (r.queueId && m.sendId === r.sendId && m.role === 'user') { r.messageId = m.id; r.queueId = null; }
    if (r.queueId || (m.requestMessageId && r.messageId && m.requestMessageId !== r.messageId) ||
      (m.turnId && r.turnId && m.turnId !== r.turnId)) return;
    if (m.role === 'bot' && m.kind === 'options' && m.card) r.turn.card(m.card);
    if (m.turnTerminal || (m.id === r.messageId && m.requestPending === false)) this.checkSoon(r, 120);
  }

  // SSE is the live view. Reconcile completion and interrupted streams against the stored turn,
  // keyed by the actual receipt, never by "the most recent assistant message".
  checkSoon(r, ms) {
    if (r.done || r.early || !this.link.connected) return;
    const deadline = Date.now() + ms;
    if (r.timer && r.deadline <= deadline) return;
    clearTimeout(r.timer);
    r.deadline = deadline;
    r.timer = later(async () => {
      r.timer = null;
      if (r.checking) return;
      r.checking = true;
      try {
        await this.reconcile(r); r.checks = 0;
      } catch (e) {
        if (++r.checks >= 3 || ['not_found', 'forbidden', 'pair_again'].includes(e.code)) this.finish(r, 'interrupted', e.message);
      } finally {
        r.checking = false;
        if (!r.done) this.checkSoon(r, ACTIVE_CHECK_MS);
      }
    }, ms);
  }
  async reconcile(r) {
    const task = await this.task(r.bot, r.key);
    if (r.done || !this.link.connected) return;
    const page = await this.link.request('GET', threadPath(r.key) + '/messages?limit=200');
    if (r.done || !this.link.connected) return;
    const rows = list(page?.messages);
    const user = rows.find(m => m?.role === 'user' && (m.id === r.messageId || (r.sendId && m.sendId === r.sendId)));
    if (user) { r.messageId = user.id; r.queueId = null; }
    const own = rows.filter(m => m?.role === 'bot' && (m.requestMessageId && r.messageId ?
      m.requestMessageId === r.messageId : r.turnId && r.turnId === m.turnId));
    for (const m of own) if (m.card && m.kind === 'options') r.turn.card(m.card);
    const end = own.findLast(m => m.turnTerminal), failed = own.findLast(m => m.turnSucceeded === false || (m.tool?.terminal && m.tool.ok === false));
    if (busy(task) && !end && !r.turn.end) return;
    if (!r.turn.end && !end && !failed && !r.stopping && !r.settling) {
      r.settling = true; this.checkSoon(r, 1000); return;
    }
    const media = own.flatMap(mediaOf), text = own.filter(m => m.kind === 'text' && str(m.text)).map(m => m.text).join('\n\n');
    const words = text || r.turn.text;
    const status = r.stopping || r.turn.end === 'stopped' ? 'stopped' :
      failed || r.turn.end === 'error' || task.activity === 'dead' ? 'error' :
        words || media.length || r.turn.end === 'ok' ? 'ok' : 'interrupted';
    const error = status === 'error' ? r.turn.error || str(failed?.tool?.name) || 'MausBot could not complete the turn.' :
      status === 'interrupted' ? 'MausBot stopped before confirming a reply.' : null;
    const usage = task.usage?.lastTurn;
    this.finish(r, status, error, { text: words, ...(media.length ? { media } : {}),
      ...(task.title ? { title: str(task.title) } : {}), ...(modelRef(task.modelSelection) ? { model: modelRef(task.modelSelection) } : {}),
      ...(effortOf(task.modelSelection) ? { effort: effortOf(task.modelSelection) } : {}),
      ...(Number.isFinite(usage?.input) ? { tokensIn: usage.input } : {}), ...(Number.isFinite(usage?.output) ? { tokensOut: usage.output } : {}) });
  }

  async stop({ runId }) {
    const r = this.runs.get(runId);
    if (!r) return { ok: false };
    r.stopping = true;
    try {
      if (r.queueId) await this.link.request('DELETE', botPath(r.bot) + '/queue/' + id(r.queueId), { threadId: r.key });
      else await this.link.request('POST', botPath(r.bot) + '/interrupt', { threadId: r.key, ...(r.turnId ? { turnId: r.turnId } : {}) });
      this.finish(r, 'stopped');
      return { ok: true };
    } catch (e) { r.stopping = false; throw e; }
  }
  async respond(r, requestId, behavior, extras) {
    const body = { requestId, behavior, ...extras };
    const result = await this.link.request('POST', threadPath(r.key) + '/respond', body);
    if (!result?.ok || ['unavailable', 'undelivered', 'expired'].includes(result.outcome)) throw lost();
    r.turn.resolve(requestId, behavior);
    return { ok: true };
  }
  async approve({ runId, approvalId, approved, decision }) {
    const r = this.runs.get(runId);
    if (r?.turn.pending.get(approvalId)?.request.type !== 'approval.requested') throw lost();
    if (decision && !['allow-once', 'deny'].includes(decision)) throw fail('bad_request', 'Choose allow once or deny.');
    const allow = decision ? decision === 'allow-once' : approved === true;
    await this.respond(r, approvalId, allow ? 'allow' : 'deny');
    return { ok: true, decision: allow ? 'allow-once' : 'deny' };
  }
  async answer({ runId, questionId, answers, cancel }) {
    const r = this.runs.get(runId), ask = r?.turn.pending.get(questionId);
    if (ask?.request.type !== 'question.requested') throw lost();
    return cancel ? this.respond(r, questionId, 'deny') :
      this.respond(r, questionId, 'answer', { message: answerText(ask.request, answers, ask.structured) });
  }

  async watch({ agentKey, agent, sessionKey: key, ms = 150000, midway = false }) {
    if (lazy(key)) return { ok: false };
    const now = Date.now();
    for (const [k, w] of this.watched) if (w.until < now) this.watched.delete(k);
    const task = await this.task(agentKey, key);
    const w = this.watched.get(key);
    this.watched.set(key, { bot: agentKey, agent, until: Math.max(w?.until || 0, now + Math.min(600000, ms)),
      midway: !!(midway || w?.midway), input: w?.input });
    if (busy(task) && !this.current.has(key)) {
      const history = await this.link.request('GET', threadPath(key) + '/messages?limit=200');
      if (!this.current.has(key) && this.watched.has(key) && this.link.connected) {
        const rows = list(history?.messages), user = rows.findLast(m => m.role === 'user' && m.requestPending);
        if (user) {
          const r = this.register(agentKey, agent, key, randomUUID(), true);
          r.messageId = user.id;
          this.out(r, { type: 'run.start', outside: true, input: userText(user) });
          for (const m of rows) if (m?.requestMessageId === user.id && m.card) r.turn.card(m.card);
          this.checkSoon(r, ACTIVE_CHECK_MS);
        }
      }
    }
    return { ok: true };
  }
  unwatch({ sessionKey }) {
    this.watched.delete(sessionKey);
    const r = this.current.get(sessionKey);
    if (r?.outside) this.finish(r, 'interrupted', 'No longer following this MausBot turn.');
    return { ok: true };
  }
}
