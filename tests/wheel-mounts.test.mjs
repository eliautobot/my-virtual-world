// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as T from 'three';
import { inventory, rimsFor, stock } from '../shared/garage.js';
import { customCar, foundation } from '../client/js/render/garage-car.js';
import { wheelFor } from '../client/js/render/garage-wheels.js';
import { createVehicleAsset, VEHICLE_MODEL_MAP } from '../client/js/render/vehicle-assets.js';
import { decodeStudio } from '../client/js/render/mvw-studio.js';
import { composeVehicleWheelMatrix } from '../client/js/render/vehicle-effects.js';

// Inspect the geometry, not visibility from the road. The inner bead and barrel
// must be present, but there can be no second spoke plane or centre cap. Leave
// room for the recessed hub, the back of the rotor and the narrowest truck rim.
function check(name, g) {
  const { position: p, aCoachFinish: finish } = g.attributes;
  const radius = g.boundingBox.max.y, half = g.boundingBox.max.x;
  let barrel = 0, face = 0;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / half, r = Math.hypot(p.getY(i), p.getZ(i)) / radius;
    if (finish?.getX(i) === 3) assert.ok(x > 0, name + ' configurable paint only outside');
    if (x < -0.55 && r < 0.85) {
      assert.ok(r > 0.4, name + ' inner half must be open');
      barrel++;
    }
    if (x > 0.5 && r < 0.42) face++;
  }
  assert.ok(barrel > 0 && face > 0, name + ' needs a bead and an outboard hub');
}

test('Road and near-view factory packs have a single outboard hub, including fleet variants', () => {
  for (const n in VEHICLE_MODEL_MAP) check(n, createVehicleAsset({ n }).wheel.geometry);
  for (const n of 'compact sedan taxi regent apex aero veloce suv pickup ridgeback monarch van bus'.split(' ')) {
    const file = new URL('../client/assets/vehicles/mvw-' + n + '-v2.bin', import.meta.url);
    const pack = decodeStudio(gunzipSync(readFileSync(file)));
    check('studio ' + n, pack[3]);
    pack.forEach((g) => g.dispose());
  }
});

test('All road and truck rim designs have one decorative face', () => {
  for (const truck of [false, true]) {
    const s = inventory.find((s) => !!s.truck === truck);
    const b = stock(s), a = foundation(s, b).asset;
    for (const [i, [name]] of rimsFor(s).entries()) {
      const g = wheelFor(s, { ...b, rim: i + 1 }, a);
      check(name, g);
      g.dispose();
    }
  }
});

test('Shop and driving mounts face out on all axles; tread rolls together, calipers do not spin', () => {
  const pose = new T.Matrix4().makeRotationFromEuler(new T.Euler(-0.09, 1.2, 0.15)).setPosition(-7, 3, 9);
  const m = new T.Matrix4(), mounted = m.clone(), brake = m.clone();
  const axis = (matrix) => new T.Vector3().setFromMatrixColumn(matrix, 0);
  for (const s of inventory) {
    for (const rim of [0, 1, rimsFor(s).length]) {
      const car = customCar(s, { ...stock(s), rim });
      for (const [i, { centre }] of car.asset.wheels.entries()) {
        const sign = Math.sign(centre[0]);
        car.wheels.getMatrixAt(i, mounted);
        assert.ok(axis(mounted).x * sign > 0.99999, s.model + ' showroom');
        const steer = centre[2] > 0 ? -0.39 : 0;
        const fixed = pose.clone().multiply(new T.Matrix4().makeRotationY(steer));
        const outward = axis(fixed).multiplyScalar(sign);
        for (const spin of [0, Math.PI / 2, -1.85, 4.25]) {
          composeVehicleWheelMatrix(pose, centre, spin, m, steer, centre[1] - 0.03);
          car.setWheel(i, m, spin);
          car.wheels.getMatrixAt(i, mounted);
          assert.ok(Math.abs(mounted.determinant() - 1) < 1e-5);
          assert.ok(axis(mounted).distanceTo(outward) < 1e-5);
          const up = new T.Vector3(0, sign, 0).transformDirection(mounted);
          const expected = new T.Vector3(0, Math.cos(spin), Math.sin(spin)).transformDirection(fixed);
          assert.ok(up.distanceTo(expected) < 1e-5, s.model + ' common roll direction');
          if (!car.calipers) continue;
          car.calipers.getMatrixAt(i, brake);
          assert.ok(axis(brake).distanceTo(outward) < 1e-5);
          assert.ok(new T.Vector3(0, sign, 0).transformDirection(brake)
            .distanceTo(new T.Vector3(0, 1, 0).transformDirection(fixed)) < 1e-5);
        }
      }
      car.dispose();
    }
  }
});
