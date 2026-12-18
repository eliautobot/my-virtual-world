// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectSession } from '../server/providers/openclaw/inspect.js';

const target = { agentId:'qa', key:'agent:qa:main' };
function fixture(session = target) {
  const calls = [];
  const data = {
    'sessions.describe': {session},
    'sessions.files.list': { entries:[{kind:'directory',name:'child',path:'demo/child',content:'never'}] },
    'sessions.diff': {files:[{path:'sample',status:'edited',diff:'never'}], additions:3},
    'sessions.processes.list': {processes:[{name:'test',status:'running',tail:'never'}]},
    'sessions.branches.list': {branches:[{label:'Example branch',active:true,root:'never'}]},
  };
  return { calls, request:async (m,q) => { calls.push([m,q]); return data[m]; } };
}
test('four allowlisted metadata reads exclude process output, contents, raw diffs and roots', async () => {
  const link = fixture();
  for (const section of ['files','changes','processes','branches']) {
    const r = await inspectSession(link,{...target,section,path:'demo'});
    assert.equal(r.rows.length,1);
    assert.ok(r.rows[0].name);
    assert.doesNotMatch(JSON.stringify(r),/never/);
  }
  assert.deepEqual(link.calls[1][1],{agentId:'qa',sessionKey:target.key,path:'demo'});
  assert.equal(link.calls[3][1].summaryOnly,true);
  assert.deepEqual(link.calls[5][1],target);
});
test('session inspector rejects unrelated agents, parent paths and unknown operations', async () => {
  const link = fixture({ ...target,agentId:'other' });
  await assert.rejects(inspectSession(link,{...target,section:'files'}));
  assert.equal(link.calls.length,1);
  for (const path of ['../demo','/demo','a/../demo','C:\\demo']) await assert.rejects(inspectSession(link,{...target,section:'files',path}));
  assert.equal(link.calls.length,1);
  const a = fixture();
  await assert.rejects(inspectSession(a,{...target,section:'sessions.files.set'}));
  assert.equal(a.calls.length,1);
});
