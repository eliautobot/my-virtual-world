// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Offline contract tests; no gateway, model or credentials required.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LinkChat } from '../server/providers/openclaw/chat.js';
import { GatewayLink } from '../server/providers/openclaw/link.js';

const p = { agentKey: 'bot', sessionKey: 'agent:bot:one', runId: 'one', input: 'hello' };
const key = p.sessionKey;
const next = { ...p, runId: 'two', queue: 'later' };
const flush = () => new Promise(r => setImmediate(r));
const request = (id = 'a', kind = 'plugin') => ({ id, status: 'pending', expiresAtMs: Date.now() + 60000,
  presentation: { kind, title: 'Allow?', description: 'A tool', allowedDecisions: ['allow-once', 'deny'] } });
const approval = (a, phase = 'pending') => ({ event: 'session.approval', payload: { phase, approval: a, sessionKey: key } });
const frame = (runId, state) => ({ event: 'chat', payload: { state, runId, sessionKey: key } });
const rig = (hooks = {}) => {
  const calls = [], events = [];
  const link = { connectionId: 'provider1', client: {}, connected: true, whenConnected: async () => {},
    offers: name => name !== 'progressCard.get', grants: () => true, identity: { deviceId: 'paired' },
    async request(method, args) {
      calls.push({ method, args });
      if (method in hooks) return typeof hooks[method] === 'function' ? hooks[method](args) : hooks[method];
      if (method === 'chat.history') return { messages: [] };
      if (method === 'chat.send') return { runId: args.idempotencyKey };
      if (method === 'sessions.create') return { key };
      return {};
    } };
  const c = new LinkChat(link, { emit: e => events.push(e), kind: 'openclaw' });
  return { link, c, events, calls, by: m => calls.filter(x => x.method === m).map(x => x.args), of: t => events.filter(e => e.type === t) };
};

test('older gateways never drop writes, guards, identity, or pagination', async () => {
  const g = new GatewayLink({ connectionId: 'one' });
  g.whenConnected = async () => {}; g.offers = () => true;
  let n = 0;
  g.client = { async request(m, a) {
    ++n;
    throw new Error("invalid " + m + " params: at root: unexpected property '" + Object.keys(a)[0] + "'");
  } };
  for (const [m, field] of [['chat.send', 'queueMode'], ['chat.send', 'idempotencyKey'], ['config.patch', 'baseHash'],
    ['sessions.patch', 'expectedSessionId'], ['chat.abort', 'preserveSideRuns'], ['sessions.describe', 'agentId'],
    ['sessions.list', 'archived'], ['chat.history', 'offset'], ['chat.history', 'cursor'], ['models.list', 'agentId']]) {
    const before = n;
    await assert.rejects(g.request(m, { [field]: 'x' }), /unexpected/);
    assert.equal(n - before, 1);
  }
  assert.equal(g.dropped.size, 0);
});

test('session selection is authoritative after creation, even after a cold start', async () => {
  const { c, by } = rig();
  await c.run({ ...p, model: 'stale', effort: 'high' });
  assert.deepEqual(by('sessions.patch'), []);
  await c.run({ ...next, sessionKey: '@new', model: 'chosen', effort: 'high' });
  assert.deepEqual(by('sessions.patch'), [{ key, agentId: 'bot', model: 'chosen', thinkingLevel: 'high' }]);
  assert.equal(by('chat.send')[1].queueMode, 'followup');
});

test('unsupported queue choice and uncertain sends never retry under defaults', async () => {
  for (const [message, code] of [["unexpected property 'queueMode'", 'unsupported'], ['gateway timeout', 'run_uncertain']]) {
    const { c, by } = rig({ 'chat.send': () => { throw Error(message); } });
    await assert.rejects(c.run(next), { code });
    assert.equal(by('chat.send').length, 1);
    assert.equal(c.runs.size, 0);
  }
});

test('reconnect refuses anonymous, unrelated and tool-only interim answers', async () => {
  for (const msg of [{}, { __openclaw: { runId: 'someone' } }, { __openclaw: { runId: 'one' }, stopReason: 'toolUse' }]) {
    const { c, by, of } = rig({ 'chat.history': { messages: [{ role: 'assistant', content: 'old', ...msg }] } });
    await c.run(p);
    await c.reconcile('one', c.runs.get('one')); await flush();
    assert.equal(of('run.end')[0].status, 'error');
    assert.doesNotMatch(JSON.stringify(of('run.end')), /old/);
    assert.deepEqual(by('chat.history')[0].inputRunIds, ['one']);
  }
});

test('reconnect recovers exact alias and replaces a partially streamed answer', async () => {
  const h = { inFlightRun: { runId: 'native', text: 'partial answer' } };
  const { c, of } = rig({ 'chat.send': { runId: 'native' }, 'chat.history': h });
  await c.run(p);
  await c.reconcile('one', c.runs.get('one'));
  assert.equal(of('run.delta')[0].text, 'partial answer');
  delete h.inFlightRun;
  h.messages = [{ role: 'assistant', content: 'reply', __openclaw: { runId: 'native' } }, { role: 'assistant', content: 'wrong' }];
  await c.reconcile('one', c.runs.get('one')); await flush();
  assert.equal(of('run.end')[0].text, 'reply');
  assert.equal(c.alias.size, 0);
});

test('only exact consumed receipts confirm an empty follow-up; no inference from a final frame', async () => {
  for (const [runId, expected] of [['two', true], ['other', false]]) {
    const { c, of } = rig({ 'chat.history': { inputReceipts: [{ runId, state: 'consumed', consumedByEventId: 'ev' }] } });
    await c.run(p); await c.run(next);
    c.onEvent(frame('two', 'final')); await flush();
    assert.equal(!!of('run.end')[0].steered, expected);
    assert.equal(of('run.end')[0].status, expected ? 'ok' : 'error');
  }
});

test('reconnect preserves a queued follow-up, then honors cancellation', async () => {
  const h = { inputReceipts: [{ runId: 'two', state: 'pending', queued: true }] };
  const { c, of } = rig({ 'chat.history': h });
  await c.run(p); await c.run(next);
  await c.reconcile('two', c.runs.get('two'));
  assert.equal(of('run.end').length, 0);
  h.inputReceipts[0].cancelled = true;
  await c.reconcile('two', c.runs.get('two')); await flush();
  assert.equal(of('run.end')[0].status, 'stopped');
  assert.ok(c.runs.has('one'));
});

test('pending inputs are bounded, safe, newest-page only and use native control targets', async () => {
  const h = { sessionId: 'sid', inFlightRun: { runId: 'other' }, messages: [], pendingInputs: { items: [
    { id: 'q', runId: 'r', message: { content: [{ type: 'text', text: 'pending' }], secret: 'private' }, state: 'queued', steerNow: { status: 'available' } },
    { id: 'c', state: 'cancelled', message: 'cancelled' }, { id: 'x', state: 'queued', message: 'private', display: false }] } };
  const { c, by } = rig({ 'chat.history': h, 'chat.steerNow': { status: 'blocked', tools: ['fetch'] },
    'chat.pendingInputs.dismiss': { dismissedIds: ['c'] } });
  const v = await c.history(p);
  assert.equal(v.nativeSessionId, 'sid'); assert.equal(v.activeRunId, 'other');
  assert.equal(v.inputs.length, 2); assert.equal(v.inputs[0].steerNow, 'available');
  assert.equal(v.inputs[0].text, 'pending'); assert.doesNotMatch(JSON.stringify(v.inputs), /private/);
  assert.equal((await c.history({ ...p, historyPage: { limit: 1, before: { offset: 1 } } })).inputs, undefined);
  const args = { ...p, nativeSessionId: 'sid', runId: 'r' };
  assert.equal((await c.steerNow(args)).status, 'blocked');
  assert.equal((await c.dismissInput({ ...args, id: 'c' })).dismissed, true);
  assert.deepEqual(by('chat.steerNow'), [{ sessionKey: key, agentId: 'bot', sessionId: 'sid', runId: 'r' }]);
  assert.deepEqual(by('chat.pendingInputs.dismiss'), [{ sessionKey: key, agentId: 'bot', sessionId: 'sid', inputIds: ['c'] }]);
  assert.equal(by('chat.send').length, 0);
});

test('stop requires exact accepted run or a fresh matching native target and positive receipt', async () => {
  const h = { inFlightRun: { runId: 'ext' }, sessionId: 'sid' };
  const result = { aborted: true };
  const { c, by } = rig({ 'chat.history': h, 'chat.send': { runId: 'native' }, 'chat.abort': result });
  await c.run(p); await c.stop(p);
  assert.equal(by('chat.abort')[0].runId, 'native');
  const target = { ...p, nativeSessionId: 'sid', runId: 'ext' };
  await assert.rejects(c.stopObserved({ ...target, nativeSessionId: 'old' }), { code: 'stale' });
  await assert.rejects(c.stopObserved({ ...target, runId: 'old' }), { code: 'stale' });
  assert.equal(by('chat.abort').length, 1);
  await c.stopObserved(target);
  assert.deepEqual(by('chat.abort')[1], { sessionKey: key, agentId: 'bot', sessionId: 'sid', runId: 'ext', preserveSideRuns: true });
  result.aborted = false;
  await assert.rejects(c.stop(p), { code: 'stale' });
});

test('device-less chat omits reviewer-only replay and never elevates privileges', async () => {
  const { c, link, by } = rig();
  link.local = true; link.identity = null; link.grants = scope => scope !== 'operator.admin';
  await c.run(p);
  assert.equal(by('sessions.messages.subscribe')[0].includeApprovals, undefined);
  assert.equal(by('chat.send').length, 1);
});

test('a paired-device replay refusal falls back once, never a generic access denial', async () => {
  for (const expected of [true, false]) {
    const { c, by } = rig({ 'sessions.messages.subscribe': a => {
      if (a.includeApprovals) throw Error(expected ? 'includeApprovals requires a paired device' : 'access denied');
      return {};
    } });
    if (expected) await c.run(p); else await assert.rejects(c.run(p), /access denied/);
    assert.equal(by('chat.send').length, +expected);
    assert.equal(by('sessions.messages.subscribe').length, expected ? 2 : 1);
  }
});

test('session-only review replay retains kind and options; no invented user input', async () => {
  const page = { approvals: [request('a', 'system-agent')], truncated: false };
  const { c, of, by } = rig({ 'sessions.messages.subscribe': { approvalReplay: page }, 'approval.resolve': { applied: true } });
  await c.watch({ ...p, pending: true });
  const { runId, approvalId, approvalKind } = of('approval.requested')[0];
  assert.equal(approvalKind, 'system-agent'); assert.match(runId, /^review-/);
  assert.equal(by('chat.history').length, 0);
  await assert.rejects(c.approve({ runId, approvalId, decision: 'allow-always' }), { code: 'bad_request' });
  await assert.rejects(c.approve({ runId, approvalId: 'unknown', approved: true }), { code: 'stale' });
  await c.approve({ runId, approvalId, approved: true });
  assert.deepEqual(by('approval.resolve'), [{ kind: 'system-agent', id: 'a', decision: 'allow-once' }]);
  assert.equal(of('approval.resolved').length, 1);
  assert.equal(c.foreign.size, 0);
});

test('outside approvals bind to the observed run; deduplicate, respect truncation, handle remote decisions', async () => {
  const page = { approvals: [], truncated: true };
  const { c, of } = rig({ 'sessions.messages.subscribe': { approvalReplay: page } });
  await c.watch(p);
  c.onEvent(frame('outside', 'status'));
  const a = request();
  c.onEvent(approval(a)); c.onEvent(approval(a));
  assert.equal(of('approval.requested').length, 1);
  assert.equal(of('approval.requested')[0].runId, 'outside');
  await c.subscribe(key, c.subs.get(key));
  assert.equal(of('approval.resolved').length, 0);
  c.onEvent(approval({ ...a, decision: 'deny', status: 'denied' }, 'terminal'));
  assert.equal(of('approval.resolved')[0].approved, false);
  await assert.rejects(c.approve({ runId: 'outside', approvalId: 'a', approved: true }), { code: 'stale' });
  c.onEvent(approval({ ...request('expired'), expiresAtMs: Date.now() - 1 }));
  assert.equal(of('approval.requested').length, 1);
  c.onEvent(approval(request('new')));
  page.truncated = false;
  await c.subscribe(key, c.subs.get(key));
  assert.equal(of('approval.resolved')[1].approvalId, 'new');
});

test('a terminal event during subscription beats stale replay', async () => {
  let done;
  const { c, of } = rig({ 'sessions.messages.subscribe': () => new Promise(resolve => { done = resolve; }) });
  const watch = c.watch(p);
  c.onEvent(approval({ ...request(), status: 'allowed', decision: 'allow-once' }, 'terminal'));
  done({ approvalReplay: { approvals: [request()], truncated: false } });
  await watch;
  assert.equal(of('approval.requested').length, 0);
});

test('visible chats opt in to bounded live output; a floor-only watch does not', async () => {
  const { c, of, by } = rig();
  await c.watch({ ...p, midway: true });
  assert.equal(by('sessions.messages.subscribe')[0].includeLiveToolOutput, undefined);
  const payload = { sessionKey: key, runId: 'ext', stream: 'tool', seq: 1,
    data: { phase: 'update', outputOnly: true, name: 'exec', toolCallId: 't', partialResult: { content: 'x'.repeat(6000) } } };
  c.onEvent({ event: 'session.tool', payload });
  assert.equal(of('tool.update').length, 0);
  await c.watch({ ...p, pending: true });
  assert.equal(by('sessions.messages.subscribe')[1].includeLiveToolOutput, true);
  c.onEvent({ event: 'session.tool', payload }); c.onEvent({ event: 'agent', payload });
  assert.equal(of('tool.update').length, 1);
  assert.equal(of('tool.update')[0].text.length, 4000);
  assert.equal(of('tool.update')[0].replace, true);
});
