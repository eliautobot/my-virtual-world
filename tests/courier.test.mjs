// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { CargoDoors } from '../client/js/render/cargo-doors.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { VEHICLE_KINDS, vehicleRig } from '../shared/vehicle-specs.js';
import { accessPath, accessPose } from '../client/js/render/car-boarding.js';
const model = VEHICLE_KINDS[3],
  van = createVehicleAsset(model);
const body = van.parts.map((p) => new T.Mesh(p.geometry, p.material));
const shell = (x, y, z, dx, dy, dz) => new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz)).intersectObjects(body);
test('Courier: two front doors, two rear leaves, one sliding door; no joints shared by triangles', () => {
  assert.equal(van.seats.length, 2);
  const all = new Set();
  for (const { geometry } of van.parts) {
    const { aJoint, position } = geometry.attributes;
    const joint = (i) => aJoint.getX(geometry.index.getX(i));
    for (let i = 0; i < geometry.index.count; i += 3) {
      all.add(joint(i));
      assert.equal(joint(i), joint(i + 1));
      assert.equal(joint(i), joint(i + 2));
    }
    for (let j = 0; j < position.count; j++) {
      const n = aJoint.getX(j);
      // The fixed quarter glass must not stick up past the raked windscreen.
      if (geometry === van.parts[2].geometry && position.getY(j) > 1.918) assert.ok(position.getZ(j) < 1.465);
      if (n === 1 || n === 2) assert.ok(position.getZ(j) < van.motion.hinges.y + 0.012);
      if (n === 3 || n === 4) assert.ok(position.getZ(j) < -2.47);
      if (n === 9) assert.ok(position.getX(j) < -0.74);
    }
  }
  for (const id of [1, 2, 3, 4, 9]) assert.ok(all.has(id));
  for (const seat of van.seats) {
    assert.ok(seat.carDoor && seat.row === 0 && !seat.coupe);
    const y = shell(seat.x, seat.top, seat.front + 0.129, 0, -1, 0)[0].point.y;
    assert.ok(Math.abs(y - seat.floor) < 0.002);
    const route = accessPath(seat, { x: -1.52 * seat.side, y: 0, z: 0 }, model.L / 2, van.motion.hinges);
    assert.ok(route.path[1].z > 3);
    const fit = { x: seat.x, y: 0.35, z: seat.back + 0.14 };
    const end = accessPose(route, route.duration, seat, fit);
    assert.ok(end.open === 0 && Math.abs(end.x - fit.x) < 0.001);
  }
});
test('Courier: actual deck, bulkhead, roof lining and clear driver instruments', () => {
  for (const x of [-0.476, 0, 0.476])
    for (let z = -2.444; z < 0.22; z += 0.089) {
      const deck = shell(x, 1.13, z, 0, -1, 0)[0];
      assert.ok(deck && Math.abs(deck.point.y - 0.536) < 0.003, 'clear central load floor');
      const top = shell(x, 1.13, z, 0, 1, 0)[0];
      assert.ok(top && top.point.y > 2.019);
    }
  assert.ok(Math.abs(shell(0.43, 0.92, -1, 0, 0, 1)[0].point.z - 0.278) < 0.03);
  const c = van.cockpit,
    o = new T.Vector3(...c.eye);
  assert.deepEqual(
    c.panels.map((p) => p.type),
    ['cluster', 'courier']
  );
  for (const { x, y, z } of c.panels)
    for (const dx of [-0.09, 0, 0.09]) {
      const v = new T.Vector3(x + dx, y, z).sub(o),
        d = v.length();
      assert.equal(new T.Raycaster(o, v.normalize(), 0, d).intersectObjects(body).length, 0);
    }
});
test('Courier: passenger boarding and cargo channels are independent, parked only and bounded', () => {
  const doors = new CargoDoors(),
    car = { id: 877, k: 3, driver: 0, v: 0, mode: 2 };
  const pose = new T.Matrix4().makeRotationY(1.06).setPosition(14, 3, -16);
  const foot = (x, z) => new T.Vector3(x, 0, z).applyMatrix4(pose);
  const app = {
    player: Object.assign(foot(0, -3.94), { active: true, ctx: -1 }),
    driving: { id: null },
    remote: { byPid: new Map([[4, { ctx: -1, extra: foot(-1.6, -0.48) }]]) },
  };
  const front = [0.7, 0.1, 0, 0];
  function read(t) {
    doors.begin(t);
    return doors.sample(app, car, pose, front);
  }
  let current = read(0);
  for (let t = 50; t <= 1200; t += 50) current = read(t);
  assert.deepEqual(current, [0.7, 0.1, 1, 1]);
  assert.deepEqual(front, [0.7, 0.1, 0, 0]);
  car.driver = 42;
  car.mode = 1;
  for (let t = 1250; t <= 2100; t += 50) current = read(t);
  assert.deepEqual(current, front);
  car.driver = 0;
  car.mode = 0;
  assert.equal(read(2200), front);
  car.mode = 2;
  car.v = 1;
  assert.equal(read(2300), front);
  car.v = 0;
  app.player.active = false;
  for (let t = 2400; t <= 3500; t += 50) current = read(t);
  assert.deepEqual(current, [0.7, 0.1, 0, 1]);
  doors.begin(4800);
  assert.equal(doors.active.size, 0);
});
test('Courier: road wheels coincide with the physics contact patch and keep the network kind', () => {
  const r = vehicleRig(VEHICLE_KINDS, { k: 3, id: 8712 });
  assert.equal(r.type, 'van');
  assert.equal(r.halfLength, 2.7);
  assert.deepEqual(
    van.wheels.map((w) => w.centre),
    r.centres
  );
  assert.equal(van.wheel.radius, r.wheelRadius);
  assert.equal(r.wheels[0].x - r.wheels[2].x, 3.29);
  assert.equal(vehicleRig([], { k: 3, id: 8712 }), undefined);
  assert.equal(van.far.index.count / 3, 528);
});
