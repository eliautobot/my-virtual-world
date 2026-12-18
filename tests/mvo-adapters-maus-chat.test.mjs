// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LinkChat } from '../server/providers/mausbot/chat.js';
import { normalize } from '../server/providers/bus.js';
import { Turn, catalog, historyOf, requestOf } from '../server/providers/mausbot/translate.js';

const route = '/api/bots/bot';
const here = { agent: 'desk', agentKey: 'bot', sessionKey: 'right', runId: 'run', input: 'hello' };
const model = { instanceId: 'engine', model: 'org/model' };
const task = { threadId: 'right', title: 'Title', modelSelection: model };
const bot = { id: 'bot', modelSelection: model, tasks: [task, { threadId: 'gone', archivedAt: 42 }] };
const entry = (id, parentId, text, role = 'bot') => ({ id, parentId, role, kind: 'text', text });
const user = entry('sent', null, 'hello', 'user');
function setup(options = {}) {
  const events = [], calls = [], emit = e => events.push(normalize(e));
  const link = { connectionId: 'conn', connected: true, admin: options.admin ?? true,
    async request(method, path, body, opts) {
      calls.push({ method, path, body, opts });
      if (path === route + '?messages=0') return { bot };
      if (path === '/api/bots?messages=0') return { bots: [bot] };
      if (path === route + '/threads/right') return { thread: options.task || task };
      if (path === route + '/tasks') return { bot, task };
      if (path === route + '/messages') {
        options.duringSend?.(chat);
        return { threadId: 'right', message: user };
      }
      if (path.startsWith('/api/threads/right/messages?')) {
        const rows = options.rows || [user];
        const cursor = new URL(path, 'https://office.invalid').searchParams.get('before');
        const stop = cursor ? rows.findIndex(m => m.id === cursor) : rows.length;
        return { messages: rows.slice(Math.max(0, stop - 3), stop), activeLeafId: rows.at(-1).id, hasMore: stop > 3 };
      }
      if (path === '/api/threads/right/respond') return { ok: true };
      if (path === route + '/interrupt') return { ok: true };
      if (path === route + '/tasks/right' && method === 'PATCH') return { task: { ...task, ...body } };
      if (path === '/api/instances') return { instances: options.instances || [] };
      throw Error('Unexpected: ' + path);
    } };
  const chat = new LinkChat(link, { emit });
  const feed = event => chat.onEvent({ kind: 'runtime', event: { threadId: 'right', turnId: 't', ...event } });
  const card = c => chat.onEvent({ kind: 'message', threadId: 'right', message: { role: 'bot', kind: 'options', card: c } });
  return { chat, link, events, calls, feed, card };
}

test('fresh run is lazy and pinned; early events retained, other threads and replayed frames ignored', async () => {
  const { chat, calls, events, feed } = setup({ duringSend(c) {
    c.onEvent({ kind: 'runtime', event: { type: 'turn.started', threadId: 'right', turnId: 't' } });
    c.onEvent({ kind: 'runtime', event: { type: 'content.delta', eventId: 'first', threadId: 'right', turnId: 't',
      streamKind: 'assistant_text', itemId: 'item', delta: 'first' } });
  } });
  const sent = await chat.run({ ...here, sessionKey: '@new' });
  assert.equal(sent.sessionKey, 'right');
  assert.equal(calls[0].body.select, false);
  assert.equal(calls[1].body.threadId, 'right');
  assert.equal(calls[1].body.answer, 'never');
  assert.equal(calls[1].body.sendId, calls[0].body.sendId);
  for (const extra of [{ threadId: 'wrong' }, { turnId: 'other' }, { eventId: 'first' }]) {
    feed({ type: 'content.delta', streamKind: 'assistant_text', delta: 'foreign', ...extra });
  }
  feed({ type: 'item.completed', itemId: 'item', itemType: 'assistant_text', text: 'corrected' });
  feed({ type: 'turn.completed', ok: true });
  await chat.reconcile(chat.runs.get(here.runId));
  assert.deepEqual(events.map(e => e.type), ['run.start', 'run.delta', 'run.delta', 'run.end']);
  assert.equal(events[1].text, 'first');
  assert.equal(events[2].replace, true);
  assert.equal(events[3].text, 'corrected');
  assert.equal(events[3].status, 'ok');
  assert.equal(chat.runs.size, 0);
});

test('limited devices use bot membership, reject channels, alien histories, files and path traversal before reading', async () => {
  const { chat, calls } = setup({ admin: false });
  assert.equal((await chat.sessions(here)).sessions.length, 1);
  const alien = { ...here, sessionKey: 'other' };
  for (const fn of ['watch', 'history', 'run', 'patchSession', 'media']) {
    await assert.rejects(chat[fn]({ ...alien, ref: { source: 'id:screen' } }), { code: 'not_found' });
  }
  await assert.rejects(chat.history({ ...here, sessionKey: '../../other' }), { code: 'bad_request' });
  await assert.rejects(chat.history({ ...here, agentKey: 'a/b' }), { code: 'bad_request' });
  assert(calls.every(c => c.path === route + '?messages=0'));
  assert.equal((await chat.history(here)).messages[0].text, 'hello');
});

test('linked history across native pages and inactive branches, no duplicates or digest', async () => {
  const rows = [user, entry('b', 'sent', 'obsolete'), entry('c', 'b', 'old fork'), entry('d', 'sent', 'active answer'),
    { ...entry('e', 'd', 'duplicate'), kind: 'digest' }, entry('f', 'e', 'same', 'user'), entry('g', 'f', 'same')];
  const { chat } = setup({ rows });
  const found = [];
  let before = null;
  for (let i = 0; i < 10; i++) {
    const result = await chat.history({ ...here, historyPage: { limit: 1, before } });
    assert.equal(result.messages.length, 1);
    found.push(result.messages[0].id);
    before = result.historyPage.next;
    if (!before) break;
  }
  assert.deepEqual(found, ['g', 'f', 'd', 'sent']);
  const world = [];
  let position = null;
  for (let i=0;i<10;i++) {
    const batch = await chat.history({...here, page:{position, limit:1}});
    assert.equal(batch.messages.length, 1);
    assert(batch.messages[0].historyId);
    world.push(batch.messages[0].id);
    position = batch.earlier;
    if (!position) break;
  }
  assert.deepEqual(world, found, 'World history tickets follow the same active branch');
  assert.equal(historyOf({ ...user, text: 'hello\n<attached-file path="/hidden" name="X" />' }).text, 'hello');
});

test('MausBot model and effort changes affect only this thread and use the live inventory', async () => {
  const instances = [{ instanceId: 'engine', snapshot: { state: 'available' }, models: { options: [
    { id: 'org/model', variants: [{ id: 'low' }] }, { id: 'legacy', effortLevels: ['high'] }] } },
    { instanceId: 'offline', snapshot: { state: 'offline' }, models: { default: 'not here' } }];
  const { chat, calls } = setup({ instances });
  const { models } = await chat.models(here);
  assert.equal(models.length, 2);
  assert.deepEqual(models[0].effort, [{ id: 'low', label: 'low' }]);
  await chat.patchSession({ ...here, effort: 'low' });
  assert.deepEqual(calls.at(-1).body, { modelSelection: { ...model, variant: 'low' }, requireAvailableModel: true });
  await chat.patchSession({ ...here, effort: 'high', model: models[1].id });
  assert.equal(calls.at(-1).body.modelSelection.effort, 'high');
  await assert.rejects(chat.patchSession({ ...here, model: 'unavailable' }), { code: 'bad_request' });
  await assert.rejects(chat.patchSession({ ...here, effort: 'high' }), { code: 'bad_request' });
  assert(!catalog(instances).has('offline:not here'));
});

test('approval and question cards are scoped to a pending run and support no permanent grants', async () => {
  const { chat, calls, events, card } = setup();
  await chat.run(here);
  const ask = { requestType: 'permission', requestId: 'approve', title: 'Allow?', subtitle: 'Open a document' };
  card(ask); card(ask);
  assert.equal(events.filter(e => e.type === 'approval.requested').length, 1);
  await assert.rejects(chat.approve({ ...here, approvalId: ask.requestId, decision: 'allow-always' }), { code: 'bad_request' });
  await assert.rejects(chat.approve({ ...here, approvalId: 'wrong', approved: true }), { code: 'not_found' });
  await chat.approve({ ...here, approvalId: 'approve', decision: 'deny' });
  assert.deepEqual(calls.at(-1).body, { requestId: 'approve', behavior: 'deny' });
  await assert.rejects(chat.approve({ ...here, approvalId: 'approve', approved: true }), { code: 'not_found' });
  card({ requestType: 'question', requestId: 'q', questionRequest: { questions: [{ question: 'What color?' }] } });
  await chat.answer({ ...here, questionId: 'q', answers: { 1: ['blue'] } });
  assert.equal(calls.at(-1).body.behavior, 'answer');
  assert(calls.at(-1).body.message.endsWith('[["What color?","blue"]]'));
  card({ requestType: 'question', requestId: 'skip', subtitle: 'What size?' });
  await chat.answer({ ...here, questionId: 'skip', cancel: true });
  // "dismiss" hides a previously answered card. Sending it on a pending question returns 409.
  assert.deepEqual(calls.at(-1).body, { requestId: 'skip', behavior: 'deny' });
  assert.equal(requestOf({ requestId: 'other', skillRequest: {} }), null);
  assert.equal(requestOf({ ...ask, subtitle: 'x'.repeat(4001) }), null);
  chat.close('test');
});

test('native option card updates resolve once, and reloaded history does not ask again', () => {
  const approval = { requestType: 'permission', title: 'Approval needed' };
  const question = { requestType: 'question', title: 'Your bot has a question' };
  for (const [base, update, label, result] of [
    [approval, { answered: 'allow' }, 'Approved', 'allow-once'],
    [approval, { answered: 'deny' }, 'Denied', 'deny'],
    [approval, { answered: { behavior: 'allow' } }, 'Approved', 'allow-once'],
    [approval, { expired: true }, 'Approval request expired', 'cancelled'],
    [approval, { stopped: true }, 'Approval request cancelled', 'cancelled'],
    [approval, { answered: 'unknown' }, 'Approval request closed', 'cancelled'],
    [question, { answered: 'answer' }, 'Question answered', 'answered'],
    [question, { answered: 'deny' }, 'Question skipped', 'cancelled'],
    [question, { dismissed: true }, 'Question cancelled', 'cancelled'],
  ]) {
    const pending = { ...base, requestId: 'id', subtitle: 'Details' };
    const settled = { ...pending, ...update };
    const history = card => historyOf({ id: 'm', role: 'bot', kind: 'options', card }).text;
    assert.equal(history(pending), base.title + ': Details');
    assert.equal(history(settled), label + ': Details');
    assert.equal(requestOf(settled), null);
    const events = [], turn = new Turn(e => events.push(e));
    turn.card(pending);
    turn.card(settled);
    turn.card(settled);
    turn.feed({ type: 'request.resolved', requestId: 'id', behavior: 'deny' });
    assert.equal(events.length, 2);
    assert.equal(events[1].type, base === approval ? 'approval.resolved' : 'question.resolved');
    assert.equal(events[1].decision ?? events[1].status, result);
    assert.equal(turn.pending.size, 0);
  }
});

test('disconnect reconciles only this message; incomplete and failed turns are not successes', async () => {
  const rows = [entry('old', null, 'stale'), user,
    { ...entry('foreign', 'sent', 'other answer'), requestMessageId: 'elsewhere', turnTerminal: true }];
  const { chat, events } = setup({ rows });
  await chat.run(here);
  chat.onDown();
  chat.onReady();
  rows.push({ ...entry('reply', 'sent', 'partial'), requestMessageId: user.id, turnSucceeded: false });
  await chat.reconcile(chat.runs.get('run'));
  assert.equal(events.at(-1).status, 'error');
  assert.equal(events.at(-1).text, 'partial');
  chat.close('test');
});

test('external activity tracks partial updates, watched streaming and targeted interruption', async () => {
  const { chat, events, calls, feed } = setup();
  await chat.watch(here);
  chat.onEvent({ kind: 'bot', bot: { ...bot, tasks: [{ ...task, busy: true, activity: 'waiting-on-you' }] } });
  chat.onEvent({ kind: 'bot', tasksPartial: true, bot: { ...bot, tasks: [{ threadId: 'two', busy: true }] } });
  assert.deepEqual(events.at(-1).keys, ['right', 'two']);
  assert.deepEqual(events.at(-1).waiting, ['right']);
  chat.onEvent({ kind: 'message', threadId: 'right', message: user });
  feed({ type: 'turn.started' });
  assert.equal(events.at(-1).outside, true);
  const runId = events.at(-1).runId;
  feed({ type: 'item.started', itemType: 'tool', itemId: 'toolId', title: 'Fetch' });
  feed({ type: 'item.completed', itemType: 'tool', itemId: 'toolId', ok: true });
  feed({ type: 'thread.token-usage.updated', contextTokens: 40, contextWindow: 512 });
  assert.equal(events.at(-1).used, 40);
  await chat.stop({ runId });
  assert.deepEqual(calls.at(-1).body, { threadId: 'right', turnId: 't' });
  assert.equal(events.at(-1).status, 'stopped');
  chat.onDown();
  assert.equal(events.at(-1).active, false);
});

test('multi-segment streaming keeps complete prose, including exact repeated text', () => {
  const turn = new Turn(() => {});
  const text = 'full answer '.repeat(20000);
  for (const itemId of ['1', '2']) {
    turn.feed({ type: 'content.delta', itemId, streamKind: 'assistant_text', delta: 'beginning' });
    turn.feed({ type: 'item.completed', itemId, itemType: 'assistant_text', text });
  }
  assert.equal(turn.text, text + '\n\n' + text);
});
