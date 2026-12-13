// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CATALOG, USE_ID } from '../shared/catalog.js';
import { ctxOf } from '../shared/constants.js';
import { PROP } from '../shared/anims.js';
import { encodePlans, decodePlans, F_HIDDEN, F_TRAVEL } from '../shared/proto.js';

const { FurnitureMotion, OPERATED } = await import('../client/js/render/furniture-motion.js');
const { furnitureGeometry, fillKey } = await import('../client/js/render/furniture.js');
const { CLIP } = await import('../client/js/render/anim.js');

const ctx = ctxOf(17, 2);
function room(type, n = 1, key = type) {
  const group = new THREE.Group(), mat = new THREE.MeshBasicMaterial();
  const entries = Array.from({ length: n }, (_, id) => ({
    t: type, id, x: id, y: 7, z: 1, yaw: -1.2, b: 17, f: 2, nativeKey: key, ims: [], c: '#97aeb8',
  }));
  const foc = { entries }, park = { entries: [] };
  const motion = new FurnitureMotion({ group, foc, park, glassMat: mat });
  const g = furnitureGeometry(key);
  assert.ok(g.geo && !g.parts, type);
  const shared = [g.geo, g.glass].filter(Boolean).map(geo => {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    group.add(mesh);
    for (const e of entries) {
      const m = new THREE.Matrix4().makeRotationY(e.yaw).setPosition(e.x, e.y, e.z);
      mesh.setMatrixAt(e.id, m);
      mesh.setColorAt(e.id, new THREE.Color(e.c));
      e.ims.push([mesh, e.id]);
    }
    return { mesh, matrices: mesh.instanceMatrix.array.slice(), pos: geo.attributes.position.array.slice() };
  });
  const app = { stage: { camera: { position: { x: 0, y: 8, z: 0 } } } };
  const tick = t => motion.update(app, t);
  function restored() {
    assert.equal(motion.active.size, 0);
    assert.equal(group.children.length, shared.length);
    for (const { mesh, matrices, pos } of shared) {
      assert.deepEqual(mesh.instanceMatrix.array, matrices);
      assert.deepEqual(mesh.geometry.attributes.position.array, pos);
      for (const e of entries) assert.ok(e.ims.some(([m, i]) => m === mesh && i === e.id));
    }
  }
  return { app, group, motion, entries, shared, tick, restored, foc, park };
}

function operate(e, k = 0) {
  const slot = CATALOG[e.t].slots[k], c = Math.cos(e.yaw), s = Math.sin(e.yaw);
  return {
    x: e.x + c * slot.x + s * slot.z, y: e.y + (slot.y || 0), z: e.z + c * slot.z - s * slot.x,
    yaw: e.yaw + slot.yaw, ctx, ph: 0, active: true, state: 'use', useClip: CLIP[slot.anim],
    slot: { type: e.t, slotIndex: k, furniture: e.id },
  };
}

test('all operated native slots: finite moving ranges on private buffers; exact return to the shared instance', () => {
  for (const t of OPERATED) {
    const { app, entries, motion, tick, restored, shared } = room(t, 2);
    const e = entries[1];
    for (const [k, slot] of CATALOG[t].slots.entries()) {
      if (slot.use === 'eat') continue;
      const tag = t + ':' + k;
      const P = app.player = operate(e, k);
      assert.ok(Number.isInteger(P.useClip) && Number.isInteger(USE_ID[slot.use]), tag);
      tick(0);
      const op = motion.active.get(e);
      assert.ok(op?.ranges.length, tag);
      for (const { im } of op.links) {
        assert.notEqual(im.geometry, shared[0].mesh.geometry);
        // Steam or water can introduce glass even on a solid-only idle mesh.
        assert.deepEqual(im.instanceMatrix.array, shared[0].matrices.slice(16), tag);
      }
      for (const { mesh, matrices } of shared) assert.deepEqual(mesh.instanceMatrix.array.slice(0, 16), matrices.slice(0, 16), tag);
      let changed = false;
      for (let i = 1; i <= 32; i++) {
        P.ph = i / 33;
        tick(i * 0.108);
        for (const r of op.ranges) {
          assert.ok(r.start >= 0 && r.end > r.start && r.end <= r.pos.array.length, tag);
          assert.ok(r.pos.array.subarray(r.start, r.end).every(Number.isFinite), tag);
          assert.ok(r.norm.array.subarray(r.start, r.end).every(Number.isFinite), tag);
          if (r.hidden || !r.last.equals(identity)) changed = true;
        }
      }
      assert.ok(changed, tag);
      P.state = 'walk';
      tick(4);
      restored();
    }
  }
});
const identity = new THREE.Matrix4();

test('no response while approaching, walking past, in the wrong slot, or looking at an imported replacement', () => {
  const { app, entries: [e], tick, restored, motion, foc } = room('vending');
  for (const wrong of [{ state: 'walk' }, { active: false }, { x: 1 }, { y: 0 }, { yaw: 0 },
    { ctx: ctx + 1 }, { useClip: CLIP.idle }, { slot: { furniture: 1 } }, { tween: {} }]) {
    app.player = { ...operate(e), ...wrong };
    tick(0); restored();
  }
  motion.clear(foc);
  e.look = { parts: [{}] };
  app.player = operate(e);
  tick(0); restored();
});

test('simulated plan users: only a stationary matching activity on this floor animates the machine', () => {
  const { app, motion, entries: [e], tick, restored } = room('printer');
  const { x, y, z, yaw, useClip: anim } = operate(e);
  const plans = [], a = app.agents = { operators: [0], net: { plans, simNow: () => 1 }, k: [0], ctx: [ctx],
    rx: [x], ry: [y], rz: [z], frame: 1, last: [1], lph: [0.2] };
  const plan = { sx: x, sy: y, sz: z, base: 0, segs: [{ dur: 20, x, y, z, yaw, ctx, anim, use: USE_ID.print }] };
  decodePlans(encodePlans([[0, plan]]), (i, p) => { plans[i] = p; });
  for (const flag of [F_HIDDEN, F_TRAVEL]) {
    plans[0].flags[0] = flag; tick(0); restored();
  }
  plans[0].flags[0] = 0;
  plans[0].use[0] = USE_ID.snack; tick(0); restored();
  plans[0].use[0] = USE_ID.print;
  tick(0); tick(1.4);
  const op = motion.active.get(e);
  assert.ok(!op.ranges.find(r => r.name === 'print').hidden);
  assert.equal(op.stations[0].u, 0.2);
  a.operators = []; tick(1.45); assert.equal(motion.active.size, 1);
  tick(1.8); restored();
});

test('visitor props and movement survive another operator working at the same kitchen', () => {
  const { app, entries: [e], tick, motion, restored } = room('kitchen');
  app.player = operate(e);
  const extra = operate(e, 1);
  const visitor = { pid: 24, extra, useClip: extra.useClip, ctx };
  app.remote = { drawn: [visitor] };
  for (const flag of ['gone', 'observing', 'driving']) {
    visitor[flag] = true; tick(0);
    assert.equal(motion.active.get(e).stations.length, 1);
    visitor[flag] = false;
  }
  tick(0.25);
  const op = motion.active.get(e);
  assert.deepEqual(op.stations.map(s => s.slot.use), ['wash', 'cook']);
  for (const s of op.stations) assert.ok(op.ranges.some(r => r.c === s));
  app.player.active = false; tick(0.5);
  assert.equal(motion.active.get(e).stations[0].slot.use, 'cook');
  visitor.useClip = -1; tick(1); restored();
});

test('remote picks up the catalog prop and releases it; hidden items and closed rooms release immediately', () => {
  const { app, entries: [e], tick, motion, restored, foc } = room('bookshelf');
  const extra = operate(e);
  const visitor = { pid: 123, extra, useClip: extra.useClip, ctx };
  app.remote = { drawn: [visitor] };
  tick(0); tick(0.5); assert.equal(extra.prop, PROP.book);
  e._hid = true; tick(0.6); restored(); assert.equal(extra.prop, 0);
  e._hid = false; tick(0.8); assert.ok(motion.active.has(e));
  motion.clear(foc); restored();
  assert.ok(!motion.levels.has(foc));
});

test('low detail budget: cap concurrent starts, keep the local player, no repeated rebuild on a small camera move', () => {
  const { app, entries, tick, motion, foc, restored } = room('desk', 25);
  app.stage.q = { name: 'low' };
  app.remote = { drawn: entries.slice(0, -1).map(e => {
    const extra = operate(e);
    return { pid: e.id + 1, extra, ctx, useClip: extra.useClip };
  }) };
  tick(0); assert.equal(motion.active.size, 2);
  for (let i = 1; i < 9; i++) tick(i / 10);
  assert.equal(motion.active.size, 10);
  const first = motion.active.get(entries[0]);
  app.player = operate(entries.at(-1)); app.stage.camera.position.x += 0.1;
  tick(1);
  assert.ok(motion.active.has(entries.at(-1)));
  assert.ok(first && first === motion.active.get(entries[0]));
  assert.equal(motion.active.size, 10);
  motion.clear(foc); restored();
});

test('a custom shelf clearing does not have default books reinserted during browsing', () => {
  const key = fillKey('bookshelf', [[0.88, 1.23, -0.77, -0.2, 0.77, 0.2]]);
  const { app, entries: [e], motion, tick } = room('bookshelf', 1, key);
  app.player = operate(e); tick(0);
  assert.equal(motion.active.get(e).ranges.length, 0);
});

test('each occupied cushion is independent and shares just one active mesh', () => {
  const { app, entries: [e], motion, tick, restored } = room('sofa_l');
  app.player = operate(e, 3);
  app.remote = { drawn: [0, 1, 2].map(k => {
    const extra = operate(e, k);
    return { pid: 51 + k, extra, useClip: extra.useClip, ctx };
  }) };
  tick(0); tick(1);
  const all = motion.active.get(e);
  assert.equal(all.links.length, 1);
  assert.deepEqual(all.ranges.map(r => r.c.index), [0, 1, 2, 3]);
  app.remote.drawn.reverse(); tick(1.05);
  assert.ok(motion.active.get(e) === all);
  app.remote.drawn.splice(1, 1); tick(1.1);
  assert.deepEqual(motion.active.get(e).ranges.map(r => r.c.index), [0, 2, 3]);
  app.remote.drawn = []; app.player = null; tick(2); restored();
});

test('restaurant workstations yield to the active minigame; resume outside it', () => {
  const { app, entries: [e], motion, tick, restored } = room('ou_wok');
  app.player = operate(e);
  tick(0); tick(1);
  assert.ok(motion.active.has(e));
  app.orderUp = { game: {} }; tick(1.01); restored();
  app.orderUp.game = null; tick(1.02);
  assert.ok(motion.active.has(e));
});

test('park furniture responds from the street without indexing the same slot on another floor', () => {
  const { app, entries, motion, tick, restored, park, foc } = room('pingpong');
  park.entries = entries; foc.entries = [];
  app.player = { ...operate(entries[0]), ctx: -1 };
  tick(0); tick(1);
  assert.ok(motion.active.has(entries[0]));
  motion.clear(foc);
  assert.ok(motion.active.has(entries[0]));
  motion.clear(park); restored();
});

test('the vending gesture reaches the rotated keypad without changing player coordinates or moving while idle', () => {
  const { app, entries: [e], tick } = room('vending');
  const player = app.player = { ...operate(e), extra: { app: 28 } };
  const original = structuredClone(player);
  const panelReach = new Map();
  app.agents = { panelReach, chars: { bodyScale: () => [1, 1], gripPoint: () => [0.05, 1.14, 0.395] } };
  tick(0); tick(0.45);
  const { dx, dz, turn, w } = panelReach.get(28);
  const yaw = player.yaw - turn;
  const x = player.x + dx + 0.05 * Math.cos(yaw) + 0.395 * Math.sin(yaw);
  const z = player.z + dz - 0.05 * Math.sin(yaw) + 0.395 * Math.cos(yaw);
  const m = new THREE.Vector3(x - e.x, 0, z - e.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), -e.yaw);
  assert.ok(Math.abs(m.x - 0.344) < 0.01 && Math.abs(m.z - 0.425) < 0.01);
  assert.equal(w, 1);
  assert.deepEqual(player, original);
  player.state = 'walk'; tick(0.55);
  assert.equal(panelReach.size, 0);
});

test('work and reading plans can name the purpose rather than the device; exact action and location still required', () => {
  for (const [type, purpose] of [['bookshelf', 'read'], ['printer', 'work'], ['reception', 'buy'], ['ou_griddle', 'staff']]) {
    const { tick, entries: [e], motion } = room(type);
    tick(0);
    const { x, y, z, yaw, useClip } = operate(e, type === 'reception' ? 1 : 0);
    assert.ok(motion.match(ctx, x, y, z, yaw, useClip, USE_ID[purpose]), type);
    assert.ok(!motion.match(ctx, x, y, z, yaw, CLIP.walk, USE_ID[purpose]));
  }
});
