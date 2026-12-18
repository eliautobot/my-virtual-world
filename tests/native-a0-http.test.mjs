// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import assert from 'node:assert/strict';
import {remoteWorld} from './helpers/remote-world.mjs';
const id='Abc-Zero_0',items=[],bytes=Buffer.from([80,75,0,255,21]);
let posts=0, offset=0;
await remoteWorld('agent-zero',{lifetime:42,project:'Studio',profile:'developer'},({key,req,data})=>{
  assert.equal(req.headers['x-api-key'],key);
  assert.equal(req.method,'POST');
  if (req.url==='/api/api_log_get') {
    if (!data.context_id) return [400,{error:'context_id is required'}];
    if (data.context_id!==id) return [404,{error:'Context not found'}];
    return [200,{context_id:id,log:{total_items:items.length+offset,items:items.slice(-data.length),start_position:offset,progress_active:false}}];
  }
  assert.equal(req.url,'/api/api_message');
  assert.equal(data.lifetime_hours,42);
  posts++;
  if (data.message==='lost') return [503,{error:'remote work may already have begun'}];
  if (data.message==='denied') return [403,{error:'forbidden'}];
  if (!items.length) {
    assert(!data.context_id);
    assert.equal(data.project_name,'Studio');
    assert.equal(data.agent_profile,'developer');
    assert.deepEqual(Buffer.from(data.attachments[0].base64,'base64'),bytes);
  } else {
    assert.equal(data.context_id,id);
    assert(!data.project_name && !data.agent_profile);
  }
  const response='Reply: '+data.message, timestamp=Date.now()/1000;
  const content=data.message.length===20000 ? 'a'.repeat(4490)+'\n\n<< 5032 Characters hidden >>\n\n'+'z'.repeat(10478) : data.message;
  items.push({type:'user',content,kvps:{attachments:data.attachments?.map(f=>f.filename)||[]},timestamp},
    {type:'agent',content:'REDACT',heading:'REDACT',timestamp},{type:'response',agentno:0,content:response,timestamp});
  return [200,{context_id:id,response}];
},async({call,menu,agent,session,send,finish,p})=>{
  assert.deepEqual(p.agents.map(a=>a.nativeId),['main']);
  await call('connections/update',{id:p.id,config:{url:'https://example.invalid'}},400);
  const {session:draft}=await call('chat-sessions/create',{agent,label:'Interrupted'});
  const failure=await finish(await send('lost',{session:draft.id}),'error');
  assert.match(failure.error,/Contexts.*New chat/);
  for (const opts of [{},{regenerate:true}]) {
    const blocked=await call('providers/runs',{agent,session:draft.id,input:'follow-up',...opts},409);
    assert.equal(blocked.code,'context_unconfirmed');
  }
  assert.equal(posts,1);
  // A known rejection, in contrast, is safe to correct in the same draft.
  assert.match((await finish(await send('denied'),'error')).error,/denied access/);
  const {attachment}=await call('chat/attachments?name=a.zip',bytes);
  const first=await finish(await send('hello',{attachments:[attachment.id]}));
  assert.equal(first.fileDelivery?.native,1);
  assert.equal((await finish(await send('again'))).text,'Reply: again');
  const status=await menu('context.inspect',{id});
  assert.equal(status.total,6);
  assert(!JSON.stringify(status).includes('REDACT'));
  const {session:opened}=await call('chat-sessions/open',{agent,key:id});
  assert.equal(opened.id,session);
  const {messages}=await call('providers/history?agent='+agent+'&session='+session);
  assert(!JSON.stringify(messages).includes('REDACT'));
  assert(messages.some(m=>m.text==='hello' && m.meta?.fileDelivery?.native===1));
  assert(messages.some(m=>m.text==='Reply: again'));
  const prompts=['x','y'].map(c=>'a'.repeat(4490)+c.repeat(5032)+'z'.repeat(10478));
  for (const text of prompts)
    assert.equal((await finish(await send(text,{attachments:[attachment.id]}))).fileDelivery?.native,1);
  const history=await call('providers/history?agent='+agent+'&session='+session);
  const rows=history.messages.filter(m=>m.role==='user').slice(-2);
  assert.deepEqual(rows.map(m=>m.text),prompts);
  assert(rows.every(m=>m.meta?.fileDelivery?.native===1 && m.meta.attachments[0].id===attachment.id));
  assert(!JSON.stringify(history).includes('fileEcho'));
  // The partial-log merge must retain verified files without duplicating long messages.
  offset=1000;
  const tail=(await call('providers/history?agent='+agent+'&session='+session)).messages;
  for (const text of prompts) {
    const matches=tail.filter(m=>m.role==='user' && m.text===text);
    assert.equal(matches.length,1);
    assert.equal(matches[0].meta?.fileDelivery?.native,1);
  }
  assert(!JSON.stringify(tail).includes('Characters hidden'));
  // An unrelated native message with an identical prompt cannot claim the prior upload.
  offset=0;
  items.unshift({...items[0],kvps:{attachments:[]}});
  const repeat=(await call('providers/history?agent='+agent+'&session='+session)).messages.filter(m=>m.text==='hello');
  assert.deepEqual(repeat.map(m=>m.meta?.fileDelivery?.native),[undefined,1]);
  assert.equal(posts,6);
});
console.log('PASS Agent Zero desk, manager form, native context binding, follow-up, ZIP receipt, filtered history and removal');
