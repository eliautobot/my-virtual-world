// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// A conversation branch is a transcript tip, not a Git ref or a new chat. No raw tip IDs from the browser.
import { createHmac, randomBytes } from 'node:crypto';
import { describeTarget, validId } from './workspace.js';

const keys = new WeakMap(), switching = new Set();
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const stale = () => fail('conflict', 'The session or its branches changed. Refresh Sessions before switching.');
const list = 'sessions.branches.list', change = 'sessions.branches.switch';
function available(s, link) {
  if (!link.offers(change)) return 'This gateway only supports viewing branches.';
  if (s.archived || s.archivedAt) return 'Restore this chat before switching branches.';
  if (s.hasActiveRun || s.inFlightRun || s.activeRunIds?.length || ['running','queued'].includes(s.status) || s.initializationPending)
    return 'Wait for this chat to finish, then refresh.';
  return '';
}

async function snapshot(link, p) {
  const { key:sessionKey, agentId, sessionId } = p;
  const generation = link.hellos;
  const session = await describeTarget(link, p, true);
  const result = await link.request(list, { sessionKey, agentId });
  if (link.hellos !== generation || (result?.sessionKey != null && result.sessionKey !== sessionKey) ||
      (result?.sessionId != null && result.sessionId !== sessionId) || (result?.agentId != null && result.agentId !== agentId)) stale();
  const branches = result?.branches;
  if (!Array.isArray(branches) || branches.some(b => !validId(b?.leafEntryId) || b.leafEntryId.trim() !== b.leafEntryId ||
      typeof b.active !== 'boolean' || typeof b.headline !== 'string' || !Number.isSafeInteger(b.messageCount) || b.messageCount < 0 ||
      (b.updatedAt != null && typeof b.updatedAt !== 'string')) || new Set(branches.map(b => b.leafEntryId)).size !== branches.length)
    fail('provider_error','OpenClaw did not return a usable branch list.');
  const active = branches.filter(b => b.active);
  let notice = available(session, link);
  if (branches.length && active.length !== 1) notice = 'OpenClaw did not identify one active branch. Refresh before continuing.';
  if (branches.length > 250 || result.truncated) notice = 'Partial list. Use OpenClaw to switch branches.';
  // Bind each choice to the exact chat, login generation, revision, active tip and displayed catalog.
  // The Gateway does not accept expectedSessionId or expectedLifecycleRevision on this method.
  if (!keys.has(link)) keys.set(link, randomBytes(32));
  const sign = value => createHmac('sha256', keys.get(link)).update(JSON.stringify(value)).digest('hex');
  const visible = branches.slice(0,250);
  const stamp = sign([link.connectionId,generation,agentId,sessionKey,sessionId,session.lifecycleRevision,
    visible.map(b => [b.leafEntryId,b.active,b.messageCount,b.headline,b.updatedAt])]);
  const rows = visible.map(b => ({
    name: b.headline.trim().replace(/\s+/g,' ').slice(0,180) || 'Untitled branch', active:b.active, count:b.messageCount,
    ...(Number.isFinite(Date.parse(b.updatedAt)) ? { updatedAt:Date.parse(b.updatedAt) } : {}),
    ...(!notice && !b.active ? { choice:sign([stamp,b.leafEntryId]) } : {}),
  }));
  return { view:{ rows, notice, revision:session.lifecycleRevision }, visible, active:active.length === 1 ? active[0].leafEntryId : null };
}

export async function branchCall(link, method, p, access) {
  if (access !== 'full' || !link.grants('operator.admin')) fail('forbidden', 'Full gateway access is required for conversation branch controls.');
  if (!link.offers(list) || !link.offers('sessions.describe')) fail('unsupported', 'This gateway cannot verify conversation branches.');
  if (method === 'session.listBranches') return (await snapshot(link, p)).view;
  if (method !== 'session.switchBranch' || !link.offers(change)) fail('unsupported','Branch switching is unavailable.');
  if (typeof p.choice !== 'string' || !/^[a-f0-9]{64}$/.test(p.choice)) fail('bad_request','Select a branch from the current list.');
  const { key, agentId, sessionId } = p;
  const lock = JSON.stringify([link.connectionId,agentId,key]);
  if (switching.has(lock)) fail('conflict','A branch switch is already in progress.');
  switching.add(lock);
  try {
    const before = await snapshot(link, p);
    const tip = before.visible[before.view.rows.findIndex(row => row.choice === p.choice)];
    if (!tip || tip.active || before.view.notice || !link.grants('operator.admin')) stale();
    // An accepted switch returns {}. Verify the active tip on the same session, allowing its new revision.
    try {
      const receipt = await link.request(change, { sessionKey:key, agentId, leafEntryId:tip.leafEntryId }, { againMs:0, timeoutMs:15000 });
      if (receipt && typeof receipt === 'object' && !Array.isArray(receipt) && !Object.keys(receipt).length) {
        const after = await snapshot(link, { key, agentId, sessionId });
        if (after.active === tip.leafEntryId) return { verified:true, ...after.view };
      }
    } catch { /* A lost response is not a reason to retry a mutation. */ }
    fail('unconfirmed','Branch switch not confirmed. Refresh Sessions and check the active branch before trying again.');
  } finally { switching.delete(lock); }
}
