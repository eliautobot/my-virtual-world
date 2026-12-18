// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { LocalVehicleSim } from '../shared/vehicle-local.js';
import { vehicleChaseCamera } from '../shared/vehicle-camera.js';
import { vehicleRig } from '../shared/vehicle-specs.js';
import { moduleBoxes, WORLD_KINDS } from '../shared/world-modules.js';
import { toFrame, toWorldAt } from '../shared/airport-layout.js';
import { inventory, PERSONAL_BASE, carSpec, stock, order } from '../shared/garage.js';
import {
  BAY,
  collection,
  bayPosition,
  brakeForBay,
  bayPressure,
  serviceBay,
  finishFields,
} from '../shared/workshop.js';
import { economyModel } from './helpers/econ-model.mjs';
import { Garage } from '../server/world/garage.js';
import { PF_OBSERVING } from '../shared/playerproto.js';

const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
const rigOf = (s) => vehicleRig(rigs, { id: PERSONAL_BASE + s.slot, k: s.k });
const moduleAt = (kind, rot = 0) => ({ id: 1, kind, rot, x: 0, y: 0, z: 0, terminal: 0 });
const pose = (m, x = BAY.s, z = BAY.f) => ({ ...toWorldAt(m, x, z), y: m.y, yaw: m.rot + Math.PI, v: 0 });
for (const kind of ['bodyshop', 'mechanic']) {
  test(kind + ' · lane and delivery clearance at eight rotations for every showroom model', () => {
    assert.ok(WORLD_KINDS[kind]);
    for (let j = 0; j < 8; j++) {
      const m = { ...moduleAt(kind, (j * Math.PI) / 4), x: 803.68, y: 22.73, z: -204.91 };
      const boxes = moduleBoxes({ worldModules: [m] });
      assert.ok(boxes.some((b) => b.id === 'lift'));
      assert.ok(boxes.some((b) => b.id === 'service-cart'));
      assert.equal(
        boxes.some((b) => b.id === 'showroom'),
        false
      );
      for (const s of inventory) {
        const rig = rigOf(s);
        const pt = pose(m);
        assert.equal(bayPosition(m, pt, rig)?.ready, true, s.model);
        assert.ok(rig.height < BAY.height);
        for (const b of boxes) {
          const c = toFrame(m, b.x, b.z);
          if (c.s + b.hw < -27 || c.s - b.hw > 17) continue;
          assert.ok(Math.abs(c.f - BAY.f) - b.hd > rig.halfWidth + 1.45, s.model + ' / ' + b.id);
        }
        for (const c of collection) assert.ok(!bayPosition(m, pose(m, c.s, c.f), rig)?.ready);
      }
    }
  });
}
test('Pad rejects unsafe or out-of-service positions and ignores other venues', () => {
  const m = moduleAt('bodyshop', 0.23),
    c = pose(m),
    rig = rigOf(carSpec('cybertruck'));
  const ready = (c) => !!bayPosition(m, c, rig)?.ready;
  for (const patch of [
    { x: NaN },
    { yaw: Infinity },
    { vx: 3 },
    { vy: 0.54 },
    { vz: 0.6 },
    { v: -1 },
    { rotation: { x: 0.42, z: 0.1 } },
    { y: 1.01 },
    { yaw: c.yaw + 0.52 },
    pose(m, -5.8),
    pose(m, -8, BAY.f + 1.6),
  ]) {
    assert.ok(!ready({ ...c, ...patch }));
  }
  assert.ok(ready({ ...c, yaw: m.rot }));
  assert.equal(serviceBay({ worldModules: [m], buildings: [{ gone: true }] }, c, rig), undefined);
  assert.equal(bayPosition({ ...m, kind: 'dealership' }, c, rig), null);
  const approach = { ...pose(m, -3), v: 10 };
  const pad = { ...bayPosition(m, approach, rig), c: approach };
  assert.ok(brakeForBay(pad));
  assert.equal(brakeForBay({ ...pad, across: 3 }), false);
  assert.equal(brakeForBay({ ...pad, c: { ...approach, v: -6 } }), false);
  assert.equal(brakeForBay({ ...pad, c: { ...approach, yaw: m.rot } }), false);
});

test('Drive in from 01, brake, hold on the pad and drive out the far shutter with the real road solver', async () => {
  await RAPIER.init();
  const m = moduleAt('bodyshop');
  const world = { grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 3700 }, buildings: [], worldModules: [m] };
  for (const s of inventory) {
    const rig = rigOf(s),
      id = PERSONAL_BASE + s.slot;
    const sim = new LocalVehicleSim({ RAPIER, VehicleDynamics, world, rig, id });
    try {
      for (const b of [
        stock(s),
        { ...stock(s), brakes: 2, tires: 1, suspension: 1, ...(s.ev ? { motor: 2 } : { engine: 2 }) },
      ]) {
        sim.build = b;
        sim.place({ ...pose(m, collection[0].s), rotation: { x: 0, y: 1, z: 0, w: 0 }, vx: 0, vy: 0, vz: 0 });
        let brake = false,
          hold = 0;
        for (let i = 0; i < 220 && hold < 14; i++) {
          const c = sim.cur,
            p = bayPosition(m, c, rig);
          const wasBraking = brake;
          brake = p && brakeForBay({ ...p, c }, brake) ? bayPressure({ ...p, c }) : 0;
          assert.ok(!wasBraking || brake, s.model + ' released the brakes prematurely');
          hold = p?.ready ? hold + 1 : 0;
          sim.advance(1 / 30, brake ? { brake } : { throttle: 1 });
        }
        assert.ok(hold === 14, s.model + ' missed pad s=' + sim.cur.x + ' v=' + sim.cur.v);
        assert.ok(Math.abs(sim.cur.z - BAY.f) < 0.25);
        for (let i = 0; i < 180 && sim.cur.x > -21; i++) sim.advance(1 / 30, { throttle: 1 });
        assert.ok(sim.cur.x < -20, s.model + ' blocked on exit');
      }
    } finally {
      sim.dispose();
    }
  }
});

function shop(t, kind = 'bodyshop', model = 'z32') {
  const data = economyModel({ population: 60, policy: { endowment: { account: 10_000_000 } } });
  t.after(() => data.close());
  data.account(10);
  data.account(11);
  const m = moduleAt('dealership');
  const p = { id: 10, x: 0, y: 0, z: 0, ctx: -1, flags: 0 };
  const s = carSpec(model),
    driver = { pid: 10 },
    rider = { pid: 11 };
  let now = 10000;
  const v = {
    world: { buildings: [{ salon: 1, motor: 'dealership', module: m.id }], worldModules: [m] },
    now: () => now,
    players: {
      byId: new Map([
        [10, p],
        [11, { ...p, id: 11 }],
      ]),
      canPlay: (ws) => ws === driver,
      send: (ws, msg) => {
        ws.last = msg;
      },
    },
    all: new Map(),
    rig: () => rigOf(s),
    refits: [],
    refitDriver(c) {
      this.refits.push(c.id);
    },
  };
  const g = new Garage(v, data.econ);
  p.ctx = 0;
  g.checkout(10, { op: 'buy', model, total: s.price, version: 0 });
  p.ctx = -1;
  m.kind = kind;
  const c = {
    ...pose(m),
    id: PERSONAL_BASE + s.slot,
    driver: 10,
    personal: 10,
    owner: driver,
    model,
    build: stock(s),
    riders: new Map([[11, rider]]),
  };
  g.out.set(10, c);
  v.all.set(c.id, c);
  p.vehicleId = c.id;
  v.players.byId.get(11).vehicleId = c.id;
  const fit = (extra) => {
    const title = g.view(10).cars[0],
      build = { ...title.build, ...extra };
    return {
      op: 'fit',
      vehicleId: c.id,
      model,
      version: title.version,
      build,
      total: order(s, build, title.owned)?.total,
    };
  };
  const repair = { op: 'repair', vehicleId: c.id, model, total: 0 };
  return {
    g,
    data,
    v,
    p,
    m,
    c,
    s,
    fit,
    driver,
    rider,
    repair,
    advance: () => {
      now += 5001;
    },
  };
}
test('In-seat checkout requires a current delivery, title holder, live driver socket and stationary car', (t) => {
  const { g, v, p, c, m, fit, repair } = shop(t);
  const initial = g.view(10);
  const request = fit({ nose: 1 });
  for (const bad of [
    { vehicleId: c.id + 1 },
    { model: 'compact' },
    { vehicleId: undefined },
    { version: 2 },
    { total: 0 },
    { op: 'other' },
    { stockId: 1 },
    { op: 'buy' },
  ])
    assert.throws(() => g.checkout(10, { ...request, ...bad }));
  for (const op of [request, repair]) {
    assert.throws(() => g.checkout(11, op), /owner/);
    for (const [obj, key, val] of [
      [c, 'personal', 11],
      [c, 'owner', null],
      [c, 'owner', { pid: 10 }],
      [c, 'driver', 11],
      [p, 'ctx', 0],
      [p, 'flags', PF_OBSERVING],
      [p, 'vehicleId', 1],
      [m, 'kind', 'dealership'],
      [c, 'z', 12],
      [c, 'yaw', 1.57],
      [c, 'vy', 1],
      [c, 'v', 2],
    ]) {
      const old = obj[key];
      obj[key] = val;
      assert.throws(() => g.checkout(10, op));
      obj[key] = old;
    }
    v.all.delete(c.id);
    assert.throws(() => g.checkout(10, op));
    v.all.set(c.id, c);
  }
  assert.equal(c.repair, undefined);
  assert.deepEqual(v.refits, []);
  assert.deepEqual(g.view(10), initial);
});
test('In-place fit charges once, retains seats and ID, persists and broadcasts only the public build', (t) => {
  const { g, data, v, c, m, fit, driver, rider } = shop(t);
  const before = g.view(10),
    req = fit({ paint: '#cc4212', caliper: 3, caliperPaint: 17, caliperHex: '#03bdcc', nose: 1, rim: 5, glow: 1, induction: 1, suspension: 1 });
  const after = g.checkout(10, req);
  assert.ok(req.total > 0);
  assert.equal(after.balance, before.balance - req.total);
  assert.throws(() => g.checkout(10, req), /changed/);
  assert.deepEqual(c.build, req.build);
  assert.deepEqual(v.refits, [c.id]);
  assert.equal(c.riders.get(11), rider);
  assert.equal(c.owner, driver);
  assert.equal(v.all.get(c.id), c);
  assert.equal(c.x, BAY.s);
  assert.equal(c.z, BAY.f);
  assert.deepEqual(new Garage(v, data.econ).view(10).cars, after.cars);
  for (const ws of [driver, rider]) {
    g.stream(ws);
    assert.equal(ws.last.driveIn, true);
    assert.deepEqual(ws.last.cars, [
      { forSale: false, repair: 0, id: c.id, model: c.model, build: req.build, mine: ws === driver },
    ]);
  }
  m.kind = 'mechanic';
  const free = fit({ nose: 0 });
  assert.equal(free.total, 0);
  assert.throws(() => g.checkout(10, free), /Body Shop/);
  m.kind = 'bodyshop';
  g.checkout(10, free);
  assert.equal(g.checkout(10, fit({ nose: 1 })).balance, after.balance);
  assert.ok(data.econ.health().ok);
});
test('Mechanic accepts wheels and compatible EV tuning, rejects body edits and engine components', (t) => {
  const { g, fit, v, c } = shop(t, 'mechanic', 'cybertruck');
  for (const k of finishFields) {
    const cosmetic = k === 'trim' ? { nose: 1, trim: 1 } : { [k]: k === 'paint' ? '#0088ff' : 1 };
    assert.throws(() => g.checkout(10, fit(cosmetic)), /Body Shop/);
  }
  const req = fit({ brakes: 1, motor: 1, rim: 2 });
  assert.throws(() => g.checkout(10, { ...req, build: { ...req.build, induction: 1 } }), /Invalid/);
  const saved = g.checkout(10, req);
  assert.deepEqual(c.build, saved.cars[0].build);
  assert.deepEqual(v.refits, [c.id]);
});
test('Dent removal is free, rate-limited and replicated without touching titles or physics', (t) => {
  const { g, v, c, repair, rider, advance } = shop(t, 'mechanic');
  const initial = g.view(10);
  for (const bad of [{ vehicleId: undefined }, { total: 1 }, { stockId: 1 }]) {
    assert.throws(() => g.checkout(10, { ...repair, ...bad }));
  }
  for (const n of [1, 2]) {
    assert.deepEqual(g.checkout(10, repair), initial);
    g.stream(rider);
    assert.equal(rider.last.cars[0].repair, n);
    assert.equal(c.repair, n);
    assert.throws(() => g.checkout(10, repair), /just finished/);
    advance();
  }
  assert.deepEqual(v.refits, []);
});

test('Road view sees through the portals but not the ceiling or tool walls', () => {
  const m = moduleAt('mechanic', 0.78);
  const c = { ...pose(m), id: PERSONAL_BASE + 3, k: 0 };
  const world = { buildings: [], worldModules: [m] };
  const view = (opts) => vehicleChaseCamera(c, 2.2, world, opts);
  assert.deepEqual(view(null), vehicleChaseCamera(c, 2.2, { buildings: [] }));
  for (const yaw of [Math.PI / 2, -Math.PI / 2]) assert.ok(view({ yaw, zoom: 1.8 }).dist < 4.9);
  assert.ok(view({ pitch: 1.15, zoom: 2.1 }).dist < 4.5);
});
