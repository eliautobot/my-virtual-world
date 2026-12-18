// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Session approvals come in a reviewer-safe projection. Their audience session
// may differ from the source session. Never use the source for routing a card.
import crypto from 'node:crypto';

const fail = (code, message) => Object.assign(new Error(message), { code });
const kinds = ['exec', 'plugin', 'system-agent'];
const decisions = ['allow-once', 'allow-always', 'deny'];
const index = (key, id) => JSON.stringify([key, id]);

export function canReview(link) {
  if (!link.grants) return !link.local;
  return link.grants('operator.admin') || (!!link.identity && link.grants('operator.approvals'));
}

export class SessionReviews {
  constructor(chat) {
    this.chat = chat;
    this.open = new Map();
    this.changed = new Map();
    this.version = 0;
  }
  mark(k) {
    this.changed.delete(k);
    this.changed.set(k, ++this.version);
    if (this.changed.size > 2000) this.changed.delete(this.changed.keys().next().value);
  }
  replay(key, page, version, repeat) {
    if (!Array.isArray(page?.approvals) || (page.sessionKey && page.sessionKey !== key)) return;
    const seen = new Set();
    for (const a of page.approvals) {
      const k = index(key, a?.id);
      seen.add(k);
      // A newer event always wins over a snapshot still in transit.
      if (this.changed.get(k) > version) continue;
      this.frame({ sessionKey: key, approval: a, phase: 'pending' }, repeat);
    }
    if (page.truncated === false) {
      for (const [k, x] of this.open) {
        if (x.key === key && !seen.has(k) && !(this.changed.get(k) > version)) this.close(x, 'closed');
      }
    }
  }
  frame({ sessionKey: key, phase, approval: a }, repeat = false) {
    if (!key || typeof a?.id !== 'string' || !a.id) return;
    const pr = a.presentation || {};
    if (phase === 'terminal') {
      const k = index(key, a.id), x = this.open.get(k);
      this.mark(k);
      if (x && (!pr.kind || x.kind === pr.kind)) this.close(x, a.decision || a.status || 'closed');
      return;
    }
    if (phase !== 'pending' || (a.status && a.status !== 'pending') || !kinds.includes(pr.kind)) return;
    this.show(key, pr.kind, a, {
      command: pr.commandText, warningText: pr.warningText, title: pr.title,
      description: pr.description, toolName: pr.toolName || (pr.kind === 'system-agent' ? 'system-agent' : undefined),
      pluginId: pr.pluginId, allowedDecisions: pr.allowedDecisions,
    }, null, repeat);
  }
  // Legacy broadcasts are not a substitute for the authorized replay. Only
  // render one on our own run. Other clients see the safe session projection.
  legacy(evt) {
    const p = evt.payload, req = p.request || {}, kind = evt.event.startsWith('plugin') ? 'plugin' : 'exec';
    if (!p.id) return;
    if (evt.event.endsWith('resolved')) {
      for (const x of this.open.values()) if (x.id === p.id && kind === x.kind && (!req.sessionKey || x.key === req.sessionKey)) {
        this.close(x, p.decision || 'closed');
      }
      this.chat.outsideNeed(evt);
      return;
    }
    const runId = req.runId ? this.chat.ours(req.runId) : this.chat.bySession(req.sessionKey);
    const r = this.chat.runs.get(runId);
    if (!r || (req.sessionKey && r.key !== req.sessionKey)) { this.chat.outsideNeed(evt); return; }
    this.show(r.key, kind, p, req, runId);
  }
  show(key, kind, p, req, owner, repeat = false) {
    const chat = this.chat, id = String(p.id), k = index(key, id);
    const old = this.open.get(k);
    this.mark(k);
    if (!canReview(chat.link)) return;
    if (Number.isFinite(p.expiresAtMs) && p.expiresAtMs <= Date.now()) {
      if (old) this.close(old, 'expired');
      return;
    }
    if (old && old.kind !== kind) return;
    if (old && !old.r.tr.ended && !repeat) return;
    const options = Array.isArray(req.allowedDecisions)
      ? req.allowedDecisions.filter(d => decisions.includes(d)) : ['allow-once', 'deny'];
    if (!options.length) return;
    let runId = owner || chat.bySession(key), r = chat.runs.get(runId);
    if (!r || r.tr.ended) {
      const w = chat.watched.get(key);
      if (!w || w.until < Date.now()) return;
      const active = [...chat.foreign].find(([, f]) => f.key === key && !f.tr.ended && !f.synthetic);
      runId = active?.[0] || 'review-' + crypto.createHash('sha256').update(index(chat.link.connectionId, key)).digest('hex').slice(0, 32);
      r = active?.[1] || chat.follow(key, w, runId, true);
    }
    if (old) {
      if (old.r !== r) this.close(old, 'closed');
      else { clearTimeout(old.timer); r.tr.approvals.delete(id); }
    }
    const x = { key, runId, r, id, kind, options, expiresAt: p.expiresAtMs };
    this.open.set(k, x);
    r.approvals.set(id, kind);
    r.tr.approvalAsked(kind, { id, expiresAtMs: x.expiresAt, request: { ...req, allowedDecisions: options } });
    if (Number.isFinite(x.expiresAt)) {
      const expire = () => {
        if (this.open.get(k) !== x) return;
        const ms = x.expiresAt - Date.now();
        if (ms <= 0) { this.close(x, 'expired'); return; }
        x.timer = setTimeout(expire, Math.min(ms, 2147483647)); x.timer.unref?.();
      };
      expire();
    }
  }
  close(x, decision) {
    const k = index(x.key, x.id);
    if (this.open.get(k) !== x) return;
    this.open.delete(k);
    this.mark(k);
    clearTimeout(x.timer);
    const r = x.r;
    r.approvals.delete(x.id);
    r.tr.approvals.delete(x.id);
    if (r.tr.ended) return;
    const approved = decision === 'allow-once' || decision === 'allow-always' || decision === 'allowed';
    r.tr.emit({ type: 'approval.resolved', approvalId: x.id, approved, decision });
    if (r.synthetic && !r.approvals.size) {
      this.chat.foreign.delete(x.runId);
      r.tr.ended = true;
      r.tr.emit({ type: 'run.end', status: 'ok', text: '' });
    }
  }
  forget(r) {
    for (const x of this.open.values()) if (x.r === r) this.close(x, 'closed');
  }
  async approve({ runId, approvalId, approved, decision }) {
    const { chat } = this;
    const r = chat.runs.get(runId) || chat.foreign.get(runId);
    const x = r && this.open.get(index(r.key, approvalId));
    if (!x || x.r !== r || r.tr.ended || (Number.isFinite(x.expiresAt) && x.expiresAt <= Date.now())) {
      throw fail('stale', 'That approval is no longer pending. Refresh the conversation.');
    }
    if (!canReview(chat.link)) throw fail('forbidden', 'Review requires a paired OpenClaw device with approvals access.');
    const d = decision ?? (approved === true ? 'allow-once' : approved === false ? 'deny' : null);
    if (!x.options.includes(d)) throw fail('bad_request', 'That decision is not available for this approval.');
    if (x.saving) throw fail('busy', 'A decision is already being sent.');
    x.saving = true;
    try {
      const args = { id: x.id, decision: d };
      if (chat.link.offers('approval.resolve')) {
        const answer = await chat.link.request('approval.resolve', { ...args, kind: x.kind });
        if (answer?.applied === false) {
          this.close(x, answer.approval?.decision || answer.approval?.status || 'closed');
          throw fail('stale', 'OpenClaw reports that this approval has already closed.');
        }
      } else {
        if (x.kind === 'system-agent') throw fail('unsupported', 'This gateway does not support system approvals.');
        await chat.link.request(x.kind + '.approval.resolve', args);
      }
      this.close(x, d);
      return { ok: true, decision: d };
    } finally { x.saving = false; }
  }
}
