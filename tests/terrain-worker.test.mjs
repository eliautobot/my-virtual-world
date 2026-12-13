// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Island, defaultIsland, CHUNK_M, CELL_M } from '../shared/terrain.js';

// Use the actual worker entry, including the browser's transfer semantics.
const hooks = registerHooks({ resolve(spec, ctx, next) {
  return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
} });
globalThis.self = {};
const replies = [];
globalThis.postMessage = (m, transfer) => replies.push(structuredClone(m, { transfer }));
await import('../client/js/render/terrain.worker.js');
hooks.deregister();
const send = data => self.onmessage({ data });
function take(op) {
  const m = replies.shift();
  assert.equal(m?.op, op, m?.error);
  return m;
}

test('two-cell normal taps match the full island at roads, graded pads, ponds and mountain edges', () => {
  const params = defaultIsland();
  params.edits = [{ kind: 'pond', id: 'te-200', x: -2680, z: -1510, r: 17, level: 6, depth: 3, soft: 0.25 }];
  const pads = [{ x: -2730, z: -1520, y: 21, hw: 12, hd: 8, rot: 0.32, blend: 28 }];
  const roads = [{ id: 'first', profile: 'two-lane', pts: [-2950, -2450].map(x => ({ x: x * 1e6, z: -1560 * 1e6 })) }];
  const reference = new Island(params, { pads, roads, bridgesAsGround: false });
  send({ op: 'init', params, pads, roads, hole: params.city });
  take('ready');
  const sites = [{ x: -2710, z: -1530 }, { x: 2450, z: -2400 },
    ...[reference.lakes.find(k => k.tarn), reference.lakes.find(k => k.pool)].filter(Boolean)];
  for (const p of sites) for (const level of [0, 1]) {
    const n = level ? 50 : 25, S = CHUNK_M * 2 ** level, d = S / n, e = CELL_M;
    const tx = Math.floor(p.x / S), tz = Math.floor(p.z / S);
    send({ op: 'tile', id: [level, tx, tz].join(':'), level, tx, tz, n, gm: 32 });
    const { pos, nrm } = take('tile');
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = tx * S + i * d, z = tz * S + j * d, k = (j * (n + 1) + i) * 3;
      const nx = (reference.height(x - e, z) - reference.height(x + e, z)) / (2 * e);
      const nz = (reference.height(x, z - e) - reference.height(x, z + e)) / (2 * e);
      const scale = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
      assert.equal(pos[k + 1], Math.fround(reference.height(x, z)));
      assert.equal(nrm[k], Math.fround(nx * scale));
      assert.equal(nrm[k + 1], Math.fround(scale));
      assert.equal(nrm[k + 2], Math.fround(nz * scale));
    }
  }
});

test('a queued depth pass lets near tiles through and cannot mix old and edited ground', t => {
  // Simulate a slow device without relying on a particular test machine's wall clock.
  let clock = 0;
  const queue = [];
  t.mock.method(performance, 'now', () => (clock += 10));
  t.mock.method(globalThis, 'setTimeout', callback => queue.push(callback));
  const params = defaultIsland();
  send({ op: 'init', params, hole: params.city });
  take('ready');
  const request = { op: 'depth', id: 'depthN', size: 512, x0: 0, z0: 0, n: 65 };
  send(request);
  assert.equal(queue.length, 1);
  send({ op: 'tile', id: '0:8:2', level: 0, tx: 8, tz: 2, n: 25 });
  take('tile');
  send({ op: 'ground', params: { ...params, plainY: -3.4 } });
  const drain = () => {
    for (let i = 0; queue.length && i < 20; i++) queue.shift()();
    assert.equal(queue.length, 0);
    return take('depth');
  };
  const result = drain();
  assert.equal(result.px.length, 2 * request.n ** 2);
  assert.equal(result.px[0], 0x3c00); // First sample after edit: one metre of water, half precision.
  send(request);
  assert.deepEqual(result, drain());
  assert.equal(replies.length, 0);
});
