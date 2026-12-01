// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A floor its owner named is a place (2026-11-30, the product owner: "go check out the IT floor"): its name reads with
// its building's ("Nova Point, IT floor"); an order to go there (kind 'floor', server/sim/agents.js floorVisit — the
// Agent API's go and companions' places name it: server/agent-world.js places) takes the body there, to a seat or for a
// walk round; kept at its Home Base elsewhere, it is refused (home_base).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld } from '../../server/world/generate.js';
import { generatePopulation } from '../../server/sim/population.js';
import { WorldIndex } from '../../server/sim/windex.js';
import { Sim } from '../../server/sim/sim.js';
import { evalPlan } from '../../server/sim/plan.js';
import { ctxB, ctxF } from '../../shared/constants.js';

const HOUR = 3600 / 16;
function city() {
  const world = generateWorld({ seed: 'named-floors', population: 300 });
  const roster = Array.from({ length: 4 }, (_, k) => ({ agentId: `nf-${k + 1}`, name: `Agent ${k + 1}`, emoji: '🤖', role: 'Developer' }));
  const people = generatePopulation(world, new WorldIndex(world), { population: 300, roster });
  const sim = new Sim(world, people, { budgetMs: 1e9 });
  let T = 0;
  sim.now = () => T;
  sim.clock = { simBase: 0, realBase: 0, rate: 1, dayBase: 6 * 3600, dayScale: 16 };
  return { world, sim, run: h => { const end = T + h * HOUR; while (T < end) { T += 2; sim.tick(); sim.flush(); } }, t: () => T };
}

test('a named floor reads by its name, and an order to go there takes the body there', () => {
  const c = city();
  c.sim.start();
  c.run(2);
  const brain = c.sim.brain, a = c.sim.agents.find(x => x.p.vip && x.plan && x.p.job?.b !== undefined && c.world.buildings[x.p.job.b]?.floors >= 3);
  assert.ok(a);
  const B = c.world.buildings[a.p.job.b], f = a.p.job.f === 1 ? 2 : 1;
  const copy = JSON.parse(JSON.stringify(c.world.levels[B.lv[f]]));   // (its own layout, as naming one floor makes it)
  delete copy.venue; copy.name = 'IT floor'; copy.named = 1;
  c.world.levels.push(copy); B.lv[f] = c.world.levels.length - 1;
  c.sim.index.rebuild?.();
  assert.equal(brain.placeName(B.idx, f), `${B.name}, IT floor`);
  const r = brain.order(a, { kind: 'floor', venue: { b: B.idx, f, x: B.x, z: B.z }, minutes: 120 });
  assert.equal(r.ok, true, JSON.stringify(r));
  let there = false;
  const end = c.t() + 4 * HOUR;
  while (c.t() < end && !there) { c.run(0.1); const e = evalPlan(a.plan, c.t()); if (e.ctx >= 0 && ctxB(e.ctx) === B.idx && ctxF(e.ctx) === f) there = true; }
  assert.ok(there, 'it went to the IT floor');
  // kept at its Home Base somewhere else: refused
  const other = c.world.buildings.find(x => x && !x.gone && x.idx !== B.idx && x.type === 'office');
  a.p.keep = { b: other.idx, f: -1, mode: 'always' };
  assert.deepEqual(brain.order(a, { kind: 'floor', venue: { b: B.idx, f, x: B.x, z: B.z } }), { ok: false, why: 'home_base' });
  delete a.p.keep;
  assert.deepEqual(brain.order(a, { kind: 'floor', venue: { b: B.idx, f: 99, x: B.x, z: B.z } }), { ok: false, why: 'nowhere' });
});
