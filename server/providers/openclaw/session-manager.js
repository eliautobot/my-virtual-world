// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Gateway-owned sessions. Never pass rows, search scope or a write payload through from a browser.
import { sessionOf } from './translate.js';

const fail = (message, code = 'provider_error') => Object.assign(new Error(message), { code });
const valid = (agent, key) => {
  if (!agent || typeof key !== 'string' || !key.trim() || key.length > 300 || key === '@new') return false;
  const owner = /^agent:([^:]+):/i.exec(key);
  return !owner || owner[1].toLowerCase() === agent.toLowerCase();
};
const belongs = (agent, s) => s && valid(agent, s.key) && (!s.agentId || s.agentId === agent);
const isMain = s => !!s.isMain || /^(?:agent:[^:]+:)?(?:main|global|unknown)$/i.test(s.key);
function project(s) {
  return { ...sessionOf(s), active: !!(s.hasActiveRun || s.inFlightRun || s.activeRunIds?.length || s.status === 'running'), main: isMain(s), archived: !!(s.archived || s.archivedAt), pinned: !!(s.pinned || s.pinnedAt),
    ...(typeof s.sessionId === 'string' ? { nativeId: s.sessionId } : {}),
    ...(typeof s.lifecycleRevision === 'string' ? { revision: s.lifecycleRevision } : {}) };
}
async function exact(link, agentId, key) {
  if (!valid(agentId, key)) throw fail('No such OpenClaw chat', 'not_found');
  const r = await link.request('sessions.describe', { agentId, key });
  const s = r?.session;
  if (!belongs(agentId, s) || s.key !== key) throw fail('OpenClaw could not find this exact chat. Refresh Sessions before trying again.', 'not_found');
  return project(s);
}

export async function nativeSessions(link, { agentKey: agentId, sessionKey, query, limit = 200 }) {
  if (sessionKey) return { sessions: [await exact(link, agentId, sessionKey)] };
  if (query) {
    const scope = { agentId, archived: false, excludeDock: true };
    const r = await link.request('sessions.search', { query, limit: 25, scope });
    if (!Array.isArray(r?.results) || !Array.isArray(r?.sessions)) throw fail('This gateway has no scoped search', 'unsupported');
    const rows = r.sessions.filter(s => belongs(agentId, s) && !s.archived && !s.archivedAt).map(project);
    const keys = new Set(rows.map(s => s.key));
    const hits = r.results.filter(h => h && keys.has(h.sessionKey)).slice(0, 25)
      .map(h => ({ key: h.sessionKey, snippet: String(h.snippet || '').slice(0, 480) }));
    return { sessions: rows, hits, indexing: !!r.indexing, truncated: !!r.truncated };
  }
  // Recents are a bounded working set. The full, paged catalogue lives in Agent Providers > Sessions.
  const r = await link.request('sessions.list', { agentId, limit: Math.max(1, Math.min(200, limit)), includeDerivedTitles: true,
    includeLastMessage: true, excludeDock: true, archived: 'all' });
  const rows = Array.isArray(r?.sessions) ? r.sessions : [];
  return { sessions: rows.filter(s => belongs(agentId, s)).map(project) };
}

// Read again just before changing a session. The Gateway checks the same version under its mutation lock.
export async function current(link, p, operation) {
  const s = await exact(link, p.agentKey, p.sessionKey);
  if (s.archived) throw fail('This chat is archived. Restore it in Agent Providers → Sessions first.', 'conflict');
  if (!s.nativeId || (p.nativeId && s.nativeId !== p.nativeId) || (p.revision && s.revision !== p.revision)) {
    throw fail('The chat changed. Reopen it and check the latest version before trying again.', 'conflict');
  }
  if (operation !== 'edit' && s.active) throw fail('Wait for this chat to finish before continuing.', 'conflict');
  if ((operation === 'delete' || operation === 'archive') && s.main) throw fail('OpenClaw’s main chat must be kept.', 'forbidden');
  return { key: s.key, agentId: p.agentKey, expectedSessionId: s.nativeId,
    ...(s.revision ? { expectedLifecycleRevision: s.revision } : {}) };
}

export function confirmed(receipt, key) {
  if (receipt?.ok !== true || receipt.key !== key || !receipt.entry) throw fail('OpenClaw did not confirm this change. Refresh the chat and check its settings.');
}
