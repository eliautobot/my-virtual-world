// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { startServer, ownerSession, httpClient } from './helpers/server.mjs';
let first, world, owner;
async function boot(){
  world = first = await startServer({population:150});
  owner = await ownerSession(world);
}
async function restartWorld(){
  const {login,password} = owner;
  await world.stop({keepData:true});
  world=await startServer({data:first.data,population:150});
  owner=httpClient(world.url);
  await owner.signIn(login,password);
}
async function done() {
  if (world && world !== first) await world.stop();
  await first?.stop();
}
// OMB_CLI=/absolute/path/to/openmausbot/cli.js node tests/check-maus-lab.mjs
// Real MVW HTTP proxy + real provider helper + real isolated MausBot. Only the model is scripted.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { startLab } from './fixtures/mausbot/lab.mjs';

if (!process.env.OMB_CLI) {
  console.log('SKIP MausBot integration: set OMB_CLI to an installed openmausbot/cli.js (Node 24+)');
  process.exit(0);
}
async function until(fn, name, ms = 15000) {
  const limit = Date.now() + ms;
  while (Date.now() < limit) {
    const r = await fn();
    if (r) return r;
    await wait(160);
  }
  throw new Error('Timed out waiting for ' + name);
}
const turns = new Map();
const lab = await startLab({ reply(prompt, request) {
  turns.set(prompt, JSON.stringify(request.messages.findLast(m => m.role === 'user')?.content));
  return 'Fixture reply: ' + prompt;
} });
try {
  await boot();
  const code = await lab.pairCode();
  async function call(path, body, status = 200) {
    const res= await owner.request(body?'POST':'GET','/api/'+path,body);
    const raw = res.text;
    assert(!raw.includes(code) && !raw.includes('omb_sess_'), 'credential in MVW response');
    assert.equal(res.status, status, path + ' ' + res.status + ' ' + raw.slice(0, 280));
    return JSON.parse(raw);
  }
  const list = () => call('agent-providers');
  const kind = (await list()).kinds.find(k => k.id === 'mausbot');
  assert(kind?.implemented && kind.addable);
  assert(!kind.fields.some(f => f.system));
  const form = { kind: 'mausbot', scope: 'installation', label: 'Lab', config: { url: lab.url, access: 'full' }, secrets: { pairCode: code } };
  await call('connections', { ...form, config: { url: lab.url + '/pair#code=' + code } }, 400);
  const { id } = await call('connections', form);
  const provider = async () => (await list()).providers.find(p => p.id === id);
  const ready = () => until(async () => {
    const row = await provider();
    if (row?.status?.state === 'error') throw Error(row.status.detail);
    return row?.status?.state === 'connected' && row.agents.length >= lab.bots.length && row;
  }, 'pairing & roster');
  const paired = await ready();
  assert(paired.paired && !paired.secrets.pairCode);
  assert.deepEqual(paired.agents.map(a => a.nativeId).sort(), lab.bots.map(b => b.id).sort());
  const roster = async () => {
    const rows = await call('agents');
    return (rows.agents || rows).filter(a => a.provider?.kind === 'mausbot');
  };
  await until(async () => (await roster()).length === paired.agents.length, 'office desks');
  const menu = (method, params, status) => call('agent-providers/call', { id, method, params }, status);
  assert.equal((await menu('overview')).bots, lab.bots.length);
  for (const tab of ['agents','channels','models','automations']) await menu(tab + '.list');
  console.log('PASS MVW discovery + desks, secure pairing & menus');
  const [a,b] = paired.agents;
  const { id: room } = await menu('channels.create', { changes: { name: 'Desk chat', memberIds: [a.nativeId,b.nativeId],
    defaultResponder: { kind: 'member', botId: a.nativeId } } });
  const channel = () => menu('channels.history', { id: room });
  const { threadId } = await channel();
  const post = { id: room, text: 'Team update', threadId, sendId: crypto.randomUUID(), mention: a.nativeId };
  await menu('channels.send', { ...post, threadId: 'not-current' }, 400);
  await menu('channels.send', post);
  await menu('channels.send', post);
  const roomLog = await until(async () => {
    const r = await channel();
    return r.messages.some(m => m.text.startsWith('Fixture reply: ')) && r;
  }, 'channel response');
  assert.equal(roomLog.messages.filter(m => m.text === post.text).length, 1);
  console.log('PASS native channel message, duplicate receipt, wrong-thread guard & reply');
  const agent = a.id;
  const sessions = async a => (await call('chat-sessions?agent=' + a.id)).sessions;
  assert((await sessions(a)).some(s => s.key === lab.bots.find(x => x.id === a.nativeId).threadId));
  const send = async (bot, input) => {
    const agent = bot.id;
    const { session } = await call('chat-sessions/create', { agent, label: 'Office test' });
    return sendTo(agent, session.id, input);
  };
  async function sendTo(agent, session, input) {
    const { runId } = await call('providers/runs', { agent, session, input });
    const events = await until(async () => {
      const r = await call('providers/runs/events?run=' + runId + '&since=0');
      return r.done && r.events.map(e => e.event);
    }, 'reply to ' + input, 30000);
    const ends = events.filter(e => e.type === 'run.end');
    assert.equal(ends.length, 1);
    assert.equal(ends[0].status, 'ok', ends[0].error);
    assert.equal(ends[0].text, 'Fixture reply: ' + input);
    return session;
  }
  const [sid, sid2] = await Promise.all([send(a,'office-one'),send(b,'office-two')]);
  const history = async (agent,session) => (await call('providers/history?agent=' + agent + '&session=' + session)).messages;
  const log = await history(agent,sid);
  assert(log.some(m => m.text === 'Fixture reply: office-one') && !JSON.stringify(log).includes('office-two'));
  assert((await history(b.id,sid2)).some(m => m.text === 'Fixture reply: office-two'));
  await call('chat-sessions/rename', { agent, session: sid, label: 'Reviewed' });
  console.log('PASS concurrent runs, independent native histories & rename');
  // Test the actual payload seen by the model, not just the project editor or the office mirror.
  const { project } = await call('chat/projects/create', { agent, name: 'Work', instructions: 'Initial context' });
  const { session } = await call('chat-sessions/create', { agent, label: 'Project task' });
  const move = project => call('chat-sessions/move', { agent, session: session.id, project });
  await move(project.id);
  await sendTo(agent, session.id, 'first-project');
  assert.match(turns.get('first-project'), /Initial context/);
  await call('chat/projects/update', { agent, project: project.id, instructions: 'Changed context' });
  await sendTo(agent, session.id, 'follow-project');
  assert.match(turns.get('follow-project'), /Changed context/);
  assert.doesNotMatch(turns.get('follow-project'), /Initial context/);
  const projectHistory = await history(agent, session.id);
  assert.deepEqual(projectHistory.filter(m => m.role === 'user').map(m => m.text), ['first-project', 'follow-project']);
  await sendTo(agent, sid, 'other-chat');
  await move(null);
  await sendTo(agent, session.id, 'outside-project');
  for (const key of ['other-chat', 'outside-project']) assert.doesNotMatch(turns.get(key), /Initial context|Changed context/);
  console.log('PASS first and follow-up model payloads, updated instructions, clean native history and project isolation');
  await call('connections/update', { id, config: { url: 'http://127.0.0.1' } }, 400);
  await call('connections/update', { id, config: { access: 'chat' } });
  await ready();
  await menu('agents.create', { changes: { name: 'Refused' } }, 403);
  await call('agent-providers/reconnect', { id });
  await ready();
  await restartWorld();
  const restored = await ready();
  assert(!restored.secrets.pairCode && restored.paired);
  assert((await history(agent,sid)).some(m => m.text === 'Fixture reply: office-one'));
  const other = lab.bots.find(x => x.id === b.nativeId);
  await lab.api('/api/bots/' + other.id, { name: 'Renamed externally' }, 'PATCH');
  await until(async () => (await provider()).agents.some(x => x.id === b.id && x.name === 'Renamed externally'), 'external roster change');
  const output = await call('agent-providers/remove', { id });
  assert(output.unpaired);
  assert.equal(await provider(), undefined);
  assert.equal((await lab.api('/api/auth/sessions')).sessions.length, 0);
  console.log('PASS access controls, reconnect, persisted pairing, external rename, removal & revocation');
  // Check a denial from the native device itself, not just the local Chat only setting.
  const limited = await call('connections', { ...form, secrets: { pairCode: await lab.pairCode(true) } });
  await until(async () => (await list()).providers.find(p => p.id === limited.id && p.status?.state === 'connected'
    && p.status.code === 'scope_limited' && p.agents.length), 'limited device');
  const denial = await call('agent-providers/call', { id: limited.id, method: 'agents.create',
    params: { changes: { name: 'Refused' } } }, 403);
  assert.equal(denial.code, 'forbidden');
  assert.equal((await lab.api('/api/bots?messages=0')).bots.length, lab.bots.length);
  assert((await call('agent-providers/remove', { id: limited.id })).unpaired);
  console.log('PASS native limited device: forbidden is a 403, not a gateway failure');
} finally {
  await done();
  await lab.close();
}
