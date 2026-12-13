// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { VEHICLE_KINDS } from '../shared/vehicle-specs.js';
import { extraModels } from '../client/js/render/car-variants.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';

// Centre of the upper cabin, in the final asset's coordinates (including
// chassis lift). Each window contains the pad, stem and entire mirror.
const windows = [
  // model, bottom, rear, front
  ['sedan', 1.147, 0.1, 0.38],
  ['compact', 1.19, 0.21, 0.41],
  ['suv', 1.405, 0.25, 0.49],
  ['van', 1.755, 1.13, 1.34],
  ['taxi', 1.09, 0.21, 0.4],
  ['pickup', 1.581, 0.72, 0.94],
  ['cybertruck', 1.55, 0.79, 0.96],
];

for (const [name, bottom, rear, front] of windows) {
  test(name + ': rearview mirror stays behind the windscreen and roof edge', () => {
    const model = [...VEHICLE_KINDS, ...extraModels].find((k) => k.n === name);
    const [paint, trim, glass] = createVehicleAsset(model).parts;
    const shell = [glass, paint].map((p) => new T.Mesh(p.geometry, new T.MeshBasicMaterial({ side: T.DoubleSide })));
    const pos = trim.geometry.attributes.position;
    const indices = trim.geometry.index.array;
    const samples = new Set();
    for (let i = 0; i < indices.length; i += 3) {
      const face = indices.subarray(i, i + 3);
      if (!face.every((j) => pos.getY(j) > bottom && pos.getZ(j) > rear && pos.getZ(j) < front && Math.abs(pos.getX(j)) < 0.18)) continue;
      // Include the narrow bracket and the full-width casing faces. Exclude
      // the windscreen seal, which is split at x=0 into left and right strips.
      const xs = Array.from(face, (j) => pos.getX(j));
      if (xs.every((x) => Math.abs(x) < 0.035) || (Math.min(...xs) < -0.05 && Math.max(...xs) > 0.05)) {
        for (const j of face) samples.add(j);
      }
    }
    const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
    let nearest = Infinity;
    let width = 0;
    for (const i of samples) {
      const x = pos.getX(i);
      ray.ray.origin.set(x, 2.6, pos.getZ(i));
      const [hit] = ray.intersectObjects(shell);
      assert.ok(hit, 'no glass or painted header above the mirror');
      nearest = Math.min(nearest, hit.point.y - pos.getY(i));
      width = Math.max(width, Math.abs(x));
    }
    assert.ok(width > 0.09, 'missing mirror casing');
    assert.ok(nearest > 0.001 && nearest < 0.004, 'mount clearance: ' + (nearest * 1000).toFixed(2) + ' mm');
  });
}
