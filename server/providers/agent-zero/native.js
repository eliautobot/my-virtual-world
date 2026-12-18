// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Optional, explicitly enabled Agent Zero v2.16 operator extension. Never
// downgrade after an error: a lost turn receipt is not a safe reason to resend.
import { fail, incompatible } from '../remote.js';
import { setTimeout as wait } from 'node:timers/promises';

const protocol = 'mvo.agent-zero.v1';
export const validContext = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
const name = s => typeof s === 'string' && /^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]{0,127}$/u.test(s) && s.trim() === s;
const names = xs => Array.isArray(xs) && xs.every(name);
const preset = s => typeof s === 'string' && /^preset-[a-f0-9]{64}$/.test(s);
const title = s => typeof s === 'string' ? s.trim().slice(0,180) : '';
const stale = () => fail('stale','Agent Zero could not verify this exact turn. Check the native chat. No new message was sent.');
export const enhanced = l => l.config.enhanced === 'on';
export function requireEnhanced(l) {
  if (!enhanced(l)) throw fail('unsupported','Requires the Agent Zero MVO extension and Enhanced controls.');
}
async function request(l, op, params = {}, timeoutMs = 12000) {
  requireEnhanced(l);
  const out = await l.request('/mvo', { method:'POST', timeoutMs, body:{ ...params, op, protocol } });
  if (out?.protocol !== protocol) throw incompatible();
  return out;
}
export async function probe(l) {
  try {
    if ((await request(l,'probe')).version !== 1) throw incompatible();
  } catch (e) {
    if (e.status === 404 || e.status === 501 || e.code === 'incompatible')
      throw fail('incompatible','Install the matching usr/api/mvo.py on Agent Zero v2.16 or choose Standard external API.');
    throw e;
  }
  try {
    const info = await nativeInfo(l);
    if ((l.config.profile && !info.profiles.includes(l.config.profile)) ||
        (l.config.project && !info.projects.includes(l.config.project)))
      throw fail('bad_request','Select an available Agent Zero profile and project.');
  } catch (e) {
    if (e.status === 404 && (l.config.profile || l.config.project))
      throw fail('bad_request','Check that the Agent Zero project is active and the profile is available for that project.');
    throw e;
  }
}
export async function nativeInfo(l) {
  const out = await request(l,'info',{project:l.config.project || '',profile:l.config.profile || ''});
  if (!names(out.profiles) || !names(out.projects) || !out.presets || Array.isArray(out.presets) ||
      typeof out.presets !== 'object') throw incompatible();
  const models = Object.entries(out.presets).map(([id,label]) => {
    if (!preset(id) || !title(label)) throw incompatible();
    const model = title(out.chat_models?.[label]);
    return {id,name:title(label),label:model ? title(label)+' · '+model : title(label)};
  });
  return { profiles:out.profiles, projects:out.projects, models, configured:title(out.configured) };
}
function context(c, id) {
  if (!validContext(c?.id) || (id && c.id !== id) || typeof c.running !== 'boolean' ||
      !Number.isSafeInteger(c.updated) || !name(c.profile) || (c.project && !name(c.project))) throw incompatible();
  return { key:c.id, title:title(c.name) || 'Agent Zero · '+c.id, running:c.running,
    updatedAt:c.updated, profile:c.profile, project:c.project || '' };
}
export async function list(l) {
  const data = await request(l,'list');
  if (!Array.isArray(data.contexts) || data.contexts.length>200) throw incompatible();
  const sessions = data.contexts.map(c=>context(c));
  if (new Set(sessions.map(c=>c.key)).size !== sessions.length) throw incompatible();
  return { sessions };
}
export async function details(l,id) {
  if (!validContext(id)) throw fail('bad_request','Select a context.');
  const data = await request(l,'details',{context_id:id});
  if (!names(data.profiles) || !names(data.projects)) throw incompatible();
  if (data.selected != null && !preset(data.selected)) throw incompatible();
  return { context:context(data.context,id), profiles:data.profiles, effective:title(data.effective),
    configured:title(data.configured), selected:data.selected || null, projects:data.projects,
    usage:Number.isSafeInteger(data.usage?.used) && data.usage.used>=0 && Number.isSafeInteger(data.usage?.size)
      && data.usage.size>0 ? {used:data.usage.used,size:data.usage.size} : null };
}
export async function profile(l,{ id, profile, expected } = {}) {
  if (!validContext(id) || !name(profile) || !name(expected)) throw fail('bad_request','Select a context and profile.');
  const args = {context_id:id,profile,expected};
  const saved = context((await request(l,'profile',args)).context,id);
  if (saved.profile !== profile || (await details(l,id)).context.profile !== profile) throw stale();
  return {ok:true,profile};
}
export async function project(l,{ id, project, expected } = {}) {
  if (!validContext(id) || (project!=='' && !name(project)) || (expected!=='' && !name(expected)))
    throw fail('bad_request','Select a context and project.');
  const saved = context((await request(l,'project',{context_id:id,project,expected})).context,id);
  if (saved.project !== project || (await details(l,id)).context.project !== project) throw stale();
  return {ok:true,project};
}
const skillId = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
export async function skills(l,id) {
  if (!validContext(id)) throw fail('bad_request','Select a context.');
  const result = await request(l,'skills',{context_id:id});
  if (result.context_id !== id || !Array.isArray(result.skills)) throw incompatible();
  return {skills:result.skills.slice(0,300).map(row=>{
    if (!skillId(row?.id) || !title(row.name) || typeof row.active !== 'boolean' || typeof row.locked !== 'boolean')
      throw incompatible();
    return {id:row.id,name:title(row.name),active:row.active,locked:row.locked};
  })};
}
export async function toggle(l,{id,skill,active} = {}) {
  if (!validContext(id) || !skillId(skill) || typeof active !== 'boolean') throw fail('bad_request','Select an available skill.');
  const result = await request(l,'skill',{context_id:id,skill,active});
  if (result.context_id !== id || !(await skills(l,id)).skills.some(r=>r.id===skill && r.active===active)) throw stale();
  return {ok:true,active};
}
export async function models(l,{sessionKey:key}) {
  const {models,configured} = await nativeInfo(l);
  const current = key && key !== '@new' ? await details(l,key) : null;
  const base = current?.configured || configured;
  return {models,default:models.find(x=>x.name===base)?.id || null,current:current?.selected || null};
}
export async function patchSession(l,{sessionKey:key,model}) {
  requireEnhanced(l);
  if (!validContext(key) || (model !== null && !preset(model)))
    throw fail('unsupported','Choose a saved Agent Zero model preset.');
  const r = await request(l,'preset',{context_id:key,model});
  if (r.context_id !== key || r.model !== model) throw stale();
  return {ok:true};
}

const phases = {working:'Working',agent:'Thinking',browser:'Browsing',code_exe:'Executing code',tool:'Using a tool',
  mcp:'Using an MCP tool',subagent:'Delegating to a subagent',response:'Writing a reply',input:'Waiting for input',paused:'Paused'};
const phase = value => typeof value === 'string' && Object.hasOwn(phases,value) ? phases[value] : phases.working;
export async function monitor(l) {
  if (!enhanced(l)) return [];
  const data = await request(l,'activity',{exclude:[...(l.chat?.current || [])].slice(0,100),profile:l.config.profile || '',project:l.config.project || ''});
  if (!Array.isArray(data.active) || data.active.some(s=>typeof s !== 'string')) throw incompatible();
  return data.active.length ? [{agentKey:'main',task:phase(data.active[0])}] : [];
}

export async function start(chat, run, body, model) {
  if (model != null && !preset(model)) throw fail('bad_model','Choose a saved Agent Zero model preset.');
  let data;
  try {
    data = await request(chat.link,'start',{...body,model},body.attachments ? 120000 : 16000);
    if (!validContext(data.context_id) || (run.key && data.context_id !== run.key) ||
        !/^[a-f0-9]{64}$/.test(data.ticket) || !/^[a-f0-9]{32}$/.test(data.message_id) ||
        typeof data.ticket !== 'string' || typeof data.message_id !== 'string' || chat.controller.signal.aborted ||
        (!run.key && chat.current.has(data.context_id))) throw incompatible();
  } catch (e) {
    if (e.status === 409) throw fail('conflict','The chat is busy, paused or changed. Refresh it in Agent Zero.');
    if ([400,401,403,404,413,429].includes(e.status)) throw e;
    throw fail('run_uncertain','Agent Zero may have received this message. Check Contexts before resending.');
  }
  run.key = run.base.sessionKey = data.context_id;
  chat.current.add(run.key);
  run.ticket = data.ticket;
  run.messageId = data.message_id;
}

async function observe(chat,run,op) {
  const result = await request(chat.link,op,{context_id:run.key,ticket:run.ticket});
  if (result.context_id !== run.key || result.message_id !== run.messageId) throw stale();
  return result;
}
export async function stop(chat,{runId}) {
  requireEnhanced(chat.link);
  const run = chat.runs.get(runId);
  if (!run?.ticket || run.stopping || run.answered) throw stale();
  run.stopping = true;
  try {
    const out = await observe(chat,run,'stop');
    if (out.state !== 'stopped') throw stale();
    chat.end(run,{status:'stopped'});
    return {aborted:true};
  } finally { run.stopping = false; }
}

const toolKinds = {tool:'other',browser:'fetch',mcp:'other',code_exe:'execute',subagent:'other'};
function toolEvents(chat,run,tools) {
  if (!Array.isArray(tools)) return;
  const seen = run.tools ||= new Map();
  for (const t of tools.slice(-100)) {
    if (!Number.isSafeInteger(t?.no) || t.no < 0 || typeof t.type !== 'string' || !Object.hasOwn(toolKinds,t.type)) continue;
    const id = 'a0-' + t.no;
    if (!seen.has(id)) {
      if (seen.size >= 512) break;
      chat.link.emit({...run.base,type:'tool.start',toolId:id,name:t.type,title:phase(t.type),toolKind:toolKinds[t.type]});
      seen.set(id,false);
    }
    if (t.finished===true && !seen.get(id)) {
      chat.link.emit({...run.base,type:'tool.end',toolId:id,name:t.type});
      seen.set(id,true);
    }
  }
}

// Read versioned public response snapshots, not token estimates from a final
// message. Rewrites replace the current text; a missing poll never resends.
export function preview(chat,run,activity,text) {
  const label = phase(activity);
  if (run.phase !== label) {
    chat.link.emit({...run.base,type:'run.status',phase:label});
    run.phase = label;
  }
  if (typeof text !== 'string' || !text || text === run.text) return;
  const replace = !text.startsWith(run.text || '');
  chat.link.emit({...run.base,type:'run.delta',text:replace ? text : text.slice(run.text?.length || 0),replace});
  run.text = text;
}
export async function follow(chat,run) {
  const active = () => chat.runs.get(run.base.runId) === run;
  let errors = 0;
  while (active() && Date.now() - run.at < 15 * 60 * 1000) {
    let state;
    try {
      state = await observe(chat,run,'poll');
      errors = 0;
    } catch (e) {
      if (++errors>2 || !['timeout','unreachable','unavailable'].includes(e.code)) throw e;
    }
    if (!active()) return;
    if (state) {
      if (state.state === 'ok' && typeof state.text === 'string' && state.text.trim())
        return {context_id:run.key,response:state.text};
      if (state.state === 'stopped') return chat.end(run,{status:'stopped'});
      if (state.state === 'error') return chat.end(run,{status:'error',error:'Agent Zero could not complete this turn.'});
      if (state.state !== 'running' || typeof state.text !== 'string' || typeof state.activity !== 'string') throw incompatible();
      toolEvents(chat,run,state.tools);
      preview(chat,run,state.activity,state.text);
    }
    await wait(errors ? 1000*errors : run.text ? 300 : 650, undefined, {signal:chat.controller.signal});
  }
  throw stale();
}
