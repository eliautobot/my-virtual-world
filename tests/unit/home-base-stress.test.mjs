// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Home Base under load (shared/home-base.js, server/sim/agents.js): every agent of several cities kept at once — in an
// office, an apartment building, its own workplace; the whole building, one floor, or set hours — for three world days:
// after the walk back none is ever outside its keep while kept, none jumps, and their needs are looked after there
// (they sleep and eat: no need stays at the bottom for long).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld } from '../../server/world/generate.js';
import { generatePopulation } from '../../server/sim/population.js';
import { WorldIndex } from '../../server/sim/windex.js';
import { Sim } from '../../server/sim/sim.js';
import { evalPlan } from '../../server/sim/plan.js';
import { ctxB, ctxF } from '../../shared/constants.js';
import { inKeep } from '../../shared/home-base.js';

const AGENTS = 12, HOUR = 3600 / 16;

function city(seed, pop = 450) {
  const world = generateWorld({ seed, population: pop });
  const roster = Array.from({ length: AGENTS }, (_, k) => ({ agentId: `hbs-${seed}-${k + 1}`, name: `Agent ${k + 1}`, emoji: '🤖', role: k % 2 ? 'Developer' : 'Barista' }));
  const people = generatePopulation(world, new WorldIndex(world), { population: pop, roster });
  const sim = new Sim(world, people, { budgetMs: 1e9 });
  let T = 0;
  sim.now = () => T;
  sim.clock = { simBase: 0, realBase: 0, rate: 1, dayBase: 6 * 3600, dayScale: 16 };
  return { world, people, sim, advance: dt => { T += dt; }, t: () => T };
}
function run(c, worldHours, look = null, step = 2) {
  const end = c.t() + worldHours * HOUR;
  while (c.t() < end) { c.advance(step); c.sim.tick(); c.sim.flush(); look?.(c.t()); }
}

for (const seed of ['hbs-a', 'hbs-b', 'hbs-c']) {
  test(`every agent kept at once (${seed}): never outside while kept, no jumps, needs looked after`, () => {
    const c = city(seed);
    c.sim.start();
    run(c, 1);
    const brain = c.sim.brain, W = c.world;
    const offices = W.buildings.filter(B => B && !B.gone && (B.type === 'office' || B.type === 'hq'));
    const flats = W.buildings.filter(B => B && !B.gone && B.type === 'apartment');
    const vips = c.sim.agents.filter(a => a?.p.vip && a.plan);
    assert.equal(vips.length, AGENTS);
    const keeps = new Map();
    vips.forEach((a, n) => {
      let k;
      switch (n % 4) {
        case 0: k = { b: offices[n % offices.length].idx, f: -1, mode: 'always' }; break;   // an office it may not work in
        case 1: k = { b: (a.p.home ? a.p.home.b : flats[n % flats.length].idx), f: -1, mode: 'always' }; break;   // where it lives
        case 2: k = a.p.job?.b !== undefined && a.p.job.kind !== 'remote' ? { b: a.p.job.b, f: a.p.job.f, mode: 'always' } : { b: offices[0].idx, f: 0, mode: 'always' }; break;   // its floor at work
        default: k = { b: offices[(n + 1) % offices.length].idx, f: -1, mode: 'hours', start: 8, end: 18, days: 0b1111111 };   // set hours
      }
      a.p.keep = k; keeps.set(a, k);
      brain.interruptSoon(a);
    });
    run(c, 5);   // (the walk back, across town at a person's pace)
    const bad = new Map(), low = new Map(), last = new Map(), samples = { n: 0 };
    let jumps = 0;
    for (const a of vips) last.set(a, evalPlan(a.plan, c.t()));
    run(c, 72, t => {
      samples.n++;
      for (const a of vips) {
        const k = keeps.get(a), e = evalPlan(a.plan, t), l = last.get(a);
        if (Math.hypot(e.x - l.x, e.z - l.z) > 30 && e.ctx === l.ctx) jumps++;
        last.set(a, e);
        if (brain.keepOf(a, t) && !(e.ctx >= 0 && inKeep(k, ctxB(e.ctx), ctxF(e.ctx)))) {
          // (kept on set hours: its first two hours are its walk back)
          const h = brain.hour(t);
          if (k.mode !== 'hours' || h >= k.start + 2.5) bad.set(a, (bad.get(a) || 0) + 1);
        }
        if (samples.n % 30 === 0) { const n = brain.needsAt(a, t, {}); if (n.energy < 0.05 || n.hunger < 0.05) low.set(a, (low.get(a) || 0) + 1); }
      }
    });
    const report = vips.map(a => `${a.p.name}@${W.buildings[keeps.get(a).b].type}${keeps.get(a).f >= 0 ? `/f${keeps.get(a).f}` : ''}:${bad.get(a) || 0}`).join(' ');
    assert.equal([...bad.values()].reduce((s, v) => s + v, 0), 0, `samples outside while kept: ${report}`);
    assert.equal(jumps, 0, 'no jumps');
    const checks = Math.floor(samples.n / 30);
    for (const a of vips) assert.ok((low.get(a) || 0) <= checks * 0.15, `${a.p.name} is looked after (${low.get(a) || 0}/${checks} checks at the bottom)`);
  });
}
