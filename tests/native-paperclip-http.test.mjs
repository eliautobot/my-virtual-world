// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// The real MVO proxy, helper and provider; a simulated authenticated Paperclip board.
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {remoteWorld} from './helpers/remote-world.mjs';

const validators=process.env.PAPERCLIP_TEST_SHARED?await import(process.env.PAPERCLIP_TEST_SHARED):null;
const companyId=randomUUID(),userId='board-'+randomUUID(),privateData=randomUUID();
const auth={companyIds:[companyId],source:'board_key',userId,keyId:randomUUID(),isInstanceAdmin:true};
const agents=['Alice','Ben'].map(name=>({companyId,id:randomUUID(),name,title:name+' title',status:'idle',
  role:'engineer',adapterType:'codex_local',adapterConfig:{env:{SECRET:privateData}}}));
const a=agents[0],c='/api/companies/'+companyId,issueId=randomUUID(),path='/api/issues/'+issueId;
const thread={companyId,id:issueId,title:'Chat with Alice',conversationAgentId:a.id,
  conversationUserId:userId,conversationState:'waiting',updatedAt:new Date().toISOString()};
const comment=fields=>({companyId,id:randomUUID(),issueId,origin:'comment',createdAt:new Date().toISOString(),...fields});
const file=Buffer.from([80,75,3,4,1,255,200,100,0]),comments=[],attachments=[],writes=[],runs=new Map();
const safe=x=>assert(!JSON.stringify(x).includes(privateData));
let created=false,live=null;
const projection=[],requestKind='command_approval',turnId='turn-1',itemId='item-1',requestId='req-1';
const request={requestKind,requestId,turnId,itemId,method:'item/commandExecution/requestApproval',status:'pending',
  prompt:'Run this command?',details:{command:'git status',cwd:'/project',turnId,itemId}};
function event(seq,eventType,payload,id=itemId) {
  const runId=live.id;
  projection.push({seq,id:seq,eventType,agentId:a.id,companyId,runId,stream:'system',
    payload:{prpEvent:{schema:'paperclip.prp.event.v1',schemaVersion:1,sourceInstanceId:'runner-1',sourceKind:'runner',
      sourceEventId:'event-'+seq,sourceSeq:seq,normalizedSessionId:'session-1',eventType,runId,turnId,itemId:id,payload}}});
}
function complete() {
  assert.equal(projection.at(-1).eventType,'runtime_request.resolved');
  live.status='succeeded';
  comments.push(comment({authorType:'agent',authorAgentId:a.id,createdByRunId:live.id,body:'Reply: Hello'}));
  live=null;
}
const revision='1'.repeat(64);
const configPath='/api/agents/'+a.id;
await remoteWorld('paperclip',{companyId,access:'full'},async({key,req,data})=>{
  assert.equal(req.headers.authorization,'Bearer '+key);
  const {pathname:p,searchParams:q}=new URL(req.url,'http://localhost');
  if (req.method==='GET') {
    if (p==='/api/cli-auth/me') return [200,auth];
    if (p===c+'/live-runs') return [200,live?[live]:[]];
    if (p===path+'/live-runs') return [200,live?[live]:[]];
    if (p===configPath+'/configuration') return [200,{...a,configurationRevision:revision,budgetMonthlyCents:1250}];
    if (p===c+'/adapters/codex_local/models') return [200,[{id:'alpha'},{id:'beta'}]];
    if (p===c+'/agents') return [200,agents];
    if (p===c+'/chats') return [200,created?[thread]:[]];
    if (p===c+'/chats/'+a.id) return [200,created?thread:null];
    if (p===c+'/chats/'+agents[1].id) return [200,null];
    if (p===path+'/attachments') return [200,attachments];
    if (p===path+'/comments') {
      if (q.has('after')) {
        const n=comments.findIndex(x=>x.id===q.get('after'));
        assert(n>=0);
        assert.equal(q.get('order'),'asc');
        return [200,comments.slice(n+1)];
      }
      return [200,comments.slice().reverse()];
    }
    if (p.endsWith('/events')) {
      assert.equal(p,'/api/heartbeat-runs/'+projection[0].runId+'/events');
      assert.equal(q.get('view'),'conversation');
      assert(q.has('afterSeq'));
      return [200,projection.filter(row=>row.seq>Number(q.get('afterSeq')))];
    }
    if (p.startsWith('/api/heartbeat-runs/')) {
      const run=runs.get(p.split('/').at(-1));assert(run);
      return [200,run];
    }
  }
  if(req.method==='PATCH' && p===configPath) {
    validators?.updateAgentSchema.parse(data);
    assert.deepEqual(data,{expectedConfigurationRevision:revision,adapterConfig:{model:'beta'}});
    Object.assign(a.adapterConfig,data.adapterConfig);
    writes.push(p);
    return [200,a];
  }
  assert.equal(req.method,'POST');
  writes.push(p);
  if (p===c+'/chats/'+a.id) {
    assert.deepEqual(data,{});
    assert(!created);created=true;
    return [201,thread];
  }
  if (p===c+'/issues/'+issueId+'/attachments') {
    const upload=await new Response(data,{headers:{'Content-Type':req.headers['content-type']}}).formData();
    const original=upload.get('file');
    assert.equal(original.name,'scene.zip');
    assert.deepEqual(Buffer.from(await original.arrayBuffer()),file);
    validators?.createIssueAttachmentMetadataSchema.parse({});
    const row={companyId,issueId,id:randomUUID(),issueCommentId:null,byteSize:file.length,
      createdByUserId:userId,sha256:createHash('sha256').update(file).digest('hex')};
    attachments.push(row);
    return [201,row];
  }
  if (live && p==='/api/heartbeat-runs/'+live.id+'/cancel') {
    assert(data.cancellationRequestId);
    live.status='cancelled';
    return [200,live];
  }
  if (live && p==='/api/heartbeat-runs/'+live.id+'/runtime-requests/'+requestId+'/resolve') {
    assert.deepEqual(data,{turnId,requestKind,resolution:{action:'decline'}});
    assert(!projection.some(x=>x.eventType==='runtime_request.resolved'));
    event(9,'runtime_request.resolved',{requestKind,requestId,turnId,itemId,action:'decline'});

    return [202,{accepted:true,commandId:randomUUID()}];
  }
  assert.equal(p,path+'/comments');
  validators?.addIssueCommentSchema.parse(data);
  assert(!data.authorType && !data.authorAgentId && data.clientRequestId);
  const receipt=comment({authorType:'user',authorUserId:userId,...data});
  if (data.attachmentIds) {
    assert.deepEqual(data.attachmentIds,[attachments[0].id]);
    attachments[0].issueCommentId=receipt.id;
  }
  const id=randomUUID();
  runs.set(id,{id,companyId,agentId:a.id,status:'succeeded',contextSnapshot:{issueId,commentId:receipt.id,wakeCommentId:receipt.id,privateData}});
  if (data.body==='Hello') {
    live=runs.get(id);
    Object.assign(live,{status:'running',runtimeMode:'native',lastAssistantSnippet:privateData});
    comments.push(receipt);
    event(1,'item.delta',{kind:'reasoning',text:privateData},'thinking');
    event(3,'item.started',{kind:'agentMessage',channel:'final'},'reply');
    event(4,'item.delta',{text:'Board '},'reply');
    event(5,'item.delta',{text:'draft'},'reply');
    event(8,'runtime_request.created',{request});
    return [201,receipt];
  }
  if (data.body==='Stop this') {
    live=runs.get(id);
    Object.assign(live,{status:'running',currentToolName:'bash',lastAssistantSnippet:privateData});
    comments.push(receipt);
    return [201,receipt];
  }
  comments.push(receipt,comment({authorType:'agent',authorAgentId:agents[1].id,body:privateData}),
    comment({authorType:'agent',authorAgentId:a.id,createdByRunId:id,body:'Reply: '+data.body}));
  return [201,receipt];
},async({id,p,agent,session,menu,call,send,finish,until})=>{
  assert.equal(p.agents.length,2);
  const team=await menu('team.list');
  assert.deepEqual(team.agents.map(x=>x.id),agents.map(x=>x.id));
  safe(team);safe(p);
  assert.equal((await menu('chat.inspect',{agentId:a.id})).session,null);
  const can=await call('chat/can?agent='+agent);
  assert.equal(can.caps.sessions,false);
  assert.equal(can.caps.stop,true);
  assert.equal(writes.length,0);
  await call('connections/update',{id,config:{url:'https://example.invalid'}},400);
  const {attachment}=await call('chat/attachments?name=scene.zip',file);
  const out=await send('Inspect',{attachments:[attachment.id]});
  assert.deepEqual(out.fileDelivery,{native:1,shared:0});
  assert.equal((await finish(out)).text,'Reply: Inspect');
  const {session:again}=await call('chat-sessions/create',{agent});
  assert.equal(again.id,session);
  assert.equal(again.key,issueId);
  assert.equal((await menu('chat.inspect',{agentId:a.id})).session.key,issueId);
  assert.equal((await finish(await send('Continue'))).text,'Reply: Continue');
  const history=await call('providers/history?agent='+agent+'&session='+session);
  safe(history);
  assert.deepEqual(history.messages.map(x=>x.text),['Inspect','Reply: Inspect','Continue','Reply: Continue']);
  assert.equal(history.messages[0].meta.fileDelivery.native,1);
  const settings=await menu('agents.settings',{agentId:a.id});safe(settings);
  assert.deepEqual(settings.models,['alpha','beta']);
  const patch=await menu('agents.update',{agentId:a.id,revision,changes:{model:'beta'}});
  safe(patch);
  assert.equal((await menu('agents.settings',{agentId:a.id})).model,'beta');
  const draft=await send('Hello');
  const liveBatch=await until(async()=>{
    const batch=await call('providers/runs/events?run='+draft.runId+'&since=0');
    return batch.partial==='Board draft' && batch.events.some(x=>x.event.type==='approval.requested') && batch;
  },'native draft and approval');
  safe(liveBatch);
  const ask=liveBatch.events.find(x=>x.event.type==='approval.requested').event;
  assert.match(ask.command,/git status/);
  const args={run:draft.runId,approval:ask.approvalId,decision:'deny'};
  await call('providers/approvals',{...args,decision:'allow-always'},400);
  await call('providers/approvals',{...args,approved:true},400);
  assert.equal((await call('providers/approvals',args)).ok,true);
  const resolved=await until(async()=>{
    const batch=await call('providers/runs/events?run='+draft.runId+'&since=0');
    return batch.events.find(x=>x.event.type==='approval.resolved');
  },'verified decision');
  assert.equal(resolved.event.decision,'deny');
  const resolutionUrl='/api/heartbeat-runs/'+live.id+'/runtime-requests/'+requestId+'/resolve';
  await call('providers/approvals',args,409);
  complete();
  assert.equal((await finish(draft)).text,'Reply: Hello');
  const settled=await call('providers/runs/events?run='+draft.runId+'&since=0');
  assert(!JSON.stringify(settled).includes('Board draft'));
  const active=await send('Stop this');
  const events=await until(async()=>{
    const batch=await call('providers/runs/events?run='+active.runId+'&since=0');
    return batch.events.some(e=>e.event.phase==='Running a command') && batch;
  },'run activity');
  safe(events);
  assert.equal((await call('providers/interrupt',{run:active.runId})).ok,true);
  await finish(active,'stopped');
  assert.equal(live.status,'cancelled');
  assert.deepEqual(writes,[c+'/chats/'+a.id,c+'/issues/'+issueId+'/attachments',path+'/comments',path+'/comments',configPath,path+'/comments',resolutionUrl,path+'/comments','/api/heartbeat-runs/'+live.id+'/cancel']);
});
console.log('PASS Paperclip: board, team, exact one-chat routing, native ZIP, binding, live draft, confirmed denial, run provenance, reuse, model update, activity, exact Stop and privacy'+(validators?' with official validators':''));
