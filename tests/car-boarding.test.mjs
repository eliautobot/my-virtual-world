// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { sportsModels, extraModels, pickupModel, carModelIndex, residentModelIndex } from '../client/js/render/car-variants.js';
import * as T from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_KINDS } from '../shared/vehicle-specs.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { accessPath, accessPose, requestDoor } from '../client/js/render/car-boarding.js';

for (const kind of [...VEHICLE_KINDS, ...extraModels].filter((k) => k.seats === 4 || k.n === 'cybertruck' || sportsModels.includes(k))) {
  test(kind.n + ': independent hinged skins, windows and trim; no per-car mesh or cross-instance leakage', () => {
    const a = createVehicleAsset(kind);
    for (const part of a.parts) {
      const instance = new T.InstancedMesh(part.geometry, part.material.clone(), 2);
      a.motion.bind(instance);
      assert.equal(instance.geometry.attributes.position, part.geometry.attributes.position);
      assert.ok(instance.customDepthMaterial);
      a.motion.write(instance, 0, [0, 1, 0, 0.5], 0.2, 2);
      a.motion.write(instance, 1, null, 0, 1);
      const { iOpen, aJoint } = instance.geometry.attributes;
      assert.deepEqual([...iOpen.array], [0, 255, 0, 128, 0, 0, 0, 0]);
      const doors = sportsModels.includes(kind) ? 2 : 4;
      for (let j = 1; j <= 4; j++) assert.equal(aJoint.array.includes(j), j <= doors);
      const index = instance.geometry.index;
      assert.equal(index, part.geometry.index);
      const joint = i => aJoint.getX(index.getX(i));
      for (let i = 0; i < index.count; i += 3) {
        assert.equal(joint(i), joint(i + 1));
        assert.equal(joint(i), joint(i + 2));
      }
    }
  });
  test(kind.n + ': each side and row opens before crossing, closes once seated, and reverses to the original point', () => {
    const a = createVehicleAsset(kind);
    for (const seat of a.seats)
      for (const sign of [-1, 1]) {
        const point = { x: 1.6 * sign, y: 0, z: 0 },
          fit = { x: seat.x, y: 0, z: seat.back + 0.14 };
        const route = accessPath(seat, point, kind.L / 2);
        let opened = false;
        for (let i = 0; i <= 200; i++) {
          const q = accessPose(route, (route.duration * i) / 200, seat, fit);
          if (q.walk != null) assert.ok(Math.abs(q.x) > kind.W / 2 || Math.abs(q.z) > kind.L / 2);
          if (q.open > 0.99) opened = true;
          if (Math.abs(q.x - (seat.side * kind.W) / 2) < 0.12 && q.walk == null) assert.ok(q.open > 0.99 && q.sit > 0.99);
          if (i === 0 || i === 200) {
            const target = i ? fit : point;
            assert.ok(Math.hypot(q.x - target.x, q.y - target.y, q.z - target.z) < 1e-6);
            assert.equal(q.open, 0);
            assert.equal(q.sit, i ? 1 : 0);
          }
        }
        assert.ok(opened);
      }
  });
}

test('Coupes share sedan slots, crew cabs share SUV slots, independent of paint or ownership', () => {
  for (const k of VEHICLE_KINDS.keys()) {
    for (let id = 8700; id < 8720; id++) {
      const expected = k === 2 ? [2, 8, 8, 2, 9, 10, 10, 9, 2, 8, 12, 12, 9, 10, 10, 9][id % 16] : k || [0, 6, 7, 11, 0][id % 5];
      assert.equal(carModelIndex({ k, id }), expected);
      assert.equal(carModelIndex({ k, id, driver: 21, col: 0xffffff }), expected);
    }
  }
});

test('both sparse traffic streams include all five utility bodies', () => {
  for (const parity of [0, 1]) {
    const vehicles = Array.from({ length: 8 }, (_, i) => carModelIndex({ k: 2, id: 2 * i + parity }));
    assert.deepEqual(new Set(vehicles), new Set([2, 8, 9, 10, 12]));
  }
});

test('long-bed pickup keeps four places and the same ID split in resident and shared traffic', () => {
  const { seats } = VEHICLE_KINDS[2];
  assert.deepEqual(pickupModel, { n: 'pickup', L: 5.7, W: 2.1, H: 1.9, seats });
  for (const seat of createVehicleAsset(pickupModel).seats) {
    assert.equal(seat.carHalfLength, pickupModel.L / 2);
    assert.equal(seat.carHalfWidth, pickupModel.W / 2);
    const { path } = accessPath(seat, { x: -1.55 * seat.side, y: 0, z: -1.7 }, seat.carHalfLength);
    assert.ok(path[1].z < -3.2 && path[2].z < -3.2);
    assert.ok(Math.abs(path.at(-1).x) > 1.35);
  }
  const traffic = [...VEHICLE_KINDS, ...extraModels];
  const residents = [...VEHICLE_KINDS.slice(0, 3), ...extraModels];
  const seen = new Set();
  for (let id = 0; id < 40; id++) {
    const k = id % 5;
    const asset = residents[residentModelIndex(id)];
    if (k === 2) {
      assert.equal(asset, traffic[carModelIndex({ k, id })]);
      seen.add(asset.n);
    } else if (id % 10 === 5) assert.equal(asset.n, 'z32');
    else assert.equal(asset, residents[k]);
  }
  assert.deepEqual(seen, new Set(['pickup', 'suv', 'ridgeback', 'monarch', 'cybertruck']));
});

test('2+2s: both rows use the same opening on their own side and cannot close it on each other', () => {
  for (const k of sportsModels.filter(k => k.seats === 4)) {
    const { seats } = createVehicleAsset(k);
    for (const order of [[0, 1, 2, 3], [3, 2, 1, 0]]) {
      const doors = [0, 0, 0, 0];
      for (const i of order) requestDoor(doors, seats[i], i, [0.2, 0.9, 0.8, 0.4][i]);
      assert.deepEqual(doors, [0.8, 0.9, 0, 0]);
    }
    for (const seat of seats.slice(2)) {
      const at = accessPath(seat, { x: seat.side * 1.6, y: 0, z: -1 }, k.L / 2).path.at(-1);
      assert.ok(at.z > seat.back + 0.25 && at.z < seats[0].back - 0.25, 'approach between rows');
    }
  }
});
