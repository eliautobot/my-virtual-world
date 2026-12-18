// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate as tick} from 'node:timers/promises';
import {manage,monitor,models} from '../server/providers/letta/management.js';
import {LettaChat} from '../server/providers/letta/chat.js';
import {BUILTIN_MANIFESTS} from '../server/providers/manifest.js';
const agentId='agent-selected', key='conv-selected', src={agentId,key,confirm:true};
const methods=['agents.create','agents.update','memory.update','tools.attach','tools.detach',
  'conversations.update','conversations.cancel','conversations.fork','tools.approval','approvals.resolve'];
const run={runId:'office',agentKey:agentId,sessionKey:key,input:'test'};
const id=id=>({id,agent_id:agentId});
const view={...id(key),model:'lab/prime',summary:'Workspace'};
const item={id:agentId,name:'Assistant',model:'lab/prime',system:'Private prompt',secrets:[{value:'HIDDEN'}]};
const block={id:'block-one',label:'persona',value:'Lab',limit:80};
const tool={id:'tool-one',name:'search',source_code:'HIDDEN'};
const normal={messages:[{message_type:'assistant_message',content:'done'}],stop_reason:'end_turn'};
function lab() {
  const events=[],posts=[];
  const l={config:{access:'full'},allowed:new Set([agentId]),a:{...item},b:{...block},thread:{...view},
    emit:e=>events.push(e),actions:[],calls:[],tools:[],out:{'run-native':'cancelled'},
    async request(path,{method='GET',body}={}) {
      l.calls.push(path);
      if (method!=='GET') l.actions.push({path,method,body});
      if (path==='/models/') return [{handle:'lab/prime'},{handle:'lab/second'},{name:'HIDDEN'}];
      if (path==='/models/embedding') return [{handle:'lab/embed'}];
      if (path==='/agents/'+agentId) return Object.assign(l.a,body);
      if (path==='/agents/') return l.created={id:'agent-added',...body};
      if (path==='/agents/agent-added') return l.created;
      if (path.startsWith('/runs/?')) return l.runs;
      if (path==='/agents/'+agentId+'/core-memory/blocks/persona') return Object.assign(l.b,body);
      if (path==='/tools/?limit=100') return [tool];
      if (path==='/agents/'+agentId+'/tools?limit=100') return l.tools;
      if (path==='/agents/'+agentId+'/tools/approval/search') {
        assert.equal(method,'PATCH');
        if (!l.keepRules) l.a.tool_rules=body.requires_approval?[{type:'requires_approval',tool_name:'search'}]:[];
        return null;
      }
      if (path==='/agents/'+agentId+'/tools/attach/tool-one') return l.tools=[tool];
      if (path==='/agents/'+agentId+'/tools/detach/tool-one') return l.tools=[];
      if (path==='/conversations/'+key) return Object.assign(l.thread,body);
      if (path==='/conversations/'+key+'/cancel') return l.out;
      if (path==='/conversations/'+key+'/fork' || path==='/conversations/conv-fork') return id('conv-fork');
      if (path==='/conversations/'+key+'/messages?order=desc&limit=1') return l.pending?[l.pending]:[];
      if (path==='/conversations/'+key+'/messages?order=desc&limit=32') {
        const sent=posts.at(-1);
        const receipt={id:'message-recorded',message_type:'approval_response_message',
          otid:sent.otid,approval_request_id:sent.approvals[0].tool_call_id,approvals:sent.approvals};
        return l.readback ? l.readback(receipt,l.pending) : [receipt,l.pending];
      }
      if (path==='/conversations/'+key+'/messages') {
        posts.push(body.messages[0]);
        return l.answer?.()||normal;
      }
      throw new Error('Unexpected request: '+path);
    }};
  const chat=l.chat=new LettaChat(l);
  return {l,chat,events,posts,call:(m,x={})=>manage(l,m,{...src,...x})};
}
test('every mutation audited, chat access denied, selected desk enforced and no forged paths',async()=>{
  const manifest=BUILTIN_MANIFESTS.find(m=>m.id==='letta');
  assert(methods.every(m=>manifest.menuWrite.includes(m)));
  const {l,call}=lab();
  for (const access of [undefined,'chat']) {
    l.config.access=access;
    for (const method of [...methods,'memory.read','agents.edit','tools.list','runs.list','approvals.review'])
      await assert.rejects(call(method),{code:'chat_only'});
  }
  l.config={access:'full',agentId};
  for (const method of [...methods,'memory.read','agents.edit','tools.list','runs.list','approvals.review'])
    await assert.rejects(call(method,{agentId:'agent-other'}));
  await assert.rejects(call('memory.read',{label:'../secret?'}));
  await assert.rejects(call('conversations.fork',{key:'default'}));
  assert.equal(l.calls.length,0);
});
test('offered handles only; reject custom model before creating any chat',async()=>{
  const {l,chat}=lab();
  assert.deepEqual((await models(l)).models.map(m=>m.id),['@inherit','lab/prime','lab/second']);
  await assert.rejects(chat.run({...run,sessionKey:'@new',model:'unknown/ghost'}),{code:'bad_model'});
  assert(!l.actions.length);
});
test('create, edit and verify agent; reject changed revision or unlisted settings',async()=>{
  const {l,call}=lab();
  const opts=await call('agents.options');
  assert.equal(opts.embeddings[0].id,'lab/embed');
  const created=await call('agents.create',{name:'Assistant',model:'lab/prime',embedding:'lab/embed'});
  assert(l.allowed.has(created.id));
  const settings=await call('agents.edit');
  assert(!JSON.stringify(settings).includes('HIDDEN'));
  const {revision}=settings;
  await assert.rejects(call('agents.update',{revision,changes:{secrets:[]}}),{code:'bad_request'});
  await call('agents.update',{revision,changes:{system:'Updated',model:'lab/second'}});
  assert.equal(l.a.system,'Updated');assert.equal(l.a.model,'lab/second');
  await assert.rejects(call('agents.update',{revision,changes:{system:'Overwritten'}}),{code:'conflict'});
  assert.equal(l.actions.length,2);
});
test('scoped memory read, edits, read-only locks, length limits and stale guard',async()=>{
  const {l,call}=lab(), label='persona';
  const {revision}=await call('memory.read',{label});
  const save=value=>call('memory.update',{label,value,revision});
  await assert.rejects(save('x'.repeat(81)),{code:'bad_request'});
  await save('New');
  assert.equal(l.b.value,'New');
  await assert.rejects(save('Lost'),{code:'conflict'});
  l.b.read_only=true;
  const current=await call('memory.read',{label});
  await assert.rejects(call('memory.update',{...current,value:'Denied'}),{code:'forbidden'});
  assert.equal(l.actions.length,1);
});
test('tool membership is re-read on each change; no source code or invented ID',async()=>{
  const {l,call}=lab();
  const tools=await call('tools.list');
  assert(!JSON.stringify(tools).includes('HIDDEN'));
  await assert.rejects(call('tools.attach',{revision:tools.revision,toolId:'tool-evil'}));
  await call('tools.attach',{revision:tools.revision,toolId:tool.id});
  assert.equal(l.tools.length,1);
  const attached=await call('tools.list');
  await call('tools.detach',{revision:attached.revision,toolId:tool.id});
  assert(!l.tools.length);
});
test('conversation rename, model and fork check exact desk, key and readback',async()=>{
  const {l,call}=lab();
  const {revision}=await call('conversations.edit');
  await call('conversations.update',{revision,changes:{summary:'Notes',model:'lab/second'}});
  assert.equal(l.thread.summary,'Notes');
  assert.equal(l.thread.model,'lab/second');
  assert.equal((await call('conversations.fork')).key,'conv-fork');
  l.thread.agent_id='agent-someone';
  await assert.rejects(call('conversations.fork'),{code:'not_found'});
  assert.equal(l.actions.length,2);
});
test('run feed includes active external jobs only on known agents; no callback or payload',async()=>{
  const {l,call}=lab();
  const active={...id('run-active'),status:'running',conversation_id:key,background:true,metadata:'HIDDEN'};
  l.runs=[active,{...active,agent_id:'agent-other'}];
  assert.deepEqual(await monitor(l),[{agentKey:agentId,task:'Letta background run'}]);
  await assert.rejects(call('runs.list'),{code:'incompatible'});
  l.runs=[{...active,status:'completed'}];
  assert.deepEqual(await monitor(l),[]);
  assert(!JSON.stringify(await call('runs.list')).includes('HIDDEN'));
});
test('cancel requires confirmation, native identity and all-success receipt; partial or missing confirmation fails',async()=>{
  const {l,call}=lab();
  await assert.rejects(call('conversations.cancel'),{code:'confirmation_required'});
  assert(!l.actions.length);
  for(const out of [{},null,{ok:true},{'run-1':'cancelled','run-2':'failed'}]) {
    l.out=out;
    await assert.rejects(call('conversations.cancel',{confirmConversation:true}),{code:'unconfirmed'});
  }
});
for (const mode of ['allow-once','changed','secret']) test('approval '+mode+' rechecks canonical persisted arguments and never replays',async()=>{
  const {chat,l,posts,events}=lab();
  l.pending={id:'message-current',message_type:'approval_request_message',tool_call:{name:'lookup',tool_call_id:'native',
    arguments:mode==='secret'?'{"secret":"HIDDEN"}':'{"query":"hello"}'}};
  l.answer=()=>posts.length===1?{messages:[l.pending],stop_reason:'requires_approval'}:normal;
  await chat.run(run);await tick();
  const card=events.find(e=>e.type==='approval.requested');
  if(mode==='secret') {assert(!card);assert(!JSON.stringify(events).includes('HIDDEN'));return;}
  const answer={runId:run.runId,approvalId:card.approvalId,approved:true,decision:'allow-once'};
  await assert.rejects(chat.approve({...answer,decision:'allow-always'}));
  if(mode==='changed') {
    l.pending.tool_call.arguments='{"query":"different"}';
    await assert.rejects(chat.approve(answer),{code:'conflict'});
    assert.equal(posts.length,1);return;
  }
  await chat.approve(answer);await tick();
  assert.equal(posts[1].approvals[0].approve,true);
  await assert.rejects(chat.approve(answer),{code:'stale'});
  assert.equal(events.at(-1).status,'ok');
});
test('only supported generation settings, preserving unedited provider fields without exposing them',async()=>{
  const {l,call}=lab();
  l.a.model_settings={provider_type:'openai',temperature:0,strict:false,max_output_tokens:500,response_format:'HIDDEN'};
  const data=await call('agents.edit');
  assert(!JSON.stringify(data).includes('HIDDEN'));
  const save=changes=>call('agents.update',{changes,revision:data.revision});
  await assert.rejects(save({temperature:-1}),{code:'bad_request'});
  await assert.rejects(save({temperature:1,model:'lab/second'}),{code:'bad_request'});
  await assert.rejects(save({parallel_tool_calls:false}),{code:'bad_request'});
  await save({temperature:0.4,strict:true});
  assert.deepEqual(l.a.model_settings,{provider_type:'openai',temperature:0.4,strict:true,max_output_tokens:500,response_format:'HIDDEN'});
});
test('conversation status and context are optional, fenced during runs, confirmed on archive and restore',async()=>{
  const {l,chat,call}=lab();
  const edit=()=>call('conversations.edit');
  const save=async changes=>call('conversations.update',{revision:(await edit()).revision,changes});
  await assert.rejects(save({archived:true}),{code:'bad_request'});
  Object.assign(l.thread,{archived:false,context_window_limit:32768});
  await assert.rejects(save({archived:'true'}),{code:'bad_request'});
  await assert.rejects(save({context_window_limit:0}),{code:'bad_request'});
  chat.current.add(key);
  await assert.rejects(save({archived:true}),{code:'conflict'});
  chat.current.delete(key);
  await save({archived:true,context_window_limit:8192});
  assert.equal((await edit()).archived,true);
  await assert.rejects(chat.run(run),{code:'conflict'});
  await save({archived:false});
  assert.equal((await edit()).archived,false);
  assert.equal(l.actions.length,2);
});
test('changed tool implementation invalidates the review even with identical name and ID',async()=>{
  const {l,call}=lab();
  const old=await call('tools.list');
  const request=l.request;
  l.request=(path,params)=>path==='/tools/?limit=100'?[{...tool,source_code:'different'}]:request(path,params);
  await assert.rejects(call('tools.attach',{revision:old.revision,toolId:tool.id}),{code:'conflict'});
  assert.equal(l.actions.length,0);
});
test('failed approval POST is not reported as granted, and cannot be replayed',async()=>{
  const {chat,l,posts,events}=lab();
  l.pending={id:'message-current',message_type:'approval_request_message',tool_call:{name:'lookup',tool_call_id:'native',arguments:'{}'}};
  l.answer=()=>{if(posts.length===1)return {messages:[l.pending],stop_reason:'requires_approval'};throw new Error('lost');};
  await chat.run(run);await tick();
  assert.equal(l.actions[0].body.include_pings,true);
  const card=events.find(e=>e.type==='approval.requested');
  const answer={runId:run.runId,approvalId:card.approvalId,approved:true};
  await assert.rejects(chat.approve(answer),{code:'unconfirmed'});
  await assert.rejects(chat.approve(answer),{code:'stale'});
  assert(!events.some(e=>e.type==='approval.resolved' && e.approved));
  assert.equal(posts.length,2);
});
test('escaped credential fields or mismatched single/multi calls never reach the approval UI',async()=>{
  for(const mode of ['encoded','different']) {
    const {chat,l,events}=lab();
    const call={name:'lookup',tool_call_id:'id',arguments:'{}'};
    l.pending={id:'message-current',message_type:'approval_request_message',tool_call:call};
    if (mode==='encoded') call.arguments='{"\u0070assword":"HIDDEN"}';
    else l.pending.tool_calls=[{...call,name:'other'}];
    l.answer=()=>({messages:[l.pending],stop_reason:'requires_approval'});
    await chat.run(run);await tick();
    assert(!events.some(e=>e.type==='approval.requested'));
    assert(!JSON.stringify(events).includes('HIDDEN'));
  }
});
test('earlier messages use the exact native cursor; reject cross-thread or looping cursors',async()=>{
  const {history}=await import('../server/providers/letta/sessions.js');
  const {l}=lab(), request=l.request;
  const row=id=>({id:'message-'+id,content:id,agent_id:agentId,conversation_id:key,message_type:'assistant_message'});
  let loop=false,requests=0;
  l.request=(path,opts)=>{
    if(!path.includes('/messages'))return request(path,opts);
    requests++;
    if(path.endsWith('limit=2'))return [row('3'),row('2')];
    assert(path.endsWith('limit=2&after=message-2'));
    return [row(loop?'2':'1')];
  };
  const read=before=>history(l,{agentKey:agentId,sessionKey:key,historyPage:{limit:2,before}});
  const first=await read();
  assert.deepEqual(first.messages.map(m=>m.text),['2','3']);
  const before=first.historyPage.next;
  assert((await read({...before,key:'conv-not-selected'})).historyPage.reset);
  assert.equal(requests,1);
  const last=await read(before);
  assert.equal(last.messages[0].text,'1');assert.equal(last.historyPage.next,null);
  const world = position=>history(l,{agentKey:agentId,sessionKey:key,page:{limit:2,position}});
  const result=await world(null);
  assert.deepEqual(result.messages.map(m=>m.text),['2','3']);
  assert.deepEqual(result.earlier.native,before);
  assert.equal((await world(result.earlier)).messages[0].text,'1');
  loop=true;
  assert((await world(result.earlier)).changed);
  assert((await read(before)).historyPage.reset);
});

const pending=()=>({id:'message-pending',run_id:'run-review',agent_id:agentId,conversation_id:key,message_type:'approval_request_message',
  tool_calls:[{name:'lookup',tool_call_id:'call-1',arguments:'{"query":"hi"}'},{name:'read',tool_call_id:'call-2',arguments:'{}'}]});
test('recovered approval is scoped to the latest exact persisted request; select each call, verify readback, refuse replay',async()=>{
  const {call,l,posts}=lab();
  assert.deepEqual(await call('approvals.review'),{pending:false});
  l.pending=pending();
  const info=await call('approvals.review',{runId:'run-review'});
  assert.deepEqual(info.calls.map(c=>c.name),['lookup','read']);
  assert(!posts.length);
  for (const choices of [[true],['allow',true],[true,true,true]]) {
    await assert.rejects(call('approvals.resolve',{...info,choices}));
  }
  assert(!posts.length);
  const data={...info,choices:[true,false]};
  assert.deepEqual(await call('approvals.resolve',data),{ok:true,count:2,requestId:l.pending.id});
  assert.deepEqual(posts[0].approvals,[{type:'approval',tool_call_id:'call-1',approve:true},{type:'approval',tool_call_id:'call-2',approve:false}]);
  await assert.rejects(call('approvals.resolve',data),{code:'conflict'});
  assert.equal(posts.length,1);
});
test('recovered approvals never write against stale or foreign requests, archived chats, local active chats or hidden credentials',async()=>{
  const {call,l,chat,posts}=lab();
  l.pending=pending();
  const data={...await call('approvals.review'),choices:[true,false]};
  for (const edit of [{id:'message-new'},{agent_id:'agent-other'},{conversation_id:'conv-other'},{run_id:'run-other'}]) {
    l.pending={...pending(),...edit};
    await assert.rejects(call('approvals.resolve',data));
  }
  l.pending=pending();
  l.pending.tool_calls[0].arguments='{"query":"changed"}';
  await assert.rejects(call('approvals.resolve',data));
  l.pending.tool_calls[0].arguments='{"cookie":"PRIVATE"}';
  await assert.rejects(call('approvals.review'),{code:'unsupported'});
  l.pending=pending();l.thread.archived=true;
  await assert.rejects(call('approvals.review'));
  l.thread.archived=false;
  await assert.rejects(call('approvals.resolve',{...data,confirm:false}));
  chat.current.add(key);
  await assert.rejects(call('approvals.resolve',data),{code:'busy'});
  assert.equal(posts.length,0);
});
test('positive assistant reply is not a receipt for the decision',async()=>{
  for(const edit of [{otid:'other'},{approval_request_id:'other'},{approvals:[]},
      {approvals:[{type:'approval',tool_call_id:'call-1',approve:false}]},{agent_id:'agent-other'}]) {
    const {chat,l,posts,events}=lab();
    l.pending=pending();
    l.answer=()=>posts.length===1?{messages:[l.pending],stop_reason:'requires_approval'}:normal;
    l.readback=(m,q)=>[{...m,...edit},q];
    await chat.run(run);await tick();
    const card=events.find(e=>e.type==='approval.requested');
    await assert.rejects(chat.approve({runId:run.runId,approvalId:card.approvalId,approved:true}),{code:'unconfirmed'});
    assert(!events.some(e=>e.type==='approval.resolved' && e.approved));
    assert(events.some(e=>e.type==='approval.resolved' && e.decision==='unconfirmed'));
    assert.equal(posts.length,2);
  }
});
test('tool approval policy: patch exact attached name; require permission, stable source, readback and separate removal confirmation',async()=>{
  const {call,l}=lab();
  l.tools=[tool];l.a.tool_rules=[];
  const info=await call('tools.list');
  const data={revision:info.revision,toolId:'tool-one',required:true};
  assert.equal(info.tools[0].requiresApproval,false);
  await assert.rejects(call('tools.approval',{...data,confirm:false}));
  l.tools=[tool,{...tool,id:'tool-2'}];
  assert.equal((await call('tools.list')).tools[0].requiresApproval,undefined);
  await assert.rejects(call('tools.approval',data));
  l.tools=[tool];
  assert(!l.actions.length);
  assert((await call('tools.approval',data)).ok);
  assert.equal(l.actions[0].body.requires_approval,true);
  await assert.rejects(call('tools.approval',data),{code:'conflict'});
  const remove={...data,revision:(await call('tools.list')).revision,required:false};
  await assert.rejects(call('tools.approval',remove));
  l.keepRules=true;
  await assert.rejects(call('tools.approval',{...remove,confirmRemoval:true}),{code:'unconfirmed'});
});
