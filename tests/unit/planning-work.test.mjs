// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from '../../server/world/generate.js';
import { Sim } from '../../server/sim/sim.js';
import { GROUND_Y } from '../../shared/constants.js';

// Count work, not elapsed milliseconds: even a slow CI machine should see
// one roster scan per pass with a clock that advances between two lookups.
const world = generateWorld({ seed: 'planning-work', nx: 3, nz: 3 });
const job = id => ({ kind: 'office', b: 0, f: 0, id, k: 0 });
function fixture() {
  let now = 100, reads = 0;
  const people = [{ id: 'a', job: job(1) }, { id: 'b', job: { ...job(2), kind: 'staff' } }];
  const sim = new Sim({ ...world }, people, { budgetMs: 1e6 });
  sim.now = () => (now += .000001);
  const brain = sim.brain;
  const person = people[0];
  Object.defineProperty(people, 0, { get() { reads++; return person; } });
  sim.index.findUsesCached = () => Array.from({ length: 80 }, (_, i) => [i, 0]);
  const seats = () => brain.freeSlots(0, 0, 'eat', 1).map(e => e[0]);
  return { sim, person, brain, seats, reads: () => reads };
}

test('startup, rewarm, live ticks and standalone searches bound roster scans, not decisions', () => {
  const { sim, brain, seats, reads } = fixture();
  let decisions = 0;
  const choose = () => { assert.equal(seats().length, 79); decisions++; };
  brain.warm = brain.decide = choose;
  sim.start(); assert.equal(reads(), 1);
  sim.rewarm(); assert.equal(reads(), 2);
  for (const a of sim.agents) { a.plan = { t: 100 }; sim.schedule(a); }
  sim.tick();
  assert.equal(decisions, 6);
  assert.equal(reads(), 3);
  sim.tick(); assert.equal(reads(), 3, 'idle tick builds no index');
  choose(); assert.equal(reads(), 4);
});

test('permanent desks, posts and staff seats respect changes even while the clock is paused', () => {
  const { sim, brain, seats, person } = fixture();
  sim.now = () => 50;
  sim.emit = () => {};
  brain.interruptSoon = () => {};
  sim.planningPass(() => {
    assert.ok(!seats().includes(1) && seats().includes(2));
    assert.ok(!brain.assignedTo(0, 0, 1, 0, 0), 'owner may use the seat');
    person.job = job(3);
    sim.setJob(0);
    assert.ok(seats().includes(1) && !seats().includes(3));
    sim.setPost(0, job(4));
    assert.ok(seats().includes(3) && !seats().includes(4));
    sim.setPost(0, null);
    assert.ok(seats().includes(4));
    sim.addPeople([{ id: 'c', job: job(5) }]);
    assert.ok(!seats().includes(5));
  });
  sim.people[2].retired = 1;
  assert.ok(seats().includes(5));
});

test('a reservation and its release take effect between choices; a failed pass retains no roster', () => {
  const { sim, brain, seats, person } = fixture();
  assert.throws(() => sim.planningPass(() => {
    assert.ok(seats().includes(7));
    const key = brain.key(0, 0, 7, 0);
    brain.res.set(key, [[0, 0, Infinity]]);
    assert.ok(!seats().includes(7));
    brain.res.delete(key);
    assert.ok(seats().includes(7));
    throw new Error('interrupted');
  }), /interrupted/);
  person.job = job(6);
  assert.ok(!seats().includes(6) && seats().includes(1));
});

// A cheap stand-in for an island, with the real buildingPads calculation.
// Count pad scans separately from point samples. Changes include same-array
// edits and refreshes, not just replacing the whole terrain.
function terrain() {
  const { sim } = fixture(), nav = sim.nav;
  let reads = 0, samples = 0;
  const pad = { x: 0, z: 0, w: 10, d: 10, base: 4 };
  const buildings = [pad];
  sim.world.buildings = buildings;
  Object.defineProperty(buildings, 0, { get() { reads++; return pad; } });
  const island = { withPads: pads => ({ height: (x, z) => { samples++; return pads[0].y + x - z; } }) };
  nav._walk = { island };
  return { sim, nav, pad, reads: () => reads, samples: () => samples };
}

test('a traffic replan checks the layout once, samples every point, and sees the next edit', () => {
  const { sim, nav, pad, reads, samples } = terrain();
  sim.driveTraffic.positions = () => Array.from({ length: 200 }, (_, i) => nav.groundY(i, 2));
  const y = sim.residentCarsNow(null);
  assert.equal(reads(), 1);
  assert.equal(samples(), 200);
  assert.equal(y[199], GROUND_Y + 4 + 199 - 2);
  pad.base = 8;
  assert.equal(sim.residentCarsNow(null)[0], GROUND_Y + 8 - 2);
  assert.equal(reads(), 2);
});

test('nested planning, layout revisions and exceptions never pin old ground or discard an edit', () => {
  const { sim, nav, pad, reads } = terrain();
  assert.throws(() => sim.planningPass(() => {
    nav.groundY(0, 0);
    sim.planningPass(() => nav.groundY(1, 1));
    nav.groundY(2, 2);
    assert.equal(reads(), 1);
    pad.base = 9;
    sim.world.version = (sim.world.version || 0) + 1;
    assert.equal(nav.groundY(0, 0), GROUND_Y + 9);
    throw new Error('interrupted');
  }), /interrupted/);
  pad.base = 12;
  assert.equal(nav.groundY(0, 0), GROUND_Y + 12);
  nav._walk = null;
  assert.equal(nav.groundY(0, 0), GROUND_Y);
});

test('indoor path hits preserve coordinates and flags, without keeping the caller’s points alive', () => {
  const { sim } = fixture(), nav = sim.nav;
  // An entirely blocked floor forces the fallback. Provide each kind of
  // result, including a zero-length detour and an ordinary unmarked path.
  nav.grid = () => ({ gw: 1, gh: 1, x0: 0, z0: 0, cell: 1, blocked: [1] });
  for (const flags of [{}, { detour: 0 }, { detour: .354 }, { straight: true }]) {
    const n = nav.stats.searches;
    const route = () => Object.assign([[0, -0], [1 / 3, -Math.PI], [5, 6]], flags);
    nav.detour = route;
    const walk = () => nav.path(0, 0, 0, 5, 6);
    const first = walk();
    assert.deepEqual(first, route());
    first[0][0] = 9;
    const second = walk();
    assert.deepEqual(second, route());
    second[1][1] = 9;
    assert.deepEqual(walk(), route());
    assert.equal(nav.stats.searches, n + 1);
    nav.invalidate(0);
    assert.ok(!nav.cache.has(0));
  }
});
