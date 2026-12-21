// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The negotiated remote wire, not the server's version or its HTTP relay preference, governs every connection.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LinkChat, SOURCE } from '../server/providers/hermes/chat.js';
import { HermesLink } from '../server/providers/hermes/link.js';

async function peer(authority = true) {
  const calls = [], events = [], replies = [];
  const link = new HermesLink({ connectionId: 'h', emit() {}, persist() {} });
  const chat = new LinkChat(link, { kind: 'hermes', emit: e => events.push(e) });
  const snapshot = { session_id: 's', stored_session_id: 's', revision: 7, execution_generation: 3, info: {} };
  link.info = { version: '1.0.7', session_relay: { mode: 'gateway' } };
  link.respond = (...a) => { replies.push(a); return true; };
  let intercept;
  link.rpc = async (method, p) => {
    if (method === 'client.capabilities') return intercept?.(method, p) ?? {};
    calls.push([method, p]);
    const override = intercept?.(method, p);
    if (override !== undefined) return override;
    if (method === 'session.create' || method === 'session.resume') return { ...snapshot };
    if (method === 'session.mutate') return { session_id: 's', operation: p.operation, revision: snapshot.revision = p.expected_revision + 1, execution_generation: snapshot.execution_generation = p.expected_generation + 1 };
    if (method === 'prompt.submit') return { status: 'started', ref: { session_id: 's' }, admission_id: 'admit', execution_generation: snapshot.execution_generation };
    if (method.endsWith('.respond')) return { status: 'resolved', prompt_id: p.prompt_id };
    return {};
  };
  const ready = async mode => { link.gen++; await link.onGatewayReady({ session_authority: mode }); };
  await ready(authority);
  const send = p => chat.run({ runId: 'r', agentKey: 'default', input: 'hello', ...p });
  const event = (type, payload = {}, extra = {}) => chat.onEvent({ session_id: 's', type, payload, ...extra });
  const ask = (kind = 'approval', id = 'p', gen = 3) => event(kind + '.request', { prompt_id: id, execution_generation: gen, choices: ['once', 'deny'], question: 'Which?', command: 'example' });
  return { link, chat, calls, events, replies, snapshot, send, event, ask, ready, intercept: fn => { intercept = fn; } };
}
const pick = { model: 'vendor:chat', effort: 'minimal' };
test('Desktop create for chat and first native command; profile and requested thinking survive', async () => {
  for (const native of [false, true]) {
    const { chat, calls, send } = await peer();
    if (native) await chat.native({ agentKey: 'work', method: 'session.status', ...pick });
    else await send({ agentKey: 'work', ...pick });
    const [method, { request_id, ...params }] = calls[0];
    assert.equal(method, 'session.create');
    assert.deepEqual(params, { source: 'gui', profile: 'work', model: 'chat', provider: 'vendor', reasoning: 'minimal' });
    assert.ok(request_id);
    if (!native) {
      assert.equal(calls[1][0], 'prompt.submit');
      assert.ok(calls[1][1].submission_id && calls[1][1].submission_id !== request_id);
    }
  }
});
test('older wire, even on a current server: no new fields; lazy resume, approval and first-row confirmation still work', async () => {
  const { calls, send, ready, chat, replies, event, intercept } = await peer();
  await ready(undefined);
  await send(pick);
  assert.deepEqual(calls[0][1], { profile: 'default', source: SOURCE, model: 'chat', provider: 'vendor', reasoning_effort: 'minimal' });
  assert.deepEqual(calls[1][1], { session_id: 's', profile: 'default', text: 'hello' });
  chat.onRequest({ method: 'approval', id: 'req', params: { request_id: 'old', session_id: 's' } });
  await chat.approve({ runId: 'r', approvalId: 'old', decision: 'deny' });
  assert.deepEqual(replies[0].slice(0, 2), ['req', { choice: 'deny' }]);
  event('message.complete', { text: 'done' });
  await ready(false);
  intercept((m, p) => { if (m === 'prompt.submit' && !p.confirm_empty_truncate) throw Object.assign(new Error('confirm'), { rpcCode: 4028 }); });
  await send({ runId: 'edit', sessionKey: 's', rewind: 1 });
  assert.equal(calls[2][1].lazy, true);
  assert.deepEqual(calls.at(-1)[1], { session_id: 's', profile: 'default', text: 'hello', confirm_truncate: true, truncate_before_row_id: 1, confirm_empty_truncate: true });
});
test('canonical edit uses the current revision and generation and waits for the exact rewind receipt', async () => {
  const { calls, send, chat, event } = await peer();
  await chat.liveFor('s', 'default');
  event('session.info', { revision: 9, execution_generation: 4 });
  event('session.updated', { revision: 8, execution_generation: 3 });
  await send({ sessionKey: 's', rewind: 71 });
  assert.deepEqual(calls.map(x => x[0]), ['session.resume', 'session.mutate', 'prompt.submit']);
  assert.equal('lazy' in calls[0][1], false);
  const { request_id, ...mutation } = calls[1][1];
  assert.ok(request_id);
  assert.deepEqual(mutation, { session_id: 's', profile: 'default', operation: 'rewind', payload: { target_message_id: 71 }, expected_revision: 9, expected_generation: 4 });
  assert.deepEqual(Object.keys(calls[2][1]).sort(), ['profile', 'session_id', 'submission_id', 'text']);
});
test('no implicit append, second cut or fallback submit on unsaved row, missing fence, conflict, ambiguous or foreign receipt', async () => {
  for (const mode of ['unsaved', 'missing', 'conflict', 'drop', 'wrong', 'unconfirmed', 'reconnect']) {
    const { calls, send, snapshot, intercept, link } = await peer();
    if (mode === 'missing') delete snapshot.revision;
    intercept(m => {
      if (m !== 'session.mutate') return;
      if (mode === 'conflict' || mode === 'drop') throw new Error(mode);
      if (mode === 'wrong') return { session_id: 'other', operation: 'rewind', revision: 8 };
      if (mode === 'unconfirmed') return {};
      if (mode === 'reconnect') link.gen++;
    });
    await assert.rejects(send({ sessionKey: 's', rewind: mode === 'unsaved' ? 0 : 4 }), undefined, mode);
    assert.equal(calls.filter(x => x[0] === 'session.mutate').length, ['unsaved','missing'].includes(mode) ? 0 : 1);
    assert.ok(!calls.some(x => x[0] === 'prompt.submit'), mode);
  }
});
test('approval and clarify events become normal chat cards; only the offered choices reach the right turn', async () => {
  const { calls, send, chat, ask, events, replies, event, intercept } = await peer();
  await send({});
  ask(); ask();
  const cards = events.filter(e => e.type === 'approval.requested');
  assert.equal(cards.length, 1);
  const approvalId = cards[0].approvalId;
  await assert.rejects(chat.approve({ runId: 'r', approvalId, decision: 'allow-always' }));
  intercept((m,p) => { if (m.endsWith('.respond')) event(m.split('.')[0]+'.settled', { prompt_id: p.prompt_id, execution_generation: 3 }); });
  await chat.approve({ runId: 'r', approvalId, decision: 'allow-once' });
  assert.deepEqual(calls.at(-1), ['approval.respond', { profile: 'default', session_id: 's', prompt_id: 'p', execution_generation: 3, choice: 'once' }]);
  assert.deepEqual(events.filter(e => e.type === 'approval.resolved').map(e => e.decision), ['allow-once']);
  ask('clarify', 'q');
  const q = events.find(e => e.type === 'question.requested');
  await chat.answer({ runId: 'r', questionId: q.questionId, answers: { [q.questions[0].questionId]: ['blue'] } });
  assert.deepEqual(calls.at(-1), ['clarify.respond', { profile: 'default', session_id: 's', prompt_id: 'q', execution_generation: 3, answer: 'blue' }]);
  assert.equal(replies.length, 0);
});
test('stale, settled, cross-run and already-resolved cards never report an approval', async () => {
  for (const mode of ['generation','settled','socket','otherRun','already']) {
    const { send, chat, ask, events, event, calls, link, intercept } = await peer();
    await send({}); ask();
    const approvalId = events.find(e => e.type === 'approval.requested').approvalId;
    if (mode === 'generation') event('session.info', { execution_generation: 4 });
    if (mode === 'settled') event('approval.settled', { prompt_id: 'p', execution_generation: 3 });
    if (mode === 'socket') link.gen++;
    if (mode === 'already') intercept(() => ({ status: 'already_resolved', prompt_id: 'p' }));
    await assert.rejects(chat.approve({ runId: mode === 'otherRun' ? 'other' : 'r', approvalId, decision: 'allow-once' }));
    assert.equal(calls.filter(x => x[0] === 'approval.respond').length, mode === 'already' ? 1 : 0);
    assert.ok(!events.some(e => e.type === 'approval.resolved' && e.approved));
  }
});
test('reconnect adopts only outstanding prompts from the authoritative snapshot, no duplicate cards', async () => {
  const { send, chat, snapshot, ask, events, ready, calls } = await peer();
  await send({}); ask();
  await ready(true);
  snapshot.running = true;
  snapshot.prompts = [{ kind: 'approval', prompt_id: 'p', execution_generation: 3, choices: ['deny', 'once'] }];
  await chat.reattach('s');
  const cards = events.filter(e => e.type === 'approval.requested');
  assert.equal(cards.length, 1);
  await chat.approve({ runId: 'r', approvalId: cards[0].approvalId, decision: 'deny' });
  assert.equal(calls.at(-1)[1].choice, 'deny');
  assert.equal(calls.at(-1)[1].execution_generation, 3);
});
test('native model and effort changes are session fenced, and Stop uses the latest execution', async () => {
  const { send, chat, calls, event } = await peer();
  await send({ sessionKey: 's', ...pick });
  assert.deepEqual(calls.filter(([m]) => m === 'session.mutate').map(([, p]) => [p.operation,p.payload,p.expected_generation]),
    [['model',{ model: 'chat', provider: 'vendor' },3],['reasoning',{ effort: 'minimal' },4]]);
  event('message.start', {}, { execution_generation: 8 });
  await chat.stop({ runId: 'r' });
  assert.equal(calls.at(-1)[1].execution_generation, 8);
});
test('batched questions only with explicit client.capabilities; renegotiation clears that bit', async () => {
  const { send, link, ready, chat, intercept, calls, events, replies } = await peer();
  intercept(m => m === 'client.capabilities' ? { canonical_clarify_batch: true } : undefined);
  await ready(true);
  await send({});
  assert.equal(calls.at(-1)[1].clarify_batch, true);
  chat.onRequest({ method: 'clarify', id: 'card', params: { session_id: 's', questions: [
    { qid: 'color', question: 'Which color?' }, { qid: 'size', question: 'Which size?' }] } });
  const q = events.find(e => e.type === 'question.requested');
  assert.equal(q.questions.length, 2);
  await chat.answer({ runId: 'r', questionId: q.questionId, answers: { color: ['red'], size: ['small'] } });
  assert.deepEqual(replies[0].slice(0, 2), ['card', { answers: { color: 'red', size: 'small' } }]);
  await ready(false);
  assert.equal(link.clarifyBatch, false);
  intercept(undefined);
  await ready(true);
  assert.equal(link.clarifyBatch, false);
});
test('same frame burst: start and prompt before submit resolves; double tap sends just one answer', async () => {
  const { send, chat, event, intercept, calls, events } = await peer();
  intercept(m => {
    if (m !== 'prompt.submit') return;
    const turn = { execution_generation: 3, admission_id: 'admit' };
    event('message.start', {}, turn);
    event('approval.request', { prompt_id: 'x', execution_generation: 3, choices: ['once', 'deny'] }, turn);
  });
  await send({});
  const card = events.find(e => e.type === 'approval.requested');
  assert.ok(card && events.findIndex(e => e.type === 'run.start') < events.indexOf(card));
  const click = () => chat.approve({ runId: 'r', approvalId: card.approvalId, decision: 'allow-once' });
  const results = await Promise.allSettled([click(), click()]);
  assert.deepEqual(results.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(calls.filter(([m]) => m === 'approval.respond').length, 1);
  assert.equal(chat.asks.size, 0);
});
test('only a shared started claim merges queued runs; one answer, no stranded tail or duplicate completion', async () => {
  const { send, chat, event, events, intercept } = await peer();
  let n = 0;
  intercept(m => m === 'prompt.submit' ? { status: 'queued', ref: { session_id: 's' }, admission_id: 'a' + ++n } : undefined);
  await send({});
  await send({ runId: 'next', sessionKey: 's', queue: 'later' });
  const turn = { admission_id: 'a1', execution_generation: 4 };
  event('message.start', {}, turn);
  event('session.info', { pending: ['a1','a2'].map(admission_id => ({ admission_id, status: 'started', execution_generation: 4 })) }, turn);
  event('message.complete', { status: 'complete', text: 'both' }, turn);
  event('message.complete', { status: 'complete', text: 'both' }, turn);
  const ends = events.filter(e => e.type === 'run.end');
  assert.equal(ends.length, 2);
  assert.equal(ends.find(e => e.runId === 'next').steered, true);
  assert.equal(ends.find(e => e.runId === 'r').text, 'both');
  assert.equal(chat.runs.size + chat.turns.size, 0);
});
test('resume recovers a prompt for a queued turn that started offline, never one settled before the snapshot', async () => {
  const { send, chat, link, events, intercept, ready, snapshot, calls } = await peer();
  intercept(m => m === 'prompt.submit' ? { status: 'queued', ref: { session_id: 's' }, admission_id: 'x' } : undefined);
  snapshot.replay_epoch = 'epoch';
  await send({});
  link.note('s', 3);
  link.onEvent = e => chat.onEvent(e);
  await ready(true);
  Object.assign(snapshot, { running: true, last_sequence: 6, execution_generation: 4,
    pending: [{ admission_id: 'x', status: 'started', execution_generation: 4 }],
    prompts: [{ kind: 'approval', prompt_id: 'open', execution_generation: 4, choices: ['deny'] }] });
  intercept(m => m === 'session.events.since' ? { events: [{ seq: 5, type: 'approval.request', admission_id: 'x',
    payload: { prompt_id: 'gone', choices: ['deny'], execution_generation: 4 } }] } : undefined);
  await chat.reattach('s');
  assert.deepEqual(calls.at(-1), ['session.events.since', { profile: 'default', session_id: 's', replay_epoch: 'epoch', last_sequence: 3 }]);
  const cards = events.filter(e => e.type === 'approval.requested');
  assert.equal(cards.length, 1);
  await chat.approve({ runId: 'r', approvalId: cards[0].approvalId, decision: 'deny' });
  assert.equal(calls.at(-1)[1].prompt_id, 'open');
});
test('a redirect only falls back to submit on explicit non-delivery, never on an ambiguous reply', async () => {
  for (const result of [{ status: 'rejected' }, {}, { status: 'rejected', delivered: false }, { status: 'redirected' }]) {
    const { send, calls, intercept } = await peer();
    await send({});
    intercept(m => m === 'session.redirect' ? result : undefined);
    const redirected = send({ runId: 'more', sessionKey: 's', queue: 'redirect' });
    if (result.delivered === false || result.status === 'redirected') await redirected;
    else await assert.rejects(redirected, { code: 'run_uncertain' });
    assert.equal(calls.find(([m]) => m === 'session.redirect')[1].execution_generation, 3);
    assert.equal(calls.filter(([m]) => m === 'prompt.submit').length, result.delivered === false ? 2 : 1);
  }
});
test('a malformed admission receipt or a missing execution after rewind cannot start a ghost run', async () => {
  for (const m of ['session.mutate', 'prompt.submit']) {
    const { send, chat, calls, intercept } = await peer();
    intercept(method => m !== method ? undefined : m === 'session.mutate' ? { operation: 'rewind', session_id: 's', revision: 8 } :
      { status: 'unknown', ref: { session_id: 's' }, admission_id: 'x' });
    await assert.rejects(send({ sessionKey: 's', rewind: 7 }), { code: 'run_uncertain' });
    assert.equal(calls.at(-1)[0], m);
    assert.equal(chat.runs.size, 0);
  }
});
