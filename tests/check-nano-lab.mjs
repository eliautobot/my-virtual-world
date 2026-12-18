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
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// NANOBOT_PYTHON=/path/to/venv/bin/python node tests/check-nano-lab.mjs (nanobot-ai==0.5.1).
// Real MVW proxy, helper and native WebUI gateway. No user config, provider credentials or outside calls.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

if (!process.env.NANOBOT_PYTHON) {
  console.log('SKIP nanobot lab: set NANOBOT_PYTHON to a venv Python with nanobot-ai==0.5.1');
  process.exit(0);
}
const secret = randomUUID(), children = [];
async function until(fn, label) {
  const limit = Date.now() + 35000;
  while (Date.now() < limit) {
    for (const c of children) assert(!c.error && c.proc.exitCode == null && !c.proc.signalCode,
      c.error?.message || c.name + ' exited before ' + label);
    const result = await fn();
    if (result) return result;
    await wait(120);
  }
  throw Error('Timed out waiting for ' + label);
}
async function launch(name, python, fixture, nano = false) {
  const home = await mkdtemp(join(tmpdir(), 'office-nanobot-'));
  const script = fileURLToPath(new URL('fixtures/' + fixture, import.meta.url));
  const proc = spawn(python, [...(nano ? ['-I'] : []), '-B', '-u', script, ...(nano ? ['--named-order'] : [])], {
    cwd: home, env: { HOME: home, TMPDIR: home, PATH: process.env.PATH, VO_UPDATE_CHECK: '0', LOGURU_LEVEL: 'WARNING',
      ...(!nano && { PYTHONPATH: process.env.PYTHONPATH }) }, stdio: ['pipe', 'pipe', 'inherit'],
  });
  const c = { name, proc, home };
  children.push(c);
  c.end = new Promise(done => proc.once('close', done));
  proc.once('error', e => { c.error = e; });
  createInterface({input:proc.stdout}).on('line', line => {
    if (line.startsWith('PORT=')) c.url = 'http://127.0.0.1:' + Number(line.slice(5));
    if (line === 'RESTARTED') c.restarted = true;
  });
  proc.stdin.on('error', e => { c.error = e; });
  if (nano) proc.stdin.write(secret + '\n');
  await until(() => c.url, name);
  return c;
}
let socket;
try {
  const nano = await launch('nanobot', resolve(process.env.NANOBOT_PYTHON), 'nanobot/gateway.py', true);
  await boot();
  await until(async () => {
    const response = await fetch(nano.url + '/webui/bootstrap', { redirect:'error',
      headers:{ Authorization:'Bearer ' + secret }, signal:AbortSignal.timeout(2000) }).catch(() => null);
    return response?.ok && (await response.json()).api_token;
  }, 'native WebUI');
  async function call(path, body, status = 200) {
    const raw = Buffer.isBuffer(body);
    const res = await owner.request(body?'POST':'GET','/api/'+path,body,raw?{'Content-Type':'application/octet-stream'}:{});
    const text=res.text;
    assert(!text.includes(secret) && !text.includes('nbwt_'), 'credential in MVW response');
    assert.equal(res.status, status, path + ' ' + res.status + ': ' + text.slice(0,220));
    return JSON.parse(text);
  }
  const list = () => call('agent-providers');
  assert((await list()).kinds.some(k => k.id === 'nanobot' && k.implemented && k.addable));
  const { id } = await call('connections', { kind:'nanobot', scope:'installation', label:'Lab',
    config:{ url:nano.url, access:'full' }, secrets:{ secret } });
  const ready = () => until(async () => {
    const p = (await list()).providers.find(x => x.id === id);
    if (p?.status?.state === 'error') throw Error(p.status.detail);
    return p?.status?.state === 'connected' && p.agents.length && p;
  }, 'nanobot desk');
  const p = await ready();
  assert.deepEqual(p.agents.map(a => a.nativeId), ['main']);
  const agent = p.agents[0].id;
  const menu = (method, params = {}, status) => call('agent-providers/call', { id, method, params }, status);
  // Create two synthetic DM requests in the disposable gateway's own store.
  // Exercise nanobot's real WebUI read, authenticated mutations and persisted result.
  function pairingFixture(script) {
    return execFileSync(resolve(process.env.NANOBOT_PYTHON),['-I','-B','-c',`
from pathlib import Path
from nanobot.config.paths import get_data_dir
from nanobot.pairing.store import generate_code, list_pending, is_approved
root=Path.cwd()
assert root.name.startswith("office-nanobot-") and root==Path.home() and get_data_dir().resolve().is_relative_to(root)
${script}`], {cwd:nano.home,env:{HOME:nano.home,TMPDIR:nano.home,PATH:process.env.PATH,LOGURU_LEVEL:'ERROR'},encoding:'utf8'}).trim();
  }
  const codes=pairingFixture('for who in ["lab-one","lab-two"]: print(generate_code("lab",who))').split('\n');
  const pairing=await menu('pairing.list');
  assert.equal(pairing.requests.length,2);
  assert(codes.length===2 && codes.every(c=>c && !JSON.stringify(pairing).includes(c)));
  for (const [sender,action] of [['lab-one','approve'],['lab-two','deny']]) {
    const {review}=pairing.requests.find(r=>r.channel==='lab' && r.sender===sender);
    assert.deepEqual(await menu('pairing.resolve',{review,action,confirmed:true}),{ok:true,action});
  }
  assert.deepEqual(await menu('pairing.list'),{requests:[]});
  pairingFixture('assert not list_pending() and is_approved("lab","lab-one") and not is_approved("lab","lab-two")');
  console.log('PASS confirmed DM pairing decisions; no pairing codes exposed to office clients');
  const overview = await menu('overview');
  assert(overview.uploads && overview.models.some(m => m.id === 'fast'));
  const s = overview.settings;
  assert.deepEqual(s.order.map(i => overview.models[i].id), ['primary','fast']);
  assert.deepEqual([s.outputTokens, s.contextTokens, s.temperature], [2048, 32768, 0.25]);
  assert.equal(s.workspaceRestriction, true);
  assert.equal(s.heartbeat, false);
  assert.equal(s.mcpServers, 0);
  for (const key of ['supportsImages','imageFallback','shell','web']) assert.equal(typeof s[key], 'boolean', key);
  for (const key of ['toolIterations','concurrentSubagents']) assert(Number.isInteger(s[key]), key);
  assert(!JSON.stringify(overview).includes(secret));
  const readSection=async key=>(await menu('settings.read')).sections.find(x=>x.key===key);
  const save=async (s,values)=>assert((await menu('settings.update',{key:s.key,revision:s.revision,values})).ok);
  const rt=await readSection('runtime');
  const path='agents.defaults.max_tool_iterations';
  const prior=rt.fields.find(f=>f.id===path).value;
  await save(rt,{[path]:prior+1});
  const next=await readSection('runtime');
  assert.equal(next.fields.find(f=>f.id===path).value,prior+1);
  await save(next,{[path]:prior});
  await save(await readSection('order'),{order:['fast','primary']});
  await save(await readSection('order'),{order:['primary','fast']});
  await save(await readSection('model:primary'),{temperature:0.7,supports_images:false});
  await save(await readSection('model:primary'),{temperature:0.25,supports_images:true});
  await save(await readSection('create'),{name:'other',provider:'custom',model:'lab-other'});
  await save(await readSection('search'),{max_results:6});
  await save(await readSection('image'),{max_images_per_turn:2});
  await save(await readSection('audio'),{max_duration_sec:60});
  const integrations=await menu('integrations.list');
  assert(integrations.mcp.length && integrations.channels.length && integrations.usage.total===0);
  assert((await menu('jobs.list')).jobs.every(j=>j.locked));
  console.log('PASS native management writes, read-back, services, usage and protected jobs');
  const skill = (await menu('skills')).skills.find(s => s.toggle && s.available);
  assert(skill);
  for (const enabled of [!skill.enabled, skill.enabled]) {
    await menu('skill.toggle', { name:skill.name, enabled });
    assert.equal((await menu('skills')).skills.find(s => s.name === skill.name).enabled, enabled);
  }
  console.log('PASS nanobot authentication, assistant, native defaults, fallback order, presets and skill round-trip');

  const { session: { id:session } } = await call('chat-sessions/create', { agent, label:'Lab' });
  const frames = [];
  socket = new WebSocket(world.url.replace('http:', 'ws:') + '/ws',{headers:{cookie:owner.cookie}});
  socket.onmessage = event => { if (typeof event.data === 'string') { const frame=JSON.parse(event.data); if (frame.t==='chat') frames.push(frame); } };
  await until(() => socket.readyState===WebSocket.OPEN, 'office socket');
  const send = (input, opts) => call('providers/runs', { agent, session, input, ...opts });
  async function finish({runId}, status = 'ok') {
    const events = await until(async () => {
      const batch = await call('providers/runs/events?run=' + runId + '&since=0');
      return batch.done && batch.events.map(e => e.event);
    }, 'native reply');
    const ends = events.filter(e => e.type === 'run.end');
    assert.equal(ends.length, 1);
    assert.equal(ends[0].status, status, ends[0].error);
    if (status === 'ok') {
      await until(() => frames.some(f => f.run === runId && f.event?.type === 'run.end'), 'socket end');
      assert.equal(frames.filter(f => f.run === runId && f.delta?.text).map(f => f.delta.text).join(''), ends[0].text);
    }
    return ends[0].text;
  }
  assert.equal(await finish(await send('hello', {model:'fast'})), 'Lab: hello');
  const chats = async () => (await menu('sessions')).sessions;
  const [chat] = await chats();
  assert.equal(chat.model, 'fast');
  await call('chat-sessions/prefs', {agent, session, model:null});
  assert([null,'default','primary'].includes((await chats())[0].model));
  await call('chat-sessions/prefs', {agent, session, model:'fast'});
  assert.equal((await chats())[0].model,'fast');
  console.log('PASS native chat preset reset and reselection');
  const bytes = Buffer.from('File contents ' + randomUUID());
  const {attachment} = await call('chat/attachments?name=sample.txt', bytes);
  const sent = await send('verify', {attachments:[attachment.id]});
  assert.deepEqual(sent.fileDelivery, {native:1,shared:0});
  assert.equal(await finish(sent), 'Lab: ' + createHash('sha256').update(bytes).digest('hex'));
  const history = async () => (await call('providers/history?agent=' + agent + '&session=' + session)).messages;
  const log = await history();
  assert(log.some(m => m.text === 'Lab: hello'));
  assert(log.some(m => m.text === 'verify' && m.meta?.fileDelivery?.native === 1));
  const hold = await send('LAB_HOLD');
  await wait(400);
  await call('providers/interrupt', { run:hold.runId });
  await finish(hold, 'stopped');
  console.log('PASS native stream, history, verified file handoff and cancellation');

  const tasks='providers/tasks', qs='?agent='+agent+'&session='+session;
  const delegation=await send('MVO_DELEGATE');
  const task=await until(async()=>(await call(tasks+qs)).active.find(t=>t.title==='Desk test'),'task start');
  assert(task && !task.prompt);
  const detail=await call(tasks+'/one'+qs+'&task='+task.id);
  assert.equal(detail.task.prompt,'LAB_HOLD');
  await call(tasks+qs+'&scope=agent',undefined,400);
  const stopped=await call(tasks+'/cancel',{agent,session,task:task.id});
  assert.equal(stopped.cancelled,stopped.task.status==='cancelled');
  await until(async()=>(await call(tasks+qs)).recent.some(t=>t.id===task.id && t.status==='cancelled'),'confirmed task cancellation');
  await finish(delegation);
  const transcript=await call(tasks+'/history'+qs+'&task='+task.id);
  assert(Array.isArray(transcript.messages));
  console.log('PASS subagent discovery, exact-task Stop and transcript');
  assert(!JSON.stringify(frames).includes(secret) && !JSON.stringify(frames).includes('nbwt_'));
  socket.close();
  await restartWorld();
  await ready();
  assert((await history()).some(m => m.text === 'Lab: hello'));
  await call('providers/archive', { agent, session });
  assert((await chats()).some(s => s.key === chat.key && s.archived));
  await call('chat-sessions/open', { agent, key:chat.key }, 404);
  await menu('sessions.restore', { key:chat.key });
  const {session:restored} = await call('chat-sessions/open', { agent, key:chat.key });
  assert.equal(restored.key, chat.key);
  await call('chat-sessions/delete', { agent, session:restored.id });
  assert(!(await chats()).some(s => s.key === chat.key));
  await call('connections/update', { id, config:{ access:'chat' } });
  await ready();
  assert(!Object.hasOwn(await menu('overview'), 'settings'));
  await call(tasks+'?agent='+agent+'&session='+restored.id, undefined, 404);
  await menu('pairing.list',{},403);
  for (const action of ['pairing.resolve','recovery.continue','recovery.dismiss'])
    await menu(action,{confirmed:true},403);
  await menu('skill.toggle', { name:skill.name, enabled:!skill.enabled }, 403);
  await call('agent-providers/remove', { id });
  assert(!(await list()).providers.some(p => p.id === id));
  console.log('PASS helper restart, archive, restore, exact open, deletion, access gate and removal');
} finally {
  if (socket?.readyState === WebSocket.OPEN) socket.close();
  await done();
  for (const c of children.reverse()) {
    c.proc.stdin.end();
    const timer = setTimeout(() => c.proc.kill('SIGKILL'), 10000);
    await c.end;
    clearTimeout(timer);
    await rm(c.home, {recursive:true,force:true,maxRetries:3});
  }
}
