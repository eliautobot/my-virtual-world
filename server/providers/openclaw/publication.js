// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Shared publication observation only. github.options can refresh OAuth, and github.publish
// cannot pin a reviewed checkout and commit. Neither belongs on this read path.
import { describeTarget } from './workspace.js';

const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const unknown = () => fail('unavailable', 'OpenClaw could not verify this shared publication. Check the session and request ID.');
const uuid = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const repo = s => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][a-z0-9._-]{0,99}$/i.test(s);
const branch = s => typeof s === 'string' && /^[\w-][\w./-]{0,199}$/.test(s) && !s.includes('..') && !s.includes('//');

function receiptView({ requestId, status, effect, repository, headCommit, url, branch: ref }) {
  if (!uuid(requestId) || !['requested','publishing','published','failed'].includes(status)) unknown();
  const view = { requestId, status };
  if (['push','pull_request'].includes(effect?.kind) && ['observed','dispatched'].includes(effect.status))
    view.effect = { kind:effect.kind, status:effect.status };
  if (status !== 'published') return view;
  if (typeof headCommit === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/i.test(headCommit)) view.headCommit = headCommit;
  if (branch(ref)) view.branch = ref;
  if (repo(repository)) {
    view.repository = repository;
    // Never forward a raw URL: reject credentials, redirects, other origins and unrelated PRs.
    const match = typeof url === 'string' && /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/([1-9][0-9]{0,11})$/.exec(url);
    if (match && match[1].toLowerCase() === repository.toLowerCase()) view.number = Number(match[2]);
  }
  return view;
}

export async function publicationCall(link, method, p, access) {
  if (method !== 'session.publishStatus') fail('unsupported', 'Unknown publication action.');
  if (access !== 'full' || !link.grants('operator.admin')) fail('forbidden', 'Full access is required for publication details.');
  if (!link.offers('sessions.describe') || !link.offers('sessions.github.readiness'))
    fail('unsupported', 'This gateway does not expose shared publication receipts.');
  const { key, agentId, requestId } = p;
  if (requestId !== undefined && !uuid(requestId)) fail('bad_request', 'Enter a valid publication request ID.');
  if (typeof key !== 'string' || typeof agentId !== 'string' || !key.startsWith('agent:' + agentId + ':'))
    fail('bad_request', 'Choose a specific agent session.');
  const first = await describeTarget(link, p, true);
  const target = { sessionKey:key, agentId, ...(requestId ? { requestId } : {}) };
  let data;
  try {
    data = await link.request('sessions.github.readiness', target, { againMs:0 });
  } catch { unknown(); }
  const current = await describeTarget(link, p, true);
  if (current.lifecycleRevision !== first.lifecycleRevision) fail('conflict', 'This session changed. Reopen Sessions.');
  if (data?.policy?.read !== 'admitted' || (data.sessionKey != null && data.sessionKey !== key)) unknown();
  const request = data.request;
  if (!requestId && request?.kind === 'none' && request.selection === 'current') return { status:'none' };
  if (request?.kind !== 'observed' || request.selection !== (requestId ? 'exact' : 'current') || !request.receipt ||
      (requestId && request.receipt.requestId !== requestId)) unknown();
  return receiptView(request.receipt);
}
