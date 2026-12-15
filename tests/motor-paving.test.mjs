// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MOTOR_SURFACES, WORKSHOP_SURFACES, groundAt } from '../shared/world-modules.js';
import { dealerStock, handOverSites, pickupHalf, signS, lotExit } from '../shared/showroom.js';
import { RADIO_PARKING } from '../shared/radio-layout.js';
import { PICKUP_MODEL } from '../shared/vehicle-specs.js';
import { RoadSurfaces } from '../shared/vehicle-surface.js';
import { toWorldAt } from '../shared/airport-layout.js';

for (const [kind, plan, back, left] of [
  ['dealership', MOTOR_SURFACES, -18, 37],
  ['bodyshop', WORKSHOP_SURFACES, -35, 40.7],
  ['mechanic', WORKSHOP_SURFACES, -35, 40.7],
]) {
  const surface = (s, f) => plan.find(([a, b, c, d]) => s >= a && s <= c && f >= b && f <= d)?.[4];
  test(kind + ': one continuous apron from the rear edge to the parking row, with no double faces', () => {
    // Split at every edge. Even a very narrow gap or coplanar overlap creates a bad cell.
    const edges = (i, min, max) => [...new Set([min, max, ...plan.flatMap(r => [r[i], r[i + 2]])])]
      .filter(v => v >= min && v <= max).sort((a, b) => a - b);
    const xs = edges(0, back, RADIO_PARKING.s1), zs = edges(1, RADIO_PARKING.f0, left);
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
      const s = (xs[i - 1] + xs[i]) / 2, f = (zs[j - 1] + zs[j]) / 2;
      assert.equal(plan.filter(([a, b, c, d]) => s > a && s < c && f > b && f < d).length, 1, [s, f].join(', '));
    }
    const m = { kind, x: 620, z: 350, rot: 1.37, y: 12 }, world = { worldModules: [m] };
    const tyres = new RoadSurfaces(world, { minX: -20, maxX: 20 }, { waterAt: () => null });
    for (const s of [back + 0.1, 3, 10, 26]) for (const f of [RADIO_PARKING.f0 + 0.1, left - 0.1]) {
      const p = toWorldAt(m, s, f);
      assert.equal(groundAt(world, p.x, p.z), 'concrete');
      assert.equal(tyres.at(p.x, m.y, p.z).kind, 'road');
    }
  });
  test(kind + ': complete pickup rectangles fit on asphalt without entering the aisle', () => {
    assert.ok(pickupHalf >= PICKUP_MODEL.L / 2);
    for (const { s, f } of handOverSites(kind, true)) {
      assert.ok(plan.some(([a, b, c, d, type]) => type === 'asphalt' &&
        a < s - pickupHalf && c > s + pickupHalf && b < f - 2.24 && d > f + 2.24));
      assert.ok(s + pickupHalf < RADIO_PARKING.aisle[0]);
      if (f < 0) assert.equal(surface(signS + 0.25, f), 'paving');
    }
  });
}

test('stock display, exit and workshop lane stay on the same asphalt as the customer lot', () => {
  const road = (plan, s, f) => plan.some(([a, b, c, d, type]) =>
    type === 'asphalt' && s >= a && s <= c && f >= b && f <= d);
  for (const { s, f } of dealerStock) for (const x of [s - 3.41, s + 3.41])
    for (const z of [f - 2.47, f + 2.47]) assert.ok(road(MOTOR_SURFACES, x, z));
  for (let s = -33; s < 21; s += 0.25) {
    if (s >= 0) assert.ok(road(MOTOR_SURFACES, s, lotExit));
    assert.ok(road(WORKSHOP_SURFACES, s, 19.9));
  }
});
