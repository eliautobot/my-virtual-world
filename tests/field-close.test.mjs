// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { fieldClose } from '../client/js/render/field-close.js';
import { fieldPlant } from '../client/js/render/field-plants.js';

for (const [kind, budget] of [['sunflower', 650], ['maize', 300], ['ears', 100]]) {
  test(kind + ': close silhouette fits its field instance, with finite lit surfaces and compact attributes', () => {
    const g = fieldClose(kind), mid = fieldPlant(kind);
    mid.computeBoundingBox();
    const { position: p, normal, aTint } = g.attributes;
    assert.ok(g.index.count / 3 <= budget && g.index.count > mid.index.count);
    assert.equal(new Set(g.index.array).size, p.count);
    assert.ok(g.boundingBox.min.y <= mid.boundingBox.min.y + 0.01);
    assert.ok(Math.abs(g.boundingBox.max.y - mid.boundingBox.max.y) < 0.11);
    for (const [name, attr] of Object.entries(mid.attributes)) {
      const lod = g.attributes[name];
      assert.equal(lod.itemSize, attr.itemSize);
      assert.equal(lod.array.constructor, attr.array.constructor);
      assert.equal(lod.normalized, attr.normalized);
      assert.equal(lod.count, p.count);
    }
    for (let i = 0; i < p.count; i++) {
      assert.ok(Math.abs(new Vector3().fromBufferAttribute(normal, i).length() - 1) < 0.01);
      assert.ok([0, 1].includes(aTint.getX(i)));
    }
    for (let i = 0; i < g.index.count; i += 3) {
      const [a, b, c] = g.index.array.subarray(i, i + 3);
      const at = j => new Vector3().fromBufferAttribute(p, j);
      const n = j => new Vector3().fromBufferAttribute(normal, j);
      const face = at(b).sub(at(a)).cross(at(c).sub(at(a)));
      assert.ok(face.length() > 1e-7);
      assert.ok(face.dot(n(a).add(n(b)).add(n(c))) >= 0, 'winding agrees with the authored normals');
    }
  });
}

test('sunflower: layered rays, raised seeds and fixed colour around the same +X-facing head', () => {
  const { position: p, color, normal, aTint } = fieldClose('sunflower').attributes;
  let gold = 0, dark = 0, depth = 0, leaves = 0;
  for (let i = 0; i < p.count; i++) {
    if (aTint.getX(i)) { leaves++; continue; }
    assert.ok(normal.getX(i) > 0.4);
    assert.ok(Math.abs(p.getY(i) - 1.93) < 0.32);
    if (color.getX(i) > 0.68 && color.getY(i) > 0.3) gold++;
    if (color.getX(i) < 0.21) dark++;
    depth = Math.max(depth, Math.abs(p.getX(i) * 0.941 + (p.getY(i) - 1.93) * 0.338));
  }
  assert.ok(gold > 100 && dark > 150 && leaves > 200 && depth > 0.068);
});
