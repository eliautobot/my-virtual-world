// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ZeroChat, validContext } from '../server/providers/agent-zero/chat.js';
import { probe } from '../server/providers/agent-zero/native.js';

const key = 'xAz92a1P';
const answer = { context_id:key, response:'Final reply.' };
const input = { runId:'r1', agent:'desk1', agentKey:'main', sessionKey:'@new', input:'Say hi.' };
const log = (items = [], more = {}) => ({ context_id:key, log:{ total_items:items.length, start_position:0,
  returned_items:items.length, progress_active:false, items, ...more } });
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture(post = () => answer, read = () => log()) {
  const calls = [], events = [];
  const chat = new ZeroChat({
    config:{profile:'research',project:'example',lifetime:'72'}, connectionId:'conn1',
    emit:e => events.push(e),
    async request(path, options) {
      calls.push({ path, ...options });
      if (path === '/api_message') return post(options.body);
      if (path === '/api_log_get') return read(options.body);
      throw new Error('Unexpected path');
    },
  });
  return { chat, calls, events };
}
async function file(t, bytes = Buffer.from([0x50, 0x4b, 0, 0xff, 0x84, 0])) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'a0-test-'));
  t.after(() => fs.rm(dir, {recursive:true, force:true}));
  const local = path.join(dir, 'MVW-storage-private');
  await fs.writeFile(local, bytes);
  return { path:local, size:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex'), name:'ファイル <1> 🐈.zip' };
}

test('Agent Zero returns immediately; one terminal event binds only the server-assigned context', async () => {
  const pending = Promise.withResolvers();
  const { chat, calls, events } = fixture(() => pending.promise);
  assert.deepEqual(await chat.run(input), {runId:'r1'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/api_message');
  assert.equal(calls[0].method, 'POST');
  assert.ok(calls[0].timeoutMs > 120000);
  assert.deepEqual(calls[0].body, { message:'Say hi.', project_name:'example', agent_profile:'research', lifetime_hours:72 });
  assert.deepEqual(events, [{ type:'run.start', kind:'agent-zero', connectionId:'conn1', runId:'r1', agentKey:'desk1', input:'Say hi.' }]);
  await assert.rejects(chat.run(input), { code:'busy' });
  pending.resolve({ ...answer, token:'secret', internal:'private' });
  await tick();
  assert.equal(events.length, 2);
  assert.deepEqual(events[1], { kind:'agent-zero', connectionId:'conn1', runId:'r1', agentKey:'desk1',
    type:'run.end', status:'ok', text:'Final reply.', sessionKey:key, ms:events[1].ms });
  assert.equal(calls.length, 1);
});

test('Agent Zero continues only the exact context, without overriding native project/profile', async () => {
  const { chat, calls, events } = fixture();
  await chat.run({...input, sessionKey:key});
  await tick();
  assert.deepEqual(calls.map(c => c.path), ['/api_log_get', '/api_message']);
  assert.deepEqual(calls[0].body, { context_id:key, length:1 });
  assert.deepEqual(calls[1].body, { context_id:key, message:'Say hi.', lifetime_hours:72 });
  assert.equal(events[0].sessionKey, key);
  assert.equal(events[1].sessionKey, key);
});

test('Agent Zero rejects expired, mismatched and busy contexts before sending anything', async () => {
  for (const [read,code] of [
    [()=>{ throw Object.assign(new Error('secret'), {status:404}); }, 'not_found'],
    [()=>({...log(),context_id:'foreign'}), 'unavailable'],
    [()=>({context_id:key,log:{items:[]}}), 'unavailable'],
    [()=>log([], {progress_active:true}), 'busy'],
    [()=>{throw new Error('secret');}, 'unavailable'],
  ]) {
    const { chat,calls,events } = fixture(undefined,read);
    await assert.rejects(chat.run({...input,sessionKey:key}), err=>err.code===code && !err.message.includes('secret'));
    assert.deepEqual(calls.map(c=>c.path), ['/api_log_get']);
    assert.deepEqual(events, []);
  }
});

test('Agent Zero serializes local sends per existing context, including while preflight is pending', async () => {
  const pending = Promise.withResolvers();
  const { chat,calls } = fixture(()=>pending.promise);
  const first = chat.run({...input,sessionKey:key});
  await assert.rejects(chat.run({...input,sessionKey:key,runId:'r2'}), {code:'busy'});
  await first;
  await assert.rejects(chat.run({...input,sessionKey:key,runId:'r3'}), {code:'busy'});
  pending.resolve(answer);
  await tick();
  await chat.run({...input,sessionKey:key,runId:'r4'});
  assert.equal(calls.filter(c=>c.path==='/api_message').length, 2);
});

test('Agent Zero only looks up explicit valid IDs and never fabricates a remote chat list', async () => {
  const { chat,calls } = fixture();
  assert.deepEqual(await chat.sessions({}), {sessions:[]});
  for (const id of ['@new','a/b','../','abc?query','a#','file:foo','x'.repeat(129), 'x\n', 2, {}]) {
    assert.equal(validContext(id), false);
    await assert.rejects(chat.history({sessionKey:id}), {code:'not_found'});
    await assert.rejects(chat.sessions({sessionKey:id}), {code:'not_found'});
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(await chat.sessions({sessionKey:key}), {sessions:[{key,title:'Agent Zero · '+key,running:false}]});
  assert.equal(calls.length, 1);
});

test('Agent Zero projects only visible top-level user and response content from the native log', async () => {
  const items = [
    { type:'user', content:'question', timestamp:123.04, agentno:0, id:'hiddenID', kvps:{attachments:['secret-name']} },
    ...['agent','subagent','tool','progress','error','input','browser','mcp','code_exe'].map(type=>({type,content:'private'})),
    { type:'response', content:'private subordinate', agentno:1 },
    { type:'response', content:'reply', agentno:0, timestamp:456, kvps:{private:'private'} },
  ];
  const { chat } = fixture(undefined,()=>log(items,{progress_active:true,progress:'private'}));
  assert.deepEqual(await chat.history({sessionKey:key}), {
    messages:[{role:'user',text:'question',ts:123040},{role:'assistant',text:'reply',ts:456000}],
    running:true, authoritative:true,
  });
  const tail = fixture(undefined,()=>log(items,{start_position:7}));
  assert.equal((await tail.chat.history({sessionKey:key})).authoritative, false);
});

test('Agent Zero refuses malformed or cross-chat replies without retries or spilling server details', async () => {
  for (const data of [null,{}, {context_id:key,response:null}, {...answer, context_id:'other'},
    {...answer,context_id:'../x'},{...answer,response:''}, {...answer,response:{secret:'raw'}}]) {
    const { chat,events,calls } = fixture(()=>data);
    await chat.run({...input,sessionKey:key});
    await tick();
    assert.equal(events.length, 2);
    assert.equal(events[1].status, 'error');
    assert.equal(events[1].sessionKey, key);
    assert.doesNotMatch(JSON.stringify(events), /secret|other|Final reply/);
    assert.equal(calls.filter(c=>c.path==='/api_message').length, 1);
  }
});

test('Agent Zero transport loss or HTTP error never repeats api_message, leaks errors or claims cancellation', async () => {
  for (const status of [400,401,403,404,413,429,500,undefined]) {
    const { chat,calls,events } = fixture(()=>{ throw Object.assign(new Error('private KEY'), {status}); });
    await chat.run(input);
    await tick();
    assert.equal(calls.length, 1);
    assert.equal(events[1].status, 'error');
    assert.equal(events[1].sessionKey, undefined);
    assert.equal(events[1].refused === true, [400,401,403,404,413,429].includes(status));
    if (!events[1].refused) assert.match(events[1].error, /Contexts.*New chat/);
    assert.doesNotMatch(events[1].error, /private KEY|stopped/);
  }
});

test('Agent Zero disconnect interrupts one local wait only, ignores a late answer and never deletes a chat', async () => {
  const pending = Promise.withResolvers();
  const { chat,calls,events } = fixture(()=>pending.promise);
  await chat.run(input);
  chat.close();
  chat.close();
  assert.ok(calls[0].signal.aborted);
  pending.resolve(answer);
  await tick();
  assert.equal(events.length, 2);
  assert.equal(events[1].status, 'interrupted');
  assert.match(events[1].error, /may still be working/);
  await assert.rejects(chat.run(input), {code:'unavailable'});
  assert.deepEqual(calls.map(c=>c.path), ['/api_message']);
});

test('Agent Zero preflight interrupted by disconnect cannot subsequently send', async () => {
  const pending = Promise.withResolvers();
  const { chat,calls,events } = fixture(undefined,()=>pending.promise);
  const turn = chat.run({...input,sessionKey:key});
  await tick();
  chat.close();
  pending.resolve(log());
  await assert.rejects(turn, {code:'unavailable'});
  assert.deepEqual(events, []);
  assert.deepEqual(calls.map(c=>c.path), ['/api_log_get']);
});

test('Agent Zero preserves binary originals and uses unique private safe upload names; receipt follows native echo only', async t => {
  const f = await file(t);
  let body;
  const { chat,calls,events } = fixture(b=>{ body=b; return answer; }, ()=>{
    return log([{type:'user',content:body.message,kvps:{attachments:body.attachments.map(a=>a.filename)}}]);
  });
  assert.deepEqual(await chat.run({...input,input:'',attachments:[f,f,{...f,name:'scene.glb'},{...f,name:'noextension'}]}), {runId:'r1'});
  await tick();
  const files = body.attachments;
  assert.equal(new Set(files.map(f=>f.filename)).size, 4);
  assert.ok(body.message);
  assert.doesNotMatch(JSON.stringify(body), /MVW-storage-private/);
  for (const a of files) {
    assert.match(a.filename, /^mvo-[A-Za-z0-9_.-]+$/);
    assert.deepEqual(Buffer.from(a.base64, 'base64'), await fs.readFile(f.path));
  }
  assert.match(files[0].filename, /\.zip$/);
  assert.match(files[2].filename, /\.glb$/);
  assert.deepEqual(calls.map(c=>c.path), ['/api_message','/api_log_get']);
  assert.equal(calls[1].body.context_id, key);
  assert.deepEqual(events[1].fileDelivery, {native:4,shared:0});
  assert.equal(events[1].status, 'ok');
  assert.equal((await chat.history({sessionKey:key})).messages[0].text, '');
});

test('Agent Zero partial, mismatched, unavailable or untrusted log evidence never yields a receipt; retain reply and ID', async t => {
  const f = await file(t);
  for (const bad of ['partial','name','message','role','unavailable','foreign']) {
    let body;
    const { chat,events } = fixture(b=>{ body=b; return answer; }, ()=>{
      if (bad==='unavailable') throw new Error('private');
      const item = {type:'user',content:body.message,kvps:{attachments:body.attachments.map(a=>a.filename)}};
      if (bad==='partial') item.kvps.attachments.pop();
      if (bad==='name') item.kvps.attachments[0]='other';
      if (bad==='message') item.content='private';
      if (bad==='role') item.type='tool';
      return {...log([item]),...(bad==='foreign'?{context_id:'other'}:{})};
    });
    await chat.run({...input,attachments:[f,f]});
    await tick();
    assert.equal(events[1].status, 'error');
    assert.match(events[1].error, /did not confirm all attachments/);
    assert.equal(events[1].fileDelivery, undefined);
    assert.equal(events[1].text, answer.response);
    assert.equal(events[1].sessionKey, key);
  }
});

test('Agent Zero verifies exact v2.16 Unicode truncation, never an earlier receipt, partial prefix or subordinate', async t => {
  const f = await file(t);
  const text = '💡'.repeat(4491) + 'x'.repeat(31) + 'z'.repeat(10479);
  const clipped = '💡'.repeat(4491) + '\n\n<< 31 Characters hidden >>\n\n' + 'z'.repeat(10479);
  let body, prior;
  const {chat,events} = fixture(b=>{ body=b;return answer; },()=> {
    const current={type:'user',content:clipped,kvps:{attachments:body.attachments.map(x=>x.filename)}};
    if (!prior) { prior=current; return log([current]); }
    return log([prior, {...current,agentno:1}, {...current,content:text.slice(0,15000)},
      {...current,content:clipped.replace('31 Characters','30 Characters')}]);
  });
  await chat.run({...input,input:text,attachments:[f]});
  await tick();
  assert.equal(events[1].status,'ok');
  assert.equal(events[1].fileDelivery.native,1);
  assert.match(events[1].fileEcho,/^[a-f0-9]{64}$/);
  assert.equal((await chat.history({sessionKey:key})).messages[0].fileEcho,events[1].fileEcho);
  await chat.run({...input,runId:'r2',input:text,sessionKey:key,attachments:[f]});
  await tick();
  assert.equal(events[3].status,'error');
  assert.equal(events[3].fileDelivery,undefined);
  assert.equal(events[3].fileEcho,undefined);
});

test('Agent Zero rejects malformed, replaced, linked and oversized uploads before an API call', async t => {
  const f = await file(t);
  const { chat,calls,events } = fixture();
  const symlink = f.path+'-link';
  await fs.symlink(f.path,symlink);
  for (const override of [{path:symlink},{size:0},{sha256:'wrong'},{name:'a\nb'},{name:'folder/name'}, {name:'\ud800'}])
    await assert.rejects(chat.run({...input,attachments:[f,{...f,...override}]}), {code:'bad_attachment'});
  await assert.rejects(chat.run({...input,attachments:[f,{...f,size:24*1024*1024}]}), {code:'too_large'});
  await assert.rejects(chat.run({...input,attachments:Array(11).fill(f)}), {code:'bad_attachment'});
  await assert.rejects(chat.run({...input,input:' '}), {code:'bad_request'});
  assert.deepEqual(calls, []);
  assert.deepEqual(events, []);
});

test('Agent Zero preserves a known reply and ID even on disconnect during receipt verification', async t => {
  const f = await file(t);
  const pending = Promise.withResolvers();
  const { chat,calls,events } = fixture(undefined,()=>pending.promise);
  await chat.run({...input,attachments:[f]});
  await tick();
  assert.equal(calls[1].path, '/api_log_get');
  chat.close();
  pending.resolve(log());
  await tick();
  assert.equal(events.length, 2);
  assert.equal(events[1].status, 'error');
  assert.equal(events[1].sessionKey, key);
  assert.equal(events[1].text, answer.response);
  assert.equal(events[1].fileDelivery, undefined);
});

test('Agent Zero standard access streams only the exact existing-context public response, skipping prior and subordinate text',async()=>{
  const pending = Promise.withResolvers();
  const prior = {type:'response',content:'previous reply',agentno:0};
  const user = {type:'user',id:'user1',content:input.input,kvps:{attachments:[]}};
  const after = [prior,user,{type:'response',agentno:1,content:'private'},{type:'response',agentno:0,content:'Part'}];
  let i = 0;
  const {chat,events} = fixture(()=>pending.promise,()=>log(i++ ? after : [prior],{guid:'same'}));
  await chat.run({...input,sessionKey:key});
  try {
    await new Promise(resolve=>setTimeout(resolve,950));
    assert.equal(events.find(e=>e.type==='run.delta')?.text,'Part');
    assert.doesNotMatch(JSON.stringify(events),/private|previous reply/);
    await assert.rejects(chat.stop({runId:'r1'}),{code:'unsupported'});
    pending.resolve(answer);
    await tick();
    assert.equal(events.at(-1).text,'Final reply.');
  } finally { chat.close(); }
});

test('Agent Zero v2.16 journal updates are reduced to the requested numbered rows, in full order', async () => {
  const rows = Array.from({length:6},(_,no) => ({no,type:'response',content:'row '+no,agentno:0}));
  const read = () => log([rows[0],rows[5],rows[3],rows[4]],{start_position:3,total_items:6});
  const {chat} = fixture(undefined,read);
  const data = await chat.log(key,3);
  assert.deepEqual(data.items.map(x=>x.no),[3,4,5]);
  assert.equal(data.returned_items,3);
  for (const invalid of [[rows[3],rows[4]],[rows[3],rows[3],rows[5]],[rows[3],{},rows[5]]]) {
    const {chat} = fixture(undefined,()=>log(invalid,{start_position:3,total_items:6}));
    await assert.rejects(chat.log(key,3),{code:'unavailable'});
  }
});

test('Agent Zero diagnoses missing extension separately from a non-existent configured project',async()=>{
  for (const [op,status,code] of [['probe',404,'incompatible'],['probe',501,'incompatible'],['info',404,'bad_request']]) {
    const config = {enhanced:'on',project:'example'};
    const request = async (path,{body})=>{
      assert.equal(path,'/mvo');
      if (op===body.op) throw Object.assign(Error('private'),{status});
      return {protocol:body.protocol,version:1};
    };
    await assert.rejects(probe({config,request}),err=>err.code===code && !err.message.includes('private'));
  }
});

test('Agent Zero retains safe authorization and rate-limit errors on log preflight, without sending',async()=>{
  for (const [status,code] of [[401,'unauthorized'],[403,'forbidden'],[429,'rate_limit']]) {
    const {chat,calls} = fixture(undefined,()=>{throw Object.assign(Error('private'),{status});});
    await assert.rejects(chat.run({...input,sessionKey:key}),err=>err.code===code && !err.message.includes('private'));
    assert.deepEqual(calls.map(c=>c.path),['/api_log_get']);
  }
});
