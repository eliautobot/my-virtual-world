// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { castingGeometry } from '../client/js/render/race-brakes.js';
import { customCar } from '../client/js/render/garage-car.js';
import { carSpec, stock, inventory, rimsFor } from '../shared/garage.js';

test('Six forged sizes have increasing span, clear the reference disc and keep their hardware finishes', () => {
  let last = 0;
  for (let size = 1; size <= 6; size++) {
    const g = castingGeometry(size, '#da1112'), alt = castingGeometry(size, '#0524ab');
    g.computeBoundingBox();
    const b = g.boundingBox;
    assert.ok(b.max.y - b.min.y > last);
    last = b.max.y - b.min.y;
    assert.ok(b.min.x < -0.05 && b.max.x > 0.06);
    assert.ok(g.index.count / 3 < 8500);
    const { position: p, color: c, normal: n } = g.attributes;
    const stable = new Set();
    let painted = 0;
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) < 0.0225) assert.ok(Math.hypot(p.getY(i), p.getZ(i)) > 0.18);
      assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.01);
      if (c.getX(i) === alt.attributes.color.getX(i)) stable.add(c.getX(i));
      else painted++;
    }
    assert.ok(painted > 300 && stable.size >= 6);
    g.dispose(); alt.dispose();
  }
});

test('All existing brake kits use the same castings on the road, including original rims', () => {
  for (const car of inventory) {
    const s = carSpec(car.model);
    for (let brakes = 1; brakes <= 6; brakes++) {
      const rim = [0, 1, rimsFor(s).length][brakes % 3];
      const obj = customCar(s, { ...stock(s), rim, brakes });
      const jaw = obj.calipers;
      assert.equal(jaw.count, 4);
      assert.equal(jaw.userData.casting.size, [0, 2, 5, 1, 3, 4, 6][brakes]);
      assert.match(jaw.geometry.name, /^MVW • Forged /);
      jaw.geometry.computeBoundingBox();
      assert.ok(jaw.geometry.boundingBox.max.x < jaw.userData.frontPlane);
      obj.dispose();
    }
  }
});
