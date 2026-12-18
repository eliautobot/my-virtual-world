// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// nanobot tasks are scoped to one WebUI conversation. No channel or global queries.
import { fail, incompatible } from './transport.js';
import { requireSession, message } from './sessions.js';

const states = new Map(Object.entries({
  queued:'queued', running:'running', stopping:'running', done:'completed',
  error:'failed', incomplete:'failed', interrupted:'failed', cancelled:'cancelled',
}));
const live = t => ['queued','running'].includes(states.get(t.state));
const valid = t => typeof t?.task_id === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(t.task_id)
  && states.has(t.state) && Number.isSafeInteger(t.revision) && t.revision >= 0;
const missing = () => fail('not_found','This task was not found in the selected chat.');
const available = l => l.config.access === 'full' && l.caps?.includes('webui.subagents.v1');
const canRead = l => l.caps?.includes('webui.subagents.history.v1');
const path = key => '/api/sessions/'+encodeURIComponent('websocket:'+key)+'/subagents';

// Keep revision numbers and counts only. Broadcast neither task text nor IDs to Office Life.
export class Helpers {
  constructor(link) {
    this.link = link;
    this.rows = new Map();
    this.size = 0;
  }
  update(key, tasks) {
    if (!available(this.link) || !/^[\w:-]{1,64}$/.test(key)) return;
    for (const t of tasks) {
      if (!valid(t)) continue;
      const id = key+'|'+t.task_id, seen = this.rows.get(id);
      if (seen && (seen.revision >= t.revision || !seen.active)) continue;
      const active = live(t);
      this.size += Number(active) - Number(!!seen?.active);
      this.rows.delete(id);
      this.rows.set(id,{revision:t.revision,active});
      if (this.rows.size > 2048) {
        const first = this.rows.keys().next().value;
        if (this.rows.get(first).active) this.size--;
        this.rows.delete(first);
      }
    }
    this.notify();
  }
  clear() { this.rows.clear(); this.size=0; this.notify(); }
  notify() {
    if ((this.last || 0) === this.size) return;
    this.last=this.size;
    this.link.emit({type:'agent.helpers',kind:'nanobot',connectionId:this.link.connectionId,agentKey:'main',children:this.size});
  }
}
const ms = v => Number.isFinite(v) && v>0 ? Math.round(v*1000) : undefined;
function project(l,t,details=false) {
  return {
    id:t.task_id, runtime:'subagent', status:states.get(t.state), here:true, hasTranscript:!!canRead(l),
    title:typeof t.label==='string' ? t.label.slice(0,300) : 'Subagent',
    createdAt:ms(t.created_at), endedAt:ms(t.completed_at),
    progressSummary:t.state==='stopping' ? 'Stopping' : live(t) && Number.isInteger(t.iteration) ? 'Step '+t.iteration : '',
    terminalSummary:live(t) ? '' : (t.partial ? 'Partial · ' : '')+t.state,
    ...(details ? {prompt:t.task_description, result:t.result} : {}),
  };
}
async function list(l,p) {
  if (!available(l) || p.scope==='agent') throw fail('forbidden','Subagents require a supported gateway, management access and a selected chat.');
  const k=p.sessionKey;
  await requireSession(l,k);
  const data=await l.read(path(k));
  if (!Array.isArray(data?.tasks) || !data.tasks.every(valid) ||
      new Set(data.tasks.map(t=>t.task_id)).size!==data.tasks.length) throw incompatible();
  l.helpers?.update(k,data.tasks);
  return data.tasks;
}
async function find(l,p) {
  const t=(await list(l,p)).find(t=>t.task_id===p.taskId);
  if (!t) throw missing();
  return t;
}
export const taskMethods = {
  async tasks(l,p) {
    const rows=(await list(l,p)).sort((a,b)=>b.created_at-a.created_at);
    return {active:rows.filter(live).map(t=>project(l,t)), recent:rows.filter(t=>!live(t)).map(t=>project(l,t))};
  },
  async task(l,p) { return {task:project(l,await find(l,p),true)}; },
  async taskHistory(l,p) {
    const t=await find(l,p);
    if (!canRead(l)) return {messages:[]};
    const d=await l.read(path(p.sessionKey)+'/'+encodeURIComponent(t.task_id)+'/webui-thread');
    if (d?.sessionKey!=='subagent:'+t.task_id || !Array.isArray(d.events) ||
        d.events.some(e=>!e || (e.chat_id && e.chat_id!==t.task_id))) throw incompatible();
    const rows=d.events.map(message).filter(Boolean);
    // The WebUI endpoint returns a complete child thread. Page backwards like the MVW dock.
    const end=p.cursor ? rows.findIndex(e=>e.id===p.cursor) : rows.length;
    if (end<0) throw missing();
    const start=Math.max(0,end-200);
    return {messages:rows.slice(start,end), ...(start && rows[start].id ? {nextCursor:rows[start].id} : {})};
  },
  async cancelTask(l,p) {
    let t=await find(l,p);
    if (live(t) && t.state!=='stopping') {
      const result=await l.mutate('subagent.cancel',{session_key:'websocket:'+p.sessionKey,task_id:t.task_id});
      if (result?.task_id!==t.task_id) throw incompatible();
      t=await find(l,p);
    }
    const cancelled=t.state==='cancelled';
    return {cancelled,task:project(l,t),...(!cancelled ? {reason:live(t)?'Stop is not yet confirmed. Refresh the task.':'The task already ended.'}:{})};
  },
};
