// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { inventory, stock, choices, order } from '../shared/garage.js';
import { bodyKit, hasOutlet } from '../client/js/render/garage-kits.js';
import { kitStreams } from '../client/js/render/coach-packs.js';
import { PrivateFleet, foundation } from '../client/js/render/garage-car.js';

const outlets = { sedan: 2, suv: 2, z32: 4, apex: 2, veloce: 4, gtr: 4, f40: 3, f8: 2, gt3: 2, rx7: 2, p930: 1 };
const models = inventory.map(s => s.model);
test('All coachwork editions match the saved catalogue; stock and EV builds need no new fields', () => {
  assert.deepEqual(Object.keys(kitStreams).sort(), [...models].sort());
  for (const spec of inventory) {
    assert.equal(hasOutlet(spec), !!outlets[spec.model]);
    assert.equal(bodyKit(spec, stock(spec)), null);
    assert.equal(!!choices(spec).exhaust, !spec.ev);
    assert.equal(hasOutlet({ ...spec, ev: true }), false);
    assert.equal(bodyKit({ ...spec, ev: true }, { exhaust: 3 }), null);
    if (!hasOutlet(spec)) assert.equal(bodyKit(spec, { exhaust: 2 }), null);
  }
});

for (const s of inventory) {
  test(s.model + ': valid indexed surfaces, split normals, distinct fittings and exhaust combinations', () => {
    const list = choices(s), build = stock(s), keys = [];
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
    const { asset: car } = foundation(s, build);
    for (const k of ['nose', 'sill', 'tail', 'hood', 'wing', ...(hasOutlet(s) ? ['exhaust'] : [])]) {
      for (let tier = 1; tier <= list[k].items.length; tier++) {
        keys.push(k + tier);
        const saved = JSON.parse(JSON.stringify({ ...build, [k]: tier }));
        assert.ok(order(s, saved));
        const g = bodyKit(s, saved), ix = g.index.array;
        const { position: p, normal, color, aCoachFinish: finish } = g.attributes;
        assert.deepEqual(g.userData.fittings, [{ key: k, tier, start: 0, count: ix.length }]);
        assert.equal(p.count, normal.count);
        assert.equal(p.count, finish.count);
        assert.equal(p.count, color.count);
        assert.ok(g.boundingBox.min.y > .04 && g.boundingBox.max.y < 2.5);
        for (let i = 0; i < p.count; i++) {
          assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < .01, k + tier + ' normal');
          if (k === 'sill') {
            const z = p.getZ(i), r = car.wheel.radius;
            assert.ok(z < car.wheels[0].centre[2] - r - .05 && z > car.wheels[2].centre[2] + r + .05);
          }
        }
        for (let i = 0; i < ix.length; i += 3) {
          a.fromBufferAttribute(p, ix[i]);
          b.fromBufferAttribute(p, ix[i+1]);
          c.fromBufferAttribute(p, ix[i+2]);
          assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-20, k + tier + ' collapsed triangle');
        }
        if (k === 'exhaust') {
          assert.ok(g.boundingBox.max.z < -1.5);
          assert.equal(ix.length, outlets[s.model] * 32 * 16 * 6);
          assert.ok(finish.array.includes([0,6,1,9][tier]));
        }
        g.dispose();
      }
    }
    assert.deepEqual(keys.sort(), Object.keys(kitStreams[s.model]).sort());
    assert.equal(new Set(Object.values(kitStreams[s.model])).size, keys.length);
    for (let tail = 1; tail <= 3; tail++) for (let tier = 1; tier <= 3; tier++) {
      const b = { ...build, nose: tier, sill: tier, wing: tier, hood: tier === 1 ? 1 : 2, tail, trim: 1 };
      if (!s.ev) b.exhaust = tier;
      assert.ok(order(s, b));
      const kit = bodyKit(s, b);
      assert.equal(kit.userData.fittings.length, hasOutlet(s) ? 6 : 5);
      assert.equal(kit.index.count, kit.userData.fittings.reduce((n, f) => n + f.count, 0));
      assert.ok(kit.index.array.every(i => i < kit.attributes.position.count));
      assert.equal(kit.groups.length, 0);
      kit.dispose();
    }
  });
}
test('Private fleet: stored builds, changing the tier and reverting to factory without shared-state leaks', () => {
  const scene = new T.Group(), fleet = new PrivateFleet(scene, true, { value: 0 });
  for (const [id, s] of inventory.entries()) {
    const b = { ...stock(s), nose: 1, tail: 3, sill: 2, trim: 1, paint: '#ff3344' };
    if (!s.ev) b.exhaust = 1;
    const record = JSON.parse(JSON.stringify({ model: s.model, id, key: '1', build: b }));
    const car = fleet.show(record);
    assert.equal(fleet.show(record), car);
    const g = car.body.getObjectByName('Coachwork').geometry;
    assert.equal(g.userData.fittings.some(x => x.key === 'exhaust'), hasOutlet(s));
    const original = g.attributes.color.array.slice();
    const other = bodyKit(s, { ...b, paint: '#ffffff' });
    assert.notDeepEqual(original, other.attributes.color.array);
    assert.deepEqual(original, g.attributes.color.array);
    other.dispose();
    let disposed = false;
    g.addEventListener('dispose', () => { disposed = true; });
    const restored = fleet.show({ ...record, key: '2', build: stock(s) });
    assert.equal(disposed, true);
    assert.equal(restored.body.getObjectByName('Coachwork'), undefined);
  }
  fleet.begin(new Map());
  assert.equal(scene.children.length, 0);
});
