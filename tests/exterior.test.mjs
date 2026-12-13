// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSpec, ROOF_KINDS } from '../shared/edit.js';
import { normalizeRoofSigns, roofSignFace } from '../shared/signs.js';
import { FLOOR_H, GROUND_Y } from '../shared/constants.js';
import { startServer, ownerSession } from '../tools/lib/testserver.mjs';
import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  },
});
const { FB } = await import('../client/js/render/furniture.js');
const { canopyBank } = await import('../client/js/render/roofscape.js');
const { mansard, portal, screen } = await import('../client/js/render/envelope.js');
const THREE = await import('three');
const { QB } = await import('../client/js/render/qb.js');
const { profile, skin } = await import('../client/js/render/massing.js');
const { StreetRooms } = await import('../client/js/render/street-rooms.js');
hooks.deregister();

test('building finishes and displays survive validation; a display cannot clear moderation', () => {
  for (const style of ['cedar', 'terracotta', 'deco']) assert.equal(normalizeSpec({ style }).style, style);
  for (const roof of ['solar', 'skylight', 'mansard']) assert.ok(ROOF_KINDS.includes(roof));
  for (const display of ['digital', 'lightbox', 'print', 'unknown', '__proto__']) {
    const [s] = normalizeRoofSigns([{ display, edge: 'left' }], { keep: [{ blocked: 'hidden' }] });
    assert.equal(s.blocked, 'hidden');
    assert.equal(s.display, ['digital', 'lightbox'].includes(display) ? display : undefined);
    const f = roofSignFace({ w: 10, d: 12, x: 2, z: 18, rot: 31, floors: 6, base: 7 }, s);
    assert.ok(f.y > GROUND_Y + 7 + FLOOR_H * 6 && Math.hypot(f.x - 2, f.z - 18) < 5);
  }
});

test('roof forms scale to edited dimensions, portal hardware follows the door, no forced roof overlap', () => {
  for (const [w, d] of [
    [10, 10],
    [13, 17],
    [23.5, 14.5],
    [60, 50],
  ]) {
    const f = new FB(),
      B = { w, d, floors: 8, roofSigns: [{ edge: 'back' }], style: 'glass' },
      taken = [];
    const H = 8 * FLOOR_H;
    canopyBank(f, B, H, () => false, taken, true);
    assert.equal(f.o.P.length, 0);
    canopyBank(f, B, H, () => true, taken, false);
    assert.equal(taken.length, 1);
    mansard(f, B, H);
    screen(f, B, H, 0, 0, 1.2, 1.2);
    const roof = f.build().geo,
      box = roof.boundingBox;
    for (const a of Object.values(roof.attributes)) assert.ok(a.array.every(Number.isFinite));
    assert.ok(
      box.min.x >= -w / 2 - 0.2 && box.max.x <= w / 2 + 0.2 && box.min.z >= -d / 2 - 0.2 && box.max.z <= d / 2 + 0.2 && box.min.y >= H - 0.001,
    );
    const door = new FB();
    door.ext = { aH: [0, 0], aB: [1] };
    portal(door, B, 0, 2.4, d / 2, 0, 1, false);
    const { aH, position } = door.build().geo.attributes;
    assert.equal(aH.count, position.count);
    const offsets = new Set();
    for (let i = 0; i < aH.count; i++) {
      assert.equal(Math.abs(aH.getX(i)), 0);
      offsets.add(+aH.getY(i).toFixed(1));
    }
    assert.deepEqual(offsets, new Set([-1.2, 0, 1.2]));
  }
});

test('an exterior and a digital board save through normal edits and undo together', async () => {
  const s = await startServer({ population: 60 });
  try {
    const c = await ownerSession(s),
      world = async () => (await c.get('/api/world')).json.world;
    const w = await world(),
      b = w.buildings.findIndex((x) => x && !x.gone && !x.module && x.type !== 'park');
    const old = w.buildings[b];
    const r = await c.post('/api/edit', {
      ops: [
        { op: 'bld.set', b, style: 'deco', roofKind: 'mansard', colors: { trim: '#174053' } },
        { op: 'bld.signs', b, signs: [{ display: 'digital', edge: 'right', size: 'l', at: 0.5, cr: { title: 'Test studio' } }] },
      ],
    });
    assert.equal(r.status, 200, r.text);
    const next = (await world()).buildings[b];
    assert.equal(next.roofSigns[0].display, 'digital');
    assert.equal(next.style, 'deco');
    assert.equal(next.roofKind, 'mansard');
    assert.equal(next.colors.trim, '#174053');
    assert.equal((await c.post('/api/undo')).status, 200);
    const restored = (await world()).buildings[b];
    for (const key of ['style', 'roofKind', 'colors', 'roofSigns']) assert.deepEqual(restored[key], old[key]);
  } finally {
    await s.stop();
  }
});

test('the real outer wall folds at the bays without moving the entrance or flattening the normals', () => {
  const T = new THREE.Raycaster(),
    mat = new THREE.MeshBasicMaterial();
  for (const style of ['brick', 'concrete', 'classic', 'modern', 'cedar', 'terracotta', 'deco', 'stucco']) {
    const B = { style, floors: 14, seed: 311, type: 'office' },
      grid = { cw: 3, n: 6, off: 1 };
    const tiers = profile(B, 0, 20, grid);
    assert.ok(tiers.length && tiers.every((r) => r.y >= FLOOR_H && r.h > r.y && r.h <= B.floors * FLOOR_H));
    const q = new QB({ aB: 1, aK: 1, aS: 4, aF: 4, aDoor: 3, aWC: 3, aGC: 3, aTC: 3 });
    skin(
      q,
      B,
      [-10, 0],
      [0, 0, 1],
      20,
      GROUND_Y,
      GROUND_Y + B.floors * FLOOR_H,
      { aB: 77, aK: 0, aS: [0, 0, 0, 0], aDoor: [10, 2, 0], aWC: [1, 1, 1], aGC: [0.1, 0.2, 0.3], aTC: [0.9, 0.9, 0.9] },
      tiers,
    );
    const geo = q.build(),
      m = new THREE.Mesh(geo, mat);
    for (const a of Object.values(geo.attributes)) assert.ok(a.array.every(Number.isFinite));
    for (let i = 0; i < geo.attributes.normal.count; i++)
      assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(geo.attributes.normal, i).length() - 1) < 0.0001);
    const depth = (x, y) => {
      T.set(new THREE.Vector3(x, y, 4), new THREE.Vector3(0, 0, -1));
      const hit = T.intersectObject(m)[0];
      assert.ok(hit, style);
      return hit.point.z;
    };
    assert.equal(depth(0, 1), 0);
    const samples = Array.from({ length: 39 }, (_, i) => depth(-9.51 + i * 0.5, GROUND_Y + tiers[0].y + 0.48));
    assert.ok(Math.max(...samples) > 0.84 && Math.min(...samples) < 0.01, style);
    geo.dispose();
  }
  mat.dispose();
});
test('street views are capped, skip private units, invalidate changed floors and yield to focus', async () => {
  const buildings = Array.from({ length: 6 }, (_, idx) => ({
    idx,
    w: 12,
    d: 14,
    door: { x: 0, w: 2.4 },
    z: -idx * 16,
    x: 0,
    lv: [idx],
    floors: 4,
    type: 'office',
  }));
  const levels = buildings.map(() => ({ items: [{ t: 'cafe_table', x: 1, z: 3, r: 0.25 }], walls: [], zones: [] }));
  const owner = {
    world: { buildings, levels },
    group: new THREE.Group(),
    doorT: new Float32Array(6),
    uni: { uStreet: { value: new THREE.Vector2(-1, -1) } },
  };
  const camera = new THREE.PerspectiveCamera();
  const S = { focus: { b: -1 } },
    app = { stage: { camera, q: { name: 'medium' } }, S };
  const rooms = new StreetRooms(owner),
    oldIdle = globalThis.requestIdleCallback;
  const steps = [];
  globalThis.requestIdleCallback = (cb) => steps.push(cb);
  const update = () => {
    camera.updateMatrixWorld();
    for (let i = 0; i < 24; i++) {
      rooms.tick(app);
      while (steps.length) steps.shift()();
    }
  };
  try {
    for (let i = 0; i < 6; i++) {
      camera.position.set(0, 1.7, 8 - i * 16);
      update();
      assert.ok(rooms.cache.size <= 4);
      assert.ok(owner.group.children.filter((m) => m.visible).length <= 2);
      const mesh = rooms.cache.get(i).mesh;
      assert.ok(mesh.visible);
      assert.ok(mesh.geometry.index.count / 3 < 20000);
      assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      assert.equal(mesh.castShadow, false);
    }
    const old = rooms.cache.get(5).mesh.geometry;
    levels[5] = { ...levels[5], items: [] };
    update();
    assert.notEqual(rooms.cache.get(5).mesh.geometry, old);
    levels[5] = { ...levels[5], units: [{}] };
    update();
    assert.ok(!rooms.ids.toArray().includes(5));
    S.focus.b = 4;
    update();
    assert.deepEqual(rooms.ids.toArray(), [-1, -1]);
    assert.equal(owner.group.children.filter((m) => m.visible).length, 0);
  } finally {
    rooms.clear();
    rooms.mat.dispose();
    if (oldIdle) globalThis.requestIdleCallback = oldIdle;
    else delete globalThis.requestIdleCallback;
  }
  assert.equal(owner.group.children.length, 0);
});
