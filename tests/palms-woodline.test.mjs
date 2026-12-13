// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { CATALOG } from '../shared/catalog.js';
import { coconutPalm } from '../client/js/render/palm.js';
import { palmMap, RIB, LENGTH, SIZE, TILE, SPAN } from '../client/js/render/palm-atlas.js';
import { woodline, woodlineAtlas } from '../client/js/render/woodline.js';

const hooks = registerHooks({
  resolve(s, ctx, next) {
    return next(s.startsWith('/shared/') ? new URL('..' + s, import.meta.url).href : s, ctx);
  },
});
Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 1080 } });
const { furnitureGeometry } = await import('../client/js/render/furniture.js');
const { Terrain } = await import('../client/js/render/terrain.js');
hooks.deregister();

function checkMesh(g, budget) {
  const { position, normal } = g.attributes;
  assert.ok(g.index.count > 0 && g.index.count <= budget * 3);
  assert.ok(g.index.array.every(i => i < position.count));
  for (const attr of Object.values(g.attributes)) {
    assert.equal(attr.count, position.count);
    assert.ok(attr.array.every(Number.isFinite));
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < 0.01);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < g.index.count; i += 3) {
    a.fromBufferAttribute(position, g.index.getX(i));
    b.fromBufferAttribute(position, g.index.getX(i + 1)).sub(a);
    v.fromBufferAttribute(position, g.index.getX(i + 2)).sub(a);
    assert.ok(b.cross(v).lengthSq() > 1e-18, 'collapsed face');
  }
}

test('coconut palms: lower bands retain all midrib attachments, tips and grounded height', () => {
  const builds = ['close', 'near', 'far'].map(coconutPalm);
  const ends = builds.map((g, tier) => {
    checkMesh(g, [4300, 1050, 300][tier]);
    const { position, aTint, uv } = g.attributes;
    assert.ok(g.boundingBox.min.y < -0.2 && g.boundingBox.max.y > 9);
    const result = [];
    for (let i = 0; i < position.count; i++) {
      if (!aTint.getX(i)) continue;
      const x = Math.round(uv.getX(i) * SIZE), y = Math.round(uv.getY(i) * SIZE);
      if ((x === RIB || x === RIB + LENGTH) && y % TILE === 8) {
        const p = new THREE.Vector3().fromBufferAttribute(position, i);
        if (x === RIB) assert.ok(p.y > 6.8 && Math.hypot(p.x - 1.1, p.z) < 0.18);
        result.push(p.toArray());
      }
    }
    assert.equal(result.length, 46);
    return result;
  });
  assert.deepEqual(ends[0], ends[1]);
  assert.deepEqual(ends[0], ends[2]);
});

test('each palm strip has a continuous rib and many independent leaflet tips', () => {
  const map = palmMap();
  assert.equal(map, palmMap());
  const alpha = (x, y) => map.image.data[(y * SIZE + x) * 4 + 3];
  for (let tile = 0; tile < 4; tile++) {
    let tips = 0, last = false;
    for (let x = RIB; x <= RIB + LENGTH; x++) {
      const y = tile * TILE + 8;
      assert.equal(alpha(x, y), 255);
      const blade = alpha(x, y + Math.floor(SPAN * 0.69)) > 0;
      if (blade && !last) tips++;
      last = blade;
    }
    assert.ok(tips > 12, 'comb collapsed into one solid surface');
  }
});

test('palm roots keep the same lean and spread through changing distance bands', () => {
  const mat = new THREE.MeshLambertMaterial({ map: palmMap() });
  const plant = { hero: coconutPalm('close'), near: coconutPalm('near'), far: coconutPalm('far'),
    heroR: 29, lodR: 108, share: 0.08, mat };
  const sc = { palm: { p: [12, 0, 10, 0.4, 1.1, 21, 0, 16, 0.4, 1.1], c: new Float32Array(6) } };
  const terrain = Object.assign(Object.create(Terrain.prototype), {
    cfg: { scatterR: 280, scatterCap: 9000, lodR: 70 }, kinds: { palm: plant }, group: new THREE.Group(),
    shown: new Set([1]), tiles: new Map([[1, { sc, x0: 0, z0: 0, S: 100 }]]),
  });
  terrain.buildPools();
  const sample = (y, band) => {
    terrain.fillPools({ x: 11, y, z: 9 }, true);
    const active = plant.pools.filter(p => p.im.count);
    assert.deepEqual(active.map(p => p.band), [band]);
    const im = active[0].im, matrices = im.instanceMatrix.array;
    assert.equal(im.count, 2);
    assert.notEqual(matrices[4], matrices[20]);
    assert.deepEqual(Array.from(matrices.slice(12, 15)), [12, 0, 10]);
    return matrices.slice(0, 32);
  };
  const first = sample(1, 'hero');
  assert.deepEqual(sample(57, 'near'), first);
  assert.deepEqual(sample(145, 'far'), first);
  assert.deepEqual(sample(1, 'hero'), first);
});

test('potted palms keep catalog height, tint and one opaque furniture batch', () => {
  for (const key of ['cafe_palm', 'royal_palm', 'planter_palm']) {
    const { geo, glass } = furnitureGeometry(key);
    checkMesh(geo, 7000);
    assert.ok(!glass);
    assert.equal(geo.boundingBox.min.y, 0);
    assert.ok(Math.abs(geo.boundingBox.max.y - CATALOG[key].h) < 0.08, key);
    const { aC, position } = geo.attributes;
    let tinted = 0;
    for (let i = 0; i < aC.count; i++) if (aC.getW(i) === 1) {
      assert.ok(position.getY(i) < 0.7, 'tint belongs to planter only');
      tinted++;
    }
    assert.equal(tinted > 0, !!CATALOG[key].tint);
  }
});

test('distant crowns have no crossed planes or lid, and no black fringe at any mip', () => {
  for (const species of ['tree', 'tree2', 'birch', 'conifer', 'bush']) {
    const g = woodline(species);
    checkMesh(g, 6);
    const { aTint, aProfile } = g.attributes;
    let canopyFaces = 0;
    for (let i = 0; i < g.index.count; i += 3) {
      const face = Array.from(g.index.array.slice(i, i + 3));
      const leaf = aTint.getX(face[0]) === 1;
      assert.ok(face.every(k => (aProfile.getX(k) > 0) === leaf));
      if (leaf) canopyFaces++;
    }
    assert.equal(canopyFaces, 2);
  }
  for (const texture of [woodlineAtlas(), palmMap()]) {
    assert.equal(texture.mipmaps.at(-1).width, 1);
    for (const { data } of texture.mipmaps) {
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 255 && data[i] + data[i + 1] + data[i + 2] < 45) dark++;
      }
      assert.equal(dark, 0, texture.name);
    }
  }
});
