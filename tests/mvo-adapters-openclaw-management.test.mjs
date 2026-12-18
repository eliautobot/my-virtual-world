// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { projectCall, PROJECT_CALLS } from '../server/providers/openclaw/project-manager.js';
import { profileCall } from '../server/providers/openclaw/profiles.js';
import { MENU_WRITE, MENU_READ } from '../server/providers/openclaw/menu.js';

const target={key:'agent:desk:older',agentId:'desk',sessionId:'previous',revision:'r1'};
const projectId='studio', path='/data/qa/studio', name='Studio', secret='NEVER-SHARE';
const fixture=()=>{
  const item={id:projectId,source:'registered',displayName:name,repoRoot:path,originUrl:secret};
  const session={...target,lifecycleRevision:'r1'};
  const profile={id:'user1',updatedAt:11,displayName:'Example',emails:[secret],githubIdentity:{login:secret},effectiveRole:'member',roleSource:'assigned'};
  const checkout={path:'lib/fixture',commit:'c'.repeat(40),unsavedFiles:3};
  const calls=[], gateway={
    grants:()=>true,offers:()=>true,connectionId:'test',hellos:1,
    async request(m,p,options) {
      calls.push({m,p,options});
      if (m==='projects.list') return {projects:[item,{id:'workspace:desk',source:'workspace'},{id:'hidden',source:'observed'}]};
      if (m==='projects.moveSessionOptions') return {available:true,projects:[{id:item.id,name:item.displayName,checkouts:[checkout,{path:'../bad'}, {path:'.git'}]},{id:'missing',checkouts:[]}]};
      if (m==='sessions.describe') return {session:{...session}};
      if (m==='users.list') return {profiles:[profile,{id:'masked',displayName:'user@example.net',updatedAt:12},{id:'merged',displayName:secret,mergedInto:'user1'}]};
      if (this.reject) throw new Error(secret);
      if (m==='projects.register') return item;
      if (m==='projects.rename') return {...item,displayName:item.displayName=p.name};
      if (m==='users.setDisplayName') return {profile:{...profile,displayName:profile.displayName=p.displayName}};
      if (m==='projects.moveSession') {
        if(!this.noMove) session.projectId=p.projectId;
        return {status:'moved',projectId:p.projectId,...(p.checkout?{carried:checkout}:{})};
      }
      throw new Error('Unexpected method '+m);
    }
  };
  const run=(m,p={},access='full')=>(m.startsWith('profile.') ? profileCall : projectCall)(gateway,m,p,access);
  const choices=async()=> (await run('project.destinations',target)).projects[0].options;
  return {gateway,run,calls,item,checkout,session,choices,profile};
};
test('project and profile controls are isolated from raw RPC and Chat only access',async()=>{
  const f=fixture();
  for (const m of [...PROJECT_CALLS,'profile.list','profile.rename']) {
    assert.ok(![...MENU_WRITE,...MENU_READ].includes(m));
    await assert.rejects(f.run(m,{},'chat'),{code:'forbidden'});
  }
  f.gateway.grants=()=>false;
  await assert.rejects(f.run('profile.list'),{code:'forbidden'});
  await assert.rejects(f.run('project.catalog'),{code:'forbidden'});
  f.gateway.grants=()=>true;f.gateway.offers=()=>false;
  await assert.rejects(f.run('project.register',{path,name}),{code:'unsupported'});
  assert.equal(f.calls.length,0);
});
test('registration uses an explicit Git path, not an address, traversal, hidden path or user-supplied extra params',async()=>{
  const f=fixture();
  for(const invalid of ['','/','relative','/test/../repo','/test/.ssh','https://example.org/repo','//share/repo','file:///example','/test/\0']) {
    await assert.rejects(f.run('project.register',{name,path:invalid}),{code:'bad_request'});
  }
  assert.equal(f.calls.length,0);
  const r=await f.run('project.register',{path,name,gitUrl:secret,agentId:'other'});
  assert.deepEqual(f.calls[0],{m:'projects.register',p:{path,name},options:{againMs:0,timeoutMs:18000}});
  assert.equal(f.calls[1].m,'projects.list');
  assert.ok(r.verified);assert.doesNotMatch(JSON.stringify(r),/NEVER-SHARE|data|originUrl/);
});
test('registry rename tied to gateway generation, checkout identity and name; no lost-receipt retry',async()=>{
  const f=fixture(), view=await f.run('project.catalog');
  assert.equal(view.projects.length,1);
  const params={projectId,revision:view.projects[0].revision,name:'Renamed'};
  f.item.repoRoot='/different';
  await assert.rejects(f.run('project.rename',params),{code:'conflict'});
  f.item.repoRoot=path; f.gateway.hellos++;
  await assert.rejects(f.run('project.rename',params),{code:'conflict'});
  params.revision=(await f.run('project.catalog')).projects[0].revision;
  assert.equal((await f.run('project.rename',params)).project.name,'Renamed');
  f.gateway.reject=true;
  await assert.rejects(f.run('project.register',{path,name}),e=>e.code==='unconfirmed' && !e.message.includes(secret));
  assert.equal(f.calls.filter(x=>x.m==='projects.register').length,1);
});
test('project moves send only the gateway-offered checkout or no checkout, preserving session and agent',async()=>{
  for(const i of [0,1]) {
    const f=fixture(), options=await f.choices();
    assert.equal(options.length,2);
    assert.doesNotMatch(JSON.stringify(options),/lib\/|NEVER-SHARE/);
    const args={...target,projectId,choice:options[i].choice,checkout:'attacker',sessionKey:'other'};
    const r=await f.run('project.move',args);
    assert.deepEqual(r,{verified:true,projectId});
    const call=f.calls.find(x=>x.m==='projects.moveSession');
    assert.deepEqual(call.p,{agentId:target.agentId,sessionKey:target.key,projectId,...(i?{checkout:f.checkout.path}:{})});
    assert.equal(call.options.againMs,0);
    assert.equal(f.calls.at(-1).m,'sessions.describe');
    await assert.rejects(f.run('project.move',args),{code:'conflict'});
    assert.equal(f.calls.filter(x=>x.m==='projects.moveSession').length,1);
  }
});
test('moves fail closed for stale session, working chat, new checkout state or changed binding',async()=>{
  for(const edit of [f=>f.session.lifecycleRevision='r2',f=>f.session.hasActiveRun=true,f=>f.session.isMain=true,
    f=>f.session.sessionId='new',f=>f.session.projectId='another',f=>f.session.archived=true,f=>f.checkout.commit='b'.repeat(40),
    f=>f.checkout.unsavedFiles++,f=>f.item.repoRoot='other',f=>f.gateway.hellos++,f=>f.session.agentId='other']) {
    const f=fixture(), choice=(await f.choices())[1].choice;edit(f);
    await assert.rejects(f.run('project.move',{...target,projectId,choice}));
    assert.ok(!f.calls.some(x=>x.m==='projects.moveSession'));
  }
});
test('no move is reported without readback; simultaneous changes cannot race the same connection',async()=>{
  const f=fixture(), args={...target,projectId,choice:(await f.choices())[0].choice};
  f.gateway.noMove=true;
  const r=await Promise.allSettled([f.run('project.move',args),f.run('project.move',args)]);
  assert.deepEqual(r.map(x=>x.reason.code),['unconfirmed','conflict']);
  assert.equal(f.calls.filter(x=>x.m==='projects.moveSession').length,1);
});
test('profile names and roles do not reveal identities, merged accounts, or grant role edits',async()=>{
  const f=fixture(), view=await f.run('profile.list');
  assert.doesNotMatch(JSON.stringify(view),/NEVER-SHARE|user1|@|githubIdentity|merged/);
  assert.equal(view.profiles.length,2);
  assert.equal(view.profiles[1].choice,undefined);
  const args={name:'Demo',choice:view.profiles[0].choice,profileId:'other',role:'admin'};
  assert.ok((await f.run('profile.rename',args)).verified);
  const call=f.calls.find(x=>x.m==='users.setDisplayName');
  assert.deepEqual(call.p,{profileId:'user1',displayName:'Demo'});assert.equal(call.options.againMs,0);
  await assert.rejects(f.run('profile.rename',args),{code:'conflict'});
  await assert.rejects(f.run('profile.setRole',args),{code:'unsupported'});
  assert.equal(f.calls.filter(x=>x.m==='users.setDisplayName').length,1);
});
