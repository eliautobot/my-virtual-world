// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// No live world, licence or stored data: replay brushes on a generated island.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WALK_SPEED } from '../shared/constants.js';
import { defaultIsland, Island } from '../shared/terrain.js';
import { biome, habitatAt, snowLineAt, SNOW_LINE, BANK_REACH } from '../shared/biome.js';
import { terrainWhy } from '../shared/terrain-rules.js';
import { Wildlife, sharedSpecies, REGION } from '../server/world/wildlife.js';
import { scenicStop, canMeet } from '../server/sim/nature-stops.js';
import { groundAt } from '../server/senses/where.js';

const terrain = defaultIsland(), make = (...edits) => new Island({ ...terrain, edits });
const open = make(), x = -2700, z = -1500; // dry meadow beyond the farm belt
const plant = { id: 'te-1', kind: 'plant', x, z, r: 94, soft: 0.4 };
const clear = { ...plant, id: 'te-2', kind: 'clear', r: 45 };
const pond = { ...plant, id: 'te-3', kind: 'pond', depth: 2, r: 30 };
assert.equal(terrainWhy({ terrain }, pond, { island: open }), null);
const at = (I, dx = 0) => habitatAt(I, x + dx, z);

test('plant and clear affect the map, canopy, habitat and resident impressions, without altering height', () => {
  const wood = make(plant), glade = make(plant, clear);
  assert.equal(at(open).habitat, 'meadow');
  assert.equal(at(wood).habitat, 'forest');
  assert.equal(at(wood).footing, 'brush');
  assert.equal(at(wood).biome.forest, 1);
  assert.ok(at(wood).biome.moisture > at(glade).biome.moisture);
  assert.notDeepEqual(at(wood).biome.col, at(open).biome.col);
  assert.equal(at(glade).habitat, 'meadow');
  assert.equal(at(glade).biome.forest, 0);
  assert.equal(at(glade, 55).habitat, 'forest');
  assert.deepEqual(at(glade, 110), at(open, 110));
  assert.equal(at(open).h, at(glade).h);
  assert.equal(at(open).h, at(wood).h);
  assert.match(groundAt({}, wood, x, z).words, /woodland/);
  assert.match(groundAt({}, glade, x, z).words, /clearing/);
  assert.deepEqual(at(make(plant)), at(wood), 'undo restores the exact woodland');
});

test('a pond feeds the surrounding soil beyond its bowl, but not an elevated bank or a distant field', () => {
  const wet = make(pond);
  assert.equal(at(wet).footing, 'water');
  assert.equal(at(wet).habitat, null);
  assert.equal(at(wet, 40).h, at(open, 40).h);
  assert.ok(at(wet, 40).biome.bank > at(wet, 50).biome.bank);
  assert.ok(at(wet, 40).biome.moisture > at(open, 40).biome.moisture);
  assert.notDeepEqual(at(wet, 40).biome.col, at(open, 40).biome.col);
  const beyond = 1.2 * pond.r + BANK_REACH + 1;
  assert.deepEqual(at(wet, beyond), at(open, beyond));
  const high = make(pond, { ...plant, id: 'te-4', kind: 'raise', x: x + 40, amount: 10, r: 8 });
  assert.equal(at(high, 40).biome.bank, 0);
  assert.equal(at(make(plant, pond)).biome.forest, 0, 'a pond takes precedence over woodland');
  assert.equal(canMeet(wet, x, z), false);
});

test('a river feeds its bank but not a cliff or raised ground directly over its channel', () => {
  const bank = Object.create(open);
  bank.riverAt = () => ({ level: 10, d: 4, width: 8, slope: 0.1 });
  assert.equal(biome(bank, x, z, 10.25, 1).kind, 'shore');
  const high = biome(bank, x, z, 18, 1);
  assert.notEqual(high.kind, 'shore');
  assert.equal(high.wet, 0);
  assert.equal(high.bank, 0);
});

test('snowline, steep rock and frozen lakes override planting; the ice is still walkable', () => {
  const high = make(plant, { ...plant, id: 'te-4', kind: 'flatten', level: 610 });
  assert.equal(at(high).habitat, 'snow');
  assert.equal(at(high).biome.forest, 0);
  assert.equal(biome(high, x, z, 20, 0.45).kind, 'rock');
  for (let i = 0; i < 128; i++) assert.ok(Math.abs(snowLineAt(x + i * 95, z - i * 65) - SNOW_LINE) <= 40);
  const k = open.lakes.find(k => k.frozen);
  assert.ok(k);
  const site = habitatAt(open, k.x, k.z);
  assert.equal(site.footing, 'ice');
  assert.equal(site.water, null);
  assert.equal(site.habitat, null);
  assert.equal(canMeet(open, k.x, k.z), false);
  assert.match(groundAt({}, open, k.x, k.z).words, /frozen/);
});

test('a reclaimed interior above spray level supports planting; a shallow rim stays beach', () => {
  const q = { ...plant, x: 0, z: 2200 };
  const reclaimed = { ...q, kind: 'reclaim', id: 'te-2', level: terrain.seaLevel + 4 };
  assert.equal(habitatAt(open, q.x, q.z).footing, 'water');
  assert.equal(habitatAt(make(q, reclaimed), q.x, q.z).habitat, 'forest');
  assert.equal(habitatAt(make(q, { ...reclaimed, level: terrain.seaLevel + 1 }), q.x, q.z).habitat, 'beach');
});

test('active herds follow local edits and undo without resetting a remote region', () => {
  const world = { terrain }, deer = sharedSpecies().find(s => s.id === 'deer');
  const A = new Wildlife(world, { species: [{ ...deer, habitats: ['forest'], perKm2: 1000 }] });
  const key = (x, z) => [Math.floor(x / REGION), Math.floor(z / REGION)].join(',');
  const remote = { x: x + 1500, z };
  const change = (...edits) => {
    world.terrain = { ...terrain, edits };
    A.tick(0.5, [{ x, z }, remote], [], 12);
    return A.regions.get(key(x, z)).herds;
  };
  assert.equal(change().length, 0);
  const away = A.regions.get(key(remote.x, remote.z));
  assert.ok(away);
  const centres = herds => herds.map(h => [h.ax, h.az]);
  const first = centres(change(plant));
  assert.ok(first.length);
  assert.ok(first.some(([a, b]) => Math.hypot(a - x, b - z) < pond.r));
  const now = change(plant, pond);
  for (const H of now) for (const m of H.members) {
    const site = habitatAt(A.island(), m.x, m.z);
    assert.equal(site.water, null);
    assert.equal(site.habitat, 'forest');
  }
  assert.notDeepEqual(centres(now), first);
  assert.deepEqual(centres(change(plant)), first);
  assert.equal(change().length, 0);
  assert.equal(A.regions.get(key(remote.x, remote.z)), away);
});

test('leisure walkers stay on a footpath and choose a newly planted view, not a meeting in the water', () => {
  const network = () => ({
    X: [x - 28, x - 28, x - 28], Z: [z - 24, z - 12, z], R: [0, 0, 0],
    adj: [[1, 12 / WALK_SPEED], [0, 12 / WALK_SPEED, 2, 12 / WALK_SPEED], [1, 12 / WALK_SPEED]], xing: new Map(), ferry: new Map(),
    net: { nearest: (x, z) => ({ x: x - 6, z, dist: 6 }) },
  });
  const W = network();
  assert.equal(scenicStop(open, W, 0).node, 0);
  const planted = make({ ...plant, r: 9 }), path = network();
  assert.deepEqual(scenicStop(planted, path, 0), { node: 2, yaw: Math.PI / 2 });
  const crossing = network(); crossing.xing.set('1>2', {});
  assert.equal(scenicStop(planted, crossing, 0).node, 0);
  assert.equal(canMeet(open, x, z), true);
  assert.equal(canMeet(make(pond), x, z), false);
});

test('a frightened herd turns aside instead of sprinting straight through an edited pond', () => {
  const deer = sharedSpecies().find(s => s.id === 'deer');
  const W = new Wildlife({ terrain: { ...terrain, edits: [pond] } }, { species: [deer] });
  const I = W.island();
  const member = { x: x - 55, z, x1: x - 55, z1: z, t0: 0, t1: 0, mode: 'rest' };
  const H = { id: 'edge', sp: deer, ax: member.x, az: member.z, members: [member], fled: -1e9 };
  W.step(I, H, 1, [{ x: member.x - 2, z }], 12);
  assert.equal(member.mode, 'run');
  assert.ok(Math.abs(member.z1 - member.z) > 5);
  for (let i = 0; i <= 100; i++) {
    const p = W.at(member, member.t0 + (member.t1 - member.t0) * i / 100);
    assert.equal(I.waterAt(p.x, p.z), null);
  }
});
