// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Only registry identities cross the office boundary. The gateway, not the
// browser, resolves the checkout and decides whether a worktree is needed.
import crypto from 'node:crypto';

const fail = (code, message) => Object.assign(new Error(message), { code });
const revisionKey = crypto.randomBytes(32);
const cleanId = id => typeof id === 'string' && /^[\w][\w.:-]{0,199}$/u.test(id);
const plain = id => typeof id === 'string' && id.length > 0 && id.length <= 300 && !/[\s\x00-\x1f]/u.test(id);
const supported = ['projects.list', 'sessions.create', 'sessions.describe'];

function check(link, agentKey) {
  if (!cleanId(agentKey)) throw fail('bad_request', 'Choose an OpenClaw agent.');
  if (!link.grants('operator.admin')) throw fail('forbidden', 'Full gateway access is required for project chats.');
  if (!supported.every(m => link.offers(m))) throw fail('unsupported', 'This gateway does not support project chats.');
}

export async function nativeProjects(link, { agentKey }) {
  check(link, agentKey);
  const response = await link.request('projects.list', { includeObserved: false });
  if (!Array.isArray(response?.projects)) throw fail('provider_error', 'OpenClaw did not return its registered projects.');
  const projects = [], seen = new Set();
  for (const p of response.projects) {
    if (!cleanId(p?.id) || !['registered', 'cloned', 'workspace'].includes(p.source)) continue;
    if (p.agentId && p.agentId !== agentKey) continue;
    if (p.source === 'workspace' && (p.agentId !== agentKey || p.id !== 'workspace:' + agentKey)) continue;
    if (seen.has(p.id)) throw fail('conflict', 'Ambiguous project identifier. Refresh after checking OpenClaw.');
    seen.add(p.id);
    const displayName = typeof p.displayName === 'string' && p.displayName.trim() && !/[\\/@\x00-\x1f]|:\/\//u.test(p.displayName)
      ? p.displayName.trim().slice(0, 120) : p.id;
    // Guard against a renamed, replaced or re-bound selection without returning
    // a local path, remote URL or other private details to the browser.
    const identity = [link.connectionId, agentKey, p.id, p.source, p.displayName, p.repoRoot, p.originUrl, p.agentId];
    const revision = crypto.createHmac('sha256', revisionKey).update(JSON.stringify(identity)).digest('hex');
    projects.push({ id: p.id, displayName, source: p.source, revision });
  }
  return { projects };
}

export async function createProjectChat(link, { agentKey, projectId, revision, idempotencyKey }) {
  if (!cleanId(projectId) || ![revision, idempotencyKey].every(v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v))) {
    throw fail('bad_request', 'Refresh registered projects, then select a project.');
  }
  const { projects } = await nativeProjects(link, { agentKey });
  const selected = projects.find(p => p.id === projectId);
  if (!selected || revision !== selected.revision) throw fail('stale', 'The selected project changed. Refresh projects before continuing.');
  const uncertain = () => fail('run_uncertain', 'Could not confirm this project chat. Check OpenClaw Sessions before creating another.');
  let r;
  try {
    r = await link.request('sessions.create', { agentId: agentKey, projectId, idempotencyKey }, { againMs: 0, timeoutMs: 45000 });
  } catch { throw uncertain(); }
  if (r?.ok !== true || r.runStarted === true || !plain(r.key) || !r.key.startsWith(`agent:${agentKey}:`) ||
      /^(?:main|global|unknown)$/i.test(r.key.split(':').slice(2).join(':')) || !plain(r.sessionId) ||
      r.entry?.sessionId !== r.sessionId || r.entry?.projectId !== projectId) throw uncertain();
  let session;
  try { ({ session } = await link.request('sessions.describe', { agentId: agentKey, key: r.key })); }
  catch { throw uncertain(); }
  if (!session || session.sessionId !== r.sessionId || session.key !== r.key || session.agentId !== agentKey ||
      session.projectId !== projectId || session.archived || session.archivedAt || session.isMain) throw uncertain();
  return { projectId, sessionKey: r.key };
}
