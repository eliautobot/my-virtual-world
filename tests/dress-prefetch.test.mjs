// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

Object.assign(globalThis, { window: { devicePixelRatio: 1 }, localStorage: { getItem: () => null },
  matchMedia: () => ({ matches: false }), screen: { width: 1440, height: 810 } });
const { dressPrefetch } = await import('../client/js/render/abo-models.js');

test('furniture prefetch yields to a short idle window, preserves order and finishes even on timeouts', () => {
  const work = [], visited = [];
  window.requestIdleCallback = f => work.push(f);
  const lv = Array.from({ length: 36 }, (_, i) => i);
  const levels = lv.map(i => ({ get venue() { visited.push(i); return 'office'; } }));
  // A zero request limit still plans the floors but never starts a network request.
  dressPrefetch({ buildings: [{ lv }, { gone: true, lv }], levels }, 'high', 0);
  assert.deepEqual(visited, []);
  const timeout = { didTimeout: true, timeRemaining: () => 0 };
  work.shift()(timeout);
  assert.deepEqual(visited, [0]);
  work.shift()({ timeRemaining: () => 50 });
  assert.ok(visited.length > 1 && visited.length <= 13, 'a long idle period is still bounded');
  for (let i = 0; work.length && i < lv.length; i++) work.shift()(timeout);
  assert.equal(work.length, 0); assert.deepEqual(visited, lv);
});
