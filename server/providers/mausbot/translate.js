// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Translation only. Whitelist fields from the desktop protocol, not whole SSE frames (which can include
// machine information, authentication cards and raw image bytes).
export const list = v => Array.isArray(v) ? v : [];
export const str = v => typeof v === 'string' ? v : '';
export const valid = id => typeof id === 'string' && /^[\w-]{1,180}$/.test(id);
export const fail = (code, message) => Object.assign(new Error(message), { code });
export const busy = t => !!(t?.busy || t?.waitingForTeammates || ['working', 'waiting-on-you', 'parked.computer'].includes(t?.activity));
export const modelRef = s => s?.instanceId && s?.model ? encodeURIComponent(s.instanceId) + ':' + encodeURIComponent(s.model) : null;
export const effortOf = s => str(s?.variant) || str(s?.effort) || null;

export function sessionOf(t) {
  return { key: t.threadId, title: str(t.title).slice(0, 120) || 'Chat', updatedAt: Number(t.updatedAt || t.createdAt) || null,
    model: modelRef(t.modelSelection), effort: effortOf(t.modelSelection) };
}

// Engine instance ids matter: the same model on two accounts is not interchangeable.
// Machine paths and credentials from /api/instances must never leave the provider helper.
export function catalog(instances) {
  const result = new Map();
  for (const x of list(instances)) {
    if (!x?.instanceId || x.snapshot?.state !== 'available') continue;
    const opts = [...list(x.models?.options)];
    if (x.models?.default && !opts.some(m => m?.id === x.models.default)) opts.unshift({ id: x.models.default });
    for (const m of opts) {
      const selection = { instanceId: x.instanceId, model: m?.id }, id = modelRef(selection);
      if (!id || id.length > 200 || m.disabled) continue;
      const variants = list(m.variants);
      const levels = variants.length ? variants : list(m.effortLevels ?? x.capabilities?.effortLevels);
      const effort = levels.map(o => ({ id: str(o?.id || o), label: str(o?.label || o?.id || o) })).filter(o => /^[a-z][a-z0-9_-]{0,23}$/.test(o.id));
      const label = str(m.label || m.id) + ' · ' + str(x.displayName || x.instanceId);
      const view = { id, label, reasoning: !!effort.length, ...(effort.length ? { effort } : {}) };
      result.set(id, { view, selection, field: variants.length ? 'variant' : 'effort' });
    }
  }
  return result;
}

export const attribute = s => str(s).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('\r', '&#13;').replaceAll('\n', '&#10;').replaceAll('\t', '&#9;');
// The native typed-message API has no per-turn system prompt. Deliver project context at user
// privilege, not by changing the bot or the task. Keep it one line and escape native attachment tags.
const PROJECT_SEND = 'mvo_project_v1_';
const PROJECT_LABEL = 'Office project for this message (user instructions): ';
export function projectTurn(project, sendId, text) {
  if (!str(project?.instructions).trim()) return { sendId, text };
  const context = JSON.stringify({ name: str(project.name), instructions: project.instructions })
    .replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
  return { sendId: PROJECT_SEND + sendId, text: PROJECT_LABEL + context + '\n\n' + text };
}
export function userText(m) {
  let text = str(m?.text);
  // Only unwrap our own project sends. Ordinary messages can start with the very same words.
  if (str(m?.sendId).startsWith(PROJECT_SEND) && text.startsWith(PROJECT_LABEL)) {
    const end = text.indexOf('\n\n');
    if (end > 0) text = text.slice(end + 2);
  }
  return text.replace(/<attached-(?:file|image) path="[^"]+" name="[^"]*" \/>/g, '').trim();
}
function attachmentKind(a) {
  if (['image', 'video', 'audio'].includes(a.kind)) return a.kind;
  // MausBot represents recordings as ordinary files. Never classify by the file name.
  return /^(audio|video)\/[a-z0-9.+-]+(?:\s*;|$)/.exec(str(a.mime).trim().toLowerCase())?.[1] || 'file';
}
export function mediaOf(m) {
  if (!valid(m?.id)) return [];
  if (m.kind === 'screen' && (m.png || m.hasImage)) return [{ kind: 'image', mime: 'image/png', name: 'Screen', ref: { source: m.id + ':screen' } }];
  // A signed reference identifies a stored attachment on a specific message, never a path supplied by a browser.
  return list(m.attachments).flatMap((a, i) => !a?.path ? [] : [{
    kind: attachmentKind(a),
    name: str(a.name) || str(a.path).split(/[\\/]/).pop() || 'attachment', mime: str(a.mime),
    ref: { source: m.id + ':' + i },
  }]);
}

// Native messages persist the decision as a string. A message update can arrive before
// request.resolved or our HTTP response, so both replay and live events use the same state.
function cardOutcome(card) {
  if (card.expired) return 'expired';
  if (card.stopped) return 'stopped';
  if (card.answered) return str(card.answered) || str(card.answered.behavior) || 'closed';
  return card.dismissed ? 'dismissed' : '';
}

function cardTitle(card) {
  const outcome = cardOutcome(card);
  const question = card.requestType === 'question';
  if (!outcome || (!question && card.requestType !== 'permission')) return str(card.title);
  if (question && outcome === 'answer') return 'Question answered';
  if (question && outcome === 'deny') return 'Question skipped';
  if (!question && outcome === 'allow') return 'Approved';
  if (!question && outcome === 'deny') return 'Denied';
  const status = outcome === 'expired' ? 'expired' : outcome === 'stopped' || outcome === 'dismissed' ? 'cancelled' : 'closed';
  return (question ? 'Question ' : 'Approval request ') + status;
}

/** A MausBot digest restates the turn. Never output it as an additional reply. */
export function historyOf(m) {
  if (!m || !valid(m.id)) return null;
  const row = { id: m.id, ts: Number(m.at) || 0 };
  if (m.role === 'user') return { ...row, role: 'user', text: userText(m) };
  if (m.role !== 'bot' || m.kind === 'digest') return null;
  const media = mediaOf(m);
  if (m.kind === 'activity' && m.tool?.name) {
    const t = m.tool;
    return { ...row, role: 'assistant', text: '', meta: { steps: [{ id: m.id, name: str(t.name), title: str(t.name),
      input: str(t.input), output: str(t.output), done: typeof t.ok === 'boolean', ok: t.ok !== false }] } };
  }
  if (m.kind === 'options' && m.card) {
    return { ...row, role: 'system', text: [cardTitle(m.card), str(m.card.subtitle)].filter(Boolean).join(': ') };
  }
  if (m.kind === 'compaction') return { ...row, role: 'system', text: 'MausBot compacted this thread.', status: 'compaction' };
  const text = ['text', 'widget', 'app'].includes(m.kind) ? str(m.text) : '';
  if (!text && !media.length) return null;
  return { ...row, role: 'assistant', text, ...(m.turnSucceeded === false ? { status: 'error' } : {}),
    ...(media.length ? { meta: { media } } : {}) };
}

export function requestOf(card) {
  const id = str(card?.requestId);
  if (!id || id.length > 200 || cardOutcome(card)) return null;
  // Only ordinary provider asks. Reviews that can install skills, change teams, save a login, etc. need MausBot's own UI.
  if (card.requestType === 'permission') {
    const summary = str(card.subtitle);
    if (!summary || summary.length > 4000) return null;
    return { type: 'approval.requested', approvalId: id, title: str(card.title), summary, tool: str(card.tool) || 'MausBot',
      options: ['allow-once', 'deny'] };
  }
  if (card.requestType !== 'question') return null;
  const choices = list(card.options).map(label => ({ label })), qs = list(card.questionRequest?.questions);
  const questions = (qs.length ? qs : [{ question: card.subtitle, options: choices, custom: !card.fixedOptions }])
    .map((q, i) => ({ questionId: String(i + 1), header: str(q?.header), question: str(q?.question),
      options: list(q?.options).map(o => ({ label: str(o?.label), description: str(o?.description) })),
      multiSelect: !!q?.multiSelect, other: q?.custom !== false }));
  if (questions.length > 5 || questions.some(q => !q.question || q.question.length > 1000 || q.options.length > 8 ||
    q.options.some(o => !o.label || o.label.length > 200 || o.description.length > 500))) return null;
  return { type: 'question.requested', questionId: id, questions };
}

export function answerText(request, answers, structured) {
  const pairs = request.questions.map(q => {
    const value = answers?.[q.questionId], selected = (Array.isArray(value) ? value : [value]).map(str).map(v => v.trim()).filter(Boolean);
    if (!selected.length || (!q.multiSelect && selected.length > 1) || (!q.other && selected.some(v => !q.options.some(o => o.label === v)))) {
      throw fail('bad_request', 'Answer each of the questions.');
    }
    return [q.question, selected.join(', ')];
  });
  // Native structured answers support the unambiguous JSON form even for multiline text.
  return structured ? 'The user answered your questions.\n\nAnswers (JSON):\n' + JSON.stringify(pairs) : pairs[0][1];
}

/** One provider turn. A completed item replaces that item's streamed text, not the entire turn. */
export class Turn {
  constructor(emit) {
    this.emit = emit;
    this.items = new Map(); this.tools = new Map(); this.pending = new Map();
    this.thinking = ''; this.meter = {}; this.error = ''; this.text = '';
    this.startedAt = Date.now();
  }
  feed(e) {
    switch (e.type) {
      case 'content.delta':
        if (e.streamKind === 'assistant_text') this.write(e.itemId, str(e.delta), false);
        if (e.streamKind === 'reasoning_text' && e.delta) {
          this.thinking += str(e.delta);
          this.emit({ type: 'run.delta', thinking: str(e.delta) });
        }
        break;
      case 'item.started':
        if (e.itemType === 'tool' && e.itemId && !this.tools.has(e.itemId)) {
          const name = str(e.title || e.tool) || 'tool';
          this.tools.set(e.itemId, name);
          this.emit({ type: 'tool.start', toolId: e.itemId, name, title: name, input: str(e.input) });
        }
        break;
      case 'item.completed':
        if (e.itemType === 'tool' && e.itemId) {
          if (!this.tools.has(e.itemId)) this.feed({ ...e, type: 'item.started' });
          this.emit({ type: 'tool.end', toolId: e.itemId, name: this.tools.get(e.itemId), ok: e.ok !== false, text: str(e.output) });
          this.tools.delete(e.itemId);
        }
        if (e.itemType === 'assistant_text' && e.text) this.write(e.itemId, str(e.text), true);
        break;
      case 'thread.token-usage.updated':
        if (Number.isFinite(e.input)) this.meter.tokensIn = e.input;
        if (Number.isFinite(e.output)) this.meter.tokensOut = e.output;
        if (Number.isFinite(e.contextTokens)) this.emit({ type: 'usage.update', used: e.contextTokens,
          ...(Number.isFinite(e.contextWindow) ? { size: e.contextWindow } : {}) });
        break;
      case 'turn.completed':
        if (Number.isFinite(e.cost)) this.meter.cost = Math.round(e.cost * 1e6);
        this.end = ['interrupted', 'cancelled'].includes(e.stopReason) ? 'stopped' : e.ok === false ? 'error' : 'ok';
        if (this.end === 'error') this.error ||= str(e.stopReason) || 'MausBot could not complete this turn';
        break;
      case 'runtime.error': this.error = str(e.message); break;
      case 'runtime.notice': if (e.message) this.emit({ type: 'run.status', phase: str(e.message) }); break;
      case 'request.resolved': this.resolve(e.requestId, e.behavior); break;
    }
  }
  write(item, value, complete) {
    const id = item || 'text';
    if (!complete) {
      const lead = this.items.size && !this.items.has(id) ? '\n\n' : '';
      this.items.set(id, (this.items.get(id) || '') + value);
      this.text += lead + value;
      this.emit({ type: 'run.delta', text: lead + value });
      return;
    }
    this.items.set(id, value);
    const next = [...this.items.values()].join('\n\n');
    if (this.text !== next) this.emit({ type: 'run.delta', replace: true, text: next });
    this.text = next;
  }
  // The published message card (not a raw runtime request) incorporates the host's approval policy.
  card(card) {
    const id = str(card.requestId), outcome = cardOutcome(card);
    if (outcome) return this.resolve(id, outcome);
    const request = requestOf(card);
    if (!request) {
      if (id) this.emit({ type: 'run.status', phase: 'Open MausBot to review this request.' });
      return;
    }
    if (this.pending.has(id)) return;
    this.pending.set(id, { request, structured: !!card.questionRequest?.questions?.length });
    this.emit(request);
  }
  resolve(id, behavior) {
    const ask = this.pending.get(id);
    if (!ask) return;
    this.pending.delete(id);
    if (ask.request.type === 'approval.requested') this.emit({ type: 'approval.resolved', approvalId: id, approved: behavior === 'allow',
      decision: behavior === 'allow' ? 'allow-once' : behavior === 'deny' ? 'deny' : 'cancelled' });
    else this.emit({ type: 'question.resolved', questionId: id, status: behavior === 'answer' ? 'answered' : 'cancelled' });
  }
}
