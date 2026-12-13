// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A single layout for drawing and driving. Don't construct thousands of rigid
// bodies for small street items. Resolve overlaps in nearby buckets only.
import { makeGrid, blockRect } from './city.js';
import { cityRoadSet } from './city-roads.js';
function hsh(a, b = 0) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const cache = new WeakMap();
const cell = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8);
export class StreetIndex {
  constructor() {
    this.cells = new Map();
  }
  put(p) {
    const key = cell(p.x, p.z);
    let list = this.cells.get(key);
    if (!list) this.cells.set(key, (list = []));
    list.push(p);
    return p;
  }
  near(x, z, r, f) {
    for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++)
      for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
        const list = this.cells.get(i * 65536 + j);
        if (list) for (const p of list) if (f(p)) return true;
      }
    return false;
  }
}
export function streetItems(world, roads) {
  const old = cache.get(world);
  if (
    old &&
    old.grid === world.grid &&
    old.sources === world.roads &&
    old.st === world.stations &&
    old.tt === world.trees &&
    old.n === world.stations?.length
  )
    return old;
  const g = makeGrid(world.grid),
    taken = new StreetIndex(),
    mast = new StreetIndex();
  const add = (x, z, r) => taken.put({ x, z, r });
  const free = (x, z, r) => !taken.near(x, z, r + 2.6, (p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + r) ** 2);
  for (const s of world.stations || []) add(s.x, s.z, 2.6);
  if (roads === undefined) roads = cityRoadSet(world.grid, world.roads);
  if (roads) {
    for (const plan of roads.plans.values())
      for (const signal of plan.signals) {
        const a = plan.arms[signal.arm];
        for (let r = 0; r <= signal.reach; r++) mast.put({ x: signal.x + a.n.x * r, z: signal.z + a.n.z * r });
        add(signal.x, signal.z, 1);
      }
  } else {
    for (let j = 0; j < g.nz; j++)
      for (let i = 0; i < g.nx; i++) {
        const r = blockRect(g, i, j);
        for (const sx of [-1, 1])
          for (const sz of [-1, 1]) {
            const x = sx < 0 ? r.x0 : r.x1,
              z = sz < 0 ? r.z0 : r.z1;
            add(x - sx * (sx === sz ? 0.5 : 5.2), z - sz * (sx === sz ? 5.2 : 0.5), 1.2);
          }
      }
  }
  const trees = [];
  for (const t of world.trees || []) {
    if (mast.near(t[0], t[1], 2.8, (p) => (p.x - t[0]) ** 2 + (p.z - t[1]) ** 2 < 2.8 ** 2)) continue;
    trees.push(t);
    add(t[0], t[1], 0.8);
  }
  const spots = [];
  const tryAt = (list) => {
    for (const [x, z, face, hx, hz] of list)
      if (free(x, z, 1.6)) {
        add(x, z, 1);
        spots.push({ x, z, face, hx, hz });
        return true;
      }
    return false;
  };
  for (let j = 0; j < g.nz; j++)
    for (let i = 0; i < g.nx; i++) {
      const r = blockRect(g, i, j),
        inset = 0.55;
      const sides = [
        { face: 0, L: r.x1 - r.x0, at: (t) => [r.x0 + t, r.z1 - inset], d: [0, 1] },
        { face: 2, L: r.x1 - r.x0, at: (t) => [r.x1 - t, r.z0 + inset], d: [0, -1] },
        { face: 1, L: r.z1 - r.z0, at: (t) => [r.x1 - inset, r.z0 + t], d: [1, 0] },
        { face: 3, L: r.z1 - r.z0, at: (t) => [r.x0 + inset, r.z1 - t], d: [-1, 0] },
      ];
      for (const s of sides) {
        const n = Math.max(2, Math.round((s.L - 16) / 17) + 1);
        for (let k = 0; k < n; k++) {
          const t0 = 8 + ((s.L - 16) * k) / (n - 1);
          const cands = [0, 1.8, -1.8, 3.4, -3.4, 5, -5].map((o) => {
            const t = Math.min(s.L - 7.5, Math.max(7.5, t0 + o)),
              [x, z] = s.at(t);
            return [x, z, s.face, x + s.d[0] * 1.8, z + s.d[1] * 1.8];
          });
          tryAt(cands);
        }
      }
    }
  const bins = [],
    hyd = [];
  for (let j = 0; j < g.nz; j++)
    for (let i = 0; i < g.nx; i++) {
      const r = blockRect(g, i, j),
        h = hsh(i * 31 + 7, j * 17 + 3);
      const cand = [
        [
          [r.x0 + 6.6, r.z0 + 0.6],
          [r.x1 - 0.6, r.z0 + 6.6],
          [r.x1 - 6.6, r.z1 - 0.6],
          [r.x0 + 0.6, r.z1 - 6.6],
        ],
      ][0];
      cand.forEach((p, k) => {
        if ((h * 7 + k) % 2 < 1.2 && free(p[0], p[1], 0.9)) {
          bins.push([p[0], p[1], k]);
          add(p[0], p[1], 0.5);
        }
      });
      for (const [x, z] of [
        [(r.x0 + r.x1) / 2 + (h - 0.5) * 12, r.z1 - 0.5],
        [r.x0 + 0.5, (r.z0 + r.z1) / 2 + 6],
      ]) {
        for (const o of [0, 2.5, -2.5, 4.5, -4.5]) {
          const px = z === r.z1 - 0.5 ? x + o : x,
            pz = z === r.z1 - 0.5 ? z : z + o;
          if (free(px, pz, 1.1)) {
            hyd.push([px, pz]);
            add(px, pz, 0.5);
            break;
          }
        }
      }
    }

  const index = new StreetIndex(),
    items = [];
  function item(kind, x, z, r, top) {
    const obj = index.put({ kind, x, z, r, top, id: items.length });
    items.push(obj);
  }
  for (const p of spots) item('pole', p.x, p.z, 0.115, 6.7);
  for (const p of bins) item('bin', p[0], p[1], 0.25, 1);
  for (const p of hyd) item('hydrant', p[0], p[1], 0.155, 0.72);
  const layout = {
    index,
    items,
    bins,
    hyd,
    spots,
    trees,
    grid: world.grid,
    sources: world.roads,
    st: world.stations,
    tt: world.trees,
    n: world.stations?.length,
  };
  cache.set(world, layout);
  return layout;
}
