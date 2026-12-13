// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Encounters staged on actual generated terrain. Use the server's 2 Hz loop
// and wire plans, not an alternative controller or a live world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Wildlife, sharedSpecies, dry } from '../server/world/wildlife.js';
import { defaultIsland } from '../shared/terrain.js';
import { habitatAt } from '../shared/biome.js';
import { terrainWhy } from '../shared/terrain-rules.js';

const catalogue = sharedSpecies();
const meadow = { x: -2700, z: -1500 }, field = { x: -90, z: -2255 };
function herd(id, dx = 0, n = 1, origin = meadow) {
  const sp = catalogue.find(s => s.id === id);
  const x = origin.x + dx, z = origin.z;
  const members = Array.from({ length: n }, (_, i) => ({
    x, z: z + i * 1.25, x1: x, z1: z + i * 1.25, t0: 0, t1: 0, mode: 'rest', yaw: 0, col: 0,
  }));
  return { id: id + ':' + dx, sp, ax: x, az: z, members, rnd: 0.4, fled: -1e9 };
}
function scene(...herds) {
  const w = new Wildlife({ terrain: defaultIsland() }, { species: catalogue });
  w.island();
  // Keep actors in different regions so interactions have to cross the seam.
  for (const H of herds) w.regions.set(H.id, { seen: 0, herds: [H] });
  return w;
}
function advance(w, n = 1, threats = [], hour = 10) {
  while (n-- > 0) {
    const before = new Map();
    for (const R of w.regions.values()) for (const H of R.herds) for (const m of H.members) before.set(m, w.at(m, w.t + 0.5));
    w.tick(0.5, [], threats, hour);
    for (const [m, pos] of before) {
      const p = w.at(m, w.t);
      assert.ok(Math.hypot(pos.x - p.x, pos.z - p.z) < 1e-6, 'changing a plan does not teleport an animal');
      assert.ok(Number.isFinite(m.t1) && Number.isFinite(m.yaw));
    }
  }
}
const act = H => H.members[0].activity;

test('a pack flanks a common quarry, alarms pass one hop, and a chase ends in recovery', () => {
  const pack = herd('wolf', -60, 4), deer = herd('deer', 0, 3), horses = herd('horse', 36, 2), distant = herd('horse', 83);
  const w = scene(deer, pack, horses, distant);
  advance(w);
  assert.equal(pack.hunt.id, deer.id);
  assert.equal(act(deer), 'alert');
  assert.ok(pack.members.every(m => m.activity === 'stalk'));
  assert.ok(pack.members[1].z1 > pack.members[1].z && pack.members[2].z1 < pack.members[2].z, 'opposite flanks');
  w.takeChanged();
  for (let i = 0; i < 10 && act(pack) !== 'chase'; i++) advance(w);
  assert.equal(act(pack), 'chase');
  assert.equal(act(deer), 'flee');
  assert.ok(deer.members.every(m => m.mode === 'run' && m.x1 > m.x));
  assert.equal(act(horses), 'alert');
  const deltas = w.takeChanged();
  assert.ok(!deltas.some(d => d.herd.id === distant.id));
  assert.ok(deltas.some(d => d.herd.s === 'wolf' && d.herd.m[0][9] === 'chase' && d.herd.m[0][6] === 2));
  assert.ok(deltas.some(d => d.herd.s === 'deer' && d.herd.m[0][9] === 'flee'));
  assert.equal(w.takeChanged().length, 0);
  const observed = new Set();
  for (let i = 0; i < 60; i++) { advance(w); observed.add(act(deer)); }
  assert.ok(observed.has('recover'));
  assert.ok(!pack.hunt && pack.nextHunt > w.t, 'a finite pursuit with a refractory period');
  assert.equal(w.stats.animals, 10, 'even an unsuccessful escape does not delete a seeded animal');
});

test('a tiger waits close, then sprints; a vanishing target or a walker cancels pursuit', () => {
  for (const reason of ['gone', 'person']) {
    const cat = herd('tiger', -22), prey = herd('wild-boar', 0, 3), w = scene(cat, prey);
    advance(w);
    assert.equal(act(cat), 'guard');
    assert.equal(cat.members[0].mode, 'rest');
    assert.equal(act(prey), 'alert');
    advance(w, 7);
    assert.equal(act(cat), 'chase');
    assert.equal(act(prey), 'flee');
    if (reason === 'gone') {
      w.regions.delete(prey.id);
      advance(w);
      assert.equal(act(cat), 'recover');
    } else {
      const p = w.at(cat.members[0], w.t);
      advance(w, 1, [{ x: p.x + 12, z: p.z }]);
      assert.equal(act(cat), 'flee');
      assert.ok(cat.members[0].x1 < cat.members[0].x);
    }
    assert.equal(cat.hunt, null);
  }
});

test('rival cats agree who holds home ground, even in reversed iteration order', () => {
  for (const reverse of [false, true]) {
    const a = herd('tiger', -10), b = herd('tiger', 12);
    b.ax += 40; // away from its range centre
    const w = reverse ? scene(b, a) : scene(a, b);
    advance(w);
    assert.equal(act(a), 'mark');
    assert.equal(act(b), 'patrol');
    assert.ok(b.members[0].x1 > b.members[0].x);
    assert.equal(a.nextDisplay, b.nextDisplay);
    assert.ok(a.nextDisplay > 30);
    advance(w, 4);
    assert.equal(b.members[0].t0, 0.5, 'not a new standoff every frame');
  }
});

test('a rooster wakes the flock at dawn; family shares an alarm and cattle stand guard', () => {
  const hens = herd('chicken', 0, 4, field), rooster = herd('rooster', 4, 1, field);
  const cows = herd('cow', 7, 2, field), bull = herd('bull', 8, 1, field);
  rooster.with = hens.id;
  const w = scene(hens, rooster, cows, bull);
  advance(w, 2, [], 4);
  assert.ok([...hens.members, ...rooster.members].every(m => m.activity === 'sleep'));
  advance(w, 1, [], 6);
  assert.equal(act(rooster), 'call');
  assert.ok(hens.members.some(m => m.activity === 'follow' && m.x1 > m.x));
  advance(w, 1, [{ x: field.x + 9, z: field.z }], 6);
  assert.equal(act(rooster), 'flee');
  assert.equal(act(hens), 'flee', 'rooster saw the walker first');
  assert.equal(act(cows), 'guard');
  assert.equal(act(bull), 'guard');
  assert.equal(cows.members[0].mode, 'rest');
});

test('a newly dug pond across a pursuit never becomes a shortcut', () => {
  const pack = herd('wolf', -48, 3), deer = herd('deer', 43, 2), w = scene(pack, deer);
  const pond = { ...meadow, id: 'te-1', kind: 'pond', depth: 2, r: 28, soft: 0.4 };
  assert.equal(terrainWhy(w.world, pond, { island: w.island() }), null);
  w.world.terrain = { ...w.world.terrain, edits: [pond] };
  // The map edit invalidates the old herds. Place the same encounter on
  // the new ground, as on a region wake.
  const I = w.island();
  assert.equal(w.regions.size, 0);
  assert.ok(I.waterAt(meadow.x, meadow.z));
  w.regions.set('test', { seen: 0, herds: [pack, deer] });
  for (let t = 0; t < 54; t++) {
    advance(w);
    for (const H of [pack, deer]) for (const m of H.members) {
      if (m.t0 !== w.t) continue;
      for (let i = 0; i <= 50; i++) {
        const p = w.at(m, m.t0 + (m.t1 - m.t0) * i / 50);
        assert.ok(dry(I, p.x, p.z));
        assert.ok(H.sp.habitats.includes(habitatAt(I, p.x, p.z).habitat));
      }
    }
  }
});

test('fishing bears use real falls, remain on dry banks and face their fishing spot', () => {
  const bear = catalogue.find(s => s.id === 'black-bear');
  const w = new Wildlife({ terrain: defaultIsland() }, { species: [bear] });
  const I = w.island(), falls = I.lakes.filter(L => L.pool).slice(0, 25);
  let seen = false;
  for (let t = 0; t < 500 && !seen; t++) {
    w.tick(0.5, falls, [], 9);
    for (const R of w.regions.values()) for (const H of R.herds) {
      if (act(H) !== 'fish') continue;
      seen = true;
      const m = H.members[0];
      assert.ok(dry(I, m.x, m.z));
      assert.ok(Math.hypot(m.x - H.spot.x, m.z - H.spot.z) - H.spot.r < 9);
      assert.equal(m.yaw, Math.atan2(m.z - H.spot.z, H.spot.x - m.x));
    }
  }
  assert.ok(seen);
});

test('mountain cats hunt on high ground and only a large pack picks a moose', () => {
  const ridge = { x: -1690, z: -4190 };
  const cat = herd('white-tiger', 0, 1, ridge), goat = herd('goat', 17, 1, ridge);
  const w = scene(cat, goat);
  advance(w);
  assert.equal(cat.hunt.id, goat.id);
  assert.equal(act(cat), 'guard');
  advance(w, 7);
  assert.equal(act(cat), 'chase');
  assert.equal(act(goat), 'flee');
  for (const m of cat.members) assert.ok(w.island().height(m.x1, m.z1) >= cat.sp.altitude[0]);

  for (const n of [3, 4]) {
    const pack = herd('wolf', -60, n), moose = herd('moose');
    const B = scene(pack, moose);
    advance(B);
    assert.equal(pack.hunt?.id, n < 4 ? undefined : moose.id);
  }
});
