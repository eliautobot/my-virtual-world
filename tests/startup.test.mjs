// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// The client's real state, account and HTTP readers with isolated, deterministic responses.
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
globalThis.matchMedia = () => ({ matches: true });
function visit(t, canView, status = 200) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push([path, options.cache]);
    if (path === '/api/auth/me') return Response.json({ caps: { 'world.view': canView } });
    if (path === '/api/world') return Response.json({ world: { version: 9 } }, { status });
    return Response.json({ people: [] });
  });
  return calls;
}

test('loader and renderer share one permission check and snapshot pair', async t => {
  const calls = visit(t, true);
  const early = await import('../client/js/core/startup.js?open');
  await early.accountReady;
  const main = await import('../client/js/core/startup.js?open');
  assert.equal(early, main);
  assert.deepEqual(calls, ['/api/auth/me', '/api/world', '/api/people'].map(path => [path, 'no-store']));
  assert.deepEqual(await main.takeCity(), [{ world: { version: 9 } }, { people: [] }]);
});

test('a private world asks for sign-in without fetching the snapshot', async t => {
  const calls = visit(t, false);
  const start = await import('../client/js/core/startup.js?closed');
  await assert.rejects(start.takeCity(), { status: 401 });
  assert.deepEqual(calls, [['/api/auth/me', 'no-store']]);
});

test('a denied early snapshot reaches the normal sign-in handler, even after a delay', async t => {
  visit(t, true, 403);
  const start = await import('../client/js/core/startup.js?revoked');
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(start.takeCity(), { status: 403 });
});

test('the driving engine stays off the initial module graph and a simultaneous preload and drive share one world', async () => {
  const eager = [];
  const hooks = registerHooks({ resolve(spec, ctx, next) {
    if (spec.includes('rapier3d') || spec.includes('vehicle-local')) eager.push(spec);
    return next(spec, ctx);
  } });
  let getLocalSim;
  try { ({ getLocalSim } = await import('../client/js/player/drive-physics.js')); }
  finally { hooks.deregister(); }
  assert.deepEqual(eager, []);
  const { defaultIsland } = await import('../shared/terrain.js');
  const world = { grid: { nx: 1, nz: 1, bw: 70, bd: 70, road: 12 }, buildings: [], terrain: defaultIsland() };
  const [a, b] = await Promise.all([getLocalSim(world), getLocalSim(world)]);
  try {
    assert.equal(a, b);
    assert.equal(a.stepSeconds, (await import('../shared/vehicle-local.js')).LOCAL_STEP);
    assert.ok(a.statics.bodies.length > 0);
  } finally { a.dispose(); if (b !== a) b.dispose(); }
});
