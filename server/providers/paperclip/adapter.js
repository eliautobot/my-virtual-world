// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Paperclip Agent Chat uses the operator's board identity, not an agent run or the board's AI helper.
import {remoteAdapter,fail,incompatible} from '../remote.js';
import {monitor,stop} from './activity.js';
import {manage} from './manage.js';
import {PaperChat} from './chat.js';

const uuid=id=>typeof id==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id);
const text=(v,n=120)=>typeof v==='string'?v.trim().slice(0,n):'';
const absent=()=>fail('not_found','No such Paperclip agent on this connection.');

async function team(l) {
  const {companyId,agentId}=l.config;
  const rows=await l.request('/companies/'+companyId+'/agents');
  if (!Array.isArray(rows)) throw incompatible();
  const seen=new Set(),agents=[];
  for (const row of rows) {
    if (!uuid(row?.id) || !text(row.name) || row.companyId!==companyId || !text(row.status) || seen.has(row.id))
      throw incompatible();
    seen.add(row.id);
    if ((agentId && agentId!==row.id) || ['terminated','rejected','terminating','cleaning_up','deleting'].includes(row.lifecycleState) ||
        row.status==='terminated') continue;
    // Never send adapter/runtime configuration, secrets, budgets or prompt text to the browser.
    agents.push({id:row.id,name:text(row.name),title:text(row.title),role:text(row.role,60),
      adapterType:text(row.adapterType,60),reportsTo:uuid(row.reportsTo)?row.reportsTo:null,
      status:text(row.status,40),lifecycleState:text(row.lifecycleState,40),
      held:Array.isArray(row.lifecycleHolds) && row.lifecycleHolds.length>0});
  }
  if (agentId && !agents.length) throw absent();
  if (agents.length>500) throw fail('too_large','Select one agent ID for a team of more than 500 agents.');
  l.allowed=new Set(agents.map(a=>a.id));
  for (const a of agents) if (!l.allowed.has(a.reportsTo)) a.reportsTo=null;
  return {companyId,agents};
}

function check(l,id) {
  if (!uuid(id) || !l.allowed.has(id)) throw absent();
}
function operation(method) {
  return async(l,p)=>{
    check(l,p.agentKey);
    if (method==='run') {
      const list=await team(l);
      const a=list.agents.find(a=>a.id===p.agentKey);
      if (!a) throw absent();
      if (a.held || (a.lifecycleState && a.lifecycleState!=='ready') ||
          ['paused','pending_approval','terminated','disabled'].includes(a.status))
        throw fail('unavailable','This agent cannot work right now. Check its status in Paperclip before sending.');
    }
    return l.chat[method](p);
  };
}

export default remoteAdapter('paperclip',{
  prefix:'/api',auth:key=>({Authorization:'Bearer '+key}),
  validate({companyId,agentId}) {
    if (!uuid(companyId) || (agentId && !uuid(agentId)))
      throw fail('bad_request','Use the lowercase company UUID and, optionally, an agent UUID from Paperclip.');
  },
  async probe(l) {
    const me=await l.request('/cli-auth/me');
    if (me?.source!=='board_key' || !text(me.keyId) || !text(me.userId) || !Array.isArray(me.companyIds))
      throw fail('unauthorized','A verified Paperclip board key is required. Agent tokens and implicit local sign-in cannot be used.');
    if ((!me.companyIds.includes(l.config.companyId) && me.isInstanceAdmin!==true) || (l.userId && l.userId!==me.userId))
      throw fail('forbidden','The board identity does not have access to this company.');
    l.userId=me.userId;
    l.canResolve=me.isInstanceAdmin===true;
    l.operatorKeyId=me.keyId;
    const {companyId,agents}=await team(l);
    const chats=await l.request('/companies/'+companyId+'/chats');
    if (!Array.isArray(chats) || chats.some(c=>c?.companyId!==companyId || c.conversationUserId!==l.userId))
      throw incompatible();
    return agents.length?'Board authenticated · Agent Chat available':'Board authenticated · no agents available yet';
  },
  create:l=>new PaperChat(l),
  monitor,
  async agents(l) {
    const {agents}=await team(l);
    return {agents:agents.map(a=>({id:a.id,name:a.name,emoji:'📎',role:a.title||a.role||'Paperclip agent'})),defaultId:agents[0]?.id};
  },
  operations:{
    stop:(l,p)=>stop(l.chat,p),approve:operation('approve'),
    sessions:operation('sessions'),history:operation('history'),run:operation('run'),
    async menu(l,{method,params}) {
      if (method==='team.list') return team(l);
      if (method!=='chat.inspect') {
        if (!['agents.create','agents.options'].includes(method)) check(l,params?.agentId);
        return manage(l,method,params||{});
      }
      check(l,params?.agentId);
      const {sessions}=await l.chat.sessions({agentKey:params.agentId});
      return {session:sessions[0]||null};
    },
  },
});
