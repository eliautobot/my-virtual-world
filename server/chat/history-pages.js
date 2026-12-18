// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import crypto from 'node:crypto';

// Identity for a row shown in the window, not the id for edit/delete. Include the
// position in a whole transcript so even identical messages at one timestamp survive.
export function historyKey(m, index = null) {
  return crypto.createHash('sha256').update(JSON.stringify([index, m.id, m.role, m.ts, m.meta?.turn, m.meta?.row, m.text])).digest('base64url').slice(0, 22);
}

// Budget whole messages, not characters within an answer. Always make progress
// even if a single message is larger than the target page size.
export const PAGE_BYTES = 5 * 1024 * 1024;

// Providers exporting whole threads: page *after* translating turns; the exclusive
// boundary is measured from the beginning, never relative to the moving tail.
export function pageMessages(rows, page) {
  if (!page) return { messages: rows };
  const { limit, before } = page;
  const end = before ? before.index : rows.length;
  if (before && (!rows[end] || historyKey(rows[end], end) !== before.key)) {
    return { messages: [], historyPage: { reset: true } };
  }
  let start = end, remaining = PAGE_BYTES;
  const messages = [];
  while (start && messages.length < limit) {
    const row = rows[start - 1];
    const m = { ...row, historyKey: historyKey(row, start - 1) };
    remaining -= Buffer.byteLength(JSON.stringify(m));
    if (messages.length && remaining < 0) break;
    messages.push(m);
    --start;
  }
  messages.reverse();
  return { messages, historyPage: { next: start ? { index: start, key: messages[0].historyKey } : null } };
}

// Keep native cursors and session ids out of browser URLs. Only bounded metadata,
// never messages. A restart/eviction asks the window to refresh, not guess a page.
export function continuation(chat, scope, source, next) {
  if (!next) return null;
  const cursors = chat.historyCursors ??= new Map();
  if (cursors.size >= 4096) cursors.delete(cursors.keys().next().value);
  const id = crypto.randomBytes(20).toString('base64url');
  cursors.set(id, { scope, source, next });
  return id;
}
