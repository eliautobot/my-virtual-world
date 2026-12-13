// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 1080 } });
const { City } = await import('../client/js/render/city.js');
const { RoadSignals, configureSignalLamps } = await import('../client/js/render/road-signals.js');
const { S } = await import('../client/js/core/state.js');

function head() {
  const J = { signalized: true, phases: [0], sigOffset: 0 };
  return { list: [0, 1, 2].map(lamp => ({ lamp, J, arm: 0, ix: 0, kind: 0 })),
    state: new Int8Array(3).fill(-1), im: new THREE.InstancedMesh(undefined, undefined, 3) };
}

for (const bloom of [true, false]) test('city and island signals ' + (bloom ? 'keep the High glow' : 'show distinct hues without bloom'), () => {
  configureSignalLamps({ bloom: bloom ? {} : null });
  const city = Object.assign(Object.create(City.prototype), { nIx: 1, ixState: new Int16Array(3), veh: head(), ped: { list: [] } });
  const roads = Object.assign(Object.create(RoadSignals.prototype), { veh: head() });
  // Same road, through green → yellow → protected left (through red) → red → green.
  for (const [time, on] of [[4, 2], [11, 1], [13, 0], [18, 0], [58, 2]]) {
    S.simT = time;
    city.updateSignals(time, 0);
    roads.update();
    assert.deepEqual(roads.veh.im.instanceColor.array, city.veh.im.instanceColor.array);
    for (let i = 0; i < 3; i++) {
      const [r, g, b] = city.veh.im.instanceColor.array.slice(3 * i, 3 * i + 3);
      const peak = Math.max(r, g, b);
      if (i !== on) assert.ok(peak < 0.1);
      else if (bloom) assert.ok(peak > 4);
      else {
        // Bound linear radiance as well as channel ratios: the original
        // very bright primaries looked almost white after exposure + ACES.
        assert.ok(peak > 0.45 && peak < 1.6);
        if (i === 0) assert.ok(r > 10 * Math.max(g, b));
        if (i === 1) assert.ok(r > g && g > r / 3 && g > 10 * b);
        if (i === 2) assert.ok(g > 4 * Math.max(r, b));
      }
    }
  }
});
