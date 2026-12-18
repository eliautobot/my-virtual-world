// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Bridge native provider cursors to World HistoryTickets. Only the server
// stores this position; session/account scoping remains in Chat.history.
import { fingerprint } from '../chat/scrollback.js';

export async function worldPage(page, read) {
  const prior = page.position?.native;
  const result = await read({ limit:page.limit, ...(prior ? { before:prior } : {}) });
  const { historyPage, ...output } = result;
  if (historyPage?.reset || (prior && !historyPage)) return {changed:true};
  if (!historyPage) return output; // for example: lagging replicas, merged by Chat.history
  const next = historyPage.next;
  if (next && (typeof next !== 'object' || JSON.stringify(next).length > 8192 ||
       fingerprint(next) === fingerprint(prior))) return {changed:true};
  return { ...output,
    messages:output.messages.map((m,i) => ({...m, historyId:m.id ?
      fingerprint(m.id) : fingerprint(i,m.role,m.ts,m.text,prior)})),
    earlier:next ? {native:next} : null };
}
