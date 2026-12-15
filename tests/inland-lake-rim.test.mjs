// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Island, defaultIsland } from '../shared/terrain.js';
import { InlandDomain, fitLakeRim, inlandLakeRadius } from '../client/js/render/inland-domain.js';
import { InlandSurface } from '../client/js/render/inland-surface.js';

const pond = { id: 'pond', x: 0, z: 0, r: 20, level: 10, pond: true };
const ridge = { height: (x, z) => {
  const r = Math.hypot(x, z);
  return r < 21 ? 9 : r < 23 ? 10.4 : 6;
} };

test('a pond stops inside the first bank instead of reappearing on the lower side', () => {
  const rim = fitLakeRim(pond, ridge);
  for (let i = -180; i <= 180; i++) {
    const a = i * Math.PI / 180;
    assert.ok(inlandLakeRadius(pond, a) > 23, 'the original apron would be exposed');
    const r = inlandLakeRadius(pond, a, rim);
    assert.ok(r >= 21 && r < 23, 'the edge stays buried, including across the angle wrap');
  }
  const high = fitLakeRim(pond, { height: (x, z) => Math.hypot(x, z) < 21 ? 9 : 11 });
  assert.ok(high.every(r => r === 1.32 * pond.r), 'no blanket shrinkage of sheltered ponds');
});

test('the last part of a tarn outlet belongs to the inlet ribbon, not the horizontal sheet', () => {
  for (const angle of [0, 0.53, Math.PI - .02, -2.41]) {
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const k = { id: 'source', tarn: true, x: 3, z: 7, r: 32, level: 100,
      outlet: { x: 3 + dx * 36.8, z: 7 + dz * 36.8 } };
    const rim = fitLakeRim(k, { height: () => 99 });
    assert.ok(inlandLakeRadius(k, angle, rim) > .8 * k.r, 'overlap the upstream end of the stream');
    for (let j = 0; j < 360; j++) {
      const a = j * Math.PI / 180;
      assert.ok(inlandLakeRadius(k, a, rim) * Math.cos(a - angle) < 36, 'no side lobe beyond the lip');
    }
  }
});

test('an undercut high fall ends at its actual crest, even if there is no dry rim', () => {
  const island = new Island(defaultIsland({ seed: 'abc' }));
  let checked = 0;
  for (const k of island.lakes.filter(k => k.tarn && !k.frozen)) {
    const rim = fitLakeRim(k, island);
    for (let i = 0; i < 360; ++i) {
      const a = i * Math.PI / 180;
      const depth = r => k.level - island.height(k.x + r * Math.cos(a), k.z + r * Math.sin(a));
      if (depth(inlandLakeRadius(k, a)) < 15) continue;
      assert.ok(depth(inlandLakeRadius(k, a, rim)) < 3, 'no flat overhang above the gorge');
      ++checked;
    }
  }
  assert.ok(checked > 40);
});

test('the solver tracks the fitted polygon through pond replacement without cutting off a lower stream', () => {
  const index = { sample: x => x > 25 ? { level: 7 } : null };
  const domain = new InlandDomain(index, { ...ridge, lakes: [{ ...pond }] });
  const fluid = { domain, index, invalidate() { this.dirty = true; },
    uniforms: { uInlandResolution: { value: new THREE.Vector4() } } };
  const surface = new InlandSurface(fluid);
  const mesh = new THREE.Mesh();
  mesh.userData = { lake: { ...pond }, rim: fitLakeRim(pond, ridge) };
  try {
    surface.add(mesh);
    assert.equal(domain.sample(20, 0).level, 10);
    assert.equal(domain.sample(23.1, 0), null, 'the wettable margin cannot cross onto low ground');
    assert.equal(domain.sample(26, 0).level, 7);
    assert.equal(fluid.dirty, true);
    fluid.dirty = false;
    surface.remove(mesh);
    assert.equal(domain.rims.size, 0);
    assert.equal(fluid.dirty, true);
    mesh.userData.rim = fitLakeRim(pond, { height: () => 9 });
    surface.add(mesh);
    assert.equal(domain.sample(23.1, 0).level, 10);
  } finally {
    surface.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
