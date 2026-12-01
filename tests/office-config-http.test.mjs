// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Office Configurator over HTTP (shared/office-plan.js planOffice; server/world/edit.js lvl.office; the page's Floor
// Settings → Floor plan → Office): a floor of her office tower laid out as the layout and zones she chose — an office
// floor (its plan its own), the desks the plan counted; what doesn't fit is refused with its reason (the page keeps to
// what fits); not the street floor, nor someone else's building; one edit, one undo; a re-roll keeps the plan, a
// smaller building fewer desks; another theme or flats there and the plan goes; a floor of flats made an office: its
// people move out. A layout of one's own (the layout editor: shared/office-plan.js editOffice): built as drawn, its rooms
// furnished; refused unless made from one of the ten and kept to what fits; a resize stretches or squeezes its rooms,
// keeping their order (what no longer fits comes back when there is room again).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, tempDir } from '../tools/lib/testserver.mjs';
import { giveBuilding } from './helpers/own-lot.mjs';
import { planOffice, officeDefaults, officeLimits, officeWhy, editOffice, sameOffice, CUSTOM } from '../shared/office-plan.js';
import { planFlats } from '../shared/flat-plan.js';

let s, owner, ann, bob, hers;
const world = async who => (await who.get('/api/world')).json.world;
const floor = async (f, who = ann) => { const w = await world(who); return { B: w.buildings[hers], L: w.levels[w.buildings[hers].lv[f]] }; };
const plan = (who, f, cfg) => who.post('/api/edit', { ops: [{ op: 'lvl.office', b: hers, f, ...cfg }] });
const desks = L => L.items.filter(it => /^(desk|cubicle|standing_desk)$/.test(it.t)).length;

before(async () => {
  const dir = tempDir('mvw-office-config-');
  await (await startServer({ data: dir, population: 160 })).stop({ keepData: true });
  const rb = spawnSync(process.execPath, ['tools/wp4/rebuild-city.mjs', '--data', dir, '--server-stopped', '--nx', '3', '--nz', '2'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(rb.status, 0, rb.stderr);
  s = await startServer({ data: dir, population: 160 });
  owner = await ownerSession(s);
  ann = await userSession(s, owner, { login: 'ann', displayName: 'Ann', role: 'member' });
  bob = await userSession(s, owner, { login: 'bob', displayName: 'Bob', role: 'member' });
  hers = (await giveBuilding(owner, 'ann', B => B.type === 'office' && B.floors >= 4 && B.w >= 18 && !officeWhy(B) && planFlats(B, {}).ok)).b;
});
after(async () => { await s?.stop(); });

test('a floor laid out as the office she chose: its plan its own, the desks it counted', async () => {
  const { B } = await floor(2), cfg = { ...officeDefaults(B, 'hybrid'), style: 'cubicles' }, p = planOffice(B, cfg);
  const r = await plan(ann, 2, p.cfg);
  assert.equal(r.status, 200, r.text);
  const { B: B2, L } = await floor(2);
  assert.equal(L.theme, 'office'); assert.equal(L.name, 'Hybrid');
  assert.deepEqual(B2.officeCfg[2], p.cfg, 'its plan kept as the floor\'s');
  assert.ok(desks(L) >= p.counts.desks, `${desks(L)} desks and cubicles (the plan: ${p.counts.desks} in its work area)`);
  assert.ok(L.items.some(it => it.t === 'cubicle'), 'cubicles');
  assert.ok(L.walls.some(w => w[4] === 1), 'rooms with glass fronts');
});

test('refused with its reason: what doesn\'t fit, an unknown layout, the street floor, someone else\'s building', async () => {
  const { B } = await floor(2), d = officeDefaults(B, 'open'), lim = officeLimits(B, 'open');
  for (const [o, why] of [[{ ...d, hall: lim.hallMax + 2 }, /at most/], [{ ...d, depth: 1 }, /at least/], [{ ...d, layout: 'ring' }, /No such office layout/]]) {
    const r = await plan(ann, 3, o);
    assert.equal(r.status, 400, r.text); assert.match(r.json.error, why);
  }
  let r = await plan(ann, 0, d);
  assert.equal(r.status, 400); assert.match(r.json.error, /street floor/);
  r = await plan(bob, 3, d);
  assert.equal(r.status, 403, r.text);
});

test('one edit, one undo; a re-roll keeps the plan; a smaller building, fewer desks', async () => {
  const before = await floor(3), p = planOffice(before.B, officeDefaults(before.B, 'open'));
  let r = await plan(ann, 3, p.cfg);
  assert.equal(r.status, 200, r.text);
  assert.equal((await floor(3)).B.officeCfg[3].layout, 'open');
  r = await ann.post('/api/undo', {});
  assert.equal(r.status, 200, r.text);
  const back = await floor(3);
  assert.equal(back.B.officeCfg?.[3], undefined, 'the plan gone with the undo');
  assert.equal(back.L.items.length, before.L.items.length, 'the floor as it was');
  assert.equal((await plan(ann, 3, p.cfg)).status, 200);
  r = await ann.post('/api/edit', { ops: [{ op: 'lvl.regen', b: hers, f: 3 }] });
  assert.equal(r.status, 200, r.text);
  const rolled = await floor(3);
  assert.equal(rolled.L.name, 'Open Plan'); assert.equal(rolled.B.officeCfg[3].layout, 'open', 'a re-roll keeps the plan');
  const n0 = desks(rolled.L);
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.place', b: hers, w: Math.round((rolled.B.w - 4) * 100) / 100 }] });
  assert.equal(r.status, 200, r.text);
  const smaller = await floor(3);
  assert.equal(smaller.L.theme, 'office'); assert.equal(smaller.B.officeCfg[3].layout, 'open');
  assert.ok(desks(smaller.L) < n0, `the plan fitted again: ${desks(smaller.L)} desks (were ${n0})`);
  assert.ok(desks(smaller.L) >= planOffice(smaller.B, smaller.B.officeCfg[3]).counts.desks, 'as many as the plan counts for its new size');
});

test('another theme, or flats there, and the plan goes; flats made an office: their people move out', async () => {
  let r = await ann.post('/api/edit', { ops: [{ op: 'lvl.theme', b: hers, f: 3, theme: 'cafe' }] });
  assert.equal(r.status, 200, r.text);
  assert.equal((await floor(3)).B.officeCfg?.[3], undefined, 'a café now: no office plan');
  const { B } = await floor(2), fp = planFlats(B, { layout: 'side' });
  r = await ann.post('/api/edit', { ops: [{ op: 'lvl.flats', b: hers, f: 2, layout: fp.layout, hall: fp.hall, count: fp.count }] });
  assert.equal(r.status, 200, r.text);
  let now = await floor(2);
  assert.equal(now.B.officeCfg?.[2], undefined, 'flats now: no office plan'); assert.ok(now.L.units.length > 0);
  const p = planOffice(now.B, officeDefaults(now.B, 'agile'));
  r = await plan(ann, 2, p.cfg);
  assert.equal(r.status, 200, r.text);
  now = await floor(2);
  assert.equal(now.L.units, undefined, 'no flats on it'); assert.equal(now.B.flatCfg?.[2], undefined, 'nor their plan');
  assert.equal(now.L.name, 'Agile Teams');
  const w = await world(ann);
  assert.ok(!Object.keys(w.flats || {}).some(k => k.startsWith(`${hers}:2:`)), 'no flat records on it any more');
  const st = (await ann.get(`/api/home-base?b=${hers}`)).json;
  assert.ok(!(st.flats || []).some(x => x.f === 2), 'no flats on it in her Home Base');
});

test('a layout of her own: built as drawn, refused unless kept to what fits, stretched by a resize', async () => {
  const { B } = await floor(1);
  // the Wellness Office, then edited as on the plan: a back room made phone booths and split in two, the open floor's
  // first zone made games, a lounge added where it fits (else refused with what to do first)
  let c = officeDefaults(B, 'wellness'), r;
  const back = planOffice(B, c).rooms[0].side < 0 ? 'west' : 'east';
  for (const op of [{ do: 'kind', seg: back, i: 0, k: 'phones' }, { do: 'split', seg: back, i: 0 }, { do: 'kind', seg: 'open', i: 0, k: 'rec' }, { do: 'add', k: 'space' }]) {
    const e = editOffice(B, c, op);
    if (e.why) { assert.match(e.why, /narrow|make a room smaller|take one out/, `${op.do}: ${e.why}`); continue; }
    c = e.cfg;
  }
  assert.equal(c.layout, CUSTOM); assert.equal(c.base, 'wellness');
  const p = planOffice(B, c);
  r = await plan(ann, 1, p.cfg);
  assert.equal(r.status, 200, r.text);
  const { B: B2, L } = await floor(1);
  assert.equal(L.theme, 'office'); assert.equal(L.name, 'Custom Office');
  assert.ok(sameOffice(B2.officeCfg[1], p.cfg), 'its plan kept as the floor\'s');
  const KEY = { meeting: /meeting_table/, break: /^kitchen$/, gym: /treadmill/, rec: /pingpong|foosball|arcade|air_hockey/, phones: /phone_booth/ };
  assert.ok(p.rooms.some(x => x.k === 'phones'), 'phone booths in the plan');
  for (const cell of p.view.cells) if (KEY[cell.k]) assert.ok(L.items.some(it => KEY[cell.k].test(it.t) && it.x >= cell.x0 && it.x <= cell.x1 && it.z >= cell.z0 && it.z <= cell.z1), `the ${cell.k} furnished`);
  // refused: not made from one of the ten; widths that aren't what the floor fits (what is built is what was drawn)
  r = await plan(ann, 2, { ...p.cfg, base: 'nowhere' });
  assert.equal(r.status, 400, r.text); assert.match(r.json.error, /one of the ten/);
  const wrong = structuredClone(p.cfg), sg = ['west', 'east', 'open'].find(k => wrong.custom[k].length);
  wrong.custom[sg][0].w += 3;
  r = await plan(ann, 2, wrong);
  assert.equal(r.status, 400, r.text);
  // a bigger building: the same rooms in the same order, stretched; smaller again, as they were
  const order = cfg => ['west', 'east', 'front', 'open'].map(k => cfg.custom[k].map(x => x.k).join(',')).join('|');
  let grow = 0;
  for (const g of [6, 4, 2.5]) { r = await ann.post('/api/edit', { ops: [{ op: 'bld.place', b: hers, w: Math.round((B2.w + g) * 100) / 100 }] }); if (r.status === 200) { grow = g; break; } }
  assert.ok(grow, `the building made bigger (${r.text})`);
  const big = await floor(1), pb = planOffice(big.B, big.B.officeCfg[1]);
  assert.equal(big.L.name, 'Custom Office');
  assert.equal(order(pb.cfg), order(p.cfg), 'the same rooms, in the same order');
  const wide = (q, k) => q.view.cells.filter(x => x.seg === k).reduce((t, x) => t + Math.max(x.x1 - x.x0, x.z1 - x.z0), 0);
  assert.ok(wide(pb, 'open') > wide(p, 'open') + grow / 2 || wide(pb, 'east') + wide(pb, 'west') > wide(p, 'east') + wide(p, 'west') + grow / 2, 'stretched with the building');
  for (const cell of pb.view.cells) if (KEY[cell.k]) assert.ok(big.L.items.some(it => KEY[cell.k].test(it.t) && it.x >= cell.x0 && it.x <= cell.x1 && it.z >= cell.z0 && it.z <= cell.z1), `the ${cell.k} furnished, bigger`);
  r = await ann.post('/api/edit', { ops: [{ op: 'bld.place', b: hers, w: B2.w }] });
  assert.equal(r.status, 200, r.text);
  const again = await floor(1);
  assert.ok(sameOffice(planOffice(again.B, again.B.officeCfg[1]).cfg, p.cfg), 'back to its size: as it was drawn');
});
