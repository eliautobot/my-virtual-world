// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// Isolated Paperclip Agent Chat contract double. Never contact a real board.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id,createHash} from 'node:crypto';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {PaperChat} from '../server/providers/paperclip/chat.js';

function board(options={}) {
  const companyId=id(),userId='operator',agentKey=id(),issueId=id(),runId=id();
  const path='/companies/'+companyId+'/chats/'+agentKey, comments='/issues/'+issueId+'/comments';
  const issue={id:issueId,companyId,conversationUserId:userId,conversationAgentId:agentKey,
    title:'Company chat',conversationState:'waiting',...options.issue};
  const p={agentKey,agent:'office-agent',sessionKey:'@new',runId:'r-'+id(),input:'Hello'};
  const base={companyId,issueId,createdAt:'2026-12-14T17:14:24Z'};
  const reply={...base,id:id(),authorType:'agent',authorAgentId:agentKey,authorUserId:null,
    body:'Result',createdByRunId:runId,...options.reply};
  const calls=[],events=[],receipts=[],files=[];
  let complete;
  const done=new Promise(resolve=>{complete=resolve;});
  let exists=!options.empty, polling=0;
  const link={
    connectionId:'one',config:{companyId},userId,
    emit(e){events.push(e);if(e.type==='run.end') complete(e);},
    async request(url,{method='GET',body,multipart}={}) {
      calls.push([method,url,body]);
      if (url===path) {if (method==='POST') exists=true;return exists?issue:null;}
      if (url==='/companies/'+companyId+'/issues/'+issueId+'/attachments' && multipart) {
        const row={id:id(),issueId,companyId,createdByUserId:userId,issueCommentId:null,
          byteSize:options.file.size,sha256:options.file.sha256};
        files.push(row);
        return row;
      }
      if (url==='/issues/'+issueId+'/attachments') return options.unbound?[]:files;
      if (url===comments && method==='POST') {
        const c={...base,id:id(),authorType:'user',authorUserId:userId,
          authorAgentId:null,clientRequestId:body.clientRequestId,body:body.body,...options.receipt};
        receipts.push(c);
        for (const file of files) if (body.attachmentIds.includes(file.id)) file.issueCommentId=c.id;
        if (options.uncertain) throw Object.assign(new Error('PRIVATE ERROR'),{status:500});
        return c;
      }
      if (url===comments+'?order=desc&limit=200') return options.history?.(reply,receipts) || [reply,...receipts];
      if (url===comments+'?after='+receipts.at(-1)?.id+'&order=asc&limit=100') {
        if (polling++<(options.wait ?? 0)) return [];
        return options.rows?.(reply,receipts) || [reply];
      }
      if (url==='/heartbeat-runs/'+runId) return {id:runId,companyId,agentId:agentKey,status:'succeeded',
        contextSnapshot:{issueId,wakeCommentId:receipts.at(-1).id,...options.context},...options.run};
      throw Error('Unexpected route: '+url);
    },
  };
  const chat=new PaperChat(link,{timeoutMs:options.timeoutMs??1000,pollMs:5});
  return {p,issue,chat,events,done,calls,receipts,files,path,comments,reply};
}

test('history and discovery never create chats, and a missing exact target never becomes a new one',async()=>{
  const {p,chat,calls}=board({empty:true});
  assert.deepEqual(await chat.sessions({agentKey:p.agentKey}),{sessions:[]});
  await assert.rejects(chat.run({...p,sessionKey:id()}),{code:'not_found'});
  await assert.rejects(chat.history({...p,sessionKey:id()}),{code:'not_found'});
  assert(calls.every(([m])=>m==='GET'));
});
test('first explicit send ensures the one native issue; exact follow-up uses a fresh clientRequestId',async()=>{
  const b=board({empty:true,wait:1});
  const result=await b.chat.run(b.p);
  assert.equal(result.sessionKey,b.issue.id);
  assert.equal(b.events[0].type,'run.start');
  assert.equal(b.events[1].type,'run.status');
  assert.deepEqual(b.calls.slice(0,3).map(([m,p])=>[m,p]),[['GET',b.path],['POST',b.path],['POST',b.comments]]);
  await assert.rejects(b.chat.run({...b.p,runId:'duplicate'}),{code:'busy'});
  const end=await b.done;
  assert.equal(end.status,'ok');
  assert.equal(end.text,'Result');
  assert.equal(end.agentKey,'office-agent');
  const opened=await b.chat.sessions({...b.p,sessionKey:b.issue.id});
  assert.equal(opened.sessions[0].key,b.issue.id);
  assert.equal(opened.sessions[0].title,'Company chat');
  await b.chat.run({...b.p,runId:'r2',sessionKey:b.issue.id});
  assert.equal(b.receipts.length,2);
  assert.notEqual(b.receipts[0].clientRequestId,b.receipts[1].clientRequestId);
  assert.equal(b.calls.filter(([m,p])=>m==='POST' && p===b.path).length,1);
  b.chat.close();
});
for (const key of ['companyId','conversationAgentId','conversationUserId','id']) {
  test('reject a mismatched native '+key+' before reading or sending',async()=>{
    const b=board({issue:{[key]:id()}});
    const p={...b.p,sessionKey:b.reply.issueId};
    await assert.rejects(b.chat.run(p),{code:'not_found'});
    await assert.rejects(b.chat.history(p),{code:'not_found'});
    await assert.rejects(b.chat.sessions(p),{code:'not_found'});
    assert(b.calls.every(([m,u])=>m==='GET'&&u===b.path));
  });
}
test('reject reset, path substitution, local file limit and occupied conversation before a write',async()=>{
  const {chat,p,calls}=board({issue:{conversationState:'active'}});
  await assert.rejects(chat.run({...p,input:' /new\n'}),{code:'bad_request'});
  await assert.rejects(chat.run({...p,sessionKey:'../other'}),{code:'not_found'});
  await assert.rejects(chat.run({...p,agentKey:'../other'}),{code:'not_found'});
  await assert.rejects(chat.run({...p,attachments:[{name:'large.zip',size:15*1024*1024}]}),{code:'too_large'});
  assert.equal(calls.length,0);
  await assert.rejects(chat.run(p),{code:'busy'});
  assert.equal(calls.length,1);
});
test('post-commit failure or invalid receipt never replays the comment or starts a spurious run',async()=>{
  for (const options of [{uncertain:true},...['clientRequestId','authorUserId','authorType','body','companyId','issueId'].map(key=>({receipt:{[key]:id()}}))]) {
    const b=board(options);
    await assert.rejects(b.chat.run(b.p),e=>e.code==='run_uncertain' && !e.message.includes('PRIVATE'));
    assert.equal(b.receipts.length,1);
    assert.equal(b.events.length,0);
  }
});
test('history omits quick receipts, deleted rows, other people and peer agents; only the matched run answers',async()=>{
  const mixed=(reply,receipts)=>[
    {...reply,id:id(),body:'secret',origin:'fast_response'},
    {...reply,id:id(),body:'secret',deletedAt:new Date()},
    {...reply,id:id(),body:'secret',authorAgentId:id()},reply,
    {...receipts[0],id:id(),body:'secret',authorUserId:'other'},...receipts];
  const b=board({history:mixed,rows:(reply,receipts)=>mixed(reply,receipts).slice(0,4)});
  await b.chat.run(b.p);
  assert.equal((await b.done).text,'Result');
  const h=await b.chat.history({...b.p,sessionKey:b.issue.id});
  assert.deepEqual(h.messages.map(m=>m.text),['Hello','Result']);
  assert(!JSON.stringify([h,b.events]).includes('secret'));
});
test('never claim an uncorrelated, failed, coalesced or superseded answer',async()=>{
  for (const bad of [
    {reply:{createdByRunId:null}}, {context:{wakeCommentId:id()}},
    {context:{issueId:id()}},{context:{wakeCommentIds:[id()]}},
    {run:{status:'failed'}},{run:{companyId:id()}},{run:{agentId:id()}},
    {rows:(reply,receipts)=>[{...receipts[0],id:id()},reply]},
    {reply:{issueId:id()}},{reply:{companyId:id()}},{reply:{origin:'fast_response'}},
  ]) {
    const b=board({...bad,timeoutMs:20});
    await b.chat.run(b.p);
    const end=await b.done;
    assert.equal(end.status,'error');
    assert(!end.text);
    assert.equal(b.receipts.length,1);
  }
});
test('disconnect interrupts only the MVW wait; no remote stop, reset, delete or duplicate event',async()=>{
  const b=board({wait:10});
  await b.chat.run(b.p);
  b.chat.close();
  b.chat.close();
  assert.equal((await b.done).status,'interrupted');
  assert.equal(b.events.filter(e=>e.type==='run.end').length,1);
  assert.deepEqual(b.calls.filter(([m])=>m!=='GET').map(c=>c[1]),[b.comments]);
});
test('attachment acceptance requires a saved comment receipt plus a matching binding',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'board-file-'));
  try {
    const path=join(dir,'a.zip'),bytes=Buffer.from([80,75,0,255]);
    await writeFile(path,bytes);
    const file={path,name:'a.zip',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    for (const unbound of [false,true]) {
      const b=board({file,unbound});
      const sent=b.chat.run({...b.p,input:'',attachments:[file]});
      if (unbound) await assert.rejects(sent,{code:'run_uncertain'});
      else {
        const result=await sent;
        assert.deepEqual(result.fileDelivery,{native:1,shared:0});
        assert.equal(result.fileEcho,createHash('sha256').update(b.receipts[0].body).digest('hex'));
        assert.equal((await b.done).status,'ok');
      }
      assert.equal(b.receipts.length,1);
      assert.equal(b.files[0].issueCommentId,b.receipts[0].id);
    }
  } finally {await rm(dir,{recursive:true,force:true});}
});
