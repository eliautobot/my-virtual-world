// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { inventory, stock } from '../shared/garage.js';
import { SERVICE_BASE } from '../shared/robotaxi.js';
import { vehicleRig } from '../shared/vehicle-specs.js';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { LocalVehicleSim, LOCAL_STEP as dt } from '../shared/vehicle-local.js';
import {
  createDrive,
  advanceDrive,
  wheelDemand,
  driveModel,
  motors,
  cruiseRev,
} from '../client/js/player/powertrain.js';

const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
const world = { grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 4200 }, buildings: [] };
const road = [...inventory, { k: 3, slot: 55, model: 'van' }, { k: 5, slot: 59, model: 'bus' }];
const gas = Object.freeze({ throttle: 1, brake: 0, steer: 0, handbrake: false });
await RAPIER.init();

function run(spec, build) {
  const { k, model } = spec,
    id = 8720 + spec.slot;
  assert.equal(driveModel({ k, id }), model);
  const sim = new LocalVehicleSim({ RAPIER, VehicleDynamics, world, rig: vehicleRig(rigs, { k, id }), id });
  sim.build = build;
  const d = createDrive(model, build);
  const changes = [];
  let speed = 0,
    cut = 0;
  try {
    sim.place({ x: 0, y: 0, z: 0, v: 0, vx: 0, yaw: 0, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    for (let i = 0; i < 900; i++) {
      const prev = d.gear;
      advanceDrive(d, sim.cur.v, gas, dt);
      const cmd = wheelDemand(d, gas);
      assert.ok(cmd.throttle > 0 && cmd.throttle <= 1);
      assert.ok(d.rpm >= d.m.idle - 0.001 && d.rpm <= d.limit);
      if (d.gear !== prev) {
        assert.equal(d.gear, prev + 1);
        assert.ok(i * dt - (changes.at(-1)?.time || 0) >= 0.82);
        changes.push({ time: i * dt, v: sim.cur.v, rpm: d.rpm });
      }
      if (d.cut > 0.9) {
        assert.ok(cmd.throttle < 0.35);
        cut++;
      }
      if (d.changes && d.gear === 2 && !d.shift && !changes[0].after) changes[0].after = d.rpm;
      sim.advance(dt, cmd);
      if (i === 240) speed = sim.cur.v;
    }
    assert.equal(d.gear, d.speeds.length);
    if (!d.m.ev) {
      assert.ok(changes[0].rpm > d.limit * 0.81);
      assert.ok(changes[0].after < changes[0].rpm * 0.91);
      assert.ok(cut >= changes.length * 3);
    } else assert.equal(cut, 0);
    return { speed, changes };
  } finally {
    sim.dispose();
  }
}
for (const spec of road) {
  test('Loaded acceleration, spacing and last ratio: ' + spec.model, () => {
    const normal = run(spec, spec.price ? stock(spec) : undefined);
    if (!spec.ev) {
      assert.ok(normal.changes[0].v > (spec.k === 5 ? 7 : 10));
      assert.ok(normal.changes[0].time > 1.3);
    }
    if (spec.price) {
      const tune = spec.ev
        ? { motor: 2, battery: 2, inverter: 2 }
        : { engine: 2, exhaust: 3, intake: 2, induction: 2, gearbox: 2 };
      const fast = run(spec, { ...stock(spec), ...tune, map: 2, light: 2, bias: 1 });
      assert.ok(fast.speed > normal.speed);
    }
  });
}
test('No phantom shifts on heavy braking, spawn at speed, reverse or a stopped burnout', () => {
  const d = createDrive('gtr');
  advanceDrive(d, 33, gas, dt);
  assert.equal(d.gear, 3);
  assert.equal(d.changes, 0);
  advanceDrive(d, 0, gas, dt);
  for (const input of [
    { ...gas, brake: 1 },
    { ...gas, handbrake: true },
    { ...gas, throttle: -1 },
  ]) {
    for (let i = 0; i < 200; i++) {
      advanceDrive(d, input.throttle < 0 ? -i / 24 : 0, input, dt);
      assert.equal(wheelDemand(d, input), input);
    }
    if (input.throttle > 0) assert.ok(d.rpm > d.limit * 0.95 && d.limiting);
    assert.equal(d.gear, 1);
    assert.equal(d.changes, 0);
  }
  advanceDrive(d, 35, gas, 1);
  for (let i = 0; i < 110; i++) advanceDrive(d, 35 - i * 0.19, { brake: 1 }, dt);
  assert.ok(d.gear < 4 && d.direction < 0);
});
test('Passenger lift near the next shift does not trigger a false third gear', () => {
  const d = createDrive('gtr');
  for (let i = 0; i < 205; i++) advanceDrive(d, Math.min(24, i * 0.174), null, dt);
  assert.equal(d.gear, 2);
  for (let i = 0; i < 60; i++) advanceDrive(d, 24 - 0.15 * i, null, dt);
  assert.equal(d.changes, 1);
});
test('Light pedal shifts earlier, holds with jitter, then rev matches a kickdown', () => {
  const d = createDrive('z32');
  for (let i = 0; i < 180; i++) advanceDrive(d, Math.min(13.5, i * 0.13), { throttle: 0.2 }, dt);
  assert.equal(d.gear, 2);
  for (let i = 0; i < 160; i++) advanceDrive(d, 12.38 + Math.sin(i) * 0.22, { throttle: 0.2 }, dt);
  assert.equal(d.changes, 1);
  for (let i = 0; i < 12; i++) advanceDrive(d, 11, gas, dt);
  assert.equal(d.gear, 1);
  assert.ok(d.load > 0.5 && d.rpm > d.from);
});
test('Final drive, cam, map and box have separate effects; preview and muted tach stay bounded', () => {
  for (const spec of inventory.filter((s) => !s.ev)) {
    const normal = createDrive(spec.model),
      quick = createDrive(spec.model, { gearbox: 2, engine: 2, map: 2 });
    assert.ok(quick.duration < normal.duration && quick.duration >= 0.22);
    assert.ok(quick.response < normal.response && quick.limit > normal.limit);
    assert.ok(createDrive(spec.model, { bias: 1 }).speeds[0] < normal.speeds[0]);
    assert.ok(createDrive(spec.model, { bias: 2 }).speeds[0] > normal.speeds[0]);
    for (let i = -9; i < 120; i++) assert.ok(cruiseRev(spec.model, i) > 0 && cruiseRev(spec.model, i) <= 1);
  }
});
test('The two service variants and pickup remain electric, without combustion shifts', () => {
  const names = [driveModel({ id: SERVICE_BASE, k: 4 }), driveModel({ id: SERVICE_BASE + 1, k: 4 }), 'cybertruck'];
  assert.deepEqual(names, ['cybercab', 'robovan', 'cybertruck']);
  for (const model of names) {
    assert.ok(motors[model].ev);
    const d = createDrive(model);
    for (let i = 0; i < 500; i++) {
      advanceDrive(d, i / 10, gas, dt);
      assert.equal(d.changes, 0);
      assert.equal(wheelDemand(d, gas), gas);
    }
  }
});
