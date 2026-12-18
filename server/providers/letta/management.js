// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Keep wire projections small. In particular, agent and tool records can include
// credentials, executable source, callbacks and private memory. Never proxy them.
import {review} from './approvals.js';
import {createHash} from 'node:crypto';
import {fail,incompatible} from '../remote.js';
import {agentId,getConversation} from './sessions.js';

export function full(l) {
  if (l.config?.access!=='full') throw fail('chat_only','Choose Chat and management on this Letta connection first.');
}
const valid=(x,re)=>typeof x==='string' && re.test(x);
const list=x=>{ if(!Array.isArray(x)) throw incompatible(); return x; };
const string=x=>typeof x==='string'?x:'';
const bad=()=>fail('bad_request','Check the selected item and values. No changes sent.');
const conflict=()=>fail('conflict','This item changed in Letta. Refresh and review it again.');
const uncertain=()=>fail('unconfirmed','Could not verify the change in Letta. Refresh and check before retrying.');
const revision=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function unchanged(x,rev) {
  if (!rev || revision(x)!==rev) throw conflict();
}
function fit(x,n,blank=false) {
  if (typeof x!=='string' || x.length>n || (!blank && !x.trim()) || x.includes('\0')) throw bad();
  return x;
}
function assertScoped(l,id) {
  if (!agentId(id) || !l.allowed.has(id)) throw fail('not_found','No such Letta agent.');
}

export async function modelList(l,embedding=false) {
  const rows=list(await l.request(embedding?'/models/embedding':'/models/'));
  const out=new Map();
  for (const m of rows) {
    if (!valid(m?.handle,/^[\w.-]+\/[^\s\x00-\x1f]+$/) || m.handle.length>200) continue;
    const id=m.handle,context=m.max_context_window??m.context_window;
    out.set(id,{id,label:id,...(Number.isSafeInteger(context)&&context>0?{context}:{})});
  }
  return [...out.values()];
}
export async function models(l) {
  // The conversation may itself override the agent. Null delegates to Letta
  // rather than sending the model that happened to be active on the last read.
  return {default:'@inherit',models:[{id:'@inherit',label:'Letta conversation default'},...await modelList(l)],offered:true};
}
export async function offered(l,id,embedding=false) {
  if (!(await modelList(l,embedding)).some(x=>x.id===id))
    throw fail('bad_model','Letta does not offer that model. Choose another or use its default.');
  return id;
}
const validRun=x=>valid(x,/^run-[\w-]{1,128}$/);
const validConv=x=>valid(x,/^conv-[\w-]{1,128}$/);
async function runs(l,id,active) {
  const data=list(await l.request('/runs/?'+(active?'active=true&':'')+(id?'agent_id='+id+'&':'')+'order=desc&limit=100'));
  return data.slice(0,100).map(r=>{
    if (!validRun(r?.id) || !agentId(r.agent_id) || (id && r.agent_id!==id) ||
        !['created','running','completed','failed','cancelled'].includes(r.status)) throw incompatible();
    return {id:r.id,agentKey:r.agent_id,status:r.status,background:r.background===true,
      conversation:validConv(r.conversation_id)?r.conversation_id:null,at:Date.parse(r.created_at)||0,
      needsApproval:r.stop_reason==='requires_approval'};
  });
}
export async function monitor(l) {
  const items=await runs(l,l.config.agentId,true), active=new Map();
  for (const r of items) {
    if (!l.allowed.has(r.agentKey) || !['created','running'].includes(r.status)) continue;
    if ((r.conversation && l.chat?.current?.has(r.conversation)) ||
        [...(l.chat?.runs?.values() || [])].some(x=>x.nativeRun===r.id)) continue;
    active.set(r.agentKey,{agentKey:r.agentKey,task:r.background?'Letta background run':'Letta run'});
  }
  return [...active.values()];
}
export async function cancel(l,agent,key,confirm,guard=()=>true) {
  full(l);
  assertScoped(l,agent);
  if (confirm!==true) throw fail('confirmation_required','Confirm stopping ALL active Letta runs in this conversation.');
  const c=await getConversation(l,agent,key);
  assertScoped(l,agent);
  if (!guard()) throw conflict();
  let out;
  try { out=await l.request('/conversations/'+c.id+'/cancel',{method:'POST'}); }
  catch(e) {
    if (e.status===400 || e.status===404 || e.status>=500)
      throw fail('unconfirmed','No stop confirmed. Letta needs an active run, run tracking and Redis. Check the native conversation.');
    throw e;
  }
  const ids=out && typeof out==='object' && !Array.isArray(out)?Object.keys(out):[];
  if (!ids.length || ids.some(id=>!validRun(id)||out[id]!=='cancelled'))
    throw fail('unconfirmed','Letta did not confirm every cancellation. Check the active runs.');
  return ids;
}

// Show only settings which the selected model already declares. Keep the rest
// (e.g. response schemas and provider-specific reasoning options) on the server.
const nativeSettings={
  temperature:n=>Number.isFinite(n)&&n>=0&&n<=2,
  max_output_tokens:n=>Number.isSafeInteger(n)&&n>0,
  parallel_tool_calls:x=>typeof x==='boolean',
  strict:x=>typeof x==='boolean',
};
async function agentSettings(l,id,raw={}) {
  const a=await l.request('/agents/'+id);
  if (a?.id!==id || !a.name) throw incompatible();
  const settings={};
  if (valid(a.model_settings?.provider_type,/^[a-zA-Z0-9_-]{1,64}$/)) {
    raw.value=a.model_settings;
    for (const [k,check] of Object.entries(nativeSettings)) if (check(raw.value[k])) settings[k]=raw.value[k];
  }
  return {...settings,name:fit(a.name,256),description:fit(a.description??'',4096,true),model:string(a.model),
    system:fit(a.system??'',100000,true)};
}
async function block(l,id,label) {
  // No arbitrary labels as paths. Validate returned block identity every time.
  if (!valid(label,/^[a-zA-Z0-9_-][\w .-]{0,127}$/)) throw bad();
  const path='/agents/'+id+'/core-memory/blocks/'+encodeURIComponent(label);
  const b=await l.request(path);
  if (b?.label!==label || !valid(b.id,/^block-[\w-]{1,128}$/) || b.hidden===true || typeof b.value!=='string') throw incompatible();
  const data={blockId:b.id,label:b.label,readOnly:b.read_only===true,limit:Number.isSafeInteger(b.limit)?b.limit:null,value:fit(b.value,100000,true)};
  return {data,path};
}
async function tools(l,id) {
  const [assigned,all,agent]=await Promise.all([
    l.request('/agents/'+id+'/tools?limit=100'),l.request('/tools/?limit=100'),l.request('/agents/'+id)
  ]);
  if (agent?.id!==id) throw incompatible();
  const index=new Map(), records=[];
  const rules=agent.tool_rules;
  const readable=Array.isArray(rules) && rules.every(r=>typeof r?.type==='string' &&
    (r.type!=='requires_approval' || typeof r.tool_name==='string'));
  records.push(revision(rules??null));
  for (const [items,attached] of [[all,false],[assigned,true]]) {
    for (const t of list(items)) {
      if (!valid(t?.id,/^tool-[\w-]{1,128}$/) || !string(t.name)) throw incompatible();
      records.push([attached,t.id,revision(t)]);
      index.set(t.id,{id:t.id,name:t.name.slice(0,150),description:string(t.description).slice(0,350),attached});
    }
  }
  // Agent-specific approval rules are keyed by name, not ID. Never infer a
  // rule from the project's default or patch an ambiguous name on a short page.
  if (readable && assigned.length<100) for (const tool of assigned) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(tool.name) ||
        assigned.filter(x=>x.name===tool.name || x.id===tool.id).length!==1) continue;
    const found=rules.filter(r=>r.type==='requires_approval' && r.tool_name===tool.name);
    if (found.length<=1) index.get(tool.id).requiresApproval=found.length===1;
  }
  // The negative membership test cannot be trusted for a full, paged result.
  return {revision:revision([id,records]),tools:[...index.values()],partial:assigned.length>=100,capped:all.length>=100};
}
async function conversation(l,id,key) {
  const c=await getConversation(l,id,key);
  return {key:c.id,summary:fit(c.summary??'',4096,true),model:string(c.model),
    ...(typeof c.archived==='boolean'?{archived:c.archived}:{}),
    ...(Number.isSafeInteger(c.context_window_limit) && c.context_window_limit>0?{context_window_limit:c.context_window_limit}:{})};
}
async function changes(l,p,current) {
  unchanged([p.agentId,current],p.revision);
  const patch={};
  for (const [k,v] of Object.entries(p.changes||{})) {
    if (k==='archived' || k==='context_window_limit') {
      if (!current.key || !Object.hasOwn(current,k) ||
          (k==='archived'?typeof v!=='boolean':!Number.isSafeInteger(v)||v<1)) throw bad();
      if (v!==current[k]) patch[k]=v;
      continue;
    }
    if (Object.hasOwn(nativeSettings,k)) {
      if (!Object.hasOwn(current,k) || !nativeSettings[k](v)) throw bad();
      if (v!==current[k]) patch[k]=v;
      continue;
    }
    if (!Object.hasOwn(current,k) || k==='key' || !['name','description','system','model','summary'].includes(k)) throw bad();
    if (v===current[k]) continue;
    if (k==='model') patch[k]=v==='' && current.key?null:await offered(l,v);
    else patch[k]=fit(v,k==='system'?100000:k==='name'?256:4096,['description','summary'].includes(k));
  }
  if (!Object.keys(patch).length) throw bad();
  return patch;
}
function verified(patch,after) {
  if (!Object.entries(patch).every(([k,v])=>after[k]===(v??''))) throw uncertain();
  return {ok:true};
}

export async function manage(l,method,p) {
  full(l);
  const id=p.agentId;
  if (method==='agents.create' || method==='agents.options') {
    if (l.config.agentId) throw fail('forbidden','Use an unrestricted Letta connection to create agents.');
    if (method==='agents.options') return {models:await modelList(l),embeddings:await modelList(l,true)};
    if (p.confirm!==true) throw bad();
    const body={name:fit(p.name,256),model:await offered(l,p.model),embedding:await offered(l,p.embedding,true)};
    if (p.system) body.system=fit(p.system,100000);
    if (p.description) body.description=fit(p.description,4096);
    const a=await l.request('/agents/',{method:'POST',body});
    if (!agentId(a?.id) || l.allowed.has(a.id)) throw uncertain();
    const read=await l.request('/agents/'+a.id);
    if (read?.id!==a.id) throw uncertain();
    verified(body,read);
    l.allowed.add(a.id);
    return {ok:true,id:a.id};
  }
  assertScoped(l,id);
  if (method==='approvals.review' || method==='approvals.resolve') return review(l,p,method==='approvals.resolve');
  if (method==='runs.list') return {runs:await runs(l,id,false)};
  if (method==='models.list') return {models:await modelList(l)};
  if (method==='agents.edit' || method==='conversations.edit') {
    const data=method==='agents.edit'?await agentSettings(l,id):await conversation(l,id,p.key);
    return {...data,revision:revision([id,data])};
  }
  if (method==='tools.list') return tools(l,id);
  if (method==='memory.read') {
    const {data}=await block(l,id,p.label);
    return {...data,revision:revision([id,data])};
  }
  if (p.confirm!==true) throw bad();
  if (method==='agents.update' || method==='conversations.update') {
    const agent=method==='agents.update';
    const raw={};
    const read=()=>agent?agentSettings(l,id,raw):conversation(l,id,p.key);
    const data=await read(), patch=await changes(l,p,data);
    const path=agent?'/agents/'+id:'/conversations/'+data.key;
    const body={...patch};
    for (const k of Object.keys(nativeSettings)) {
      if (!Object.hasOwn(body,k)) continue;
      if (patch.model || !agent || !raw.value)
        throw fail('bad_request','Save the new model first, then review its generation settings.');
      body.model_settings??={...raw.value};
      body.model_settings[k]=body[k];
      delete body[k];
    }
    assertScoped(l,id);
    if (!agent && l.chat?.current?.has(data.key)) throw fail('conflict','Wait for this Letta conversation to finish before editing.');
    const out=await l.request(path,{method:'PATCH',body});
    if (out?.id!==(agent?id:data.key)) throw uncertain();
    return verified(patch,await read());
  }
  if (method==='memory.update') {
    const {data,path}=await block(l,id,p.label);
    unchanged([id,data],p.revision);
    if (data.readOnly) throw fail('forbidden','This Letta block is read-only.');
    const value=fit(p.value,Math.min(100000,data.limit??100000),true);
    const out=await l.request(path,{method:'PATCH',body:{value}});
    const saved=(await block(l,id,p.label)).data;
    if (out?.id!==data.blockId || saved.blockId!==data.blockId || saved.value!==value) throw uncertain();
    return {ok:true};
  }
  if (method==='tools.approval') {
    const data=await tools(l,id);
    if (data.revision!==p.revision) throw conflict();
    const item=data.tools.find(t=>t.id===p.toolId);
    if (!item?.attached || typeof item.requiresApproval!=='boolean' || typeof p.required!=='boolean' ||
        item.requiresApproval===p.required || (!p.required && p.confirmRemoval!==true)) throw bad();
    assertScoped(l,id);
    full(l);
    const out=await l.request('/agents/'+id+'/tools/approval/'+encodeURIComponent(item.name),
      {method:'PATCH',body:{requires_approval:p.required}});
    if (out!=null && out.id!==id) throw uncertain();
    const after=await tools(l,id);
    const saved=after.tools.find(t=>t.id===item.id && t.name===item.name && t.attached);
    if (saved?.requiresApproval!==p.required) throw uncertain();
    return {ok:true};
  }
  if (method==='tools.attach' || method==='tools.detach') {
    const data=await tools(l,id);
    if (data.revision!==p.revision) throw conflict();
    const item=data.tools.find(t=>t.id===p.toolId);
    const attach=method==='tools.attach';
    if (!item || item.attached===attach || (attach && data.partial)) throw bad();
    await l.request('/agents/'+id+'/tools/'+(attach?'attach/':'detach/')+item.id,{method:'PATCH'});
    const after=await tools(l,id);
    if ((!attach && after.partial) || after.tools.some(t=>t.id===item.id&&t.attached)!==attach) throw uncertain();
    return {ok:true};
  }
  if (method==='conversations.cancel')
    return {count:(await cancel(l,id,p.key,p.confirmConversation)).length};
  if (method==='conversations.fork') {
    const c=await getConversation(l,id,p.key);
    const fork=await l.request('/conversations/'+c.id+'/fork',{method:'POST'});
    if (!validConv(fork?.id) || fork.id===c.id || fork.agent_id!==id) throw uncertain();
    return {key:(await getConversation(l,id,fork.id)).id};
  }
  throw fail('unsupported','Unknown Letta operation.');
}
