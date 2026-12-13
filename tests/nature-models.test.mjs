// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import { registerHooks } from 'node:module';
import { Vector3 } from 'three';

const hooks = registerHooks({
  resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  },
});
const { natureModels } = await import('../client/js/render/nature-models.js');
hooks.deregister();

const trees = ['tree', 'tree2', 'birch', 'conifer'];
const solids = [...trees, 'palm', 'bush', 'rock', 'boulder', 'pebbles'];
const kinds = [...solids, 'grass', 'flower', 'lily', 'reed', 'seagrass'];
const models = natureModels();
const triangles = g => g.index.count / 3;
const bytes = g => Object.values(g.attributes).reduce((sum, a) => sum + a.array.byteLength, g.index.array.byteLength);

test('scatter: compact attributes survive pool cloning; indexed geometry is finite, rooted and consistently lit', () => {
  const e = new Vector3(), v = new Vector3(), origin = new Vector3(), shade = new Vector3();
  for (const kind of kinds) for (const [band, g] of Object.entries(models[kind])) {
    const label = kind + '/' + band;
    assert.ok(g.boundingBox.min.y <= 0 && g.boundingBox.max.y > 0, label);
    assert.ok(Number.isFinite(g.boundingSphere.radius) && g.boundingSphere.radius > 0, label);
    const { position: p, normal: n, color: c, aTint: t } = g.clone().attributes;
    assert.equal(p.count, n.count, label); assert.equal(p.count, c.count, label); assert.equal(p.count, t.count, label);
    assert.equal(g.index.count % 3, 0, label); assert.ok(g.index.count > 0, label);
    for (let i = 0; i < p.count; i++) {
      assert.ok(Math.abs(v.fromBufferAttribute(n, i).length() - 1) < 0.01, label);
      assert.ok(v.fromBufferAttribute(c, i).length() > 0 && v.length() < 2.4, label);
      assert.ok(t.getX(i) === 0 || t.getX(i) === 1, label);
    }
    for (let i = 0; i < g.index.count; i += 3) {
      const [a, b, d] = g.index.array.subarray(i, i + 3);
      origin.fromBufferAttribute(p, a);
      e.fromBufferAttribute(p, b).sub(origin).cross(v.fromBufferAttribute(p, d).sub(origin));
      assert.ok(e.lengthSq() > 1e-18, label);
      shade.fromBufferAttribute(n, a).add(v.fromBufferAttribute(n, b)).add(v.fromBufferAttribute(n, d));
      assert.ok(e.normalize().dot(shade.normalize()) > -0.02, label);
    }
  }
});

test('scatter: distance bands reduce work while retaining planted height and material masks', () => {
  let size = 0;
  for (const kind of kinds) {
    const { near, far, distant } = models[kind];
    for (const g of Object.values(models[kind])) size += bytes(g);
    if (solids.includes(kind)) {
      assert.ok(triangles(far) < triangles(near) * 0.4, kind);
      assert.ok(Math.abs(far.boundingBox.max.y - near.boundingBox.max.y) < 0.18, kind);
    }
    if (trees.includes(kind)) {
      assert.ok(triangles(distant) <= 30, kind);
      assert.ok(Math.abs(distant.boundingBox.max.y - near.boundingBox.max.y) < 0.1, kind);
    }
    if (trees.includes(kind) || ['palm', 'flower', 'reed', 'lily'].includes(kind)) {
      for (const g of Object.values(models[kind])) assert.equal(new Set(g.attributes.aTint.array).size, 2, kind);
    }
  }
  assert.ok(triangles(models.grass.near) <= 14);
  assert.ok(size < 200 * 1024, 'land and wetland model buffers before instancing');
});

test('scatter: canopy-only load omits unused assets and exactly matches the full forest line', () => {
  const low = natureModels({ distantOnly: true });
  assert.deepEqual(Object.keys(low), trees);
  for (const kind of trees) {
    assert.deepEqual(Object.keys(low[kind]), ['distant']);
    const a = low[kind].distant, b = models[kind].distant;
    assert.deepEqual(a.index.array, b.index.array);
    for (const key of Object.keys(a.attributes)) assert.deepEqual(a.attributes[key].array, b.attributes[key].array);
  }
});
