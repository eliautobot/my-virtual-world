// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { urbanModel, streetKind } from '../client/js/render/urban-botany.js';

const hooks = registerHooks({
  resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  },
});
Object.assign(globalThis, {
  window: { devicePixelRatio: 1 },
  localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }),
  screen: { width: 1440, height: 1080 },
});
const { Plantings } = await import('../client/js/render/urban-plants.js');
const { GU } = await import('../client/js/render/scene.js');
const { Interiors } = await import('../client/js/render/interiors.js');
const { City } = await import('../client/js/render/city.js');
const { VehicleImpacts } = await import('../client/js/render/vehicle-impacts.js');
const { Buildings } = await import('../client/js/render/buildings.js');
const { DecorLayer } = await import('../client/js/render/decor.js');
hooks.deregister();

const stageAt = (x, y = 2, z = 0, name = 'high') => ({
  camera: { position: new THREE.Vector3(x, y, z) },
  scene: new THREE.Scene(),
  q: { name },
});
const count = (plants) => plants.meshes.reduce((s, im) => s + im.count, 0);
const matrix = ([im, k]) => {
  const m = new THREE.Matrix4();
  im.getMatrixAt(k, m);
  return m;
};
const nearly = (a, b) => assert.ok(Math.abs(a - b) < 0.001, a + ' != ' + b);

test('urban models have real depth, covered leaf sprays, bark and progressively lighter tiers', () => {
  const kinds = new Set([
    ...streetKind,
    'pine',
    'tree',
    'rowan',
    'hedge',
    'hedge_planter',
    'bush',
    'flowers',
    'border',
  ]);
  for (const kind of kinds) {
    let budget = 2600,
      height;
    for (const band of ['close', 'mid', 'far']) {
      const g = urbanModel(kind, band),
        { position, normal, aTint, uv, color } = g.attributes;
      for (const attr of [position, normal, aTint, uv, color]) {
        assert.equal(attr.count, position.count);
        assert.ok(attr.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every((i) => i < position.count));
      assert.ok(g.index.count / 3 < budget, kind + ':' + band);
      budget = g.index.count / 3;
      const box = g.boundingBox;
      assert.ok(box.max.y > 0.25 && box.min.y < 0.11);
      assert.ok(box.max.z - box.min.z > 0.26 && box.max.x - box.min.x > 0.26);
      if (band === 'close') {
        height = box.max.y;
        assert.ok(aTint.array.includes(0));
        assert.ok(uv.array.filter((t) => t > 10000).length > 250, kind);
      } else assert.ok(Math.abs(height - box.max.y) < 0.36, kind);
      g.dispose();
    }
    assert.ok(budget <= 128);
  }
});

test('a rotated hedge fills the run without invading a path or leaving a missing end', () => {
  const g = new Plantings(new THREE.Group(), { x: 30, y: 2, z: 17, rot: Math.PI / 2 });
  g.hedge(-13, -0.28, -1.7, 0.28);
  g.hedge(1.7, -0.28, 13, 0.28);
  g.update(stageAt(30, 3, 17));
  const row = g.rows.get('hedge'),
    span = row.records.length / 2;
  assert.ok(span >= 5);
  for (const [i, r] of row.records.entries()) {
    nearly(r.y, 2);
    nearly(r.x, 30);
    const m = r.matrix.elements;
    const half = Math.abs(m[2]);
    assert.ok(Math.abs(r.z - 17) - half >= 1.7 - 1e-6);
    assert.ok(Math.abs(r.z - 17) + half <= 13.0001);
    if (i % span) nearly(row.records[i - 1].z - r.z, half * 2);
  }
  assert.equal(count(g), 2 * span);
  assert.equal(g.meshes.length, 1);
  g.dispose();
});

test('all six street variants stay at the right pits, including through re-tiering and shadow splits', () => {
  const trees = Array.from({ length: 240 }, (_, i) => [i * 7, 0, i % 6, 0.89 + 0.03 * (i % 6)]);
  const city = {
    street: { trees },
    group: new THREE.Group(),
    occ: [],
    add(m) {
      this.group.add(m);
    },
  };
  City.prototype.buildTrees.call(city);
  const g = city.plants;
  for (const q of ['high', 'medium', 'low'])
    for (const x of [17, 37, 650, 2100, 0]) {
      g.update(stageAt(x, 1.7, 0, q));
      City.prototype.initShadowSplit.call(city);
      assert.equal(city.shadowSplits.length, 0);
      assert.equal(city.treeMeshes, g.meshes);
      const seen = new Set();
      for (const im of g.meshes) {
        assert.equal(im.visible, im.count > 0);
        if (im.name.endsWith('far')) assert.equal(im.castShadow, false);
        for (let k = 0; k < im.count; k++) {
          const a = matrix([im, k]).elements;
          const i = a[12] / 7;
          assert.ok(!seen.has(i));
          seen.add(i);
          nearly(a[5], trees[i][3]);
          assert.ok(im.name.includes(streetKind[trees[i][2]]));
        }
      }
      assert.equal(seen.size, trees.length);
      assert.ok(g.meshes.length <= 15);
    }
  assert.ok(g.meshes.some((im) => im.count && im.name.endsWith(':close')));
  g.dispose();
  assert.equal(city.group.children.length, 0);
});

test('an edited park shrub stays hidden through a tier change and restores only its own slot', () => {
  const g = new Plantings(new THREE.Group()),
    e = {};
  assert.ok(g.item('bush', 11, 0.15, 8, 0.17, '#5d9b48', e));
  g.item('bush', 13, 0.15, 9, 0.33, '#487740', {});
  assert.equal(g.item('bench', 0, 0, 0), false);
  g.update(stageAt(11));
  const original = matrix(e.ims[0]);
  Interiors.prototype.setHidden.call({}, e, true);
  for (const z of [500, 27, 0]) {
    g.update(stageAt(11, 2, z));
    assert.equal(e.ims.length, 1);
    assert.equal(matrix(e.ims[0]).determinant(), 0);
    assert.equal(count(g), 2);
  }
  Interiors.prototype.setHidden.call({}, e, false);
  assert.ok(original.equals(matrix(e.ims[0])));
});

test('land decorations use terrain height, survive a recolour, and do not leave old batches', () => {
  const stage = stageAt(1);
  const d = new DecorLayer({
    stage,
    city: { g: { minX: -5, minZ: -5, maxX: 5, maxZ: 5 } },
    terrain: { ground: true, heightAt: () => 7 },
  });
  for (const c of ['#634527', '#558833']) {
    d.set([
      { t: 'tree', x: 8, z: 19, c },
      { t: 'tree_pine', x: 40, z: 1 },
      { t: 'flowers', x: 0, z: 2 },
    ]);
    d.plants.update(stage);
    assert.equal(count(d.plants), 3);
    assert.equal(d.group.children.length, 3);
    const i = d.plants.meshes.find((im) => im.instanceMatrix.array[12] === 8);
    nearly(i.instanceMatrix.array[13], 7);
    assert.equal(d.at(8, 19).c, c);
  }
  d.set([]);
  assert.equal(d.group.children.length, 0);
});

test('broken trees stay down through a repack and the correct tree comes back on recovery', () => {
  const stage = stageAt(0),
    city = {
      street: {
        trees: [
          [1, 0, 0, 0.95],
          [6, 0, 0, 1.1],
        ],
      },
      occ: [],
      group: new THREE.Group(),
      furnMat: new THREE.MeshBasicMaterial(),
    };
  City.prototype.buildTrees.call(city);
  const a = new VehicleImpacts({ stage, city, driving: {} });
  a.streetState([[-1, 0, 1400]]);
  for (const x of [0, 44, 350, 0]) {
    city.plants.update(stageAt(x));
    a.update();
    const state = a.street.get('tree:0');
    assert.equal(matrix([state.im, state.i]).determinant(), 0);
    assert.equal(a.fallen.batches.get('tree').material, city.furnMat);
    assert.equal(count(city.plants), 2);
  }
  a.streetState([]);
  a.update();
  const im = city.treeMeshes.find((m) => m.count);
  nearly(matrix([im, 0]).elements[5], 0.95);
  nearly(matrix([im, 1]).elements[5], 1.1);
  a.clear();
});

test('roof plants respect cutaways and replace rather than stack on a floor edit', () => {
  const plot = {
    building: 7,
    frame: { x: 2, y: 29, z: 0, rot: 0 },
    w: 0.7,
    d: 0.7,
    h: 0.4,
    color: '#65844d',
    tree: true,
  };
  const b = { chunks: new Map([[1, { plots: [plot] }]]), group: new THREE.Group(), plantEdits: true };
  const step = () => Buildings.prototype.updatePlants.call(b, stageAt(2, 30));
  step();
  assert.equal(count(b.plants), 2);
  GU.uFocusB.value = 7;
  GU.uCutY.value = 20;
  step();
  assert.equal(count(b.plants), 0);
  GU.uFocusB.value = -1;
  GU.uCutY.value = 1e6;
  plot.frame.y = 35;
  b.plantEdits = true;
  step();
  assert.equal(count(b.plants), 2);
  assert.equal(b.group.children.length, 2);
  for (const im of b.plants.meshes) nearly(matrix([im, 0]).elements[13], 35);
  b.chunks.clear();
  b.plantEdits = true;
  step();
  assert.equal(b.group.children.length, 0);
});
