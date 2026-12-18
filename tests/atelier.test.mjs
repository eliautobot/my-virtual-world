// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { inventory, stock, choices, order, roadRims, trailRims } from '../shared/garage.js';
import { changes } from '../shared/garage-tuning.js';
import { partList } from '../shared/parts.js';
import { vehicleRig } from '../shared/vehicle-specs.js';
import { VehicleDynamics } from '../shared/driving-classic/vehicle-dynamics.mjs';
import { LocalVehicleSim, LOCAL_STEP as dt } from '../shared/vehicle-local.js';
import { createDrive, advanceDrive, wheelDemand } from '../client/js/player/powertrain.js';
import { wheelFaces } from '../client/js/render/atelier-wheels.js';
import { wheelFor } from '../client/js/render/garage-wheels.js';
import { foundation } from '../client/js/render/garage-car.js';
import { makePart } from '../client/js/render/part-models.js';
const rigs = JSON.parse(fs.readFileSync(new URL('../shared/vehicle-rigs.json', import.meta.url))).rigs;
const world = { grid: { nx: 2, nz: 2, bw: 50, bd: 50, road: 4200 }, buildings: [] };
const gas = Object.freeze({ throttle: 1, brake: 0, steer: 0, handbrake: false });
await RAPIER.init();

test('Atelier: wheel streams match the two append-only catalogues', () => {
  const names = [...roadRims.slice(20), ...trailRims.slice(10)].map(([name]) => name);
  assert.equal(new Set(names).size, 64);
  assert.deepEqual(Object.keys(wheelFaces).sort(), names.sort());
});
for (const spec of inventory) {
  const b = stock(spec),
    opts = choices(spec);
  test(spec.model + ': complete menu, distinct performance settings and valid endpoints', () => {
    const max = { ...b };
    const visual = ['finish', 'nose', 'tail', 'sill', 'wing', 'hood', 'trim', 'rim', 'alloy', 'glow', 'caliperPaint'];
    const counts = { caliperPaint: 17, alloy: 16, glow: 16, trim: 12, rim: spec.truck ? 29 : 65 };
    for (const [key, { items }] of Object.entries(opts)) {
      assert.equal(items.length, counts[key] || 6, key);
      assert.equal(new Set(items).size, items.length);
      assert.equal(order(spec, { ...b, rim: 1, nose: 1, [key]: items.length + 1 }), null);
      max[key] = items.length;
      if (!visual.includes(key)) {
        const effects = new Set();
        for (let i = 0; i <= items.length; i++) {
          const tune = changes({ ...b, [key]: i });
          assert.ok(Object.values(tune).every(Number.isFinite));
          effects.add(JSON.stringify({ ...tune, induction: 0 }));
        }
        assert.equal(effects.size, items.length + 1, key);
      }
    }
    const receipt = order(spec, max);
    assert.equal(receipt.lines.length, Object.keys(opts).length);
    assert.equal(order(spec, JSON.parse(JSON.stringify(max)), receipt.owned).total, 0);
    if (spec.model === 'z32')
      assert.ok(
        partList(spec)
          .filter((p) => p.key === 'induction')
          .every((p) => p.asset === 'twins')
      );
    if (spec.ev) assert.ok(!('exhaust' in max) && !('gearbox' in max));
  });
  test(spec.model + ': counter rotation and repainting leave the installed wheel untouched', () => {
    const asset = foundation(spec, b).asset;
    const rim = opts.rim.items.length;
    const first = wheelFor(spec, { ...b, rim, alloy: 1 }, asset);
    const display = makePart({ asset: 'rim', n: rim }, true, spec);
    display.geometry.dispose();
    display.material.dispose();
    const second = wheelFor(spec, { ...b, rim, alloy: 16 }, asset);
    assert.deepEqual(first.attributes.position.array, second.attributes.position.array);
    assert.deepEqual(first.attributes.normal.array, second.attributes.normal.array);
    assert.notDeepEqual(first.attributes.color.array, second.attributes.color.array);
    for (const a of [first, second]) {
      assert.ok(a.attributes.aCoachFinish.array.includes(3));
      assert.ok(a.attributes.aCoachFinish.array.includes(13));
      a.dispose();
    }
  });
  for (const slot of [3, 4, 5, 6])
    test(spec.model + ': loaded run with option ' + slot, () => {
      const id = 8720 + spec.slot,
        k = spec.k;
      const build = { ...b, ...Object.fromEntries(Object.keys(opts).map((key) => [key, slot])) };
      const sim = new LocalVehicleSim({ RAPIER, VehicleDynamics, world, rig: vehicleRig(rigs, { k, id }), id });
      sim.build = build;
      const drive = createDrive(spec.model, build);
      assert.ok(drive.speeds.every((v, i, a) => Number.isFinite(v) && v > (a[i - 1] || 0)));
      let last = 0;
      try {
        sim.place({ x: 0, y: 0, z: 0, v: 0, vx: 0, yaw: 0, rotation: { x: 0, y: 0, z: 0, w: 1 } });
        for (let tick = 0; tick < 900; tick++) {
          const gear = drive.gear;
          advanceDrive(drive, sim.cur.v, gas, dt);
          const demand = wheelDemand(drive, gas);
          assert.ok(demand.throttle > 0 && demand.throttle <= 1);
          assert.ok(drive.rpm >= 0 && drive.rpm <= drive.limit);
          if (drive.gear !== gear) {
            assert.equal(drive.gear, gear + 1);
            assert.ok(tick * dt - last >= 0.82);
            last = tick * dt;
          }
          sim.advance(dt, demand);
        }
        assert.ok(sim.cur.v > 20);
        assert.equal(drive.gear, drive.speeds.length);
        assert.equal(drive.changes > 0, !spec.ev);
      } finally {
        sim.dispose();
      }
    });
}

test('New IDs: pay once, reopen the ledger, restore stock and refit the entire fleet', async (t) => {
  const { economyModel } = await import('./helpers/econ-model.mjs');
  const { Garage } = await import('../server/world/garage.js');
  const credit = 60_000_000;
  const m = economyModel({ population: 60, policy: { endowment: { account: credit } } });
  t.after(() => m.close());
  const p = { x: 0, y: 0, z: 0, ctx: 0, flags: 0 };
  const v = {
    world: {
      buildings: [{ salon: 1, motor: 'dealership', module: 'dealer' }],
      worldModules: [
        { kind: 'dealership', id: 'dealer', terminal: 0, x: 0, y: 0, z: 0, rot: 0 },
        { kind: 'bodyshop', x: 300, y: 0, z: 0, rot: 0 },
      ],
    },
    players: { byId: new Map() },
  };
  const g = new Garage(v, m.econ);
  // Use independent test buyers; purchases are rate-limited per account.
  for (const [index, spec] of inventory.entries()) {
    const buyer = 10 + index;
    m.account(buyer);
    v.players.byId.set(buyer, p);
    let balance = credit;
    const { model, price } = spec;
    p.ctx = 0;
    p.x = 0;
    g.checkout(buyer, { op: 'buy', model, total: price, version: 0 });
    balance -= price;
    p.ctx = -1;
    p.x = 300;
    const build = { ...stock(spec), paint: '#102030' };
    for (const [key, opt] of Object.entries(choices(spec))) build[key] = opt.items.length;
    const { total } = order(spec, build);
    const fit = { op: 'fit', model, total, build, version: 1 };
    assert.throws(() => g.checkout(buyer, { ...fit, total: total - 1 }));
    const receipt = g.checkout(buyer, fit);
    balance -= total;
    assert.equal(receipt.balance, balance);
    const reopened = new Garage(v, m.econ);
    assert.deepEqual(reopened.view(buyer).cars.find((c) => c.model === model).build, build);
    reopened.checkout(buyer, { ...fit, build: stock(spec), version: 2, total: 0 });
    assert.equal(reopened.checkout(buyer, { ...fit, version: 3, total: 0 }).balance, balance);
  }
  assert.ok(m.econ.health().ok);
});
