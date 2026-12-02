// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A desk someone works at is theirs (2026-12-02, the product owner: "when agents are idle they sometimes just sit at
// random desks ... if a desk has an assigned agent it shouldnt be made avaible for another agent to choose to sit on it"):
// the desk of an office job and a post are never offered to anyone else (Brain.taken / freeSlots: a rest in a chair, a
// floor visit, a seat chosen nearby), whether or not the one it belongs to is there; staff places stay shared by the
// shifts; a new desk is theirs at once (Sim.setJob).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateWorld } from '../../server/world/generate.js';
import { generatePopulation } from '../../server/sim/population.js';
import { WorldIndex } from '../../server/sim/windex.js';
import { Sim } from '../../server/sim/sim.js';

const HOUR = 3600 / 16;
function city() {
  const world = generateWorld({ seed: 'assigned-desks', population: 300 });
  const roster = Array.from({ length: 6 }, (_, k) => ({ agentId: `ad-${k + 1}`, name: `Agent ${k + 1}`, emoji: '🤖', role: 'Developer' }));
  const people = generatePopulation(world, new WorldIndex(world), { population: 300, roster });
  const sim = new Sim(world, people, { budgetMs: 1e9 });
  let T = 0;
  sim.now = () => T;
  sim.clock = { simBase: 0, realBase: 0, rate: 1, dayBase: 6 * 3600, dayScale: 16 };
  return { world, sim, run: h => { const end = T + h * HOUR; while (T < end) { T += 2; sim.tick(); sim.flush(); } }, t: () => T };
}
const desk = j => j && j.b !== undefined && j.id !== undefined && j.kind !== 'staff';

test('a desk of someone\'s job is offered to nobody else; its own worker still gets it; staff places stay shared', () => {
  const c = city();
  c.sim.start();
  c.run(1);
  const brain = c.sim.brain, people = c.sim.people;
  const a = c.sim.agents.find(x => x.p.vip && x.plan && desk(x.p.job));
  assert.ok(a, 'an AI agent with a desk');
  const o = c.sim.agents.find(x => x !== a && x.plan && !x.p.retired);
  const j = a.p.job, far = [c.t() + 1e7, c.t() + 1e7 + 1];   // (far ahead: nobody's stay is held then, only whose it is)
  assert.equal(brain.taken(j.b, j.f, j.id, j.k, o.i, far), true, 'not offered to someone else');
  assert.equal(brain.taken(j.b, j.f, j.id, j.k, a.i, far), false, 'its own worker\'s');
  assert.ok(!brain.freeSlots(j.b, j.f, 'work', o.i, far).some(e => e[0] === j.id && e[1] === j.k), 'not among the free desks for others');
  // every desk of every job, residents' too: none is free for someone else
  const owner = new Map();
  people.forEach((p, i) => { if (p && !p.retired && desk(p.job)) owner.set(`${p.job.b}:${p.job.f}:${p.job.id}:${p.job.k}`, i); });
  assert.ok(owner.size > 5);
  for (const e of brain.freeSlots(j.b, j.f, 'work', o.i, far)) {
    const h = owner.get(`${j.b}:${j.f}:${e[0]}:${e[1]}`);
    assert.ok(h === undefined || h === o.i, 'a free desk is nobody else\'s');
  }
  // a staff place (a counter worked in shifts) is not one person's: free for another when nobody's stay is held there
  const s = people.findIndex(p => p && !p.retired && p.job?.kind === 'staff' && p.job.id !== undefined);
  if (s >= 0) { const sj = people[s].job; assert.equal(brain.taken(sj.b, sj.f, sj.id, sj.k, o.i, far), false, 'staff places shared by the shifts'); }
  // a new desk is its own at once (Sim.setJob), the old one free for others again
  const used = new Set(owner.keys());
  const fresh = brain.freeSlots(j.b, j.f, 'work', a.i, far).find(e => !used.has(`${j.b}:${j.f}:${e[0]}:${e[1]}`));
  if (fresh) {
    const old = { ...j };
    a.p.job = { ...j, id: fresh[0], k: fresh[1] };
    c.sim.setJob(a.i);
    assert.equal(brain.taken(j.b, j.f, fresh[0], fresh[1], o.i, far), true, 'the new desk is its own at once');
    assert.equal(brain.taken(old.b, old.f, old.id, old.k, o.i, far), false, 'the old one is free again');
  }
});

test('agents visiting a floor full of desks never sit at someone else\'s', () => {
  const c = city();
  c.sim.start();
  c.run(1);
  const brain = c.sim.brain, people = c.sim.people;
  const a = c.sim.agents.find(x => x.p.vip && x.plan && desk(x.p.job));
  const j = a.p.job;
  const owner = new Map();
  people.forEach((p, i) => { if (p && !p.retired && desk(p.job)) owner.set(`${p.job.b}:${p.job.f}:${p.job.id}:${p.job.k}`, i); });
  const visitors = c.sim.agents.filter(x => x !== a && x.plan && !x.p.retired).slice(0, 40);
  let seated = 0, desks = 0;
  for (const v of visitors) {
    const P = brain.cut(v, c.t() + 0.1);
    for (let n = 0; n < 3; n++) {
      if (!brain.useAt(v, P, j.b, j.f, ['work'], [5, 10], { kind: 'visit' })) break;
      seated++;
      const r = v.act; if (!r || r.id === undefined) continue;
      desks++;
      const h = owner.get(`${r.b}:${r.f}:${r.id}:${r.k}`);
      assert.ok(h === undefined || h === v.i, `${v.p.name} sat at ${people[h]?.name}'s desk`);
    }
    c.sim.commit(v, P);
  }
  assert.ok(desks > 0 || seated === 0, 'some free desks were used (or every desk there is someone\'s)');
});
