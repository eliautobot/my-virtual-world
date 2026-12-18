// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { inventory, rimsFor, raceWheels, stock, order, wheelSections } from '../shared/garage.js';
import { partList } from '../shared/parts.js';
import { partPrice } from '../shared/garage-prices.js';
import { changes } from '../shared/garage-tuning.js';
import { customCar, foundation } from '../client/js/render/garage-car.js';
import { wheelFor } from '../client/js/render/garage-wheels.js';
import { composeVehicleWheelMatrix } from '../client/js/render/vehicle-effects.js';
import { raceDiscs } from '../client/js/render/atelier-wheels.js';

test('Racing + Select: 36 designs; each has a measured rotor, a default finish and a counter description', () => {
  assert.equal(Object.keys(raceWheels).length, 36);
  assert.deepEqual(Object.keys(raceWheels).sort(), Object.keys(raceDiscs).sort());
  for (const r of Object.values(raceWheels)) {
    assert.match(r.finish, /^#[a-f0-9]{6}$/);
    assert.ok(r.type && r.detail.length > 36);
  }
});
const pose = new T.Matrix4().makeRotationFromEuler(new T.Euler(0.19, 1.31, 0.08)).setPosition(4, 1, 3);
for (const s of inventory) {
  const dims = wheelSections(s),
    start = s.truck ? 23 : 37,
    b = stock(s);
  test(s.model + ' · race wheel isolation, prices, colour channels and stock envelope', () => {
    assert.equal(dims.atelier + 1, start);
    assert.equal(dims.racing, s.truck ? 28 : 48);
    assert.equal(rimsFor(s).length - dims.racing, s.truck ? 1 : 17);
    assert.equal(dims.original, s.truck ? 10 : 20);
    const a = foundation(s, b).asset;
    for (const [i, [name]] of rimsFor(s).entries()) {
      const rim = i + 1;
      if (rim < start) {
        assert.equal(raceWheels[name], undefined);
        continue;
      }
      const row = partList(s).find((p) => p.id === 'rim:' + rim);
      assert.ok(row.description.includes(raceWheels[name].type));
      const build = { ...b, rim },
        receipt = order(s, build);
      assert.equal(receipt.total, partPrice(s, 'rim', rim));
      assert.deepEqual(receipt.owned, [row.id]);
      assert.deepEqual(changes(build), changes(b));
      const g = wheelFor(s, build, a),
        painted = wheelFor(s, { ...build, alloy: 5 }, a);
      assert.ok(g.index.count / 3 < 19000);
      if (rim > dims.racing) {
        assert.match(g.userData.sheen, /^(gloss|matte|satin)$/);
        assert.equal(painted.userData.sheen, undefined);
      }
      assert.equal(g.userData.rotor, raceDiscs[name] * a.wheel.radius);
      const { aCoachFinish: f, color: c, position: p, normal: n } = g.attributes;
      const face = new T.Color(raceWheels[name].finish);
      let changed = 0;
      for (let j = 0; j < p.count; j++) {
        const len = Math.hypot(n.getX(j), n.getY(j), n.getZ(j));
        assert.ok(Math.abs(len - 1) < 0.01, name);
        const alt = painted.attributes.color;
        const diff =
          Math.abs(c.getX(j) - alt.getX(j)) + Math.abs(c.getY(j) - alt.getY(j)) + Math.abs(c.getZ(j) - alt.getZ(j));
        if (f.getX(j) === 3) {
          assert.ok(Math.abs(c.getX(j) - face.r) < 1e-6);
          assert.ok(Math.abs(c.getY(j) - face.g) < 1e-6);
          assert.ok(Math.abs(c.getZ(j) - face.b) < 1e-6);
          if (diff) changed++;
        } else assert.equal(diff, 0);
      }
      assert.ok(changed > 0);
      g.dispose();
      painted.dispose();
    }
  });
  test(s.model + ' · both detail levels, no caliper spin, clean stock refit', async (t) => {
    t.mock.method(
      globalThis,
      'fetch',
      async (path) => new Response(fs.readFileSync(new URL('../client' + path, import.meta.url)))
    );
    const stockCar = customCar(s, { ...b, wing: 5 });
    const before = stockCar.detail.geometry.index;
    const car = customCar(s, { ...b, rim: start, brakes: 4, wing: 5 });
    t.after(() => {
      stockCar.dispose();
      car.dispose();
    });
    assert.equal(stockCar.calipers, null);
    assert.equal(car.calipers.count, 4);
    const mask = car.detail.geometry.userData.brakeFaces;
    assert.equal(car.detail.geometry.index.count + (mask || 0) * 3, before.count);
    await car.precision?.update(0);
    if (car.precision) assert.equal(car.precision.active, true);
    assert.equal(!!car.detail.geometry.userData.brakeFaces, !!mask);
    for (const [j, { centre }] of car.asset.wheels.entries()) {
      const m = new T.Matrix4(),
        u = new T.Matrix4(),
        v = new T.Matrix4();
      const roll = (angle) => {
        composeVehicleWheelMatrix(pose, centre, angle, m, centre[2] > 0 ? 0.42 : 0, centre[1] + 0.041);
        car.setWheel(j, m, angle);
        car.calipers.getMatrixAt(j, u);
        car.wheels.getMatrixAt(j, v);
        assert.ok(
          new T.Vector3().setFromMatrixPosition(u).distanceTo(new T.Vector3().setFromMatrixPosition(m)) < 1e-5
        );
        assert.ok(Math.abs(u.determinant() - 1) < 1e-5);
      };
      roll(0);
      const fixed = u.clone(),
        old = v.clone();
      roll(1.17);
      assert.ok(!old.equals(v));
      assert.ok(fixed.elements.every((x, k) => Math.abs(u.elements[k] - x) < 1e-5));
    }
    car.precision?.update(9999);
    assert.equal(stockCar.detail.geometry.index, before);
    assert.equal(car.detail.geometry.userData.brakeFaces, mask);
  });
}
