// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import * as T from 'three';
import { gtFleet } from '../shared/gt-fleet.js';
import { carSpec, stock } from '../shared/garage.js';
import { decodeTrim } from '../client/js/render/gt.js';
import { createVehicleAsset } from '../client/js/render/vehicle-assets.js';
import { customCar } from '../client/js/render/garage-car.js';

const read = (n) => fs.readFileSync(new URL('../client/assets/vehicles/gt-' + n + '-trim-v1.bin', import.meta.url));

for (const { n } of gtFleet) {
  test(n + ': bounded precision shell retains whole scripts and functional night lenses on both sides', () => {
    const bytes = read(n);
    assert.ok(bytes.length < 800 * 1024);
    const { parts, pieces } = decodeTrim(n, bytes);
    assert.equal(parts.length, 3);
    const triangles = parts.reduce((sum, g) => sum + g.index.count / 3, 0);
    assert.ok(triangles >= 40000 && triangles < 80000);
    for (const g of parts) {
      assert.ok(g.attributes.position.array.every(Number.isFinite));
      assert.equal(g.attributes.position.count, g.attributes.normal.count);
      assert.ok(g.index.array.every((id) => id < g.attributes.position.count));
      const N = g.attributes.normal;
      for (let i = 0; i < N.count; i++) assert.ok(Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) < 0.01);
      assert.ok(!g.attributes.uv);
    }
    const { position, aVehicleLamp, aLensGloss, aCabin } = parts[1].attributes;
    assert.ok(aCabin.array.some(Boolean));
    for (const side of [-1, 1])
      for (const mode of [1, 2]) {
        const lit = aVehicleLamp.array.filter(
          (value, i) => value === mode && position.getX(i) * side > 0.22 && aLensGloss.getX(i) > 0
        );
        assert.ok(lit.length >= 20, n + ' missing optic ' + side + '/' + mode);
      }
    const full = pieces.filter(([, name]) => /Cloisonne|Coachwork|Hardware/.test(name));
    assert.ok(full.some(([, name]) => name.startsWith('Cloisonne')));
    assert.ok(full.some(([, name, t]) => name.startsWith('Hardware') && t === 'Ivory'));
    if (n !== 'nsx') assert.ok(full.some(([, name]) => name.startsWith('Coachwork')));
    for (const [k, name, t, first, last, count] of full) {
      assert.ok(last <= parts[k].index.count && first < last);
      assert.equal(last - first, 3 * count, name + ' / ' + t + ' lost a stroke');
    }
    if (['gtr', 'f8'].includes(n)) {
      const rings = pieces.find(([, name]) => name === 'Coaxial tail lamps');
      assert.ok(rings && rings[4] - rings[3] >= 4 * 88 * 3);
      // 88 distinct stations on the first outside circumference, including both extrema.
      const section = new Set();
      for (let j = rings[3]; j < rings[3] + 88 * 6; j++) {
        const v = parts[1].index.getX(j);
        section.add(position.getX(v) + ':' + position.getY(v));
      }
      assert.equal(section.size, 88);
    }
    parts.forEach((g) => g.dispose());
  });
  test(
    n + ': one request for all instances; swap preserves hinge, wheel, cabin and fitted aero independently',
    async (t) => {
      const s = carSpec(n),
        a = customCar(s, stock(s)),
        b = customCar(s, { ...stock(s), wing: 2 });
      t.after(() => {
        a.dispose();
        b.dispose();
      });
      let requests = 0,
        draws = 0;
      t.mock.method(globalThis, 'fetch', async (url) => {
        assert.equal(url, '/assets/vehicles/gt-' + n + '-trim-v1.bin');
        requests++;
        return new Response(read(n));
      });
      const base = a.detail.geometry;
      const wheel = a.wheels.geometry;
      assert.equal(a.precision.active, false);
      a.precision.update(16 ** 2);
      assert.equal(requests, 0);
      await Promise.all([a.precision.update(7 ** 2, () => draws++), b.precision.update(0)]);
      assert.equal(requests, 1);
      assert.equal(draws, 1);
      assert.ok(a.precision.active && b.precision.active);
      const close = a.detail.geometry;
      assert.notEqual(close, base);
      assert.equal(a.wheels.geometry, wheel);
      assert.equal(close.attributes.position, b.detail.geometry.attributes.position);
      assert.equal(close.attributes.iTrim, base.attributes.iTrim);
      assert.equal(close.attributes.iOpen, base.attributes.iOpen);
      assert.notEqual(close.attributes.iTrim, b.detail.geometry.attributes.iTrim);
      a.pose(new T.Matrix4(), [1, 0.5, 0, 0], 0.333, 1);
      assert.equal(close.attributes.iOpen.getX(0), 1);
      assert.ok(Math.abs(close.attributes.iOpen.getY(0) - 0.5) < 0.004);
      const { wing } = a.asset.precision.shell;
      for (let k = 0; k < 3; k++) {
        const omitted = wing.filter(([p]) => p === k).reduce((sum, [, i, j]) => sum + j - i, 0);
        assert.equal(a.body.children[k].geometry.index.count - b.body.children[k].geometry.index.count, omitted);
      }
      a.precision.update(16 ** 2);
      assert.equal(a.detail.geometry, close);
      a.precision.update(19 ** 2);
      assert.equal(a.detail.geometry, base);
      assert.ok(b.precision.active);
      a.precision.update(1);
      assert.equal(a.detail.geometry, close);
      assert.equal(requests, 1);
    }
  );
}
test('Wrong vehicle or failed download never displaces a street shell, and late arrivals cannot revive a disposed car', async (t) => {
  assert.throws(() => decodeTrim('nsx', read('gtr')), /edition/);
  const factory = createVehicleAsset(gtFleet[0]).precision.constructor;
  const item = new factory('nsx');
  const parts = [0, 1, 2].map(() => ({ geometry: new T.BufferGeometry() }));
  const a = item.bind(parts);
  let requested;
  t.mock.method(globalThis, 'fetch', () => new Promise((resolve) => (requested = resolve)));
  let p = a.update(2);
  requested(new Response(null, { status: 404 }));
  await p;
  assert.equal(a.active, false);
  assert.equal(a.update(1), undefined);
  item.retryAt = 0;
  p = a.update(1);
  a.dispose();
  requested(new Response(read('nsx')));
  await p;
  assert.equal(a.active, false);
  item.dispose();
  parts.forEach((x) => x.geometry.dispose());
});
