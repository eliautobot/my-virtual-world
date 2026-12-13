// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import { FLOOR_H } from '../shared/constants.js';

const hooks = registerHooks({
  resolve(spec, ctx, next) {
    return next(spec.startsWith('/shared/') ? new URL('..' + spec, import.meta.url).href : spec, ctx);
  },
});
const { FB } = await import('../client/js/render/furniture.js');
const { awning, coping, mansard, portal } = await import('../client/js/render/envelope.js');
const { architecture, profile, windowTrim, facadeCols, FACADE } = await import('../client/js/render/massing.js');
const { autoSolar, canopyBank, garden, patio, arrays } = await import('../client/js/render/roofscape.js');
const { roofSpace, openArea, terracePlan } = await import('../client/js/render/roof-plan.js');
hooks.deregister();

const mat = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
const up = [0, 1, 0],
  down = [0, -1, 0];
const mesh = (f) => {
  const { geo } = f.build();
  for (const a of Object.values(geo.attributes)) assert.ok(a.array.every(Number.isFinite));
  return new THREE.Mesh(geo, mat);
};
function hit(m, p, dir) {
  const ray = new THREE.Raycaster(new THREE.Vector3(...p), new THREE.Vector3(...dir).normalize());
  const hits = ray.intersectObject(m);
  assert.ok(hits.length, 'missing face from ' + p + ' along ' + dir);
  return hits[0].point;
}
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.0001, actual + ' != ' + expected);
const grid = (s, w) => {
  const cw = s === 0 ? 1.5 : 2.8;
  const n = Math.floor((w - 1) / cw);
  return { cw, n, off: (w - cw * n) / 2 };
};

test('glass stays planar over all bays and seeds; no peak or loose fin above the coping', () => {
  for (const [style, sty] of [
    ['glass', 0],
    ['classic', 4],
    ['deco', 4],
    ['brick', 1],
    ['modern', 3],
  ]) {
    for (const [w, d, floors] of [
      [10, 10, 1],
      [18.4, 12, 3],
      [41, 27, 18],
      [60, 38, 48],
    ]) {
      const H = floors * FLOOR_H;
      for (let seed = 1; seed <= 6; seed++) {
        const B = { w, d, style, seed, floors, type: 'office', roofKind: 'hvac' };
        if (style === 'glass')
          for (let side = 0; side < 4; side++) {
            const span = side % 2 ? d : w;
            assert.deepEqual(profile(B, side, span, grid(0, span)), []);
          }
        const f = new FB();
        architecture(f, B, sty, grid, H, false);
        const box = mesh(f).geometry.boundingBox;
        close(box.max.y, H + (style === 'glass' ? 0.625 : 1.025));
        if (style === 'glass') {
          assert.ok(box.max.x <= w / 2 + 0.421 && box.max.z <= d / 2 + 0.421);
          assert.ok(box.min.x >= -w / 2 - 0.421 && box.min.z >= -d / 2 - 0.421);
        }
      }
    }
  }
});

test('the rim is continuous over the mitres; tile has both a soffit and an inside wall', () => {
  for (const [w, d] of [
    [10, 10],
    [19.35, 12.8],
    [60, 35],
  ]) {
    const B = { w, d, style: 'terracotta', roofKind: 'garden' },
      f = new FB();
    coping(f, B, 0);
    const m = mesh(f);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        for (const gap of [-0.06, -0.002, 0.002, 0.06]) {
          const x = a * (w / 2 + 0.38 + gap),
            z = b * (d / 2 + 0.38);
          const low = hit(m, [x, 0, z], up),
            high = hit(m, [x, 3, z], down);
          close(low.y, 0.34);
          assert.ok(high.y > 0.77 && high.y < 0.94);
        }
        close(hit(m, [0, 0.42, 0], [a, 0, 0]).x, a * (w / 2 - 0.7));
        close(hit(m, [0, 1.22, 0], [0, 0, b]).z, b * (d / 2 - 0.7));
      }
    const f2 = new FB();
    mansard(f2, { ...B, roofSigns: [{ edge: 'left' }] }, 0);
    const mm = mesh(f2);
    close(hit(mm, [-w / 2, 1.58, d / 2 - 0.59], [1, 0, 0]).x, -w / 2 + 1.56);
    close(hit(mm, [0, 0.34, 0], [0, 0, 1]).z, d / 2 - 1.16);
  }
});

test('shop canopy and lobby shade have thickness from above, below, each end and the street', () => {
  for (const type of ['shop', 'cafe', 'office']) {
    const f = new FB(),
      B = { w: 16, d: 10, type, style: 'modern' },
      shop = type !== 'office';
    if (shop) awning(f, B, 5, 2.9);
    else {
      f.ext = { aH: [0, 0] };
      portal(f, B, 0, 2.4, 5, 1, 0, false);
    }
    const m = mesh(f),
      edge = shop ? 7.45 : 2.25;
    for (const sign of [-1, 1])
      for (const k of [0.03, 0.51, 0.96]) {
        const x = sign * edge * k,
          z = 5.57,
          top = hit(m, [x, 4, z], down).y,
          bot = hit(m, [x, 2, z], up).y;
        assert.ok(top - bot > 0.055 && top - bot < 0.25);
        close(hit(m, [sign * (edge + 0.4), (top + bot) / 2, z], [-sign, 0, 0]).x, sign * edge);
      }
    const y = type === 'cafe' ? 2.41 : type === 'shop' ? 2.675 : 2.86;
    assert.ok(hit(m, [0.21, y, 8], [0, 0, -1]).z > 6);
    if (shop) assert.ok(hit(m, [0.21, y, 5.4], [0, 0, 1]).z > 6);
  }
});

test('solar panels are stable on resize, selective, opaque on both sides and held above the deck', () => {
  const active = [];
  for (let seed = 0; seed < 120; seed++) {
    const B = { seed, style: 'glass', type: 'office', roofKind: 'hvac', w: 19, d: 14 };
    assert.equal(autoSolar(B), autoSolar({ ...B, w: 45, d: 12, floors: 18 }));
    for (const roofKind of ['none', 'helipad', 'skylight', 'garden', 'water_tower', 'mansard'])
      assert.equal(autoSolar({ ...B, roofKind }), false);
    if (autoSolar(B)) active.push(B);
  }
  assert.ok(active.length > 10 && active.length < 65);
  for (const solar of [true, false]) {
    const f = new FB(),
      taken = [];
    assert.equal(
      canopyBank(f, { ...active[0], w: 22, d: 22 }, 0, () => true, taken, solar),
      true,
    );
    const m = mesh(f),
      [x, z, w, d] = taken[0];
    assert.ok(m.geometry.index.count / 3 < 800);
    for (let i = 1; i < 30; i++) {
      const a = x - w + (2 * w * i) / 30,
        b = z - d + 0.84;
      const y = hit(m, [a, 2, b], down).y,
        underside = hit(m, [a, solar ? 0.14 : 0.7, b], up).y;
      close(y - underside, solar ? 0.092 : 0.13);
    }
    close(m.geometry.boundingBox.min.y, 0);
  }
});

test('residential pads, planters and panels fit around the service house, landing and billboards', () => {
  for (const [w, d] of [
    [10, 10],
    [12.4, 23],
    [24, 19],
    [43, 36],
  ])
    for (let seed = 0; seed < 10; seed++) {
      const B = { w, d, seed, roofKind: seed % 2 ? 'hvac' : 'garden', type: 'apartment' };
      const f = new FB(),
        taken = [
          [0, -d / 2 + 2.7, 2.7, 1.65],
          [0, -d / 2 + 4.9, 0.75, 0.54],
          [0, d / 2 - 0.3, 4.6, 1.4],
        ];
      const free = (x, z, a, b) =>
        Math.abs(x) + a <= w / 2 - 0.6 &&
        Math.abs(z) + b <= d / 2 - 0.6 &&
        taken.every(([u, v, c, e]) => Math.abs(x - u) >= a + c + 0.5 || Math.abs(z - v) >= b + e + 0.5);
      if (seed % 2) {
        patio(f, B, 0, free, taken);
        canopyBank(f, B, 0, free, taken, true);
      } else garden(f, B, 0, free, taken);
      for (let i = 3; i < taken.length; i++) {
        const [x, z, a, b] = taken[i];
        assert.ok(taken.slice(0, i).every(([u, v, c, e]) => Math.abs(x - u) >= a + c + 0.5 || Math.abs(z - v) >= b + e + 0.5));
      }
      if (w >= 24) assert.ok(taken.length >= 5);
      if (!f.o.I.length) continue;
      const m = mesh(f);
      assert.ok(m.geometry.index.count / 3 < 3600);
      for (let i = 0; i < f.o.P.length; i += 3) {
        const [x, y, z] = f.o.P.slice(i, i + 3);
        assert.ok(y >= 0 && Math.abs(x) < w / 2 - 0.5 && Math.abs(z) < d / 2 - 0.5);
        assert.ok(taken.slice(0, 3).every(([u, v, c, e]) => Math.abs(x - u) > c || Math.abs(z - v) > e));
      }
    }
});

test('pergola rafters have a solid underside, a solid top and both end caps in the distant range', () => {
  const f = new FB(),
    taken = [];
  f.micro = [];
  assert.ok(patio(f, { w: 24, d: 21, roofKind: 'garden', seed: 5 }, 0, () => true, taken));
  const [x, z] = taken[0],
    m = mesh(f);
  const rafterX = [];
  for (let i = 0; i < f.o.P.length; i += 3) if (Math.abs(f.o.P[i + 1] - 2.99) < 0.001) rafterX.push(+f.o.P[i].toFixed(5));
  const xs = [...new Set(rafterX)].sort((a, b) => a - b);
  assert.ok(xs.length >= 16);
  for (let i = 0; i < xs.length; i += 2) {
    const u = (xs[i] + xs[i + 1]) / 2;
    close(hit(m, [u, 1.9, z], up).y, 2.88);
    close(hit(m, [u, 4, z], down).y, 2.99);
    for (const dir of [-1, 1]) hit(m, [u, 2.92, z + dir * 5], [0, 0, -dir]);
  }
  assert.ok(Math.abs(x) > 0);
});

test('straight lintels and sills project from the actual wall on both flat and projecting bays', () => {
  for (const [style, sty] of [
    ['brick', 1],
    ['terracotta', 1],
    ['classic', 4],
    ['deco', 4],
    ['stucco', 5],
  ]) {
    const B = { w: 23.25, d: 17, style, seed: 9031, floors: 4, type: 'shop' };
    const g = facadeCols(sty, B.w),
      tiers = profile(B, 0, B.w, g),
      f = new FB();
    windowTrim(f, B, sty, g, tiers, true);
    const m = mesh(f),
      [, width, sill, head] = FACADE[sty],
      y = (B.floors - 1) * FLOOR_H;
    const path = tiers[0].path;
    const depths = new Set();
    for (let i = 0; i < g.n; i++) {
      const u = g.off + (i + 0.5) * g.cw,
        x = u - B.w / 2;
      const depth = path.find(([l], k) => l <= u && path[k + 1]?.[0] > u)[1];
      depths.add(depth);
      for (const k of [-0.55, 0, 0.55]) {
        const a = x + k * width;
        close(hit(m, [a, y + head + 0.07, 4], [0, 0, -1]).z - depth, 0.15);
        close(hit(m, [a, y + sill - 0.07, 4], [0, 0, -1]).z - depth, 0.205);
        close(hit(m, [a, y + head + 0.4, depth + 0.08], down).y, y + head + 0.14);
        close(hit(m, [a, y + sill - 0.4, depth + 0.08], up).y, y + sill - 0.14);
      }
    }
    assert.equal(depths.size, 2);
    assert.ok(m.geometry.boundingBox.min.y > FLOOR_H, 'no shelf across the shop');
    close(m.geometry.boundingBox.max.y, y + head + 0.14);
  }
});

const deck = (w, d, roofSigns = []) => ({
  type: 'apartment',
  roofKind: 'garden',
  style: 'brick',
  floors: 7,
  w,
  d,
  seed: 2250,
  core: { t: 'elevator', x: 0, z: 2 - d / 2 },
  roofSigns,
});

test('usable area subtracts clipped, overlapping setbacks once; furniture rotates and grows by count', () => {
  const B = deck(24, 20),
    total = openArea(B, []),
    r = [0, 0, 2, 1];
  close(total, (B.w - 1.92) * (B.d - 1.92));
  close(openArea(B, [r, r, [2, 0, 2, 1], [B.w / 2 - 0.96, 5, 1.5, 0.5]]), total - 7 * 3 - 2 * 2);
  const plan = (B) => {
    const { free, taken } = roofSpace(B);
    return terracePlan(B, free, taken);
  };
  const sizes = [deck(13, 12), B, deck(40, 30), deck(60, 50)];
  const pairs = sizes.map((B) => plan(B).reduce((n, g) => n + (g.kind === 'sun' ? g.n : 0), 0));
  assert.ok(pairs.every((n, i) => n > (pairs[i - 1] ?? 0)));
  assert.ok(plan(deck(12, 31)).some((g) => Math.abs(g.yaw) === Math.PI / 2));
  assert.deepEqual(plan(B), plan({ ...B, rot: 90, floors: 20 }));
  const signs = [
    { edge: 'front', size: 'l', at: -1 },
    { edge: 'right', size: 'm', at: 0.6 },
  ];
  assert.notDeepEqual(plan(B), plan({ ...B, roofSigns: signs }));
  for (const solar of [false, true]) {
    const banks = sizes.map((b) => {
      const roof = { ...b, roofKind: solar ? 'solar' : 'skylight' };
      const { free, taken } = roofSpace(roof);
      return arrays(new FB(), roof, 0, free, taken, solar);
    });
    assert.ok(banks[0] === 1 && banks[2] > banks[1] && banks[3] > banks[2]);
  }
});

test('fitted terrace, panel and skylight geometry respects two actual billboard frames and the door landing', () => {
  const edges = ['front', 'right', 'back', 'left'];
  for (const [w, d] of [
    [10, 10],
    [12.5, 31],
    [24, 20],
    [40, 30],
    [53, 13.2],
  ]) {
    for (let i = 0; i < 4; i++)
      for (const roofKind of ['garden', 'solar', 'skylight']) {
        const B = {
          ...deck(w, d, [
            { edge: edges[i], size: 'l', at: 1 },
            { edge: edges[(i + 1) % 4], size: 'm', at: -0.6 },
          ]),
          roofKind,
        };
        const { boards, taken, free, core } = roofSpace(B),
          saved = taken.slice(),
          f = new FB();
        assert.equal(boards.length, 2);
        assert.ok(core);
        if (roofKind === 'garden') garden(f, B, 0, free, taken);
        else arrays(f, B, 0, free, taken, roofKind === 'solar');
        if (w >= 12) assert.ok(f.o.I.length);
        for (let j = 2; j < taken.length; j++) {
          const [x, z, rx, rz] = taken[j];
          const others = taken.slice(0, j < saved.length ? 2 : j);
          for (const [a, b, c, e] of others) assert.ok(Math.abs(x - a) >= rx + c + 0.5 || Math.abs(z - b) >= rz + e + 0.5);
        }
        for (let k = 0; k < f.o.P.length; k += 3) {
          const x = f.o.P[k],
            z = f.o.P[k + 2];
          for (const [a, b, c, e] of saved) assert.ok(Math.abs(x - a) > c + 0.45 || Math.abs(z - b) > e + 0.45);
          assert.ok(
            taken.slice(saved.length).some(([a, b, c, e]) => Math.abs(x - a) <= c + 0.0001 && Math.abs(z - b) <= e + 0.0001),
            'outside its pad',
          );
        }
      }
  }
});
