// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A derived, open-air stop. Never append it to B.lv: editable floors can be
// inserted/removed under an occupied roof and several can share one layout.
import { ROOF, ctxOf, floorAt, WALL_T } from './constants.js';
import { doorPoints, elevatorStops } from './building.js';
import { toWorld, toLocal, bRot } from './geom.js';
import { cellCenter, nearestFree, flood, walkable } from './navgrid.js';
import { layoutRoof } from './roof-plan.js';

const cache = new WeakMap();

// Signs can be edited in place. Key only geometry, not rotating ad content.
function signature(B) {
  const c = B.core, a = B.roofSigns;
  let k = [B.w, B.d, B.floors, B.type, B.style, B.seed, B.roofKind, c?.t, c?.x, c?.z, c?.r, B.door?.x].join('/');
  if (a) for (const s of a) k += '/' + s.edge + s.size + ':' + s.at;
  return k;
}

export function roofAccess(B) {
  if (!B || B.gone || B.type === 'park' || B.shell === 'custom' || !(B.floors > 0) ||
      !(B.w > 0 && B.d > 0) || (!B.core && !(B.floors === 1 && B.door))) return null;
  const key = signature(B);
  const old = cache.get(B);
  if (old?.key === key) return old.deck;
  const plan = layoutRoof(B), c = plan.core;
  let deck = null;
  if (c) {
    const stop = { x: c.x, z: c.z + c.sign * (c.rz + .9), ix: c.x, iz: c.z + c.sign * (c.rz - .28),
      yaw: c.sign > 0 ? Math.PI : 0 };
    deck = { plan, stop, level: null };
  }
  cache.set(B, { key, deck });
  return deck;
}

export function liftStops(B, f) {
  if (f === ROOF) {
    const deck = roofAccess(B);
    return deck ? [deck.stop] : [];
  }
  if (B.core) return elevatorStops(B);
  if (f || !roofAccess(B)) return [];
  // The street entrance always has a clear approach. A flush lift call
  // next to the entrance avoids taking space from a one-storey business.
  const p = doorPoints(B).inside;
  return [{ ...p, ix: p.x, iz: B.d / 2 - WALL_T - .07, yaw: 0 }];
}

export const validFloor = (B, f) => !!B && !B.gone && Number.isInteger(f) &&
  (f === ROOF ? !!roofAccess(B) : f >= 0 && f < B.floors);

// Same frames as roofscape.js: chairs are on raised decking, approached
// from the foot; the picnic benches face the table, entered from behind.
function furnishings(plan, solid, surfaces, seats) {
  function frame(x, z, yaw, w, d, height) {
    const c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
    const at = (a, b) => [x + a * c + b * s, z - a * s + b * c];
    surfaces.push([x, z, c ? w : d, c ? d : w, height]);
    const box = (a, b, rx, rz) => solid.push([...at(a, b), c ? rx : rz, c ? rz : rx]);
    function seat(a, b, y, approach, name, t, facing = 0) {
      const [lx, lz] = at(a, b);
      seats.push({ t, name, x: lx, z: lz, r: yaw + facing,
        slots: [{ x: 0, z: 0, ax: 0, az: approach, y, yaw: 0, use: 'relax', anim: t === 'bench' ? 'sit' : 'sit_relax' }] });
    }
    return { box, seat };
  }
  if (plan.pad) surfaces.push([...plan.pad.pos, plan.pad.r, plan.pad.r, .12]);
  const lounge = plan.patio?.lounge;
  if (lounge) {
    const { pos, yaw, w, d } = lounge, { box, seat } = frame(...pos, yaw, w, d, .2);
    const l = .69 - w, r = w - 2.1, z = .65 - d, tx = (l + r) / 2 + .25;
    box((l + r) / 2, z + .445, (r - l) / 2, .445);
    box(l + .445, z + 1.565, .445, .675);
    box(tx, z + 1.68, .72, .39);
    for (const a of [.26 - w, w - 1.7]) for (const b of [.28 - d, .56]) box(a, b, .09, .09);
    box(w - .8, 1.31 - d, .41, .93);
    box(.57 - w, d - .56, .42, .39);
    for (let i = 1; i < 4; i++) seat(l + .2 + (i + .5) * (r - l - .2) / 4, z + .61, .24, .61, 'Terrace sofa', 'sofa');
    if (plan.kind === 'garden') for (const side of [-1, 1]) {
      box(tx + side * .64, .68, .42, .42);
      seat(tx + side * .64, .68, .19, -.94, 'Terrace stool', 'bench', Math.PI);
    }
  }
  for (const row of plan.patio?.rows || []) {
    const { x, z, yaw, w, d, n } = row, { box, seat } = frame(x, z, yaw, w, d, .12);
    if (row.kind === 'sun') {
      box(0, .055, w - .6, 1.205);
      for (const sign of [-1, 1]) box(sign * (w - .33), 0, .25, d - .13);
      for (let i = 0; i < 2 * n; i++) seat((2 * i + 1 - 2 * n) * .675, .98, .08, .72, 'Sun lounger', 'armchair');
    } else {
      box(0, 0, w - .95, 1.15);
      for (const sign of [-1, 1]) {
        for (const a of [-1, 1]) box(sign * (w - .52), a * 1.35, .08, .08);
        for (let i = 0; i < n * 2; i++) seat((i + .5 - n) * .825, sign * .93, .11, -.68,
          'Roof picnic table', 'bench', sign === 1 ? Math.PI : 0);
      }
    }
  }
}

// Only create a fine walking grid once someone actually goes up. One flood
// from the landing: never offer a seat, exit point or route in a cut-off pocket.
function makeLevel(B, { plan, stop }) {
  const solid = [...plan.solid], surfaces = [], seats = [];
  furnishings(plan, solid, surfaces, seats);
  const cell = Math.max(.25, Math.max(B.w, B.d) / 440);
  const gw = Math.floor(B.w / cell), gh = Math.floor(B.d / cell), n = gw * gh;
  const g = { cell, gw, gh, x0: -gw * cell / 2, z0: -gh * cell / 2, blocked: new Uint8Array(n),
    edge: new Uint8Array(n), walls: [], items: [] };
  const margin = Math.max(.58, plan.margin + .06);
  const X = B.w / 2 - margin, Z = B.d / 2 - margin;
  const q = {};
  for (let i = 0; i < n; i++) {
    cellCenter(g, i, q);
    if (Math.abs(q.x) > X || Math.abs(q.z) > Z) g.blocked[i] = 1;
  }
  for (const [x, z, w, d] of solid) {
    const left = Math.max(0, Math.ceil((x - w - .22 - g.x0) / cell - .5));
    const top = Math.max(0, Math.ceil((z - d - .22 - g.z0) / cell - .5));
    const right = Math.min(gw, 1 + Math.floor((x + w + .22 - g.x0) / cell - .5));
    const bottom = Math.min(gh, 1 + Math.floor((z + d + .22 - g.z0) / cell - .5));
    for (let j = top; j < bottom; j++) if (right > left) g.blocked.fill(1, j * gw + left, j * gw + right);
  }
  const seed = nearestFree(g, stop.x, stop.z, 4), mask = flood(g, [seed]), cells = [];
  for (let i = 0; i < n; i++) {
    if (mask[i]) cells.push(i);
    else g.blocked[i] = 1;
  }
  const items = [];
  for (const [i, it] of seats.entries()) {
    const s = it.slots[0], x = it.x + Math.sin(it.r) * s.az, z = it.z + Math.cos(it.r) * s.az;
    if (walkable(g, x, z)) items.push({ ...it, id: i + 1 });
  }
  return { roof: true, grid: g, reach: { mask, cells }, surfaces, solid, items };
}

export function roofLevel(B) {
  const deck = roofAccess(B);
  return deck && (deck.level ??= makeLevel(B, deck));
}
export const levelKey = (B, f) => f === ROOF ? roofLevel(B) : B.lv[f];

export function deckRise(level, x, z) {
  for (const [a, b, w, d, h] of level.surfaces) if (Math.abs(x - a) <= w && Math.abs(z - b) <= d) return h;
  return 0;
}

// Choose a connected cell, optionally away from a parked helicopter, even
// after a resize that has put the old point beyond the edge of the grid.
export function roofPoint(B, x, z, avoid = null, limit = Infinity) {
  const level = roofLevel(B);
  if (!level) return null;
  const { grid: g, reach } = level, l = toLocal(B, x, z);
  let best = -1, dist = limit * limit;
  const q = {};
  for (const c of reach.cells) {
    cellCenter(g, c, q);
    const d = (q.x - l.x) ** 2 + (q.z - l.z) ** 2;
    if (d > dist) continue;
    if (avoid && (q.x - avoid.x) ** 2 + (q.z - avoid.z) ** 2 < 2.3 ** 2) continue;
    best = c; dist = d;
  }
  if (best < 0) return null;
  cellCenter(g, best, q);
  return { ...toWorld(B, q.x, q.z), y: floorAt(B, ROOF) + deckRise(level, q.x, q.z), ctx: ctxOf(B.idx, ROOF) };
}

export function roofEntries(B) {
  const level = roofLevel(B);
  if (!level) return [];
  const y = floorAt(B, ROOF), rot = bRot(B);
  const key = [B.x, B.z, rot, y].join('/');
  if (level.entriesKey === key) return level.entries;
  level.entriesKey = key;
  return level.entries = level.items.map(it => ({ ...toWorld(B, it.x, it.z), y, yaw: rot + it.r, b: B.idx, f: ROOF,
    id: it.id, t: it.t, name: it.name, slots: it.slots }));
}
