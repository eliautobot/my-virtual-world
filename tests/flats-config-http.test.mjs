// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Apartment Unit Configurator over HTTP (shared/flat-plan.js planFlats; server/world/edit.js lvl.flats; the page's
// Floor Settings, client/js/ui/floor-settings.js): a floor of her office tower laid out as the layout, flats and hallway
// she chose — what the plan says is what is built, each flat with a bed, a bathroom and a kitchen; a middle hallway and a
// spine take more flats than a side one; what doesn't fit is refused with its reason (the page keeps to what fits); who
// lives in a flat that stays keeps it, a flat that goes, its people move; one edit, one undo; the plan stays the floor's
// through a re-roll and floors put in or taken out below; an apartment building's floor off its middle hallway or a side
// one; flats added or taken away one by one only where the floor wasn't laid out here; asked as before layouts (rows);
// not over a flat let for Virtual Coin; not someone else's building.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, tempDir } from '../tools/lib/testserver.mjs';
import { giveBuilding } from './helpers/own-lot.mjs';
import { planFlats, flatFrame, flatsNow, middleCore } from '../shared/flat-plan.js';
import { levelConnected } from '../shared/edit.js';
import { flatRef } from '../shared/flat-ref.js';

let s, owner, ann, bob, nova, hers;
const VC = n => n * 100;
const world = async who => (await who.get('/api/world')).json.world;
const status = async () => (await ann.get(`/api/home-base?b=${hers}`)).json;
const flats = async (b, f, who = ann) => { const w = await world(who); return { B: w.buildings[b], L: w.levels[w.buildings[b].lv[f]], w }; };
const lay = (who, b, f, p) => who.post('/api/edit', { ops: [{ op: 'lvl.flats', b, f, layout: p.layout, hall: p.hall, count: p.count }] });
const inside = (it, U) => it.x > U.x0 && it.x < U.x1 && it.z > U.z0 && it.z < U.z1;

before(async () => {
  const dir = tempDir('mvw-flats-config-');
  await (await startServer({ data: dir, population: 160 })).stop({ keepData: true });
  const rb = spawnSync(process.execPath, ['tools/wp4/rebuild-city.mjs', '--data', dir, '--server-stopped', '--nx', '3', '--nz', '2'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(rb.status, 0, rb.stderr);
  s = await startServer({ data: dir, population: 160 });
  owner = await ownerSession(s);
  assert.equal((await owner.post('/api/permissions', { cap: 'agents.manage', min: 'member' })).status, 200);
  ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann', role: 'member' });
  bob = await userSession(s, owner, { login: 'bob', displayName: 'Bob', role: 'member' });
  const n = await ann.post('/api/agents', { name: 'Nova', emoji: '🚀', role: 'Developer' });
  assert.equal(n.status, 200, n.text);
  nova = n.json.agent || n.json;
  hers = (await giveBuilding(owner, 'ann', B => B.type === 'office' && B.floors >= 4 && flatFrame(B).options.center && flatFrame(B).options.side?.max >= 3)).b;
});
after(async () => { await s?.stop(); });

test('a floor laid out as the flats and hallway she chose: the plan is what is built', async () => {
  const { B } = await flats(hers, 2), fr = flatFrame(B), opt = fr.options.side;
  assert.ok(opt, 'a side hallway fits her tower');
  const p = planFlats(B, { layout: 'side', count: 3, hall: Math.min(opt.hallMax, opt.hallMin + 0.6) });
  assert.ok(p.ok && !p.notes.length, JSON.stringify(p.notes));
  const r = await lay(ann, hers, 2, p);
  assert.equal(r.status, 200, r.text);
  const { B: B2, L } = await flats(hers, 2);
  assert.equal(L.theme, 'residential', 'a floor without flats becomes a Residential one');
  assert.equal(L.units.length, 3);
  assert.deepEqual(B2.flatCfg[2], { layout: 'side', hall: p.hall, count: 3 }, 'its layout, hallway and flats kept as the floor\'s');
  for (const u of p.flats) {
    const U = L.units.find(x => x.s === u.s);
    assert.ok(U, `flat ${u.s} built`);
    for (const k of ['x0', 'x1', 'z0', 'z1']) assert.ok(Math.abs(U[k] - u[k]) < 0.07, `flat ${u.s} ${k}: ${U[k]} as planned ${u[k]}`);
    const here = L.items.filter(it => inside(it, U)).map(it => it.t);
    assert.ok(here.some(t => /^bed_/.test(t)), `flat ${u.s} has a bed (${here.join(',')})`);
    assert.ok(here.some(t => /shower|bath/.test(t)) && here.some(t => /toilet/.test(t)), `flat ${u.s} has a bathroom`);
    assert.ok(here.some(t => /fridge|counter|stove|kitchen/.test(t)), `flat ${u.s} has a kitchen`);
  }
  const now = flatsNow(B2, L, 2);
  assert.deepEqual([now.layout, now.count], ['side', 3]);
  assert.ok(Math.abs(now.hall - p.hall) < 0.05, 'read back as chosen');
  const st = await status();
  assert.equal(st.floors.find(x => x.f === 2).kind, 'flats', 'Home Base sees flats there');
});

test('what doesn\'t fit is refused with its reason; not the street floor, a park, nor someone else\'s building', async () => {
  const { B } = await flats(hers, 2), p = planFlats(B, { layout: 'side', count: 3 });
  for (const [o, why] of [
    [{ ...p, count: p.max + 1 }, /At most/],
    [{ ...p, hall: p.hallMin - 0.5 }, /at least/],
    [{ ...p, hall: p.hallMax + 1 }, /at most/],
    [{ ...p, layout: 'ring' }, /doesn't fit/],
  ]) {
    const r = await lay(ann, hers, 2, o);
    assert.equal(r.status, 400, r.text);
    assert.match(r.json.error, why);
  }
  let r = await lay(ann, hers, 0, p);
  assert.equal(r.status, 400); assert.match(r.json.error, /street floor/);
  r = await lay(bob, hers, 3, p);
  assert.equal(r.status, 403, r.text);
  const w = await world(owner), park = w.buildings.find(x => x && !x.gone && x.type === 'park');
  if (park) { r = await lay(owner, park.idx, 0, p); assert.equal(r.status, 400, r.text); }
  const { L } = await flats(hers, 2);
  assert.equal(L.units.length, 3, 'nothing changed by a refusal');
});

test('who lives in a flat that stays keeps it; a flat that goes, its people move', async () => {
  let st = await status();
  const me = st.agents.find(a => a.id === nova.id), { L } = await flats(hers, 2), u = L.units.findIndex(U => U.s === '0:1');
  assert.ok(u >= 0);
  let r = await ann.post('/api/edit', { ops: [{ op: 'flat.set', b: hers, f: 2, u, tenants: [{ kind: 'person', id: me.i }] }] });
  assert.equal(r.status, 200, r.text);
  st = await status();
  assert.deepEqual([st.agents.find(a => a.id === nova.id).home?.f, st.agents.find(a => a.id === nova.id).home?.u], [2, u], 'Nova lives in flat 2');
  // one flat more: flat "0:1" stays (narrower), Nova with it
  const { B } = await flats(hers, 2), more = planFlats(B, { layout: 'side', count: 4, hall: B.flatCfg[2].hall });
  r = await lay(ann, hers, 2, more);
  assert.equal(r.status, 200, r.text);
  const L2 = (await flats(hers, 2)).L, u2 = L2.units.findIndex(U => U.s === '0:1');
  st = await status();
  const h2 = st.agents.find(a => a.id === nova.id).home;
  assert.ok(h2?.here && h2.f === 2 && h2.u === u2, `still in flat "0:1" (${JSON.stringify(h2)})`);
  // one flat only: "0:1" goes, so Nova finds a home elsewhere
  r = await lay(ann, hers, 2, planFlats(B, { layout: 'side', count: 1, hall: B.flatCfg[2].hall }));
  assert.equal(r.status, 200, r.text);
  st = await status();
  const h3 = st.agents.find(a => a.id === nova.id).home;
  const L3 = (await flats(hers, 2)).L;
  assert.equal(L3.units.length, 1);
  assert.ok(!(h3?.here && h3.f === 2) || (h3.u >= 0 && h3.u < L3.units.length), `moved out of the flat that went (${JSON.stringify(h3)})`);
});

test('one edit, one undo: the floor and its plan come back', async () => {
  const before = await flats(hers, 2), p = planFlats(before.B, { layout: 'side', count: 2, hall: before.B.flatCfg[2].hall + 0.4 });
  let r = await lay(ann, hers, 2, p);
  assert.equal(r.status, 200, r.text);
  assert.equal((await flats(hers, 2)).L.units.length, 2);
  r = await ann.post('/api/undo', {});
  assert.equal(r.status, 200, r.text);
  const back = await flats(hers, 2);
  assert.equal(back.L.units.length, before.L.units.length, 'the flats as they were');
  assert.deepEqual(back.B.flatCfg[2], before.B.flatCfg[2], 'the hallway as it was');
  assert.deepEqual(back.B.flatPlans?.[2], before.B.flatPlans?.[2], 'the plan as it was');
});

test('the plan stays the floor\'s: a re-roll keeps it, a floor put in below moves it up with it', async () => {
  const { B } = await flats(hers, 2), p = planFlats(B, { layout: 'side', count: 3, hall: B.flatCfg[2].hall });
  assert.equal((await lay(ann, hers, 2, p)).status, 200);
  let r = await ann.post('/api/edit', { ops: [{ op: 'lvl.regen', b: hers, f: 2 }] });
  assert.equal(r.status, 200, r.text);
  let { L } = await flats(hers, 2);
  assert.deepEqual(L.units.map(U => U.s).sort(), p.flats.map(u => u.s).sort(), 'the same flats after a re-roll');
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorAdd', b: hers, at: 1 }] });
  assert.equal(r.status, 200, r.text);
  const up = await flats(hers, 3);
  assert.equal(up.L.units.length, 3, 'the flats moved up a floor');
  assert.deepEqual(up.B.flatCfg[3], { layout: 'side', hall: p.hall, count: 3 }, 'and their layout with them');
  assert.equal(up.B.flatCfg[2], undefined, 'the new floor has none');
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.floorDel', b: hers, f: 1 }] });
  assert.equal(r.status, 200, r.text);
  ({ L } = await flats(hers, 2));
  assert.equal(L.units.length, 3, 'back on floor 3');
  assert.deepEqual((await flats(hers, 2)).B.flatCfg[2], { layout: 'side', hall: p.hall, count: 3 });
});

test('her tower off a middle hallway, then a spine: more flats than along a side, every one reached from the elevator', async () => {
  const { B } = await flats(hers, 3), fr = flatFrame(B);
  for (const layout of ['center', 'spine'].filter(k => fr.options[k])) {
    const p = planFlats(B, { layout });
    assert.ok(p.count > fr.options.side.max, `${layout}: ${p.count} flats (along a side: ${fr.options.side.max})`);
    const r = await lay(ann, hers, 3, p);
    assert.equal(r.status, 200, r.text);
    const { B: B2, L } = await flats(hers, 3);
    assert.equal(L.units.length, p.count);
    assert.deepEqual(L.units.map(U => U.s), p.flats.map(u => u.s), `${layout}: the flats in the plan's order, by their seeds`);
    assert.ok(levelConnected(B2, 3, L), `${layout}: the elevator reached`);
    for (const U of L.units) assert.ok(L.items.some(it => it.x >= U.x0 && it.x <= U.x1 && it.z >= U.z0 && it.z <= U.z1 && it.t.startsWith('bed_')), `${layout}: flat ${U.s} has its bed`);
    assert.deepEqual(B2.flatCfg[3], { layout, hall: p.hall, count: p.count });
  }
});

test('flats added or taken away one by one only where the floor was not laid out here; asked as before layouts (rows)', async () => {
  let r = await ann.post('/api/edit', { ops: [{ op: 'flat.add', b: hers, f: 3, u: 0 }] });
  assert.equal(r.status, 400, r.text); assert.match(r.json.error, /Floor settings/);
  const { B } = await flats(hers, 3), p = planFlats(B, { layout: 'side' });
  r = await ann.post('/api/edit', { ops: [{ op: 'lvl.flats', b: hers, f: 3, rows: 1, hall: p.hall, count: p.count }] });
  assert.equal(r.status, 200, r.text);
  assert.equal((await flats(hers, 3)).B.flatCfg[3].layout, 'side', 'one row: the side hallway');
});

test('an apartment building\'s floor: two rows off its middle hallway, or a side hallway', async () => {
  const w = await world(owner), A = w.buildings.find(x => x && !x.gone && x.type === 'apartment' && x.floors >= 3 && middleCore(x) && flatFrame(x).options.center?.max >= 4);
  assert.ok(A, 'an apartment building');
  const p = planFlats(A, { layout: 'center', count: 5 });
  assert.equal(p.layout, 'center');
  let r = await lay(owner, A.idx, 2, p);
  assert.equal(r.status, 200, r.text);
  let L = (await flats(A.idx, 2, owner)).L;
  assert.equal(L.units.length, 5);
  assert.equal(L.units.filter(U => U.z0 + U.z1 > 0).length, 3, 'the odd flat on the entrance side');
  assert.equal(L.units.filter(U => U.z0 + U.z1 < 0).length, 2);
  if (flatFrame(A).options.side) {
    const one = planFlats(A, { layout: 'side' });
    r = await lay(owner, A.idx, 2, one);
    assert.equal(r.status, 200, r.text);
    L = (await flats(A.idx, 2, owner)).L;
    assert.ok(L.units.every(U => U.z0 + U.z1 > 0), 'one row');
  }
});

test('not over a flat let for Virtual Coin', async () => {
  assert.equal((await owner.post('/api/economy/admin/switch', { name: 'enabled', on: true })).status, 200);
  const W = await world(owner), lots = (await owner.get('/api/property/lots')).json.lots;
  const A = W.buildings.find(b => b && !b.gone && b.type === 'apartment' && b.floors > 1 && lots.find(l => l.id === b.lot)?.holder.kind === 'municipality' && W.levels[b.lv[1]]?.units?.length && planFlats(b, {}).ok && !b.flatCfg?.[1]);
  assert.ok(A);
  const fl = await owner.post('/api/economy/realty/list', { kind: 'flat_rent', target: flatRef(A, 1, W.levels[A.lv[1]], 0), price: VC(900) });
  assert.equal(fl.status, 200, fl.text);
  assert.equal((await bob.post('/api/economy/realty/take', { id: fl.json.listing.id })).status, 200);
  const p = planFlats(A, flatsNow(A, W.levels[A.lv[1]], 1));
  const r = await lay(owner, A.idx, 1, { ...p, count: p.count > p.min ? p.count - 1 : p.count + 1 });
  assert.ok(r.json?.ok === false && /Virtual Coin/.test(r.json.error), r.text);
  assert.equal((await flats(A.idx, 1, owner)).L.units.length, W.levels[A.lv[1]].units.length, 'its flats as they were');
});
