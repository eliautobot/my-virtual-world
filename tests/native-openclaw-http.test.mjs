// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A real world server and two independent principals; a loopback fixture handles the Gateway protocol.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { startServer, ownerSession, userSession } from './helpers/server.mjs';
import { startFakeOpenClaw } from './helpers/fake-openclaw.mjs';

test('native OpenClaw routing, project intents, lifecycle receipts and sharing', async t => {
  const gw = await startFakeOpenClaw();
  t.after(() => gw.stop());
  const world = await startServer({population:150});
  t.after(() => world.stop());
  const owner = await ownerSession(world);
  const member = await userSession(world,owner,{login:'guest-test',displayName:'Friend',role:'member'});
  const project = {id:'demo',source:'registered',repoRoot:'/private/repo',displayName:'Demo'};
  const create = gw.methods['sessions.create'], describe = gw.methods['sessions.describe'];
  let written = 0, deletions = 0;
  gw.methods['projects.list'] = () => ({projects:[project,{...project,id:'hidden',agentId:'other'}]});
  gw.methods['sessions.create'] = params => {
    const r = create(params);
    if (!params.projectId) return r;
    written++;
    gw.sessions.get(r.key).projectId = params.projectId;
    return {...r,entry:{sessionId:r.sessionId,projectId:params.projectId}};
  };
  gw.methods['sessions.describe'] = params => {
    const result = describe(params);
    if (result.session) result.session.projectId = gw.sessions.get(params.key).projectId;
    return result;
  };
  gw.methods['sessions.delete'] = ({key}) => { deletions++; return {ok:true,key,deleted:false}; };
  const c = await owner.post('/api/connections',{kind:'openclaw',label:'Test',scope:'installation',
    config:{url:gw.url,access:'full'},secrets:{token:gw.token}});
  let agent;
  for(let i=0;i<120&&!agent;i++){
    const list = (await owner.get('/api/agent-providers')).json.providers;
    agent = list.find(p=>p.id===c.json.id && p.status?.state==='connected')?.agents[0]?.id;
    if(!agent) await wait(100);
  }
  assert.ok(agent);
  const memberId = (await member.get('/api/auth/me')).json.account.id;
  assert.equal((await owner.post('/api/agents/share',{id:agent,kind:'account',who:String(memberId),level:'use'})).status,200);
  const projects = '/api/providers/openclaw/projects?agent='+agent;
  const start = '/api/providers/openclaw/projects/chat', open = '/api/chat-sessions/open';
  assert.equal((await member.get(projects)).status,403);
  const first = await owner.get(projects);
  assert.equal(first.status,200,first.text);
  assert.deepEqual(first.json.projects,[{id:project.id,source:project.source,displayName:project.displayName}]);
  const choice = {agent,projectId:project.id,intent:first.json.intent};
  assert.equal((await member.post(start,choice)).status,403);
  project.repoRoot = '/private/replacement';
  assert.ok((await owner.post(start,choice)).status>=400);
  assert.equal(written,0,'a changed checkout must be reviewed again');
  choice.intent = (await owner.get(projects)).json.intent;
  const reply = await owner.post(start,choice);
  assert.equal(reply.status,200,reply.text);
  assert.ok((await owner.post(start,choice)).status>=400,'intents are single use');
  assert.equal(written,1);
  const key = reply.json.sessionKey;
  const selected = await owner.post(open,{agent,key});
  assert.equal(selected.status,200,selected.text);
  const row = selected.json.session;
  assert.equal(row.key,key);
  for(const wrong of ['agent:other:main',key+'-missing']){
    const miss=await owner.post(open,{agent,key:wrong});
    assert.equal(miss.status,404,miss.text);
    assert.equal(miss.json.session,undefined);
  }
  assert.equal((await member.post(open,{agent,key})).status,404);
  const own = (await member.post('/api/chat-sessions/create',{agent,label:'Mine'})).json.session;
  for(const action of ['steerNow','stopObserved','dismissInput']){
    assert.equal((await member.post('/api/providers/openclaw/input',
      {agent,session:own.id,action,nativeSessionId:row.nativeId,id:'x',runId:'x'})).status,403);
  }
  const del = observed => owner.post('/api/chat-sessions/delete',{agent,session:row.id,observed});
  const conflict=await del({...row,revision:'old'});
  assert.equal(conflict.status,409,conflict.text);
  assert.equal(deletions,0,'never delete another revision');
  const rejected = await del(row);
  assert.equal(rejected.status,502,rejected.text);
  assert.equal(deletions,1);
  assert.equal((await owner.post(open,{agent,session:row.id})).json.session.key,key,'no receipt: keep the local session');
});
