// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import { VEHICLE_KINDS } from '../shared/vehicle-specs.js';
import { extraModels } from '../client/js/render/car-variants.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { accessPath, accessPose, exitPath, ACCESS_SECONDS } from '../client/js/render/car-boarding.js';

const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);

for (const kind of [...VEHICLE_KINDS, ...extraModels]) {
  const car = createVehicleAsset(kind);
  if (!car.motion) continue;
  test(kind.n + ': every exit finishes at the on-foot position, heading and pose without a one-frame turn', () => {
    for (const seat of car.seats) {
      const fit = { x: seat.x, y: 0, z: seat.back + .14 };
      const side = seat.side * (kind.W / 2 + .8);
      for (const [x, z, yaw] of [[side, 0, 0], [-side, 0, 0], [side, -1.35, 3.12], [0, kind.L / 2 + .8, -3.12]]) {
        const target = { x, y: .09, z };
        const path = accessPath(seat, target, kind.L / 2, car.motion.hinges);
        const exit = exitPath(path, seat, yaw);
        assert.ok(exit.duration <= 5);
        // Changing the ground path must not change a frame of the door swing.
        for (const t of [0, .24, .5, .73, 1]) {
          const a = accessPose(path, path.approach + t * ACCESS_SECONDS, seat, fit);
          const b = accessPose(exit, exit.approach + t * ACCESS_SECONDS, seat, fit);
          assert.ok(distance(a, b) + turn(a.yaw, b.yaw) + Math.abs(a.open - b.open) < 1e-6);
        }
        let previous = accessPose(exit, exit.duration, seat, fit);
        for (let i = 1; i <= Math.ceil(exit.duration * 60); i++) {
          const q = accessPose(exit, Math.max(0, exit.duration - i / 60), seat, fit);
          assert.ok(turn(previous.yaw, q.yaw) < .24);
          assert.ok(distance(previous, q) < .1);
          if (q.walk != null) {
            assert.equal(q.open, 0);
            assert.ok(Math.abs(q.x) > kind.W / 2 || Math.abs(q.z) > kind.L / 2);
          }
          previous = q;
        }
        const last = accessPose(exit, 1 / 60, seat, fit);
        assert.ok(distance(last, target) < .003 && turn(last.yaw, yaw) < .012);
        assert.ok(distance(previous, target) < 1e-6 && turn(previous.yaw, yaw) < 1e-6);
        assert.equal(previous.finish, 1);
        assert.equal(previous.follow, 1);
      }
    }
  });
}

test('a short retreat is a planted step, not an about-face followed by a turn back to idle', () => {
  const car = createVehicleAsset(VEHICLE_KINDS.find(k => k.n === 'sedan'));
  for (const seat of car.seats.slice(0, 2)) {
    const goal = { x: seat.side * 1.71, y: 0, z: 0 };
    const path = accessPath(seat, goal, 2.25, car.motion.hinges);
    const exit = exitPath(path, seat, 2 * Math.PI);
    let rotation = 0, previous = accessPose(exit, exit.approach, seat, {});
    for (let i = 1; i <= 100; i++) {
      const q = accessPose(exit, exit.approach * (1 - i / 100), seat, {});
      assert.ok(q.step != null && q.step >= (previous.step || 0));
      assert.ok(!q.jog && q.finish >= (previous.finish || 0));
      rotation += turn(previous.yaw, q.yaw);
      previous = q;
    }
    assert.ok(rotation < Math.PI / 2);
    assert.equal(previous.step, 1);
  }
});
