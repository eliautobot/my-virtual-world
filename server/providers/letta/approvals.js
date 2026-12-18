// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Letta v1: decisions target a stored message and all of its call IDs, never
// streamed fragments. Assistant prose and transport acknowledgements are not receipts.
import {createHash,randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {fail} from '../remote.js';
import {getConversation} from './sessions.js';

const conflict=()=>fail('conflict','That Letta request changed, is being handled or was already submitted. Refresh and check Letta.');
const unsure=()=>fail('unconfirmed','No matching decision receipt from Letta. Check the conversation before acting again.');
const sensitive=/password|api[_-]?key|secret|token|authorization|bearer\s|private.key|credential|cookie|(?:sk|ghp|xox[bp])[-_][a-z0-9_-]{12,}|:\/\/[^\s/"@]+:[^\s/"@]+@|[\u202a-\u202e\u2066-\u2069\u200b-\u200f]/i;
const belongs=(m,id,key)=>m && !m.is_err && (m.agent_id==null || m.agent_id===id) &&
  (m.conversation_id==null || m.conversation_id===key);
const validId=x=>typeof x==='string' && /^message-[\w-]{1,128}$/.test(x);

function readRequest(msg,id,key) {
  if (!belongs(msg,id,key) || msg.message_type!=='approval_request_message' || !validId(msg.id) ||
      (msg.run_id!=null && (typeof msg.run_id!=='string' || !/^run-[\w-]{1,128}$/.test(msg.run_id))) ||
      (msg.tool_calls!=null && !Array.isArray(msg.tool_calls))) return null;
  const fields=msg.tool_calls??[msg.tool_call];
  if (msg.tool_call && !fields.some(f=>f?.tool_call_id===msg.tool_call.tool_call_id &&
      f?.name===msg.tool_call.name && f?.arguments===msg.tool_call.arguments)) return null;
  if (!fields.length || fields.length>8) return null;
  const calls=[],seen=new Set();
  for (const f of fields) {
    if (typeof f?.name!=='string' || !/^[\w.:-]{1,100}$/.test(f.name) || typeof f.tool_call_id!=='string' ||
        !/^[\w.:-]{1,150}$/.test(f.tool_call_id) || seen.has(f.tool_call_id) || typeof f.arguments!=='string' ||
        f.arguments.length>3500 || !f.arguments.isWellFormed()) return null;
    try {
      const args=JSON.parse(f.arguments);
      if (!args || typeof args!=='object' || Array.isArray(args) || sensitive.test(JSON.stringify(args))) return null;
      // Check escaped labels too, including duplicate keys discarded by JSON.parse.
      for (const [token] of f.arguments.matchAll(/"(?:[^"\\]|\\.)*"/gs))
        if (sensitive.test(JSON.parse(token))) return null;
    } catch { return null; }
    seen.add(f.tool_call_id);
    calls.push({tool_call_id:f.tool_call_id,name:f.name,arguments:f.arguments});
  }
  const command=calls.map(c=>c.name+'('+c.arguments+')').join('\n');
  if (command.length>3500 || sensitive.test(command)) return null;
  const runId=msg.run_id??null, requestId=msg.id;
  const revision=createHash('sha256').update(JSON.stringify([id,key,requestId,runId,calls])).digest('hex');
  return {requestId,runId,calls,command,revision};
}
function scoped(l,id) {
  if (l.config?.access!=='full' || !l.allowed.has(id) || l.controller?.signal.aborted)
    throw fail('forbidden','This agent requires Chat and management access.');
}

export async function latest(l,id,key) {
  scoped(l,id);
  const c=await getConversation(l,id,key);
  if (c.archived===true) throw conflict();
  const rows=await l.request('/conversations/'+c.id+'/messages?order=desc&limit=1');
  scoped(l,id);
  if (!Array.isArray(rows) || rows.length>1 || (rows.length && !belongs(rows[0],id,key))) throw conflict();
  if (rows[0]?.message_type!=='approval_request_message') return null;
  const pending=readRequest(rows[0],id,key);
  if (!pending) throw fail('unsupported','This request cannot be shown or verified in full. Review it in Letta.');
  if (l.chat?.submitted?.has(pending.requestId)) throw conflict();
  return pending;
}
export function decision(l,id,pending,choices) {
  scoped(l,id);
  const submitted=l.chat.submitted;
  if (submitted.has(pending.requestId)) throw conflict();
  if (!Array.isArray(choices) || choices.length!==pending.calls.length || choices.some(x=>typeof x!=='boolean'))
    throw fail('bad_request','Choose Allow once or Deny for every call.');
  // Never retry an ambiguous write from a stale server replica. No payloads stored.
  if (submitted.size>=1024) submitted.delete(submitted.values().next().value);
  submitted.add(pending.requestId);
  return {type:'approval',otid:randomUUID(),approval_request_id:pending.requestId,
    approvals:pending.calls.map(({tool_call_id},i)=>({type:'approval',tool_call_id,approve:choices[i]}))};
}

// Letta 0.16.8 echoes the first call ID in the deprecated approval_request_id
// field. Require the actual request directly behind the response and compare
// every stored choice, not the legacy summary flag or tool output.
export async function recorded(l,id,key,pending,sent) {
  for (const delay of [0,200,550]) {
    if (delay) await wait(delay);
    scoped(l,id);
    const rows=await l.request('/conversations/'+key+'/messages?order=desc&limit=32',{timeoutMs:1800});
    scoped(l,id);
    if (!Array.isArray(rows) || !rows.every(m=>belongs(m,id,key))) return false;
    const index=rows.findIndex(m=>m.id===pending.requestId && m.message_type==='approval_request_message');
    if (index<1) continue;
    if (readRequest(rows[index],id,key)?.revision!==pending.revision) return false;
    const m=rows[index-1],first=sent.approvals[0];
    if (m.message_type!=='approval_response_message' || !validId(m.id) || m.id===pending.requestId ||
        (m.otid!=null && m.otid!==sent.otid) ||
        (m.approval_request_id!=null && ![pending.requestId,first.tool_call_id].includes(m.approval_request_id)) ||
        (m.approve!=null && m.approve!==first.approve) ||
        !Array.isArray(m.approvals) || m.approvals.length!==sent.approvals.length) return false;
    return sent.approvals.every(a=>m.approvals.some(x=>x?.type==='approval' &&
      x.tool_call_id===a.tool_call_id && x.approve===a.approve));
  }
  return false;
}

export async function review(l,p,resolve) {
  const {agentId:id,key}=p;
  scoped(l,id);
  if (l.chat.current.has(key)) throw fail('busy','This chat is active in MVW. Review its approval in the chat window.');
  if (resolve && p.confirm!==true) throw fail('confirmation_required','Review every tool call first.');
  const pending=await latest(l,id,key);
  if (l.chat.current.has(key) || (p.runId!=null && p.runId!==pending?.runId)) throw conflict();
  if (!resolve) return pending ? {pending:true,requestId:pending.requestId,revision:pending.revision,
    calls:pending.calls.map(({name,arguments:args})=>({name,args}))} : {pending:false};
  if (!pending || p.revision!==pending.revision || p.requestId!==pending.requestId) throw conflict();
  const sent=decision(l,id,pending,p.choices);
  l.chat.current.add(key);
  try {
    const response=await l.request('/conversations/'+key+'/messages',{
      method:'POST',timeoutMs:18000,body:{messages:[sent],streaming:false,background:false}});
    if (!Array.isArray(response?.messages) || !response.messages.every(m=>belongs(m,id,key)) ||
        !await recorded(l,id,key,pending,sent)) throw unsure();
    return {ok:true,requestId:pending.requestId,count:sent.approvals.length};
  } catch { throw unsure(); }
  finally { l.chat.current.delete(key); }
}
