// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setImmediate as tick} from 'node:timers/promises';
import {LettaChat} from '../server/providers/letta/chat.js';
import {normalize} from '../server/providers/bus.js';
import {endpoint,json} from '../server/providers/remote.js';

const conversation={id:'conv-one',agent_id:'agent-first'};
const p={runId:'r',agent:'desk',agentKey:conversation.agent_id,sessionKey:conversation.id,input:'hello'};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
const assistant=content=>({message_type:'assistant_message',content});
const reason=stop_reason=>({message_type:'stop_reason',stop_reason});
const failure=error_type=>({message_type:'error_message',run_id:'run-1',error_type,message:'HIDDEN',detail:'HIDDEN'});
const usage={message_type:'usage_statistics',prompt_tokens:12,completion_tokens:4,context_tokens:82};
const finish={messages:[assistant('done')],stop_reason:reason('end_turn'),usage};
function fixture(response=()=>finish,ctx=conversation) {
  const calls=[],events=[];
  const chat=new LettaChat({connectionId:'c',emit:e=>events.push(normalize(e)),
    async request(path,options={}) {
      calls.push({path,...options});
      if (path==='/conversations/conv-one/messages') return response(options,path);
      return ctx;
    }});
  const end=async()=>{
    await tick();
    const ends=events.filter(e=>e.type==='run.end');
    assert.equal(ends.length,1);
    return ends[0];
  };
  return {chat,calls,events,end};
}
function stream(...frames) {
  return ({onEvent})=>{
    for (const frame of frames) onEvent(typeof frame==='string'?frame:JSON.stringify(frame));
    return null;
  };
}
async function file(t,data=png) {
  const dir=await mkdtemp(join(tmpdir(),'mvo-letta-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'private.png');
  await writeFile(path,data);
  return {path,name:'private.png',size:data.length,mime:'image/png',sha256:createHash('sha256').update(data).digest('hex')};
}

test('new named conversation, native POST, completion and subsequent ownership check',async()=>{
  const {chat,calls,events,end}=fixture();
  const out=await chat.run({...p,sessionKey:'@new'});
  assert.deepEqual(out,{runId:p.runId,sessionKey:conversation.id});
  assert.equal(calls[0].path,'/conversations/?agent_id=agent-first');
  assert.equal(calls[0].method,'POST');
  assert.equal(calls[1].method,'POST');
  assert.equal(calls[1].body.streaming,true);
  assert.equal(calls[1].body.stream_tokens,true);
  assert.equal(calls[1].body.messages[0].role,'user');
  assert.equal(calls[1].body.messages[0].content,p.input);
  const reply=await end();
  assert.equal(reply.status,'ok');
  assert.equal(reply.text,'done');
  assert.equal(reply.tokensIn,12);
  assert.equal(reply.tokensOut,4);
  assert.equal(events[0].type,'run.start');
  assert(events.every(e=>e.agentKey==='desk' && e.sessionKey===p.sessionKey && e.runId===p.runId));
  await chat.run({...p,runId:'other',input:'again'});
  assert.equal(calls[2].path,'/conversations/conv-one');
  assert.notEqual(calls[1].body.messages[0].otid,calls[3].body.messages[0].otid);
  assert.equal(calls.length,4);
});
test('wrong desk, default, changed or invalid context cannot dispatch',async()=>{
  for(const row of [{agent_id:'agent-other',id:p.sessionKey},{...conversation,id:'conv-other'},null]) {
    const {chat,calls}=fixture(undefined,row);
    await assert.rejects(chat.run(p),{code:'not_found'});
    assert.equal(calls.length,1);
    assert(!calls[0].method);
  }
  for(const key of ['default','agent-first','../agent-first','conv-a?x','']) {
    const {chat,calls}=fixture();
    await assert.rejects(chat.run({...p,sessionKey:key}),{code:'not_found'});
    assert.equal(calls.length,0);
  }
});
test('SSE tokens, tools including multiple calls, and usage omit all hidden provider fields',async()=>{
  const {chat,events,end}=fixture(stream(
    {message_type:'ping',run_id:'run-1'},
    {message_type:'reasoning_message',reasoning:'HIDDEN'},
    {message_type:'tool_call_message',tool_calls:[{name:'search',tool_call_id:'1',arguments:'HIDDEN'},{name:'lookup',tool_call_id:'2'}]},
    {message_type:'tool_return_message',tool_returns:[{tool_call_id:'1',status:'success',tool_return:'HIDDEN'},{tool_call_id:'2',status:'error',stderr:['HIDDEN']}]},
    {...assistant('One '),id:'m1'}, {...assistant([{type:'reasoning',text:'HIDDEN'},{type:'text',text:'two'}]),id:'m1'},
    {...assistant('Next'),id:'m2'},reason('end_turn'),usage,'[DONE]'));
  await chat.run(p);
  const done=await end();
  assert.equal(done.status,'ok');
  assert.equal(done.text,'One two\n\nNext');
  assert.equal(events.filter(e=>e.type==='run.delta').map(e=>e.text).join(''),done.text);
  assert.deepEqual(events.filter(e=>e.type==='tool.start').map(e=>e.name),['search','lookup']);
  assert.deepEqual(events.filter(e=>e.type==='tool.end').map(e=>e.ok),[true,false]);
  assert.equal(events.find(e=>e.type==='usage.update').used,82);
  assert(!JSON.stringify(events).includes('HIDDEN'));
});
test('native image bytes and accepted receipt only on successful completion',async t=>{
  const f=await file(t);
  const {chat,calls,end}=fixture();
  const sent=await chat.run({...p,attachments:[f]});
  assert(!sent.fileDelivery);
  const body=calls.at(-1).body;
  assert(!JSON.stringify(body).includes(f.path));
  assert.deepEqual(body.messages[0].content,[{type:'text',text:p.input},
    {type:'image',source:{type:'base64',media_type:'image/png',data:png.toString('base64')}}]);
  assert.deepEqual((await end()).fileDelivery,{native:1,shared:0});
  const second=fixture(stream(reason('requires_approval'),'[DONE]'));
  await second.chat.run({...p,input:'',attachments:[f]});
  assert.equal(second.calls.at(-1).body.messages[0].content.length,1);
  assert(!(await second.end()).fileDelivery);
});
test('attachment policy, original-byte integrity and image signature checks precede remote creation',async t=>{
  const f=await file(t),wrong=await file(t,Buffer.from('PK-not-image'));
  const {chat,calls}=fixture();
  for(const [files,code] of [[[wrong],'unsupported_file'],[[{...f,mime:'application/zip'}],'unsupported_file'],
    [[{...f,sha256:'1'.repeat(64)}],'bad_attachment'],[[{...f,size:8*1024*1024},f],'too_large'],[Array(5).fill(f),'too_large']])
    await assert.rejects(chat.run({...p,sessionKey:'@new',attachments:files}),{code});
  assert(!calls.length);
});
for(const [name,frames,expected] of [
  ['approval',[{message_type:'approval_request_message',tool_call:{arguments:'HIDDEN'}},reason('requires_approval'),'[DONE]'],/approval/],
  ['API error',[{message_type:'error_message',message:'HIDDEN'},reason('end_turn'),'[DONE]'],/did not complete/],
  ['rate limit before EOF',[reason('llm_api_error'),failure('llm_rate_limit')],/rate limit/],
  ['rate limit after partial text',[assistant('partial'),failure('llm_rate_limit'),assistant('HIDDEN'),reason('end_turn'),'[DONE]'],/rate limit/],
  ['model credentials',[reason('llm_api_error'),failure('llm_authentication'),'[DONE]'],/model credentials in Letta/],
  ['model timeout',[reason('llm_api_error'),failure('llm_timeout'),'[DONE]'],/timed out/],
  ['empty model reply',[reason('llm_api_error'),failure('llm_empty_response'),'[DONE]'],/empty response/],
  ['interrupted response',[failure('stream_incomplete'),'[DONE]'],/before sending again/],
  ['other run failure',[{message_type:'ping',run_id:'wrong'},failure('llm_rate_limit'),'[DONE]'],/did not confirm/],
  ['truncated stream',[assistant('partial'),reason('end_turn')],/before sending again/],
  ['invalid frame',['bad json'],/before sending again/],
  ['wrong run id',[{message_type:'ping',run_id:'first'},{...assistant('HIDDEN'),run_id:'other'},reason('end_turn'),'[DONE]'],/before sending again/],
  ['wrong conversation',[{...assistant('HIDDEN'),conversation_id:'conv-other'},reason('end_turn'),'[DONE]'],/before sending again/],
  ['wrong agent',[{...assistant('HIDDEN'),agent_id:'agent-other'},reason('end_turn'),'[DONE]'],/before sending again/],
  ['no public text',[reason('end_turn'),'[DONE]'],/without a public/],
  ['step limit',[reason('max_steps'),'[DONE]'],/limit/],
]) test(name+' never replays or leaks provider data',async()=>{
  const {chat,calls,events,end}=fixture(stream(...frames));
  await chat.run(p);
  const done=await end();
  assert.equal(done.status,'error');
  assert.match(done.error,expected);
  assert(!JSON.stringify(events).includes('HIDDEN'));
  assert.equal(calls.filter(c=>c.method==='POST').length,1);
});
test('shutdown ends in-flight chat once, stale replies ignored, no conversation-wide cancel',async()=>{
  let release;
  const {chat,calls,end}=fixture(()=>new Promise(r=>{release=r;}));
  await chat.run(p);
  await assert.rejects(chat.run({...p,runId:'other'}),{code:'busy'});
  chat.close();
  assert(calls[1].signal.aborted);
  release(finish);
  assert.equal((await end()).status,'interrupted');
  assert.equal(calls.length,2);
});
test('native HTTP SSE with split UTF-8 and CRLF flows through the real transport',async t=>{
  const server=createServer((req,res)=>{
    if(req.url!=='/conversations/conv-one/messages') return res.writeHead(404).end();
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8'});
    const frame=Buffer.from('data: '+JSON.stringify(assistant('🎉'))+'\r\n\r\n');
    const split=frame.indexOf(Buffer.from('🎉'))+1;
    res.write(frame.subarray(0,split));
    setImmediate(()=>{
      res.write(frame.subarray(split));
      res.end('data: '+JSON.stringify(reason('end_turn'))+'\n\ndata: [DONE]\n\n');
    });
  });
  t.after(()=>server.close());
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=endpoint('http://127.0.0.1:'+server.address().port,true);
  let task;
  const {chat,end}=fixture((opts,path)=>task=json(base,path,{},opts));
  await chat.run(p);
  await task;
  const done=await end();
  assert.equal(done.status,'ok');
  assert.equal(done.text,'🎉');
});
test('HTTP 429 and native SSE rate limit are actionable, private and never replayed',async t=>{
  let posts=0;
  const server=createServer((req,res)=>{
    posts++;
    if (posts===1) return res.writeHead(429).end('HIDDEN');
    res.writeHead(200,{'Content-Type':'text/event-stream'});
    res.write('data: '+JSON.stringify(reason('llm_api_error'))+'\n\n');
    res.end('event: error\ndata: '+JSON.stringify(failure('llm_rate_limit'))+'\n\ndata: [DONE]\n\n');
  });
  t.after(()=>server.close());
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const base=endpoint('http://127.0.0.1:'+server.address().port,true);
  for (let n=1;n<=2;n++) {
    let task;
    const {chat,end,events}=fixture((opts,path)=>task=json(base,path,{},opts));
    await chat.run({...p,attachments:[await file(t)]});
    await task.catch(()=>{});
    const done=await end();
    assert.equal(done.status,'error');
    assert.match(done.error,/rate limit.*Wait.*before sending again/);
    assert(!done.fileDelivery);
    assert(!JSON.stringify(events).includes('HIDDEN'));
    assert.equal(posts,n);
  }
});
