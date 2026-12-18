// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Letta v1 conversation messages: token SSE with step fallback, tool names and usage.
// Original PNG/JPEG/WebP only (4 images, 8 MiB combined); receipt on completed run.end.
// /cancel targets ALL active runs. Never send it implicitly on teardown or timeout.
import { cancel, full, offered } from './management.js';
import { latest, recorded, decision as prepareDecision } from './approvals.js';
import { randomUUID } from 'node:crypto';
import { rememberText } from '../../chat/reply-text.js';
import { nativeBytes } from '../file-drop.js';
import { fail } from '../remote.js';
import { getConversation, createConversation } from './sessions.js';

const uploadBudget = 8 * 1024 * 1024;
const uncertain = 'Letta did not confirm completion. Check the native conversation before sending again.';
const rateLimit = 'Letta reported a rate limit. Wait and check the conversation before sending again.';
const incomplete = 'Letta did not complete this request. Check the native conversation.';
const busy = () => fail('busy', 'Letta is already working in this conversation.');
const unavailable = () => fail('unavailable', 'Could not confirm this Letta conversation. Check the connection and retry.');
const unsupported = () => fail('unsupported_file', 'Letta chat takes PNG, JPEG or WebP images only. Nothing was sent. Your originals remain in MVW.');
const count = n => Number.isSafeInteger(n) && n >= 0;

// Trust neither filename nor browser type when choosing the native image source.
function imageType(b) {
  if (b.length >= 33 && b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) &&
      b.readUInt32BE(8) === 13 && b.toString('latin1',12,16) === 'IHDR') return 'image/png';
  if (b.length >= 12 && b[0] === 255 && b[1] === 216 && b[2] === 255 && b.at(-2) === 255 && b.at(-1) === 217) return 'image/jpeg';
  if (b.length >= 20 && b.toString('latin1',0,4) === 'RIFF' && b.readUInt32LE(4) + 8 === b.length &&
      /^WEBPVP8[ LX]$/.test(b.toString('latin1',8,16))) return 'image/webp';
  return null;
}

async function encode(input, files) {
  if (!Array.isArray(files)) throw unsupported();
  if (!files.length) return input;
  if (files.some(f => !count(f?.size) || !f.size || !['image/png','image/jpeg','image/webp'].includes(f.mime)))
    throw unsupported();
  if (files.length > 4 || files.reduce((total,f) => total + f.size,0) > uploadBudget)
    throw fail('too_large','Send up to four Letta images totaling 8 MiB. Nothing was sent. Your originals remain in MVW.');
  const parts = input.trim() ? [{type:'text',text:input}] : [];
  for (const f of files) {
    const b = await nativeBytes(f,uploadBudget);
    if (imageType(b) !== f.mime) throw unsupported();
    parts.push({type:'image',source:{type:'base64',media_type:f.mime,data:b.toString('base64')}});
  }
  return parts;
}

// Only assistant text goes to the chat. Never forward raw chunks, error bodies, reasoning,
// tool inputs/results, hidden annotations or echoed images, even when nested under content.
function publicText(content) {
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.filter(p => p?.type === 'text' && typeof p.text === 'string').map(p => p.text).join('') : '';
}

function messageFor(e) {
  if (e?.status === 429 || e?.code === 'rate_limit') return rateLimit;
  if (e?.code === 'timeout') return 'Letta took too long to respond. Check the conversation before sending again.';
  if (e?.status === 401 || e?.status === 403) return 'Letta denied this request. Check the API key and agent permissions.';
  if (e?.status === 409) return 'Letta is busy in this conversation. Check the native chat.';
  if (e?.status === 404) return 'This Letta conversation or agent is no longer available.';
  if (e?.status === 413) return 'The Letta server rejected this message as too large. Your originals remain in MVW.';
  if (e?.status === 400 || e?.status === 422) return 'Letta rejected the message. Check the selected agent and its input capabilities.';
  return uncertain;
}

// SSE failures arrive as typed frames within a 200 response. Never echo the
// provider's message or detail; these can contain prompts and credentials.
function streamError(type) {
  switch (type) {
    case 'llm_rate_limit': return rateLimit;
    case 'llm_authentication': return 'Letta could not sign in to its model provider. Check model credentials in Letta.';
    case 'llm_timeout': return 'Letta’s model timed out. Check the conversation before sending again.';
    case 'llm_empty_response': return 'Letta’s model returned an empty response. Check the conversation before sending again.';
    case 'stream_incomplete': return uncertain;
    default: return incomplete;
  }
}

function outcome(r) {
  if (r.approval || r.reason === 'requires_approval') return {status:'error',error:'This run needs approval. Review it in Letta; MVW did not approve any action.'};
  if (r.reason === 'cancelled') return {status:'stopped'};
  if (r.reason === 'insufficient_credits') return {status:'error',error:'Letta reported insufficient credits.'};
  if (['max_steps','max_tokens_exceeded','context_window_overflow_in_system_prompt'].includes(r.reason))
    return {status:'error',error:'Letta reached a step or context limit.',historyPreview:'limit'};
  if (r.error || !['end_turn','tool_rule'].includes(r.reason))
    return {status:'error',error:r.error || incomplete};
  if (!r.partial.trim()) return {status:'error',error:'Letta finished without a public text reply. Check the native conversation.'};
  return {status:'ok', ...(r.images ? {fileDelivery:{native:r.images,shared:0}} : {})};
}

export class LettaChat {
  constructor(link) {
    this.link = link;
    this.controller = new AbortController();
    this.runs = new Map();
    this.current = new Set();
    this.submitted = new Set();
    this.finishedDecisions = new Map(); // short-lived IDs only; never prompts, tool arguments or replies
  }

  async run({agent,agentKey,runId,sessionKey,input='',attachments=[],model=null}) {
    const existing = sessionKey != null && sessionKey !== '@new';
    if (typeof input !== 'string' || (!input.trim() && !attachments?.length))
      throw fail('bad_request','Write a message or attach a supported image.');
    if (this.controller.signal.aborted) throw unavailable();
    if (!runId || this.runs.has(runId) || (existing && this.current.has(sessionKey))) throw busy();
    const r = {agentKey,at:Date.now(),partial:'',tools:new Map(),images:attachments.length,
      base:{kind:'letta',connectionId:this.link.connectionId,agentKey:agent || agentKey,runId}};
    this.runs.set(runId,r);
    if (existing) this.current.add(sessionKey);
    try {
      // Check files before creating a remote conversation, and validate ownership again on every turn.
      const content = await encode(input,attachments);
      if (model!=null) r.model=await offered(this.link,model);
      if (this.controller.signal.aborted) throw unavailable();
      const conversation = existing ? await getConversation(this.link,agentKey,sessionKey) :
        await createConversation(this.link,agentKey);
      const id = conversation?.id;
      if (this.controller.signal.aborted || typeof id !== 'string' || !/^conv-[A-Za-z0-9_-]{1,128}$/.test(id) ||
          conversation.agent_id !== agentKey || (existing && id !== sessionKey) ||
          Date.now() - r.at > (r.images ? 125000 : 20000)) throw unavailable();
      if (conversation.archived===true) throw fail('conflict','Restore this archived Letta conversation before sending.');
      if (this.link.allowed && !this.link.allowed.has(agentKey)) throw unavailable();
      if (!existing && this.current.has(id)) throw busy();
      r.base.sessionKey = id;
      this.current.add(id);
      this.emit(r,{type:'run.start',input});
      this.send(r,content);
      return {runId,sessionKey:id};
    } catch (e) {
      this.runs.delete(runId);
      if (existing) this.current.delete(sessionKey);
      if (r.base.sessionKey) this.current.delete(r.base.sessionKey);
      throw e;
    }
  }

  async send(r,content,decision=null) {
    const message=decision||{role:'user',content,otid:randomUUID()};
    try {
      const reply = await this.link.request('/conversations/'+r.base.sessionKey+'/messages',{
        method:'POST', signal:this.controller.signal, timeoutMs:15*60*1000,
        body:{messages:[message],...(r.model?{override_model:r.model}:{}),streaming:true,stream_tokens:true,include_pings:true,background:false},
        onEvent:data=>{
          if (r.ended || r.done) return;
          if (data === '[DONE]') { r.done = true; return; }
          const msg=JSON.parse(data);
          this.accept(r,msg);
          // A heartbeat only establishes the stream. It does not accept the decision.
          if (!r.error && ['assistant_message','tool_return_message','tool_call_message'].includes(msg.message_type))
            void this.checkDecision(r);
        },
      });
      // A server may return a complete LettaResponse instead of streaming. Never retry the POST.
      if (reply != null && !r.frames && Array.isArray(reply.messages)) {
        for (const m of reply.messages) this.accept(r,m);
        this.accept(r,{message_type:'stop_reason',stop_reason:reply.stop_reason?.stop_reason ?? reply.stop_reason});
        if (reply.usage) this.usage(r,reply.usage);
        r.done = true;
      }
      if (r.decision && !r.error && r.done) await this.checkDecision(r);
      if (!r.ended && !r.error && r.done && r.reason==='requires_approval' && r.approval &&
          this.link.config?.access==='full' && await this.waitForDecision(r)) return;
      this.end(r,r.done ? outcome(r) : {status:'error',error:r.error || uncertain});
    } catch (e) {
      this.end(r,{status:'error',error:r.error || messageFor(e)});
    }
  }

  async stop({runId,agentKey,confirmConversation}) {
    full(this.link);
    const r=this.runs.get(runId);
    if (!r?.base.sessionKey || r.agentKey!==agentKey || r.ended || r.stopping)
      throw fail('stale','No active Letta run on this desk.');
    if (r.pending || r.approval) throw fail('conflict','Letta is waiting for approval. Deny the request instead.');
    r.stopping=true;
    try {
      const ids=await cancel(this.link,agentKey,r.base.sessionKey,confirmConversation,()=>!r.ended&&!r.approval);
      if (r.approval || (r.nativeRun && !ids.includes(r.nativeRun)) || (r.ended && r.result!=='stopped'))
        throw fail('unconfirmed','Letta did not confirm this run stopped. Check the native conversation.');
      this.end(r,{status:'stopped'});
      return {aborted:true,count:ids.length};
    } finally { r.stopping=false; }
  }

  // Use the persisted request, not streamed argument fragments. Never authorize
  // truncated, stale, ambiguous or credential-bearing calls from a preview.
  async latestRequest(r) {
    const head=await latest(this.link,r.agentKey,r.base.sessionKey);
    if (!head || head.requestId!==r.requestId || (head.runId && r.nativeRun && head.runId!==r.nativeRun)) return null;
    return head;
  }

  async waitForDecision(r) {
    if (r.ambiguous || !r.requestId || !/^message-[\w-]{1,128}$/.test(r.requestId)) return false;
    const pending=await this.latestRequest(r).catch(()=>null);
    if (!pending || r.ended || r.requestId===r.lastDecision || !this.link.allowed.has(r.agentKey)) return false;
    const approvalId=randomUUID();
    r.pending={...pending,approvalId};
    r.expiry=setTimeout(()=>{
      this.end(r,{status:'error',error:'Approval expired in MVW. Check Letta; no decision was sent.'});
    },10*60*1000);
    r.expiry.unref();
    this.emit(r,{type:'approval.requested',approvalId,title:'Allow '+pending.calls.length+' Letta tool call(s)?',
      command:pending.command,tool:pending.calls[0].name,summary:'Review all arguments. One decision covers every call shown.',
      options:['allow-once','deny'],expiresAt:Date.now()+10*60*1000});
    return true;
  }

  async approve({runId,approvalId,approved,decision,agentKey}) {
    full(this.link);
    const r=this.runs.get(runId), pending=r?.pending;
    if (!pending || (agentKey!==undefined && agentKey!==r.agentKey) || pending.approvalId!==approvalId || pending.busy || !this.link.allowed.has(r.agentKey) ||
        typeof approved!=='boolean' || (decision!=null && decision!==(approved?'allow-once':'deny')))
      throw fail('stale','That Letta approval is no longer pending.');
    pending.busy=true;
    let check;
    try { check=await this.latestRequest(r); }
    finally { pending.busy=false; }
    if (r.ended || !this.link.allowed.has(r.agentKey) || this.link.config.access!=='full' || pending.revision!==check?.revision) {
      this.end(r,{status:'error',error:'This request changed. Check Letta. No decision sent.'});
      throw fail('conflict','Refresh Letta; no decision sent.');
    }
    const next=prepareDecision(this.link,r.agentKey,pending,pending.calls.map(()=>approved));
    clearTimeout(r.expiry);
    r.lastDecision=r.requestId;
    const receipt=new Promise(resolve=>{ r.decision={approvalId,approved,resolve,pending,next}; });
    Object.assign(r,{frames:false,done:false,approval:false,requestId:null,pending:null,reason:null,nativeRun:null,ambiguous:false});
    this.send(r,null,next);
    // Keep a slow tool stream alive, but never report a failed or lost POST as a grant.
    let timer;
    const ok=await Promise.race([receipt,new Promise(resolve=>{
      timer=setTimeout(()=>resolve(false),8000); timer.unref();
    })]);
    clearTimeout(timer);
    if (!ok) throw fail('unconfirmed','Letta did not confirm this decision. Check the conversation before acting again.');
    return {ok:true};
  }

  async checkDecision(r) {
    const d=r.decision;
    if (!d || r.ended) return;
    d.check??=recorded(this.link,r.agentKey,r.base.sessionKey,d.pending,d.next).catch(()=>false);
    const ok=await d.check;
    if (r.decision===d && !r.ended) this.resolveDecision(r,ok);
  }

  resolveDecision(r,ok) {
    const d=r.decision;
    if (!d) return;
    r.decision=null;
    d.resolve(ok);
    this.emit(r,{type:'approval.resolved',approvalId:d.approvalId,approved:ok && d.approved,
      decision:ok?(d.approved?'allow-once':'deny'):'unconfirmed'});
  }

  accept(r,m) {
    if (r.ended) return;
    if (typeof m?.message_type !== 'string' || (m.run_id && r.nativeRun && m.run_id !== r.nativeRun) ||
        (m.conversation_id && m.conversation_id !== r.base.sessionKey) || (m.agent_id && m.agent_id !== r.agentKey))
      throw unavailable();
    r.frames = true;
    if (m.run_id) r.nativeRun = m.run_id;
    if (m.message_type === 'error_message' || m.is_err) {
      r.error ||= streamError(m.error_type);
      return;
    }
    if (r.error && m.message_type !== 'stop_reason') return;
    switch (m.message_type) {
      case 'assistant_message': {
        const text = publicText(m.content);
        if (!text) return;
        const separator = r.partial && r.messageId && m.id && m.id !== r.messageId ? '\n\n' : '';
        r.messageId = m.id;
        const part = rememberText(r,{text:separator+text});
        if (part) this.emit(r,{type:'run.delta',text:part});
        break;
      }
      case 'tool_call_message': {
        for (const t of Array.isArray(m.tool_calls) && m.tool_calls.length ? m.tool_calls : [m.tool_call || m.tool_calls]) {
          if (typeof t?.tool_call_id !== 'string' || !/^[\w.:-]{1,180}$/.test(t.tool_call_id) ||
              typeof t.name !== 'string' || !/^[\w.:-]{1,100}$/.test(t.name) || r.tools.has(t.tool_call_id)) continue;
          r.tools.set(t.tool_call_id,t.name);
          this.emit(r,{type:'tool.start',toolId:t.tool_call_id,name:t.name,title:t.name});
        }
        break;
      }
      case 'tool_return_message': {
        for (const t of Array.isArray(m.tool_returns) && m.tool_returns.length ? m.tool_returns : [m]) {
          const name = r.tools.get(t?.tool_call_id);
          if (!name) continue;
          r.tools.delete(t.tool_call_id);
          this.emit(r,{type:'tool.end',toolId:t.tool_call_id,name,ok:t.status === 'success'});
        }
        break;
      }
      case 'usage_statistics': this.usage(r,m); break;
      case 'approval_request_message':
        r.approval=true;
        if (m.id && r.requestId && r.requestId!==m.id) r.ambiguous=true;
        if (typeof m.id==='string') r.requestId=m.id;
        break;
      case 'reasoning_message':
        if (!r.thinking) { r.thinking=true; this.emit(r,{type:'run.status',phase:'Thinking'}); }
        break;
      case 'stop_reason': r.reason = m.stop_reason; break;
    }
  }

  usage(r,m) {
    if (count(m.prompt_tokens)) r.tokensIn = m.prompt_tokens;
    if (count(m.completion_tokens)) r.tokensOut = m.completion_tokens;
    if (count(m.context_tokens)) this.emit(r,{type:'usage.update',used:m.context_tokens});
  }

  emit(r,e) { this.link.emit({...r.base,...e}); }

  end(r,result) {
    if (r.ended || !r.base.sessionKey) return;
    r.ended = true;
    r.result=result.status;
    this.resolveDecision(r,false);
    if (result.status==='ok' && r.lastDecision) {
      const recent=this.finishedDecisions, now=Date.now();
      for (const [key,item] of recent) if (item.until<=now) recent.delete(key);
      recent.delete(r.base.sessionKey);
      if (recent.size>=256) recent.delete(recent.keys().next().value);
      recent.set(r.base.sessionKey,{agent:r.agentKey,id:r.lastDecision,until:now+30000});
    }
    clearTimeout(r.expiry);
    if (r.pending) this.emit(r,{type:'approval.resolved',approvalId:r.pending.approvalId,approved:false,decision:'cancelled'});
    this.runs.delete(r.base.runId);
    this.current.delete(r.base.sessionKey);
    this.emit(r,{type:'run.end',...(r.model?{model:r.model}:{}),ms:Date.now()-r.at,text:r.partial,tokensIn:r.tokensIn,tokensOut:r.tokensOut,
      ...(r.preview ? {historyPreview:'oversized'} : {}),...result});
  }

  close() {
    this.finishedDecisions.clear();
    this.controller.abort();
    for (const r of this.runs.values()) this.end(r,{status:'interrupted',error:uncertain});
  }
}
