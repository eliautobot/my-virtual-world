// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Static rooftop furnishings. Reuse the building's chunk, materials and level of detail.
// A pad is reserved before emitting anything. No centre fallback through a sign or service core.
import { SURFACE } from './surface-codes.js';
import { nearby, planting } from './massing.js';
import { bankPad, bankPads, patioPads, gardenPads } from './roof-plan.js';
export { autoSolar } from './roof-plan.js';

const steel = '#293940',
  zinc = '#99aeb3',
  oak = '#b0764b',
  sand = '#f3e3cc';
const sides = [-1, 1];
// Both sides and the ends of a tilted slab. Its top may be tiled with cells instead of a second,
// nearly coplanar rectangle. The same function is used for the backs of the outdoor chaise lounges.
function slab(f, x0, x1, z0, z1, y0, y1, t, color, top = true) {
  const a = [x0, y0, z0],
    b = [x1, y0, z0],
    c = [x1, y1, z1],
    d = [x0, y1, z1];
  const [e, g, h, i] = [a, b, c, d].map(([x, y, z]) => [x, y - t, z]);
  f.col(color);
  if (top) f.quad([a, b, c, d], [0, z1 - z0, y0 - y1]);
  f.quad([e, g, h, i], [0, z0 - z1, y1 - y0]);
  f.quad([e, a, b, g], [0, 0, -1]);
  f.quad([h, c, d, i], [0, 0, 1]);
  f.quad([a, d, i, e], [-1, 0, 0]);
  f.quad([b, c, h, g], [1, 0, 0]);
}

export function arrays(f, B, H, free, taken, solar, pads = bankPads(B, free, taken, solar)) {
  for (const pad of pads) drawBank(f, H, solar, pad);
  return pads.length;
}

export function canopyBank(f, B, H, free, taken, solar, line = false, extra = false) {
  const pad = bankPad(B, free, taken, line, extra);
  if (!pad) return false;
  drawBank(f, H, solar, pad);
  return true;
}

function drawBank(f, H, solar, { pos, w, d }) {
  f.push(pos[0], H, pos[1]);
  const rows = solar ? Math.max(1, Math.round(d / 0.985)) : 1,
    cols = Math.max(2, Math.round(w * 1.13));
  if (!solar) {
    f.col(steel).box(-w + 0.09, 0, -d + 0.09, w - 0.09, 0.74, d - 0.09, 'tb');
    f.col(zinc).box(-w + 0.03, 0.56, -d + 0.03, w - 0.03, 0.67, d - 0.03);
  }
  for (let j = 0; j < rows; j++) {
    const a = -d + (2 * d * j) / rows,
      b = -d + (2 * d * (j + 1)) / rows - (solar ? 0.16 : 0);
    const y = 0.87,
      e = solar ? 0.39 : 0.87,
      thick = solar ? 0.092 : 0.13;
    const at = (z) => y + ((e - y) * (z - a)) / (b - a);
    slab(f, -w, w, a, b, y, e, thick, steel, false);
    if (solar) {
      for (const z of [a + (b - a) * 0.18, b - (b - a) * 0.18]) {
        const h = at(z) - thick;
        f.col(steel).box(-w + 0.09, h - 0.13, z - 0.065, w - 0.09, h + 0.04, z + 0.065);
        const count = Math.max(2, Math.ceil(w * 0.66));
        for (let k = 0; k < count; k++) {
          const x = ((k / (count - 1)) * 2 - 1) * w * 0.81;
          f.col(zinc).box(x - 0.082, 0, z - 0.052, x + 0.082, h - 0.13, z + 0.052, 'bt');
        }
      }
    }
    const tile = (x0, x1, z0, z1, col) =>
      f.col(col).quad(
        [
          [x0, at(z0), z0],
          [x1, at(z0), z0],
          [x1, at(z1), z1],
          [x0, at(z1), z1],
        ],
        [0, b - a, y - e],
      );
    const rim = solar ? 0.034 : 0.086;
    tile(-w, w, a, a + rim, zinc);
    tile(-w, w, b - rim, b, zinc);
    tile(-w, -w + rim, a + rim, b - rim, zinc);
    const split = solar ? 2 : Math.max(2, Math.round(d));
    for (let k = 0; k < cols; k++) {
      const l = -w + rim + (k * (2 * w - rim)) / cols,
        r = -w + rim + ((k + 1) * (2 * w - rim)) / cols;
      tile(r - rim, r, a + rim, b - rim, zinc);
      for (let u = 0; u < split; u++) {
        const z0 = a + rim + ((b - a - 2 * rim) * u) / split,
          z1 = a + rim + ((b - a - 2 * rim) * (u + 1)) / split;
        const gap = u === 0 ? 0 : solar ? 0.02 : 0.08;
        if (gap) tile(l, r - rim, z0, z0 + gap, solar ? '#718caa' : zinc);
        tile(
          l,
          r - rim,
          z0 + gap,
          z1,
          solar ? ['#183760', '#1d426c', '#234a76'][(j + k + u) % 3] : u % 2 ? '#698fa2' : '#7eabbc',
        );
      }
    }
  }
  f.pop();
}

// The stonework lives in the building chunk. Record the exact world transform
// of each bed before popping the nested patio/planter frames. Its living part
// shares the streets' batches and cutaway state instead of a solid green box.
function plot(f, x, y, z, w, d, h, color, tree = false) {
  f.col('#544131').box(x-w, y-.03, z-d, x+w, y+.008, z+d, 'b');
  planting(f, x, y, z, { w, d, h, color, tree });
}

function planter(f, x, z, w, d, tree = false) {
  f.col('#5c5550').box(x - w, 0, z - d, x + w, 0.49, z + d, 'b');
  f.col('#bcb4a2').box(x - w - 0.025, 0.49, z - d - 0.025, x + w + 0.025, 0.575, z + d + 0.025, 'b');
  plot(f, x, .575, z, w-.04, d-.04, .448, '#638344', tree);
}

// One complete outdoor room. A shaded L-shaped lounge at one end, an open terrace at the
// other. The posts meet the headers, and the rafters rest across both headers.
function lounge(f, B, H, { pos, yaw, flip, w, d }) {
  const garden = B.roofKind === 'garden', timber = flip || B.style === 'cedar';
  f.push(pos[0], H, pos[1], yaw);
  f.col(steel).box(-w, 0, -d, w, 0.13, d, 'bt');
  f.col(timber ? '#b98056' : '#c7ae8c', 0, SURFACE.oak).box(-w, 0.13, -d, w, 0.2, d, 'b');
  f.push(0, 0.2, 0);
  // Jambs do not cross the sofa or block its view. Alternate broad and narrow slats.
  const left = -w + 0.26,
    right = w - 1.7,
    back = -d + 0.28,
    front = 0.56;
  const frame = timber ? '#6f4c39' : steel;
  f.col(frame);
  for (const z of [back, front]) {
    for (const x of [left, right]) f.box(x - 0.083, 0, z - 0.083, x + 0.083, 2.47, z + 0.083, 'bt');
    f.box(left - 0.22, 2.47, z - 0.108, right + 0.22, 2.68, z + 0.108);
  }
  for (const x of [left, right]) f.box(x - 0.094, 2.47, back + 0.108, x + 0.094, 2.68, front - 0.108, 'fk');
  const n = timber ? 10 : 8,
    span = (right - left + 0.32) / n;
  for (let j = 0; j < n; j++) {
    const x = left - 0.16 + span * (j + 0.5);
    f.col(timber ? oak : '#ded6be', 0, timber ? SURFACE.oak : 0).box(
      x - span * 0.27,
      2.68,
      back - 0.22,
      x + span * 0.27,
      2.79,
      front + 0.22,
    );
  }
  planter(f, w - 0.8, back + 1.03, 0.41, 0.93);
  planter(f, -w + 0.57, d - 0.56, 0.42, 0.39);
  for (const z of [front, back]) f.col('#ffd296', 0, 2).box(left + 0.15, 2.431, z - 0.04, right - 0.15, 2.47, z + 0.04, 't');
  // Woven mat, timber plinth, separate linen cushions and a contrasting throw.
  const l = left + 0.43,
    r = right - 0.4,
    z = back + 0.37,
    L = r - l,
    accent = flip ? '#378887' : '#bf623c';
  f.col(flip ? '#416166' : '#536070').box(l - 0.14, 0, z + 0.14, r + 0.21, 0.039, 1.24, 'b');
  f.col(frame).box(l, 0, z, r, 0.31, z + 0.89, 'b');
  f.box(l, 0, z + 0.89, l + 0.89, 0.31, z + 2.24, 'kb');
  f.col(sand).box(l, 0.31, z, r, 0.91, z + 0.2, 'b');
  f.box(l, 0.31, z + 0.2, l + 0.2, 0.88, z + 2.24, 'bk');
  const start = f.o.I.length;
  for (let j = 0; j < 4; j++) {
    const len = (L - 0.2) / 4;
    f.col('#e6d7bc').box(l + 0.2 + j * len, 0.31, z + 0.2, l + 0.18 + (j + 1) * len, 0.52, z + 0.89, 'b');
  }
  f.box(l + 0.2, 0.31, z + 0.91, l + 0.89, 0.52, z + 2.24, 'b');
  for (const x of [l + 0.52, r - 0.46]) {
    f.col(accent).sph(x, 0.714, z + 0.32, 0.267, 0.231, 0.148, 6, 4);
  }
  // Planting and two short, warm lights frame the opening, not the view out of the back.
  for (const x of [left, right]) {
    f.col('#ffce89', 0, 2).box(x - 0.044, 0.63, front + 0.083, x + 0.044, 1.39, front + 0.109, 'k');
  }
  planting(f, w - .81, .58, back + .78, { color: '#38604b', pot: [.41, 1.03, .51] });
  planting(f, w - .76, .58, back + 1.36, { color: '#71954a', pot: [.37, .78, .4] });
  const tx = (l + r) * 0.5 + 0.25,
    tz = z + 1.68;
  f.col(steel).box(tx - 0.58, 0.039, tz - 0.25, tx + 0.58, 0.34, tz + 0.25, 'bt');
  f.col(oak, 0, SURFACE.oak).box(tx - 0.72, 0.34, tz - 0.39, tx + 0.72, 0.43, tz + 0.39);
  f.col('#d8ccb1').box(tx - 0.13, 0.43, tz - 0.13, tx + 0.13, 0.61, tz + 0.13, 'b');
  planting(f, tx, .605, tz, { color: '#568349', pot: [.174, .23, .174] });
  if (garden) {
    // Two upholstered stools on timber bases. Below table height to keep the view open.
    for (const x of [tx - 0.64, tx + 0.64]) {
      f.col(frame).lathe(
        x,
        0.68,
        [
          [0.31, 0.039],
          [0.31, 0.28],
        ],
        8,
      );
      f.col(accent).lathe(
        x,
        0.68,
        [
          [0.31, 0.28],
          [0.41, 0.3],
          [0.42, 0.47],
          [0.38, 0.51],
          [0, 0.51],
        ],
        8,
      );
    }
  }
  nearby(f, start);
  f.pop();
  f.pop();
  return true;
}

// Repeated seating is grouped on shared plinths. The structure and seats stay in the
// main range. Towels, side tables and other small dressings share the near index range.
function sunRow(f, { w, d, n }) {
  f.col('#b68860', 0, SURFACE.oak).box(-w, 0, -d, w, 0.12, d, 'b');
  for (const sign of sides) {
    const x = sign * (w - 0.33);
    f.col(steel).box(x - 0.25, 0.12, -d + 0.13, x + 0.25, 0.52, d - 0.13, 'b');
    plot(f, x, .52, 0, .19, d-.2, .33, '#5e8255');
  }
  for (let i = 0; i < 2 * n; i++) {
    const x = (2 * i + 1 - 2 * n) * 0.675;
    f.col(steel).box(x - 0.35, 0.12, -0.42, x + 0.35, 0.4, 1.06, 'bt');
    f.col(sand).box(x - 0.46, 0.4, -0.43, x + 0.46, 0.56, 1.26);
    slab(f, x - 0.46, x + 0.46, -1.15, -0.43, 1.18, 0.56, 0.16, sand);
  }
  const start = f.o.I.length;
  for (let i = 0; i < n; i++) {
    const c = (2 * i + 1 - n) * 1.35;
    f.col(oak, 0, SURFACE.oak).box(c - 0.15, 0.12, -0.5, c + 0.15, 0.61, 0.1, 'b');
    for (const sign of sides) {
      const x = c + sign * 0.675;
      f.col(n > 1 ? '#447f8d' : '#ba6a45').box(x - 0.45, 0.56, 0.65, x + 0.45, 0.59, 1.02, 'b');
    }
  }
  nearby(f, start);
}

function dining(f, { w, d, n }, shade) {
  f.col('#b69875', 0, SURFACE.oak).box(-w, 0, -d, w, 0.12, d, 'b');
  const end = w - 0.95;
  for (const z of [-0.93, 0, 0.93]) {
    const h = z === 0 ? 0.82 : 0.5,
      width = z === 0 ? 0.44 : 0.22;
    for (const sign of sides) {
      const x = sign * (end - 0.38);
      f.col(steel).box(x - 0.08, 0.12, z - width + 0.06, x + 0.08, h, z + width - 0.06, 'bt');
    }
    f.col(z === 0 ? sand : oak, 0, z === 0 ? 0 : SURFACE.oak).box(-end, h, z - width, end, h + 0.09, z + width);
  }
  if (shade) {
    for (const sign of sides) {
      const x = sign * (w - 0.52);
      for (const z of [-1.35, 1.35]) f.col(steel).box(x - 0.075, 0.12, z - 0.075, x + 0.075, 2.46, z + 0.075, 'bt');
      f.box(x - 0.1, 2.46, -1.68, x + 0.1, 2.61, 1.68);
    }
    for (let i = -3; i <= 3; i++) f.col('#ebddc0').box(0.23 - w, 2.61, i * 0.47 - 0.155, w - 0.23, 2.73, i * 0.47 + 0.155);
  }
  const start = f.o.I.length;
  for (let i = 1; i < n; i++) {
    const x = (i / n - 0.5) * end * 2;
    f.col(steel).box(x - 0.26, 0.91, -0.13, x + 0.26, 1.04, 0.13, 'b');
    planting(f, x, 1.03, 0, { color: '#669052', pot: [.25, .174, .13] });
  }
  nearby(f, start);
}

export function patio(f, B, H, free, taken, layout = patioPads(B, free, taken)) {
  const plan = layout.rows;
  if (layout.lounge) lounge(f, B, H, layout.lounge);
  let diningCount = 0;
  for (const group of plan) {
    f.push(group.x, H, group.z, group.yaw);
    if (group.kind === 'sun') sunRow(f, group);
    else dining(f, group, diningCount++ % 2 === 0);
    f.pop();
  }
  return !!layout.lounge || plan.length > 0;
}

export function garden(f, B, H, free, taken, layout = gardenPads(B, free, taken)) {
  patio(f, B, H, free, taken, layout.patio);
  for (const [k, { pos, tree }] of layout.trees.entries()) {
    f.push(pos[0], H, pos[1]);
    if (tree) planter(f, 0, 0, 0.76, 0.76, true);
    else {
      // Raised beds with clipped herbs and a small tree. Avoid layering several
      // detailed crowns at each repeated station on large roofs.
      f.col(steel).box(-0.92, 0, -0.92, 0.92, 0.48, 0.92, 'b');
      plot(f, 0, .48, 0, .84, .84, .33, k % 2 ? '#51783d' : '#698748', true);
    }
    f.pop();
  }
  f.push(0, H, 0);
  for (const [u, v, a, b] of layout.beds) {
    f.col('#6c614c').box(u - a, 0, v - b, u + a, 0.48, v + b, 'b');
    plot(f, u, .48, v, a-.09, b-.09, .41, '#668a43');
  }
  f.pop();
}
