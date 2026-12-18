// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HabitatSound, chamber } from '../client/js/audio/habitat-sound.js';
import { OceanAtlas, worldPoint } from '../client/js/render/ocean-habitat.js';
import { surge } from '../client/js/render/vent-flow.js';

function setup(bottom = -12) {
  const water = { kind: 'sea', level: 0 };
  const terrain = { params: { seed: 'tidal-fixture', seaLevel: 0 },
    ground: { height: () => bottom, water: () => water } };
  const atlas = terrain.oceanAtlas = new OceanAtlas(terrain);
  const patches = new Map(), app = { terrain, oceanLife: { patches, atlas } };
  const listener = { x: 0, z: 0, y: -2, space: 'water' };
  const beds = new Map(), shots = [], sound = new HabitatSound();
  const mix = { listener, bed(key, name, pos, options) {
    assert.ok(options.gain > 0 && options.gain <= .6);
    assert.ok(!pos || Number.isFinite(pos.x + pos.y + pos.z));
    assert.ok(!beds.has(name));
    beds.set(name, { key, pos, ...options });
  }, shot(name, pos, options) { shots.push({ name, pos, ...options }); } };
  function tick(t = 0) {
    beds.clear();
    sound.step(app, mix, .1, t);
    assert.ok(beds.size <= 6);
    return [...beds.keys()];
  }
  return { app, listener, atlas, water, terrain, beds, shots, sound, patches, tick };
}

test('water space only, depth crossfades with no phantom seabed sources', () => {
  const { listener, tick, beds, shots } = setup(-360);
  for (const space of ['out', 3]) {
    listener.space = space;
    assert.deepEqual(tick(), []);
  }
  listener.space = 'water';
  assert.deepEqual(tick(), ['sunlit']);
  listener.y = -25;
  tick(.1);
  assert.ok(beds.has('sunlit') && beds.has('deep'));
  listener.y = -120;
  tick(.2);
  assert.ok(beds.has('deep') && beds.has('midnight') && !beds.has('sunlit'));
  listener.y = -350;
  tick(.3);
  assert.ok(beds.has('midnight') && [...beds.values()].every(b => b.pos === null));
  assert.deepEqual(shots, []);
});

test('river beneath a bridge follows its live centreline; still lake ignores an upper terrace', () => {
  const { terrain, tick, beds } = setup();
  const water = { kind: 'river', level: 2 };
  terrain.ground.under = () => ({ water });
  terrain.rivers = { flowIndex: { sample: () => ({ centreX: 4, centreZ: 5, level: 2,
    x: 102, z: 112, current: { x: 2, z: 1 } }) } };
  assert.deepEqual(tick(), ['river', 'current']);
  assert.deepEqual(beds.get('current').pos, { x: 4, y: 1.78, z: 5 });
  water.kind = 'lake';
  water.level = 0;
  assert.deepEqual(tick(), ['lake']);
  terrain.rivers.fluid = { sample: () => ({ weight: .96, u: 2, v: 0 }) };
  assert.deepEqual(tick(), ['lake', 'current']);
});

test('real vaulted chamber, open ends, stone contact and oxygen sponge at the actual lip', () => {
  const { app, atlas, listener, patches, beds, shots, tick } = setup();
  let s;
  for (let i = -7; i <= 7 && !s; i++) for (let j = -7; j <= 7; j++) {
    const candidate = atlas.site(i, j);
    if (candidate.cave) { s = candidate; break; }
  }
  Object.assign(listener, { x: s.x, y: s.y + 1.5, z: s.z });
  assert.deepEqual(chamber(app, listener), { id: s.id, size: 2 * s.width });
  assert.equal(chamber(app, { ...listener, y: -1 }), null);
  assert.equal(chamber(app, { ...listener, y: s.y - 1 }), null);
  assert.equal(chamber(app, { ...listener, ...worldPoint(s, s.length + 2, 0) }), null);
  patches.set('vault', { site: s });
  tick();
  assert.ok(beds.has('cave'));
  const v = s.vent;
  assert.deepEqual(beds.get('spring').pos, { x: v.x, y: v.y + .85, z: v.z });
  const rock = { x: s.x - .4, y: s.y + 1, z: s.z, name: 'stone' };
  atlas.solids = { count: 1, nearest(x, y, z, range, out) { out.object = rock; return range - .07; } };
  app.player = { ...listener, diving: true, speed: 1, subSpeed: 0, yaw: 0, swimTilt: 0 };
  for (let i = 1; i <= 65; i++) tick(i / 10);
  assert.deepEqual(shots.map(s => s.name), ['stone']);
  assert.equal(shots[0].pos.x, rock.x);
});

test('nearest colonies use actual stems, stable keys and bounded reach; unloading removes them', () => {
  const { patches, listener, tick, beds } = setup(-30);
  const site = { x: 0, y: -30, z: 0, depth: 30 };
  const plants = [{ ...site, x: 3, name: 'veil', sy: 27 }, { ...site, name: 'coral', sy: 2 }];
  patches.set('grove', { site, plants });
  tick();
  assert.equal(beds.get('kelp').pos.x, 3);
  assert.ok(!beds.has('reef'));
  const key = beds.get('kelp').key;
  listener.y = -28;
  tick(.1);
  assert.equal(beds.get('kelp').key, key);
  assert.equal(beds.get('reef').pos.y, -29);
  patches.clear();
  tick(.2);
  assert.ok(!beds.has('kelp') && !beds.has('reef'));
});

test('real jet pulses, hot seep release, refractory periods and reset without catch-up', () => {
  const { listener, patches, tick, beds, app, sound, shots } = setup(-330);
  const site = { x: -177, z: 2911, y: -330, depth: 330 };
  Object.assign(listener, { x: site.x, z: site.z, y: -326 });
  const crown = { ...site, volcano: true, sy: .53, phase: 1.54 };
  const chimney = { ...site, x: site.x + 3, sy: 4.2, phase: .71 };
  const seep = { ...site, heat: .96, phase: 3.2 };
  patches.set('crater', { site, mouths: [crown, chimney], seeps: [seep] });
  const last = {};
  for (let i = 0; i < 900; i++) {
    const t = app.oceanLife.flowTime = i / 10;
    const before = shots.length;
    tick(t + 100);
    assert.ok(beds.has('caldera') && beds.has('smoker') && beds.has('lava'));
    assert.ok(shots.length <= before + 1);
    if (before === shots.length) continue;
    const { name, pos } = shots.at(-1);
    assert.ok(last[name] == null || t - last[name] >= { erupt: 13, fissure: 7, crack: 8 }[name]);
    last[name] = t;
    if (name === 'crack') {
      assert.equal(pos.y, seep.y);
    } else {
      const q = name === 'erupt' ? crown : chimney;
      assert.equal(pos.y, q.y + q.sy);
      assert.ok(surge(q, 0, t) >= .88 && surge(q, 0, t - .1) < .88);
    }
  }
  assert.deepEqual(Object.keys(last).sort(), ['crack', 'erupt', 'fissure']);
  sound.reset();
  shots.length = 0;
  app.oceanLife.flowTime = 2.9;
  tick();
  assert.deepEqual(shots, []);
  chimney.clearance = 0;
  tick();
  assert.ok(!beds.has('smoker'));
  listener.y = -10;
  tick();
  assert.ok(!beds.has('caldera') && !beds.has('lava'));
});

test('remote pressure groan requires a transition and a cold basin source; no periodic replay', () => {
  const { listener, patches, tick, shots } = setup(-350);
  patches.set('cold', { site: { x: 20, y: -350, z: 0, depth: 350 } });
  listener.x = 40;
  listener.y = -290;
  tick();
  for (let i = 1; i < 700; i++) {
    listener.y = -Math.min(345, 290 + i * .2);
    tick(i / 10);
  }
  assert.deepEqual(shots.map(s => s.name), ['ice']);
  assert.deepEqual(shots[0].pos, { x: 20, y: -350, z: 0 });
});
