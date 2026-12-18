// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { remoteAdapter, fail, incompatible } from '../remote.js';
import * as native from './native.js';
import { ZeroChat, validContext } from './chat.js';

function desk(method) {
  return (l,p)=>{
    if (p.agentKey && p.agentKey!=='main') throw fail('not_found','No such Agent Zero assistant.');
    return l.chat[method](p);
  };
}

export default remoteAdapter('agent-zero',{
  prefix:'/api',
  auth:key=>({'X-API-KEY':key}),
  monitor:native.monitor,
  validate({lifetime,profile,project,enhanced}) {
    if (enhanced != null && !['on','off'].includes(enhanced)) throw fail('bad_request','Select Agent Zero controls.');
    if (!Number.isInteger(Number(lifetime)) || lifetime<1 || lifetime>8760)
      throw fail('bad_request','Use a chat lifetime between 1 and 8760 whole hours.');
    for (const s of [profile,project]) if (s && (!/^[\p{L}\p{N}_ -][\p{L}\p{N}_. -]{0,127}$/u.test(s) || s.trim()!==s))
      throw fail('bad_request','Use a profile or project name, not a path.');
  },
  async probe(l) {
    // This authenticated validation error is specific to api_log_get. No real context is selected,
    // created, reset or deleted. Never probe using a message, even if the address looks familiar.
    await l.request('/api_log_get',{method:'POST',body:{},expectError:{status:400,message:'context_id is required'}});
    if (native.enhanced(l)) {
      await native.probe(l);
      return 'Enhanced API · live responses, Stop, profiles and model presets';
    }
    return 'External API authorized · one assistant';
  },
  create:l=>new ZeroChat(l),
  agents:l=>({defaultId:'main',agents:[{id:'main',name:l.label,emoji:'🅰️',role:'Agent Zero assistant'}]}),
  operations:{
    stop:desk('stop'),models:desk('models'),patchSession:desk('patchSession'),
    run:desk('run'),history:desk('history'),sessions:desk('sessions'),
    async menu(l,{method,params}) {
      if (method==='native.info') return native.nativeInfo(l);
      if (method==='context.list') return native.list(l);
      if (method==='context.details') return native.details(l,params?.id);
      if (method==='context.project') return native.project(l,params);
      if (method==='context.skills') return native.skills(l,params?.id);
      if (method==='context.skill') return native.toggle(l,params);
      if (method==='context.profile') return native.profile(l,params);
      if (method!=='context.inspect') throw fail('unsupported','Unknown Agent Zero operation.');
      const id=params?.id;
      if (!validContext(id)) throw fail('bad_request','Enter the exact Agent Zero context ID.');
      if (native.enhanced(l)) await native.details(l,id); // user contexts only, including direct lookups
      const log=await l.chat.log(id,25);
      if (!Number.isSafeInteger(log.total_items) || log.total_items<log.items.length) throw incompatible();
      const headings={user:'User message',response:'Agent reply',tool:'Tool activity',info:'Update',warning:'Warning',error:'Error'};
      const items=log.items.slice(-25).map(x=>{
        const type=typeof x?.type==='string' && Object.hasOwn(headings,x.type)?x.type:'other';
        return {type,heading:headings[type]||'Activity',timestamp:Number.isFinite(x?.timestamp)?x.timestamp:null};
      });
      return {id,total:log.total_items,active:log.progress_active,returned:items.length,items};
    },
  },
});
