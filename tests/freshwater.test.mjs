// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';

test('river wildlife swims through a full return without stacking and spinning', async t => {
  const hooks = registerHooks({ resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  } });
  t.after(() => hooks.deregister());
  Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: () => null },
    matchMedia: () => ({ matches: false }), screen: { width: 1280, height: 720 } });
  const { init } = await import('../client/js/render/wildlife.js');
  const { bus, S } = await import('../client/js/core/state.js');
  t.mock.method(globalThis, 'fetch', async url => ({ json: async () => {
    const id = url.split('/').pop().split('.')[0];
    if (id === 'index') return { species: ['otter', 'beaver', 'duck'] };
    const sp = JSON.parse(readFileSync(new URL('../shared/world-config/species/' + id + '.json', import.meta.url)));
    delete sp.asset; sp.perKm2 = 1000;
    return sp;
  } }));
  const pts = Array.from({ length: 48 }, (_, i) => ({ s: 5 * i, x: 5 * i, z: 0, w: 8, y: 4 }));
  const river = { id: 'river', pts }, cam = { x: 110, y: 6, z: 2 };
  let time = 1800000000;
  const app = { cam: { target: cam }, stage: { q: { name: 'medium' }, scene: new THREE.Scene(), camera: { position: cam }, renderer: {} },
    net: { realNow: () => time }, terrain: { tiles: new Map(), lakes: [], params: { seaLevel: 0 },
      pointHeight: () => 1, ground: { island: { rivers: [river] } } } };
  S.world = { worldId: 'swimmers' }; S.hour = 12;
  await init(app);
  let peak = 0, lean = 0, still = 0, count = 0, back = false, forward = false;
  const previous = new Map();
  for (let k = 0; k < 9000; k++) {
    time += 1 / 20;
    bus.emit('frame', .05, 5000 + 50 * k);
    for (const g of app.wildlife.groups.values()) for (const m of g.members) {
      if (g.sp.behaviour !== 'swim') continue;
      const last = previous.get(m);
      if (last) {
        const delta = Math.abs(Math.atan2(Math.sin(m.yaw - last.yaw), Math.cos(m.yaw - last.yaw)));
        peak = Math.max(peak, delta * 20);
        if (Math.hypot(m.x - last.x, m.z - last.z) < .003 && delta > .025) still++;
        if (m.x > last.x + .012) forward = true;
        if (m.x < last.x - .012) back = true;
        assert.ok(Math.abs(m.z) < 3.9);
      }
      lean = Math.max(lean, Math.abs(m.roll));
      previous.set(m, { yaw: m.yaw, x: m.x, z: m.z }); count++;
    }
  }
  t.diagnostic(JSON.stringify({ count, peak, lean, still }));
  assert.ok(count > 10000 && forward && back);
  assert.ok(peak <= 1.4, 'radians/second: ' + peak);
  assert.ok(lean < .18, 'no barrel roll');
  assert.equal(still, 0, 'no turning on the spot');
});

async function freshwater(t) {
  const hooks = registerHooks({ resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  } });
  t.after(() => hooks.deregister());
  return import('../client/js/render/freshwater.js');
}

function waters() {
  const lake = { id: 'l', x: 0, z: 0, level: 12, r: 48 };
  const pts = Array.from({ length: 33 }, (_, i) => ({ x: 120 + 5 * i, y: 4, z: 0, w: 8, s: 5 * i }));
  const island = {
    lakes: [lake], rivers: [{ id: 'r', pts }],
    height: (x, z) => x < 100 ? 9 : 2.9,
    waterAt(x, z) {
      if (x < 100) return x*x + z*z < lake.r**2 ? { kind: 'lake', level: 12 } : null;
      return Math.abs(z) < 4 ? { kind: 'river', level: 4 } : null;
    }
  };
  return { T: { ground: { island } }, lake, island, river: { x: 200, y: 6, z: 0 }, pond: { x: 0, y: 15, z: 0 } };
}

test('nearby freshwater only: stable on camera nudges, bounded on phones, no ice, falls or dry beds', async t => {
  const { fishingSites } = await freshwater(t);
  const { island, pond, lake, river } = waters(), hash = () => .4;
  const find = (cam, level = 'normal') => fishingSites(island, cam, 'low', level, 'island', hash);
  assert.equal(find(pond).length, 5);
  assert.equal(find(pond, 'fewer').length, 3);
  assert.equal(find(pond, 'off').length, 0);
  assert.equal(find({ ...pond, y: 300 }).length, 0);
  const original = find(river);
  assert.ok(original.length > 2 && original.every(o => o.a.river));
  const changed = find({ ...river, x: 200.4 });
  for (const a of original) assert.deepEqual(changed.find(o => o.key === a.key)?.a, a.a);
  lake.frozen = true; assert.equal(find(pond).length, 0);
  lake.frozen = false; lake.pool = true; assert.equal(find(pond).length, 0);
  lake.pool = false; island.height = () => 11.95; assert.equal(find(pond).length, 0);
  island.height = () => 2; island.rivers = [{ id: 'drop', pts: island.rivers[0].pts.map(p => ({ ...p, y: 100 - p.s })) }];
  assert.equal(find(river).length, 0);
});

test('schools use seven existing fishing rigs and species lengths, hold into current and vary depth without rolling', async t => {
  const { fishingSites, swimFish } = await freshwater(t);
  const { speciesOf } = await import('../shared/fish-species.js');
  const { island, T, river, pond } = waters(), ids = new Set();
  const manifest = JSON.parse(readFileSync(new URL('../client/assets/fish/index.json', import.meta.url)));
  for (const cam of [river, pond]) for (const u of [.13, .52, .78, .95]) {
    const hash = () => u;
    const g = fishingSites(island, cam, 'medium', 'normal', 'fish', hash)[0];
    const id = g.sp.fish, sp = speciesOf(id);
    ids.add(id);
    assert.ok((manifest.models || manifest).includes(id));
    assert.equal(sp.water, 'lake');
    const mesh = JSON.parse(readFileSync(new URL('../client' + g.sp.asset, import.meta.url)));
    assert.ok(mesh.clips.swim.frames > 1 && mesh.clips.run.frames > 1 && mesh.lods.length >= 3);
    const n = g.sp.group[1];
    g.members = Array.from({ length: n }, (_, i) => ({ r: [i/n, .46, .32, (i+.5)/n] }));
    const sizes = new Set();
    let minY = Infinity, maxY = -Infinity;
    for (let k = 0; k < 1600; k++) {
      for (let i = 0; i < n; i++) {
        const m = g.members[i], yaw = m.yaw, x = m.x, z = m.z;
        swimFish(g, m, i, 1800000000 + k * .05, .05, k * .05, T, hash);
        assert.ok(!m.hide && m.column.level > m.y && m.y > island.height(m.x, m.z));
        assert.ok(m.length * 100 >= sp.len[0] && m.length * 100 <= sp.len[1]);
        if (k) {
          const turn = Math.abs(Math.atan2(Math.sin(m.yaw - yaw), Math.cos(m.yaw - yaw)));
          assert.ok(turn <= .106 && Math.hypot(m.x - x, m.z - z) < .1);
        }
        if (g.a.river) assert.ok(Math.cos(m.yaw) < -.9, 'faces into the current');
        assert.ok(Math.abs(m.roll) <= .22);
        sizes.add(m.length);
        if (!i) { minY = Math.min(minY, m.y); maxY = Math.max(maxY, m.y); }
      }
    }
    assert.equal(sizes.size, n, 'stable individual lengths, not copies');
    assert.ok(maxY - minY > .09);
  }
  assert.equal(ids.size, 7);
});

test('a fish startles and settles, passes beneath a bridge and respects a locally dry cell', async t => {
  const { fishingSites, swimFish } = await freshwater(t);
  const { island, T, river } = waters(), hash = () => .2;
  island.height = () => 7; island.roads = { deckAt: () => 7 }; island.belowDeck = () => 1;
  const g = fishingSites(island, river, 'medium', 'normal', 'fish', hash)[0];
  const m = { r: [.25, .5, .3, .4] }; g.members = [m];
  const step = k => swimFish(g, m, 0, k*.05, .05, k*.05, T, hash);
  step(0);
  const depth = m.y;
  m.mind = { at: .2, until: 1.2, fx: -1, fz: 0 };
  for (let k = 1; k <= 12; k++) step(k);
  assert.equal(m.action, 'flee');
  assert.ok(m.y < depth - .16 && m.pace > 1.2);
  for (let k = 13; k <= 110; k++) step(k);
  assert.equal(m.action, 'hold'); assert.ok(m.alarm < .01);
  T.rivers = { fluid: { regional: true, waterAt: () => null } };
  step(120); assert.equal(m.hide, true);
});
