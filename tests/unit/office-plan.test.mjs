// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Office Configurator's plan (shared/office-plan.js) and the floors built from it (server/world/layouts.js
// plannedOffice): in every kind of building — an office tower's elevator by its back wall, a shop's in a corner, an
// apartment building's on its west wall (the plan turned a quarter) — for every one of the ten layouts, as it comes and
// pushed to its limits (every zone at its largest, the widest hallway, the shallowest rooms; cubicles, standing desks,
// benches; large offices): the work areas have the desks the plan counted, every room and zone its pieces, everything one
// uses is reached from the elevator, nothing stands outside the walls; a bigger floor gets more desks and offices; what
// doesn't fit is said and kept to what does. The layout editor (editOffice): any of the ten as a layout of one's own
// lays the floor out the same; its rooms resized, moved, added, changed, split, taken out — each kept to what fits or
// refused with what to do first; a layout of one's own stretched and squeezed by a resize, its rooms in order; random
// layouts of one's own built with every room furnished and everything reached.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld, freshLevel } from '../../server/world/generate.js';
import { planOffice, officeDefaults, officeLimits, officeWhy, officeFrame, toCustom, editOffice, addable, sameOffice, minWidth, OFFICE_LAYOUTS, LAYOUT_ORDER, ZONE_ORDER, MEETING_MIN, ROOM_KINDS, OPEN_KINDS, CUSTOM } from '../../shared/office-plan.js';
import { levelEntries } from '../../shared/building.js';
import { buildGrid, nearestFree, flood, cellOf } from '../../shared/navgrid.js';
import { itemToLocal, itemAABB } from '../../shared/geom.js';
import { CATALOG } from '../../shared/catalog.js';
import { WALL_T } from '../../shared/constants.js';
import { coreFor } from '../../server/world/layouts.js';

const world = generateWorld({ seed: 'office-plan', population: 300 });
const kinds = [
  ['an office tower', B => B.type === 'office' && B.w >= 16 && B.d >= 12],
  ['a small office', B => B.type === 'office' && (B.w < 16 || B.d < 12)],
  ['a headquarters', B => B.type === 'hq'],
  ['an apartment building (its elevator on the west wall)', B => B.type === 'apartment'],
  ['a shop, café or gym (its elevator in a corner)', B => ['shop', 'cafe', 'restaurant', 'gym'].includes(B.type)],
];
const pick = want => world.buildings.filter(B => B && !B.gone && B.floors >= 2 && want(B) && !officeWhy(B)).slice(0, 3);
const inR = (it, c) => it.x >= c.x0 - 1e-6 && it.x <= c.x1 + 1e-6 && it.z >= c.z0 - 1e-6 && it.z <= c.z1 + 1e-6;
const KEY = { offices: /^desk/, meeting: /^meeting_table$/, board: /^meeting_table$/, break: /^kitchen$/, gym: /^treadmill$/, rec: /pingpong|foosball|arcade|air_hockey|sofa/, phones: /^phone_booth$/ };
const WORK = /^(desk|cubicle|standing_desk)$/;
const at = (B, f, roll, cfg) => { const B2 = { ...B, officeCfg: { [f]: cfg } }; return { B: B2, L: freshLevel(B2, f, roll, 'office') }; };
/** The meeting tables (and any piece) of floor L with a seat one can't get to from the elevator: [item] (once each). */
function seatsLost(B, f, L) {
  const g = buildGrid(B, L), reach = flood(g, levelEntries(B, f).map(p => nearestFree(g, p.x, p.z, 3)).filter(c => c >= 0));
  return L.items.filter(it => it.t === 'meeting_table' && CATALOG[it.t].slots.some(sl => { const a = itemToLocal(it, sl.ax ?? sl.x, sl.az ?? sl.z), c = cellOf(g, a.x, a.z), c2 = c >= 0 && !g.blocked[c] ? c : nearestFree(g, a.x, a.z, 1); return !(c2 >= 0 && reach[c2]); }));
}
/** What on floor L of B one uses and can't get to from the elevator (by its slots). */
function unreached(B, f, L) {
  const g = buildGrid(B, L), reach = flood(g, levelEntries(B, f).map(p => nearestFree(g, p.x, p.z, 3)).filter(c => c >= 0));
  return L.items.filter(it => { const d = CATALOG[it.t]; if (!d?.slots?.length || d.fixed) return false; return !d.slots.some(sl => { const a = itemToLocal(it, sl.ax ?? sl.x, sl.az ?? sl.z), c = cellOf(g, a.x, a.z), c2 = c >= 0 && !g.blocked[c] ? c : nearestFree(g, a.x, a.z, 1); return c2 >= 0 && reach[c2]; }); });
}

test('ten layouts, eight zones; the limits, the defaults and what is refused', () => {
  assert.equal(LAYOUT_ORDER.length, 10); assert.deepEqual(new Set(LAYOUT_ORDER), new Set(Object.keys(OFFICE_LAYOUTS)));
  assert.deepEqual(ZONE_ORDER, ['work', 'offices', 'meeting', 'board', 'break', 'rec', 'gym', 'phones']);
  const B = pick(kinds[0][1])[0];
  for (const k of LAYOUT_ORDER) {
    const d = officeDefaults(B, k), lim = officeLimits(B, k), p = planOffice(B, d);
    assert.ok(p.ok, `${k}: ${p.why}`);
    assert.deepEqual(p.notes.filter(n => !/didn't fit/.test(n)), [], `${k}: its own defaults kept as they are`);
    for (const v of [lim.hallMin, lim.hallMax, lim.depthMin, lim.depthMax, d.hall, d.depth]) assert.equal(Math.round(v * 10), v * 10, `${k}: on the 0.1 m grid (${v})`);
    assert.ok(lim.hallMin >= 1.5 && lim.depthMin >= 3.4);
  }
  let p = planOffice(B, { ...officeDefaults(B, 'open'), hall: 99, depth: 0.5 });
  assert.match(p.notes.join(' '), /at most/); assert.match(p.notes.join(' '), /at least/);
  p = planOffice(B, { ...officeDefaults(B, 'open'), sizes: Object.fromEntries(ZONE_ORDER.map(k => [k, 0])) });
  assert.equal(p.cfg.sizes.work, 2, 'no zone at all: a work area'); assert.match(p.notes.join(' '), /one zone/);
  p = planOffice(B, { layout: 'nonsense' });
  assert.equal(p.cfg.layout, 'open', 'an unknown layout: the Open Plan');
  const tiny = { ...B, w: 8, d: 7 }; tiny.core = coreFor(tiny);
  assert.match(officeWhy(tiny) || '', /Too small/);
  assert.match(officeWhy({ ...B, core: null }) || '', /one floor/);
});

test('a meeting room is a real one: room for the 8-seat meeting table, every seat reached; a floor too shallow has none', () => {
  // (2026-11-30, the product owner: "the table thats placed on a meeting room is an actual large meeting table and therefore
  // the meeting rooms needs a certain minimum amount of space required to make it fit")
  const B = pick(kinds[0][1])[0];
  for (const k of LAYOUT_ORDER) {
    const sizes = { ...OFFICE_LAYOUTS[k].sizes, meeting: 3 }, lim = officeLimits(B, k, sizes);
    assert.ok(lim.depthMin >= MEETING_MIN.d, `${k}: with meeting rooms, rooms ${MEETING_MIN.d} m deep at least (${lim.depthMin})`);
    const p = planOffice(B, { ...officeDefaults(B, k), sizes, depth: 3 });
    assert.equal(p.cfg.depth, lim.depthMin); assert.match(p.notes.join(' '), /8-seat table/);
    for (const r of p.rooms.filter(r => r.k === 'meeting' || r.k === 'board')) assert.ok(r.x1 - r.x0 >= MEETING_MIN.w - 1e-6 && r.z1 - r.z0 >= MEETING_MIN.d - 1e-6, `${k}: a ${r.k} room ${(r.x1 - r.x0).toFixed(2)} × ${(r.z1 - r.z0).toFixed(2)}`);
  }
  const shallow = { ...B, d: 9.4 }; shallow.core = coreFor(shallow);
  const p = planOffice(shallow, officeDefaults(shallow, 'conference'));
  assert.ok(p.ok); assert.equal(p.cfg.sizes.meeting, 0); assert.equal(p.cfg.sizes.board, 0); assert.match(p.notes.join(' '), /too shallow/);
});

test('a bigger floor gets more desks and more offices; a smaller one fewer', () => {
  const B0 = pick(kinds[0][1])[0], grow = (w, d) => { const B = { ...B0, w, d }; B.core = coreFor(B); return B; };
  const small = grow(20, 16), mid = grow(27.6, 21.9), big = grow(40, 26);
  for (const k of ['open', 'cubicles', 'hybrid', 'offices']) {
    const n = B => planOffice(B, officeDefaults(B, k)).counts;
    const [a, b, c] = [n(small), n(mid), n(big)];
    assert.ok(a.desks + a.offices < b.desks + b.offices && b.desks + b.offices < c.desks + c.offices, `${k}: ${a.desks}+${a.offices} → ${b.desks}+${b.offices} → ${c.desks}+${c.offices}`);
  }
  const h1 = planOffice(mid, officeDefaults(mid, 'hybrid')).counts, h2 = planOffice(big, officeDefaults(big, 'hybrid')).counts;
  assert.ok(h2.offices > h1.offices && h2.desks > h1.desks, 'Hybrid: more offices and more desks');
});

test('an elevator on the west wall: the plan turned a quarter, its rooms along that wall', () => {
  const A = pick(kinds[3][1])[0], fr = officeFrame(A);
  assert.equal(fr.wall, 'west'); assert.equal(fr.rot, 1);
  const p = planOffice(A, officeDefaults(A, 'hybrid'));
  const ix0 = -A.w / 2 + WALL_T;
  for (const c of p.view.cells.filter(c => c.k === 'offices')) assert.ok(Math.abs(c.x0 - ix0) < 0.05, 'its offices on the west wall');
});

for (const [what, want] of kinds) {
  test(`${what}: every layout, as it comes and at its limits, built as planned — every desk, room and piece reached`, t => {
    const Bs = pick(want);
    if (!Bs.length) { t.skip(`no ${what} here`); return; }
    let floors = 0, desks = 0;
    for (const B0 of Bs) for (const k of LAYOUT_ORDER) {
      const d = officeDefaults(B0, k), lim = officeLimits(B0, k);
      for (const [cfg, roll] of [[d, 7], [{ ...d, hall: lim.hallMax, depth: lim.depthMin, sizes: Object.fromEntries(ZONE_ORDER.map(z => [z, 3])), style: 'cubicles', office: 'large' }, 11], [{ ...d, hall: lim.hallMin, depth: lim.depthMax, style: 'standing' }, 13], [{ ...d, style: 'benches' }, 17]]) {
        const p = planOffice(B0, cfg);
        assert.ok(p.ok, p.why);
        const { B, L } = at(B0, 1, roll, p.cfg), tag = `${B0.name} ${k} ${p.cfg.style} h${p.cfg.hall} d${p.cfg.depth}`;
        floors++;
        assert.equal(L.theme, 'office'); assert.equal(L.name, OFFICE_LAYOUTS[k].name);
        const n = L.items.filter(it => WORK.test(it.t) && p.view.cells.some(c => (c.k === 'work') && inR(it, c))).length;
        assert.ok(n >= p.counts.desks * 0.95, `${tag}: ${n} of the ${p.counts.desks} desks planned`);
        desks += n;
        for (const c of p.view.cells) { const re = KEY[c.k]; if (re) assert.ok(L.items.some(it => re.test(it.t) && inR(it, c)), `${tag}: the ${c.label} has its pieces`); }
        const lostSeats = seatsLost(B, 1, L).filter(it => it.t === 'meeting_table');
        assert.deepEqual(lostSeats.map(it => `${it.x},${it.z}`), [], `${tag}: every seat of every meeting table reached`);
        assert.deepEqual(unreached(B, 1, L).map(it => it.t), [], `${tag}: everything one uses reached from the elevator`);
        const ix0 = -B.w / 2 + WALL_T - 0.05, ix1 = B.w / 2 - WALL_T + 0.05, iz0 = -B.d / 2 + WALL_T - 0.05, iz1 = B.d / 2 - WALL_T + 0.05;
        for (const it of L.items) { const bb = itemAABB(it, CATALOG[it.t].rect); assert.ok(bb.x0 >= ix0 && bb.x1 <= ix1 && bb.z0 >= iz0 && bb.z1 <= iz1, `${tag}: ${it.t} inside the walls`); }
        // nothing lies in a doorway or before the elevator (2026-11-30: "the gym places yoga mats on the entrance")
        const ways = [...(L.doors || []).map(d => (d.axis === 'x' ? { x0: d.x - d.w / 2, z0: d.z - 0.8, x1: d.x + d.w / 2, z1: d.z + 0.8 } : { x0: d.x - 0.8, z0: d.z - d.w / 2, x1: d.x + 0.8, z1: d.z + d.w / 2 })),
          ...levelEntries(B, 1).map(e => ({ x0: e.x - 0.6, z0: e.z - 0.6, x1: e.x + 0.6, z1: e.z + 0.6 }))];
        for (const it of L.items.filter(x => x.t === 'yoga_mat' || x.t === 'rug')) { const bb = itemAABB(it, CATALOG[it.t].rect); assert.ok(!ways.some(w => bb.x0 < w.x1 && bb.x1 > w.x0 && bb.z0 < w.z1 && bb.z1 > w.z0), `${tag}: a ${it.t} in a doorway or the elevator's way`); }
      }
    }
    t.diagnostic(`${floors} floors, ${desks} desks built and checked`);
  });
}

// ------------------------------------------------------------------------------------------------ the layout editor
const lists = p => { const o = { west: [], east: [], front: [], open: [] }; for (const r of [...p.rooms, ...p.areas]) if (r.seg && !r.empty) o[r.seg][r.i] = r; return o; };
const near = (a, b) => a.k === b.k && ['x0', 'z0', 'x1', 'z1'].every(k => Math.abs(a[k] - b[k]) < 0.02);

test('any of the ten as a layout of one\'s own lays the floor out the same; the ten stay as they are', () => {
  const frozen = JSON.stringify(OFFICE_LAYOUTS);
  for (const [, want] of kinds) for (const B of pick(want)) for (const k of LAYOUT_ORDER) {
    const p = planOffice(B, officeDefaults(B, k)), c = toCustom(p), q = planOffice(B, c);
    assert.equal(c.layout, CUSTOM); assert.equal(c.base, k);
    assert.equal(q.view.cells.length, p.view.cells.length, `${B.name} ${k}: as many rooms and zones`);
    for (const a of p.view.cells) assert.ok(q.view.cells.some(b => near(a, b)), `${B.name} ${k}: the ${a.k} where it was`);
    assert.equal(q.counts.desks, p.counts.desks, `${B.name} ${k}: the same desks`);
    assert.ok(sameOffice(q.cfg, planOffice(B, q.cfg).cfg), `${B.name} ${k}: planned again, the same`);
    for (const r of [...q.rooms, ...q.areas]) if (r.seg && !r.empty) assert.equal(q.cfg.custom[r.seg][r.i].k, r.k, 'each room its place in its list');
  }
  assert.equal(JSON.stringify(OFFICE_LAYOUTS), frozen, 'the ten untouched');
  assert.ok(Object.isFrozen(OFFICE_LAYOUTS));
});

test('the editor: resize, move, add, change, split, take out — each kept to what fits, or refused with what to do first', () => {
  const B0 = pick(kinds[0][1])[0], B = { ...B0, w: 27.3, d: 21.6 }; B.core = coreFor(B);
  const c0 = officeDefaults(B, 'wellness'), p0 = planOffice(B, c0), L0 = lists(p0);
  // a resize: the wall between two zones moved, each kept to its least
  const sg = ['open', 'west', 'east'].find(k => L0[k].length >= 2), [a, b] = L0[sg], wa = a.x1 - a.x0, wb = b.x1 - b.x0;
  let r = editOffice(B, c0, { do: 'resize', seg: sg, i: 0, d: 1.5 });
  assert.equal(r.cfg.layout, CUSTOM); assert.equal(r.cfg.base, 'wellness');
  assert.ok(Math.abs(r.cfg.custom[sg][0].w - (wa + 1.5)) < 0.02 && Math.abs(r.cfg.custom[sg][1].w - (wb - 1.5)) < 0.02, 'one 1.5 m wider, the other 1.5 m narrower');
  assert.deepEqual(r.sel, { seg: sg, i: 0 });
  r = editOffice(B, c0, { do: 'resize', seg: sg, i: 0, d: 99 });
  assert.ok(Math.abs(r.cfg.custom[sg][1].w - minWidth(b.k, 'small', sg === 'open')) < 0.02, 'pushed all the way: the other at its least, not gone');
  assert.match(editOffice(B, c0, { do: 'resize', seg: sg, i: 5, d: 1 }).why, /No wall/);
  // a room added where it fits, chosen; until there is no room for it, said (on a bigger floor, a few fit)
  const BB = { ...B0, w: 40, d: 26 }; BB.core = coreFor(BB);
  let c = officeDefaults(BB, 'wellness'), added = 0, why = '';
  for (let n = 0; n < 12 && !why; n++) { const e = editOffice(BB, c, { do: 'add', k: 'meeting' }); if (e.why) why = e.why; else { c = e.cfg; added++; assert.equal(e.cfg.custom[e.sel.seg][e.sel.i].k, 'meeting', 'the new one chosen'); } }
  assert.ok(added >= 1, 'a meeting room added'); assert.match(why, /No room for a meeting room \(6\.2 m wide at least\): make a room smaller or take one out first/);
  assert.match(editOffice(B, c0, { do: 'add', k: 'meeting' }).why || '', /^$|make a room smaller or take one out first/);
  const pm = planOffice(BB, c);
  for (const rm of pm.rooms.filter(x => x.k === 'meeting')) assert.ok(rm.x1 - rm.x0 >= MEETING_MIN.w - 1e-6, 'each meeting room wide enough for its table');
  assert.equal(addable(pm).room.meeting, null, 'addable agrees: no room for another');
  // a split too narrow; taken out
  const pb = planOffice(BB, c), Lb = lists(pb), full = ['west', 'east'].find(k => Lb[k].some(x => x.k === 'meeting'));
  const mi = Lb[full].findIndex(x => x.k === 'meeting');
  if (Lb[full][mi].x1 - Lb[full][mi].x0 < 2 * MEETING_MIN.w) assert.match(editOffice(BB, c, { do: 'split', seg: full, i: mi }).why, /Too narrow to make two \(12\.4 m at least\)/);
  r = editOffice(BB, c, { do: 'remove', seg: full, i: 0 });
  assert.equal(r.cfg.custom[full].length, Lb[full].length - 1); assert.equal(r.sel, null);
  // moved along the wall, to the other side of the lobby, out to the open floor (a kind both take) — not a private office
  r = editOffice(B, c0, { do: 'add', k: 'phones' });
  const from = r.sel.seg, to = from === 'west' ? 'east' : 'west', c2 = r.cfg;
  const m = editOffice(B, c2, { do: 'move', seg: from, i: r.sel.i, to, at: 0 });
  if (m.cfg) { assert.equal(m.cfg.custom[to][0].k, 'phones'); assert.deepEqual(m.sel, { seg: to, i: 0 }); } else assert.match(m.why, /No room on that side/);
  const brk = lists(p0).west.concat(lists(p0).east).find(x => x.k === 'break');
  if (brk && p0.segs.open) {
    const e = editOffice(B, c0, { do: 'move', seg: brk.seg, i: brk.i, to: 'open', at: 0 });
    if (e.cfg) assert.equal(e.cfg.custom.open[0].k, 'break', 'the break room out on the open floor'); else assert.match(e.why, /No room on the open floor/);
  }
  const off = editOffice(B, c0, { do: 'kind', seg: L0.west.length ? 'west' : 'east', i: 0, k: 'offices' });
  assert.ok(off.cfg, off.why);
  assert.match(editOffice(B, off.cfg, { do: 'move', seg: off.sel.seg, i: 0, to: 'open', at: 0 }).why, /Private offices stay along the walls/);
  // a kind wider than the room's side can take: refused
  const narrowSide = ['west', 'east'].find(k => p0.segs[k] && p0.segs[k][1] - p0.segs[k][0] < 13);
  if (narrowSide) assert.match(editOffice(B, c0, { do: 'kind', seg: narrowSide, i: 0, k: 'board' }).why || '', /^$|No room on that side for a conference room/);
  assert.match(editOffice(B, c0, { do: 'nonsense' }).why, /No such change/);
});

test('a layout of one\'s own stretches and squeezes with the building, its rooms in order; what no longer fits comes back', () => {
  const B0 = pick(kinds[0][1])[0], size = (w, d) => { const B = { ...B0, w, d }; B.core = coreFor(B); return B; };
  const B = size(27.3, 21.6);
  let c = officeDefaults(B, 'agile');
  for (const op of [{ do: 'add', k: 'phones' }, { do: 'add', k: 'offices' }]) { const e = editOffice(B, c, op); if (e.cfg) c = e.cfg; }
  c = c.layout === CUSTOM ? c : toCustom(planOffice(B, c));
  const p = planOffice(B, c), order = q => ['west', 'east', 'front', 'open'].map(k => q.cfg.custom[k].map(x => x.k).join(',')).join('|');
  const big = planOffice(size(40, 26), c);
  assert.equal(order(big), order(p), 'bigger: the same rooms in the same order');
  const share = (q, sg, i) => { const l = lists(q)[sg]; return (l[i].x1 - l[i].x0) / (q.segs[sg][1] - q.segs[sg][0]); };
  for (const sg of ['west', 'east', 'open']) for (let i = 0; i < lists(p)[sg].length; i++) assert.ok(Math.abs(share(big, sg, i) - share(p, sg, i)) < 0.2, `${sg} ${i}: about its share of the wall`);
  assert.ok(big.counts.desks > p.counts.desks, `more desks (${p.counts.desks} → ${big.counts.desks})`);
  const small = planOffice(size(17, 15), c);
  assert.ok(small.ok);
  for (const sg of ['west', 'east', 'open']) for (const x of small.cfg.custom[sg]) assert.ok(x.w >= minWidth(x.k, c.office, sg === 'open') - 0.01, `squeezed: each at its least at most (${x.k} ${x.w})`);
  if (order(small) !== order(p)) assert.match(small.notes.join(' '), /didn't fit/);
  assert.equal(order(planOffice(B, c)), order(p), 'its size again: as it was');
});

test('layouts of one\'s own built: random edits on every kind of building, every room furnished, everything reached', t => {
  let seed = 9, floors = 0, edits = 0;
  const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
  for (const [, want] of kinds) for (const B0 of pick(want).slice(0, 2)) for (const base of ['open', 'offices', 'wellness', 'cowork']) {
    let c = officeDefaults(B0, base);
    for (let n = 0; n < 9; n++) {
      const p = planOffice(B0, c), L = lists(p), segs = Object.keys(L).filter(k => L[k].length), sg = segs[rnd(segs.length)];
      const i = sg ? rnd(L[sg].length) : 0, kinds2 = sg === 'open' ? OPEN_KINDS : ROOM_KINDS;
      const ops = [{ do: 'resize', seg: sg, i, d: (rnd(80) - 40) / 10 }, { do: 'kind', seg: sg, i, k: kinds2[rnd(kinds2.length)] }, { do: 'split', seg: sg, i },
        { do: 'remove', seg: sg, i }, { do: 'add', k: ROOM_KINDS[rnd(ROOM_KINDS.length)] }, { do: 'add', k: OPEN_KINDS[rnd(OPEN_KINDS.length)], open: true },
        { do: 'move', seg: sg, i, to: segs[rnd(segs.length)], at: rnd(4) }];
      const e = editOffice(B0, c, ops[rnd(ops.length)]);
      if (e.cfg) { c = e.cfg; edits++; }
    }
    const p = planOffice(B0, c);
    assert.ok(p.ok, p.why);
    const { B, L } = at(B0, 1, 5, p.cfg), tag = `${B0.name} from ${base}: ${['west', 'east', 'front', 'open'].map(k => p.cfg.custom?.[k]?.map(x => `${x.k}${x.w}`).join(',')).join(' | ')}`;
    floors++;
    assert.equal(L.name, c.layout === CUSTOM ? 'Custom Office' : OFFICE_LAYOUTS[c.layout].name);
    for (const cell of p.view.cells) { const re = KEY[cell.k]; if (re) assert.ok(L.items.some(it => re.test(it.t) && inR(it, cell)), `${tag}: the ${cell.label} has its pieces`); }
    for (const rm of p.rooms.filter(x => x.k === 'meeting' || x.k === 'board')) assert.ok(rm.x1 - rm.x0 >= MEETING_MIN.w - 1e-6 && rm.z1 - rm.z0 >= MEETING_MIN.d - 1e-6, `${tag}: room for the meeting table`);
    const n = L.items.filter(it => WORK.test(it.t) && p.view.cells.some(cc => cc.k === 'work' && inR(it, cc))).length;
    assert.ok(n >= p.counts.desks * 0.95, `${tag}: ${n} of the ${p.counts.desks} desks planned`);
    assert.deepEqual(seatsLost(B, 1, L).map(it => `${it.x},${it.z}`), [], `${tag}: every seat of every meeting table reached`);
    assert.deepEqual(unreached(B, 1, L).map(it => it.t), [], `${tag}: everything one uses reached from the elevator`);
  }
  t.diagnostic(`${floors} floors of one's own, ${edits} edits`);
});
