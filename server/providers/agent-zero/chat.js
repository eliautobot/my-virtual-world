// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Agent Zero External API (v2.16). api_message is one long, non-idempotent POST:
// a new context ID arrives with the answer, not with a submission receipt.
import { randomUUID } from 'node:crypto';
import { dropName, fileEcho, nativeBytes } from '../file-drop.js';
import { fail } from '../remote.js';

import * as native from './native.js';
const {validContext} = native;
export {validContext};
const missing = () => fail('not_found', 'This Agent Zero context is unavailable or expired. Check its ID or start a new chat.');
const busy = () => fail('busy', 'Agent Zero is already working in this chat. Wait for it to finish.');
const unavailable = () => fail('unavailable', 'Agent Zero did not confirm this chat. Check the connection and try again.');
const filePrompt = 'Please review the attached files.';
const uploadBudget = 24 * 1024 * 1024; // combined, before encoding; the API buffers all files in one JSON payload
const interrupted = 'Agent Zero may still be working. Check the native chat before sending again.';
const recover = 'Check Agent Zero. Open the original ID under Agent Providers → Contexts, or choose New chat to start separately.';

async function encode(files) {
  if (!Array.isArray(files) || files.length > 10)
    throw fail('bad_attachment', 'Send at most 10 attachments.');
  let total = 0;
  for (const f of files) {
    if (typeof f?.name !== 'string' || !f.name.trim() || !f.name.isWellFormed() ||
        /[\\/\u0000-\u001f\u007f]/.test(f.name) || !Number.isSafeInteger(f.size) || f.size < 0)
      throw fail('bad_attachment', 'Invalid attachment. The message was not sent.');
    total += f.size;
  }
  if (total > uploadBudget)
    throw fail('too_large', 'MVW can send up to 24 MiB per Agent Zero message. Your originals remain in MVW. Nothing was sent.');
  const attachments = [];
  for (const f of files) {
    // A0 writes to a single uploads directory with overwrite semantics, even before
    // it validates the target context. Use unique safe basenames, never local paths.
    const filename = 'mvo-' + randomUUID() + '-' + dropName(f).replace(/\.+$/, '');
    const bytes = await nativeBytes(f, uploadBudget);
    attachments.push({ filename, base64: bytes.toString('base64') });
  }
  return attachments;
}

// Exact v2.16 helpers/log.py user-content representation. Python counts Unicode
// code points, not UTF-16 units. The marker itself counts against the limit.
function logContent(text) {
  const max = 15000;
  if (text.length <= max) return text;
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  let hidden = chars.length - max;
  for (;;) {
    const marker = '\n\n<< ' + hidden + ' Characters hidden >>\n\n';
    const visible = max - marker.length;
    if (hidden === chars.length - visible) {
      const start = Math.floor(visible * 0.3);
      return chars.slice(0, start).join('') + marker + chars.slice(start - visible).join('');
    }
    hidden = chars.length - visible;
  }
}

// Keep only a digest in the mirror. Each send has fresh, random filenames, so
// different messages with identical visible text cannot inherit each other's files.
const uploadEcho = (names, content) => fileEcho(JSON.stringify([names, content]));

function receipt(log, message, names) {
  // The API can skip individual files silently. A response alone is not evidence.
  const clipped = logContent(message);
  const row = log.items.find(item => {
    const list = item?.kvps?.attachments;
    return item?.type === 'user' && (item.agentno == null || item.agentno === 0) &&
      (item.content === message || item.content === clipped) &&
      Array.isArray(list) && list.length === names.length && list.every((name, i) => name === names[i]);
  });
  return row && uploadEcho(names, row.content);
}

function refusal(e) {
  if (e?.status === 401 || e?.status === 403) return 'Agent Zero denied access. Check the External API key.';
  if (e?.status === 404) return missing().message;
  if (e?.status === 413) return 'Agent Zero refused this request as too large. Your originals remain in MVW.';
  if (e?.status === 400) return 'Agent Zero refused the request. Check the project, profile and chat lifetime.';
  if (e?.status === 429) return 'Agent Zero is rate limiting requests. Please wait and try again.';
  return null;
}

export class ZeroChat {
  constructor(link) {
    this.link = link;
    this.runs = new Map();
    this.current = new Set();
    this.controller = new AbortController();
  }

  async log(key, length) {
    if (!validContext(key)) throw missing();
    const { signal } = this.controller;
    if (signal.aborted) throw unavailable();
    let data;
    try {
      data = await this.link.request('/api_log_get', {
        method: 'POST', body: { context_id: key, length }, timeoutMs: 12000, signal,
      });
    } catch (err) {
      if (err?.status === 404) throw missing();
      if (err?.status === 401 || err?.status === 403) throw fail(err.status===401?'unauthorized':'forbidden',refusal(err));
      if (err?.status === 429) throw fail('rate_limit',refusal(err));
      throw unavailable();
    }
    if (signal.aborted || data?.context_id !== key || !Array.isArray(data.log?.items) ||
        typeof data.log.progress_active !== 'boolean') throw unavailable();
    const {items, start_position:start, total_items:total} = data.log;
    // v2.16 api_log_get slices the update journal at a row offset. Live edits
    // can put old rows in the requested tail. Reconstruct it using LogItem.no,
    // never an update array position, before checking a turn or file receipt.
    if (items.some(row => row?.no != null)) {
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(total) || start < 0 ||
          start !== Math.max(0,total-length) || total < start ||
          items.some(row => !Number.isSafeInteger(row?.no) || row.no < 0 || row.no >= total))
        throw unavailable();
      const ordered = items.filter(row => row.no >= start).sort((a,b) => a.no-b.no);
      if (ordered.length !== total-start || ordered.some((row,i) => row.no !== start+i))
        throw unavailable();
      return {...data.log, items:ordered, returned_items:ordered.length};
    }
    return data.log;
  }

  models(p) { return native.models(this.link,p); }
  patchSession(p) { return native.patchSession(this.link,p); }
  stop(p) { return native.stop(this,p); }

  async sessions({ sessionKey: key }) {
    if (native.enhanced(this.link)) {
      if (!key) return native.list(this.link);
      return {sessions:[(await native.details(this.link,key)).context]};
    }
    if (!key) return { sessions: [] }; // the external API cannot enumerate contexts
    const log = await this.log(key, 1);
    return { sessions: [{ key, title: 'Agent Zero · ' + key, running: this.current.has(key) || log.progress_active }] };
  }

  async history({ sessionKey: key }) {
    const details = native.enhanced(this.link) ? await native.details(this.link,key) : null;
    const log = await this.log(key, 1000);
    // Never surface internal agent thoughts, subordinate replies, tool args, environment
    // or raw log metadata. The endpoint is a tail, not a cursor-based chat archive.
    const messages = [];
    for (const item of log.items) {
      if (!item || (item.agentno != null && item.agentno !== 0) || typeof item.content !== 'string') continue;
      const user = item.type === 'user';
      if (!user && item.type !== 'response') continue;
      const files = item.kvps?.attachments;
      const uploaded = user && Array.isArray(files) && files.length && files.length <= 10 &&
        files.every(n => typeof n === 'string' && /^mvo-[a-f0-9-]{36}-[A-Za-z0-9._-]{1,160}$/.test(n));
      const filesOnly = uploaded && item.content === filePrompt;
      const ts = Number.isFinite(item.timestamp) ? Math.round(item.timestamp * 1000) : 0;
      messages.push({ role: user ? 'user' : 'assistant', text: filesOnly ? '' : item.content, ts,
        ...(uploaded ? { fileEcho:uploadEcho(files, item.content) } : {}) });
    }
    // For a partial tail, let the office merge its mirror rather than hiding older messages.
    return { messages, authoritative: log.start_position === 0 && log.total_items === log.items.length,
      ...(details ? {session:{model:details.selected},usage:details.usage} : {}),
      running: this.current.has(key) || (details ? details.context.running : log.progress_active) };
  }

  async run(p) {
    const { runId, input = '', attachments = [] } = p;
    const key = p.sessionKey === '@new' || p.sessionKey == null ? null : p.sessionKey;
    if (key !== null && !validContext(key)) throw missing();
    if (typeof input !== 'string' || (!input.trim() && !attachments?.length))
      throw fail('bad_request', 'Write something or attach files to send.');
    if (!runId || this.runs.has(runId) || this.current.has(key)) throw busy();
    if (this.controller.signal.aborted) throw unavailable();
    const run = { key, at: Date.now(), base: { runId, kind: 'agent-zero', connectionId: this.link.connectionId,
      agentKey: p.agent || p.agentKey || 'main', ...(key ? { sessionKey: key } : {}) } };
    this.runs.set(runId, run);
    if (key) this.current.add(key);
    try {
      const files = await encode(attachments);
      // A0 treats messages to an active agent as interventions. Check just before
      // posting; its public API does not provide an atomic idle-only submission.
      if (key && !native.enhanced(this.link)) {
        const prior = await this.log(key,1);
        if (prior.progress_active) throw busy();
        run.cursor = prior.total_items;
        run.guid = prior.guid;
      }
      if (this.controller.signal.aborted || Date.now() - run.at > (files.length ? 125000 : 20000))
        throw unavailable();
      const { lifetime = 24, profile, project } = this.link.config;
      const body = { message: input.trim() ? input : filePrompt, lifetime_hours: Number(lifetime),
        ...(key ? { context_id: key } : { ...(profile ? { agent_profile: profile } : {}), ...(project ? { project_name: project } : {}) }),
        ...(files.length ? { attachments: files } : {}) };
      if (native.enhanced(this.link)) await native.start(this,run,body,p.model);
      this.link.emit({ ...run.base, type: 'run.start', input });
      run.started = true;
      void this.submit(run, body);
      return { runId, ...(run.ticket ? {sessionKey:run.key} : {}) };
    } catch (err) {
      this.drop(run);
      throw err;
    }
  }

  async submit(run, body) {
    const message = body.message;
    const names = body.attachments?.map(a => a.filename);
    try {
      if (!run.ticket && run.key && run.guid && Number.isSafeInteger(run.cursor))
        this.watch(run, message, names || []);
      const response = run.ticket ? await native.follow(this,run) : await this.link.request('/api_message', {
        method: 'POST', body, timeoutMs: 15 * 60 * 1000, signal: this.controller.signal,
      });
      if (this.runs.get(run.base.runId) !== run) return;
      const key = response?.context_id;
      if (!validContext(key) || (run.key && key !== run.key) ||
          typeof response.response !== 'string' || !response.response.trim()) throw unavailable();
      const result = { status: 'ok', sessionKey: key, text: response.response };
      if (names) {
        // If the connection closes while reading the receipt, the reply and
        // context ID are still valid; do not turn this into an uncertain send.
        run.answered = { ...result, status:'error',
          error:'Agent Zero replied but did not confirm all attachments. Check the native chat. Your originals remain in MVW.' };
        const log = await this.log(key, 1000).catch(() => null);
        const echo = log && receipt(log, message, names);
        if (!echo) return this.end(run, run.answered);
        result.fileDelivery = { native: names.length, shared: 0 };
        result.fileEcho = echo;
      }
      this.end(run, result);
    } catch (err) {
      // Once a turn is accepted, even a 404 is a lost observation, never a refusal.
      const refused = !run.ticket && refusal(err);
      this.end(run, { status: 'error', ...(refused ? { refused:true, error:refused } :
        { error:'No confirmed reply. ' + (run.key ? interrupted : recover) }) });
    }
  }

  // Standard External API: an existing context exposes incremental LogItems.
  // Only a user item immediately at the captured offset can anchor this turn.
  // If anything is ambiguous rely solely on api_message's definitive result.
  watch(run,message,names) {
    const alive = () => this.runs.get(run.base.runId) === run && !run.answered;
    let failures = 0;
    const poll = async () => {
      if (!alive()) return;
      let log;
      try {
        log = await this.log(run.key,100);
        failures = 0;
      } catch (error) {
        // Retry only a transient read, never the original message.
        if (alive() && error.code === 'unavailable' && ++failures <= 2) schedule();
        return;
      }
      if (!alive() || log?.guid !== run.guid || !Number.isSafeInteger(log.start_position) ||
          log.start_position > run.cursor) return;
      const [first,...tail] = log.items.slice(run.cursor - log.start_position);
      if (first) {
        if (first.type !== 'user' || (first.agentno != null && first.agentno !== 0) || !first.id || (run.marker && first.id !== run.marker) ||
            first.content !== logContent(message) || JSON.stringify(first.kvps?.attachments)!==JSON.stringify(names) ||
            tail.some(row=>row?.type==='user')) return;
        run.marker = first.id;
        const last = tail.at(-1);
        const partial = tail.findLast(x=>x?.type==='response' && x.agentno===0);
        if (last) native.preview(this,run,last.agentno ? 'subagent' : last.type,partial?.content);
      }
      schedule();
    };
    const schedule = () => { run.timer = setTimeout(() => poll().catch(()=>{}),800); };
    schedule();
  }

  drop(run) {
    clearTimeout(run.timer);
    if (run.key) this.current.delete(run.key);
    this.runs.delete(run.base.runId);
  }

  end(run, result) {
    if (this.runs.get(run.base.runId) !== run) return;
    this.drop(run);
    this.link.emit({ ...run.base, type: 'run.end', ms: Date.now() - run.at, ...result });
  }

  close() {
    // Aborting a local wait cannot stop an A0 run. api_terminate_chat deletes it.
    this.controller.abort();
    for (const run of this.runs.values()) {
      if (run.started) this.end(run, run.answered || { status: 'interrupted',
        error: run.key ? interrupted : 'Agent Zero may still be working. ' + recover });
    }
  }
}
