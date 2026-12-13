// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { CYBERTRUCK, Z32_MODEL } from '../shared/vehicle-specs.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';

const point = (attribute, i) => new T.Vector3().fromBufferAttribute(attribute, i);
const surface = (g) => new T.Mesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide }));

test('Cybertruck: both sides have outward-facing steel between hood and arch at both distances', () => {
  const truck = createVehicleAsset(CYBERTRUCK);
  for (const g of [truck.parts[0].geometry, truck.far]) {
    const panel = surface(g);
    for (const side of [-1, 1]) {
      for (const z of [2.17, 2.29, 2.41, 2.55]) {
        const y = 1.175 - 0.2 * (z - 2.17);
        const ray = new T.Raycaster(new T.Vector3(1.2 * side, y, z), new T.Vector3(-side, 0, 0));
        const [hit] = ray.intersectObject(panel);
        assert.ok(hit && hit.point.x * side > 0.9, 'open fender at ' + z);
        const { a, b, c, normal } = hit.face;
        assert.ok(normal.x * side > 0.9, 'inside-out fender');
        // A visible triangle can have the right winding but zero vertex
        // normals if the other triangle of its mirrored quad collapsed.
        for (const i of [a, b, c]) assert.ok(point(g.attributes.normal, i).dot(normal) > 0.99, 'bad steel normal');
      }
    }
  }
});

test('300ZX: glass inside a continuous rim, painted base and housing on the same opening door', () => {
  const parts = createVehicleAsset(Z32_MODEL).parts.map((p) => surface(p.geometry));
  for (const side of [-1, 1]) {
    const joint = side > 0 ? 1 : 2;
    const [paint, seal, lens] = parts.map(({ geometry: g }) => {
      const { position, aJoint } = g.attributes;
      const vertices = new Set();
      for (let i = 0; i < position.count; i++) {
        const p = point(position, i);
        if (p.x * side < 0.818 || p.y < 0.84 || p.z < 0.28 || p.z > 0.53) continue;
        assert.equal(aJoint.getX(i), joint, 'mirror must swing with its own door');
        vertices.add(p.toArray().join(','));
      }
      return vertices;
    });
    // A separate centre vertex gives the silver surface its shallow curve.
    assert.ok(lens.size >= 17);
    assert.equal([...lens].filter((v) => seal.has(v)).length, lens.size - 1, 'rim detached from lens');
    assert.ok([...paint].filter((v) => seal.has(v)).length >= 32, 'missing hinge or rim contact');
    // The root must emerge directly from the window sail rather than
    // stopping short of it. Sample the section at the middle of the foot.
    const pad = new T.Raycaster(new T.Vector3(0.79 * side, 0.94, 0.445), new T.Vector3(0, -1, 0));
    assert.ok(pad.intersectObject(parts[0])[0]?.point.y > 0.89, 'pedestal misses the window');
    for (const x of [0.856, 0.876, 0.916, 0.97, 1.006]) {
      for (const y of [0.895, 0.91, 0.932]) {
        const ray = new T.Raycaster(new T.Vector3(x * side, y, 0.18), new T.Vector3(0, 0, 1));
        assert.ok(ray.intersectObjects(parts)[0]?.object === parts[2], 'mount obscures mirror glass');
      }
    }
  }
});
