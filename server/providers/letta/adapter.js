// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import {remoteAdapter,fail,incompatible} from '../remote.js';
import {agentId,sessions,history} from './sessions.js';
import {manage,monitor,models} from './management.js';
import {LettaChat} from './chat.js';

const text=(s,n=120)=>typeof s==='string'?s.trim().slice(0,n):'';
function project(a) {
  if (!agentId(a?.id) || !text(a.name)) throw incompatible();
  // AgentState can contain environment variables, tool source, system prompts and memory.
  return {id:a.id,name:text(a.name),model:text(a.model)||text(a.llm_config?.model),description:text(a.description,350)};
}
function details(a,id) {
  if (a?.id!==id) throw incompatible();
  const cfg=a.llm_config, settings=a.model_settings;
  const temperature=settings?.temperature ?? cfg?.temperature;
  const tokens=value=>Number.isSafeInteger(value) && value>0 ? value : null;
  const tools=Array.isArray(a.tools)?a.tools:null;
  // The full tool records include source code, schemas and custom metadata.
  // An omitted relationship is not evidence that this agent has no tools.
  return {id,model:project(a).model,agentType:text(a.agent_type,80),
    contextWindow:tokens(cfg?.context_window),maxTokens:tokens(settings?.max_output_tokens ?? cfg?.max_tokens),
    temperature:Number.isFinite(temperature)?temperature:null,
    toolCount:tools?.length ?? null,tools:tools?.slice(0,100).map(t=>text(t?.name)).filter(Boolean) || []};
}
async function discover(l) {
  const id=l.config.agentId;
  if (id) {
    const a=project(await l.request('/agents/'+id));
    if (a.id!==id) throw incompatible();
    return [a];
  }
  const list=[],seen=new Set();
  let after='';
  for (;;) {
    const rows=await l.request('/agents/?limit=100'+after);
    if (!Array.isArray(rows)) throw incompatible();
    for (const row of rows) {
      const agent=project(row);
      if (seen.has(agent.id)) throw incompatible(); // don't disable desks on an incomplete page
      list.push(agent);
      seen.add(agent.id);
      if (list.length>500) throw fail('too_large','More than 500 agents. Specify the ID of one agent in the connection settings.');
    }
    if (rows.length<100) return list;
    after='&after='+list.at(-1).id;
  }
}
async function refresh(l) {
  const list=await discover(l);
  l.allowed=new Set(list.map(a=>a.id));
  return list;
}
function check(l,id) {
  if (!agentId(id) || !l.allowed.has(id)) throw fail('not_found','No such Letta agent on this connection.');
}
function scoped(fn) {
  return (l,p)=>{check(l,p.agentKey);return fn(l,p);};
}
async function menu(l,{method,params}) {
  if (method==='agents.list') return {agents:await refresh(l)};
  if (!['agents.details','conversations.list','memory.list'].includes(method)) return manage(l,method,params||{});
  const id=params?.agentId;
  check(l,id);
  if (method==='agents.details') return details(await l.request('/agents/'+id+'?include=agent.tools'),id);
  if (method==='conversations.list') return sessions(l,{agentKey:id,includeArchived:l.config.access==='full'});
  const data=await l.request('/agents/'+id+'/core-memory/blocks');
  if (!Array.isArray(data)) throw incompatible();
  // Show metadata and usage only, never the values of shared memory blocks.
  return {blocks:data.filter(b=>b?.hidden!==true).slice(0,100).map(b=>({label:text(b?.label,128),...(b?.label!==text(b?.label,128)?{unavailable:true}:{}),description:text(b?.description,350),
    limit:Number.isSafeInteger(b?.limit)?b.limit:null,readOnly:b?.read_only===true,length:typeof b?.value==='string'?b.value.length:0}))};
}
export default remoteAdapter('letta',{
  prefix:'/v1',auth:key=>({Authorization:'Bearer '+key}),
  validate({agentId:id}) {
    if (id && !agentId(id)) throw fail('bad_request','Enter a Letta agent ID beginning with agent-.');
  },
  async probe(l) {
    const list=await refresh(l);
    if (!list.length) {
      const count=await l.request('/agents/count');
      if (count!==0) throw incompatible();
      return 'No agents yet. Create one in Letta, then list agents again.';
    }
    // A server that only supports the old agent-direct chat API cannot isolate new conversations.
    const items=await l.request('/conversations/?agent_id='+list[0].id+'&limit=1');
    if (!Array.isArray(items) || items.some(c=>c?.agent_id!==list[0].id)) throw incompatible();
    return 'Agents and Conversations API available';
  },
  create:l=>new LettaChat(l),
  async agents(l) {
    const list=await refresh(l);
    return {agents:list.map(({id,name})=>({id,name,emoji:'🧠',role:'Letta agent'})),defaultId:list[0]?.id};
  },
  monitor,
  operations:{menu,models:scoped(models),stop:scoped((l,p)=>l.chat.stop(p)),approve:(l,p)=>l.chat.approve(p),sessions:scoped(sessions),history:scoped(history),run:scoped((l,p)=>l.chat.run(p))},
});
