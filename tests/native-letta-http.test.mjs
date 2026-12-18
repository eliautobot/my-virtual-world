// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Actual office → helper → native adapter → loopback Letta v1 API double; no account or external calls.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {remoteWorld} from './helpers/remote-world.mjs';

const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const hidden='private-'+randomUUID();
const agents=['Ada','Ben'].map(name=>({
  id:'agent-'+randomUUID(),name,agent_type:'letta_v1_agent',model:'local/lab',
  description:'Lab assistant',system:hidden,secrets:[{value:hidden}],
  llm_config:{context_window:32768,max_tokens:512,temperature:0.2,model_endpoint:hidden},
  model_settings:{max_output_tokens:1024,temperature:0,extra:hidden},
  tools:[{name:'lookup',source_code:hidden,json_schema:{args:hidden},description:hidden}],
}));
const block={id:'block-'+randomUUID(),label:'persona',value:hidden,limit:5000,read_only:true};
const existing={id:'conv-'+randomUUID(),agent_id:agents[1].id,summary:'Ben’s notes',created_at:new Date().toISOString()};
let thread;
const messages=[], writes=[];
const message=(message_type,props)=>({id:'message-'+randomUUID(),date:new Date().toISOString(),message_type,...props});
const safe=value=>assert(!JSON.stringify(value).includes(hidden),'Private Letta data escaped into the office');

await remoteWorld('letta',{},({key,req,data})=>{
  assert.equal(req.headers.authorization,'Bearer '+key);
  assert(!req.url.includes(key));
  const {pathname,searchParams}=new URL(req.url,'http://localhost');
  if (req.method==='GET') {
    if (pathname==='/v1/runs/') return [200,[]];
    if (pathname==='/v1/agents/') {
      const offset=searchParams.has('after')?agents.findIndex(a=>a.id===searchParams.get('after'))+1:0;
      return [200,agents.slice(offset,offset+Number(searchParams.get('limit')||50))];
    }
    for (const a of agents) {
      if (pathname==='/v1/agents/'+a.id) {
        assert.equal(searchParams.get('include'),'agent.tools');
        return [200,a];
      }
      if (pathname==='/v1/agents/'+a.id+'/core-memory/blocks') return [200,[block]];
    }
    if (pathname==='/v1/conversations/') {
      const id=searchParams.get('agent_id');
      assert(agents.some(a=>a.id===id),'Conversations must be scoped to a desk');
      return [200,[thread,existing].filter(c=>c?.agent_id===id)];
    }
    for (const c of [thread,existing]) if (c && pathname==='/v1/conversations/'+c.id) return [200,c];
    if (thread && pathname==='/v1/conversations/'+thread.id+'/messages')
      return [200,searchParams.get('order')==='asc'?messages:[...messages].reverse()];
  }
  assert.equal(req.method,'POST');
  writes.push(pathname);
  if (pathname==='/v1/conversations/') {
    assert(!thread,'A follow-up must reuse the conversation');
    const agent_id=searchParams.get('agent_id');
    assert.equal(agent_id,agents[0].id);
    thread={id:'conv-'+randomUUID(),agent_id,summary:'Lab',created_at:new Date().toISOString()};
    return [200,thread];
  }
  assert.equal(pathname,'/v1/conversations/'+thread.id+'/messages');
  assert.equal(data.messages.length,1);
  const user=data.messages[0];
  assert.equal(user.role,'user');
  const text=typeof user.content==='string'?user.content:user.content.find(x=>x.type==='text')?.text;
  if (text==='hello') {
    const image=user.content.find(m=>m.type==='image');
    assert.equal(image.source.type,'base64');
    assert.equal(image.source.media_type,'image/png');
    assert.deepEqual(Buffer.from(image.source.data,'base64'),png);
  }
  const reply=message('assistant_message',{content:'Reply: '+text});
  const reasoning=message('reasoning_message',{reasoning:hidden});
  messages.push(message('user_message',{content:[{type:'text',text}]}),reasoning,reply);
  return [200,{messages:[reasoning,reply],usage:{prompt_tokens:9,completion_tokens:3,total_tokens:12},
    stop_reason:{stop_reason:'end_turn'}}];
},async({call,menu,agent,session,send,finish,p})=>{
  safe(p);
  assert.deepEqual(p.agents.map(a=>a.nativeId),agents.map(a=>a.id));
  const listed=await menu('agents.list');
  safe(listed);
  assert.deepEqual(listed.agents.map(a=>a.name),['Ada','Ben']);
  const details=await menu('agents.details',{agentId:agents[0].id});
  safe(details);
  assert.deepEqual(details,{id:agents[0].id,agentType:'letta_v1_agent',model:'local/lab',contextWindow:32768,
    maxTokens:1024,temperature:0,toolCount:1,tools:['lookup']});
  const memory=await menu('memory.list',{agentId:agents[0].id});
  safe(memory);
  assert.equal(memory.blocks[0].label,block.label);
  assert.equal(memory.blocks[0].readOnly,true);
  assert.equal(memory.blocks[0].length,hidden.length);
  assert.deepEqual((await menu('conversations.list',{agentId:agents[1].id})).sessions.map(x=>x.key),[existing.id]);
  await call('chat-sessions/open',{agent,key:existing.id},404);
  const other=await call('chat-sessions/open',{agent:p.agents[1].id,key:existing.id});
  assert.equal(other.session.key,existing.id);
  assert.equal(writes.length,0,'Discovery and inspection must be read-only');
  const {attachment}=await call('chat/attachments?name=pixel.png',png);
  for (const input of ['hello','again']) {
    const end=await finish(await send(input,input==='hello'?{attachments:[attachment.id]}:{}));
    if (input==='hello') assert.deepEqual(end.fileDelivery,{native:1,shared:0});
    safe(end);
    assert.equal(end.text,'Reply: '+input);
  }
  const opened=await call('chat-sessions/open',{agent,key:thread.id});
  assert.equal(opened.session.id,session);
  assert.deepEqual((await menu('conversations.list',{agentId:agents[0].id})).sessions.map(x=>x.key),[thread.id]);
  const history=await call('providers/history?agent='+agent+'&session='+session);
  safe(history);
  assert.equal(history.messages[0].meta?.fileDelivery?.native,1);
  assert.deepEqual(history.messages.map(x=>x.text),['hello','Reply: hello','again','Reply: again']);
  assert.deepEqual(writes,['/v1/conversations/',...Array(2).fill('/v1/conversations/'+thread.id+'/messages')]);
});
console.log('PASS Letta desks, private memory, native conversations, agent isolation, PNG receipt, follow-up and filtered history');
