// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/client-paths.mjs';

Object.assign(globalThis, {
  window: { devicePixelRatio: 1 },
  localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }),
  screen: { width: 1440, height: 810 },
});
const { Buildings } = await import('../client/js/render/buildings.js');

function street(t) {
  const buildings = [0, -16, -60].map((z, idx) => ({
    idx, x: 0, z, w: 12, d: 14, type: 'office', lv: [idx], floors: 4, door: { x: 0, w: 2.4 },
  }));
  const levels = buildings.map(() => ({ items: [], walls: [], zones: [] }));
  const owner = Object.assign(Object.create(Buildings.prototype), {
    world: { buildings, levels },
    group: new THREE.Group(),
    doorT: new Float32Array(buildings.length),
    uni: { uStreet: { value: new THREE.Vector2(-1, -1) } },
  });
  const camera = new THREE.PerspectiveCamera();
  const app = {
    ready: true, stage: { camera, q: { name: 'high' } }, S: { focus: { b: -1 } },
    player: { state: 'walk' }, driving: { id: null },
  };
  const steps = [], idle = globalThis.requestIdleCallback;
  globalThis.requestIdleCallback = (fn) => steps.push(fn);
  t.after(() => {
    owner.street?.clear();
    owner.street?.mat.dispose();
    if (idle) globalThis.requestIdleCallback = idle;
    else delete globalThis.requestIdleCallback;
  });
  const tick = (z = 8) => {
    camera.position.set(0, 1.7, z);
    camera.updateMatrixWorld();
    owner.streetTick(app);
  };
  const drain = () => { while (steps.length) steps.shift()(); };
  return { owner, app, steps, tick, drain };
}

async function settleImport() {
  await import('../client/js/render/street-rooms.js');
  await new Promise(setImmediate);
}

test('street preview import waits for dismount, including boarding during the import', async (t) => {
  const { owner, app, tick } = street(t);
  app.driving.id = 42;
  tick();
  assert.ok(!owner.streetPending && !owner.street);
  app.driving.id = null;
  tick();
  assert.ok(owner.streetPending);
  app.player.state = 'drive';
  await settleImport();
  assert.ok(!owner.streetPending && !owner.street);
  tick();
  assert.ok(!owner.streetPending);
  app.player.state = 'walk';
  tick();
  await settleImport();
  assert.ok(owner.street);
});

test('boarding even between frames cancels idle builds, closes windows and pauses scans until exit', async (t) => {
  const { owner, app, steps, tick, drain } = street(t);
  tick();
  await settleImport();
  const r = owner.street;
  tick();
  drain();
  tick();
  const first = r.cache.get(0).mesh;
  assert.ok(first.visible && r.ids.x === 0);
  assert.equal(r.job.id, 1);
  app.driving.id = 42; // confirmed while parked, before the next frame
  drain();
  assert.equal(r.stats.built, 1);
  assert.equal(r.job, null);
  assert.deepEqual(r.wanted, []);
  assert.deepEqual(r.ids.toArray(), [-1, -1]);
  assert.ok(!first.visible);
  for (let i = 0; i < 60; i++) tick(8 - i);
  app.player.state = 'drive'; // still riding even without a local driving id
  app.driving.id = null;
  for (let i = 0; i < 60; i++) tick(-52);
  assert.equal(steps.length, 0);
  assert.deepEqual(r.wanted, []);
  assert.equal(r.stats.built, 1);
  app.player.state = 'walk';
  tick(-52);
  assert.equal(r.job.id, 2);
  drain();
  tick(-52);
  assert.ok(r.cache.get(2).mesh.visible);
  assert.equal(r.ids.x, 2);
  assert.equal(r.stats.built, 2);
});

test('rapid exit reuses the walking preview and stale callbacks cannot replace a new job', async (t) => {
  const { owner, app, steps, tick, drain } = street(t);
  tick();
  await settleImport();
  const r = owner.street;
  tick();
  drain();
  tick();
  const first = r.cache.get(0).mesh, stale = steps.shift();
  app.player.state = 'drive';
  tick();
  assert.ok(!first.visible && !r.job);
  app.player.state = 'walk';
  tick();
  const fresh = r.job;
  assert.ok(first.visible && fresh);
  stale();
  assert.equal(r.job, fresh);
  assert.equal(r.stats.built, 1);
  drain();
  tick();
  assert.equal(r.stats.built, 2);
  assert.ok(r.cache.get(1).mesh.visible);
});
