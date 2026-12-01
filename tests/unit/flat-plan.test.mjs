// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Apartment Unit Configurator's plan (shared/flat-plan.js) and the floors built from it (server/world/layouts.js
// plannedFlats): in every kind of building, for every layout it allows (a middle hallway, a spine, a side hallway), every
// number of flats and hallway width, what is built is what was planned — the same flats where the preview drew them —
// and every flat is a home (a bed, a shower or bath, a toilet, a fridge and a counter) that one walks into from the
// elevator, its bed reached; nothing of the floor is left over; what doesn't fit is said and kept to what does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld, freshLevel } from '../../server/world/generate.js';
import { planFlats, flatFrame, flatsWhy, flatsNow, FLAT_MIN_W, FLAT_MIN_D, HALL_MIN, FLAT_LAYOUTS } from '../../shared/flat-plan.js';
import { levelConnected } from '../../shared/edit.js';
import { levelEntries } from '../../shared/building.js';
import { buildGrid, nearestFree, flood, cellOf } from '../../shared/navgrid.js';
import { itemToLocal } from '../../shared/geom.js';
import { CATALOG } from '../../shared/catalog.js';
import { coreFor } from '../../server/world/layouts.js';

const world = generateWorld({ seed: 'flat-plan', population: 400 });
const kinds = [
  ['an apartment building', B => B.type === 'apartment'],
  ['an office tower', B => B.type === 'office' && B.w >= 16 && B.d >= 12],
  ['a small office', B => B.type === 'office' && (B.w < 16 || B.d < 12) && B.d >= 11],
  ['a headquarters', B => B.type === 'hq'],
  ['a shop, café or gym (its elevator in a corner)', B => ['shop', 'cafe', 'restaurant', 'gym'].includes(B.type)],
];
const pick = want => world.buildings.filter(B => B && !B.gone && B.floors >= 2 && want(B) && !flatsWhy(B)).slice(0, 3);
const inRect = (it, U) => it.x >= U.x0 - 1e-6 && it.x <= U.x1 + 1e-6 && it.z >= U.z0 - 1e-6 && it.z <= U.z1 + 1e-6;
const area = r => (r.x1 - r.x0) * (r.z1 - r.z0);
/** Floor f of B laid out as configured (as the server lays it out: lvl.flats). */
function build(B0, cfg, roll = 7) {
  const f = 1, B = { ...B0, flatCfg: { [f]: cfg } };
  return { B, f, L: freshLevel(B, f, roll, 'residential') };
}
/** What of flat U one can't get to from the elevator: its middle, or a piece one uses there (by its slots: where one
 *  lies, sits or stands to use it). */
function unreached(B, f, L, U) {
  const g = buildGrid(B, L), reach = flood(g, levelEntries(B, f).map(p => nearestFree(g, p.x, p.z, 3)).filter(c => c >= 0)), out = [];
  const mid = nearestFree(g, (U.x0 + U.x1) / 2, (U.z0 + U.z1) / 2, 3);
  if (mid < 0 || !reach[mid]) out.push('its middle');
  for (const it of L.items.filter(x => inRect(x, U) && CATALOG[x.t]?.slots?.length)) {   // (what one sits, lies or stands at: a bed, a seat, the shower, the kitchen)
    const ok = CATALOG[it.t].slots.some(sl => { const a = itemToLocal(it, sl.ax ?? sl.x, sl.az ?? sl.z), c = cellOf(g, a.x, a.z), c2 = c >= 0 && !g.blocked[c] ? c : nearestFree(g, a.x, a.z, 1); return c2 >= 0 && reach[c2]; });
    if (!ok) out.push(it.t);
  }
  return out;
}

test('the plan: the layouts that fit, limits, clamps and reasons', () => {
  const office = pick(kinds[1][1])[0], apt = pick(kinds[0][1])[0];
  const fo = flatFrame(office), fa = flatFrame(apt);
  assert.deepEqual(Object.keys(fo.options).sort(), ['center', 'side', 'spine'], 'an office tower: a middle hallway, a spine or a side hallway');
  assert.equal(fo.best, 'center', 'the middle hallway takes the most flats');
  assert.ok(fo.options.center.max > fo.options.side.max, `more flats than along a side (${fo.options.center.max} > ${fo.options.side.max})`);
  assert.deepEqual(Object.keys(fa.options).sort(), ['center', 'side'], 'an apartment building: its middle hallway, or a side one (no spine: its elevator is at an end)');
  assert.ok(fa.options.center.hallMin >= HALL_MIN && fa.options.center.hallDefault === 2.9, 'its usual middle hallway: 2.9 m');
  for (const o of Object.values(fo.options)) for (const k of ['hallMin', 'hallMax', 'hallDefault']) assert.equal(Math.round(o[k] * 10), o[k] * 10, `${o.layout} ${k} on the 0.1 m grid (${o[k]})`);
  let p = planFlats(office, {});
  assert.equal(p.layout, 'center'); assert.equal(p.count, fo.options.center.max, 'unasked: the layout and the count that take the most flats');
  p = planFlats(office, { layout: 'side', count: 99 });
  assert.equal(p.count, fo.options.side.max); assert.match(p.notes.join(' '), /At most/);
  p = planFlats(office, { layout: 'side', count: 3, hall: 0.5 });
  assert.equal(p.hall, fo.options.side.hallMin); assert.match(p.notes.join(' '), /at least/);
  p = planFlats(office, { layout: 'side', count: 3, hall: 99 });
  assert.equal(p.hall, fo.options.side.hallMax); assert.ok(p.depth >= FLAT_MIN_D - 0.01, `flats still ${FLAT_MIN_D} m deep (${p.depth})`);
  p = planFlats(apt, { layout: 'spine' });
  assert.equal(p.layout, fa.best); assert.match(p.notes.join(' '), /doesn't fit/);
  assert.equal(planFlats(apt, { rows: 1 }).layout, 'side', 'as asked before layouts: one row'); assert.equal(planFlats(apt, { rows: 2 }).layout, 'center');
  p = planFlats(apt, { layout: 'center', count: 1 });
  assert.equal(p.count, 2, 'a middle hallway: a flat on each side at least');
  const odd = fa.options.center.max % 2 ? fa.options.center.max : fa.options.center.max - 1;
  p = planFlats(apt, { layout: 'center', count: odd });
  assert.deepEqual([p.flats.filter(x => x.group === '0').length, p.flats.filter(x => x.group === '1').length], [(odd + 1) / 2, (odd - 1) / 2], 'the odd one on the entrance side');
  for (const x of planFlats(office, { layout: 'spine' }).flats) assert.ok(x.w >= FLAT_MIN_W - 1e-6 && x.d >= FLAT_MIN_D - 1e-6, `${x.s}: ${x.w} × ${x.d}`);
  const shallow = { ...office, d: 9 }; shallow.core = coreFor(shallow);
  assert.match(flatsWhy(shallow), /shallow/);
  const narrow = { ...office, w: 4.5 }; narrow.core = coreFor(narrow);
  assert.match(flatsWhy(narrow) || '', /narrow|shallow/);
});

test('the product owner\'s floor (27.6 × 21.9 m, the elevator by the back wall): 9 flats off a middle hallway, 8 off a spine, 5 along a side', () => {
  const B = { ...pick(kinds[1][1])[0], w: 27.6, d: 21.9 }; B.core = coreFor(B);
  const fr = flatFrame(B);
  assert.deepEqual([fr.options.center.max, fr.options.spine.max, fr.options.side.max], [9, 8, 5]);
  for (const layout of ['center', 'spine', 'side']) {
    const p = planFlats(B, { layout });
    // nothing left over: the flats and the hallways make up the floor (the elevator stands in a hallway)
    const sum = p.flats.reduce((t, u) => t + area(u), 0) + p.halls.reduce((t, h) => t + area(h), 0);
    assert.ok(Math.abs(sum - fr.length * fr.depth) < 0.05, `${layout}: the floor all used (${sum.toFixed(2)} of ${(fr.length * fr.depth).toFixed(2)} m²)`);
    for (const a of p.flats) for (const b of p.flats) if (a !== b) assert.ok(a.x1 <= b.x0 + 1e-6 || b.x1 <= a.x0 + 1e-6 || a.z1 <= b.z0 + 1e-6 || b.z1 <= a.z0 + 1e-6, `${layout}: ${a.s} and ${b.s} apart`);
    assert.equal(new Set(p.flats.map(u => u.s)).size, p.flats.length, `${layout}: each flat its own seed`);
  }
});

for (const [what, want] of kinds) {
  test(`${what}: every layout, count and hallway it allows is built as planned, every flat a home one walks into from the elevator`, t => {
    const Bs = pick(want);
    if (!Bs.length) { t.skip(`no ${what} here`); return; }
    let floors = 0, flats = 0;
    for (const B0 of Bs) {
      const fr = flatFrame(B0);
      for (const [layout, opt] of Object.entries(fr.options)) {
        assert.ok(FLAT_LAYOUTS[layout]);
        for (const hall of [opt.hallMin, Math.round((opt.hallMin + opt.hallMax) * 5) / 10, opt.hallMax]) for (let count = opt.min; count <= opt.max; count++) {
          const p = planFlats(B0, { layout, hall, count });
          assert.ok(p.ok && !p.notes.length, `${layout} ${hall} ${count}: ${p.notes.join('; ')}`);
          const at = `${B0.name} ${layout} hall ${hall} × ${count}`;
          const { B, f, L } = build(B0, { layout, hall: p.hall, count: p.count }, count * 31 + hall * 10);
          floors++;
          assert.equal(L.units.length, p.count, `${at}: as many flats as planned`);
          for (const x of p.flats) {
            const U = L.units.find(u => u.s === x.s);
            assert.ok(U, `${at}: flat ${x.s} built`);
            // (the built flat's inside: a party wall's half, 0.06 m, inside the span the preview draws)
            for (const k of ['x0', 'x1', 'z0', 'z1']) assert.ok(Math.abs(U[k] - x[k]) < 0.07, `${at}: flat ${x.s} where the preview drew it (${k} ${U[k]} vs ${x[k]})`);
            const ts = new Set(L.items.filter(it => inRect(it, U)).map(it => it.t));
            const miss = [[[...ts].some(t2 => t2.startsWith('bed_')), 'a bed'], [ts.has('shower') || ts.has('bathtub'), 'a shower'], [ts.has('toilet'), 'a toilet'], [ts.has('fridge'), 'a fridge'], [ts.has('counter') || ts.has('kitchen'), 'a counter']].filter(([ok]) => !ok).map(([, w]) => w);
            assert.deepEqual(miss, [], `${at}: flat ${x.s} (${x.w} × ${x.d} m) has everything`);
            assert.deepEqual(unreached(B, f, L, U), [], `${at}: flat ${x.s} walked into from the elevator, all in it reached`);
            flats++;
          }
          assert.ok(levelConnected(B, f, L), `${at}: the elevator reached`);
          const now = flatsNow(B, L, f);
          assert.deepEqual([now.layout, now.count, now.hall], [p.layout, p.count, p.hall], `${at}: read back from the floor`);
        }
      }
    }
    assert.ok(floors > 0 && flats > 0);
    t.diagnostic(`${floors} floors, ${flats} flats built and checked`);
  });
}

test('a floor laid out by itself (no layout chosen) reads back as its own: an apartment building\'s middle hallway', () => {
  const B = pick(kinds[0][1])[0], L = world.levels[B.lv[1]];
  const now = flatsNow(B, L, 1);
  assert.equal(now.layout, 'center'); assert.equal(now.count, L.units.length);
  assert.ok(Math.abs(now.hall - 2.9) < 0.15, `its hallway (${now.hall})`);
});
