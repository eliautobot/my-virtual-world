// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { worldPage } from '../world-page.js';
import {pairingList,pairingResolve,recover,recoveryView} from './reviews.js';
import {settingsMenu} from './settings.js';
import {randomUUID} from 'node:crypto';
import {fail,incompatible} from './transport.js';
import {ingress,uploadsEnabled} from './files.js';
import {userText} from './chat.js';

const text = (v,n=200) => typeof v==='string' ? v.slice(0,n) : '';
const valid = k => typeof k==='string' && /^[\w:-]{1,64}$/.test(k);
const keyOf = k => 'websocket:'+k;
const active = () => fail('busy','This chat is running in nanobot. Wait for its answer before changing it.');
const missing = () => fail('not_found','This nanobot WebUI conversation is unavailable. Refresh the list.');
const full = link => { if (link.config.access!=='full') throw fail('forbidden','Choose Chat and management on this connection first.'); };
const presetId = name => encodeURIComponent(name);
const rejectModel = () => fail('bad_model','Choose an available nanobot preset. Check the Models tab for current presets.');

export async function catalog(link) {
  return publicPresets(await link.read('/api/settings'));
}
function publicPresets(data) {
  if (!Array.isArray(data?.model_presets)) throw incompatible();
  // Project only public model fields, not the provider configuration.
  return data.model_presets.filter(p=>typeof p?.name==='string' && p.name.trim()===p.name &&
    p.name && !/[\x00-\x1f\x7f]/.test(p.name) && presetId(p.name).length<=200)
    .map(p=>({id:presetId(p.name),label:text(p.label)||p.name,model:text(p.model),active:p.active===true}));
}
// /api/settings also contains paths, network details and provider metadata.
// Never spread it (or its subtrees) into a menu response. Even fallback names
// must resolve to existing public rows. An omitted order need not mean no fallback.
function publicSettings(data,models) {
  const flag=v=>typeof v==='boolean'?v:null;
  const count=v=>Number.isSafeInteger(v) && v>=0?v:null;
  const agent=data.agent, advanced=data.advanced, config=data.runtime_config;
  let order=null;
  const names=data.model_call_order;
  if (Array.isArray(names) && names.length && names.length<=models.length) {
    const ids=new Map(models.map((m,i)=>[decodeURIComponent(m.id),i]));
    const indexes=names.map(name=>ids.get(name));
    if (ids.size===models.length && indexes.every(Number.isInteger) &&
        new Set(indexes).size===names.length && models[indexes[0]].active) order=indexes;
  }
  return {
    order,
    contextTokens:count(agent?.context_window_tokens), outputTokens:count(agent?.max_tokens),
    temperature:Number.isFinite(agent?.temperature)?agent.temperature:null,
    supportsImages:flag(agent?.supports_images), imageFallback:flag(data.image_fallback_configured),
    toolIterations:count(config?.['agents.defaults.max_tool_iterations']),
    concurrentSubagents:count(config?.['agents.defaults.max_concurrent_subagents']),
    web:flag(data.web?.enable), shell:flag(advanced?.exec_enabled),
    workspaceRestriction:flag(advanced?.restrict_to_workspace), mcpServers:count(advanced?.mcp_server_count),
    heartbeat:flag(data.runtime?.heartbeat?.enabled),
  };
}
export async function sessions(link,review=false) {
  const response=await link.read('/api/sessions');
  if (!Array.isArray(response?.sessions)) throw incompatible();
  // No Telegram, email, private channels, automation aliases or temporary chats.
  return response.sessions.filter(s=>s?.kind!=='channel' && typeof s?.key==='string' &&
    s.key.startsWith('websocket:') && valid(s.key.slice(10))).map(s=>({
    key:s.key.slice(10),title:text(s.title,120)||text(s.preview,80)||'Chat',
    updatedAt:Number(s.conversation_activity_ms)||Date.parse(s.updated_at)||Date.parse(s.created_at)||0,
    archived:s.archived===true,model:s.model_preset?presetId(s.model_preset):null,
    running:!!s.run_started_at || link.chat.current.has(s.key.slice(10)) || !!link.panel?.get(s.key.slice(10))?.running,
    ...(link.panel?.get(s.key.slice(10))?.queued?{queued:true}:{}),
    ...((link.panel?.get(s.key.slice(10))?.recovery || ['awaiting_user','failed'].includes(s.recovery_state?.status))?{recovery:true}:{}),
    ...(review && link.config.access==='full' ? {interruption:recoveryView(link,s)} : {}),
  })).sort((a,b)=>b.updatedAt-a.updatedAt);
}
export async function requireSession(link,key,archived=false) {
  if (!valid(key)) throw missing();
  const row=(await sessions(link)).find(s=>s.key===key && s.archived===archived);
  if (!row) throw missing();
  return row;
}
async function attach(link,key) {
  const r=await link.request({type:'attach',chat_id:key},f=>f.chat_id===key && ['attached','error'].includes(f.event) && !f.request_id);
  if (r.event!=='attached') throw missing();
  if (!Array.isArray(r.live_turn_ids)) throw incompatible();
  if (r.live_turn_ids.length) throw active();
  return r;
}

async function selectModel(link,key,model) {
  const target=model??'default';
  if (!(await catalog(link)).some(p=>p.id===target)) throw rejectModel();
  const preset=decodeURIComponent(target);
  const turn_id='webui-system:'+randomUUID();
  const f=await link.request({type:'message',webui:true,chat_id:key,turn_id,content:'/model '+preset}, e=>
    e.turn_id===turn_id && e.chat_id===key && ['error','turn_end','message'].includes(e.event));
  if (f.event!=='message' || f.command_result?.command!=='/model' ||
      f.command_result?.switched_preset!==preset) throw fail('model_unconfirmed','nanobot did not confirm the model change. Refresh the chat.');
}
export async function openSession(link,p) {
  const fresh=!p.sessionKey || p.sessionKey==='@new';
  let f;
  if (fresh) {
    const request_id=randomUUID();
    f=await link.request({type:'new_chat',request_id},e=>e.request_id===request_id && ['attached','error'].includes(e.event));
    if (f.event!=='attached'||!valid(f.chat_id)||f.temporary) throw fail('unavailable','nanobot did not create a new chat.');
  } else {
    await requireSession(link,p.sessionKey);
    f=await attach(link,p.sessionKey);
  }
  // An unset office preference must not reset a choice made in another native client.
  if (p.model && p.model!==presetId(f.model_preset||'default')) await selectModel(link,f.chat_id,p.model);
  return f.chat_id;
}
export async function patchSession(link,p) {
  if (p.label!==undefined) return {ok:false}; // office-only label
  if (p.effort!==undefined || p.model===undefined) throw rejectModel();
  await requireSession(link,p.sessionKey);
  if (link.chat.current.has(p.sessionKey)) throw active();
  await attach(link,p.sessionKey);
  await selectModel(link,p.sessionKey,p.model);
  return {ok:true};
}
export async function archive(link,key,archived) {
  if (!archived) full(link);
  if ((await requireSession(link,key,!archived)).running) throw active();
  if (archived) await attach(link,key);
  const r=await link.mutate('sessions.archive',{keys:[keyOf(key)],archived});
  if (r?.ok!==true) throw incompatible();
  await requireSession(link,key,archived);
  return {ok:true,archived};
}
export async function deleteSession(link,key) {
  full(link);
  if ((await requireSession(link,key)).running) throw active();
  await attach(link,key);
  const r=await link.mutate('session.delete',{key:keyOf(key)});
  if (r?.deleted!==true) throw fail('conflict','nanobot did not delete the chat. Check for linked automations in nanobot.');
  return {ok:true,deleted:true};
}
export function message(e) {
  if (['reasoning','progress','tool_hint'].includes(e.kind)) return null;
  if (e.turn_id?.startsWith('webui-system:')) return null;
  const base={id:e.projection_id,ts:e.created_at_ms||0};
  if (e.event==='user_message') return {...base,role:'user',text:userText(e)};
  if (e.event==='turn_end' && e.outcome==='failed') return {...base,role:'system',text:'This nanobot turn failed.',status:'failed'};
  if (['message','stream_end'].includes(e.event) && (e.text || e.media?.length))
    return {...base,role:'assistant',text:e.text||'Open nanobot to view this media.'};
  return null;
}
export async function history(link,{sessionKey:key,historyPage, page}) {
  if (page && !historyPage) return worldPage(page, h => history(link,{sessionKey:key,historyPage:h}));
  const row=await requireSession(link,key);
  const before=historyPage?.before;
  const reset={authoritative:true,messages:[],historyPage:{reset:true}};
  const limit=Math.min(400,Math.max(1,historyPage?.limit||400));
  const path='/api/sessions/'+encodeURIComponent(keyOf(key))+'/webui-thread?limit='+limit;
  const d=await link.read(path+(before?'&before='+encodeURIComponent(before.cursor):''));
  if (d?.sessionKey!==keyOf(key) || !Array.isArray(d.events) || !d.page ||
      d.events.some(e=>!e || (e.chat_id && e.chat_id!==key))) throw incompatible();
  const generation=d.page.history_generation;
  if (before && before.generation!==generation) return reset;
  const cursor=d.page.before_cursor;
  if (d.page.has_more_before && (!cursor || typeof cursor!=='string' || cursor===before?.cursor || !generation)) return reset;
  const rows=d.events.map(message).filter(Boolean);
  return {messages:rows,authoritative:true,session:{model:row.model,effort:null},
    running:row.running||!!d.active_turn_id,
    ...(historyPage?{historyPage:{next:d.page.has_more_before?{cursor,generation}:null}}:{})};
}

async function skills(link) {
  const d=await link.read('/api/webui/skills');
  if (!Array.isArray(d?.skills)) throw incompatible();
  return d.skills.filter(s=>typeof s?.name==='string'&&s.name).map(s=>({
    name:text(s.name),description:text(s.description,500),source:text(s.source,40),
    enabled:s.enabled===true,available:s.available===true,
    toggle:/^[a-zA-Z0-9][\w.-]{0,127}$/.test(s.name) && typeof s.enabled==='boolean',
  }));
}
export async function menu(link,method,params={}) {
  switch(method) {
    case 'settings.read': case 'settings.update': case 'jobs.list': case 'jobs.toggle':
    case 'integrations.list': case 'mcp.reconnect': return settingsMenu(link,method,params);
    case 'overview': {
      const [data,chats]=await Promise.all([link.read('/api/settings'),sessions(link)]);
      const models=publicPresets(data);
      return {version:link.version,clientId:link.config.clientId,agentName:link.label,
        model:models.find(p=>p.active)?.model||link.model,models,streaming:link.sawStream||null,
        uploads:uploadsEnabled(link),limits:ingress(link.limits),
        ...(link.config.access==='full'?{settings:publicSettings(data,models)}:{}),
        sessionCount:chats.filter(s=>!s.archived).length};
    }
    case 'sessions': return {sessions:await sessions(link,true)};
    case 'pairing.list': return pairingList(link);
    case 'pairing.resolve': return pairingResolve(link,params);
    case 'recovery.continue': case 'recovery.dismiss': return recover(link,method,params);
    case 'sessions.restore': return archive(link,params.key,false);
    case 'skills': return {skills:await skills(link)};
    case 'skill.toggle': {
      full(link);
      const {name,enabled}=params;
      const prior=(await skills(link)).find(s=>s.name===name && s.toggle);
      if (!prior || typeof enabled!=='boolean') throw fail('bad_request','Choose a listed skill.');
      if (prior.enabled!==enabled) await link.mutate('skill.update',{name,enabled});
      if (!(await skills(link)).some(s=>s.name===name && s.enabled===enabled)) throw fail('conflict','nanobot did not confirm this skill change.');
      return {ok:true};
    }
    default: throw fail('unsupported','This action is not available in the nanobot menu.');
  }
}
