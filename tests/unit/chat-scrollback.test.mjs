// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Exercise the real history coordinator and translators without an external provider.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileEcho } from '../../server/providers/file-drop.js';
import { Chat } from '../../server/chat/chat.js';
import { HistoryTickets } from '../../server/chat/scrollback.js';
import { Sessions } from '../../server/chat/sessions.js';
import { Transcripts } from '../../server/chat/transcript.js';
import { openDb } from '../../server/db.js';
import { LinkChat as Gateway } from '../../server/providers/openclaw/chat.js';
import { LinkChat as Hermes } from '../../server/providers/hermes/chat.js';
import { tempDir } from '../helpers/server.mjs';

function fixture(t, kind, provider, inproc = {}) {
  const dbs = openDb(tempDir('mvw-page-'));
  t.after(() => dbs.db.close());
  let now = 0;
  const transcripts = new Transcripts(dbs, { now: () => now }), sessions = new Sessions(dbs);
  const agent = { id: 2, key: 'test', nativeId: 'native', enabled: true, connectionId: 1 };
  const chat = new Chat({ transcripts, sessions, agents: { get: () => agent, canUse: () => agent.allowed !== false },
    registry: { implemented: () => true }, agentOk: () => true, bus: { on() {} }, inproc,
    connections: { get: () => ({ id: 1, enabled: true, kind }), secretsFor: () => ({}), mayReachLocal: () => false },
    host: { call: (k, method, p) => provider[method](p) } });
  const s = sessions.create(1, 2, 'private-session', 'Test');
  const read = (before, limit = 3) => chat.history({ account: { id: 1 } }, 2, s.id, { before, limit });
  const add = (text, ts, extra) => { now = ts; return transcripts.append(1, 2, s.id, { role: 'user', text, ...extra }); };
  return { agent, chat, s, transcripts, read, add };
}
const texts = page => page.messages.map(m => m.text);
const raw = i => ({ role: 'user', content: 'Line ' + i, timestamp: i * 1000, __openclaw: { id: 'native-' + i } });
const gateway = request => new Gateway({ offers: () => false, request }, { kind: 'openclaw', emit() {} });

for (const kind of ['models', 'agentapi']) test(kind + ': local keyset, simultaneous append, permission change and edited boundary', async t => {
  let calls = 0;
  const { agent, read, add, transcripts, s } = fixture(t, kind, null, { [kind]: async () => { calls++; } });
  for (let i = 1; i <= 7; i++) add('Line ' + i, 1);
  const last = await read();
  assert.equal(last.historySource, 'mirror');
  assert.deepEqual(texts(last), ['Line 5', 'Line 6', 'Line 7']);
  add('Line 8', 1);
  const mid = await read(last.before);
  assert.deepEqual(texts(mid), ['Line 2', 'Line 3', 'Line 4']);
  const first = await read(mid.before);
  assert.deepEqual(texts(first), ['Line 1']); assert.equal(first.before, null);
  assert.equal(calls, 0);
  agent.allowed = false;
  await assert.rejects(read(last.before), { status: 404 });
  agent.allowed = true; agent.connectionId++;
  await assert.rejects(read(last.before), { code: 'history_changed' });
  agent.connectionId--;
  transcripts.truncateFrom(1, s.id, last.messages[0].id);
  await assert.rejects(read(last.before), { code: 'history_changed' });
});

test('OpenClaw: follow byte-limited native cursors, keep a tool turn, and reject non-advancing and reset windows', async t => {
  const calls = [];
  let mode = '';
  const adapter = gateway(async (method, p) => {
    assert.equal(method, 'chat.history'); calls.push(p);
    if (!p.cursor) return { sessionId: 'private-id', messages: [raw(5), raw(6)], olderCursor: 'private-next', hasMore: true, nextOffset: 2 };
    if (mode === 'down') throw new Error('paused');
    const messages = [raw(1), { role: 'assistant', timestamp: 2000, content: [{ type: 'toolCall', id: 'a', name: 'browse', arguments: {} }] },
      { role: 'toolResult', toolCallId: 'a', content: 'done' }, { role: 'assistant', content: 'result' }];
    return { sessionId: mode === 'new' ? 'other' : 'private-id', messages, windowReset: mode === 'reset',
      olderCursor: mode === 'stuck' ? p.cursor : undefined };
  });
  const { read } = fixture(t, 'openclaw', adapter);
  const page = await read(null, 500);
  assert.deepEqual(texts(page), ['Line 5', 'Line 6']);
  assert.equal(page.historySource, 'provider'); assert.ok(page.before);
  assert.doesNotMatch(JSON.stringify(page), /private-|native-/);
  assert.equal(calls[0].maxBytes, 1048576); assert.equal(calls[0].limit, 500);
  for (mode of ['reset', 'new', 'stuck']) await assert.rejects(read(page.before), { code: 'history_changed' });
  mode = 'down'; await assert.rejects(read(page.before), { status: 502 });
  mode = '';
  const first = await read(page.before, 160);
  assert.equal(calls.at(-1).cursor, 'private-next'); assert.equal(calls.at(-1).limit, 160);
  assert.deepEqual(texts(first), ['Line 1', 'result']); assert.equal(first.before, null);
  assert.equal(first.messages[1].meta.steps.length, 1);
});

test('OpenClaw: an offset overlap after a reply does not duplicate rows or collapse repeated text', async t => {
  const rows = [1, 2, 3, 4, 5, 6, 7].map(i => ({ ...raw(i), content: 'again' }));
  const { read } = fixture(t, 'openclaw', gateway(async (_, { offset, limit }) => {
    const end = rows.length - offset;
    return { sessionId: 's', messages: rows.slice(Math.max(0, end - limit), end), hasMore: end > limit, nextOffset: offset + limit };
  }));
  const a = await read(); rows.push(raw(8));
  const b = await read(a.before), c = await read(b.before);
  const all = [...c.messages, ...b.messages, ...a.messages];
  assert.deepEqual(all.map(m => m.ts), [1, 2, 3, 4, 5, 6, 7].map(x => x * 1000));
  assert.equal(new Set(all.map(m => m.historyId)).size, 7); assert.equal(c.before, null);
});

test('OpenClaw: a byte limit beginning at a tool result still shows its output', async t => {
  const { read } = fixture(t, 'openclaw', gateway(async (_, p) => p.cursor
    ? { messages: [raw(1), { role: 'assistant', content: [{ type: 'toolCall', id: 'a', name: 'browse', arguments: {} }] }] }
    : { olderCursor: 'cut', messages: [{ role: 'toolResult', toolCallId: 'a', content: 'output' }, { role: 'assistant', content: 'answer' }] }));
  const a = await read();
  assert.deepEqual(texts(a), ['Line 1', 'answer']);
  assert.equal(a.messages[1].meta.steps[0].output, 'output');
  assert.equal(a.before, null);
});

test('OpenClaw: legacy full export and unequal display limits retain the same read window', async t => {
  const { read } = fixture(t, 'openclaw', gateway(async (_, p) => {
    if ('offset' in p) throw new Error('unexpected property offset');
    assert.equal(p.limit, 4);
    return { messages: [1, 2, 3, 4, 5, 6].map(raw) };
  }));
  const a = await read(null, 4), b = await read(a.before, 1), c = await read(b.before, 1);
  assert.deepEqual([...texts(c), ...texts(b), ...texts(a)], [1, 2, 3, 4, 5, 6].map(i => 'Line ' + i));
  assert.equal(c.before, null);
});

test('Hermes: slice after translation, preserve absolute positions, local marks, files and the active branch', async t => {
  const rows = [1, 2, 3, 4, 5, 6].map(id => ({ id, timestamp: id, role: id % 2 ? 'user' : 'assistant', content: id % 2 ? 'same' : 'reply ' + id }));
  rows.splice(2, 0, { role: 'assistant', content: 'hidden', display_kind: 'hidden' });
  const adapter = new Hermes({ rest: async (_, url) => url.endsWith('/messages') ? { messages: rows } : { session: { model: 'm' } } }, { kind: 'hermes', emit() {} });
  const { read, add } = fixture(t, 'hermes', adapter);
  add('same', 1000, { meta: { attachments: [{ name: 'old' }], to: ['A'] } });
  add('divider', 4500, { role: 'system', status: 'outing' });
  add('same', 5000, { meta: { attachments: [{ name: 'new' }], to: ['B'] } });
  add('failed', 7000, { role: 'system', status: 'failed' });
  const a = await read(null, 2);
  assert.equal(a.start, 4); assert.deepEqual(texts(a), ['same', 'reply 6', 'failed']);
  assert.equal(a.messages[0].meta.attachments[0].name, 'new'); assert.deepEqual(a.messages[0].meta.to, ['B']);
  rows.push({ id: 7, timestamp: 8, role: 'user', content: 'new' }, { id: 8, timestamp: 9, role: 'assistant', content: 'reply 8' });
  const b = await read(a.before, 2), c = await read(b.before, 2);
  assert.deepEqual(texts(b), ['same', 'reply 4', 'divider']); assert.equal(b.messages[0].meta.attachments, undefined);
  assert.deepEqual(texts(c), ['same', 'reply 2']); assert.equal(c.messages[0].meta.attachments[0].name, 'old');
  assert.equal(c.before, null); assert.equal(c.start, 0);
  rows[5].content = 'edited';
  await assert.rejects(read(a.before), { code: 'history_changed' });
});

test('merged history counts repeated lines; on a provider outage a mirror window stays local', async t => {
  let down = false;
  const { read, add } = fixture(t, 'mock', { async history() {
    if (down) throw new Error('down');
    return { messages: [{ role: 'user', text: 'a' }, { role: 'assistant', text: 'b' }] };
  } });
  for (const text of ['a', 'a', 'c']) add(text, 1);
  const last = await read(null, 2); assert.equal(last.historySource, 'merged');
  assert.deepEqual(texts(last), ['a', 'c']); assert.deepEqual(texts(await read(last.before)), ['a', 'b']);
  down = true;
  const local = await read(null, 2); assert.equal(local.unavailable, true);
  down = false;
  assert.deepEqual(texts(await read(local.before)), ['a']);
});

test('pagination state is bounded and scoped', () => {
  const tickets = new HistoryTickets();
  const first = tickets.issue('a', 'mirror', { id: 2 });
  assert.equal(tickets.read('b', first), null);
  assert.equal(tickets.read('a', first).position.id, 2);
  for (let i = 0; i < 2048; i++) tickets.issue('a', 'mirror', { id: i });
  assert.equal(tickets.read('a', first), null);
});

function localFile(name) {
  return { meta: { attachments: [{ name }], fileDelivery: { native: 1, shared: 0 } } };
}
const chips = rows => rows.filter(m => m.role === 'user').map(m =>
  [m.meta?.attachments?.[0]?.name || null, m.meta?.fileDelivery?.native || 0]);

test('a repeated prompt counts preceding and intervening plain turns before restoring local upload receipts', async t => {
  const rows = [1, 2, 3, 4].map(i => ({ ...raw(i), content:'same' }));
  const { read, add } = fixture(t, 'openclaw', gateway(async () => ({ messages: rows })));
  add('same', 985); add('same', 1980, localFile('model.zip')); add('same', 2990); add('same', 3980, localFile('pic.jpg'));
  assert.deepEqual(chips((await read(null, 8)).messages), [[null,0], ['model.zip',1], [null,0], ['pic.jpg',1]]);
});

test('a partial, extra or rewritten repeated turn never steals a receipt', async t => {
  const rows = [1, 2].map(i => ({ ...raw(i), content:'same' }));
  const { read, add } = fixture(t, 'openclaw', gateway(async () => ({ messages: rows })));
  add('same', 985); add('same', 1980, localFile('photo.png'));
  rows.pop();
  assert.deepEqual(chips((await read()).messages), [[null,0]]);
  rows.push({ ...raw(2), content:'same' }, { ...raw(3), content:'same' });
  assert.deepEqual(chips((await read()).messages), [[null,0],[null,0],[null,0]]);
  rows[1].content='edited';
  rows.pop();
  assert.deepEqual(chips((await read()).messages), [[null,0],[null,0]]);
});

test('a provider append between pages does not move an upload to the same plain prompt on another page', async t => {
  const rows = [1, 2, 3, 4, 5, 6].map(i => ({ ...raw(i), content:'same' }));
  const { read, add } = fixture(t, 'openclaw', gateway(async (_, { offset, limit }) => {
    const end = rows.length - offset;
    return { sessionId:'s', messages:rows.slice(Math.max(0,end-limit),end), hasMore:end>limit, nextOffset:offset+limit };
  }));
  for (let i=1; i<=6; i++) add('same', i*1000-10, i===2 || i===5 ? localFile('file'+i) : undefined);
  const a=await read(null,2);
  rows.push({ ...raw(7), content:'same' });
  const all=[...a.messages];
  let next=a.before;
  for(let n=0;next && n<6;n++) {
    const page=await read(next,2);
    all.unshift(...page.messages);
    next=page.before;
  }
  assert.equal(next,null);
  assert.deepEqual(chips(all), [[null,0],['file2',1],[null,0],[null,0],['file5',1],[null,0]]);
});

test('equal timestamps split across pages suppress ambiguous local receipts rather than moving them', async t => {
  const rows=[1,2].map(i=>({ ...raw(i), content:'same', timestamp:1000 }));
  const { read, add }=fixture(t, 'openclaw', gateway(async () => ({ messages:rows })));
  add('same',1000);add('same',1000,localFile('second'));
  const a=await read(null,1), b=await read(a.before,1);
  assert.deepEqual(chips([...b.messages,...a.messages]),[[null,0],[null,0]]);
});

test('an upload followed by identical plain text keeps its original receipt even with a provider echo', async t => {
  const rows = [{ ...raw(1), content: 'same with a native file reference' }, { ...raw(2), content: 'same' }];
  const { read, add } = fixture(t, 'openclaw', gateway(async () => ({ messages: rows })));
  const first = localFile('first.blend');
  first.meta.fileEcho = fileEcho(rows[0].content);
  add('same', 990, first);
  add('same', 1990);
  const page = await read();
  assert.deepEqual(texts(page), ['same', 'same']);
  assert.deepEqual(chips(page.messages), [['first.blend', 1], [null, 0]]);
  rows[0].content = 'same';
  assert.deepEqual(chips((await read()).messages), [['first.blend', 1], [null, 0]]);
});

test('a truncated preview cannot claim a file just because the visible text is the same', async t => {
  const row = { ...raw(1), content: 'same', __openclaw: { id: 'native-1', truncated: true, reason: 'display-cap' } };
  const { read, add } = fixture(t, 'openclaw', gateway(async () => ({ messages: [row] })));
  add('same', 980, localFile('private.zip'));
  const page = await read();
  assert.equal(page.messages[0].meta.historyPreview, true);
  assert.deepEqual(chips(page.messages), [[null, 0]]);
});
