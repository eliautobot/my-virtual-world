// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { buildZ32 } from '../client/js/render/z32.js';
import { decodeZ32Cabin, Z32Cabin } from '../client/js/render/z32-cockpit.js';
import { customCar } from '../client/js/render/garage-car.js';
import { carSpec, stock } from '../shared/garage.js';

const bytes = new Uint8Array(fs.readFileSync(new URL('../client/assets/vehicles/z32-cockpit-v2.bin', import.meta.url)));
const mesh = decodeZ32Cabin(bytes);
const { position, aFinish } = mesh.attributes;
const assemblies = mesh.userData.components;
const byName = new Map(assemblies.map((g) => [g[0], g]));
function part(name, joint) {
  const g = byName.get('Cabin • ' + name);
  assert.ok(g, name + ' is present');
  assert.equal(g[1], joint, name);
  return g;
}

test('Z32 control surfaces, two seats, hinged doors and console have depth, not UV artwork', () => {
  assert.ok(bytes.length < 1024 * 1024);
  assert.ok(mesh.index.count / 3 < 150000);
  assert.equal(mesh.hasAttribute('uv'), false);
  let index = 0,
    vertices = 0;
  for (const [, joint, i, n, first, count] of assemblies) {
    assert.equal(i, index);
    assert.equal(first, vertices);
    for (let j = i; j < i + n; j++) {
      const k = mesh.index.getX(j);
      assert.ok(k >= first && k < first + count);
      assert.equal(aFinish.getX(k), joint);
    }
    index += n;
    vertices += count;
  }
  assert.equal(index, mesh.index.count);
  assert.equal(vertices, position.count);
  function solid(name, joint, minDepth) {
    const [, , , indices, first, count] = part(name, joint);
    const bounds = new T.Box3(),
      p = new T.Vector3();
    for (let i = first; i < first + count; i++) bounds.expandByPoint(p.fromBufferAttribute(position, i));
    assert.ok(indices >= 1000 && Math.min(...bounds.getSize(p).toArray()) > minDepth, name);
  }
  for (const name of [
    'Automatic climate • wipers',
    'Lighting • cruise control',
    'Vent fascia',
    'Bose cassette deck and clock',
    'Transmission tunnel',
    'Five-speed • leather knob',
    'Gathered leather boot',
    'Ashtray • finger pull and damper selector',
  ])
    solid(name, 0, 0.04);
  solid('Airbag • contoured crown and horn switches', 5, 0.05);
  solid('Rim sleeve and stitched thumb pads', 5, 0.1);
  for (const [side, joint] of [
    ['LH', 1],
    ['RH', 2],
  ]) {
    for (const name of [
      'Arm pad and switches',
      'Release and door lock',
      'Upper outlet and deflector',
      'Door-mounted shoulder belt',
    ])
      solid(side + ' • ' + name, joint, 0.05);
    for (const name of ['Backrest', 'Head restraint']) solid(side + ' • ' + name, 0, 0.1);
  }
});

test('Z32 main dials are round in 3D and stay round at the driving eye, including looking down', () => {
  const { eye, aim } = buildZ32().cockpit;
  const cam = new T.PerspectiveCamera(72, 1488 / 928, 0.035, 30);
  cam.position.fromArray(eye);
  for (const [label, x, joint] of [
    ['MPH', 0.412, 6],
    ['RPM', 0.308, 7],
  ]) {
    const [, , , , start, n] = part('Meter • ' + label, 0);
    part('Pointer • ' + label, joint);
    // Sample the 50 mm shoulder of the circular turned rim, not a
    // rectangle covering the dial and not the fallback panel dimensions.
    const ring = [];
    for (let i = start; i < start + n; i++) {
      const p = new T.Vector3().fromBufferAttribute(position, i);
      const y = p.y - 0.794,
        z = p.z - 0.24;
      const r = Math.hypot(p.x - x, (y + 0.19 * z) / Math.hypot(1, 0.19));
      const depth = (0.19 * y - z) / Math.hypot(1, 0.19);
      if (Math.abs(depth - 0.004) < 0.0002 && Math.abs(r - 0.05) < 0.00005) ring.push(p);
    }
    assert.equal(ring.length, 96);
    for (const target of [aim, [0.36, 0.794, 0.24]]) {
      cam.lookAt(...target);
      cam.updateMatrixWorld();
      const box = new T.Box2();
      for (const p of ring) {
        const projected = p.clone().project(cam);
        box.expandByPoint(new T.Vector2(projected.x * cam.aspect, projected.y));
      }
      const size = box.getSize(new T.Vector2());
      assert.ok(Math.abs(size.x / size.y - 1) < 0.05, label + ' width / height: ' + size.x / size.y);
    }
  }
});

function traffic() {
  const asset = buildZ32(),
    p = asset.parts[1];
  const detail = new T.InstancedMesh(p.geometry, p.material.clone(), 2);
  asset.motion.bind(detail);
  asset.motion.write(detail, 0, [0, 0, 0, 0], 0, 8703);
  asset.motion.write(detail, 1, [0.5, 1, 0, 0], -0.4, 8708);
  return { asset, detail };
}
test('Z32: every fallback face is either wholly retained or wholly masked', () => {
  const { detail } = traffic(),
    g = detail.geometry,
    mask = g.attributes.aCabin;
  const sum = mask.array.reduce((a, b) => a + b, 0);
  assert.ok(sum > 0 && sum < mask.count);
  for (let i = 0; i < g.index.count; i += 3) {
    const flags = [0, 1, 2].map((j) => mask.getX(g.index.getX(i + j)));
    assert.ok(flags.every((f) => f === flags[0]));
  }
});
test('One physical cabin follows the selected road car, needles, steering and doors without affecting its neighbor', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  const scene = new T.Scene(),
    cabin = new Z32Cabin(scene, { value: 0 });
  const { asset, detail } = traffic();
  const { iTrim } = detail.geometry.attributes;
  const pose = new T.Matrix4().makeTranslation(40, 0, 10);
  assert.equal(fetch.mock.callCount(), 0);
  const draw = () => cabin.offer(asset, detail, 1, pose, { v: 35.7632 }, 0.6);
  draw();
  draw();
  assert.deepEqual([iTrim.getY(0), iTrim.getY(1)], [0, 2]);
  await cabin.load();
  assert.equal(fetch.mock.callCount(), 1);
  cabin.begin();
  draw();
  cabin.offer(asset, detail, 0, new T.Matrix4(), { v: 0 }, 0);
  assert.equal(scene.children.length, 1);
  assert.equal(cabin.mesh.visible, true);
  assert.ok(cabin.mesh.matrix.equals(pose));
  const u = cabin.mesh.material.uniforms;
  assert.ok(Math.abs(u.uDoors.value.x - 0.5) < 0.004);
  assert.equal(u.uDoors.value.y, 1);
  assert.ok(Math.abs(u.uTurn.value + 0.4) < 1e-6);
  assert.ok(Math.abs(u.uNeedles.value.x - T.MathUtils.degToRad(128)) < 1e-6);
  assert.ok(Math.abs(u.uNeedles.value.y - T.MathUtils.degToRad((256 * 0.6 * 7) / 9)) < 1e-6);
  assert.deepEqual([iTrim.getY(0), iTrim.getY(1)], [0, 4]);
  assert.equal(asset.cockpit.physical, true);
  cabin.begin();
  asset.motion.write(detail, 1, null, 0, 8708);
  assert.equal(iTrim.getY(1), 2);
  assert.equal(cabin.mesh.visible, false);
  assert.equal(asset.cockpit.physical, false);
  cabin.dispose();
  assert.equal(scene.children.length, 0);
});
test('Showroom and refitted Body Shop builds follow the actual car pose; reverting restores the normal detail mask', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  const spec = carSpec('z32'),
    first = customCar(spec, stock(spec)),
    next = customCar(spec, { ...stock(spec), wing: 3, sill: 2, rim: 3 });
  const stage = new T.Scene(),
    cabin = new Z32Cabin(stage, { value: 0 });
  await cabin.load();
  first.group.position.set(-9.7, 0.087, 4.2);
  first.group.rotation.y = 0.52;
  first.pose(new T.Matrix4(), [1, 0.2, 0, 0], 0, 0, null, 0);
  cabin.preview(first);
  assert.ok(cabin.mesh.matrix.equals(first.group.matrix));
  assert.equal(cabin.mesh.material.uniforms.uDoors.value.x, 1);
  const mask = (car) => car.detail.geometry.attributes.iTrim.getY(0);
  assert.equal(mask(first), 4);
  assert.ok(!first.asset.cockpit.physical);
  cabin.preview(next);
  assert.deepEqual([mask(first), mask(next)], [0, 4]);
  cabin.preview(null);
  assert.equal(mask(next), 0);
  assert.equal(cabin.mesh.visible, false);
  cabin.dispose();
  first.dispose();
  next.dispose();
});
test('A missing cockpit leaves stock details and the live gauge fallback visible, with retry throttling', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  t.mock.method(console, 'warn', () => {});
  const cabin = new Z32Cabin(new T.Scene(), { value: 0 });
  const { asset, detail } = traffic();
  await cabin.load();
  cabin.offer(asset, detail, 1, new T.Matrix4(), { v: 1 }, 0.4);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(detail.geometry.attributes.iTrim.getY(1), 2);
  assert.ok(!asset.cockpit.physical);
  assert.ok(!cabin.mesh);
});
// Trace the actual indexed triangles, including the retained factory trim.
// An unobstructed bounding box is not enough: the old handle crossed the fins.
function sightlines() {
  const car = buildZ32();
  const surface = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const cabin = new T.Mesh(mesh, surface);
  const objects = [cabin, ...car.parts.map(({ geometry }) => new T.Mesh(geometry, surface))];
  function first(eye, target) {
    const origin = new T.Vector3(...eye);
    const ray = new T.Raycaster(origin, new T.Vector3(...target).sub(origin).normalize());
    const hit = ray
      .intersectObjects(objects)
      .find(({ object, face }) => !object.geometry.attributes.aCabin?.getX(face.a));
    if (!hit) return null;
    if (hit.object !== cabin) return 'factory';
    const i = hit.faceIndex * 3;
    return assemblies.find(([, , start, length]) => i >= start && i < start + length)?.[0];
  }
  return { first, driver: car.cockpit.eye };
}

test('Both closed-door vent faces clear the dashboard, pods and grab handles at seated eye height', () => {
  const { first, driver } = sightlines();
  for (const [side, sign, eye] of [
    ['LH', 1, driver],
    ['RH', -1, [-0.36, 1.1, -0.255]],
  ]) {
    const [outlet] = part(side + ' • Upper outlet and deflector', sign === 1 ? 1 : 2);
    // A 7 x 5 grid across the louver plane in car-local metres. Follow the
    // measured pitch and curvature rather than firing through the bezel.
    for (const u of [-0.036, -0.03, -0.02, 0, 0.02, 0.03, 0.036]) {
      for (const v of [-0.028, -0.018, 0, 0.018, 0.028]) {
        const target = [
          sign * (0.65 + 0.273 * u + 0.283 * v + 0.93 * u * u + 1.11 * v * v),
          0.742 + v + 0.02 * u,
          0.1419 - 0.995 * u + 0.0975 * v,
        ];
        assert.equal(first(eye, target), outlet, side + ' vent at ' + [u, v]);
      }
    }
  }
});

test('A-pillars, visors and latches frame clear T-top glass, with the bridge between the seats', () => {
  const { first } = sightlines();
  for (const [side, s] of [
    ['LH', 1],
    ['RH', -1],
  ]) {
    for (const name of [
      'A-pillar and glass seals',
      'folded sun visor and clips',
      'T-top rail and release',
      'Headliner rear return and hatch reveal',
    ])
      part(side + ' • ' + name, 0);
    for (const z of [-0.25, -0.39, -0.58]) {
      // The glass belongs to the original car, not the opaque replacement.
      assert.equal(first([s * 0.31, 1.026, z], [s * 0.31, 1.4, z]), 'factory');
    }
    assert.equal(
      first([s * 0.49, 1.025, -0.39], [s * 0.49, 1.4, -0.39]),
      part(side + ' • T-top rail and release', 0)[0]
    );
  }
  part('Overhead • twin map lights and rockers', 0);
  assert.equal(first([0, 1.025, -0.39], [0, 1.4, -0.39]), part('T-bar • padded bridge and header rails', 0)[0]);
});

test('The low-poly tub does not cut through the stowage, cargo shade or recessed mat', () => {
  const { first } = sightlines();
  for (const [side, s] of [
    ['LH', 1],
    ['RH', -1],
  ]) {
    part(side + ' • Back panel and welt', 0);
    part(side + ' • Quarter trim, strut tower and grille', 0);
    for (const x of [0.12, 0.25, 0.33]) {
      for (const [z, name] of [
        [-0.88, 'Luggage • carpeted stowage behind seats'],
        [-1.015, 'Luggage • carpeted stowage behind seats'],
        [-1.15, 'Luggage • retractable shade cassette'],
        [-1.49, 'Cargo • luggage mat and spare wheel pull'],
      ]) {
        assert.equal(
          first([x * s, z < -1.3 ? 0.93 : 1.02, z], [x * s, 0.4, z]),
          part(name, 0)[0],
          side + ' load deck at ' + [x, z]
        );
      }
    }
  }
  const [, , , , start, count] = part('Cargo • hatch sill, service doors and lamp', 0);
  const zs = Array.from({ length: count }, (_, i) => position.getZ(start + i));
  assert.ok(Math.min(...zs) < -1.7 && Math.max(...zs) < -1.6);
});

test('The Z32 speed needle crosses the actual Blender graduations, including reverse and full scale', async (t) => {
  // Cross-check the exported dial geometry, not just two implementations of
  // the m/s conversion. The local observer looks along +Z, with +X to left.
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  const view = new Z32Cabin(new T.Group(), { value: 0 });
  const { asset, detail } = traffic();
  await view.load();
  const pivot = new T.Vector3(0.412, 0.794, 0.24);
  const axis = new T.Vector3(0, -0.19, 1).normalize();
  function band(name, joint, inner, outer, depth) {
    const [, , , , start, count] = part(name, joint);
    const points = [];
    for (let i = start; i < start + count; i++) {
      const p = new T.Vector3().fromBufferAttribute(position, i).sub(pivot);
      const d = -p.dot(axis);
      p.addScaledVector(axis, d);
      if (p.length() > inner && p.length() < outer && Math.abs(d - depth) < 0.0012) points.push(p);
    }
    assert.ok(points.length >= 4);
    return points;
  }
  const tip = band('Pointer • MPH', 6, 0.045, 0.046, 0.0036);
  const rest = tip.reduce((a, b) => a.add(b), new T.Vector3()).normalize();
  const marks = band('Meter • MPH', 0, 0.0392, 0.0396, 0.00064);
  const mphToVelocity = 1609.344 / 3600;
  for (const mph of [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, -30, 180]) {
    const expected = Math.min(160, Math.abs(mph));
    const angle = T.MathUtils.degToRad(218 - 1.6 * expected);
    const vector = new T.Vector3(-Math.cos(angle), Math.sin(angle), 0.19 * Math.sin(angle)).normalize();
    const tick = marks.filter((p) => p.angleTo(vector) < 0.024);
    assert.ok(tick.length >= 4, 'engraved mark at ' + expected);
    const center = tick.reduce((a, b) => a.add(b), new T.Vector3()).normalize();
    view.begin();
    view.offer(asset, detail, 0, new T.Matrix4(), { v: mph * mphToVelocity }, 0.4);
    const pointer = rest.clone().applyAxisAngle(axis, view.mesh.material.uniforms.uNeedles.value.x);
    const error = T.MathUtils.radToDeg(pointer.angleTo(center)) / 1.6;
    assert.ok(error < 0.15, mph + ' mph: needle-to-mark error ' + error);
  }
  view.dispose();
});
