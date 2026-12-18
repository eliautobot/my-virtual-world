// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { LocalVehicleSim } from '../shared/vehicle-local.js';
import { inventory, PERSONAL_BASE, stock, order, choices, carSpec, rimsFor } from '../shared/garage.js';
import { vehicleRig, vehicleSeats } from '../shared/vehicle-specs.js';
import { roadHandling } from '../shared/vehicle-tuning.js';
import { economyModel } from './helpers/econ-model.mjs';
import { Garage } from '../server/world/garage.js';
import { createVehicles } from '../server/world/vehicles.js';
import { Nav } from '../server/sim/nav.js';
import { PlayerNav } from '../shared/playernav.js';
import { makeGrid } from '../shared/city.js';
import { customCar, foundation } from '../client/js/render/garage-car.js';
import * as T from 'three';
import { bodyKit, tools } from '../client/js/render/garage-kits.js';
import { wheelFor } from '../client/js/render/garage-wheels.js';
const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
const hash = (g) => createHash('sha256').update(g.attributes.position.array).digest('hex');
const lot = (kind, x = 0) => ({ kind, x, y: 0, z: 0, rot: 0 });
const title = (s) => ({ op: 'buy', model: s.model, version: 0, total: s.price });
const parts = (s, b, version = 1, owned = []) => ({
  op: 'fit',
  model: s.model,
  version,
  build: b,
  total: order(s, b, owned).total,
});

test('Private fleet: no services, buses or vans, no combustion parts for the EV, no cross-fit', () => {
  assert.equal(inventory.length, 18);
  for (const name of ['van', 'bus', 'cybercab', 'robovan', '__proto__']) assert.equal(carSpec(name), undefined);
  const ev = carSpec('cybertruck'),
    car = carSpec('z32');
  for (const key of ['induction', 'engine', 'intake', 'exhaust', 'gearbox']) {
    assert.ok(!Object.hasOwn(choices(ev), key));
    assert.equal(order(ev, { ...stock(ev), [key]: 1 }), null);
  }
  for (const bad of [
    { rim: 66 },
    { rim: 1.1 },
    { alloy: 1 },
    { paint: '#fzzzzz' },
    { induction: 7 },
    { brakes: -1 },
    { motor: 1 },
    { wing: '1' },
  ])
    assert.equal(order(car, { ...stock(car), ...bad }), null);
});
// Raycast the actual render meshes, rather than accepting overlapping bounding
// boxes as proof of a joint. The fastener must straddle the original skin.
function contacts(s, a, k, n, g) {
  const [front, rear, rocker, deck, hood] = tools[s.model];
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
  const body = a.parts.map((p) => new T.Mesh(p.geometry, material)),
    kit = [new T.Mesh(g, material)];
  const spans = (origin, direction) => {
    const ray = new T.Raycaster(new T.Vector3(...origin), new T.Vector3(...direction));
    const skin = ray.intersectObjects(body)[0]?.distance;
    const edges = ray.intersectObjects(kit).map((p) => p.distance);
    return Math.min(...edges) < skin && skin < Math.max(...edges);
  };
  for (const j of [-1, 1]) {
    const check = (x, z, under = false) =>
      assert.ok(
        spans([j * x, under ? -1 : 4, z], [0, under ? 1 : -1, 0]),
        s.model + ' ' + k + n + ' mount ' + j * x + ',' + z
      );
    if (k === 'hood') check(n === 1 ? 0.06 : 0.26, hood[0] * 0.001);
    if (k === 'sill')
      check(rocker[0] * 0.001 - (s.truck ? 0.081 : 0.032), 0.5 * (a.wheels[0].centre[2] + a.wheels[2].centre[2]), true);
    if (k === 'wing') {
      if (n > 1 && ['pickup', 'cybertruck'].includes(s.model)) {
        for (const z of n === 2 ? [-1.32, -1.66] : [-1.32, -1.66, -2.51, -2.17]) check(0.88, z);
      } else check(deck[3] * 0.001 * [0, 0.9, 0.974, 1.049, 0.964, 0.99, 1.026][n] * (n === 1 || n === 4 ? 0.48 : 0.57), deck[1] * 0.001);
    }
    if (k === 'nose' || k === 'tail') {
      const d = k === 'nose' ? 1 : -1,
        y = (d > 0 ? front : rear)[0] * 0.001;
      for (const x of [0.2, 0.28])
        assert.ok(
          [-0.03, -0.02, -0.01, 0, 0.01].some((u) => spans([x * j, y + u, d * 4], [0, 0, -d])),
          s.model + ' ' + k + n + ' return ' + j * x
        );
    }
  }
  material.dispose();
}
for (const s of inventory) {
  test(s.model + ': mechanical fit, distinct coachwork and exact wheel envelopes', () => {
    const b = stock(s),
      { asset: a, dim } = foundation(s, b);
    const id = PERSONAL_BASE + 80 + s.slot,
      rig = vehicleRig(rigs, { id, k: s.k });
    assert.equal(dim.n, s.model);
    assert.equal(vehicleSeats({ id, k: s.k }), s.seats);
    assert.equal(roadHandling(rig, id).maxSpeed, roadHandling(rig, s.slot).maxSpeed);
    const bodies = new Set(),
      wheels = new Set();
    for (const k of ['nose', 'sill', 'tail', 'wing', 'hood'])
      for (let n = 1; n <= choices(s)[k].items.length; n++) {
        const g = bodyKit(s, { ...b, [k]: n }, a),
          { min, max } = g.boundingBox;
        assert.ok(min.y > 0.012 && max.y < dim.H + 0.49, k + ' clearance ' + min.y + ' / ' + max.y);
        assert.ok(
          max.z <= dim.L * 0.5 + 0.26 && min.z >= -dim.L * 0.5 - 0.26 && max.x < dim.W * 0.5 + 0.24,
          k + ' projection'
        );
        assert.ok(g.attributes.position.array.every(Number.isFinite));
        // A replacement mounts on the exposed deck, not the stock wing.
        const mounted = k === 'wing' ? customCar(s, { ...b, wing: n }) : null;
        const skin = mounted ? { ...a, parts: mounted.body.children.slice(0, a.parts.length) } : a;
        contacts(s, skin, k, n, g);
        mounted?.dispose();
        bodies.add(hash(g));
        g.dispose();
      }
    assert.equal(bodies.size, 30);
    for (let rim = 1; rim <= rimsFor(s).length; rim++) {
      const g = wheelFor(s, { ...b, rim }, a),
        p = g.attributes.position;
      for (let j = 0; j < p.count; j++) {
        assert.ok(Math.hypot(p.getY(j), p.getZ(j)) <= a.wheel.radius + 0.00001);
        assert.ok(
          p.getX(j) >= a.wheel.geometry.boundingBox.min.x - 0.00001 &&
            p.getX(j) <= a.wheel.geometry.boundingBox.max.x + 0.00001
        );
      }
      wheels.add(hash(g));
      g.dispose();
    }
    assert.equal(wheels.size, s.truck ? 29 : 65);
    const car = customCar(s, { ...b, wing: 3, hood: 2, nose: 3, sill: 3, tail: 3, rim: 2, glow: 1 });
    assert.equal(car.wheels.count, 4);
    assert.ok(car.body.getObjectByName('LED ground wash'));
    car.dispose();
  });
}
test('Garage: one debit per purchase, account boundaries, rollback, persistence, re-fitting', (t) => {
  const m = economyModel({ population: 60, policy: { endowment: { account: 10_000_000 } } });
  t.after(() => m.close());
  m.account(10);
  m.account(11);
  const p = { x: 0, z: 0, y: 0, ctx: -1, flags: 0 },
    v = {
      world: {
        buildings: [{ salon: 1, motor: 'dealership', module: 'dealer' }],
        worldModules: [{ ...lot('dealership'), id: 'dealer', terminal: 0 }, lot('bodyshop', 300)],
      },
      players: {
        byId: new Map([
          [10, p],
          [11, p],
        ]),
      },
    };
  const g = new Garage(v, m.econ),
    s = carSpec('cybertruck'),
    buy = title(s);
  p.ctx = 0;
  assert.throws(() => g.checkout(10, { ...buy, total: 1 }), /price/);
  assert.equal(g.checkout(10, buy).balance, 10_000_000 - s.price);
  assert.throws(() => g.checkout(10, buy), /Already/);
  assert.equal(g.view(11).cars.length, 0);
  const b = { ...stock(s), motor: 1, rim: 4, paint: '#110abc' },
    fit = parts(s, b);
  assert.throws(() => g.checkout(10, fit), /Visit/);
  p.ctx = -1;
  p.x = 300;
  assert.throws(() => g.checkout(11, fit), /not own/);
  assert.throws(() => g.checkout(10, { ...fit, build: { ...b, exhaust: 1 } }), /Invalid/);
  assert.throws(() => g.checkout(10, parts(s, { ...b, brakes: 2, wing: 3, inverter: 2, battery: 2 })));
  assert.equal(g.view(10).balance, 10_000_000 - s.price);
  const old = g.write;
  g.write = {
    run() {
      throw Error('rollback');
    },
  };
  assert.throws(() => g.checkout(10, fit), /rollback/);
  g.write = old;
  assert.equal(g.view(10).balance, 10_000_000 - s.price);
  const saved = g.checkout(10, fit);
  assert.throws(() => g.checkout(10, fit), /changed/);
  const next = new Garage(v, m.econ);
  assert.deepEqual(next.view(10).cars[0].build, b);
  next.checkout(10, parts(s, stock(s), 2));
  const refit = next.checkout(10, parts(s, b, 3, saved.cars[0].owned));
  assert.equal(refit.balance, 10_000_000 - s.price - fit.total);
  assert.ok(m.econ.health().ok);
});
test('Curbside delivery: owner drives, duplicate requests replay, parked cars are transient', async (t) => {
  const m = economyModel({ population: 60, policy: { endowment: { account: 10_000_000 } } });
  t.after(() => m.close());
  m.account(10);
  m.account(11);
  const { world } = m,
    nav = new Nav(world),
    g = makeGrid(world.grid),
    p = { id: 10, x: g.X[1] + 30, z: g.Z[1] + 12, y: 0, ctx: -1, flags: 0, ver: 1 };
  let saved,
    now = 100000;
  const players = {
    nav: new PlayerNav(world),
    byId: new Map([[10, p]]),
    canPlay: () => true,
    groundY: () => 0,
    toAccount() {},
    send(ws, msg) {
      ws.log.push(msg);
    },
  };
  const v = await createVehicles({
    world,
    worldId: m.dbs.worldId,
    players,
    routeNav: () => nav,
    store: {
      load: () => null,
      save: (_, x) => {
        saved = x;
      },
    },
    perms: { allowed: () => true },
    clock: () => ({ time: now / 1000, hour: 12, rate: 0 }),
    now: () => now,
  });
  t.after(() => v.dispose());
  for (const c of [...v.all.values()]) {
    v.removeKinematic(c);
    v.traffic.remove(c);
  }
  const garage = (v.garage = new Garage(v, m.econ)),
    s = carSpec('z32');
  const terminal = world.buildings.length;
  world.buildings.push({ salon: 1, motor: 'dealership', module: 'dealer' });
  world.worldModules = [{ ...lot('dealership'), id: 'dealer', terminal, x: p.x, z: p.z }];
  p.ctx = terminal * 64;
  garage.checkout(10, title(s));
  p.ctx = -1;
  world.buildings.pop();
  world.worldModules[0].kind = 'bodyshop';
  garage.checkout(10, parts(s, { ...stock(s), induction: 1 }));
  world.worldModules = [];
  const client = (pid) => ({ pid, P: { account: { id: pid } }, log: [], readyState: 1, send() {}, bufferedAmount: 0 });
  const a = client(10),
    b = client(11);
  function cmd(ws, op, req, id) {
    v.command(ws, { op, req, id, model: s.model });
    return ws.log.findLast((x) => x.t === 'drive_result');
  }
  const pick = cmd(a, 'deliver', 1);
  assert.ok(pick.ok, pick.why);
  assert.equal(cmd(a, 'deliver', 1).id, pick.id);
  assert.equal(garage.out.size, 1);
  const c = v.all.get(pick.id);
  Object.assign(p, { x: c.x + Math.sin(c.yaw) * 1.6, z: c.z + Math.cos(c.yaw) * 1.6 });
  players.byId.set(11, { ...p, id: 11 });
  assert.equal(cmd(b, 'enter', 1, c.id).ok, false);
  assert.equal(cmd(b, 'deliver', 2).ok, false);
  assert.ok(cmd(a, 'enter', 2, c.id).ok);
  assert.equal(v.body(c).handling.induction, 1);
  assert.equal(cmd(a, 'deliver', 3).ok, false);
  assert.equal(cmd(b, 'ride', 3, c.id).ok, true);
  v.save();
  assert.equal(saved.cars.length, 0);
  assert.ok(garage.view(10).cars.length);
});
test('Tuned physics: faster sprint, stiffer suspension and shorter braking in the shared solver', async () => {
  await RAPIER.init();
  const world = { grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 3700 }, buildings: [] };
  const id = PERSONAL_BASE + 3,
    rig = vehicleRig(rigs, { id, k: 0 });
  function run(build) {
    const sim = new LocalVehicleSim({ RAPIER, VehicleDynamics, world, rig, id });
    sim.build = build;
    const place = (v) => sim.place({ x: 0, y: 0, z: 0, vx: v, v, yaw: 0, rotation: { x: 0, y: 0, z: 0, w: 1 } });
    try {
      place(0);
      for (let i = 0; i < 170; i++) sim.advance(1 / 60, { throttle: 1 });
      const speed = sim.cur.v,
        spring = sim.dynamics.get(sim.id).handling.spring;
      place(20);
      for (let i = 0; i < 70; i++) sim.advance(1 / 60, { brake: 1 });
      return { speed, spring, braking: sim.cur.v };
    } finally {
      sim.dispose();
    }
  }
  const b = stock(carSpec('z32')),
    stockRun = run(b),
    tuned = run({ ...b, induction: 2, brakes: 2, engine: 2, exhaust: 2, suspension: 2 });
  assert.ok(tuned.speed > stockRun.speed && tuned.spring > stockRun.spring && tuned.braking < stockRun.braking);
});

test('300ZX: private wing, rocker and wheel changes replace only their own factory parts', () => {
  const spec = carSpec('z32'), build = stock(spec);
  const fleet = foundation(spec, build).asset;
  const stockIndices = fleet.parts.map((p) => p.geometry.index);
  const counts = stockIndices.map((i) => i.count);
  const make = (mods) => customCar(spec, { ...build, ...mods });
  const wing = make({ wing: 1 }), sill = make({ sill: 2 }), both = make({ wing: 3, sill: 3, rim: 7 });
  const fitted = (car) => car.body.children.slice(0, 3).map((m) => m.geometry);
  const [p, d, g] = fitted(both);
  assert.ok(p.index.count < fitted(wing)[0].index.count && p.index.count < fitted(sill)[0].index.count);
  assert.equal(p.index.count, fitted(wing)[0].index.count + fitted(sill)[0].index.count - counts[0]);
  assert.equal(d.index.count, fitted(wing)[1].index.count);
  assert.ok(d.index.count < counts[1], 'the factory lamp strip leaves with the spoiler');
  assert.equal(fitted(sill)[1].index, stockIndices[1]);
  assert.equal(g.index, stockIndices[2]);
  assert.equal(wing.wheels.geometry, fleet.wheel.geometry);
  assert.notEqual(both.wheels.geometry, fleet.wheel.geometry);
  for (const car of [wing, sill, both]) {
    for (const [i, geo] of fitted(car).entries()) {
      assert.equal(geo.attributes.position, fleet.parts[i].geometry.attributes.position);
      assert.ok(geo.index.array instanceof Uint16Array);
    }
    car.dispose();
  }
  const restored = make({});
  for (const [i, geo] of fitted(restored).entries()) {
    assert.equal(geo.index, stockIndices[i]);
    assert.equal(geo.index.count, counts[i]);
  }
  restored.dispose();
});
