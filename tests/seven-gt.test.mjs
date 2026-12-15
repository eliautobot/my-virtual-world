// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import * as T from 'three';
import { gtFleet } from '../shared/gt-fleet.js';
import { carSpec, inventory, PERSONAL_BASE, stock, order } from '../shared/garage.js';
import { dealerStock } from '../shared/showroom.js';
import { vehicleRig, vehicleSeats, sedanModel } from '../shared/vehicle-specs.js';
import { roadHandling } from '../shared/vehicle-tuning.js';
import { carModelIndex, extraModels } from '../client/js/render/car-variants.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { decodeZ32Cabin, gtSpeedAngle, Z32Cabin } from '../client/js/render/z32-cockpit.js';
import { customCar } from '../client/js/render/garage-car.js';
import { economyModel } from './helpers/econ-model.mjs';
import { Garage } from '../server/world/garage.js';

const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
const read = (n) => fs.readFileSync(new URL('../client/assets/vehicles/gt-' + n + '-v1.bin', import.meta.url));
test('Both sparse streams include all new coupes without reassigning any garage title', () => {
  assert.equal(gtFleet.length, 7);
  assert.equal(inventory.length, 18);
  assert.equal(new Set(inventory.map(m => `${m.k}:${m.slot}`)).size, inventory.length);
  for (const m of inventory) {
    const c = { k: m.k, id: PERSONAL_BASE + 80 * 323 + m.slot };
    assert.equal(vehicleSeats(c), m.seats);
    if (c.k === 0) assert.equal(sedanModel(String(c.id)), m.model);
  }
  for (const side of [0, 1]) {
    const names = new Set(Array.from({ length: 40 }, (_, i) => sedanModel(i * 2 + side)));
    for (const m of gtFleet) assert.ok(names.has(m.n));
  }
});
test('Physical sales rows preserve door-side clearance and the open driving aisle', () => {
  for (const a of dealerStock)
    for (const b of dealerStock) {
      if (a === b) continue;
      const dim = (p) => {
        const s = carSpec(p.model);
        return vehicleRig(rigs, { k: s.k, id: s.slot });
      };
      const A = dim(a),
        B = dim(b);
      if (a.s === b.s) assert.ok(Math.abs(a.f - b.f) - A.halfWidth - B.halfWidth > 0.8, a.model + ' vs ' + b.model);
      else assert.ok(Math.abs(a.s - b.s) - A.halfLength - B.halfLength > 9);
    }
});
for (const m of gtFleet) {
  const n = m.n;
  test(n + ': both hosts use the studio wheel centres and handling', () => {
    const a = createVehicleAsset(m);
    for (const id of [m.slot, m.slot + 81, PERSONAL_BASE + 80 + m.slot]) {
      const c = { k: 0, id },
        r = vehicleRig(rigs, c);
      assert.equal(r.kind, n);
      assert.equal(extraModels[carModelIndex(c) - 6], m);
      assert.equal(r.halfLength, m.L / 2);
      assert.equal(vehicleSeats(c), 2);
      assert.deepEqual(
        a.wheels.map((w) => w.centre),
        r.centres
      );
      assert.equal(roadHandling(r, String(id)), roadHandling(r, m.slot));
    }
  });
  test(n + ': independent title purchase, kit, saved re-fit and actual charge', (t) => {
    const e = economyModel({ population: 48, policy: { endowment: { account: 50_000_000 } } });
    t.after(() => e.close());
    e.account(10);
    const s = carSpec(n),
      p = { x: 0, y: 0, z: 0, ctx: -1, flags: 0 };
    const v = {
      world: {
        buildings: [{ salon: 1, motor: 'dealership', module: 'dealer' }],
        worldModules: [
          { ...p, id: 'dealer', terminal: 0, rot: 0, kind: 'dealership' },
          { ...p, x: 300, rot: 0, kind: 'bodyshop' },
        ],
      },
      players: { byId: new Map([[10, p]]) },
    };
    const g = new Garage(v, e.econ);
    p.ctx = 0;
    const initial = g.view(10).balance;
    const bought = g.checkout(10, { op: 'buy', model: n, version: 0, total: s.price });
    assert.equal(bought.balance, initial - s.price);
    p.ctx = -1;
    p.x = 300;
    const build = { ...stock(s), rim: 2, wing: 1 },
      total = order(s, build).total;
    const request = { op: 'fit', model: n, version: 1, total, build };
    if (bought.balance >= total) {
      assert.equal(g.checkout(10, request).balance, bought.balance - total);
      assert.deepEqual(new Garage(v, e.econ).view(10).cars[0].build, build);
    } else {
      assert.throws(() => g.checkout(10, request));
      assert.deepEqual(g.view(10).cars[0].build, stock(s));
    }
  });
  test(n + ': close cockpit has physical controls, a clear view and working dials', () => {
    const bytes = read(n),
      mesh = decodeZ32Cabin(bytes),
      a = createVehicleAsset(m),
      c = a.cockpit;
    assert.ok(bytes.length < 1024 * 1024);
    assert.ok(mesh.index.count / 3 < 150000);
    assert.ok(!mesh.getAttribute('uv'));
    const jo = mesh.getAttribute('aFinish'),
      count = new Map();
    for (const i of mesh.index.array) {
      const j = jo.getX(i);
      count.set(j, (count.get(j) || 0) + 1);
    }
    for (const j of [1, 2, 5]) assert.ok(count.get(j) > 240);
    assert.equal(count.get(7), 36);
    assert.equal(count.get(6) || 0, n === 'f8' ? 0 : 36);
    const [sx, sy, sz] = c.gt.speed.origin;
    const eye = new T.Vector3(...c.eye),
      ray = new T.Raycaster(eye, new T.Vector3(...c.aim).sub(eye).normalize());
    const car = new T.Mesh(mesh, new T.MeshBasicMaterial({ side: T.DoubleSide }));
    assert.equal(ray.intersectObject(car).length, 0);
    const { speed } = c.gt;
    assert.ok(Math.hypot(sx - c.eye[0], sy - c.eye[1], sz - c.eye[2]) < 1.1);
    const us = ['nsx', 'rx7', 'gtr'].includes(n);
    assert.equal(speed.unit, us ? 'mph' : 'km/h');
    for (const sign of [-1, 1])
      for (const fraction of [0, 0.125, 0.25, 0.5, 0.9, 1, 1.1]) {
        const v = sign * speed.max * fraction * (us ? 0.44704 : 1 / 3.6);
        assert.ok(Math.abs(gtSpeedAngle(speed, v) - speed.arc * Math.min(1, fraction)) < 1e-6);
      }
    mesh.dispose();
    car.material.dispose();
  });
}
test('Fast selector changes never fit a previous cockpit in the next car', async (t) => {
  const scene = new T.Scene(),
    cab = new Z32Cabin(scene, { value: 0 }),
    requests = new Map();
  t.mock.method(globalThis, 'fetch', (url) => new Promise((resolve) => requests.set(url, resolve)));
  const cars = ['nsx', 'gtr'].map((n) => customCar(carSpec(n), stock(carSpec(n))));
  cab.preview(cars[0]);
  const old = cab.loading;
  cab.preview(cars[1]);
  requests.get('/assets/vehicles/gt-gtr-v1.bin')(new Response(read('gtr')));
  await cab.loading;
  cab.preview(cars[1]);
  requests.get('/assets/vehicles/gt-nsx-v1.bin')(new Response(read('nsx')));
  await old;
  assert.equal(scene.children.length, 1);
  assert.ok(cab.mesh.geometry.userData.components.some(([name]) => name.includes('gated DCT')));
  assert.equal(cars[0].detail.geometry.attributes.iTrim.getY(0), 0);
  assert.equal(cars[1].detail.geometry.attributes.iTrim.getY(0), 4);
  cab.dispose();
  cars.forEach((c) => c.dispose());
  assert.equal(scene.children.length, 0);
});
