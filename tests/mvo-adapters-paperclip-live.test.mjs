// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Native PRP conversation projection and runtime-request lifecycle, not raw log fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {Draft,watch,detach,decide} from '../server/providers/paperclip/conversation.js';
import {verifyRequest} from '../server/providers/paperclip/activity.js';

const agentId=randomUUID(),companyId=randomUUID(),id=randomUUID(),issueId=randomUUID(),receipt=randomUUID();
const run={id,agentId,companyId,status:'running',runtimeMode:'native',contextSnapshot:{issueId,wakeCommentId:receipt}};
const scope={turnId:'turn-1',itemId:'step-1'};
const action={...scope,requestKind:'command_approval',requestId:'17'};
const request={...action,status:'pending',method:'item/commandExecution/requestApproval',prompt:'Run command?',
  details:{...scope,command:'git status',cwd:'/workspace'}};
const event=(seq,eventType,payload,ext={})=>({seq,id:seq,agentId,companyId,runId:id,eventType,
  payload:{prpEvent:{schema:'paperclip.prp.event.v1',schemaVersion:1,sourceEventId:'ev-'+seq,sourceInstanceId:'runner-1',
    normalizedSessionId:'s1',sourceKind:'runner',...scope,runId:id,eventType,payload,...ext}}});
const created=(q=request)=>event(5,'runtime_request.created',{request:structuredClone(q)});
const outcome=(a='accept',ext={})=>event(19,'runtime_request.resolved',{...action,action:a,...ext});
const item=(n,data,op='delta',ext)=>event(n,'item.'+op,data,ext).payload.prpEvent;
function fixture(t,{rows=[created()],access='full',admin=true,after,read}={}) {
  const emitted=[],writes=[],ctrl=new AbortController();
  const r={agentId,base:{runId:randomUUID()},receipt,issue:{id:issueId,companyId},remote:id,verifiedAt:Date.now()};
  const me={source:'board_key',keyId:randomUUID(),userId:randomUUID(),isInstanceAdmin:admin};
  const link={config:{access,companyId},canResolve:admin,userId:me.userId,operatorKeyId:me.keyId,allowed:new Set([agentId]),
    async request(path) {
      if (path==='/issues/'+issueId+'/live-runs') return [run];
      assert.equal(path,'/heartbeat-runs/'+id);
      return run;
    }};
  const chat={link,controller:ctrl,emit:(_,v)=>emitted.push(v),thread:async()=>r.issue,comments:async()=>[],
    async api(path,opts) {
      if (path==='/cli-auth/me') return me;
      if (opts?.method==='POST') {
        writes.push({path,body:opts.body});
        if (after) return after(rows,opts);
        rows.push(outcome(opts.body.resolution.action));
        return {accepted:true,commandId:randomUUID()};
      }
      const u=new URL(path,'https://board.invalid');
      assert.equal(u.pathname,'/heartbeat-runs/'+id+'/events');
      assert.equal(u.searchParams.get('view'),'conversation');
      const cursor=Number(u.searchParams.get('afterSeq'));
      if (read) return read(cursor);
      return rows.filter(row=>row.seq>cursor);
    }};
  const answer=(approved=true,extra={})=>decide(chat,r,{...r.base,approvalId:emitted.find(e=>e.approvalId)?.approvalId,
    approved,decision:approved?'allow-once':'deny',...extra},i=>verifyRequest(chat,r,i));
  t.after(()=>{detach(chat,r);ctrl.abort();});
  watch(chat,r,run);
  return {chat,r,emitted,rows,writes,answer,me};
}
test('delta identity, completion rewrite, duplicate delivery and independent items',()=>{
  const d=new Draft();
  d.read(item(1,{kind:'agentMessage',channel:'final'},'started'));
  d.read(item(3,{text:'partial'}));d.read(item(3,{text:'partial'}));
  assert.equal(d.text(),'partial');
  d.read(item(4,{kind:'agentMessage',text:'settled'},'completed'));
  d.read(item(5,{text:'late'}));
  d.read(item(6,{item:{id:'reply2',type:'assistant_message',text:'next'}},'completed',{itemId:'reply2'}));
  assert.equal(d.text(),'settled\n\nnext');
});
test('no output from private, ambiguous, reasoning, tool, commentary or progress items',()=>{
  for (const extra of [{kind:'tool_result'},{kind:'reasoning'},{kind:'plan'},{kind:undefined},{channel:'progress'},
    {channel:'detail'},{channel:'summary'},{item:{type:'tool_use'}},{update:{channel:'progress'}},
    {redacted:true},{private:true},{phase:'commentary'},{itemId:'other'}]) {
    const d=new Draft();
    d.read(item(1,{kind:'agentMessage',text:'not a reply',...extra}));
    assert.equal(d.text(),'');
  }
});
test('foreign event or cursor invalidates the entire page',async t=>{
  for (const bad of [{seq:5},{companyId:'other'},{agentId:'other'},{runId:'other'},{redacted:true},{payload:{}}]) {
    const {emitted}=fixture(t,{rows:[created(),{...event(7,'item.delta',{kind:'agentMessage',text:'secret'}),...bad}]});
    await wait(1);assert.deepEqual(emitted,[]);
  }
});
test('single-use control: exact request, identity, decision, and final native action required',async t=>{
  for (const approved of [true,false]) {
    const {emitted,writes,answer}=fixture(t);await wait(1);
    assert.equal(emitted[0].type,'approval.requested');
    const result=await Promise.allSettled([answer(approved),answer(approved)]);
    assert.deepEqual(result.map(r=>r.status),['fulfilled','rejected']);
    assert.deepEqual(result[0].value,{ok:true});
    assert.deepEqual(writes,[{path:'/heartbeat-runs/'+id+'/runtime-requests/17/resolve',
      body:{turnId:scope.turnId,requestKind:action.requestKind,resolution:{action:approved?'accept':'decline'}}}]);
    assert.equal(emitted[1].decision,approved?'allow-once':'deny');
    await assert.rejects(answer(approved),{code:'stale'});
  }
});
test('nonadministrators, chat-only, hidden data and incomplete requests stay on the board',async t=>{
  for (const options of [{access:'chat'},{admin:false},...[{prompt:'secret'},{itemId:'unrelated'},
    {status:'resolved'},{input:{}},{choices:[]},{details:{command:'git ...'}},{details:{command:'safe',turnId:'other'}},
    {details:{command:'print',credential:'sensitive'}},{details:{}},{requestKind:'runtime'},{requestKind:'file_approval'}]
    .map(part=>({rows:[created({...request,...part})]}))]) {
    const {emitted,writes,answer}=fixture(t,options);await wait(1);
    assert.deepEqual(emitted,[{type:'run.status',phase:'A request needs review in Paperclip.'}]);
    await assert.rejects(answer(),{code:'stale'});assert.equal(writes.length,0);
  }
});
test('settled on first read: no actionable flash',async t=>{
  const {emitted}=fixture(t,{rows:[created(),outcome()]});await wait(1);
  assert.equal(emitted.length,0);
});
test('permission loss, new user message, changed request or intervening decision preclude any write',async t=>{
  for (const change of [f=>f.me.isInstanceAdmin=false,f=>f.me.keyId='changed',f=>f.me.userId='changed',
    f=>f.chat.comments=async()=>[{authorType:'user'}],f=>f.r.receipt='other',f=>f.rows.push(outcome()),
    f=>f.rows[0]=created({...request,details:{command:'changed'}}),f=>f.chat.link.allowed.clear()]) {
    const f=fixture(t);await wait(1);change(f);
    await assert.rejects(f.answer(),{code:'stale'});assert.equal(f.writes.length,0);
  }
});
test('queue ack is not success: mismatched, incomplete, withdrawn or unresolved results cannot be retried',async t=>{
  for (const after of [
    rows=>{rows.push(outcome('decline'));return {accepted:true,commandId:'c'};},
    rows=>{rows.push(outcome('accept',{itemId:'other'}));return {accepted:true,commandId:'c'};},
    rows=>{rows.push(event(10,'runtime_request.expired',action));return {accepted:true,commandId:'c'};},
    ()=>({accepted:true}),()=>{throw Error('network failure');},()=>({accepted:true,commandId:'queued-only'})]) {
    const f=fixture(t,{after});await wait(1);
    await assert.rejects(f.answer(),{code:'unconfirmed'});
    assert.equal(f.emitted.at(-1).decision,'unconfirmed');
    await assert.rejects(f.answer(),{code:'stale'});assert.equal(f.writes.length,1);
  }
});
test('a late projection cannot revive a closed turn',async t=>{
  let release;
  const f=fixture(t,{read:()=>new Promise(resolve=>{release=resolve;})});
  detach(f.chat,f.r);
  release([created(),event(10,'item.delta',{kind:'agentMessage',text:'late'})]);
  await wait(1);assert.deepEqual(f.emitted,[]);
});
test('an immediate final reply waits for the in-flight receipt, not another submission',async t=>{
  const {PaperChat}=await import('../server/providers/paperclip/chat.js');
  let release;
  const f=fixture(t,{after:rows=>new Promise(resolve=>{
    release=()=>{rows.push(outcome());resolve({accepted:true,commandId:'queued'});};
  })});
  await wait(1);
  const decision=f.answer();await wait(1);
  Object.assign(f.r,{at:Date.now(),started:true});
  const first=f.chat;
  first.timeoutMs=5000;
  first.reply=async()=>'final reply';
  first.end=(_,result)=>first.emit(f.r,{type:'run.end',...result});
  const following=PaperChat.prototype.follow.call(first,f.r);
  await wait(1);
  assert.equal(f.r.finishing,true);
  assert.equal(f.emitted.length,1);release();
  await Promise.all([following,decision]);
  assert.deepEqual(f.emitted.map(e=>e.type),['approval.requested','approval.resolved','run.end']);
  assert.equal(f.emitted[1].decision,'allow-once');
});
