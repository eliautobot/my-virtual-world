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
    // The traced shell folds around the lens; the separate black seal
    // is at the sail, not a coplanar ring sharing the mirror vertices.
    for (const { geometry: g } of parts) {
      const { position, aJoint } = g.attributes;
      let count = 0;
      for (let i = 0; i < position.count; i++) {
        const p = point(position, i);
        if (p.x * side < 0.8 || p.y < 0.804 || p.z < 0.27 || p.z > 0.49) continue;
        assert.equal(aJoint.getX(i), joint, 'mirror must swing with its own door');
        count++;
      }
      assert.ok(count >= 8, 'missing mirror housing, foot or glass');
    }
    for (const x of [0.785, 0.804, 0.82, 0.86]) {
      const pad = new T.Raycaster(new T.Vector3(x * side, 1.1, 0.39), new T.Vector3(0, -1, 0));
      const hit = pad.intersectObjects(parts.slice(0, 2))[0];
      assert.ok(hit && hit.point.y > 0.844, 'pedestal misses the window');
      assert.equal(hit.object.geometry.attributes.aJoint.getX(hit.face.a), joint);
    }
    for (const x of [0.872, 0.9, 0.93, 0.96, 0.99]) {
      for (const y of [0.861, 0.89, 0.908]) {
        const ray = new T.Raycaster(new T.Vector3(x * side, y, 0.18), new T.Vector3(0, 0, 1));
        const [glass, shell] = ray.intersectObjects(parts);
        assert.equal(glass?.object === parts[2], true, 'mount obscures mirror glass');
        assert.equal(shell?.object === parts[0], true, 'hole behind mirror glass');
        assert.ok(shell.distance - glass.distance < 0.09);
      }
      for (const y of [0.83, 0.936]) {
        const edge = new T.Raycaster(new T.Vector3(x * side, y, 0.18), new T.Vector3(0, 0, 1));
        assert.equal(edge.intersectObjects(parts)[0]?.object === parts[0], true, 'missing painted rim');
      }
    }
  }
});
