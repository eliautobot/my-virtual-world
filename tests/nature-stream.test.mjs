// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Run the real terrain worker synchronously, including transfers (sender arrays become detached).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { defaultIsland, CHUNK_M, Island } from '../shared/terrain.js';
import { snowLineAt, SNOW_LINE } from '../shared/biome.js';
import { fieldPlant } from '../client/js/render/field-plants.js';

const hooks = registerHooks({ resolve(spec, ctx, next) {
  return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
} });
globalThis.self = {};
let reply;
globalThis.postMessage = (m, transfer) => { reply = structuredClone(m, { transfer }); };
await import('../client/js/render/terrain.worker.js');
hooks.deregister();
const base = defaultIsland(), x = -2700, z = -1500;
const tile = { id: 'centre', level: 0, tx: Math.floor(x / CHUNK_M), tz: Math.floor(z / CHUNK_M), n: 50, gm: 48 };
function run(op, options) {
  reply = null;
  self.onmessage({ data: { op, ...options } });
  if (op === 'ground' && !reply) return;
  assert.ok(reply && !reply.error, reply?.error ?? 'worker response');
  return reply;
}
run('init', { params: base, hole: base.city, noiseTex: true });
function build(edits, cold = false) {
  run('ground', { params: { ...base, edits } });
  const map = cold ? null : run('tile', tile);
  const detail = run('detail', { ...tile, scatter: true });
  return { map, detail };
}
function trees(sc) {
  const points = [];
  for (const kind of ['tree', 'tree2', 'conifer', 'birch', 'bush']) {
    const a = sc[kind]?.p || [];
    for (let i = 0; i < a.length; i += 5) if (Math.hypot(a[i]-x, a[i+2]-z) < 35) points.push([a[i], a[i+2]]);
  }
  return points;
}

test('brush replay rebuilds the canopy, ground map and habitat together; undo is deterministic', () => {
  const plant = { kind: 'plant', id: 'woods', r: 92, soft: 0.4, x, z };
  const clear = { ...plant, kind: 'clear', id: 'glade', r: 52 };
  const wood = build([plant]), glade = build([plant, clear]), undo = build([plant]);
  assert.ok(trees(wood.detail.scatter).length > 20);
  assert.equal(trees(glade.detail.scatter).length, 0);
  const undergrowth = ({ detail }) => {
    const p = detail.scatter.fern?.p || [];
    let count = 0;
    for (let i = 0; i < p.length; i += 5) if (Math.hypot(p[i]-x, p[i+2]-z) < 30) count++;
    return count;
  };
  assert.ok(undergrowth(wood) > 15, 'ferns grow in the new understory');
  assert.equal(undergrowth(glade), 0, 'ferns retreat when clearing');
  assert.ok(wood.detail.hab.forest.length > 0);
  assert.ok(glade.detail.hab.meadow.length > 0);
  assert.notDeepEqual(wood.map.gmA, glade.map.gmA);
  assert.deepEqual(wood.map.gmA, undo.map.gmA);
  assert.deepEqual(wood.detail.scatter, undo.detail.scatter);
  assert.deepEqual(wood.detail.scatter, build([plant], true).detail.scatter, 'cache eviction has no visual effect');
});

test('planting across a field seam replaces corn on both sides, and undo restores every stalk', () => {
  const cx = -19 * CHUNK_M, cz = 646;
  const plant = { kind: 'plant', id: 'field', x: cx, z: cz, r: 25, soft: 0.25 };
  const both = edits => {
    run('ground', { params: { ...base, edits } });
    return [-20, -19].map(tx => {
      const req = { ...tile, tx, tz: Math.floor(cz / CHUNK_M), id: 'field' + tx };
      const { gmB, gm } = run('tile', req);
      const sc = run('detail', { ...req, scatter: true }).scatter;
      const k = Math.round((cz / CHUNK_M - req.tz) * gm) * (gm + 1) + (tx === -20 ? gm : 0);
      const nearby = kind => {
        const p = sc[kind]?.p || [], pts = [];
        for (let i = 0; i < p.length; i += 5)
          if (Math.hypot(p[i]-cx, p[i+2]-cz) < 18) pts.push([p[i], p[i+2]]);
        return pts;
      };
      return { farm: gmB[k * 4], corn: nearby('maize'), woody: ['tree', 'tree2', 'birch', 'bush'].flatMap(nearby) };
    });
  };
  const field = both([]);
  for (const side of field) {
    assert.equal(side.farm, 255);
    assert.ok(side.corn.length > 60);
  }
  for (const side of both([plant])) {
    assert.equal(side.farm, 0);
    assert.equal(side.corn.length, 0);
    assert.ok(side.woody.length);
  }
  assert.deepEqual(both([]), field);
});

test('snowline encoded in the existing texture follows the shared elevation, including negative tiles', () => {
  const m = run('tile', tile);
  const { gm, x0, z0 } = m;
  for (let j = 0; j <= gm; j++) for (let i = 0; i <= gm; i++) {
    const b = m.gmB[(j*(gm+1)+i)*4+3];
    const expected = snowLineAt(x0+CHUNK_M*i/gm, z0+CHUNK_M*j/gm);
    assert.ok(Math.abs(expected-(SNOW_LINE+(b/255-0.5)*80)) <= 40/255+1e-6);
  }
});

test('a carved pond admits flowers along the bank but keeps terrestrial roots out of its analytic basin', () => {
  const cx = -3000, cz = -3200, level = new Island(base).height(cx,cz) - 0.6;
  const params = { ...base, edits: [
    { id: 'te-800', kind: 'plant', x: cx, z: cz, r: 75, soft: 0.3 },
    { id: 'te-801', kind: 'pond', x: cx, z: cz, r: 27, soft: 0.32, depth: 2, level }
  ] };
  const island = new Island(params);
  assert.equal(island.waterAt(cx,cz)?.kind, 'lake');
  run('ground', { params });
  let bankFlowers = 0;
  for (const tx of [-26,-25]) for (const tz of [-27,-26]) {
    const req = { ...tile, tx, tz, id: 'pond-' + tx + '-' + tz, gm: 96 };
    run('tile',req);
    const sc = run('detail', { ...req, scatter: true }).scatter;
    for (const kind of ['grass','flower','fern']) {
      const p = sc[kind]?.p || [];
      for (let i = 0; i < p.length; i += 5) {
        const x = p[i], z = p[i+2];
        if (Math.hypot(x-cx,z-cz) > 39) continue;
        assert.equal(island.waterAt(x,z), null, kind + ' at ' + x + ',' + z);
        if (kind === 'flower') bankFlowers++;
      }
    }
  }
  assert.ok(bankFlowers > 5);
});

test('crop prototypes are finite, indexed and inexpensive enough to instance', () => {
  for (const k of ['maize', 'sunflower', 'ears']) {
    const g = fieldPlant(k), p = g.attributes.position;
    assert.ok(g.index.count && g.index.count <= 180);
    for (const a of Object.values(g.attributes)) {
      assert.equal(a.count, p.count);
      assert.ok(a.array.every(Number.isFinite));
    }
    assert.ok(g.index.array.every(i => i < p.count));
    g.computeBoundingBox();
    assert.ok(g.boundingBox.max.y > 1 && g.boundingBox.max.y < 3);
  }
});
