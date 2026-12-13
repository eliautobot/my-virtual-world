// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Use the central crossing of a wide, flat road: a zero-block island has no ground plane.
// Use the real island sampler, solver, furrow packet, GPU texture and mixer
// controls. No network, generated sounds or saved player data in this suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { generateWorld } from '../server/world/generate.js';
import { Island, defaultIsland } from '../shared/terrain.js';
import { makeGrid, lotRect } from '../shared/city.js';
import { RoadSurfaces, wheelResistance } from '../shared/vehicle-surface.js';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { LocalVehicleSim, LOCAL_STEP } from '../shared/vehicle-local.js';
import { vehicleRig } from '../shared/vehicle-specs.js';
import { axle, connected, CROP_LIFE, FurrowLog } from '../shared/vehicle-furrows.js';
import { TireWear, wearUniforms } from '../client/js/render/tyre-wear.js';
import { TireSound } from '../client/js/audio/tyre-terrain.js';

const json = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url)));
const world = generateWorld({ seed: 'island-drive', nx: 3, nz: 3 }),
  g = makeGrid(world.grid);
const island = new Island(
  defaultIsland({ seed: 'island-drive:island', city: { x0: g.minX, z0: g.minZ, x1: g.maxX, z1: g.maxZ }, plainY: 0.1 })
);
const sampler = new RoadSurfaces(world, g, island);
const rigs = json('../shared/vehicle-rigs.json').rigs;
const pickup = vehicleRig(rigs, { k: 2, id: 905 });
const sample = (x, z) => sampler.at(x, island.height(x, z), z);
const road = sample(0, 0),
  grass = sample(126, 0),
  brush = sample(450, 0),
  crop = sample(1629, 0);
await RAPIER.init();

test('road, park, country grass, scattered brush, field, mud and inland water have distinct contacts', () => {
  const park = new RoadSurfaces({ buildings: [{ type: 'park', block: 0 }] }, g),
    l = lotRect(g, 0, 0);
  assert.equal(park.at(l.x0 + 0.4, 0, l.z0 + 1).kind, 'grass');
  assert.equal(park.at(l.x0 - 0.4, 0, l.z0 + 1).kind, 'road');
  assert.equal(sampler.inBrush(450, 0), true);
  assert.deepEqual(
    [road, grass, brush, crop, sample(36, -935), sample(0, -935)].map((v) => v.kind),
    ['road', 'grass', 'brush', 'crop', 'mud', 'water']
  );
  assert.ok(brush.grip < grass.grip && crop.grip < grass.grip && grass.grip < road.grip);
});
test('bridge runs dry above water; thin film, airborne tires and walls cannot start a splash', () => {
  const s = new RoadSurfaces(world, g, {
    roads: { top: () => 6 },
    waterAt: () => ({ level: 3 }),
    cityDist: () => 35,
    p: island.p,
    height: () => 3,
    landness: () => 1,
    riverAt: () => null,
    lakes: [],
  });
  const cache = [],
    p = { x: 610, y: 6, z: -300 },
    n = { y: 1 };
  assert.equal(s.read(cache, 0, p, n).kind, 'road');
  p.y = 2.75;
  const wet = s.read(cache, 0, p, n);
  assert.equal(wet.kind, 'water');
  assert.equal(wet.depth, 0.25);
  assert.equal(s.read(cache, 0, p, n), wet);
  assert.equal(s.read(cache, 0, p, { y: 0.1 }), null);
  assert.equal(cache[0], null);
  assert.equal(s.read(cache, 0, null, n), null);
  const shallow = Object.create(island);
  shallow.waterAt = () => ({ level: 3 });
  assert.notEqual(new RoadSurfaces(world, g, shallow).at(610, 2.995, -300).kind, 'water');
});
test('per-wheel drag is horizontal, opposes reverse, scales with contact count, and does not brake a jump', () => {
  const run = (vx, wheels) => {
    let impulse;
    const v = {
      mass: 1200,
      body: { linvel: () => ({ x: vx, y: 8, z: 0 }), applyImpulse: (j) => (impulse = j) },
      controller: {
        wheelIsInContact: (i) => i < wheels,
        wheelContactPoint: () => ({ x: 126, y: 0.1, z: 0 }),
        wheelContactNormal: () => ({ y: 1 }),
      },
    };
    wheelResistance(v, sampler, LOCAL_STEP);
    return impulse;
  };
  const j = run(10, 1);
  assert.ok(j.x < 0);
  assert.equal(j.y, 0);
  assert.equal(run(-10, 4).x, -4 * j.x);
  assert.equal(run(10, 0), undefined);
});
test('60 Hz driving: same level ground and throttle, two tires on the verge slow less than four; crop then brush slow more', () => {
  const flat = { grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 3700 }, buildings: [] };
  const sim = new LocalVehicleSim({ RAPIER, VehicleDynamics, world: flat, rig: pickup, id: 905 });
  function drive(left, right = left) {
    sim.surfaces.at = (_x, _y, z) => (z > 0 ? left : right);
    sim.place({ x: 0, y: 0, z: 0, v: 0, yaw: 0, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    for (let frame = 0; frame < 600; frame++) sim.advance(LOCAL_STEP, { throttle: 1 });
    return sim.cur.v;
  }
  try {
    const speeds = [drive(road), drive(road, grass), drive(grass), drive(crop), drive(brush)];
    assert.ok(speeds[0] > 26 && speeds.at(-1) > 4);
    for (let i = 1; i < speeds.length; i++) assert.ok(speeds[i] < speeds[i - 1] - 0.5, speeds.join(', '));
  } finally {
    sim.dispose();
  }
});

const car = () => ({
  mode: 1,
  v: 10,
  yaw: 0,
  x: 700,
  z: 500,
  y: 0,
  wheels: Array.from({ length: 4 }, () => ({ contact: true, point: { x: -500, z: -600 } })),
});
const field = { island: { cityDist: () => 700, height: () => 0 }, at: () => crop };
test('server derives the path from chassis and leading axle, never accepts a remote brush position', () => {
  const c = car(),
    log = new FurrowLog(),
    ws = {};
  log.record(c, pickup, field, 1000);
  c.x++;
  log.record(c, pickup, field, 1100);
  const p = log.packet(ws, c, 1500);
  assert.equal(p.t, 'vfurrows');
  assert.deepEqual(p.strokes, [[1, 70194, 50000, 70294, 50000, 88, 0]]);
  assert.equal(log.packet(ws, c, 1600), null);
  const other = {};
  assert.equal(log.packet(other, { x: 2, z: 3 }, 2000), null);
  assert.equal(log.packet(other, c, 5000).strokes[0].at(-1), 3);
  assert.equal(log.packet({}, c, 1100 + CROP_LIFE * 1000), null);
  c.v = -3;
  assert.equal(axle(c, pickup).i, 2);
  assert.ok(axle(c, pickup).x < c.x);
});
test('stopped, ungrounded and non-crop samples break a furrow; no lines through teleports or reversals', () => {
  for (const gap of [
    { mode: 2 },
    { v: 0 },
    { y: 3 },
    { wheels: [] },
    { wheels: [{ contact: true }, { contact: false }] },
    { v: -10 },
    { x: 3700 },
    { dry: true },
  ]) {
    const c = car(),
      log = new FurrowLog();
    log.record(c, pickup, field, 100);
    Object.assign(c, { x: 701 }, gap);
    log.record(c, pickup, gap.dry ? { ...field, at: () => grass } : field, 200);
    Object.assign(c, car(), { x: 702 });
    log.record(c, pickup, field, 300);
    assert.equal(log.seq, 0, JSON.stringify(gap));
  }
  assert.equal(connected({ x: 0, z: 0, t: 0 }, { x: 0.1, z: 0 }, 1), false);
});
test('field replay is bounded, delivered in small batches and deduplicated on camera return', () => {
  const c = car(),
    log = new FurrowLog(),
    ws = {};
  for (let n = 0; n < 4300; n++) {
    c.x = 700 + Math.abs(50 - (n % 100));
    log.record(c, pickup, field, 1000 + 20 * n);
  }
  assert.equal(log.rows.length, 4096);
  const packet = log.packet(ws, c, 87000);
  assert.equal(packet.strokes.length, 48);
  assert.ok(packet.strokes[0][0] > 1);
  const wear = new TireWear('low');
  wear.receive(packet, 90);
  wear.receive(packet, 91);
  assert.equal(wear.tracks.length, 48);
  wear.receive({ ...packet, epoch: 1, strokes: packet.strokes.slice(0, 1) }, 92);
  assert.equal(wear.tracks.length, 1);
  wear.clear();
});
test('world-anchored twin ruts, broken plants, clean borders and temporary regrowth on all quality levels', () => {
  for (const q of ['high', 'medium', 'low']) {
    const wear = new TireWear(q),
      camera = { x: 0, z: 0 };
    wear.add(0, 0, 9, 0, 0.8, 10);
    wear.add(0, 5, 9, 5, 0, 10);
    wear.update(camera, 10);
    const n = wear.size;
    const pixel = (z, ch) => wear.tex.image.data[((n / 2 + Math.round(z * 6)) * n + n / 2 + 18) * 2 + ch];
    assert.equal(pixel(0, 0), 0);
    assert.equal(pixel(0, 1), 255);
    assert.ok(pixel(-0.8, 0) > 175 && pixel(0.8, 0) > 175);
    assert.equal(pixel(2, 1), 0);
    assert.ok(pixel(5, 0) > 175);
    assert.equal(pixel(5, 1), 0);
    wear.update({ x: 150, z: 150 }, 12);
    assert.equal(wearUniforms.uTireArea.value.z, 0);
    wear.update(camera, 45);
    assert.equal(pixel(5, 0), 0);
    assert.equal(pixel(0, 1), 255);
    wear.update(camera, 10 + CROP_LIFE - 10);
    assert.ok(pixel(0, 1) > 0 && pixel(0, 1) < 128);
    wear.update(camera, 11 + CROP_LIFE);
    assert.equal(wear.tex, null);
    assert.equal(wear.tracks.length, 0);
  }
});
test('recordings load by name; contact audio crosses between surfaces, ignores airborne wheels and stops cleanly', () => {
  const sounds = json('../client/assets/sfx/sfx.json').sounds;
  const gains = new Map(),
    shots = [],
    stopped = [];
  const mixer = new TireSound({
    loop: (name, o) => {
      assert.equal(o.kind, 'vehicles');
      assert.ok(sounds[name].loop);
      for (const take of sounds[name].takes)
        assert.ok(fs.statSync(new URL('../client/assets/sfx/' + take + '.mp3', import.meta.url)).size > 0);
      return { set: (s) => gains.set(name, s.gain), stop: () => stopped.push(name) };
    },
    play: (name, o) => {
      assert.equal(o.kind, 'vehicles');
      shots.push(name);
    },
  });
  const c = car(),
    tick = (materials, v = 12) =>
      mixer.update(
        c,
        materials.map((value) => ({ value })),
        c,
        v,
        { gain: 0, rate: 1 },
        1 / 60
      );
  tick([road, road, road, road]);
  const full = gains.get('tyre-road');
  tick([road, road, brush, crop]);
  assert.equal(gains.get('tyre-road'), 0.5 * full);
  assert.ok(gains.get('tyre-brush') > 0 && gains.get('tyre-stalks') > 0);
  const wet = Array(4).fill({ kind: 'water', depth: 0.2 });
  tick(wet);
  tick(wet);
  assert.deepEqual(shots, ['water-in']);
  assert.ok(gains.get('tyre-spray') > 0);
  assert.equal(gains.get('tyre-brush'), 0);
  tick(wet, 0);
  assert.equal(gains.get('tyre-spray'), 0);
  for (const w of c.wheels) w.contact = false;
  tick(wet);
  assert.ok([...gains.values()].every((x) => x === 0));
  mixer.stop();
  assert.equal(stopped.length, gains.size);
});
