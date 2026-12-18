// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Native Paperclip run projections only. No snippets, command text, tool arguments, status
// messages, raw logs or issue titles on the office bus, including for background work.
import {watch,detach,showDraft} from './conversation.js';
import {randomUUID} from 'node:crypto';
import {fail,incompatible} from '../remote.js';

export const uuid=x=>typeof x==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const active = run => ['queued','scheduled_retry','running'].includes(run.status);
const stale = () => fail('stale','Could not verify one active Paperclip run for this request. Check Runs before trying again.');
const stages = new Set(['getting_ready','starting_environment','preparing_workspace','restoring_session','connecting_tools','starting_agent']);
const phases = new Set(['waiting_for_provider','reconnecting','retry_scheduled','finishing','recovery_needed','waiting_for_access','waiting_for_answer','queued']);
const states = new Set(['queued','scheduled_retry','running','succeeded','interrupted','failed','cancelled','timed_out']);
const display = s => s[0].toUpperCase()+s.slice(1).replaceAll('_',' ');
function phase(run) {
  const state=run.execution?.phase;
  if (!active(run)) return display(run.status);
  if (phases.has(state)) return display(state);
  if (stages.has(run.startupStage)) return display(run.startupStage);
  if (run.status!=='running') return display(run.status);
  if (run.currentToolName) {
    const name=String(run.currentToolName).toLowerCase();
    if (/^(bash|exec|shell|terminal|run_command)$/.test(name)) return 'Running a command';
    if (/^(write|edit|multiedit|write_file|apply_patch)$/.test(name)) return 'Editing files';
    if (/^(read|read_file|grep|glob)$/.test(name)) return 'Reading files';
    if (/^(websearch|webfetch|web_search|browser)$/.test(name)) return 'Browsing the web';
    if (/^(task|agent|spawn_agent)$/.test(name)) return 'Delegating work';
    return 'Using a tool';
  }
  return 'Working';
}
function verified(l,agentId,run,id) {
  if (!uuid(id) || run?.id!==id || run.companyId!==l.config.companyId || run.agentId!==agentId ||
      run.redacted || !states.has(run.status)) throw incompatible();
  return run;
}
export async function monitor(l) {
  const rows=await l.request('/companies/'+l.config.companyId+'/live-runs?limit=50',{timeoutMs:6500});
  if (!Array.isArray(rows)) throw incompatible();
  const agents=new Map();
  for (const r of rows) {
    if (!l.allowed.has(r?.agentId) || r.redacted) continue;
    verified(l,r.agentId,r,r.id);
    const local=l.chat?.current?.get(r.agentId)?.issue?.id;
    if (local && (r.issueId===local || r.contextSnapshot?.issueId===local)) continue;
    if (active(r) && !agents.has(r.agentId)) agents.set(r.agentId,phase(r));
  }
  return [...agents].map(([agentKey,task])=>({agentKey,task}));
}
export async function listRuns(l,agentId) {
  const rows=await l.request('/companies/'+l.config.companyId+'/heartbeat-runs?agentId='+agentId+'&limit=25&summary=true');
  if (!Array.isArray(rows)) throw incompatible();
  return {runs:rows.slice(0,25).filter(r=>!r?.redacted).map(r=>{
    verified(l,agentId,r,r?.id);
    return {id:r.id,status:r.status,phase:phase(r),canStop:active(r) && r.execution?.canStop!==false,
      createdAt:Date.parse(r.createdAt)||0};
  })};
}
async function get(l,agentId,id) {
  if (!uuid(id)) throw stale();
  return verified(l,agentId,await l.request('/heartbeat-runs/'+id,{timeoutMs:4000}),id);
}
export function matches(run,r) {
  const ctx=run.contextSnapshot;
  return !run.redacted && (ctx?.conversationSessionGeneration==null || r.issue.conversationSessionGeneration==null ||
      ctx.conversationSessionGeneration===r.issue.conversationSessionGeneration) &&
    ctx?.issueId===r.issue.id && (!run.issueId || run.issueId===r.issue.id) &&
    (ctx.wakeCommentId??ctx.commentId)===r.receipt && (!ctx.commentId || ctx.commentId===r.receipt) &&
    (ctx.wakeCommentIds==null || (Array.isArray(ctx.wakeCommentIds) && ctx.wakeCommentIds.length>0 && ctx.wakeCommentIds.every(id=>id===r.receipt)));
}
async function locate(l,r,includeTerminal=false) {
  const rows=await l.request('/issues/'+r.issue.id+'/live-runs',{timeoutMs:3500});
  if (!Array.isArray(rows)) throw incompatible();
  const candidates=rows.filter(x=>x?.agentId===r.agentId && active(x));
  let id;
  if (candidates.length===1) id=candidates[0].id;
  else if (includeTerminal && !rows.length && !(r.nextExecution>Date.now())) {
    // A short-lived failed run may never appear in live-runs. Execution is a
    // pointer, not proof: fetch the exact run and verify the same wake comment.
    r.nextExecution=Date.now()+5000;
    let latest;
    try { latest=await l.request('/issues/'+r.issue.id+'/execution',{timeoutMs:3500}); }
    catch { r.nextExecution=Date.now()+60000; throw stale(); }
    if (!latest || latest.agentId!==r.agentId || latest.recoveryAction) throw stale();
    id=latest.runId;
  } else throw stale();
  const run=await get(l,r.agentId,id);
  if (!matches(run,r)) throw stale();
  return run;
}
// The normal final answer path is authoritative. Missing telemetry permissions or
// latency must not delay it; at most one optional progress read is outstanding.
export async function progress(chat,r) {
  if (r.reading || r.ended || r.nextCheck>Date.now()) return;
  r.reading=true;
  try {
    const run=r.remote ? await get(chat.link,r.agentId,r.remote) : await locate(chat.link,r,true);
    if (r.ended || r.finishing) return;
    if (!matches(run,r)) {
      if (r.stream) { detach(chat,r); showDraft(chat,r,''); }
      return;
    }
    r.remote=run.id;
    if (!active(run)) {
      if (run.execution?.successorRunId || run.execution?.phase==='retry_scheduled') {
        detach(chat,r); showDraft(chat,r,''); r.boardPreview=false; r.remote=null; return;
      }
      if (run.status==='cancelled') { chat.end(r,{status:'stopped'}); return; }
      if (run.status!=='succeeded')
        chat.end(r,{status:'error',error:'Paperclip run '+run.status.replaceAll('_',' ')+'. Check Runs before resending.'});
      r.remote=null;
      return;
    }
    r.verifiedAt=Date.now();
    watch(chat,r,run);
    const task=phase(run);
    if (r.task!==task) chat.emit(r,{type:'run.status',phase:task});
    r.task=task;
  } catch (err) {
    r.nextCheck=Date.now()+([401,403,404,429].includes(err.status)?60000:4000);
  } finally { r.reading=false; }
}

export async function verifyRequest(chat,r,id) {
  const {link:l}=chat;
  const [run,thread,me,comments]=await Promise.all([
    locate(l,r),chat.thread(r.agentId,r.issue.id),chat.api('/cli-auth/me',{timeoutMs:4000}),
    chat.comments(r.issue,'after='+r.receipt+'&order=asc&limit=100'),
  ]);
  if (run.id!==id || run.status!=='running' || run.runtimeMode!=='native' ||
      thread.conversationSessionGeneration!==r.issue.conversationSessionGeneration ||
      me?.source!=='board_key' || me.userId!==l.userId || me.keyId!==l.operatorKeyId ||
      me.isInstanceAdmin!==true || comments.length>=100 || comments.some(c=>c.authorType==='user')) throw stale();
}

async function cancel(l,run) {
  if (!active(run) || run.execution?.canStop===false) throw stale();
  const path='/heartbeat-runs/'+run.id;
  const result=await l.request(path+'/cancel',{method:'POST',body:{cancellationRequestId:randomUUID()},timeoutMs:6000});
  verified(l,run.agentId,result,run.id);
  const readback=await get(l,run.agentId,run.id);
  if (readback.status!=='cancelled') throw fail('unconfirmed','Stop not confirmed. Check Runs in Paperclip before trying again.');
  return {ok:true,aborted:true};
}
export async function cancelSelected(l,agentId,id) {
  return cancel(l,await get(l,agentId,id));
}
export async function stop(chat,{runId,agentKey}) {
  const r=[...chat.current.values()].find(x=>x.started && !x.ended && x.base.runId===runId);
  if (!r || r.finishing || r.stopping || (agentKey!==undefined && agentKey!==r.agentId) || !chat.link.allowed.has(r.agentId)) throw stale();
  r.stopping=true;
  try {
    const run=await locate(chat.link,r);
    const rows=await chat.comments(r.issue,'after='+r.receipt+'&order=asc&limit=100');
    if (rows.length>=100 || rows.some(c=>c.authorType==='user') || r.ended) throw stale();
    const result=await cancel(chat.link,run);
    chat.end(r,{status:'stopped'});
    return result;
  } finally { r.stopping=false; }
}
