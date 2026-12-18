// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { BUILTIN_MANIFESTS } from '../manifest.js';
import { taskMethods } from './tasks.js';
import { uploadsEnabled } from './files.js';
import { NanoLink } from './link.js';
import { fail, safeError } from './transport.js';
import { sessions, catalog, history, openSession, patchSession, archive, deleteSession, menu } from './sessions.js';

const manifest=BUILTIN_MANIFESTS.find(m=>m.id==='nanobot');
const defaults=Object.fromEntries(manifest.fields.filter(f=>f.default!==undefined).map(f=>[f.key,f.default]));
const links=new Map();
let host={emit(){}};
function close(id) {
  const l=links.get(String(id));
  links.delete(String(id));
  l?.stop();
  return {ok:true};
}
function link(p) {
  if (!p.connectionId) throw fail('bad_request','Which nanobot connection?');
  const id=String(p.connectionId);
  const options={connectionId:id,config:{...defaults,...p.config},label:p.label||'nanobot',
    secret:p.secrets?.secret,allowPrivate:p.allowPrivate===true,emit:e=>host.emit(e)};
  const old=links.get(id);
  if (old?.matches(options)) { if (p.label && !p.sessionKey) old.label=p.label; return old; }
  close(id);
  const l=new NanoLink(options);
  l.openSession=params=>openSession(l,params);
  links.set(id,l);
  l.start();
  return l;
}
const adapter={
  manifest,
  attach(h){host=h;},
  async shutdown(){for (const id of links.keys()) close(id);},
  async connect(p){return link(p).status;},
  async status(p){return links.get(String(p.connectionId))?.status||{state:'offline'};},
  async disconnect(p){return close(p.connectionId);},
  async forget(p){return close(p.connectionId);},
  async test(p){
    try {
      const l=link(p);
      if (['offline','error'].includes(l.status.state)) l.start();
      await l.ready();
      await sessions(l);
      return {ok:true,...l.status};
    } catch(err) {
      const e=safeError(err);
      return {ok:false,state:'error',code:e.code,error:e.message};
    }
  },
  async refresh(p){return adapter.test(p);},
  async agents(p){
    const l=await link(p).ready();
    return {defaultId:'main',agents:[{id:'main',name:l.label,emoji:'🐈',role:'nanobot assistant',
      ext:{tasks:l.caps.includes('webui.subagents.v1'),attachments:uploadsEnabled(l)}}]};
  },
  async discover(p){
    const {agents}=await adapter.agents(p);
    return {ok:true,agents:agents.map(a=>({nativeId:a.id,name:a.name}))};
  },
  async menu(p){return menu(await link(p).ready(),p.method,p.params);},
};
const ops={
  ...taskMethods,
  run:(l,p)=>l.chat.run(p),stop:(l,p)=>l.chat.stop(p),history,patchSession,
  archive:(l,p)=>archive(l,p.sessionKey,true),deleteSession:(l,p)=>deleteSession(l,p.sessionKey),
  async sessions(l,p){
    const rows=(await sessions(l)).filter(s=>!s.archived && (!p.sessionKey||s.key===p.sessionKey));
    return {sessions:rows.slice(0,Math.min(200,p.limit||200))};
  },
  async models(l){
    const all=await catalog(l);
    return {default:all.find(m=>m.active)?.id||null,models:all.map(m=>({id:m.id,label:m.label+' · '+m.model}))};
  },
};
for (const [op,fn] of Object.entries(ops)) adapter[op]=async p=>{
  if (p.agentKey && p.agentKey!=='main') throw fail('not_found','This nanobot desk does not exist.');
  return fn(await link(p).ready(),p);
};
export default adapter;
