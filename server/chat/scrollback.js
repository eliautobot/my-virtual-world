// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Page boundaries are exclusive. The browser receives only a random ticket;
// provider positions, native session names and local row ids are never trusted
// as pagination input. Each read still goes through Chat.need.
import { createHash, randomBytes } from 'node:crypto';

export function fingerprint(...parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('base64url').slice(0, 24);
}

export class HistoryTickets {
  #positions = new Map();
  read(scope, ticket) {
    const record = this.#positions.get(ticket);
    return record?.scope === scope ? record : null;
  }
  issue(scope, source, position) {
    if (!position) return null;
    const ticket = randomBytes(20).toString('base64url');
    if (this.#positions.size >= 2048) this.#positions.delete(this.#positions.keys().next().value);
    this.#positions.set(ticket, { scope, source, position });
    return ticket;
  }
}

// Whole exports (e.g. Hermes) are translated into complete turns before
// slicing. An append doesn't move the boundary. A rewrite must not silently
// splice two branches together. Equal text and timestamps can occur twice.
export function displayPage(rows, request) {
  if (!request) return { messages: rows };
  const { limit, position } = request;
  const end = position?.index ?? rows.length;
  const identify = (m, i) => fingerprint(i, m.id, m.role, m.ts, m.meta?.row, m.text);
  if (position && (!rows[end] || identify(rows[end], end) !== position.check)) return { changed: true };
  const start = Math.max(0, end - limit);
  const messages = rows.slice(start, end).map((m, i) => ({ ...m, historyId: identify(m, start + i) }));
  return { messages, earlier: start > 0 ? { index: start, check: messages[0].historyId } : null };
}
