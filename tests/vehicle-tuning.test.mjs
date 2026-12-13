// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Use the central crossing of a wide, flat road: a zero-block island has no ground plane.
// Model selection and actual 60 Hz controller measurements on an empty level road.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { LocalVehicleSim, LOCAL_STEP } from '../shared/vehicle-local.js';
import { vehicleRig } from '../shared/vehicle-specs.js';
import { roadHandling } from '../shared/vehicle-tuning.js';
import { carModelIndex } from '../client/js/render/car-variants.js';

const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
const world = { grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 3700 }, buildings: [] };
// Network kind, ID and corresponding near-model slot. The three coupes
// share the sedan wire kind; the utility vehicles also share a wire kind.
const models = {
  Meridian: [0, 900, 0],
  Apex: [0, 901, 6],
  Veloce: [0, 902, 7],
  Z32: [0, 903, 11],
  Pico: [1, 903, 1],
  Atlas: [2, 904, 2],
  Summit: [2, 905, 8],
  Ridgeback: [2, 8703, 9],
  Monarch: [2, 8702, 10],
  Courier: [3, 906, 3],
  Regent: [4, 907, 4],
  Transit: [5, 908, 5],
};
await RAPIER.init();

function withCar(name, run) {
  const [k, id, slot] = models[name];
  const rig = vehicleRig(rigs, { k, id });
  const sim = new LocalVehicleSim({ RAPIER, VehicleDynamics, world, rig, id });
  const place = (vx = 0, y = 0) => sim.place({ x: 0, y, z: 0, vx, v: vx, yaw: 0, rotation: { x: 0, y: 0, z: 0, w: 1 } }, rig, id);
  try {
    assert.equal(carModelIndex({ k, id }), slot);
    place();
    assert.equal(sim.dynamics.get(sim.id).handling, roadHandling(rig, id));
    return run(sim, place);
  } finally {
    sim.dispose();
  }
}

for (const name of Object.keys(models)) {
  test(name + ': parked height survives entry, sleep, wake-up and re-entry', () =>
    withCar(name, (sim, place) => {
      for (const input of [{}, { brake: 1 }]) {
        assert.equal(sim.cur.wheels.length, 4);
        for (const w of sim.cur.wheels) assert.ok(Math.abs(w.suspensionLength - 0.06) < 1e-6);
        for (let i = 0; i < 200; i++) {
          sim.advance(LOCAL_STEP, input);
          assert.ok(Math.abs(sim.cur.y) < 0.003, 'no initial jump');
          assert.ok(sim.cur.wheels.every((w) => w.contact));
        }
        assert.ok(Math.abs(sim.cur.y) < 0.0005);
        assert.ok(sim.cur.wheels.every((w) => Math.abs(w.suspensionLength - 0.06) < 0.0005));
        assert.ok(Math.abs(sim.cur.vy) < 0.001, 'do not extrapolate a rising car for other viewers');
        for (let i = 0; i < 30; i++) {
          sim.advance(LOCAL_STEP, { throttle: 1 });
          assert.ok(Math.abs(sim.cur.y) < 0.006, 'no stored spring impulse at launch');
        }
        assert.ok(sim.cur.v > 1);
        const [front, , rear] = sim.cur.wheels;
        assert.ok(front.suspensionLength > rear.suspensionLength, 'suspension still responds to weight transfer');
        sim.clearCar();
        place();
      }
    })
  );
}

function run(name, legacy = false) {
  return withCar(name, (sim, place) => {
    sim.legacyHost = legacy;
    place();
    const out = {};
    for (let n = 1; n <= 1440; n++) {
      sim.advance(LOCAL_STEP, { throttle: 1 });
      if (!out.t100 && sim.cur.v >= 100 / 3.6) out.t100 = n * LOCAL_STEP;
      if (legacy) assert.ok(Math.hypot(sim.cur.vx, sim.cur.vy, sim.cur.vz) < 46.5);
    }
    out.speed = sim.cur.v * 3.6;
    place(100 / 3.6);
    for (let i = 0; i < 360 && sim.cur.v > 0.1; i++) sim.advance(LOCAL_STEP, { brake: 1 });
    assert.ok(Math.abs(sim.cur.v) < 0.1);
    out.stop = sim.cur.x;
    place(14);
    for (let i = 0; i < 60; i++) {
      sim.advance(LOCAL_STEP, { steer: 1 });
      assert.ok(sim.cur.wheels.every((w) => w.contact));
    }
    out.turn = sim.cur.yaw;
    return out;
  });
}
test('sports models accelerate, turn and brake harder than the sedan; Veloce has the higher top speed', () => {
  const sedan = run('Meridian'),
    apex = run('Apex'),
    veloce = run('Veloce');
  assert.ok(sedan.speed > 117 && sedan.speed < 122);
  assert.ok(apex.speed > 165 && veloce.speed > apex.speed + 8);
  for (const car of [apex, veloce]) {
    assert.ok(car.t100 < 3.15 && car.t100 < sedan.t100 - 1);
    assert.ok(car.turn > sedan.turn * 1.16);
    assert.ok(car.stop < 33 && car.stop < sedan.stop - 4);
  }
  assert.ok(apex.turn > veloce.turn && veloce.t100 < apex.t100);
});

test('300ZX: road pace between the sedan and the Apex, stronger brakes than the sedan', () => {
  const sedan = run('Meridian'), z = run('Z32'), apex = run('Apex');
  assert.ok(sedan.t100 > z.t100 && z.t100 > apex.t100);
  assert.ok(sedan.speed < z.speed && z.speed < apex.speed);
  assert.ok(z.stop < sedan.stop && z.turn > sedan.turn);
});

test('rolling update stays inside the prior sedan envelope while keeping improved handling', () => {
  const z = run('Z32', true), apex = run('Apex', true),
    veloce = run('Veloce', true);
  assert.ok(z.speed > 125 && apex.speed > z.speed && veloce.speed > apex.speed);
  assert.ok(apex.turn > 1 && veloce.turn > 1);
});

test('city, passenger and cargo models have distinct power and steering response', () => {
  const H = Object.fromEntries(
    Object.entries(models).map(([name, [k, id]]) => [name, roadHandling(vehicleRig(rigs, { k, id }), id)])
  );
  assert.equal(new Set(Object.values(H)).size, 12);
  assert.ok(H.Pico.steerRate > H.Meridian.steerRate && H.Regent.steerRate < H.Meridian.steerRate);
  assert.ok(H.Summit.acceleration < H.Atlas.acceleration && H.Courier.acceleration < H.Summit.acceleration);
  assert.ok(H.Transit.acceleration < H.Courier.acceleration && H.Transit.steerRate < H.Courier.steerRate);
});

for (const name of ['Apex', 'Veloce', 'Z32']) {
  test(name + ': steering eases at speed, re-centres and keeps all tires planted', () =>
    withCar(name, (sim, place) => {
      for (const steer of [1, -1]) {
        place(45);
        for (let n = 0; n < 120; n++) {
          sim.advance(LOCAL_STEP, { steer: n < 60 ? steer : 0 });
          assert.ok(sim.cur.wheels.every((w) => w.contact));
          assert.ok(Math.abs(sim.cur.steering) < 0.05);
        }
        assert.ok(sim.cur.yaw * steer > 0.2 && sim.cur.yaw * steer < 0.45);
        assert.ok(Math.abs(sim.cur.steering) < 1e-6);
      }
    })
  );
  test(name + ': pressing reverse slows forward motion with the service brakes', () =>
    withCar(name, (sim, place) => {
      place(100 / 3.6);
      for (let i = 0; i < 240 && sim.cur.v > 1; i++) sim.advance(LOCAL_STEP, { throttle: -1 });
      assert.ok(sim.cur.v <= 1 && sim.cur.x < 36);
    })
  );
  test(name + ': extra braking requires actual tire contact', () =>
    withCar(name, (sim, place) => {
      place(20, 4);
      for (let i = 0; i < 15; i++) sim.advance(LOCAL_STEP, { brake: 1 });
      assert.ok(sim.cur.wheels.every((w) => !w.contact));
      assert.ok(sim.cur.v > 19.6 && sim.cur.vy < -2);
    })
  );
}
