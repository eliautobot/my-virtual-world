// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { VEHICLE_KINDS } from '../shared/vehicle-specs.js';
import { extraModels } from '../client/js/render/car-variants.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { createCarMesh } from '../client/js/render/car-mesh.js';
import { wingMirror } from '../client/js/render/wing-mirrors.js';

// Independent probes in the assembled car's coordinates (including lift).
// The two van samples straddle the divider between the main and kerb panes.
const faces = {
  sedan: [0.905, 1.004, 0.444],
  compact: [0.843, 0.99, 0.535],
  taxi: [0.889, 0.968, 0.54],
  suv: [0.987, 1.204, 0.564],
  pickup: [1.035, 1.36, 0.998],
  van: [1.056, 1.352, 1.252],
  apex: [0.879, 0.922, 0.334],
  veloce: [0.873, 0.913, 0.213],
  cybertruck: [1.093, 1.238, 1.078],
};
const point = (a, i) => new T.Vector3().fromBufferAttribute(a, i);
const key = (v) => v.toArray().map((x) => Math.round(x * 1e5)).join(',');

for (const [name, [x, y, z]] of Object.entries(faces)) {
  const spec = [...VEHICLE_KINDS, ...extraModels].find((k) => k.n === name);
  test(name + ': both exterior lenses are unobstructed and planar on their own doors', () => {
    const car = createVehicleAsset(spec);
    const meshes = car.parts.map((p) => new T.Mesh(p.geometry, p.material));
    for (const side of [1, -1]) {
      const joint = side > 0 ? 1 : 2;
      const normal = new T.Vector3();
      for (const dx of [-0.045, 0, 0.045]) {
        for (const dy of (name === 'van' ? [-0.104, 0, 0.074] : [-0.015, 0.01])) {
          const ray = new T.Raycaster(new T.Vector3((x + dx) * side, y + dy, z - 0.11), new T.Vector3(0, 0, 1), 0, 0.15);
          const [hit] = ray.intersectObjects(meshes);
          assert.ok(hit && hit.object === meshes[1], 'hole in the reflective insert');
          const { a, b, c } = hit.face;
          const { color, aJoint, normal: normals } = hit.object.geometry.attributes;
          for (const i of [a, b, c]) {
            assert.equal(aJoint.getX(i), joint);
            assert.ok(color.getZ(i) > 0.22, 'housing intrudes into glass');
            const n = point(normals, i);
            if (!normal.lengthSq()) normal.copy(n);
            assert.ok(n.z < -0.9 && n.x * side < 0 && n.dot(normal) > 0.999, 'folded mirror normals');
            assert.ok(n.dot(hit.face.normal) > 0.999, 'inside-out reflective face');
          }
        }
      }
    }
  });

  test(name + ': closed mirror seams, no side-window cuts, unchanged body width', () => {
    const car = createVehicleAsset(spec);
    const m = createCarMesh();
    for (const side of [1, -1]) {
      m.pen.joint = side > 0 ? 1 : 2;
      wingMirror(m, name, side);
    }
    const points = new Set(), edges = new Map();
    const glass = new T.Mesh(car.parts[2].geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
    const ray = new T.Raycaster();
    for (const bucket of ['paint', 'details']) {
      const g = m.make(bucket);
      const { position, normal } = g.attributes;
      for (let i = 0; i < g.index.count; i += 3) {
        const ids = [0, 1, 2].map((j) => g.index.getX(i + j));
        const tri = ids.map((j) => point(position, j));
        if (name === 'pickup') for (const p of tri) { p.y += 0.132; p.z += 0.28; }
        const n = T.Triangle.getNormal(...tri, new T.Vector3());
        for (const [k, p] of tri.entries()) {
          assert.ok(point(normal, ids[k]).dot(n) > 0, 'degenerate triangle or reversed shading');
          const q = tri[(k + 1) % 3], a = key(p), b = key(q);
          points.add(a);
          const edge = [a, b].sort().join(':');
          if (!edges.has(edge)) {
            ray.set(p, q.clone().sub(p).normalize());
            ray.far = p.distanceTo(q);
            assert.equal(ray.intersectObject(glass).length, 0, 'mirror cuts through a side window');
          }
          edges.set(edge, (edges.get(edge) || 0) + 1);
        }
      }
    }
    for (const count of edges.values()) assert.equal(count, 2, 'unsealed or overlapping mirror edge');
    // The original width still constrains every vertex other than these
    // exact mirror parts. An enlarged door or fender must never slip through.
    for (const { geometry } of car.parts) {
      const { position, aJoint } = geometry.attributes;
      for (let i = 0; i < position.count; i++) {
        const u = position.getX(i);
        if (Math.abs(u) <= spec.W / 2 + 0.00001) continue;
        assert.ok(points.has(key(point(position, i))), 'non-mirror vertex outside body width');
        assert.equal(aJoint.getX(i), u > 0 ? 1 : 2);
      }
    }
    // Rolling tyres are a separate stream, baked into the distant model.
    // Cybertruck's stock 35-inch tyres protrude 16.1 mm past the steel.
    const tyreLimit = (name === 'cybertruck' ? 1.032 : spec.W / 2) + 0.00001;
    const far = car.far.attributes.position;
    for (let i = 0; i < far.count; i++) assert.ok(Math.abs(far.getX(i)) <= tyreLimit);
    const tyre = car.wheel.geometry.attributes.position;
    for (const { centre } of car.wheels)
      for (let i = 0; i < tyre.count; i++) assert.ok(Math.abs(centre[0] + tyre.getX(i)) <= tyreLimit);
    m.dispose();
  });
}
