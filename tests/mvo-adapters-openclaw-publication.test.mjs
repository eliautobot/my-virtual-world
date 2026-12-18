// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicationCall } from '../server/providers/openclaw/publication.js';

const target = { key:'agent:desk:older', agentId:'desk', sessionId:'sid' };
const requestId = '64446bba-7767-4831-99a8-acd9a1acbb64', other = '8c613c49-915e-43dd-8f61-392b4f5f7fba';
const published = { requestId, status:'published', repository:'demo/repo', branch:'work/item-3', headCommit:'a'.repeat(40),
  url:'https://github.com/demo/repo/pull/121', effect:{kind:'pull_request',status:'observed',url:'not-for-browser'},
  publisher:{login:'not-for-browser'}, message:'not-for-browser' };
const read = (link,p={},access='full',method='session.publishStatus') => publicationCall(link,method,{...target,...p},access);
function gateway() {
  return { calls:[], offers:()=>true, grants:s=>s==='operator.admin', session:{...target,lifecycleRevision:'1'}, receipt:published,
    async request(method,args,opts) {
      this.calls.push({method,args,opts});
      if (method === 'sessions.describe') return {session:this.session};
      if (method !== 'sessions.github.readiness') throw new Error('must not touch GitHub');
      if (this.change) this.session={...this.session,lifecycleRevision:'2'};
      if (this.offline) throw new Error('not-for-browser');
      return { policy:{read:'admitted'}, request:{kind:'observed',selection:args.requestId?'exact':'current',receipt:this.receipt},...this.override };
    } };
}
test('shared publication lookup is session-bound and uses only observation methods',async()=>{
  const link=gateway();
  const data=await read(link,{requestId,workspacePath:'ignored',selection:{source:'personal'},title:'ignored'});
  assert.deepEqual(link.calls.map(c=>c.method),['sessions.describe','sessions.github.readiness','sessions.describe']);
  assert.deepEqual(link.calls[1],{method:'sessions.github.readiness',args:{agentId:'desk',sessionKey:target.key,requestId},opts:{againMs:0}});
  assert.deepEqual(data,{requestId,status:'published',number:121,repository:'demo/repo',branch:'work/item-3',headCommit:published.headCommit,
    effect:{kind:'pull_request',status:'observed'}});
});
test('latest receipt is explicit; no current request is distinct from unknown',async()=>{
  const link=gateway();
  assert.equal((await read(link)).requestId,requestId);
  assert.deepEqual(link.calls[1].args,{agentId:'desk',sessionKey:target.key});
  link.override={request:{kind:'none',selection:'current'}};
  assert.deepEqual(await read(link),{status:'none'});
  await assert.rejects(read(link,{requestId}),{code:'unavailable'});
  link.override={request:{kind:'unknown',reason:'unavailable'}};
  await assert.rejects(read(link),{code:'unavailable'});
});
test('chat-only, wrong identity, unsupported methods and malformed IDs stop before the gateway',async()=>{
  const link=gateway();
  await assert.rejects(read(link,{},'chat'),{code:'forbidden'});
  await assert.rejects(read(link,{agentId:'other'}),{code:'bad_request'});
  await assert.rejects(read(link,{requestId:'not a uuid'}),{code:'bad_request'});
  await assert.rejects(read(link,{},'full','session.publishPR'),{code:'unsupported'});
  link.offers=()=>false;
  await assert.rejects(read(link),{code:'unsupported'});
  link.grants=()=>false;
  await assert.rejects(read(link),{code:'forbidden'});
  assert.deepEqual(link.calls,[]);
});
test('stale sessions, mismatched selections and unauthorized reads do not return a receipt',async()=>{
  const link=gateway();
  await assert.rejects(read(link,{sessionId:'replaced'}),{code:'conflict'});
  await assert.rejects(read(link,{revision:'2'}),{code:'conflict'});
  await assert.rejects(read(link,{requestId:other}),{code:'unavailable'});
  for (const override of [{sessionKey:'agent:desk:other'},{policy:{read:'unknown'}},
    {request:{kind:'observed',selection:'current',receipt:published}}]) {
    link.override=override;
    await assert.rejects(read(link,{requestId}),{code:'unavailable'});
  }
  link.override={};link.change=true;
  await assert.rejects(read(link),{code:'conflict'});
});
test('only canonical GitHub PRs matching the observed repo can be linked',async()=>{
  const link=gateway();
  for (const url of ['https://github.com/foo/bar/pull/121','https://github.com/demo/repo/pull/121?token=not-for-browser',
    'https://github.com@other.invalid/demo/repo/pull/121','javascript:alert()']) {
    link.receipt={...published,url};
    assert.equal((await read(link)).number,undefined);
  }
  link.receipt={...published,repository:'../outside',branch:'/path',headCommit:'private'};
  assert.deepEqual(await read(link),{requestId,status:'published',effect:{kind:'pull_request',status:'observed'}});
});
test('pending, failed and ambiguous results never publish or expose raw errors',async()=>{
  const link=gateway();
  for(const status of ['requested','publishing','failed']) {
    link.receipt={...published,status,effect:{kind:'push',status:'dispatched',url:'not-for-browser'}};
    assert.deepEqual(await read(link),{requestId,status,effect:{kind:'push',status:'dispatched'}});
  }
  link.receipt={...published,status:'needs_confirmation'};
  await assert.rejects(read(link),{code:'unavailable'});
  link.offline=true;
  await assert.rejects(read(link),e=>e.code==='unavailable'&&!e.message.includes('not-for-browser'));
  assert.equal(link.calls.filter(c=>c.method==='sessions.github.readiness').length,5);
  assert.ok(link.calls.every(c=>['sessions.describe','sessions.github.readiness'].includes(c.method)));
});
