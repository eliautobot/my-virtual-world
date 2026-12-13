// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Raycaster, Vector3 } from 'three';
import { CATALOG } from '../shared/catalog.js';
import { fillCuts, surfacesOf } from '../shared/surfaces.js';

const { FURN_DEF, furnitureGeometry, streetGeometry, fillKey } = await import('../client/js/render/furniture.js');

function meshes({ geo, glass, parts = [] }) {
  return [geo, glass, ...parts.flatMap(p => [p.geo, p.glass])].filter(Boolean);
}

test('native catalog: complete, finite, indexed and cached, including glass and animated parts', () => {
  let triangles = 0, vertices = 0;
  for (const [type, def] of Object.entries(CATALOG)) {
    if (!def.fixed && !type.includes(':')) assert.equal(typeof FURN_DEF[type], 'function', type);
  }
  const types = Object.keys(FURN_DEF);
  assert.ok(types.length >= 285);
  for (const t of types) {
    assert.ok(CATALOG[t] && !t.includes(':'), t);
    const model = furnitureGeometry(t);
    assert.equal(furnitureGeometry(t), model);
    assert.ok(model.geo, t);
    for (const g of meshes(model)) {
      const { position, normal, aC } = g.attributes;
      assert.ok(position.count && normal.count === position.count && aC.count === position.count, t);
      for (const att of [position, normal, aC]) assert.ok(att.array.every(Number.isFinite), t);
      assert.ok(g.index.count > 0 && g.index.count % 3 === 0, t);
      assert.ok(g.index.array.every(n => n < position.count), t);
      triangles += g.index.count / 3;
      vertices += position.count;
    }
  }
  // One copy of each, not all rooms at once. Leave room for additions within the pre-detail budget.
  assert.ok(triangles < 1850 * types.length, String(triangles));
  assert.ok(vertices < 2050 * types.length, String(vertices));
});

test('vending and printer fit existing plans, keep batch counts and use simpler street meshes', () => {
  for (const [t, batches, budget] of [['vending', 2, 3000], ['printer', 1, 1200]]) {
    const detail = meshes(furnitureGeometry(t)), [x0, z0, x1, z1] = CATALOG[t].rect;
    assert.equal(detail.length, batches);
    const tris = detail.reduce((n, g) => n + g.index.count / 3, 0);
    assert.ok(tris < budget, t);
    assert.ok(streetGeometry(t).index.count / 3 < tris, t);
    for (const g of detail) {
      const { min, max } = g.boundingBox;
      assert.ok(min.x >= x0 - .001 && min.z >= z0 - .001 && max.x <= x1 + .001 && max.z <= z1 + .001, t);
      assert.ok(min.y >= -.001, t);
    }
  }
});

test('tabletops, cabinet edges and seats still physically support their placement anchors', () => {
  const seats = { dining_table: .46, cafe_table: .46, cafe_table4: .46, desk_home: .46, bar_counter: .745, bed_single: .575, bed_double: .575 };
  for (const t of ['kitchen', 'counter', 'fridge', 'wardrobe', 'nightstand', 'cafe_counter', 'picnic_table', ...Object.keys(seats)]) {
    const mesh = new Mesh(furnitureGeometry(t).geo);
    const check = (x, y, z) => {
      const ray = new Raycaster(new Vector3(x, y + .2, z), new Vector3(0, -1, 0));
      assert.ok(ray.intersectObject(mesh).some(h => Math.abs(h.point.y - y) < .003), t + ' at ' + [x, y, z]);
    };
    for (const s of surfacesOf({ t })) {
      for (const u of [.025, .5, .975]) for (const v of [.025, .5, .975]) {
        const x = s.x0 + (s.x1 - s.x0) * u, z = s.z0 + (s.z1 - s.z0) * v;
        if (!s.keep.some(([l, b, r, f]) => x > l && x < r && z > b && z < f)) check(x, s.y, z);
      }
    }
    // Probe seams missed by a regular sampling grid.
    if (t === 'wardrobe') check(0, 2.05, .243);
    if (t === 'picnic_table') for (let i = 0; i < 4; i++) check(0, .76, -.2375 + i * .155);
    if (seats[t]) for (const slot of CATALOG[t].slots) check(slot.x, seats[t], slot.z);
  }
});

test('placing a good clears complete packages, not their neighbors or the uncut cache', () => {
  const [prop] = Object.entries(CATALOG).find(([t, { rect: r }]) => t.includes(':') && r[2]-r[0] < .06 && r[3]-r[1] < .07);
  for (const [t, x, depth, radius] of [['shop_shelf', .08, .177, .073], ['shoe_wall', .23, .01, .155], ['display', .085, .226, .073]]) {
    const base = furnitureGeometry(t);
    for (const [s, surface] of surfacesOf({ t }).entries()) {
      if (!surface.fill) continue;
      const z = surface.side === 'b' ? -depth : depth;
      const key = fillKey(t, fillCuts({ t, on: [{ s, x, z, t: prop, r: 0 }] }));
      const cut = furnitureGeometry(key);
      assert.ok(cut.geo.index.count < base.geo.index.count, t);
      assert.equal(furnitureGeometry(t), base);
      assert.equal(furnitureGeometry(key), cut);
      const p = cut.geo.attributes.position;
      let neighbor = false;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) - surface.y;
        if (y <= .015 || y >= .285 || Math.abs(p.getZ(i) - z) >= .105) continue;
        assert.ok(Math.abs(p.getX(i) - x) >= radius, t + ' left part of a package behind');
        if (Math.abs(p.getX(i) + x) < radius) neighbor = true;
      }
      assert.ok(neighbor, t);
    }
  }
});
