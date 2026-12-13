// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import { generateWorld } from '../server/world/generate.js';
import { Nav } from '../server/sim/nav.js';
import { makeGrid } from '../shared/city.js';
import { SERVICES } from '../shared/robotaxi.js';
import { arcLengths, carAt, driveS, driveTimetable, pathAt, timedDrive, withTaxiTurns } from '../shared/car-route.js';

const world = generateWorld({ seed: 'taxi', nx: 5, nz: 5, population: 0 });
const nav = new Nav(world), g = makeGrid(world.grid);
const delta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const deg = Math.PI / 180;

for (const model of SERVICES) {
  for (const [name, d] of [['right', 1], ['left', -1], ['U', 0]]) {
    test(model.name + ': smooth ' + name + ' turn on both the timed and booked paths', () => {
      const A = { bx: g.X[1] + 30, bz: g.Z[2] + 12 };
      const B = d ? { bx: g.X[2] - d * 12, bz: g.Z[2] + d * 36 } : { bx: g.X[1] + 20, bz: g.Z[2] - 12 };
      const path = nav.carRoute(A, B, { fixedPickup: true });
      const T = driveTimetable(path, 200, { plans: path.plans, carLen: model.L });
      const taxi = timedDrive({ pts: path.pts, ...T, taxi: model.n });
      const booked = withTaxiTurns(path);
      let prev = carAt(taxi, T.t0), total = 0, peak = 0;
      for (let j = 1; j <= (T.t1 - T.t0) * 60 + 1; j++) {
        const p = carAt(taxi, T.t0 + j / 60);
        assert.ok(p.s >= prev.s && dist(p, prev) < 0.25);
        const step = delta(p.yaw, prev.yaw);
        total += step;
        peak = Math.max(peak, Math.abs(step));
        prev = p;
      }
      assert.ok(d ? Math.abs(total + d * Math.PI / 2) < 0.2 : Math.abs(total) > 2.8, 'actually turned');
      assert.ok(peak < 1.35 * deg, 'no heading jump at 60 Hz');
      assert.ok(dist(prev, pathAt(path, path.len)) < 1e-7, 'exact destination');
      // Check the tangent at the joins, not just a favourable choice of frame times.
      for (const s of path.S.slice(1, -1)) {
        const a = pathAt(booked, s - 1e-5), b = pathAt(booked, s + 1e-5);
        assert.ok(Math.abs(delta(a.yaw, b.yaw)) < 1e-4);
        assert.ok(Math.abs(delta(a.yaw, Math.atan2(b.x - a.x, b.z - a.z))) < 1e-4);
        assert.ok(dist(a, pathAt(path, s)) < 0.4, 'stays close to the lane');
      }
    });
  }
}

test('waits, exact final stop, angle wrap and deterministic replay', () => {
  const record = { taxi: 'robovan', pts: [0, 20, 0.3, 10, 0, 0], ks: [0, 8, 8, 19.97, 20], ts: [0, 3, 8, 12, 12] };
  const D = timedDrive(record), sample = carAt(D, 3);
  for (const t of [3, 3.25, 7.99, 8]) assert.deepEqual(carAt(D, t), sample);
  assert.ok(Math.abs(driveS(D, 3 - 1e-5) - 8) < 1e-8);
  assert.ok(Math.abs(driveS(D, 8 + 1e-5) - 8) < 1e-8);
  assert.ok(dist(carAt(D, 12 - 1e-5), carAt(D, 12)) < 1e-8);
  const end = carAt(D, 13);
  assert.ok(Math.hypot(end.x, end.z) < 1e-8);
  assert.ok(Math.abs(delta(sample.yaw, end.yaw)) < 5 * deg);
  assert.deepEqual(carAt(D, 3), sample);
  for (const hz of [30, 60, 120]) {
    let p = carAt(D, 0);
    for (let frame = 1; frame <= 12 * hz; frame++) {
      const q = carAt(D, frame / hz);
      assert.ok(Math.abs(delta(q.yaw, p.yaw)) < deg && q.s >= p.s);
      p = q;
    }
    assert.deepEqual(p, end);
  }
  assert.deepEqual(record.ks, [0, 8, 8, 19.97, 20]);
  const car = timedDrive({ ...record, taxi: null });
  assert.deepEqual(car, { pts: record.pts, ks: record.ks, ts: record.ts, S: arcLengths(record.pts) });
});

test('a halted booked taxi keeps the actual pickup pose, then joins its lane without a snap', () => {
  const pts = [0, 0, 4, -0.7, 30, -1.5], route = { pts, S: arcLengths(pts) };
  const wait = { x: 0.04, z: -0.03, yaw: 0 };
  const path = withTaxiTurns(route, wait);
  const start = pathAt(path, 0);
  assert.ok(dist(start, wait) < 1e-9 && Math.abs(start.yaw - Math.PI / 2) < 1e-9);
  assert.ok(dist(pathAt(path, 0.001), wait) < 0.0011);
  assert.ok(dist(pathAt(path, 15), pathAt(route, 15)) < 1e-9);
});
