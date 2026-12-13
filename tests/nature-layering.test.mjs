// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { meadowPlant } from '../client/js/render/meadow.js';
import { woodline } from '../client/js/render/woodline.js';
import { rowCrop } from '../client/js/render/row-crops.js';
import { withStraw } from '../client/js/render/grain-bed.js';
import { fieldClose } from '../client/js/render/field-close.js';
import { fieldPlant } from '../client/js/render/field-plants.js';

const hooks = registerHooks({ resolve(spec, ctx, next) {
  return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
} });
// Only the module defaults touch browser state. No DOM or renderer needed for pool selection.
Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 1080 } });
const { Terrain } = await import('../client/js/render/terrain.js');
hooks.deregister();

test('groundcover and skyline geometry is deterministic and stays inside its budget', () => {
  const check = (make, budget) => {
    const g = make(), count = g.attributes.position.count;
    assert.ok(g.index.count > 0 && g.index.count <= budget*3);
    assert.ok(g.index.array.every(i => i < count));
    const copy = make();
    for (const [key, attr] of Object.entries(g.attributes)) {
      assert.equal(attr.count, count);
      assert.ok(attr.array.every(Number.isFinite));
      assert.deepEqual(attr.array, copy.attributes[key].array);
    }
    g.computeBoundingBox();
    assert.ok(g.boundingBox.min.y < 0 && g.boundingBox.max.y > 0.35);
  };
  for (const [kind, budget] of [['flower', 160], ['grass', 130], ['fern', 410]]) check(() => meadowPlant(kind), budget);
  for (const kind of ['tree', 'tree2', 'conifer', 'birch', 'bush']) {
    check(() => woodline(kind), 8);
    check(() => woodline(kind, true), 6);
  }
});

test('four bands draw each root once, with overflow falling back instead of disappearing', () => {
  const kind = { hero: new THREE.BufferGeometry(), near: new THREE.BufferGeometry(), far: new THREE.BufferGeometry(),
    distant: new THREE.BufferGeometry(), heroR: 10, lodR: 24, share: 1, mat: new THREE.MeshBasicMaterial() };
  const xs = [3, 4, 10, 11, 24, 25, 50, 51, 80];
  const sc = { p: xs.flatMap(x => [x, 0, 0, 0, 1]), c: new Float32Array(xs.length*3) };
  const tile = { sc: { tree: sc }, x0: 0, z0: 0, S: 100, shownAt: 7 };
  const t = Object.assign(Object.create(Terrain.prototype), {
    cfg: { scatterR: 50, scatterCap: 128, lodR: 24 }, kinds: { tree: kind }, group: new THREE.Group(),
    shown: new Set([1]), tiles: new Map([[1, tile]])
  });
  t.buildPools();
  kind.heroPool.cap = 2;
  const bands = x => {
    t.fillPools({ x, y: 0, z: 0 }, true);
    return kind.pools.map(({ im }) => Array.from({ length: im.count }, (_, i) => im.instanceMatrix.array[16*i+12]));
  };
  assert.deepEqual(bands(0), [[3,4], [10,11,24], [25,50], [51,80]]);
  assert.deepEqual(bands(80), [[80], [], [50,51], [3,4,10,11,24,25]]);
  assert.deepEqual(bands(0).flat().sort((a,b) => a-b), xs);
  assert.equal(kind.nearPool.im.geometry.attributes.aBorn.array[0], 7);
});

test('row crops have a lighter mid silhouette and straw uses the same instance as its ears', () => {
  for (const kind of ['cabbage', 'tulip', 'lavender', 'ears']) {
    const make = close => kind === 'ears' ? withStraw((close ? fieldClose : fieldPlant)('ears')) : rowCrop(kind, close);
    const near = make(true), mid = make(false);
    assert.ok(mid.index.count < near.index.count && near.index.count <= 290*3);
    for (const g of [near,mid]) {
      for (const a of Object.values(g.attributes)) {
        assert.equal(a.count, g.attributes.position.count);
        assert.ok(a.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every(i => i < g.attributes.position.count));
      const uv = g.attributes.uv;
      if (kind === 'ears') {
        assert.ok(uv.array.every(v => v >= 0 && v <= 1));
        assert.equal(g.index.count / 3, g === near ? 106 : 16);
      }
      g.computeBoundingBox();
    }
    assert.ok(Math.abs(mid.boundingBox.max.y-near.boundingBox.max.y) < 0.11);
  }
});

test('a short walk updates groundcover without resending the forest or losing pending work', () => {
  const t = Object.assign(Object.create(Terrain.prototype), {
    pools: [], kinds: { grass: { grass: true }, tree: {}, bush: {} }, poolOrder: ['grass','tree','bush']
  });
  t.fillPools({ x:0,y:0,z:0 });
  t.poolDirty.delete('tree'); t.poolDirty.delete('grass');
  t.fillPools({ x:6,y:0,z:0 }, false, true);
  assert.equal(t.fullPoolAt.x, 0);
  assert.equal(t.poolAt.x, 6);
  assert.deepEqual([...t.poolDirty], ['bush','grass']);
  t.fillPools({ x:15,y:0,z:0 });
  assert.equal(t.fullPoolAt.x, 15);
  assert.deepEqual([...t.poolDirty], t.poolOrder);
});
