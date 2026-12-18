// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Paperclip v2026.1214.0: one board-user/agent conversation, backed by a chat issue.
// A comment receipt is NOT an answer. Peers, proactive messages and quick acknowledgements
// can all appear in this thread while the selected agent is working.
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { fail, incompatible } from '../remote.js';
import { decide,detach,showDraft } from './conversation.js';
import { progress, matches,verifyRequest } from './activity.js';
import { fileEcho } from '../file-drop.js';
import { uploadFiles, validateFiles, verifyFiles } from './files.js';

const uuid = x => typeof x === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const missing = () => fail('not_found','This Paperclip chat is not available on this desk.');
const occupied = () => fail('busy','Paperclip is already working in this chat. Wait before sending another message.');
const uncertain = () => fail('run_uncertain','Paperclip did not confirm this send. Check the native chat before sending again.');
const unverified = 'Your message was saved. MVW could not confirm a reply to this turn. Check the conversation in Paperclip.';
const filesOnly = 'Please review the attached files.';
const canceled = () => fail('offline','The Paperclip connection closed.');
const pending = c => c?.conversationState === 'active';
const agentComment = (c,id) => c.authorType === 'agent' && c.authorAgentId === id &&
  !c.authorUserId && c.origin !== 'fast_response' && !c.fastResponseRequestId && !c.deletedAt;
const boardComment = (c,id) => c.authorType === 'user' && c.authorUserId === id && !c.authorAgentId && !c.deletedAt;
const onIssue = (c,issue) => uuid(c?.id) && c.companyId === issue.companyId && c.issueId === issue.id;
const validKey = key => key == null || key === '@new' || uuid(key);

export class PaperChat {
  constructor(link, {pollMs=1800, timeoutMs=15*60*1000}={}) {
    this.link = link;
    this.pollMs = pollMs;
    this.timeoutMs = timeoutMs;
    this.controller = new AbortController();
    this.current = new Map();
  }

  async api(path, options={}) {
    const {signal} = this.controller;
    if (signal.aborted) throw canceled();
    const result = await this.link.request(path,{signal,...options});
    if (signal.aborted) throw canceled();
    return result;
  }

  async thread(agentId,key,create=false) {
    const {companyId} = this.link.config;
    const {userId} = this.link;
    if (!uuid(companyId) || !uuid(agentId) || !userId || !validKey(key)) throw missing();
    const path = '/companies/'+companyId+'/chats/'+agentId;
    let issue = await this.api(path,{timeoutMs:6000});
    if (issue === null && !uuid(key)) {
      if (!create) return null;
      // POST is an ensure, not a new session. Never create one while browsing or
      // substitute a different conversation if the requested issue disappeared.
      issue = await this.api(path,{method:'POST',body:{},timeoutMs:6000});
    }
    if (!uuid(issue?.id) || issue.companyId !== companyId || issue.conversationAgentId !== agentId ||
        issue.conversationUserId !== userId || (uuid(key) && key !== issue.id)) throw missing();
    return issue;
  }

  async sessions({agentKey,sessionKey}) {
    const issue = await this.thread(agentKey,sessionKey);
    if (!issue) return {sessions:[]};
    return {sessions:[{key:issue.id,title:typeof issue.title === 'string' && issue.title.trim().slice(0,120) || 'Paperclip chat',
      updatedAt:Date.parse(issue.updatedAt || issue.createdAt) || 0,running:pending(issue) || this.current.has(agentKey)}]};
  }

  async comments(issue,query) {
    const rows = await this.api('/issues/'+issue.id+'/comments?'+query);
    if (!Array.isArray(rows) || !rows.every(c=>onIssue(c,issue))) throw incompatible();
    return rows;
  }

  async history({agentKey,sessionKey}) {
    if (!uuid(sessionKey)) throw missing();
    const issue = await this.thread(agentKey,sessionKey);
    const rows = await this.comments(issue,'order=desc&limit=200');
    const messages = [];
    for (const c of rows.slice().reverse()) {
      const user = boardComment(c,issue.conversationUserId);
      if ((!user && !agentComment(c,agentKey)) || typeof c.body !== 'string' || !c.body.trim()) continue;
      messages.push({role:user?'user':'assistant',text:c.body,ts:Date.parse(c.createdAt)||0});
    }
    return {messages,authoritative:rows.length<200,running:pending(issue) || this.current.has(agentKey)};
  }

  async run({agent,agentKey,runId,sessionKey,input='',attachments=[]}) {
    if (!runId || typeof input !== 'string' || (!input.trim() && !attachments?.length))
      throw fail('bad_request','Write a message or attach a file.');
    // The upstream board treats /new as an instruction to reset a shared chat.
    if (/^\/new(?:\s|$)/i.test(input.trim())) throw fail('bad_request','Use Paperclip itself to reset the native session.');
    if (this.current.has(agentKey)) throw occupied();
    validateFiles(attachments);
    const r = {at:Date.now(),agentId:agentKey,
      base:{kind:'paperclip',connectionId:this.link.connectionId,agentKey:agent || agentKey,runId}};
    this.current.set(agentKey,r);
    try {
      const issue = r.issue = await this.thread(agentKey,sessionKey,true);
      if (pending(issue)) throw occupied();
      r.base.sessionKey = issue.id;
      const ids = attachments.length ? await uploadFiles(this.link,issue.id,attachments) : [];
      if (ids.length !== attachments.length || !ids.every(uuid) || new Set(ids).size !== ids.length) throw incompatible();
      if (this.controller.signal.aborted) throw canceled();
      if (ids.length) {
        // Uploading can take a while. Never post into a changed or newly busy session.
        const latest = await this.thread(agentKey,issue.id);
        if (latest.conversationSessionGeneration!==issue.conversationSessionGeneration || pending(latest))
          throw fail('stale','The chat changed while uploading. No message sent; files may remain in Paperclip.');
      }
      const remaining = (ids.length?120000:17500) - (Date.now()-r.at);
      if (remaining<2000) throw fail('timeout','Preparation took too long. The Paperclip message was not sent.');
      const body = input.trim() || filesOnly, clientRequestId = randomUUID();
      const path = '/issues/'+issue.id;
      let receipt;
      try {
        receipt = await this.api(path+'/comments',{method:'POST',timeoutMs:Math.min(remaining,16000),
          body:{body,clientRequestId,...(ids.length?{attachmentIds:ids}:{})}});
      } catch (err) {
        // Paperclip commits the comment before waking the agent. Even a failed
        // response may follow a commit; never let the MVW busy queue replay it.
        if ([400,401,403,404,413,422].includes(err?.status))
          throw fail('bad_request','Paperclip refused this message. Check the chat and your board permissions.');
        throw uncertain();
      }
      if (!onIssue(receipt,issue) || !boardComment(receipt,issue.conversationUserId) ||
          receipt.clientRequestId!==clientRequestId || typeof receipt.body!=='string' ||
          receipt.body.trim()!==body.trim()) throw uncertain();
      r.receipt = receipt.id;
      // Read back the actual bindings as well as the comment receipt.
      if (ids.length) await verifyFiles(this.link,issue.id,receipt.id,ids);
      if (this.controller.signal.aborted) throw uncertain();
      r.started = true;
      this.emit(r,{type:'run.start',input});
      this.emit(r,{type:'run.status',phase:'Saved in Paperclip. Waiting for the agent’s reply…'});
      void this.follow(r);
      return {runId,sessionKey:issue.id,...(ids.length?{fileDelivery:{native:ids.length,shared:0},fileEcho:fileEcho(receipt.body)}:{})};
    } catch (e) {
      this.current.delete(agentKey);
      throw e;
    }
  }

  async approve(args) {
    const r=this.current.get(args.agentKey);
    return decide(this,r,args,id=>verifyRequest(this,r,id));
  }

  async reply(r) {
    const {issue,receipt,agentId} = r;
    const rows = await this.comments(issue,'after='+receipt+'&order=asc&limit=100');
    if (rows.length>=100) throw incompatible();
    const candidates = new Map();
    for (const c of rows) {
      // /new changes the native session on this same issue. Another board message
      // can redirect or merge a run. Never label a later answer as this turn's.
      if (c.authorType==='user') throw incompatible();
      if (!agentComment(c,agentId) || !uuid(c.createdByRunId) || typeof c.body!=='string' || !c.body.trim()) continue;
      if (!candidates.has(c.createdByRunId)) candidates.set(c.createdByRunId,[]);
      candidates.get(c.createdByRunId).push(c.body);
    }
    if (candidates.size>4) throw incompatible();
    const answers=[];
    for (const [id,parts] of candidates) {
      const run = await this.api('/heartbeat-runs/'+id);
      if (run?.id!==id || run.companyId!==issue.companyId || run.agentId!==agentId) throw incompatible();
      const ctx=run.contextSnapshot;
      if (ctx?.issueId!==issue.id || (ctx.wakeCommentId ?? ctx.commentId)!==receipt) continue;
      if (!matches(run,r)) throw incompatible();
      if (['queued','running','pending','scheduled_retry'].includes(run.status)) {
        // On legacy boards a published, run-bound agent comment may arrive
        // before the run completes. It is still a draft until success.
        if (run.status==='running' && candidates.size===1 && !r.ended &&
            (!r.remote || r.remote===run.id) && this.link.allowed?.has(agentId)) {
          r.boardPreview=true;
          showDraft(this,r,parts.join('\n\n'));
        }
        return null;
      }
      if (run.status!=='succeeded') throw incompatible();
      answers.push(parts.join('\n\n'));
    }
    if (answers.length>1) throw incompatible();
    return answers[0] || null;
  }

  async follow(r) {
    let failures=0;
    try {
      while (!r.ended && Date.now()-r.at<this.timeoutMs) {
        let text;
        try { text=await this.reply(r); failures=0; }
        catch (e) {
          if (++failures>2 || !['timeout','unreachable','unavailable','rate_limit'].includes(e.code)) throw e;
        }
        if (r.ended) return;
        if (text) {
          r.finishing=true;
          // Preserve a matching receipt even when the run finishes immediately.
          // Only already-submitted decisions have a bounded readback to await.
          const pending=[...(r.requests?.values()||[])].map(p=>p.settled).filter(Boolean);
          if (pending.length) await Promise.all(pending);
          this.end(r,{status:'ok',text});
          return;
        }
        if (!failures) void progress(this,r);
        await sleep(this.pollMs*(failures?5:Date.now()-r.at>30000?3:1),null,{signal:this.controller.signal});
      }
    } catch { /* only report safe diagnostics; upstream errors can include private data */ }
    this.end(r,{status:'error',error:unverified});
  }

  emit(r,event) { this.link.emit({...r.base,...event}); }
  end(r,result) {
    if (r.ended || !r.started) return;
    detach(this,r);
    if (r.draft && result.status!=='ok') showDraft(this,r,'');
    r.ended = true;
    this.current.delete(r.agentId);
    this.emit(r,{type:'run.end',ms:Date.now()-r.at,...result});
  }
  close() {
    this.controller.abort();
    for (const r of this.current.values()) this.end(r,{status:'interrupted',error:unverified});
  }
}
