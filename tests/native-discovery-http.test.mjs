// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Even a provider listing many remote agents is subject to the world-wide active agent limit.
import {test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {startServer,ownerSession} from './helpers/server.mjs';

test('demo mode: automatic provider discovery never activates more than three agents',async t => {
  const roster = Array.from({length:5},(_,i) => ({
    id:'agent-'+randomUUID(),name:'Assistant '+(i+1),model:'local/fixture',agent_type:'letta_v1_agent'
  }));
  let writes = 0;
  const service=createServer((req,res)=>{
    if(req.method!=='GET') writes++;
    const url=new URL(req.url,'http://localhost');
    const reply=url.pathname==='/v1/agents/'&&!url.searchParams.has('after')?roster:[];
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(reply));
  });
  await new Promise(resolve=>service.listen(0,'127.0.0.1',resolve));
  t.after(()=>{service.closeAllConnections();service.close();});
  const world=await startServer({demo:true,agents:0,population:150});
  t.after(()=>world.stop());
  const owner=await ownerSession(world);
  const connected=await owner.post('/api/connections',{kind:'letta',label:'Test',scope:'installation',
    config:{url:'http://127.0.0.1:'+service.address().port,access:'chat'},secrets:{secret:randomUUID()}});
  assert.equal(connected.status,200);
  let rows;
  for(let i=0;i<90;i++){
    rows=(await owner.get('/api/agent-providers')).json.providers.find(p=>p.id===connected.json.id)?.agents;
    if(rows?.length===roster.length) break;
    await wait(100);
  }
  assert.equal(rows?.length,5);
  const active=[],blocked=[];
  for(const row of rows){
    const can=(await owner.get('/api/chat/can?agent='+row.id)).json;
    if(can.ok) active.push(row);
    else { assert.equal(can.reason,'licence'); blocked.push(row); }
  }
  assert.equal(active.length,3);
  assert.equal(blocked.length,2);
  for(const {id:agent} of blocked){
    const create=await owner.post('/api/chat-sessions/create',{agent});
    const response=create.status===200?await owner.post('/api/providers/runs',{agent,session:create.json.session.id,input:'Test'}):create;
    assert.equal(response.status,403);assert.equal(response.json.code,'licence_required');
  }
  assert.equal(writes,0,'no provider side effects');
});
