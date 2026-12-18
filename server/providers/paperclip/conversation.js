// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Paperclip's conversation projection, never /log, stdout, arbitrary snippets or raw PRP payloads.
// Drafts are display only. The persisted board comment and its successful run own the final text.
import {createHash,randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {LIVE_BYTES} from '../../chat/reply-text.js';
import {fail,incompatible} from '../remote.js';

const pageSize=200;
const key=v=>typeof v==='string' && v.length>0 && v.length<=512;
const identifier=v=>typeof v==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,159}$/.test(v);
const terminal=new Set(['runtime_request.resolved','runtime_request.cancelled','runtime_request.expired']);
const itemEvents=new Set(['item.started','item.delta','item.completed']);
const assistant=new Set(['agentmessage','assistantmessage']);
const stale=()=>fail('stale','Paperclip’s request or its access changed. Review the board before acting.');
const unconfirmed=()=>fail('unconfirmed','Paperclip has not confirmed the decision. Check the board; do not submit it again.');
const fingerprint=q=>createHash('sha256').update(JSON.stringify(q)).digest('hex');
const path=id=>'/heartbeat-runs/'+id;
const requestOf=e=>e.payload.request ?? e.payload;
const requestId=e=>requestOf(e)?.requestId;
const scope=(e,q)=>q.turnId===e.turnId && q.itemId===e.itemId;

// Sequence numbers in this view can skip nonconversation activity.
async function page(chat,r,id,after) {
  const rows=await chat.api(path(id)+'/events?view=conversation&afterSeq='+after+'&limit='+pageSize,{timeoutMs:3500});
  if (!Array.isArray(rows) || rows.length>pageSize) throw incompatible();
  const events=[];
  let cursor=after;
  for (const row of rows) {
    if (row?.runId!==id || row.companyId!==r.issue.companyId || row.agentId!==r.agentId ||
        row.redacted || !Number.isSafeInteger(row.seq) || row.seq<=cursor) throw incompatible();
    cursor=row.seq;
    if (!itemEvents.has(row.eventType) && !row.eventType?.startsWith('runtime_request.')) continue;
    const e=row.payload?.prpEvent;
    if (e?.schema!=='paperclip.prp.event.v1' || e.schemaVersion!==1 || e.runId!==id ||
        e.eventType!==row.eventType || !key(e.sourceEventId) || !e.payload || typeof e.payload!=='object') throw incompatible();
    if (e.sourceKind!=='runner' && !terminal.has(e.eventType)) continue;
    events.push({seq:cursor,e});
  }
  return {events,cursor,more:rows.length===pageSize};
}

export class Draft {
  items=new Map();
  seen=new Set();
  bytes=0;
  read(e) {
    if (!itemEvents.has(e.eventType) || this.seen.has(e.sourceEventId)) return;
    if (this.seen.size>=32768) throw incompatible();
    this.seen.add(e.sourceEventId);
    const data=e.payload, item=data.item ?? data, id=e.itemId ?? data.itemId ?? item.id;
    if (!key(id) || (data.itemId && data.itemId!==id) || (data.item?.id && data.item.id!==id)) return;
    const k=JSON.stringify([e.sourceInstanceId,e.normalizedSessionId,e.turnId,id]);
    const prev=this.items.get(k);
    if (prev?.done) return;
    const kinds=[data.kind,item.kind,item.type].filter(Boolean).map(v=>String(v).replaceAll('_','').toLowerCase());
    const kind=kinds[0] ?? prev?.kind;
    if (!assistant.has(kind) || kinds.some(x=>!assistant.has(x))) return;
    const channel=data.channel ?? item.channel ?? prev?.channel ?? 'unknown';
    if (![channel,item.channel,data.update?.channel,prev?.channel].every(v=>v==null||v==='final'||v==='unknown') ||
        data.private || item.private || data.redacted || item.redacted || item.phase==='commentary') {
      this.items.set(k,{done:true,text:''});
      return;
    }
    const text=data.text ?? item.text;
    const next={kind,channel,text:prev?.text || '',done:e.eventType==='item.completed'};
    if (typeof text==='string' && text && e.eventType!=='item.started') {
      const message=data.providerItemId ?? data.update?.providerItemId;
      if (next.done) next.text=text;
      else {
        if (key(message) && prev?.message && prev.message!==message && !text.startsWith('\n')) next.text+='\n\n';
        next.text+=text;
        next.message=key(message)?message:prev?.message;
      }
      this.bytes+=Buffer.byteLength(text);
    }
    if (this.bytes>2*LIVE_BYTES || this.items.size>=512) throw incompatible();
    this.items.set(k,next);
  }
  text() {
    const value=[...this.items.values()].map(i=>i.text).filter(Boolean).join('\n\n');
    if (Buffer.byteLength(value)>LIVE_BYTES) throw incompatible();
    return value;
  }
}

export function showDraft(chat,r,text) {
  if (r.ended || text===(r.draft||'')) return;
  const old=r.draft||'';
  r.draft=text;
  const append=text.startsWith(old);
  chat.emit(r,{type:'run.delta',text:append?text.slice(old.length):text,...(!append?{replace:true}:{})});
}

const kinds=new Map([['command_approval','command'],['file_approval','file change'],['permission_approval','permission']]);
const sensitive=/\b(?:sk-|gh[pousr]_|github_pat_)|:\/\/[^/\s]+@|password|\btoken\b|api[_ -]?key|access[_-]?token|authorization|bearer\s|secret|credential|private[_ -]?key|redacted|truncated|\[hidden\]|\.\.\.|…|[\u202a-\u202e\u2066-\u2069\u200b-\u200f]/i;
function review(e) {
  const q=e.payload.request;
  if (!q || !identifier(q.requestId) || !identifier(q.turnId) || !key(q.itemId) || !scope(e,q) ||
      !kinds.has(q.requestKind) || q.status!=='pending' || !key(q.prompt) || q.input ||
      !q.details || Array.isArray(q.details) || typeof q.details!=='object') return;
  // Do not infer what permission a generic prompt, an empty request or a partial path list grants.
  const d=q.details;
  if ((d.itemId!=null && d.itemId!==q.itemId) || (d.turnId!=null && d.turnId!==q.turnId) ||
      d.choices || d.requestedSchema || d.redacted || d.truncated) return;
  const described=v=>v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).length;
  if (q.requestKind==='command_approval' && !(key(d.command) || (Array.isArray(d.command) && d.command.length && d.command.every(key)))) return;
  if (q.requestKind==='file_approval' && (!described(d.changes) || d.grantRoot)) return;
  if (q.requestKind==='permission_approval' && !described(d.permissions)) return;
  if (q.choices || (d.availableDecisions && (!Array.isArray(d.availableDecisions) ||
      !['accept','decline'].every(k=>d.availableDecisions.includes(k))))) return;
  const command=JSON.stringify({prompt:q.prompt,details:d},null,2);
  if (command.length>3800 || sensitive.test(command) || !command.isWellFormed()) return;
  return {command,tool:kinds.get(q.requestKind)};
}
const authorized=l=>l.config.access==='full' && l.canResolve===true;
function retire(chat,r,p,decision) {
  if (r.requests?.get(p.id)!==p) return;
  r.requests.delete(p.id);
  chat.emit(r,{type:'approval.resolved',approvalId:p.token,approved:decision==='allow-once',decision});
}
export function detach(chat,r) {
  r.stream?.controller.abort();
  r.stream=null;
  for (const p of r.requests?.values()||[]) retire(chat,r,p,p.submitted?'unconfirmed':'cancelled');
}
function applyRequests(chat,r,s,events) {
  const l=chat.link;
  // A reconnect can return a complete lifecycle on the same page. Do not flash an obsolete button.
  for (const {e} of events) if (terminal.has(e.eventType)) s.closed.add(requestId(e));
  if (s.closed.size>4096) throw incompatible();
  for (const {e,seq} of events) {
    if (!e.eventType.startsWith('runtime_request.')) continue;
    const id=requestId(e);
    if (!identifier(id)) continue;
    const p=r.requests.get(id);
    if (terminal.has(e.eventType)) {
      s.closed.add(id);
      if (p && !p.busy) retire(chat,r,p,e.eventType==='runtime_request.resolved'?'external':'cancelled');
    } else if (e.eventType==='runtime_request.created' && !s.closed.has(id)) {
      if (p && e.payload.request && p.source===e.sourceEventId && p.hash===fingerprint(e.payload.request)) continue;
      if (p) retire(chat,r,p,'cancelled');
      const card=!p && authorized(l) && review(e);
      if (!card || r.requests.size>=8) {
        s.closed.add(id);
        chat.emit(r,{type:'run.status',phase:'A request needs review in Paperclip.'});
        continue;
      }
      const token=randomUUID(),q=e.payload.request;
      r.requests.set(id,{id,token,seq,source:e.sourceEventId,hash:fingerprint(q),turnId:q.turnId,itemId:q.itemId,kind:q.requestKind,run:s.id});
      chat.emit(r,{type:'approval.requested',approvalId:token,title:'Paperclip · '+card.tool+' approval',
        ...card,summary:'Applies to this request only, as the board operator. Review the entire action.',options:['allow-once','deny']});
    }
  }
}

// Only the owner of the already correlated turn can read a draft. An optional,
// cursor-based poll must neither hold up the board result nor resurrect a closed turn.
export function watch(chat,r,run) {
  if (run.status!=='running' || run.runtimeMode!=='native' || r.ended || r.finishing) return;
  if (r.stream?.id===run.id) return;
  detach(chat,r);
  r.requests=new Map();
  const s=r.stream={id:run.id,cursor:0,closed:new Set(),controller:new AbortController(),draft:new Draft()};
  const live=()=>!r.ended && !r.finishing && r.stream===s && r.remote===s.id && chat.link.allowed.has(r.agentId);
  void (async()=>{
    let errors=0;
    while (live()) {
      let delay=700;
      try {
        if (Date.now()-r.verifiedAt<8500) {
          const data=await page(chat,r,s.id,s.cursor);
          if (!live() || Date.now()-r.verifiedAt>=8500) break;
          for (const {e} of data.events) s.draft.read(e);
          s.cursor=data.cursor;
          applyRequests(chat,r,s,data.events);
          if (!r.boardPreview) showDraft(chat,r,s.draft.text());
          delay=data.more?100:data.events.length?450:950;
          errors=0;
        }
      } catch (e) {
        if (++errors>=3 || [401,403,404].includes(e.status) || e.code==='incompatible') break;
        delay=e.status===429?30000:2000*errors;
      }
      await sleep(delay,null,{signal:s.controller.signal,ref:false});
    }
    if (r.stream===s && !r.ended && !r.finishing) {
      for (const p of r.requests.values()) if (!p.busy) retire(chat,r,p,'cancelled');
      if (!r.boardPreview) showDraft(chat,r,'');
    }
  })().catch(()=>{}); // the primary comment reader owns errors, cancellation and the final response
}

// Replay just this request's durable lifecycle before a decision and after dispatch.
// 202/commandId is a queue receipt, NOT proof that the requested decision took effect.
async function check(chat,r,p,deadline) {
  let cursor=p.seq-1, found=false;
  for (let n=0;n<6;n++) {
    if (Date.now()>=deadline) throw stale();
    const pageData=await page(chat,r,p.run,cursor);
    for (const {e,seq} of pageData.events) {
      if (requestId(e)!==p.id || !e.eventType.startsWith('runtime_request.')) continue;
      if (e.eventType==='runtime_request.created') {
        if (seq!==p.seq || e.sourceEventId!==p.source || !e.payload.request ||
            fingerprint(e.payload.request)!==p.hash || !scope(e,p)) throw stale();
        found=true;
      } else if (terminal.has(e.eventType)) {
        const q=requestOf(e);
        if (!found || e.eventType!=='runtime_request.resolved' || !scope(e,p) ||
            q.requestKind!==p.kind || !scope(q,p) || !['accept','decline'].includes(q.action)) throw stale();
        return q.action;
      }
    }
    if (!pageData.more) {
      if (!found) throw stale();
      return null;
    }
    cursor=pageData.cursor;
  }
  throw stale();
}
export async function decide(chat,r,args,verify) {
  const l=chat.link;
  const p=[...(r?.requests?.values()||[])].find(x=>x.token===args.approvalId);
  const action=args.approved?'accept':'decline';
  if (!p || p.busy || r.finishing || !authorized(l) || !l.allowed.has(r.agentId) || args.runId!==r.base.runId ||
      typeof args.approved!=='boolean' || (args.decision!=null && args.decision!==(args.approved?'allow-once':'deny'))) throw stale();
  p.busy=true;
  const limit=Date.now()+10000;
  try {
    await verify(p.run);
    if (await check(chat,r,p,limit) || Date.now()>=limit || r.ended || r.finishing || r.stopping || p.run!==r.remote || !authorized(l) ||
        !l.allowed.has(r.agentId) || r.requests.get(p.id)!==p) throw stale();
    // A fast runner can publish the final comment while the receipt read is outstanding.
    p.settled=new Promise(resolve=>{p.finish=resolve;});
    p.submitted=true;
    const receipt=await chat.api(path(p.run)+'/runtime-requests/'+encodeURIComponent(p.id)+'/resolve',
      {method:'POST',timeoutMs:5000,body:{turnId:p.turnId,requestKind:p.kind,resolution:{action}}});
    if (receipt?.accepted!==true || !key(receipt.commandId)) throw unconfirmed();
    const until=Date.now()+6500;
    do {
      let result;
      try { result=await check(chat,r,p,until); }
      catch (e) {
        // A lost *read* is safe to retry. Never replay the operator's write.
        if (!['timeout','unreachable','unavailable'].includes(e.code)) throw e;
      }
      if (result) {
        if (result!==action || r.ended || r.requests.get(p.id)!==p) throw unconfirmed();
        retire(chat,r,p,args.approved?'allow-once':'deny');
        return {ok:true};
      }
      await sleep(450,null,{signal:chat.controller.signal});
    } while (Date.now()<until);
    throw unconfirmed();
  } catch {
    retire(chat,r,p,p.submitted?'unconfirmed':'cancelled');
    throw p.submitted?unconfirmed():stale();
  } finally { p.finish?.(); }
}
