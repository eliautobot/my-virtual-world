// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base over HTTP (server/home-base/, docs/features/home-base.md): only a building's owner runs its Home Base, only
// with their own agents — not the world's owner (an administrator) on someone else's lot, not on the city's buildings;
// keeping agents there (whole building, a floor, set hours) and letting them out; the rent (Easy only: Medium and Hard
// are coming soon); posting a kept agent elsewhere is refused; the viewer's own agents' red needs; kept means kept: its
// owner's command to go out is refused while it is kept (only "follow me" in person takes it along), and an undo of a
// floor change keeps the keep (back on its floor when it was kept before the change). (The world's rule
// itself: tests/unit/home-base-sim.test.mjs, home-base-stress.test.mjs; pay and rent: home-base-economy.test.mjs.)
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, tempDir } from '../tools/lib/testserver.mjs';
import { giveBuilding } from './helpers/own-lot.mjs';
import { isServiceDesk } from '../shared/catalog.js';

let s, owner, ann, bob, A, nova, rex, hers, cityB;
const hasDesk = (w, B) => { for (let f = 0; f < B.floors; f++) if (w.levels[B.lv[f]]?.items.some(x => isServiceDesk(x.t))) return true; return false; };

before(async () => {
  const dir = tempDir('mvw-home-base-');
  await (await startServer({ data: dir, population: 120 })).stop({ keepData: true });
  const rb = spawnSync(process.execPath, ['tools/wp4/rebuild-city.mjs', '--data', dir, '--server-stopped', '--nx', '3', '--nz', '2'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(rb.status, 0, rb.stderr);
  s = await startServer({ data: dir, population: 120 });
  owner = await ownerSession(s);
  assert.equal((await owner.post('/api/permissions', { cap: 'agents.manage', min: 'member' })).status, 200);
  ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann', role: 'member' });
  bob = await userSession(s, owner, { login: 'bob', displayName: 'Bob', role: 'member' });
  const ace = await owner.post('/api/agents', { name: 'Ace', emoji: '🛎️', role: 'Concierge' });
  assert.equal(ace.status, 200, ace.text);
  A = ace.json.agent || ace.json;
  const n = await ann.post('/api/agents', { name: 'Nova', emoji: '🚀', role: 'Developer' });
  assert.equal(n.status, 200, n.text);
  nova = n.json.agent || n.json;
  const r = await bob.post('/api/agents', { name: 'Rex', emoji: '🦖', role: 'Writer' });
  assert.equal(r.status, 200, r.text);
  rex = r.json.agent || r.json;
  const g = await giveBuilding(owner, 'ann', (B, w) => hasDesk(w, B) && B.floors > 1);
  hers = g.b;
  const w = (await owner.get('/api/world')).json.world, lots = new Map((await owner.get('/api/property/lots')).json.lots.map(l => [l.id, l]));
  cityB = w.buildings.find(B => B && !B.gone && B.idx !== hers && B.lot && lots.get(B.lot)?.holder?.kind === 'municipality')?.idx;
  assert.ok(Number.isInteger(cityB));
});
after(async () => { await s?.stop(); });

test('who may run it: Ann on her own building; not the administrator there, nor anyone on the city\'s', async () => {
  const mine = await ann.get('/api/home-base/buildings');
  assert.equal(mine.status, 200, mine.text);
  assert.deepEqual(mine.json.buildings.map(x => x.b), [hers], 'Ann: her building only');
  assert.deepEqual((await owner.get('/api/home-base/buildings')).json.buildings, [], 'the administrator holds no lot');
  const st = await ann.get(`/api/home-base?b=${hers}`);
  assert.equal(st.status, 200, st.text);
  assert.equal(st.json.level, 'easy');
  assert.deepEqual(st.json.levels.map(l => [l.id, l.ready]), [['easy', true], ['medium', false], ['hard', false]]);
  assert.deepEqual(st.json.agents.map(a => a.name), ['Nova'], 'her own agents only');
  assert.equal(st.json.rent, 0, 'free by default');
  for (const [who, b, what] of [[owner, hers, 'the administrator on Ann\'s building'], [bob, hers, 'Bob on Ann\'s'], [ann, cityB, 'Ann on the city\'s'], [ann, 999999, 'no such building']]) {
    const x = await who.get(`/api/home-base?b=${b}`);
    assert.deepEqual([x.status, x.json.code], [403, 'not_yours'], `${what}: ${x.text}`);
    const y = await who.post('/api/home-base/keep', { b, agents: 'all' });
    assert.equal(y.status, 403, `${what}, keeping: ${y.text}`);
  }
});

test('only her own agents: not another account\'s, not the owner\'s', async () => {
  for (const id of [rex.id, A.id, 424242]) {
    const x = await ann.post('/api/home-base/keep', { b: hers, agents: [id] });
    assert.deepEqual([x.status, x.json.code], [404, 'not_found'], x.text);
  }
});

test('keeping and letting out: whole building, a floor, set hours; bad asks refused', async () => {
  for (const bad of [{ mode: 'sometimes' }, { f: 99 }, { mode: 'hours', start: 9, end: 9.25 }, { mode: 'hours', start: 9, end: 17, days: 0 }]) {
    const x = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], ...bad });
    assert.deepEqual([x.status, x.json.code], [400, 'bad_keep'], `${JSON.stringify(bad)}: ${x.text}`);
  }
  let r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id] });
  assert.equal(r.status, 200, r.text);
  let me = r.json.status.agents.find(a => a.id === nova.id);
  assert.deepEqual([me.here, me.keep.mode, me.keep.f, me.keptNow], [true, 'always', -1, true]);
  assert.ok(Array.isArray(me.missing), 'what it lacks there is listed');
  r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'floor', f: 1, mode: 'hours', start: 9, end: 17, days: 31 });
  me = r.json.status.agents.find(a => a.id === nova.id);
  assert.equal(me.floorKeep.f, 1, 'Keep on Floor: floor 2, its own hours');
  assert.equal(me.floorKeep.mode, 'hours'); assert.equal(me.keep.mode, 'always', 'its Keep in Building as it was (24/7)');
  assert.equal(me.keep.f, -1);
  const noF = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'floor' });
  assert.deepEqual([noF.status, noF.json.code], [400, 'bad_keep'], 'a floor keep needs its floor');
  r = await ann.post('/api/home-base/keep', { b: hers, agents: 'all', mode: 'hours', start: 9, end: 17, days: 31 });
  assert.equal(r.status, 200, r.text);
  me = r.json.status.agents.find(a => a.id === nova.id);
  assert.deepEqual([me.keep.mode, me.keep.start, me.keep.end, me.keep.days], ['hours', 9, 17, 31]);
  assert.match(me.keep.hours, /9:00 AM to 5:00 PM/);
  // its floor off: its building keep goes on; its building off too: the open world
  r = await ann.post('/api/home-base/release', { b: hers, agents: [nova.id], layer: 'floor' });
  me = r.json.status.agents.find(a => a.id === nova.id);
  assert.equal(me.floorKeep, null, 'Keep on Floor off'); assert.ok(me.keep, 'Keep in Building still on');
  r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'floor', f: 1 });
  r = await ann.post('/api/home-base/release', { b: hers, agents: 'all' });
  assert.equal(r.status, 200, r.text);
  me = r.json.status.agents.find(a => a.id === nova.id);
  assert.deepEqual([me.keep, me.floorKeep, me.here], [null, null, false], 'Allow All Open World: both layers off');
});

test('rent: a whole number of VC a month; Medium and Hard are coming soon', async () => {
  let r = await ann.post('/api/home-base/settings', { b: hers, rent: 450 });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.status.rent, 450);
  for (const bad of [-1, 1.5, 'x', 1e9]) {
    const x = await ann.post('/api/home-base/settings', { b: hers, rent: bad });
    assert.deepEqual([x.status, x.json.code], [400, 'bad_rent'], `${bad}: ${x.text}`);
  }
  const x = await ann.post('/api/home-base/settings', { b: hers, level: 'hard' });
  assert.deepEqual([x.status, x.json.code], [400, 'coming_soon']);
  assert.equal((await bob.post('/api/home-base/settings', { b: hers, rent: 0 })).status, 403, 'not Bob');
  r = await ann.post('/api/home-base/settings', { b: hers, rent: 0 });
  assert.equal(r.json.status.rent, 0);
});

test('the window\'s own moves: into a flat here (the flats window\'s edit) and a desk here', async () => {
  // an apartment building of Ann's too, with a flat that has a free bed
  const g = await giveBuilding(owner, 'ann', B => B.type === 'apartment' && B.floors > 1);
  let st = (await ann.get(`/api/home-base?b=${g.b}`)).json;
  const F = st.flats.find(x => x.free > 0);
  assert.ok(F, `a flat with a free bed (${JSON.stringify(st.flats.map(x => [x.name, x.free]))})`);
  const me = st.agents.find(a => a.id === nova.id);
  assert.ok(me.body && Number.isInteger(me.i));
  const r = await ann.post('/api/edit', { ops: [{ op: 'flat.set', b: g.b, f: F.f, u: F.u, tenants: [...F.tenants, { kind: 'person', id: me.i }] }] });
  assert.equal(r.status, 200, r.text);
  st = (await ann.get(`/api/home-base?b=${g.b}`)).json;
  const after = st.agents.find(a => a.id === nova.id);
  assert.ok(after.home?.here && after.home.f === F.f && after.home.u === F.u, `it lives here now (${JSON.stringify(after.home)})`);
  // a desk here: from the list the window offers (her office tower)
  const s2 = (await ann.get(`/api/home-base?b=${hers}`)).json, D = s2.desks.find(x => x.free > 0);
  assert.ok(D, 'a desk with a free seat');
  const w = await ann.post('/api/agent-posts/work', { agent: nova.id, b: hers, f: D.f, item: D.item });
  assert.equal(w.status, 200, w.text);
  assert.ok((await ann.get(`/api/home-base?b=${hers}`)).json.agents.find(a => a.id === nova.id).work?.here, 'it works here now');
});

test('a kept agent posted outside its keep is refused; the viewer\'s agents\' red needs', async () => {
  const r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], f: 0 });
  assert.equal(r.status, 200, r.text);
  // a post on another floor of her building: refused while it is kept to the ground floor
  const w = (await ann.get('/api/world')).json.world, B = w.buildings[hers];
  let other = null;
  for (let f = 1; f < B.floors && !other; f++) { const it = w.levels[B.lv[f]]?.items.find(x => isServiceDesk(x.t)); if (it) other = { b: hers, f, item: it.id }; }
  if (other) {
    const x = await ann.post('/api/agent-posts/here', { agent: nova.id, ...other });
    assert.deepEqual([x.status, x.json.code], [409, 'home_base'], x.text);
  }
  const nd = await ann.get('/api/home-base/needs');
  assert.equal(nd.status, 200, nd.text);
  assert.ok(Array.isArray(nd.json.list));
  assert.ok((await ann.post('/api/home-base/release', { b: hers, agents: [nova.id] })).status === 200);
});

test('kept means kept: a command to go out refused; an undo of a floor change keeps the keep', async () => {
  // (2026-11-30, the product owner: "agents still leave the building ... make sure it works")
  let r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id] });
  assert.equal(r.status, 200, r.text);
  const w = (await ann.get('/api/world')).json.world, cafe = w.buildings.find(B => B && !B.gone && B.idx !== hers && (B.type === 'cafe' || B.type === 'restaurant') && B.name);
  assert.ok(cafe, 'a café elsewhere in the city');
  const go = await ann.post('/api/companions', { agent: nova.id, action: 'go', place: cafe.name });
  assert.equal(go.status, 409, go.text); assert.equal(go.json.code, 'home_base'); assert.match(go.json.error, /kept in a building or on a floor/);
  const st = async () => (await ann.get(`/api/home-base?b=${hers}`)).json.agents.find(a => a.id === nova.id);
  // kept on floor 2 before a floor goes in below it: floor 3 then; undone, floor 2 again
  r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'floor', f: 1 });
  assert.equal(r.status, 200, r.text);
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 1 }] });
  assert.equal(r.status, 200, r.text);
  assert.equal((await st()).floorKeep.f, 2, 'its floor moved up with the floor added below it');
  assert.ok((await st()).keep, 'its building keep as it was');
  r = await ann.post('/api/undo', {});
  assert.equal(r.status, 200, r.text);
  assert.equal((await st()).floorKeep.f, 1, 'undone: back on its floor');
  // kept after a floor change, the change undone: still kept, on the same floor (its old number); kept on the floor
  // that was added, undone: any floor (that floor is gone)
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 1 }] });
  assert.equal(r.status, 200, r.text);
  r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'floor', f: 3 });
  assert.equal(r.status, 200, r.text);
  r = await ann.post('/api/undo', {});
  assert.equal(r.status, 200, r.text);
  let k = await st();
  assert.ok(k.floorKeep && k.floorKeep.b === hers, 'still kept on its floor after the undo'); assert.equal(k.floorKeep.f, 2, 'the same floor: floor 3 again');
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 1 }] });
  assert.equal(r.status, 200, r.text);
  r = await ann.post('/api/home-base/keep', { b: hers, agents: [nova.id], layer: 'floor', f: 1 });
  r = await ann.post('/api/undo', {});
  assert.equal(r.status, 200, r.text);
  k = await st();
  assert.equal(k.floorKeep, null, 'kept on the floor that was added: that layer gone with it'); assert.ok(k.keep && k.keep.b === hers, 'its Keep in Building holds it');
  assert.ok((await ann.post('/api/home-base/release', { b: hers, agents: [nova.id] })).status === 200);
});
