// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NanoChat, userText } from '../server/providers/nanobot/chat.js';
import { normalize } from '../server/providers/bus.js';

const p = { agent: 'desk', agentKey: 'main', sessionKey: 'native-1', runId: 'office-1', input: 'Hello' };
const frame = (req, event, fields) => ({ chat_id: req.chat_id, turn_id: req.turn_id, event, ...fields });
const ack = req => frame(req, 'message_accepted', { starts_turn: true });
function setup() {
  const events = [], requests = [], sessions = [];
  const link = {
    connectionId: 'link-1',
    readyFrame: { upload: { path: '/api/attachments', token: 'test-only' } },
    emit: e => events.push(normalize(e)),
    openSession: async x => { sessions.push(x); return x.sessionKey === '@new' ? 'native-2' : x.sessionKey; },
    http: async () => ({ reference: 'temp-id' }),
    send(req) {
      requests.push(req);
      if (link.onSend) link.onSend(req);
      else chat.frame(ack(req));
    },
  };
  const chat = new NanoChat(link);
  return { chat, events, requests, link, sessions };
}

test('nanobot: correlate a new chat by chat and turn, buffer deltas until ACK, stop at turn_end only', async () => {
  const { chat, events, requests, link } = setup();
  link.onSend = req => {
    chat.frame(frame(req, 'delta', { text: 'first', turn_seq: 3 }));
    chat.frame({ ...ack(req), chat_id: 'wrong' });
    chat.frame({ ...ack(req), turn_id: 'wrong' });
    chat.frame(frame(req, 'turn_end', { turn_id: 'webui-system:other' }));
    assert.equal(events.length, 0);
    chat.frame(ack(req));
    chat.frame(ack(req));
  };
  const result = await chat.run({ ...p, sessionKey: '@new' });
  assert.deepEqual(result, { runId: p.runId, sessionKey: 'native-2' });
  const req = requests[0];
  assert.deepEqual({ ...req, turn_id: 'id' }, { type: 'message', content: 'Hello', chat_id: 'native-2', webui: true, turn_id: 'id' });
  assert.deepEqual(events.map(e => e.type), ['run.start', 'run.delta']);
  assert.equal(events[0].agentKey, 'desk');
  chat.frame(frame(req, 'delta', { text: 'duplicate', turn_seq: 3 }));
  chat.frame(frame(req, 'delta', { turn_id: 'external', text: 'private' }));
  chat.frame(frame(req, 'message', { chat_id: 'foreign', text: 'private' }));
  chat.frame(frame(req, 'stream_end', { turn_seq: 4, text: 'first (edited)' }));
  assert.equal(events.at(-1).replace, true);
  chat.frame(frame(req, 'stream_end', { turn_seq: 5, stream_id: 'next', text: 'next' }));
  assert.equal(events.at(-1).text, 'first (edited)\n\nnext');
  chat.frame(frame(req, 'turn_end', { usage: { prompt_tokens: 32, completion_tokens: 10, context_tokens: 30 }, context_window_tokens: 1000 }));
  chat.frame(frame(req, 'turn_end'));
  assert.equal(events.at(-2).type, 'usage.update');
  const end = events.at(-1);
  assert.equal(end.type, 'run.end');
  assert.equal(end.status, 'ok');
  assert.equal(end.tokensIn, 32);
  assert.equal(end.tokensOut, 10);
  assert.equal(end.text, 'first (edited)\n\nnext');
  assert.doesNotMatch(JSON.stringify(events), /private|duplicate/);
  assert.equal(chat.runs.size, 0);
});

test('nanobot: scoped reasoning, tool progress, usage, no raw paths or embedded credentials', async () => {
  const { chat, events, requests } = setup();
  await chat.run(p);
  const req = requests[0];
  const t = { call_id: 'call-1', name: 'read_file', arguments: { path: '/private' }, result: 'private' };
  chat.frame(frame(req, 'retry_status', { state: 'cleared', attempt: 1 }));
  chat.frame(frame(req, 'reasoning_delta', { text: 'detail' }));
  for (const phase of ['start', 'start', 'end']) chat.frame(frame(req, 'message', {
    kind: 'tool_hint', text: 'private', tool_events: [{ ...t, phase }],
  }));
  chat.frame(frame(req, 'message', { kind: 'progress', text: 'Reading' }));
  chat.frame(frame(req, 'message', { text: 'Done', media: ['/private'], media_urls: [{ url: 'private' }] }));
  chat.frame(frame(req, 'turn_end'));
  assert.deepEqual(events.map(e => e.type), ['run.start','run.delta','tool.start','tool.end','run.status','run.delta','run.delta','run.end']);
  assert.equal(events[3].ok, true);
  assert.match(events.at(-1).text, /^Done\n\nOpen .*nanobot/);
  assert.equal(events.at(-1).thinking, 'detail');
  assert.doesNotMatch(JSON.stringify(events), /private|arguments|result/);
});

test('nanobot: optional project text carried only at user privilege, unwrap only tagged office turns', async () => {
  const { chat, requests } = setup();
  await chat.run({ ...p, project: { name: 'Test', instructions: 'First.\n\nSecond.' } });
  const req = requests[0];
  assert.match(req.content, /First.\\n\\nSecond./);
  assert.equal(userText({ text: req.content, turn_id: req.turn_id }), p.input);
  assert.equal(userText({ text: req.content, turn_id: 'other' }), req.content);
  assert.equal(Object.hasOwn(req, 'system'), false);
  chat.frame(frame(req, 'turn_end'));
});

test('nanobot: preflight bytes, unsupported files, slash commands before opening or posting', async () => {
  const { chat, requests, sessions } = setup();
  for (const input of ['  /pairing approve code', '\x85/restart@bot', '/__shell command', '/stop', '/model fast'])
    await assert.rejects(chat.run({ ...p, input }), { code: 'bad_request' });
  await assert.rejects(chat.run({ ...p, input: '🗂'.repeat(16385) }), { code: 'too_large' });
  await assert.rejects(chat.run({ ...p, attachments: [{ name: 'box.zip', size: 80, mime: 'application/zip' }] }), { code: 'attachment_refused' });
  assert.equal(requests.length + sessions.length, 0);
});

test('nanobot: native file-only message has no text filler, no paths and no receipt on refusal or queue race', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mvo-nano-turn-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = { path: path.join(dir, 'source'), name: 'notes.txt', size: 5, mime: 'text/plain',
    sha256: createHash('sha256').update('notes').digest('hex') };
  await fs.writeFile(file.path, 'notes');
  for (const mode of ['accepted', 'queue', 'denied', 'lost', 'mismatch']) {
    const { chat, events, link, requests } = setup();
    link.onSend = req => {
      assert.deepEqual(req.media, [{ reference: 'temp-id', name: 'notes.txt' }]);
      assert.equal(req.content, '');
      assert.doesNotMatch(JSON.stringify(req), /source|test-only/);
      if (mode === 'denied') chat.frame(frame(req, 'error', { detail: 'attachment_rejected', reason: 'secret' }));
      else if (mode === 'lost') chat.lost(new Error('secret'));
      else if (mode === 'queue') chat.frame({ ...ack(req), starts_turn: false, waiting_for_model: true });
      else if (mode === 'mismatch') chat.frame({ ...ack(req), media_urls: [] });
      else chat.frame(ack(req));
    };
    const run = chat.run({ ...p, input: '', attachments: [file] });
    if (mode === 'denied' || mode === 'lost') {
      await assert.rejects(run, err => err.code === (mode === 'denied' ? 'attachment_refused' : 'run_uncertain') && !err.message.includes('secret'));
      assert.equal(events.length, 0);
    } else if (mode === 'queue') {
      assert.deepEqual(await run, {runId:p.runId, sessionKey:p.sessionKey, queued:true});
      assert.equal(events.at(-1).steered, true);
    } else {
      assert.deepEqual((await run).fileDelivery, mode === 'mismatch' ? undefined : { native: 1, shared: 0 });
      chat.frame(frame(requests[0], 'turn_end'));
    }
    assert.equal(requests.length, 1);
    assert.equal(chat.runs.size, 0);
  }
});

test('nanobot: connection loss before submit vs after acceptance; no auto replay, preserve partial answer', async () => {
  const { chat, link, events, requests } = setup();
  const old = link.openSession;
  link.openSession = async x => { chat.lost(); return old(x); };
  await assert.rejects(chat.run(p), { code: 'unavailable' });
  assert.equal(requests.length, 0);
  link.openSession = old;
  await chat.run(p);
  chat.frame(frame(requests[0], 'delta', { text: 'partial' }));
  chat.lost(new Error('secret'));
  chat.frame(frame(requests[0], 'message', { text: 'lost' }));
  chat.lost();
  assert.equal(events.at(-1).status, 'interrupted');
  assert.equal(events.at(-1).text, 'partial');
  assert.equal(events.filter(e => e.type === 'run.end').length, 1);
  assert.doesNotMatch(JSON.stringify(events), /secret/);
  assert.equal(requests.length, 1);
});

test('nanobot: simultaneous chats stay separate; terminal failure maps without raw error data', async () => {
  const { chat, requests, events } = setup();
  const current = chat.run(p);
  await assert.rejects(chat.run({...p, runId:'duplicate'}), {code:'busy'});
  await current;
  await chat.run({...p, runId:'other', sessionKey:'native-2'});
  chat.frame(frame(requests[0], 'turn_end', { outcome: 'failed', failure_error_kind:'billing', failure_message:'token=secret' }));
  assert.equal(events.at(-1).status, 'error');
  assert.match(events.at(-1).error, /billing/);
  assert.equal(chat.runs.size, 1);
  chat.frame(frame(requests[1], 'message', { text: 'plain response' }));
  chat.frame(frame(requests[1], 'turn_end'));
  assert.equal(events.at(-1).runId, 'other');
  assert.equal(events.at(-1).text, 'plain response');
  assert.equal(events.at(-1).status, 'ok');
  assert.doesNotMatch(JSON.stringify(events), /secret/);
});

test('nanobot: stop confirms sole turn ownership and waits for cancellation of the original turn', async () => {
  const { chat, requests, link, events } = setup();
  await chat.run(p);
  const original = requests[0];
  for (const ids of [undefined, [], ['external'], [original.turn_id, 'external']]) {
    link.request = async (req, match) => {
      assert.deepEqual(req, {type:'attach',chat_id:p.sessionKey});
      const reply = {event:'attached',chat_id:p.sessionKey,live_turn_ids:ids};
      assert.equal(match(reply), true);
      return reply;
    };
    await assert.rejects(chat.stop(p), {code:'stale'});
  }
  assert.equal(requests.length, 1);
  link.request = async () => ({live_turn_ids:[original.turn_id]});
  link.onSend = req => {
    assert.equal(req.content, '/stop');
    assert.notEqual(req.turn_id, original.turn_id);
    chat.frame(ack(req));
    assert.equal(events.at(-1).type, 'run.start');
    chat.frame(frame(original,'turn_end',{outcome:'cancelled'}));
  };
  assert.deepEqual(await chat.stop(p), {ok:true,aborted:true});
  assert.equal(events.at(-1).status, 'stopped');
  await assert.rejects(chat.stop(p), {code:'stale'});
});

test('nanobot: a completed turn wins a race with stop recheck; no stale cancel', async () => {
  const { chat, requests, link } = setup();
  await chat.run(p);
  link.request = async () => {
    chat.frame(frame(requests[0],'turn_end'));
    return {live_turn_ids:[requests[0].turn_id]};
  };
  await assert.rejects(chat.stop(p), {code:'stale'});
  assert.equal(requests.length, 1);
});

test('nanobot: enforce negotiated UTF-8 and serialized limits, never treat reasoning as answer text',async()=>{
  const {chat,link,requests,sessions,events}=setup();
  link.limits={message:{max_text_bytes:5},transport:{max_frame_bytes:30}};
  await assert.rejects(chat.run({...p,input:'💡💡'}),{code:'too_large'});
  assert.equal(sessions.length,0);
  await assert.rejects(chat.run(p),{code:'too_large'});
  assert.equal(requests.length,0);
  link.limits.transport.max_frame_bytes=4096;
  await chat.run(p);
  chat.frame(frame(requests[0],'message',{kind:'reasoning',text:'internal'}));
  chat.frame(frame(requests[0],'message',{text:'visible'}));
  chat.frame(frame(requests[0],'turn_end',{outcome:'completed'}));
  assert.equal(events.at(-1).text,'visible');
});

test('nanobot: World history tickets use opaque cursors and reject stale generations', async () => {
  const {history}=await import('../server/providers/nanobot/sessions.js');
  const key='websocket:native-1';
  let generation=1;
  const link={chat:{current:new Map()},read:async path=>{
    if(path==='/api/sessions') return {sessions:[{key}]};
    const older=path.endsWith('&before=older');
    return {sessionKey:key,events:[{event:'message',chat_id:'native-1',text:older?'past':'now'}],
      page:{history_generation:generation,has_more_before:!older,before_cursor:older?null:'older'}};
  }};
  const read=position=>history(link,{sessionKey:'native-1',page:{limit:1,position}});
  const newest=await read();
  assert.equal(newest.messages[0].text,'now');
  assert.equal((await read(newest.earlier)).messages[0].text,'past');
  generation++;
  assert((await read(newest.earlier)).changed);
});
