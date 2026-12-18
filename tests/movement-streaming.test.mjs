// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CHUNK_M as C, CELLS_PER_CHUNK, GroundQuery, Island, defaultIsland } from '../shared/terrain.js';
import { TerrainColliders } from '../shared/terrain-physics.js';
import { RoadsideBatches } from '../client/js/render/roadside-batches.js';
import { InlandDomain } from '../client/js/render/inland-domain.js';
import { RiverFlowIndex } from '../client/js/render/river-flow-query.js';

test('sparse ground hits the exact same Float32 surface across negative, coastal and evicted chunks', () => {
  const island = new Island(defaultIsland({ seed: 'moving-camera' }));
  const dense = new GroundQuery(island), sparse = new GroundQuery(island, { sparse: true, maxChunks: 2 });
  for (const k of [-12, -2, -1, 0, 7, 11, 17, -12]) {
    for (const d of [-0.000001, 0, 0.000001, 1.35, 77.521]) {
      const x = C * k + d, z = C * (k - 2) - d;
      assert.equal(sparse.height(x, z), dense.height(x, z));
      assert.ok(sparse.cache.size <= 2);
    }
  }
});

test('an isolated animal probe reads four grid points, shares taps and still respects road/bridge overrides', () => {
  let calls = 0;
  const surface = { height(x, z) { ++calls; return x * z; },
    roads: { top: x => x === 8 ? 0 : null, deckAt: x => x === 9 ? 12 : null } };
  const q = new GroundQuery(surface, { sparse: true });
  q.height(0.1, 1); q.height(0.2, 1); assert.equal(calls, 4);
  q.height(2.6, 1); assert.equal(calls, 6);
  assert.equal(q.height(8, 5), 0); assert.equal(calls, 6);
  assert.equal(q.height(9, 2), 18); assert.equal(calls, 7);
});

// Observe the exact descriptors on the Rapier boundary, not just interpolated samples.
function fixture() {
  const rows = [], counter = { n: 0 };
  const R = {
    RigidBodyDesc: { fixed: () => ({ setTranslation: (...at) => at }) },
    ColliderDesc: { heightfield: (_, __, h) => ({ h, setFriction() { return this; }, setCollisionGroups() { return this; } }) },
  };
  const physics = { createRigidBody: at => at, createCollider: ({ h }, at) => rows.push({ at, h }), removeRigidBody() {} };
  const island = { p: { plainY: 0.125 }, height(x, z) { ++counter.n; return Math.sin(x * 0.13) + z * 0.037; } };
  const cityRect = { x0: -C * 4.5, x1: C * 0.25, z0: -C * 1.25, z1: C * 1.25 };
  return { fields: new TerrainColliders(R, physics, island, { cityRect }), rows, counter };
}
test('vehicle prediction never moves collider creation, order, city clipping or height values', () => {
  for (const steps of [0, 1, 20, 58]) {
    const actual = fixture(), ref = fixture();
    const p = { x: C - 4, z: -C + 2, vx: 15, vz: -14 };
    for (const f of [actual, ref]) f.fields.update([p]);
    const initial = actual.rows.length;
    for (let i = 0; i < steps; ++i) {
      const was = actual.counter.n;
      actual.fields.anticipate(p);
      assert.ok(actual.counter.n - was <= 8 * (CELLS_PER_CHUNK + 1));
      assert.equal(actual.rows.length, initial);
    }
    const old = actual.counter.n;
    for (const f of [actual, ref]) f.fields.update([{ x: C + 1, z: -C - 1 }]);
    if (steps === 58) assert.equal(actual.counter.n, old, 'fully prepared crossing');
    // An abrupt reversal/warp must be safe even with an incomplete forecast.
    for (const f of [actual, ref]) f.fields.update([{ x: -3 * C, z: 6 * C }]);
    assert.deepEqual(actual.rows, ref.rows);
    actual.fields.clear();
    assert.equal(actual.fields.ahead?.size ?? 0, 0);
  }
});

test('a changing route has bounded speculation and a stationary driver performs none', () => {
  const { fields, counter, rows } = fixture();
  fields.anticipate({ x: 1, z: 0 });
  fields.anticipate({ x: C / 2, z: C / 2, vx: 4 });
  assert.equal(counter.n, 0);
  for (let i = 1; i <= 64; ++i) fields.anticipate({ x: i * C - 1, z: 0, vx: 4 });
  assert.ok(fields.ahead.size > 0 && fields.ahead.size <= 16);
  assert.equal(rows.length, 0);
});

test('roadside batches retain edge geometry, off-camera shadow casters, tints and the wider underwater pass', () => {
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 60);
  const sun = new THREE.DirectionalLight();
  sun.position.set(30, 10, 10); sun.target.position.set(30, 0, 10);
  sun.castShadow = true;
  const coords = [[0, 10], [0, -10], [30, 10], [10.25, -10], [-100, -10]];
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), coords.length);
  coords.forEach(([x, z], i) => {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, z));
    mesh.setColorAt(i, new THREE.Color(i / 8, 0, 0));
  });
  mesh.computeBoundingSphere();
  const batches = new RoadsideBatches(); batches.add(mesh);
  function check(ids, under = false) {
    batches.update({ camera, sun, under });
    assert.equal(mesh.count, ids.length);
    ids.forEach((id, i) => {
      const m = new THREE.Matrix4(), c = new THREE.Color();
      mesh.getMatrixAt(i, m); mesh.getColorAt(i, c);
      assert.deepEqual([m.elements[12], m.elements[14]], coords[id]);
      assert.equal(c.r, id / 8);
    });
  }
  check([1, 2, 3]);
  sun.castShadow = false; check([1, 3]);
  camera.rotation.y = Math.PI; check([0]);
  check([0, 1, 2, 3, 4], true);
  camera.rotation.y = 0; check([1, 3]);
});

test('river and lake broad phases do not reject banks, seam cells or downstream reaches', () => {
  const index = new RiverFlowIndex();
  index.add({ x: -75, z: 64, w: 4 }, { x: 7, z: 64, w: 20 });
  assert.ok(index.locate(-64, 64));
  assert.ok(index.locate(0, 95, 25));
  assert.equal(index.overlaps(200, 200, 230, 230), false);
  for (let z = 32; z <= 100; ++z) for (let x = -96; x < 32; ++x) {
    if (index.locate(x, z)) assert.ok(index.overlaps(x, z, x + 1, z + 1));
  }
  const lakes = [{ x: 10, z: -20, r: 14, level: 2 }, { x: -30, z: 10, r: 28, level: 7 },
    { x: 0, z: 0, r: 4, frozen: true }, { x: -800, z: 400, r: 30, level: 12 }];
  const domain = new InlandDomain({ sample: () => null }, { lakes, height: () => 20 });
  const nearby = domain.nearbyLakes(-10, -10, 20);
  assert.deepEqual(nearby, lakes.slice(0, 2));
  for (let x = -10; x <= 10; ++x) for (let z = -10; z <= 10; ++z)
    assert.deepEqual(domain.sample(x, z, 0, nearby), domain.sample(x, z));
});

test('shoreline warmup compiles all passes without advancing water or leaving a different render target', async () => {
  const { ShallowWater } = await import('../client/js/render/water-shallows.js');
  const previous = {}, velocity = {}, camera = new THREE.Camera();
  let active = previous;
  const r = { getRenderTarget: () => active, setRenderTarget: t => { active = t; } };
  const materials = Array.from({ length: 3 }, () => new THREE.ShaderMaterial());
  const coast = Object.assign(Object.create(ShallowWater.prototype), {
    r, velocity, camera, quad: new THREE.Mesh(new THREE.PlaneGeometry(), materials[0]),
    material: materials[0], foamMaterial: materials[1], probeMaterial: materials[2],
    ready: false, front: 0, foamFront: 0,
  });
  r.compileAsync = (scene, c) => {
    assert.equal(active, velocity); assert.equal(c, camera);
    assert.deepEqual(scene.children.map(q => q.material), materials);
    return Promise.resolve('primed');
  };
  assert.equal(await coast.warmPrograms(), 'primed');
  assert.equal(active, previous);
  assert.deepEqual([coast.ready, coast.front, coast.foamFront], [false, 0, 0]);
  r.compileAsync = () => { throw Error('context lost'); };
  assert.throws(() => coast.warmPrograms(), /context lost/);
  assert.equal(active, previous);
});

test('close vehicle bounds from transferable arrays match Three, including the bus', async () => {
  const { decodeStudio } = await import('../client/js/render/mvw-studio.js');
  const { readFileSync } = await import('node:fs');
  const { gunzipSync } = await import('node:zlib');
  for (const model of ['compact', 'regent', 'bus']) {
    const url = new URL('../client/assets/vehicles/mvw-' + model + '-v2.bin', import.meta.url);
    for (const g of decodeStudio(gunzipSync(readFileSync(url)))) {
      const box = g.boundingBox.clone(), sphere = g.boundingSphere.clone();
      g.computeBoundingBox(); g.computeBoundingSphere();
      assert.ok(box.equals(g.boundingBox) && sphere.equals(g.boundingSphere), model);
      g.dispose();
    }
  }
});
