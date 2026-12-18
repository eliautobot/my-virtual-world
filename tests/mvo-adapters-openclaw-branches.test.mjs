// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { branchCall } from '../server/providers/openclaw/branches.js';

const target = { key:'agent:desk:older', agentId:'desk', sessionId:'qa-1', revision:'r1' };
const list = 'sessions.branches.list', change = 'sessions.branches.switch';
function gateway() {
  return {
    calls:[], grants:scope => scope === 'operator.admin', offers:() => true, connectionId:'a', hellos:1,
    session:{ ...target, lifecycleRevision:'r1' },
    branches:[{ leafEntryId:'private-one', headline:'Plan', messageCount:3, active:true },
      { leafEntryId:'private-two', headline:'Second', messageCount:6, active:false, updatedAt:'2026-12-12T03:12:33Z', private:'never' }],
    async request(method, args, options) {
      this.calls.push({method,args,options});
      if (method === 'sessions.describe') return {session:this.session};
      if (method === list) return {branches:this.branches,...this.response};
      if (method !== change) throw new Error('Unexpected request');
      if (this.onChange) return this.onChange();
      for (const b of this.branches) b.active = b.leafEntryId === args.leafEntryId;
      this.session.lifecycleRevision = 'r2';
      return {};
    },
  };
}
const read = (g, p=target, access='full') => branchCall(g,'session.listBranches',p,access);
const switchTo = (g,choice,access='full') => branchCall(g,'session.switchBranch',{...target,choice},access);
const select = async g => (await read(g)).rows[1].choice;
const writes = g => g.calls.filter(c => c.method === change);
test('switch uses a signed choice, exact RPC and verifies active tip on the same chat at its new revision', async () => {
  const g=gateway(), data=await read(g);
  assert.deepEqual(g.calls[1].args,{sessionKey:target.key,agentId:target.agentId});
  assert.equal(data.rows[0].choice,undefined);
  assert.equal(data.rows[1].name,'Second');
  assert.match(data.rows[1].choice,/^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(data),/private-|never/);
  const done=await switchTo(g,data.rows[1].choice);
  assert.deepEqual(writes(g),[{method:change,args:{sessionKey:target.key,agentId:target.agentId,leafEntryId:'private-two'},options:{againMs:0,timeoutMs:15000}}]);
  assert.equal(done.verified,true);
  assert.equal(done.revision,'r2');
  assert.equal(done.rows[1].active,true);
  assert.ok(done.rows[0].choice);
  await assert.rejects(switchTo(g,data.rows[1].choice),{code:'conflict'});
  assert.equal(writes(g).length,1);
});
test('requires full admin, offered RPCs and an opaque selection, never takes a raw tip', async () => {
  const g=gateway();
  await assert.rejects(read(g,target,'chat'),{code:'forbidden'});
  await assert.rejects(switchTo(g,'private-two','chat'),{code:'forbidden'});
  await assert.rejects(switchTo(g,'private-two'),{code:'bad_request'});
  g.grants=()=>false;
  await assert.rejects(switchTo(g,'0'.repeat(64)),{code:'forbidden'});
  assert.equal(g.calls.length,0);
  g.grants=()=>true;
  g.offers=m=>m!==change;
  assert.equal(await select(g),undefined);
  await assert.rejects(switchTo(g,'0'.repeat(64)),{code:'unsupported'});
  assert.equal(writes(g).length,0);
});
test('refuses cross-connection, stale, renamed and replaced choices without sending a mutation', async () => {
  for (const alter of [g=>g.session.sessionId='new',g=>g.session.lifecycleRevision='new',g=>g.session.key='other',
    g=>g.session.agentId='other',g=>g.hellos++,g=>g.connectionId='other',g=>g.branches[1].headline='other',
    g=>g.branches[0].leafEntryId='new',g=>g.branches[1].leafEntryId='new',g=>g.response={sessionKey:'other'}]) {
    const g=gateway(), choice=await select(g);
    alter(g);
    await assert.rejects(switchTo(g,choice),{code:'conflict'});
    assert.equal(writes(g).length,0);
  }
  const other=gateway();
  await assert.rejects(switchTo(other,await select(gateway())),{code:'conflict'});
  assert.equal(writes(other).length,0);
});
test('archived, running, queued or ambiguous chats and partial lists stay read-only', async () => {
  for (const alter of [g=>g.session.archived=true,g=>g.session.status='queued',g=>g.session.inFlightRun=true,
    g=>g.session.activeRunIds=['i'],g=>g.session.hasActiveRun=true,g=>g.branches[0].active=false,
    g=>g.branches[1].active=true,g=>g.response={truncated:true}]) {
    const g=gateway(), choice=await select(g);
    alter(g);
    const readOnly=await read(g);
    assert.ok(readOnly.notice);
    assert.ok(readOnly.rows.every(r=>!r.choice));
    await assert.rejects(switchTo(g,choice),{code:'conflict'});
    assert.equal(writes(g).length,0);
  }
});
test('rejects a duplicate or malformed branch ID', async () => {
  for (const id of ['private-one','', ' private-two', null]) {
    const g=gateway(); g.branches[1].leafEntryId=id;
    await assert.rejects(read(g),{code:'provider_error'});
  }
});
test('a lost response, bad receipt, wrong active tip or changed session is never called success or retried', async () => {
  for (const simulate of [()=>{throw new Error('private-two');},()=>({ok:false}),()=>({}),
    g=>{g.session.sessionId='new';g.branches[0].active=false;g.branches[1].active=true;return {};}]) {
    const g=gateway(); g.onChange=()=>simulate(g);
    await assert.rejects(switchTo(g,await select(g)),e=>e.code==='unconfirmed' && !/private-/.test(e.message));
    assert.equal(writes(g).length,1);
  }
});
test('two overlapping confirmations produce one switch', async () => {
  const g=gateway(), choice=await select(g);
  const outcomes=await Promise.allSettled([switchTo(g,choice),switchTo(g,choice)]);
  assert.equal(outcomes[0].value.verified,true);
  assert.equal(outcomes[1].reason.code,'conflict');
  assert.equal(writes(g).length,1);
});
