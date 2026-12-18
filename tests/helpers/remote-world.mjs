// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Run MVW's own permission checks, native provider helper, routes and transcript store in a temporary world.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {ownerSession, startServer, userSession} from './server.mjs';
import http from 'node:http';

export async function remoteWorld(kind,config,handler,test) {
  const key=randomUUID(), errors=[];
  const server=http.createServer(async(req,res)=>{
    try {
      const chunks=[];
      for await (const x of req) chunks.push(x);
      const binary=req.headers['content-type']?.startsWith('multipart/form-data;');
      const data=binary?Buffer.concat(chunks):chunks.length?JSON.parse(Buffer.concat(chunks)):null;
      const [status,body]=await handler({key,req,res,data});
      res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(body));
    } catch (e) { errors.push(e); res.writeHead(500).end(); }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  async function until(fn, label) {
    const limit = Date.now() + 35000;
    while (Date.now() < limit) {
      const result = await fn();
      if (result) return result;
      await wait(120);
    }
    throw Error('Timed out waiting for ' + label);
  }
  let world;
  try {
    world = await startServer({population:150});
    const owner = await ownerSession(world);
    const other = await userSession(world,owner,{login:'guest2', displayName:'Guest', role:'member'});
    async function call(path, body, status = 200) {
      const raw = Buffer.isBuffer(body);
      const res = await owner.request(body ? 'POST' : 'GET','/api/'+path,body,raw ? {'Content-Type':'application/octet-stream'} : {});
      const text = res.text;
      assert(!text.includes(key), 'credential in world response');
      assert.equal(res.status, status, path + ' ' + res.status + ': ' + text.slice(0,220));
      return JSON.parse(text);
    }
    const list = () => call('agent-providers');
    assert((await list()).kinds.some(k => k.id === kind && k.implemented && k.addable));
    const { id } = await call('connections', { kind:kind, scope:'installation', label:'Lab',
      config:{ url,...config }, secrets:{secret:key} });
    const ready = () => until(async () => {
      const p = (await list()).providers.find(x => x.id === id);
      if (p?.status?.state === 'error') throw Error(p.status.detail);
      return p?.status?.state === 'connected' && p.agents.length && p;
    }, 'agent desk');
    const p = await ready();
    const agent = p.agents[0].id;
    const menu = (method, params = {}, status) => call('agent-providers/call', { id, method, params }, status);
    const { session: { id:session } } = await call('chat-sessions/create', { agent, label:'Lab' });
    const send = (input, opts) => call('providers/runs', { agent, session, input, ...opts });
    async function finish({runId}, status = 'ok') {
      const events = await until(async () => {
        const batch = await call('providers/runs/events?run=' + runId + '&since=0');
        return batch.done && batch.events.map(e => e.event);
      }, 'native reply');
      const ends = events.filter(e => e.type === 'run.end');
      assert.equal(ends.length, 1);
      assert.equal(ends[0].status,status,ends[0].error);
      return ends[0];
    }
    // A shared installation does not share its native API credential or private chats.
    for (const res of [await other.post('/api/chat-sessions/create',{agent}), await other.get('/api/providers/history?agent='+agent+'&session='+session),
      await other.post('/api/agent-providers/call',{id,method:'agents.settings',params:{}})]) {
      assert([403,404].includes(res.status), 'Other user cannot open personal provider data: '+res.status);
      assert(!res.text.includes(key));
    }
    await test({id,agent,session,menu,call,list,ready,p,finish,send,url,until});
    await call('agent-providers/remove',{id});
    assert(!(await list()).providers.some(c=>c.id===id));
  } finally {
    server.close();
    server.closeAllConnections();
    await world?.stop();
  }
  if (errors.length) throw errors[0];
}
