// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// chat.history is a byte-bounded index, not necessarily the complete text of each message.
// Keep its positions and ancillary blocks. Never seek into a transcript or identify a message by prose.
import { extendsPreview } from '../../chat/reply-text.js';
const OMITTED = '[chat.history omitted: message too large]';
const PARALLEL = 4, PAGE_BUDGET = 4 * 1024 * 1024, TIME_MS = 5000;

function texts(content) {
  if (typeof content === 'string') return [content];
  return Array.isArray(content) ? content.filter(p => p?.type === 'text' && typeof p.text === 'string').map(p => p.text) : [];
}

export function isPreview(row) {
  const m = row?.__openclaw;
  return m?.truncated === true && !m.truncatedField && (m.reason === 'display-cap' || m.reason === 'oversized') &&
    (row.role === 'assistant' || row.role === 'user') && texts(row.content).some(Boolean);
}

function restored(row, full) {
  const a = row.__openclaw, b = full?.__openclaw;
  if (!b || a.id !== b.id || row.role !== full.role || b.truncated ||
      (a.runId && a.runId !== b.runId) || (a.seq != null && b.seq != null && a.seq !== b.seq)) return;
  const old = texts(row.content), next = texts(full.content);
  if (!next.some(Boolean)) return;
  // A byte-budget stand-in has no original blocks. Only accept the identified, display-normalized entry.
  if (a.reason === 'oversized') return old.length === 1 && old[0] === OMITTED && next[0] !== OMITTED ? full : undefined;
  if (old.length !== next.length || !old.some((s, i) => s !== next[i]) ||
      !old.every((s, i) => s === next[i] || extendsPreview(s, next[i]))) return;
  let i = 0;
  const content = typeof row.content === 'string' ? next[0] : row.content.map(p =>
    p?.type === 'text' && typeof p.text === 'string' ? { ...p, text: next[i++] } : p);
  return { ...row, content, __openclaw: { ...a, truncated: false } };
}

/** Resolve only visible previews, newest first, after the caller validates/trims the page.
 *  The request scope comes from MVW, the transcript generation and entry ids from that page.
 *  No cross-page cache: visibility can change. A failed read must not lose the rest of the chat. */
export async function fullMessages(link, query, page, rows = page?.messages) {
  if (!Array.isArray(rows)) return [];
  const pending = [];
  for (let i = rows.length - 1; i >= 0; --i) {
    const id = rows[i]?.__openclaw?.id;
    if (typeof id === 'string' && id && isPreview(rows[i])) pending.push(i);
  }
  if (!pending.length || !query.sessionKey) return rows;
  const out = rows.slice(), { sessionKey, agentId } = query, sessionId = page.sessionId;
  const until = Date.now() + TIME_MS;
  let budget = PAGE_BUDGET;
  function accept(i, candidate) {
    const value = restored(rows[i], candidate);
    if (!value) return;
    const bytes = Buffer.byteLength(JSON.stringify(value));
    if (bytes > budget) return;
    budget -= bytes;
    out[i] = value;
  }
  if (!link.offers('chat.message.get')) {
    // Pre-reader gateways: one bounded re-read of the same window, never paginate from
    // this second (possibly shorter) page. No such fallback after a denied/failed get.
    if (!sessionId) return rows;
    try {
      const wide = await link.request('chat.history', { ...query, maxChars: 100000, maxBytes: 1048576 },
        { timeoutMs: TIME_MS, waitMs: TIME_MS, againMs: 0 });
      if (wide?.sessionId === sessionId && !wide.windowReset && Array.isArray(wide.messages)) {
        const byId = new Map(wide.messages.map(m => [m?.__openclaw?.id, m]));
        for (const i of pending) accept(i, byId.get(rows[i].__openclaw.id));
      }
    } catch { /* keep the labelled previews */ }
    return out;
  }
  let index = 0;
  async function worker() {
    while (index < pending.length && budget > 0) {
      const i = pending[index++], remaining = until - Date.now();
      if (remaining <= 0) break;
      const messageId = rows[i].__openclaw.id;
      try {
        const result = await link.request('chat.message.get', { sessionKey, ...(agentId ? { agentId } : {}),
          ...(sessionId ? { sessionId } : {}), messageId }, { timeoutMs: remaining, waitMs: remaining, againMs: 0 });
        if (result?.ok === true && (!result.sessionId || !sessionId || result.sessionId === sessionId)) accept(i, result.message);
        else if (result?.unavailableReason === 'oversized') out[i] = { ...rows[i], historyPreview: 'oversized' };
      } catch { /* independent lookups: a missing entry doesn't invalidate its neighbours */ }
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, pending.length) }, worker));
  return out;
}
