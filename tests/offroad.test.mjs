// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Test the rolling chassis and automatic transfer against identical geometry, not a target speed multiplier.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { LocalVehicleSim, LOCAL_STEP } from '../shared/vehicle-local.js';
import { vehicleRig, utilityModel } from '../shared/vehicle-specs.js';
import { roadHandling } from '../shared/vehicle-tuning.js';
import { RoadSurfaces, wheelResistance } from '../shared/vehicle-surface.js';
import { powerAfter } from '../shared/vehicle-power.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';

await RAPIER.init();
const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
const world = { grid: { nx: 0, nz: 0, bw: 50, bd: 50, road: 3700 }, buildings: [] };
const mud = Object.freeze({ kind: 'mud', roll: 0.42, drag: 0.021, grip: 0.62 });
const asphalt = Object.freeze({ kind: 'road', roll: 0, drag: 0, grip: 1 });

for (const [name, id, base, diameter, clearance] of [
  ['ridgeback', 8703, 3.008, 0.89, 0.328],
  ['monarch', 8702, 2.89, 0.832, 0.276],
]) {
  test(name + ': both ID variants share the rendered tire patches, raised hull and a distant spare', () => {
    const model = utilityModel(id),
      asset = createVehicleAsset(model);
    assert.equal(model.n, name);
    assert.ok(asset.triangles < 23000 && asset.far.index.count / 3 < 500);
    assert.ok(asset.far.boundingBox.min.z < -model.L / 2 + 0.04);
    const rig = vehicleRig(rigs, { k: 2, id });
    assert.equal(rig, vehicleRig(rigs, { k: 2, id: name === 'ridgeback' ? 4 : 5 }));
    assert.equal(rig.kind, name);
    assert.equal(rig.wheelRadius * 2, diameter);
    assert.ok(Math.abs(rig.wheels[0].x - rig.wheels[2].x - base) < 1e-6);
    const low = Math.min(...rig.hull.filter((_, i) => i % 3 === 1)) + rig.rootLift;
    assert.ok(Math.abs(low - clearance) < 1e-6);
    for (const [i, w] of asset.wheels.entries()) {
      const [x, y, z] = w.centre;
      assert.ok(Math.abs(y - diameter / 2) < 1e-6);
      assert.ok(Math.abs(z - rig.wheels[i].x) < 1e-6 && Math.abs(x + rig.wheels[i].z) < 1e-6);
    }
  });
}

const handling = roadHandling(vehicleRig(rigs, { k: 2, id: 8703 }), 8703);
function transfer({ controls = {}, contact = [1, 1, 1, 1], throttle = 1, steering = 0, load = 9000 } = {}) {
  const pushes = [];
  const v = {
    handling,
    controls,
    speed: 1,
    throttle,
    yaw: 0,
    steering,
    mass: 1400,
    body: { applyImpulseAtPoint: (f, p) => pushes.push({ i: p.index, ...f }) },
    controller: {
      wheelIsInContact: (i) => contact[i],
      wheelContactPoint: (index) => ({ index }),
      wheelContactNormal: () => ({ x: -0.6, y: 0.8, z: 0 }),
      wheelSuspensionForce: () => load,
    },
  };
  powerAfter({ vehicles: [v] }, LOCAL_STEP);
  return pushes;
}

test('on a slope the two front patches pull along the steering plane, never into the ground', () => {
  const f = transfer({ steering: 0.25 });
  assert.deepEqual(
    f.map((p) => p.i),
    [0, 1]
  );
  assert.ok(f.every((p) => p.x > 0 && p.z < 0 && Math.abs(0.8 * p.y - 0.6 * p.x) < 1e-9));
  assert.ok(transfer({ load: 1 }).reduce((s, p) => s + p.x, 0) < 0.1);
});

test('unloaded front tire hands off to the same side; no extra thrust in the air, on brakes, or on the handbrake', () => {
  assert.deepEqual(
    transfer({ contact: [0, 1, 1, 1] }).map((p) => p.i),
    [2, 1]
  );
  assert.deepEqual(transfer({ contact: [0, 0, 0, 0] }), []);
  assert.deepEqual(transfer({ controls: { brake: 1 } }), []);
  assert.deepEqual(transfer({ controls: { handbrake: true } }), []);
  assert.deepEqual(transfer({ throttle: 0 }), []);
  assert.deepEqual(transfer({ throttle: -1 }), []);
});

test('mixed contacts: soften loose soil only; brush, crops, water and ice retain their penalties', () => {
  const surfaces = new RoadSurfaces(world, world.grid);
  for (const other of ['brush', 'crop', 'water', 'ice']) {
    const patch = Object.freeze({ ...mud, kind: other });
    surfaces.at = (x) => (x < 0 ? mud : patch);
    const v = {
      handling,
      mass: 1000,
      body: { linvel: () => ({ x: 4, z: 0 }), applyImpulse: () => {} },
      controller: {
        wheelIsInContact: () => true,
        wheelContactPoint: (i) => ({ x: i % 2 ? 1 : -1, y: 0, z: 0 }),
        wheelContactNormal: () => ({ y: 1 }),
      },
    };
    wheelResistance(v, surfaces, LOCAL_STEP);
    assert.ok(v.contacts[0].grip > mud.grip && v.contacts[0].grip < 1);
    assert.equal(v.contacts[1].grip, patch.grip);
    assert.equal(v.contacts[2].value, mud);
    assert.equal(v.contacts[3].value, patch);
  }
});

function drive(id, ground, grade = 0) {
  const rig = vehicleRig(rigs, { k: 2, id });
  const sim = new LocalVehicleSim({ RAPIER, VehicleDynamics, world, rig, id });
  try {
    sim.surfaces.at = () => ground;
    const a = Math.atan(grade),
      rotation = { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) };
    // A wide planar ramp, clear of the default road. Identical pose and full throttle from rest.
    const slab = sim.physics.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(0.5 * Math.sin(a), 100 - 0.5 * Math.cos(a), 0)
        .setRotation(rotation)
    );
    sim.physics.createCollider(RAPIER.ColliderDesc.cuboid(250, 0.5, 24), slab);
    sim.place({ x: 0, y: 100, z: 0, vx: 0, v: 0, yaw: 0, rotation });
    for (let i = 0; i < (grade ? 360 : 600); i++) sim.advance(LOCAL_STEP, { throttle: 1 });
    assert.ok(sim.cur.wheels.every((w) => w.contact));
    assert.ok(Math.abs(sim.cur.y - 100 - sim.cur.x * grade) < 0.08);
    return grade ? sim.cur.y - 100 : sim.cur.v;
  } finally {
    sim.dispose();
  }
}

test('40% muddy grade from rest: both climb farther than the Atlas; Ridgeback is the trail specialist', () => {
  const [atlas, trail, grand] = [904, 8703, 8702].map((id) => drive(id, mud, 0.4));
  assert.ok(trail > grand && grand > 1.3 * atlas && atlas > 0);
});
test('Monarch has the stronger highway tune, both still bog down in mud', () => {
  const [atlas, trail, grand] = [904, 8703, 8702].map((id) => drive(id, mud));
  const [dryTrail, dryGrand] = [8703, 8702].map((id) => drive(id, asphalt));
  assert.ok(trail > grand && grand > 1.25 * atlas);
  assert.ok(dryGrand > dryTrail && dryTrail > 1.4 * trail);
});
