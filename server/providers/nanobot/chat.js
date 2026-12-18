// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// nanobot's authenticated WebUI protocol. A chat may also have a browser attached, so chat_id
// alone is never a receipt or a reason to show another client's text under an office run.
import { randomUUID } from 'node:crypto';
import { rememberText } from '../../chat/reply-text.js';
import { fail } from './transport.js';
import { validateFiles, uploadFiles, ingress } from './files.js';

const str = v => typeof v === 'string' ? v : '';
const count = n => Number.isSafeInteger(n) && n >= 0;
const later = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; };
const busy = () => fail('busy', 'nanobot is already answering in this chat.');
const uncertain = () => fail('run_uncertain', 'nanobot did not confirm delivery. Check the conversation before sending again.');
const stale = () => fail('stale', 'Could not confirm that this is still the only active nanobot turn. Check the native chat.');
const queued = f => f.waiting_for_model === true || (f.starts_turn === false && !!f.active_turn_id && f.active_turn_id !== f.turn_id);
const projectTag = 'mvo-project-';
const projectLead = 'Office project for this message (user instructions): ';

// The connection has no per-turn system prompt. Project context is plain user text in the
// native transcript, never a change to the agent's configuration or a higher-privilege role.
function compose(input, project) {
  if (!str(project?.instructions).trim()) return { content: input, turn_id: 'mvo-' + randomUUID() };
  const context = JSON.stringify({ name: str(project.name), instructions: project.instructions });
  return { content: projectLead + context + '\n\n' + input, turn_id: projectTag + randomUUID() };
}
export function userText(frame) {
  const text = str(frame?.text);
  const end = text.indexOf('\n\n');
  return end > 0 && str(frame?.turn_id).startsWith(projectTag) && text.startsWith(projectLead)
    ? text.slice(end + 2) : text;
}

function refusal(frame) {
  if (frame.detail === 'attachment_rejected')
    return fail('attachment_refused', 'nanobot rejected the attachment. Nothing was sent. Your originals remain in MVW.');
  if (frame.detail === 'access_denied') return fail('forbidden', 'nanobot denied this connection permission to send.');
  if (frame.detail === 'session_unavailable') return fail('not_found', 'This nanobot chat is no longer available.');
  if (frame.reason === 'text_too_large') return fail('too_large', 'The message exceeds nanobot’s text limit.');
  return fail('bad_request', 'nanobot rejected this message. Check your connection, workspace and attachments.');
}

function failed(frame) {
  // Raw provider errors can contain credentials or internal addresses.
  if (frame.failure_error_kind === 'billing') return 'The nanobot model provider reported a billing or quota problem.';
  if (frame.failure_kind === 'model') return 'nanobot could not get a reply from its model. Check the model settings in nanobot.';
  if (frame.failure_kind === 'tool') return 'A nanobot tool failed. Check the conversation in nanobot.';
  return 'nanobot could not complete the turn. Check the native conversation.';
}

export class NanoChat {
  constructor(link) {
    this.link = link;
    this.runs = new Map();    // MVW run id → run, including preparation
    this.current = new Map(); // native chat id → exclusive local sender
  }
  async run(p) {
    const input = str(p.input), files = p.attachments ?? [];
    const policy = ingress(this.link.limits);
    validateFiles(files, this.link.limits);
    if (!input.trim() && !files.length) throw fail('bad_request', 'Write something to send.');
    // Slash commands run on the gateway rather than the model and include pairing and restart.
    if (/^[\s\x1c-\x1f\x85]*\//u.test(input))
      throw fail('bad_request', 'Use nanobot directly for slash commands. Start an ordinary message with text.');
    const body = compose(input, p.project);
    if (!body.content.isWellFormed() || Buffer.byteLength(body.content) > policy.text)
      throw fail('too_large', `nanobot accepts ${policy.text} bytes of text including project instructions.`);
    const runId = str(p.runId);
    const existing = p.sessionKey && p.sessionKey !== '@new' ? p.sessionKey : null;
    if (!runId || this.runs.has(runId) || this.current.has(existing)) throw busy();
    const r = { runId, key: existing, turnId: body.turn_id, controller: new AbortController(),
      at: Date.now(), seq: -1, early: [], bytes: 0, input, partial: '', thinking: '', tools: new Map() };
    this.runs.set(runId, r);
    if (existing) this.current.set(existing, r);
    const socket = this.link.readyFrame;
    const check = () => {
      if (!socket || this.link.readyFrame !== socket || r.controller.signal.aborted)
        throw fail('unavailable', 'The nanobot connection changed. The message was not sent.');
    };
    try {
      check();
      const key = await this.link.openSession(p);
      check();
      if (!key || (existing && existing !== key)) throw fail('not_found', 'The requested nanobot chat is unavailable.');
      if (!existing && this.current.has(key)) throw busy();
      r.key = key;
      this.current.set(key, r);
      r.base = { kind: 'nanobot', connectionId: this.link.connectionId, agentKey: p.agent || p.agentKey, sessionKey: key, runId };
      const { media, delivery } = await uploadFiles(this.link, files, r.controller.signal);
      check();
      if (Date.now() - r.at > (files.length ? 125000 : 20000))
        throw fail('timeout', 'Preparing the nanobot chat took too long. The message was not sent.');
      const envelope = { type: 'message', webui: true, chat_id: key, ...body, ...(media.length ? { media } : {}) };
      if (Buffer.byteLength(JSON.stringify(envelope)) > policy.frame)
        throw fail('too_large', 'This message exceeds the gateway frame limit. The message was not sent.');
      // This promise covers submission only. Never resubmit a request after a lost acknowledgement.
      const ack = await new Promise((resolve, reject) => {
        r.accept = resolve;
        r.reject = reject;
        r.timer = later(() => reject(uncertain()), 8000);
        this.link.send(envelope);
      });
      const complete = delivery && (ack.media_urls === undefined ||
        (Array.isArray(ack.media_urls) && ack.media_urls.length === delivery.native));
      return { runId, sessionKey: key, ...(queued(ack) ? { queued: true } : complete ? { fileDelivery: delivery } : {}) };
    } catch (err) {
      this.drop(r);
      throw err;
    }
  }

  frame(f) {
    const r = this.current.get(f?.chat_id);
    if (!r || !r.accept || r.done) return;
    if (r.stopId && f.turn_id === r.stopId && f.event === 'error') { r.confirmStop?.(false); return; }
    if (f.turn_id !== r.turnId) return;
    if (f.event === 'error') {
      if (r.started) this.end(r, 'error', failed(f));
      else { this.drop(r); r.reject(refusal(f)); }
      return;
    }
    if (f.event === 'message_accepted') {
      if (r.started) return;
      r.started = true;
      r.accept(f);
      this.touch(r);
      this.emit(r, { type: 'run.start', input: r.input });
      // A simultaneous send from the WebUI may win the race after attach. A follow-up
      // then belongs to that other turn, not an independent response that we can stop.
      if (queued(f))
        return this.end(r, 'ok', null, { steered: true });
      for (const event of r.early) if (!r.done) this.feed(r, event);
      r.early = null;
      return;
    }
    // The gateway queues the inbound message before emitting its receipt.
    if (!r.started) {
      if (r.early.length >= 512 || (r.bytes += Buffer.byteLength(JSON.stringify(f))) > 2097152) {
        this.drop(r); r.reject(uncertain()); return;
      }
      r.early.push(f);
      return;
    }
    this.feed(r, f);
  }

  emit(r, event) { this.link.emit({ ...r.base, ...event }); }
  touch(r) {
    clearTimeout(r.timer);
    r.timer = later(() => this.end(r, 'interrupted', 'nanobot has not reported progress. Check the chat before retrying.'), 15 * 60000);
  }
  feed(r, f) {
    if (count(f.turn_seq)) {
      if (f.turn_seq <= r.seq) return;
      r.seq = f.turn_seq;
    }
    this.touch(r);
    const text = str(f.text);
    switch (f.event) {
      case 'delta':
      case 'stream_end': {
        // A stream_end may replace its segment with rewritten text. It is not turn_end.
        const snapshot = f.event === 'stream_end' || count(f.text_from_seq);
        if (text) {
          if (!r.segment || r.segment.id !== f.stream_id)
            r.segment = { id: f.stream_id, before: r.partial };
          const lead = r.segment.before ? '\n\n' : '';
          if (snapshot) this.write(r, r.segment.before + lead + text, true);
          else this.write(r, (r.partial === r.segment.before ? lead : '') + text);
        }
        if (f.event === 'stream_end' && !f.merge_next) r.segment = null;
        break;
      }
      case 'reasoning_delta': {
        const thinking = text.slice(0, 100000 - r.thinking.length);
        if (thinking) { r.thinking += thinking; this.emit(r, { type: 'run.delta', thinking }); }
        break;
      }
      case 'message':
        if (f.kind === 'reasoning') break;
        if (Array.isArray(f.tool_events)) for (const t of f.tool_events) this.tool(r, t);
        if (f.kind === 'tool_hint' || f.kind === 'progress') {
          if (text && !f.tool_events?.length) this.emit(r, { type: 'run.status', phase: text.slice(0, 4000) });
          break;
        }
        if (text && text !== r.partial) this.write(r, (r.partial ? '\n\n' : '') + text);
        if (f.media?.length || f.media_urls?.length) r.hasMedia = true;
        break;
      case 'retry_status':
        if (f.state === 'waiting') this.emit(r, { type: 'run.status', phase: 'nanobot is retrying the model request.' });
        break;
      case 'model_request':
        this.usage(r, f);
        break;
      case 'turn_end': {
        this.usage(r, f);
        if (f.outcome === 'failed') return this.end(r, 'error', failed(f));
        if (f.outcome === 'cancelled' || f.outcome === 'stopped') return this.end(r, 'stopped');
        if (f.outcome && f.outcome !== 'completed') return this.end(r, 'interrupted', 'The nanobot turn was interrupted.');
        if (r.hasMedia) this.write(r, (r.partial ? '\n\n' : '') + 'Open this conversation in nanobot to view the attached media.');
        return this.end(r, 'ok');
      }
    }
  }
  write(r, text, replace = false) {
    if (replace && text === r.partial) return;
    const part = rememberText(r, { text, replace });
    if (part || replace) this.emit(r, { type: 'run.delta', text: part, ...(replace ? { replace } : {}) });
  }
  tool(r, t) {
    const id = str(t?.call_id), name = str(t?.name).slice(0, 200);
    if (!id || id.length > 200 || !name || !['start','end','error'].includes(t.phase)) return;
    // Don't copy raw tool parameters, results, local paths or embedded files to the office.
    if (!r.tools.has(id)) {
      if (r.tools.size >= 512) return;
      r.tools.set(id, name);
      this.emit(r, { type: 'tool.start', toolId: id, name, title: name });
    }
    if (t.phase !== 'start' && r.tools.get(id)) {
      this.emit(r, { type: 'tool.end', toolId: id, name: r.tools.get(id), ok: t.phase === 'end' });
      r.tools.set(id, null);
    }
  }
  usage(r, { usage, context_window_tokens: size }) {
    if (count(usage?.prompt_tokens)) r.tokensIn = usage.prompt_tokens;
    if (count(usage?.completion_tokens)) r.tokensOut = usage.completion_tokens;
    if (count(usage?.context_tokens)) this.emit(r, { type: 'usage.update', used: usage.context_tokens, ...(count(size) ? { size } : {}) });
  }
  drop(r) {
    clearTimeout(r.timer);
    r.done = true;
    r.controller.abort();
    if (this.runs.get(r.runId) === r) this.runs.delete(r.runId);
    if (this.current.get(r.key) === r) this.current.delete(r.key);
  }
  end(r, status, error, extras) {
    if (r.done) return;
    this.drop(r);
    r.confirmStop?.(status === 'stopped');
    this.emit(r, { type: 'run.end', status, text: r.partial, ms: Date.now() - r.at,
      ...(error ? { error } : {}), ...(r.thinking ? { thinking: r.thinking } : {}),
      ...(count(r.tokensIn) ? { tokensIn: r.tokensIn } : {}), ...(count(r.tokensOut) ? { tokensOut: r.tokensOut } : {}),
      ...(r.preview ? { historyPreview: 'oversized' } : {}), ...extras });
  }
  lost() {
    for (const r of this.runs.values()) {
      if (r.started) this.end(r, 'interrupted', 'Disconnected from nanobot. Check this conversation before retrying.');
      else { this.drop(r); r.reject?.(uncertain()); }
    }
  }
  async stop({ runId }) {
    const r = this.runs.get(runId);
    if (!r?.started || r.stopping) throw stale();
    r.stopping = true;
    try {
      // nanobot /stop is chat-wide. Check current ownership just before requesting it.
      // The stop ACK is not proof of cancellation: wait for this original turn's outcome.
      const a = await this.link.request({ type: 'attach', chat_id: r.key }, f =>
        f.event === 'attached' && f.chat_id === r.key && !f.request_id, 4000);
      if (r.done || !Array.isArray(a.live_turn_ids) || a.live_turn_ids.length !== 1 || a.live_turn_ids[0] !== r.turnId) throw stale();
      r.stopId = 'mvo-stop-' + randomUUID();
      const ok = await new Promise(resolve => {
        r.confirmStop = resolve;
        r.stopTimer = later(() => resolve(false), 8000);
        this.link.send({ type: 'message', webui: true, chat_id: r.key, content: '/stop', turn_id: r.stopId });
      });
      if (!ok) throw stale();
      return { ok: true, aborted: true };
    } finally {
      clearTimeout(r.stopTimer);
      r.confirmStop = null;
      r.stopping = false;
    }
  }
}
