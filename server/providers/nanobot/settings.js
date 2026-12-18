// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// The upstream settings payload includes paths, key hints and HTTP request overrides.
// Neither it nor a mutation result can go back to the browser as-is.
import {createHash} from 'node:crypto';
import {fail,incompatible} from './transport.js';
const bad=()=>fail('bad_request','Check the selected nanobot setting and value.');
const stale=()=>fail('conflict','nanobot settings changed. Refresh before saving.');
const unknown=()=>fail('unconfirmed','Could not verify that change. Refresh nanobot before trying again.');
const rev=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
const text=v=>typeof v==='string' && v.length<=200 && !/[\x00-\x1f\x7f]/.test(v)?v:'';
const list=v=>Array.isArray(v)?v:[];
const number=(label,min,max,step=1)=>({label,type:'number',min,max,step});
const string=(label,options)=>({label,type:options?'select':'text',...(options?{options}:{})});
const toggle=label=>({label,type:'boolean'});
const runtime={
  'agents.defaults.timezone_mode':string('Time zone mode',['auto','manual']),
  'agents.defaults.timezone':string('Time zone (IANA)'),
  'agents.defaults.session_ttl_minutes':number('Compact after idle minutes · 0 disables',0,525600),
  'agents.defaults.max_tool_iterations':number('Tool iterations per turn',1,100000),
  'agents.defaults.max_concurrent_subagents':number('Concurrent subagents',1,1000),
  'agents.defaults.max_tool_result_chars':number('Tool result characters',1,10000000),
  'agents.defaults.tool_hint_max_length':number('Tool hint characters',20,500),
  'agents.defaults.provider_retry_mode':string('Provider retries',['standard','persistent']),
  'agents.defaults.dream.enabled':toggle('Dream memory consolidation'),
  'tools.max_session_messages_per_minute':number('Messages per minute per chat',1,100000),
  'tools.exec.timeout':number('Command timeout · seconds',1,86400),
  'tools.cli_apps.run_timeout':number('CLI app timeout · seconds',1,86400),
  'tools.cli_apps.catalog_ttl_seconds':number('App catalog cache · seconds',0,604800),
};
const generation={
  model:string('Model ID'),max_tokens:number('Max output tokens',1,10000000),
  context_window_tokens:number('Context tokens',1,10000000),
  temperature:number('Temperature',0,2,0.01),supports_images:toggle('Image input'),
};
const names=rows=>list(rows).filter(p=>p?.configured===true && text(p.name)).map(p=>p.name);
function fieldOK(f,v){
  if (f.type==='boolean') return typeof v==='boolean';
  if (f.type==='number') return Number.isFinite(v) && v>=f.min && v<=f.max && (f.step!==1 || Number.isInteger(v));
  if (typeof v!=='string' || text(v)!==v || v.trim()!==v) return false;
  if (f.options) return f.options.includes(v);
  return !!v && !/[\x00-\x1f${}]/.test(v);
}
function section(key,label,schema,data,detail=''){
  const fields=[];
  for (const [id,spec] of Object.entries(schema)) {
    const value=data?.[id];
    if (fieldOK(spec,value)) fields.push({id,...spec,value});
  }
  return {key,label,fields,detail,revision:rev([key,fields,detail])};
}
function provider(data) {
  return string('Provider',[...new Set([text(data?.provider),...names(data?.providers)].filter(Boolean))]);
}
export function settingsView(d) {
  if (!Array.isArray(d?.model_presets) || !d.runtime_config) throw incompatible();
  const presets=d.model_presets.filter(p=>p && text(p.name) && p.name!=='default' && !p.is_default);
  const configured=names(d.providers);
  const order=list(d.model_call_order);
  const options=presets.map(p=>p.name);
  const sections=[section('runtime','Runtime',runtime,d.runtime_config)];
  if (d.model_call_order_editable && order.length && new Set(order).size===order.length && order.every(n=>options.includes(n))) {
    const fields=[{id:'order',label:'Primary, then fallbacks',type:'order',options,value:order}];
    sections.push({key:'order',label:'Model fallback order',fields,revision:rev(fields)});
  }
  for (const p of presets) {
    const efforts=list(p.reasoning_effort_values).filter(x=>typeof x==='string' && x===text(x));
    const extra=efforts.length?{reasoning_effort:string('Reasoning effort',efforts)}:{};
    sections.push(section('model:'+p.name,p.name,{...generation,...extra},
      {...p,reasoning_effort:p.reasoning_effort??''},text(p.resolved_provider)||text(p.provider)));
  }
  if (configured.length) {
    const fields=[{id:'name',...string('Preset name'),value:''},{id:'provider',...string('Provider',configured),value:configured[0]},
      {id:'model',...string('Model ID'),value:''}];
    sections.push({key:'create',label:'New model preset',fields,revision:rev([options,configured])});
  }
  sections.push(section('search','Web search',{max_results:number('Results per search',1,10),timeout:number('Timeout · seconds',1,120)},
    d.web_search,text(d.web_search?.provider)));
  sections.push(section('image','Image generation',{enabled:toggle('Enabled'),provider:provider(d.image_generation),
    model:string('Image model'),default_aspect_ratio:string('Aspect ratio',['1:1','3:4','9:16','4:3','16:9','3:2','2:3','21:9']),
    default_image_size:string('Image size'),max_images_per_turn:number('Images per turn',1,8)},d.image_generation));
  sections.push(section('audio','Transcription',{enabled:toggle('Enabled'),provider:provider(d.transcription),
    model:string('Speech model'),language:string('Language code'),max_duration_sec:number('Max duration · seconds',1,600),
    max_upload_mb:number('Max upload · MB',1,100)},d.transcription));
  return {sections:sections.filter(s=>s.fields.length),restart:d.requires_restart===true,
    providers:list(d.providers).filter(p=>text(p?.name)).map(p=>({name:p.name,label:text(p.label),configured:p.configured===true}))};
}
async function update(l,p) {
  const before=settingsView(await l.read('/api/settings'));
  const s=before.sections.find(x=>x.key===p.key);
  if (!s || s.revision!==p.revision) throw stale();
  if (!p.values || typeof p.values!=='object' || Array.isArray(p.values)) throw bad();
  const changes=Object.entries(p.values);
  if (!changes.length) throw bad();
  for (const [key,v] of changes) {
    const f=s.fields.find(x=>x.id===key);
    if (!f) throw bad();
    if (f.type==='order') {
      if (!Array.isArray(v)|| !v.length || new Set(v).size!==v.length || !v.every(n=>f.options.includes(n))) throw bad();
    } else if (!fieldOK(f,v)) throw bad();
  }
  const values=Object.fromEntries(changes);
  let action, payload=values;
  if (s.key==='runtime') { action='runtime_config'; payload={values}; }
  else if (s.key==='order') action='model_call_order';
  else if (s.key==='create') {
    if (!values.name||!values.model||!values.provider||values.name==='default'||before.sections.some(x=>x.key==='model:'+values.name)) throw bad();
    action='model_configuration';
  } else if (s.key.startsWith('model:')) { action='model_configuration'; payload={name:s.key.slice(6),...values}; }
  else if (s.key==='search' && s.detail) { action='web_search'; payload={provider:s.detail,...values}; }
  else if (s.key==='image') action='image_generation';
  else if (s.key==='audio') action='transcription';
  else throw bad();
  const result=await l.mutate('settings.'+action+(s.key==='create'?'.create':'.update'),payload);
  try {
    const raw=await l.read('/api/settings');
    if (s.key==='create') {
      if (!raw.model_presets.some(x=>x.name===values.name && x.provider===values.provider && x.model===values.model)) throw unknown();
    } else {
      const after=settingsView(raw).sections.find(x=>x.key===s.key);
      if (!after || changes.some(([k,v])=>JSON.stringify(after.fields.find(f=>f.id===k)?.value)!==JSON.stringify(v))) throw unknown();
    }
    return {ok:true,restart:raw.requires_restart===true || result?.requires_restart===true};
  } catch { throw unknown(); }
}
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
async function jobs(l) {
  const d=await l.read('/api/webui/automations');
  if (!Array.isArray(d?.jobs)) throw incompatible();
  return d.jobs.filter(j=>text(j?.id)).map(j=>({
    id:j.id,name:text(j.name)||'Automation',enabled:j.enabled===true,locked:j.protected!==false || typeof j.enabled!=='boolean',
    schedule:text(j.schedule?.expr)||text(j.schedule?.kind),next:count(j.state?.next_run_at_ms),last:count(j.state?.last_run_at_ms),
    revision:rev([j.id,j.updated_at_ms,j.enabled,j.name,j.schedule,j.payload]),
  }));
}
async function integrations(l) {
  const [m,c,u]=await Promise.allSettled(['mcp-presets','nanobot-features','usage'].map(path=>l.read('/api/settings/'+path)));
  const rows=(data,key)=>Array.isArray(data?.[key])?data[key].filter(x=>text(x?.name)).map(x=>({
    name:x.name,label:text(x.display_name)||x.name,category:text(x.type)||text(x.category),status:text(x.status),
    configured:x.configured===true,installed:x.installed===true,enabled:x.enabled===true,available:x.available===true,
  })):null;
  return {mcp:rows(m.value,'presets'),channels:rows(c.value,'features'),
    usage:u.value?{total:count(u.value.total_tokens),month:count(u.value.total_tokens_30d),cached:count(u.value.cache_read_tokens_30d)}:null};
}
export async function settingsMenu(l,method,p={}) {
  if (l.config.access!=='full') throw fail('forbidden','Choose Chat and management on this connection first.');
  if (method==='settings.read') return settingsView(await l.read('/api/settings'));
  if (method==='integrations.list') return integrations(l);
  if (method==='jobs.list') return {jobs:await jobs(l)};
  if (l.writing) throw fail('busy','Wait for the previous change.');
  l.writing=true;
  try {
    if (method==='settings.update') return await update(l,p);
    if (method==='jobs.toggle') {
      const j=(await jobs(l)).find(x=>x.id===p.id);
      if (!j || j.locked || j.revision!==p.revision || typeof p.enabled!=='boolean' || p.enabled===j.enabled) throw stale();
      await l.mutate(p.enabled?'automation.enable':'automation.disable',{id:j.id});
      if (!(await jobs(l)).some(x=>x.id===j.id && x.enabled===p.enabled)) throw unknown();
      return {ok:true};
    }
    if (method==='mcp.reconnect') {
      const row=(await integrations(l)).mcp?.find(x=>x.name===p.name && x.installed && x.configured);
      if (!row) throw stale();
      const r=await l.mutate('settings.mcp.reconnect',{name:row.name});
      if (r?.last_action?.ok!==true) throw unknown();
      return {ok:true,restart:r.requires_restart===true};
    }
    throw bad();
  } finally { l.writing=false; }
}
