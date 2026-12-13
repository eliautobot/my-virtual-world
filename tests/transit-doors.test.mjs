// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { TransitDoors } from '../client/js/render/transit-doors.js';

const pose = new Matrix4().makeRotationY(1.23).setPosition(43, 2, -70);
const at = (z, x = -1.8, y = 0) => new Vector3(x, y, z).applyMatrix4(pose);

function parked() {
  const doors = new TransitDoors();
  const app = {
    player: { active: true, ctx: -1, ...at(3.559) },
    driving: { id: 0 },
    remote: { byPid: new Map() },
    net: { vseats: new Map() },
  };
  const bus = { id: 13, v: 0, mode: 2 };
  let now = 0;
  function tick(n = 1, dt = 100) {
    let result;
    for (let i = 0; i < n; i++) {
      doors.begin((now += dt));
      result = doors.sample(app, bus, pose);
    }
    return result;
  }
  return { doors, app, bus, tick };
}

test('City Transit: proximity follows the two rotated curbside openings only', () => {
  const { doors, app, tick } = parked();
  assert.equal(doors.zone(pose, at(3.559)), 1);
  assert.equal(doors.zone(pose, at(0)), 2);
  for (const p of [at(3.559, 1.8), at(2), at(0, -3), at(0, -1.8, 1)]) assert.equal(doors.zone(pose, p), 0);
  const remote = { ctx: -1, extra: at(0), gone: true };
  app.remote.byPid.set(2, remote);
  assert.deepEqual(tick(9), [1, 0, 0, 0]);
  remote.gone = false;
  assert.deepEqual(tick(8), [1, 1, 0, 0]);
  app.player.active = false;
  remote.driving = 13;
  assert.deepEqual(tick(10), [1, 1, 0, 0]);
  assert.deepEqual(tick(10), [0, 0, 0, 0]);
});

test('City Transit: driver and passenger changes operate different doors', () => {
  const { app, bus, tick } = parked();
  app.player.active = false;
  assert.deepEqual(tick(2), [0, 0, 0, 0]);
  app.driving.id = bus.id;
  assert.deepEqual(tick(7), [1, 0, 0, 0]);
  bus.driver = 42;
  app.driving.id = 0;
  tick(15);
  app.net.vseats.set(bus.id, [{ kind: 'player', id: 3, seat: 1 }]);
  assert.deepEqual(tick(7), [0, 1, 0, 0]);
  tick(15);
  bus.driver = 0;
  app.net.vseats.delete(bus.id);
  assert.deepEqual(tick(7), [1, 1, 0, 0]);
});

test('City Transit: no open doors in motion or stale poses after returning to view', () => {
  const { bus, tick, doors } = parked();
  assert.deepEqual(tick(9), [1, 0, 0, 0]);
  assert.deepEqual(tick(1, 1500), [0, 0, 0, 0]);
  for (const v of [-.2, .2]) {
    bus.v = 0;
    assert.deepEqual(tick(9), [1, 0, 0, 0]);
    bus.v = v;
    assert.equal(tick(), null);
    assert.equal(doors.active.size, 0);
  }
  bus.v = 0;
  bus.mode = 0;
  assert.equal(tick(), null);
});
