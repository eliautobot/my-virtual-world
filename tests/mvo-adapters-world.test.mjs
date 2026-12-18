// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// No account, network or provider is used by these World lifecycle fixtures.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../server/db.js';
import { SecretBox } from '../server/secrets.js';
import { Connections } from '../server/connections.js';
import { AgentProviders } from '../server/agent-providers.js';
import { Registry } from '../server/providers/registry.js';
import { connectionCaps } from '../server/providers/manifest.js';
import { prepareFiles } from '../server/providers/openclaw/file-drop.js';

const self = {account: {id:11}, role:'member'};
const someone = {account: {id:12}, role:'member'};
const added = ['agent-zero','letta','nanobot','paperclip','mausbot'];
const key = 'fixture-local-placeholder';
const server = 'https://test.invalid';
function fixture(t, kind, call = async()=>({})) {
  const dir = mkdtempSync(join(tmpdir(),'mvw-native-'));
  const store = openDb(dir);
  t.after(()=>{store.close(); rmSync(dir,{recursive:true,force:true});});
  const box = new SecretBox();
  box.setKeys([randomBytes(32)]);
  const registry = new Registry();
  const manifest = registry.manifest(kind);
  registry.adopt([manifest]);
  const host = {call};
  const connections = new Connections(store, {box, registry, host, can:(_,cap)=>cap==='connections.use'});
  const fields = {url:server};
  if (kind === 'paperclip') fields.companyId = '363c2a9a-24ab-42b2-b013-519174dd198f';
  const field = kind==='mausbot' ? 'pairCode' : 'secret';
  const c = connections.create(self,{kind, config:fields, secrets:{[field]:key}});
  const updates = [], announcements = [];
  const agents = {list:()=>[],create:(row)=>{updates.push(row);return {id:1}},update:()=>assert.fail('unexpected update')};
  const providers = new AgentProviders({connections,registry,host,agents,push:(_,message)=>announcements.push(message)});
  return {connections,providers,c,manifest,field,updates,announcements};
}

for(const kind of added) test(kind+': private connection, destination-bound credential and scrubbed status', t=>{
  const {connections,providers,c,field,announcements} = fixture(t,kind);
  assert.deepEqual(connections.visible(someone), []);
  assert.equal(connections.mayReachLocal(c),false);
  assert(!JSON.stringify(connections.view(self,c)).includes(key));
  assert.throws(()=>connections.update(self,c.id,{config:{url:'https://test.invalid/path'}}),{code:'bad_setting'});
  assert.throws(()=>connections.update(self,c.id,{config:{url:'https://other.invalid'}}),{code:'bad_setting'});
  assert.throws(()=>connections.update(self,c.id,{config:{url:'https://other.invalid'},secrets:{[field]:'new-placeholder',unknown:'x'}}),{code:'bad_setting'});
  assert.equal(connections.get(c.id).config.url,new URL(server).href);
  assert.equal(connections.secretsFor(c.id)[field],key);
  providers.onStatus({connectionId:c.id,kind,state:'error',detail:'Bad credential: '+key});
  assert.ok(!JSON.stringify(announcements).includes(key));
  assert.ok(!JSON.stringify(connections.get(c.id).status).includes(key));
  connections.update(self,c.id,{enabled:false});
  providers.onStatus({connectionId:c.id,kind,state:'connected'});
  assert.notEqual(connections.get(c.id).status?.state,'connected');
  assert.equal(providers.syncing.size,0);
});

test('old manual discovery cannot publish after a disable, even with a quick re-enable',async t=>{
  const late = Promise.withResolvers();
  const {providers,connections,c,updates} = fixture(t,'letta',()=>late.promise);
  const syncing = providers.syncAgents(c.id);
  connections.update(self,c.id,{enabled:false});
  connections.update(self,c.id,{enabled:true});
  late.resolve({agents:[{id:'agent-from-prior-credentials'}]});
  await syncing;
  assert.equal(updates.length,0);
  assert.equal(connections.listeners.size,0);
});

test('reject malformed discovery atomically, before creating or retiring desks',async t=>{
  let result;
  const {providers,c,updates} = fixture(t,'letta',()=>result);
  for (const agents of [null,[{id:'a'},{id:'a'}],[{id:'a'},{id:''}],[{id:17}]]) {
    result = {agents};
    await assert.rejects(providers.syncAgents(c.id),{code:'incompatible'});
    assert.equal(updates.length,0);
  }
});

test('management and generation controls are never implied by a provider name',async t=>{
  const {providers,c,manifest} = fixture(t,'letta',()=>assert.fail('a forbidden action reached the host'));
  const caps=connectionCaps(c,manifest);
  assert.equal(caps.stop,false); assert.equal(caps.approvals,false);
  await assert.rejects(providers.menu(self,c.id,'tools.approval',{}),{code:'chat_only'});
  await assert.rejects(providers.menu(someone,c.id,'agents.update',{}),{code:'not_found'});
  providers.isAnswering=()=>true;
  await assert.rejects(providers.reconnect(self,c.id),{code:'busy'});
});

test('the multi-user server cannot deliver into an implicit host workspace',async()=>{
  const l = {hello:{policy:{attachments:{maxBytes:10}}},grants:()=>true,request:()=>assert.fail('no filesystem probing')};
  await assert.rejects(prepareFiles(l,{canStageFiles:true,attachments:[{name:'x.blend',size:11,path:'/unused'}]}),{code:'too_large'});
});
