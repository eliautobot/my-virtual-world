// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Floors added or taken out between others (server/world/edit.js bld.floorAdd / bld.floorDel; 2026-11-30, the product
// owner: "delete a specific floor ... keep a floor above"; "add a new second floor, and then floor two moves up to three
// ... renumbered automatically"): on a building its account holds, a floor goes in above any floor and the floors above
// move up; any floor but the street floor comes out and the floors above move down — the floors' own layouts and names
// with them, and whatever names a floor by its number: an agent's work and what its desk pays, its Home Base floor, a
// flat's record. Undo puts it all back. Not on someone else's building; not the street floor; not past the zoning's floors.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, tempDir } from '../tools/lib/testserver.mjs';
import { giveBuilding } from './helpers/own-lot.mjs';
import { CATALOG } from '../shared/catalog.js';

let s, owner, ann, bob, nova, hers, flats;
const world = async who => (await who.get('/api/world')).json.world;
const deskOn = (w, B, f) => w.levels[B.lv[f]]?.items.find(it => CATALOG[it.t]?.slots?.some(x => x.use === 'work'));

before(async () => {
  const dir = tempDir('mvw-floors-between-');
  await (await startServer({ data: dir, population: 120 })).stop({ keepData: true });
  const rb = spawnSync(process.execPath, ['tools/wp4/rebuild-city.mjs', '--data', dir, '--server-stopped', '--nx', '3', '--nz', '2'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(rb.status, 0, rb.stderr);
  s = await startServer({ data: dir, population: 120 });
  owner = await ownerSession(s);
  assert.equal((await owner.post('/api/permissions', { cap: 'agents.manage', min: 'member' })).status, 200);
  ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann', role: 'member' });
  bob = await userSession(s, owner, { login: 'bob', displayName: 'Bob', role: 'member' });
  const n = await ann.post('/api/agents', { name: 'Nova', emoji: '🚀', role: 'Developer' });
  assert.equal(n.status, 200, n.text);
  nova = n.json.agent || n.json;
  hers = (await giveBuilding(owner, 'ann', (B, w) => B.type === 'office' && B.floors >= 4 && !!deskOn(w, B, 2))).b;
  flats = (await giveBuilding(owner, 'ann', B => B.type === 'apartment' && B.floors >= 4)).b;
});
after(async () => { await s?.stop(); });

test('a floor added between others: the floors above move up, with an agent\'s work, its pay and its Home Base floor', async () => {
  let w = await world(ann), B = w.buildings[hers];
  const n = B.floors, lvBefore = [...B.lv], desk = deskOn(w, B, 2);
  let r = await ann.post('/api/agent-posts/work', { agent: nova.id, b: hers, f: 2, item: desk.id });
  assert.equal(r.status, 200, r.text);
  assert.equal((await owner.post('/api/economy/admin/switch', { name: 'enabled', on: true })).status, 200);
  r = await ann.post('/api/agent-posts/pay', { b: hers, f: 2, item: desk.id, rate: 1500 });
  assert.equal(r.status, 200, r.text);
  r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'floor', f: 2 });   // (Keep on Floor)
  assert.equal(r.status, 200, r.text);
  r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'building' });   // (and Keep in Building)
  assert.equal(r.status, 200, r.text);
  // a floor above floor 2 (index 1): the new floor 3 (index 2); floors 3… move up
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 2 }] });
  assert.equal(r.status, 200, r.text);
  w = await world(ann); B = w.buildings[hers];
  assert.equal(B.floors, n + 1);
  assert.deepEqual(B.lv.slice(0, 2), lvBefore.slice(0, 2), 'the floors below stay');
  assert.deepEqual(B.lv.slice(3), lvBefore.slice(2), 'the floors above moved up, layouts and all');
  assert.equal(new Set(B.fid).size, B.floors, 'each floor its own id');
  const work = (await ann.get(`/api/agent-posts/work?agent=${nova.id}`)).json.work;
  assert.deepEqual([work.f, work.item], [3, desk.id], 'its desk moved up with its floor');
  assert.equal(w.postPay?.[`${hers}:3:${desk.id}:${work.slot ?? 0}`] ?? w.postPay?.[`${hers}:3:${desk.id}:0`], 1500, 'what the desk pays moved with it');
  assert.ok(!Object.keys(w.postPay || {}).some(k => k.startsWith(`${hers}:2:${desk.id}:`)), 'nothing left on the new floor');
  const st = (await ann.get(`/api/home-base?b=${hers}`)).json;
  assert.equal(st.agents.find(a => a.id === nova.id).floorKeep.f, 3, 'kept on the same floor, now numbered 3');
});

test('a floor taken out between others: the floors above move down; what was on it goes', async () => {
  let w = await world(ann), B = w.buildings[hers];
  const n = B.floors, lvBefore = [...B.lv];
  // floor 2 (index 1) out: Nova's desk on index 3 moves to 2
  const r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorDel', b: hers, f: 1 }] });
  assert.equal(r.status, 200, r.text);
  w = await world(ann); B = w.buildings[hers];
  assert.equal(B.floors, n - 1);
  assert.deepEqual(B.lv, [lvBefore[0], ...lvBefore.slice(2)], 'the others kept their layouts, the ones above moved down');
  const work = (await ann.get(`/api/agent-posts/work?agent=${nova.id}`)).json.work;
  assert.equal(work.f, 2, 'its desk moved down with its floor');
  assert.equal((await ann.get(`/api/home-base?b=${hers}`)).json.agents.find(a => a.id === nova.id).floorKeep.f, 2);
  // its own floor out: its work goes, its Keep on Floor goes — its Keep in Building holds it
  const gone = (await ann.get(`/api/agent-posts/work?agent=${nova.id}`)).json.work;
  const r2 = await ann.post('/api/edit', { ops: [{ op: 'bld.floorDel', b: hers, f: 2 }] });
  assert.equal(r2.status, 200, r2.text);
  const now = (await ann.get(`/api/agent-posts/work?agent=${nova.id}`)).json.work;
  assert.ok(!now || now.b !== hers || now.item !== gone.item || now.f !== gone.f, `its desk went with its floor (${JSON.stringify(now)})`);
  const st = (await ann.get(`/api/home-base?b=${hers}`)).json.agents.find(a => a.id === nova.id);
  assert.equal(st.floorKeep, null, 'its floor gone: no Keep on Floor'); assert.ok(st.keep && st.keep.f === -1, '…its Keep in Building holds it');
});

test('undo puts the floor back, and what moved moves back', async () => {
  // a fresh step to undo: a floor in above floor 1
  let w = await world(ann), B = w.buildings[hers];
  const before = { floors: B.floors, lv: [...B.lv], fid: [...B.fid] };
  const desk = deskOn(w, B, 2);
  if (desk) await ann.post('/api/agent-posts/work', { agent: nova.id, b: hers, f: 2, item: desk.id });
  const was = (await ann.get(`/api/agent-posts/work?agent=${nova.id}`)).json.work;
  let r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 1 }] });
  assert.equal(r.status, 200, r.text);
  assert.equal((await ann.get(`/api/agent-posts/work?agent=${nova.id}`)).json.work.f, was.f + 1);
  r = await ann.post('/api/undo', {});
  assert.equal(r.status, 200, r.text);
  w = await world(ann); B = w.buildings[hers];
  assert.deepEqual({ floors: B.floors, lv: [...B.lv], fid: [...B.fid] }, before, 'the building as it was');
  assert.equal((await ann.get(`/api/agent-posts/work?agent=${nova.id}`)).json.work.f, was.f, 'its desk back on its floor');
});

test('a flat\'s record follows its floor', async () => {
  let w = await world(ann), B = w.buildings[flats];
  const f = 3, u = 0;
  assert.ok(w.levels[B.lv[f]]?.units?.[u], 'a flat on floor 4');
  let r = await ann.post('/api/edit', { ops: [{ op: 'flat.set', b: flats, f, u, locked: true }] });
  assert.equal(r.status, 200, r.text);
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: flats, at: 2 }] });
  assert.equal(r.status, 200, r.text);
  w = await world(ann);
  assert.equal(w.flats[`${flats}:${f + 1}:${u}`]?.locked, true, 'its record is on its floor\'s new number');
  assert.notEqual(w.flats[`${flats}:${f}:${u}`]?.locked, true);
});

test('refused: the street floor, no such floor, someone else\'s building, past the zoning\'s floors', async () => {
  for (const [op, why] of [[{ op: 'bld.floorDel', b: hers, f: 0 }, /street floor stays/], [{ op: 'bld.floorAdd', b: hers, at: 0 }, /street floor/], [{ op: 'bld.floorDel', b: hers, f: 99 }, /No such floor/]]) {
    const r = await ann.post('/api/edit', { ops: [op] });
    assert.equal(r.status, 400, r.text);
    assert.match(r.json.error, why);
  }
  const x = await bob.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 1 }] });
  assert.equal(x.status, 403, `Bob on Ann's: ${x.text}`);
  const y = await bob.post('/api/edit', { ops: [{ op: 'bld.floorDel', b: hers, f: 1 }] });
  assert.ok(y.status === 403, `Bob taking one of Ann's floors out: ${y.text}`);
  // up to the zoning's floors
  let guard = 0, last = null;
  while (guard++ < 60) { last = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 1 }] }); if (last.status !== 200) break; }
  assert.ok(last.status === 403 || last.status === 400, `stops at the most floors allowed: ${last.text}`);
  assert.match(last.json.error, /at most|as many floors/);
});
