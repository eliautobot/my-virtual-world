// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base in the simulation (shared/home-base.js, server/sim/agents.js): an agent kept in a building is there at once
// (across town it steps in at the door; near, it walks) and then never leaves it — whatever its routine, its hunger or its
// night bring — even when it lives and works elsewhere; kept to one floor, it stays on that floor; kept during set hours,
// it is free outside them; orders for outside are refused whoever gives them (why: home_base) and one it had ends; only
// its owner in person takes it out ("follow me"), and let go it is back at once.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld } from '../../server/world/generate.js';
import { generatePopulation } from '../../server/sim/population.js';
import { WorldIndex } from '../../server/sim/windex.js';
import { Sim } from '../../server/sim/sim.js';
import { evalPlan } from '../../server/sim/plan.js';
import { ctxB, ctxF, ctxOf } from '../../shared/constants.js';
import { doorPoints } from '../../shared/building.js';
import { toWorld } from '../../shared/geom.js';
import { keptAt, inKeep, checkKeep, criticalNeeds, activeKeep, inAllKeeps } from '../../shared/home-base.js';

const AGENTS = 8, HOUR = 3600 / 16;   // (sim seconds in a world hour: dayScale 16)

function city({ pop = 400, seed = 'hb-unit' } = {}) {
  const world = generateWorld({ seed, population: pop });
  const roster = Array.from({ length: AGENTS }, (_, k) => ({ agentId: `hb-agent-${k + 1}`, name: `Agent ${k + 1}`, emoji: '🤖', role: 'Tester' }));
  const people = generatePopulation(world, new WorldIndex(world), { population: pop, roster });
  const sim = new Sim(world, people, { budgetMs: 1e9 });
  let T = 0;
  sim.now = () => T;
  sim.clock = { simBase: 0, realBase: 0, rate: 1, dayBase: 6 * 3600, dayScale: 16 };
  return { world, people, sim, advance: dt => { T += dt; }, t: () => T };
}
/** Runs the city for worldHours, calling look(t) after every step. */
function run(c, worldHours, look = null, step = 2) {
  const end = c.t() + worldHours * HOUR;
  while (c.t() < end) { c.advance(step); c.sim.tick(); c.sim.flush(); look?.(c.t()); }
}
const where = (a, t) => evalPlan(a.plan, t);
const inside = (a, k, t) => { const e = where(a, t); return e.ctx >= 0 && inKeep(k, ctxB(e.ctx), ctxF(e.ctx)); };
/** A building other than the agent's home and work, with desks, beds and a kitchen or fridge somewhere: an office. */
function elsewhere(c, a) {
  const W = c.world, idx = c.sim.index;
  return W.buildings.find(B => B && !B.gone && B.type === 'office' && B.idx !== a.p.home?.b && B.idx !== a.p.job?.b
    && Array.from({ length: B.floors }, (_, f) => f).some(f => idx.findUses(B.lv[f], new Set(['work'])).length));
}

test('shared rules: keptAt, inKeep, checkKeep, criticalNeeds', () => {
  const k = { b: 3, f: -1, mode: 'always' };
  assert.ok(keptAt(k, 3, 0) && keptAt(k, 23.5, 6));
  const h = { b: 3, f: 2, mode: 'hours', start: 9, end: 17, days: 0b0011111 };
  assert.ok(keptAt(h, 9, 0) && keptAt(h, 16.9, 4));
  assert.ok(!keptAt(h, 8.9, 0) && !keptAt(h, 17, 0) && !keptAt(h, 12, 5), 'off its hours and on Saturday: free');
  assert.ok(inKeep(k, 3, 7) && !inKeep(k, 4, 0) && inKeep(h, 3, 2) && !inKeep(h, 3, 1));
  assert.deepEqual(checkKeep({}, 4), { mode: 'always', f: -1 });
  assert.deepEqual(checkKeep({ mode: 'hours', start: 22, end: 6, days: 127, f: 1 }, 4), { mode: 'hours', f: 1, start: 22, end: 30, days: 127 });
  for (const bad of [{ mode: 'sometimes' }, { f: 4 }, { f: -2 }, { mode: 'hours', start: 9, end: 9.5 }, { mode: 'hours', start: 9, end: 17, days: 0 }]) assert.ok(checkKeep(bad, 4) instanceof Error, JSON.stringify(bad));
  assert.deepEqual(criticalNeeds({ hunger: 0.5, energy: 0.1, hygiene: 0.2, social: 0.9, fun: 0.21 }), ['energy', 'hygiene', 'fun']);
});

/** Just inside building B's door (where a kept agent from across town steps in). */
const doorOf = B => { const d = doorPoints(B), w = toWorld(B, d.inside.x, d.inside.z); return { x: w.x, z: w.z }; };

test('kept all the time: in its Home Base at once, then never outside it for two world days — living and working elsewhere too', () => {
  const c = city();
  c.sim.start();
  run(c, 2);
  const brain = c.sim.brain, vips = c.sim.agents.filter(a => a.p.vip && a.plan);
  const a = vips.find(x => x.p.home && x.p.job?.b !== undefined && elsewhere(c, x));
  assert.ok(a, 'an agent with a home and a job, and an office that is neither');
  const B = elsewhere(c, a), k = { b: B.idx, f: -1, mode: 'always', since: Date.now() };
  const e0 = where(a, c.t()), door = doorOf(B), far = Math.hypot(e0.x - door.x, e0.z - door.z) > 40;
  a.p.keep = k;
  brain.interruptSoon(a);
  // (2026-11-30, the product owner: "agents still leave the building": kept means kept — across town it steps in at
  // the door at once, not after a walk of many real minutes; the only jump is to the door)
  let jumps = 0, inAt = null, last = where(a, c.t()), t0 = c.t();
  run(c, 2, t => {
    const e = where(a, t);
    if (Math.hypot(e.x - last.x, e.z - last.z) > 25) { jumps++; assert.ok(Math.hypot(e.x - door.x, e.z - door.z) < 3 && e.ctx === ctxOf(B.idx, 0), 'a jump only to just inside the door'); }
    if (inAt === null && e.ctx >= 0 && ctxB(e.ctx) === k.b) inAt = t - t0;
    last = e;
  });
  assert.ok(jumps <= 1 && (far ? jumps === 1 : true), `${far ? 'from across town: in at the door' : 'near: it walked'} (${jumps} jump)`);
  assert.ok(inAt !== null && inAt < (far ? 20 : 120), `in the building ${inAt?.toFixed(1)} s after being kept`);
  assert.ok(inside(a, k, c.t()), 'inside its Home Base');
  let out = 0, samples = 0, acts = new Set();
  run(c, 48, t => { samples++; if (!inside(a, k, t)) out++; if (a.act) acts.add(a.act.kind); });
  assert.equal(out, 0, `never outside its Home Base (${out} of ${samples} samples; it did ${[...acts].join(', ')})`);
  assert.ok(acts.has('sleep'), 'it slept there (a free bed, or a sofa)');
  assert.ok(acts.has('meal') || acts.has('home'), 'it ate there');
});

test('kept to one floor: it stays on that floor', () => {
  const c = city({ seed: 'hb-floor' });
  c.sim.start();
  run(c, 2);
  const a = c.sim.agents.find(x => x.p.vip && x.plan && x.p.job?.b !== undefined && c.world.buildings[x.p.job.b]?.floors > 1 && x.p.job.kind !== 'remote');
  assert.ok(a, 'an agent working in a building of more than one floor');
  const k = { b: a.p.job.b, f: a.p.job.f, mode: 'always' };
  a.p.keep = k;
  c.sim.brain.interruptSoon(a);
  run(c, 0.5);
  assert.ok(inside(a, k, c.t()), 'on its floor half a world hour later (in at the door, up to its floor)');
  let off = 0;
  run(c, 24, t => { if (!inside(a, k, t)) off++; });
  assert.equal(off, 0, 'never off its floor for a world day');
});

test('kept during set hours: inside then, free outside them; its own orders out are refused while kept', () => {
  const c = city({ seed: 'hb-hours' });
  c.sim.start();
  run(c, 1);
  const brain = c.sim.brain;
  const a = c.sim.agents.find(x => x.p.vip && x.plan && x.p.home && elsewhere(c, x));
  const B = elsewhere(c, a), k = { b: B.idx, f: -1, mode: 'hours', start: 9, end: 17, days: 0b1111111 };
  a.p.keep = k;
  let inHours = 0, outInHours = 0, outsideOff = 0;
  run(c, 48, t => {
    const h = brain.hour(t);
    if (h >= 11 && h < 16.9) { inHours++; if (!inside(a, k, t)) outInHours++; }
    if ((h >= 23 || h < 6) && !inside(a, k, t)) outsideOff++;
  });
  assert.ok(inHours > 0);
  assert.equal(outInHours, 0, 'inside during its hours (from two hours after they start)');
  assert.ok(outsideOff > 0, 'off its hours it went home for the night');
  // (in its hours: an order of its own for somewhere outside is refused)
  while (!(brain.hour(c.t()) >= 12 && brain.hour(c.t()) < 15)) run(c, 0.5);
  assert.ok(brain.keepOf(a, c.t()));
  assert.deepEqual(brain.order(a, { kind: 'jog' }), { ok: false, why: 'home_base' });
  assert.deepEqual(brain.order(a, { kind: 'park' }), { ok: false, why: 'home_base' });
  const lo = brain.leisureOptions(a, brain.hour(c.t()), brain.day(c.t())).map(o => o[0]);
  assert.ok(!lo.includes('jog') && !lo.includes('park'), `free time offers nothing outside (${lo})`);
});

test('orders out refused whoever gives them; only its owner in person takes it along, and let go it is back at once', () => {
  const c = city({ seed: 'hb-comp' });
  c.sim.start();
  run(c, 3);
  const brain = c.sim.brain;
  const a = c.sim.agents.find(x => x.p.vip && x.plan && x.p.job?.b !== undefined && x.p.job.kind !== 'remote');
  const k = { b: a.p.job.b, f: -1, mode: 'always' };
  // an order out it had before it was kept (its owner sent it to the park) ends when it is kept
  const park = brain.order(a, { kind: 'park', minutes: 120, by: 1, via: 'button' });
  a.p.keep = k;
  brain.interruptSoon(a);
  run(c, 1);
  assert.ok(inside(a, k, c.t()), 'kept at work');
  if (park.ok) assert.equal(a.order, null, 'the park its owner sent it to: ended once kept');
  // someone outdoors to go with; its owner's buttons, chat and its own AI (by its owner) can't send it out
  const j = c.sim.agents.findIndex(o => o && o !== a && o.plan && !o.p.vip && where(o, c.t()).ctx < 0);
  assert.ok(j >= 0, 'someone outdoors');
  for (const o of [{ kind: 'follow', lead: { kind: 'person', i: j }, minutes: 90, by: 1, via: 'button' }, { kind: 'park', by: 1, via: 'brain' }, { kind: 'jog', by: 1, via: 'chat' },
    { kind: 'hold', spot: { ...where(c.sim.agents[j], c.t()), ctx: -1 }, minutes: 30, by: 1, via: 'button' }]) {
    assert.deepEqual(brain.order(a, o), { ok: false, why: 'home_base' }, `${o.kind} (${o.via}): refused`);
  }
  // its owner in person ("follow me": a player — here walking with that resident outdoors)
  const me = () => { const e = where(c.sim.agents[j], c.sim.now()); return { x: e.x, y: e.y, z: e.z, ctx: e.ctx < 0 ? -1 : e.ctx, moving: false }; };
  c.sim.leads = { ...(c.sim.leads || {}), player: () => me() };
  const r = brain.order(a, { kind: 'follow', lead: { kind: 'player', id: 1 }, minutes: 90, by: 1, via: 'button' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(brain.keepOf(a, c.t()), null, 'with its owner in person it is not held');
  let left = false;
  run(c, 1, t => { if (!inside(a, k, t)) left = true; });
  assert.ok(left, 'it went out with its owner');
  brain.endOrder(a);
  brain.interruptSoon(a);
  run(c, 0.25);
  assert.ok(inside(a, k, c.t()), 'let go, it is back at its Home Base within a quarter of a world hour');
});

test('nobody kept: the routine is unchanged (no Home Base checks reach agents without a keep)', () => {
  const run2 = () => { const c = city({ seed: 'hb-same', pop: 250 }); c.sim.start(); run(c, 6); return c.sim.agents.map(a => (a?.plan ? `${a.act?.kind}:${Math.round(a.plan.x)}:${Math.round(a.plan.z)}` : '')).join('|'); };
  assert.equal(run2(), run2(), 'two runs of the same city are the same');
});

// ------------------------------------------------------------------------------------------------ the two layers
// (2026-12-01, the product owner: "1.) normal world (openworld), 2.) keep in building ... 3.) keep in floor ... if turned
// off or off schedule it falls back to layer 2 (keep in building) if it is active, or layer 1 (openworld) if keep in
// building isn't active"; "a floor can be on a different building"; "if both layers are on at the same time, the floor wins")
test('the layers: the floor while its hours are on, else the building while its are, else the open world', () => {
  const W = { buildings: [{ idx: 0, floors: 4 }, { idx: 1, floors: 6 }, { idx: 2, floors: 3, gone: 1 }] };
  const bld = { b: 0, f: -1, mode: 'always' }, flr = { b: 0, f: 2, mode: 'hours', start: 9, end: 17, days: 0b0011111 };
  assert.equal(activeKeep({ keep: bld, keepFloor: flr }, 10, 0, W), flr, 'both on: the floor wins');
  assert.equal(activeKeep({ keep: bld, keepFloor: flr }, 20, 0, W), bld, 'off the floor\'s hours: the building');
  assert.equal(activeKeep({ keepFloor: flr }, 20, 0, W), null, 'only a floor keep, off its hours: the open world');
  assert.equal(activeKeep({ keepFloor: flr }, 10, 5, W), null, '…and on Saturday');
  const other = { b: 1, f: 4, mode: 'hours', start: 9, end: 17, days: 127 };
  assert.equal(activeKeep({ keep: bld, keepFloor: other }, 12, 0, W), other, 'a floor in another building: there in its hours');
  assert.equal(activeKeep({ keep: bld, keepFloor: { ...flr, f: 7 } }, 10, 0, W), bld, 'its floor gone: the building');
  assert.equal(activeKeep({ keep: { b: 2, f: -1, mode: 'always' } }, 10, 0, W), null, 'its building gone: nothing');
  assert.ok(inAllKeeps({ keep: bld, keepFloor: flr }, 0, 2) && !inAllKeeps({ keep: bld, keepFloor: flr }, 0, 1) && !inAllKeeps({ keep: bld, keepFloor: other }, 0, 1), 'a post: inside every layer');
});

/** Samples of where agent a is (world hour → kept place or out) over worldHours. */
function track(c, a, worldHours, fn) { run(c, worldHours, t => fn(where(a, t), c.sim.brain.hour(t), c.sim.brain.day(t))); }

test('Keep in Building 24/7 and Keep on Floor 9–5: on its floor in the floor\'s hours, in the building the rest', () => {
  const c = city({ seed: 'hb-layers' });
  c.sim.start();
  run(c, 1);
  const a = c.sim.agents.find(x => x.p.vip && x.plan && x.p.job?.b !== undefined && x.p.job.kind !== 'remote' && c.world.buildings[x.p.job.b]?.floors > 2);
  assert.ok(a, 'an agent working in a building of three floors or more');
  const b = a.p.job.b, f = a.p.job.f === 1 ? 2 : 1;
  a.p.keep = { b, f: -1, mode: 'always', since: 1 };
  a.p.keepFloor = { b, f, mode: 'hours', start: 9, end: 17, days: 0b1111111, since: 1 };
  c.sim.brain.interruptSoon(a);
  run(c, 1);
  let offFloor = 0, inHours = 0, outOfBuilding = 0, elsewhere = 0;
  track(c, a, 30, (e, h) => {
    const inB = e.ctx >= 0 && ctxB(e.ctx) === b;
    if (!inB) outOfBuilding++;
    if (h >= 9.6 && h < 16.9) { inHours++; if (!(inB && ctxF(e.ctx) === f)) offFloor++; }
    else if (inB && ctxF(e.ctx) !== f) elsewhere++;
  });
  assert.ok(inHours > 0);
  assert.equal(offFloor, 0, 'on its floor through the floor\'s hours (once they have begun)');
  assert.equal(outOfBuilding, 0, 'never out of the building (its Keep in Building, 24/7)');
  assert.ok(elsewhere > 0, 'off the floor\'s hours it goes about the building');
});

test('Keep on Floor alone, 9–5: on its floor then, its own life (the open world) off its hours', () => {
  const c = city({ seed: 'hb-floor-only' });
  c.sim.start();
  run(c, 1);
  const a = c.sim.agents.find(x => x.p.vip && x.plan && x.p.home && elsewhere(c, x));
  const B = elsewhere(c, a), f = B.floors > 1 ? 1 : 0;
  a.p.keepFloor = { b: B.idx, f, mode: 'hours', start: 9, end: 17, days: 0b1111111, since: 1 };
  let offFloor = 0, inHours = 0, outNight = 0;
  track(c, a, 48, (e, h) => {
    if (h >= 9.6 && h < 16.9) { inHours++; if (!(e.ctx >= 0 && ctxB(e.ctx) === B.idx && ctxF(e.ctx) === f)) offFloor++; }
    if ((h >= 23 || h < 6) && !(e.ctx >= 0 && ctxB(e.ctx) === B.idx)) outNight++;
  });
  assert.ok(inHours > 0);
  assert.equal(offFloor, 0, 'on its floor in its hours');
  assert.ok(outNight > 0, 'off its hours, not held in that building: home for the night');
});

test('Keep on Floor in another building than its Keep in Building: there in its hours, back in its building after', () => {
  const c = city({ seed: 'hb-two-bld' });
  c.sim.start();
  run(c, 1);
  const a = c.sim.agents.find(x => x.p.vip && x.plan && x.p.home && elsewhere(c, x));
  const B = elsewhere(c, a), home = a.p.home.b, f = B.floors > 1 ? 1 : 0;
  a.p.keep = { b: home, f: -1, mode: 'always', since: 1 };
  a.p.keepFloor = { b: B.idx, f, mode: 'hours', start: 10, end: 16, days: 0b1111111, since: 1 };
  c.sim.brain.interruptSoon(a);
  let wrongDay = 0, wrongRest = 0, days = 0;
  track(c, a, 48, (e, h) => {
    const at = e.ctx >= 0 ? [ctxB(e.ctx), ctxF(e.ctx)] : [-1, -1];
    if (h >= 10.6 && h < 15.9) { days++; if (!(at[0] === B.idx && at[1] === f)) wrongDay++; }
    else if (h >= 17 || h < 9.5) { if (at[0] !== home) wrongRest++; }
  });
  assert.ok(days > 0);
  assert.equal(wrongDay, 0, 'on the floor in the other building in its hours (brought there when they began)');
  assert.equal(wrongRest, 0, 'in its own building the rest of the day (an hour after, at the most)');
});
