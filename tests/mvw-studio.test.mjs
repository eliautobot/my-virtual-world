// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { carSpec, stock } from '../shared/garage.js';
import { customCar } from '../client/js/render/garage-car.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { studio, decodeStudio } from '../client/js/render/mvw-studio.js';
const models = 'compact sedan taxi apex veloce suv pickup ridgeback monarch van bus'.split(' ');
const file = (n) => fs.readFileSync(new URL('../client/assets/vehicles/mvw-' + n + '-v2.bin', import.meta.url));
const close = (n) => decodeStudio(gunzipSync(file(n)));
for (const n of models) {
  test(n + ' • Blender streams, rolling assembly, light circuits and hinge groups', () => {
    const a = createVehicleAsset({ n }),
      g = close(n);
    assert.equal(a.precision.n, n);
    assert.equal(g.length, 4);
    assert.ok(a.triangles <= 30000);
    assert.ok(file(n).byteLength < 1000000);
    assert.ok(g[1].index.count > 2 * a.parts[1].geometry.index.count);
    assert.ok(g.slice(0, 3).reduce((sum, s) => sum + s.index.count / 3, 0) < 115000);
    assert.ok(g[3].index.count / 3 < 12500);
    assert.ok(Math.abs(g[3].boundingBox.max.y - a.wheel.radius) < 0.008);
    assert.ok(g[3].boundingBox.max.x <= a.wheel.geometry.boundingBox.max.x + 0.003);
    assert.ok(g.every((part) => part.boundingSphere.radius > 0 && part.boundingSphere.radius < 7));
    const joints = new Set(g.slice(0, 3).flatMap((o) => Array.from(o.attributes.aJoint.array)));
    for (const j of n === 'bus'
      ? [5, 10, 11, 12, 13]
      : n === 'van'
        ? [1, 2, 3, 4, 5, 9]
        : a.seats[0].coupe
          ? [1, 2, 5]
          : [1, 2, 3, 4, 5])
      assert.ok(joints.has(j), n + ' joint ' + j);
    const lamp = new Set(g[1].attributes.aVehicleLamp.array);
    for (const q of [1, 2]) assert.ok(lamp.has(q));
    for (const part of g) part.dispose();
  });
  test(n + ' • no dashboard or wheel geometry crosses the speed digits', () => {
    const cp = createVehicleAsset({ n }).cockpit,
      p = cp.panels[0],
      eye = new T.Vector3(...cp.eye);
    const parts = close(n),
      mesh = new T.Mesh(parts[1], new T.MeshBasicMaterial({ side: T.DoubleSide }));
    for (const u of [-0.115, -0.065, 0, 0.065, 0.115])
      for (const v of [-0.12, 0, 0.12]) {
        const target = new T.Vector3(p.x + p.w * u, p.y + p.h * (0.05 + v), p.z - 0.002);
        const ray = new T.Raycaster(eye, target.clone().sub(eye).normalize(), 0, eye.distanceTo(target));
        assert.equal(ray.intersectObject(mesh).length, 0, 'instrument ' + n + ' ' + [u, v]);
      }
    parts.forEach((p) => p.dispose());
    mesh.material.dispose();
  });
  const s = carSpec(n);
  if (!s) continue;
  test(n + ' • shared buffers, independent steering and doors, factory wheels and custom rims', async (t) => {
    let count = 0;
    t.mock.method(globalThis, 'fetch', async (url) => {
      count++;
      assert.equal(url, '/assets/vehicles/mvw-' + (n === 'taxi' ? 'regent' : n) + '-v2.bin');
      return new Response(file(n === 'taxi' ? 'regent' : n));
    });
    const a = customCar(s, stock(s)),
      b = customCar(s, { ...stock(s), rim: 2, nose: 1, hood: 1, tail: 1, sill: 1 });
    t.after(() => {
      a.dispose();
      b.dispose();
    });
    const wheelA = a.wheels.geometry,
      wheelB = b.wheels.geometry,
      detail = a.detail.geometry;
    a.precision.update(14 ** 2);
    assert.equal(a.precision.active, false);
    await Promise.all([a.precision.update(7 ** 2), b.precision.update(0)]);
    assert.equal(count, 1);
    assert.ok(a.precision.active && b.precision.active);
    assert.notEqual(a.wheels.geometry, wheelA);
    assert.equal(b.wheels.geometry, wheelB);
    assert.equal(a.detail.geometry.index, b.detail.geometry.index);
    assert.notEqual(a.detail.geometry.attributes.iOpen, b.detail.geometry.attributes.iOpen);
    assert.equal(a.detail.geometry.attributes.iOpen, detail.attributes.iOpen);
    a.pose(new T.Matrix4(), [1, 0, 0.35, 0], 0.3, 2);
    assert.equal(a.detail.geometry.attributes.iOpen.getX(0), 1);
    assert.equal(b.detail.geometry.attributes.iOpen.getX(0), 0);
    assert.ok(Math.abs(a.detail.geometry.attributes.iTrim.getX(0) + 0.45) < 0.0001);
    a.precision.update(15 ** 2);
    assert.equal(a.precision.active, true);
    a.precision.update(17 ** 2);
    assert.equal(a.detail.geometry, detail);
    assert.equal(a.wheels.geometry, wheelA);
    assert.ok(b.precision.active);
  });
}
test('Apex custom wing has no factory wing beneath it', async (t) => {
  const s = carSpec('apex'),
    a = customCar(s, { ...stock(s), wing: 2 });
  t.after(() => a.dispose());
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, '/assets/vehicles/mvw-aero-v2.bin');
    return new Response(file('aero'));
  });
  await a.precision.update(0);
  assert.ok(a.precision.active);
  assert.ok(a.detail.geometry.index.count < close('apex')[1].index.count);
});
test('missing, corrupt or late files never replace a usable vehicle', async (t) => {
  const bytes = gunzipSync(file('compact'));
  assert.throws(() => decodeStudio(bytes.subarray(0, -2)));
  assert.throws(() => decodeStudio(Uint8Array.of(1, 2, 3, 4)));
  const model = studio({}, 'compact').precision;
  const make = () => Array.from({ length: 3 }, () => new T.Mesh(new T.BoxGeometry()));
  const parts = make(),
    base = parts[1].geometry,
    c = model.bind(parts);
  let release;
  t.mock.method(
    globalThis,
    'fetch',
    () =>
      new Promise((r) => {
        release = r;
      }),
  );
  const pending = c.update(1);
  c.update(500);
  release(new Response(file('compact')));
  await pending;
  assert.equal(c.active, false);
  assert.equal(parts[1].geometry, base);
  c.dispose();
  model.dispose();
  const failed = studio({}, 'van').precision,
    d = failed.bind(parts);
  const load = d.update(0);
  release(new Response(null, { status: 404 }));
  await load;
  assert.ok(failed.retryAt > performance.now());
  assert.equal(parts[1].geometry, base);
  d.dispose();
  const late = studio({}, 'bus').precision,
    e = late.bind(parts);
  const p = e.update(0);
  e.dispose();
  late.dispose();
  release(new Response(file('bus')));
  await p;
  assert.equal(e.active, false);
  for (const n of ['z32', 'gtr', 'rx7', 'cybertruck']) assert.equal(studio({}, n).precision, undefined);
});
for (const n of [...models, 'regent', 'aero']) {
  test(n + ' • upholstery, thread, alloy, rubber and baked visibility survive packing', () => {
    const parts = close(n),
      seat = { sedan: 11, suv: 11, monarch: 10, veloce: 9, apex: 9, aero: 9, pickup: 8, ridgeback: 8 }[n] ?? 4;
    for (const i of [0, 1, 3]) {
      const channel = parts[i].getAttribute('aStudio');
      const ids = new Set();
      let lo = 1,
        hi = 0;
      for (let v = 0; v < channel.count; v++) {
        ids.add(channel.getX(v));
        lo = Math.min(lo, channel.getY(v));
        hi = Math.max(hi, channel.getY(v));
      }
      if (i === 1) {
        for (const key of [0, 1, 2, 3, seat, 7, 12, 13]) assert.ok(ids.has(key), n + ' finish ' + key);
        assert.ok(lo > 0 && lo < 0.4 && hi === 1);
      }
      if (i === 3) assert.ok(ids.has(1) && ids.has(14));
    }
    assert.equal(parts[2].getAttribute('aStudio'), undefined);
    parts.forEach((g) => g.dispose());
  });
}
test('Invalid surface and delta-index channels cannot be submitted to the GPU', () => {
  const bytes = Buffer.from(gunzipSync(file('bus'))),
    n = bytes.readUInt32LE(4);
  bytes.writeUInt16LE(n, 12 + 16 * n);
  assert.throws(() => decodeStudio(bytes), /Invalid MVW index/);
  bytes[12 + 14 * n] = 16;
  assert.throws(() => decodeStudio(bytes), /Invalid MVW rig/);
});
test('Studio coatings preserve rig hooks, restore road materials and release only owned finishes', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(file('compact')));
  const asset = studio({}, 'compact').precision;
  const meshes = Array.from({ length: 4 }, () => new T.Mesh(new T.BoxGeometry(), new T.MeshLambertMaterial()));
  const old = meshes.map((m) => m.material);
  old[1].onBeforeCompile = (s) => {
    s.uniforms.hinge = { value: 1 };
  };
  const swap = asset.bind(meshes.slice(0, 3), {}, meshes[3]);
  await swap.update(0);
  const coated = meshes.map((m) => m.material);
  assert.ok(coated[0].isMeshPhysicalMaterial && coated[0].clearcoat > 0);
  assert.ok(coated[1].isMeshStandardMaterial && coated[3].isMeshStandardMaterial);
  assert.equal(coated[2], old[2]);
  const shader = {
    uniforms: {},
    vertexShader: T.ShaderLib.standard.vertexShader,
    fragmentShader: T.ShaderLib.standard.fragmentShader,
  };
  coated[1].onBeforeCompile(shader);
  assert.ok(shader.uniforms.hinge.value && shader.uniforms.surfaceGrain.value.isDataTexture);
  assert.match(shader.fragmentShader, /diffuseAO/);
  let released = 0;
  for (const k of [0, 1, 3]) coated[k].addEventListener('dispose', () => released++);
  swap.update(17 ** 2);
  meshes.forEach((m, i) => assert.equal(m.material, old[i]));
  swap.update(0);
  meshes.forEach((m, i) => assert.equal(m.material, coated[i]));
  swap.dispose();
  swap.dispose();
  assert.equal(released, 3);
  const kit = asset.bind(meshes.slice(0, 3), { rim: 2 }, meshes[3]);
  kit.update(0);
  assert.equal(meshes[3].material, old[3]);
  kit.dispose();
  asset.dispose();
  meshes.forEach((m) => {
    m.geometry.dispose();
    m.material.dispose();
  });
});
