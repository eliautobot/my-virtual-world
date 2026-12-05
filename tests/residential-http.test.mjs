// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A Residential floor in an office tower over HTTP (shared/floor-themes.js; server/world/edit.js levelOp, flatOp,
// flatPlanOp; server/home-base/): its owner lays a floor out as flats; they are flats like an apartment building's —
// her Home Base window lists them with their free beds, her agent moves in (the flats window's own edit), a flat is
// split in two and keeps who lives there; not on the street floor, not over flats, not on someone else's building; the
// building's name and floors from the window's own edits; and another theme laid over the flats (2026-12-03): they go, the
// people living there find homes elsewhere, and the floor can be made Residential again.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, tempDir } from '../tools/lib/testserver.mjs';
import { giveBuilding } from './helpers/own-lot.mjs';

let s, owner, ann, bob, nova, hers;
const world = async who => (await who.get('/api/world')).json.world;
const status = async () => (await ann.get(`/api/home-base?b=${hers}`)).json;

before(async () => {
  const dir = tempDir('mvw-residential-');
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
  hers = (await giveBuilding(owner, 'ann', B => B.type === 'office' && B.floors >= 4 && B.d >= 12)).b;
});
after(async () => { await s?.stop(); });

test('a floor of her office tower laid out Residential: flats with free beds in her Home Base window', async () => {
  const r = await ann.post('/api/edit', { ops: [{ op: 'lvl.theme', b: hers, f: 2, theme: 'residential' }] });
  assert.equal(r.status, 200, r.text);
  const w = await world(ann), L = w.levels[w.buildings[hers].lv[2]];
  assert.equal(L.theme, 'residential');
  assert.ok(L.units?.length >= 1, `flats on floor 3 (${L.units?.length})`);
  const st = await status();
  const F = st.floors.find(x => x.f === 2);
  assert.equal(F.kind, 'flats');
  assert.equal(F.theme, 'residential');
  assert.ok(st.flats.some(x => x.f === 2 && x.free > 0), 'flats with free beds to move into');
  // the dashboard counts the flats' own showers, kitchens and beds (not only the shared rooms': "0 showers" was wrong)
  const e = st.essentials, n = L.units.length;
  assert.ok(e.flats >= n, `its flats counted (${e.flats})`);
  assert.ok(e.flatShowers >= n && e.flatKitchens >= n, `each flat's shower and kitchen counted (${e.flatShowers}, ${e.flatKitchens} of ${n})`);
  assert.ok(e.flatBeds >= n, `their beds (${e.flatBeds})`);
  assert.ok(Number.isInteger(e.bedFree) && Array.isArray(e.foodPlaces), 'free shared beds and the places to eat out');
});

test('her agent moves into one, and the flat split in two keeps it there', async () => {
  let st = await status();
  const me = st.agents.find(a => a.id === nova.id), F = st.flats.find(x => x.f === 2 && x.free > 0);
  let r = await ann.post('/api/edit', { ops: [{ op: 'flat.set', b: hers, f: 2, u: F.u, tenants: [...F.tenants, { kind: 'person', id: me.i }] }] });
  assert.equal(r.status, 200, r.text);
  st = await status();
  const home = st.agents.find(a => a.id === nova.id).home;
  assert.ok(home?.here && home.f === 2, `it lives on floor 3 now (${JSON.stringify(home)})`);
  // a flat wide enough to split: the flats window's own edit
  const w = await world(ann), L = w.levels[w.buildings[hers].lv[2]], wide = L.units.findIndex(U => U.x1 - U.x0 >= 10);
  if (wide >= 0) {
    const n0 = L.units.length;
    r = await ann.post('/api/edit', { ops: [{ op: 'flat.add', b: hers, f: 2, u: wide }] });
    assert.equal(r.status, 200, r.text);
    const L2 = (await world(ann)).levels[(await world(ann)).buildings[hers].lv[2]];
    assert.equal(L2.units.length, n0 + 1, 'one more flat');
    assert.equal(L2.theme, 'residential', 'still a Residential floor');
    const h2 = (await status()).agents.find(a => a.id === nova.id).home;
    assert.ok(h2?.here && h2.f === 2, 'still living there');
  }
});

test('refused: the street floor, over flats, someone else\'s building', async () => {
  for (const [op, why] of [[{ op: 'lvl.theme', b: hers, f: 0, theme: 'residential' }, /street floor/], [{ op: 'lvl.theme', b: hers, f: 2, theme: 'residential' }, /flats already/]]) {
    const r = await ann.post('/api/edit', { ops: [op] });
    assert.equal(r.status, 400, r.text);
    assert.match(r.json.error, why);
  }
  const x = await bob.post('/api/edit', { ops: [{ op: 'lvl.theme', b: hers, f: 3, theme: 'residential' }] });
  assert.equal(x.status, 403, x.text);
});

test('the window\'s building controls: its name and a floor on top, its floor limit', async () => {
  let r = await ann.post('/api/edit', { ops: [{ op: 'bld.set', b: hers, name: 'Nova Point' }] });
  assert.equal(r.status, 200, r.text);
  let st = await status();
  assert.equal(st.name, 'Nova Point');
  assert.ok(Number.isInteger(st.maxFloors) && st.maxFloors >= st.floors.length, `its most floors (${st.maxFloors})`);
  const n = st.floors.length;
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: n }] });
  assert.equal(r.status, 200, r.text);
  st = await status();
  assert.equal(st.floors.length, n + 1);
  assert.equal(st.floors.find(x => x.f === 2).kind, 'flats', 'the flats stay where they were');
});

test('another theme over the flats (2026-12-03, the product owner: a Residential floor couldn\'t be given another theme): they go, their people move out, and Residential is there again', async () => {
  const before = (await status()).agents.find(a => a.id === nova.id).home;
  assert.ok(before?.here && before.f === 2, 'Nova lives on the floor of flats');
  let r = await ann.post('/api/edit', { ops: [{ op: 'lvl.theme', b: hers, f: 2, theme: 'gallery' }] });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.ok, true, r.json.error);
  const w = await world(ann), B = w.buildings[hers], L = w.levels[B.lv[2]];
  assert.equal(L.theme, 'gallery'); assert.equal(L.venue, 'gallery');
  assert.ok(!L.units?.length, 'no flats on it now');
  assert.ok(!B.flatPlans?.[2] && !B.flatCfg?.[2], 'nor their plan');
  assert.ok(!Object.keys(w.flats || {}).some(k => k.startsWith(`${hers}:2:`)), 'nor their records');
  const after = (await status()).agents.find(a => a.id === nova.id).home;
  assert.ok(!(after?.here && after.f === 2), `Nova lives elsewhere now (${JSON.stringify(after)})`);
  r = await ann.post('/api/edit', { ops: [{ op: 'lvl.theme', b: hers, f: 2, theme: 'residential' }] });
  assert.equal(r.status, 200, r.text);
  assert.ok((await world(ann)).levels[(await world(ann)).buildings[hers].lv[2]].units?.length >= 1, 'flats again');
});
