// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// All profiles are in the building's local frame. Only exposed faces are emitted into its existing chunk.
import { tiled } from '/shared/roof-plan.js';
export { tiled };
import { FLOOR_H } from '/shared/constants.js';
import { SURFACE } from './surface-codes.js';

const bronze = '#be975c',
  iron = '#29333d',
  pearl = '#e5decf',
  slate = '#414c56';
export function envelope(f, B, sty, cols, H, store) {
  const C = B.colors || {},
    trim = C.trim || pearl,
    wall = C.wall || pearl;
  const deco = B.style === 'deco',
    wood = B.style === 'cedar',
    clay = B.style === 'terracotta';
  const glass = sty === 0,
    stone = sty === 4,
    loft = sty === 1,
    ribbon = sty === 2;
  const slim = glass || ribbon || sty === 3,
    accent = deco || stone ? bronze : trim;
  coping(f, B, H);
  for (let side = 0; side < 4; side++) {
    const W = side % 2 ? B.d : B.w,
      half = W / 2,
      L = (side % 2 ? B.w : B.d) / 2;
    const { n, cw, off } = cols(sty, W);
    const front = side === 0,
      low = front ? (store || B.sign ? 3.85 : 3.05) : 0.04;
    const stop = H - (loft || stone ? 0.51 : 0.02);
    const pier = (x, y, end, w, d, color, finish = 0) => {
      if (end <= y || Math.abs(x) + w / 2 > half + 0.001) return;
      f.col(color, 0, finish).box(x - w / 2, y, 0, x + w / 2, end, d, 'k');
    };
    f.push(0, 0, 0, (side * Math.PI) / 2);
    f.push(0, 0, L);
    // Corners, pilasters and their capitals. Window bays, not a fixed number of metres, drive the spacing.
    const w = Math.min(off * 0.73, slim ? 0.32 : 0.54);
    for (const sign of [-1, 1]) {
      const x = sign * (half - w / 2 - 0.03);
      pier(x, 0.035, stop, w, stone ? 0.25 : 0.15, slim ? trim : wall, wood ? SURFACE.oak : 0);
      if (!slim) {
        pier(x, stop - 0.31, stop + 0.035, w + 0.05, 0.29, accent);
        pier(x, 0.025, 0.49, w + 0.05, 0.21, trim);
      }
    }
    const stride = glass ? 3 : stone || clay ? 2 : slim ? 2 : 3;
    const count = Math.floor((n - 1) / stride);
    const start = Math.max(1, Math.round((n - (count - 1) * stride) / 2));
    const end = front && B.type === 'hq' ? H - 3.06 : stop;
    for (let i = start; i < n && count > 0; i += stride) {
      const x = off + i * cw - half;
      const pw = glass ? 0.105 : stone ? 0.35 : loft ? 0.28 : 0.205;
      const d = glass || deco || wood ? 0.48 : loft ? 0.15 : 0.29;
      const base = front && (store || Math.abs(x - (B.door?.x || 0)) < (B.door?.w || 2) / 2 + 1.1 || B.sign) ? low : 0.04;
      if (front && base === low && end > low) pier(x, 2.94, low, pw, Math.min(d, 0.23), trim);
      pier(x, base, end, pw, d, wood ? '#b47749' : stone ? pearl : loft ? wall : trim, wood ? SURFACE.oak : 0);
      if (deco && end > base) pier(x, base, end + 0.46, 0.09, d + 0.035, bronze);
    }
    // Architectural rhythm: projecting spandrels on offices, string courses on masonry.
    for (let fl = 1; fl < B.floors; fl++) {
      if (front && fl === 1 && (store || B.sign)) continue;
      if (!ribbon && !slim && fl % 3 !== 1) continue;
      const y = fl * FLOOR_H;
      const h = ribbon ? 0.32 : glass ? 0.12 : slim ? 0.21 : 0.135;
      f.col(ribbon ? wall : slim ? trim : pearl).box(
        -half,
        y - h * 0.48,
        0,
        half,
        y + h * 0.52,
        ribbon ? 0.38 : glass ? 0.18 : slim ? 0.32 : 0.18,
        'k',
      );
    }
    f.pop();
    f.pop();
  }
}

// A fixed surround. The glass moves without an applied bar, pull or opaque door leaf.
export function portal(f, B, dx, dw, z, rc, rs, store) {
  const classic = ['classic', 'brick', 'deco', 'cedar'].includes(B.style),
    metal = classic ? bronze : '#a9bdc8';
  const w = dw / 2,
    span = Math.min(B.w / 2 - Math.abs(dx) - 0.04, w + 1.05);
  f.push(dx, 0, z);
  // Only the projecting canopy contributes to the distant silhouette. Keep the rest in the near range.
  if (!store) {
    f.col(iron).box(-span, 2.75, 0, span, 2.925, 1.61, 'k');
    f.col(metal).box(-span, 2.78, 1.61, span, 2.84, 1.63, 'ktblr');
    f.col('#c09363', 0, SURFACE.oak).box(-span + 0.06, 2.725, 0.04, span - 0.06, 2.75, 1.56, 't');
  }
  const hardware = f.o.I.length;
  f.col(iron).box(-w - 0.16, 2.4, 0, w + 0.16, 2.59, 0.19, 'k');
  f.col('#ffddaa', 0, 2).box(-w, 2.412, 0.19, w, 2.445, 0.201, 'ktblr');
  f.col(slate).box(-w - 0.15, 0.006, 0, w + 0.15, 0.038, 0.49, 'kb');
  for (const side of [-1, 1]) {
    const x = side * (w + 0.08);
    f.col(iron).box(x - 0.08, 0, 0, x + 0.08, 2.4, 0.16, 'ktb');
    f.col(metal).box(x - 0.025, 0, 0.16, x + 0.025, 2.4, 0.19, 'ktb');
    if (!store && span > w + 0.48) {
      const p = side * (w + 0.38);
      f.col(classic ? '#986545' : slate, 0, classic ? SURFACE.oak : 0).box(p - 0.17, 0, 0, p + 0.17, 2.75, 0.22, 'kb');
      f.col('#ffdfaf', 0, 2).box(p - 0.04, 0.82, 0.22, p + 0.04, 2.26, 0.24, 'k');
    }
    f.ext.aH = [side * w * rc, -side * w * rs];
    // Frameless polished edge, visible from both sides, recessed in the guide rather than a handle.
    f.col('#bddbe1').box(side * 0.003, 0.045, 0.008, side * 0.014, 2.4, 0.019, 'ktbrl');
    f.ext.aH = [0, 0];
  }
  if (!store) {
    f.col('#ffe1ac', 0, 2).box(-span + 0.15, 2.711, 1.25, span - 0.15, 2.726, 1.34, 't');
    f.col(slate);
    for (const side of [-1, 1])
      f.rod([side * (span - 0.2), 2.92, 1.34], [side * (span - 0.2), B.sign ? 2.97 : 3.37, 0], 0.023, 4);
  }
  f.pop();
  return hardware;
}

// A continuous rectangular sweep. Adjacent sides share a mitre line from the same
// cross-section (outset, height, colour of following face, optional finish).
// At a billboard cut, terminate both neighbouring ends against solid cheeks.
const EDGES = ['front', 'right', 'back', 'left'];
function perimeter(f, B, section, cut, cheek) {
  for (let i = 0; i < 4; i++) {
    if (cut?.[i]) continue;
    const w = (i % 2 ? B.d : B.w) / 2,
      z = (i % 2 ? B.w : B.d) / 2;
    const left = cut?.[(i + 3) % 4],
      right = cut?.[(i + 1) % 4];
    const p = ([d, y], sign) => [sign * (w + ((sign < 0 ? left : right) ? -1.56 : d)), y, z + d];
    f.push(0, 0, 0, (i * Math.PI) / 2);
    for (let j = 1; j < section.length; j++) {
      const a = section[j - 1],
        b = section[j];
      f.col(a[2], 0, a[3] || 0);
      f.quad([p(a, -1), p(a, 1), p(b, 1), p(b, -1)], [0, a[0] - b[0], b[1] - a[1]]);
    }
    if (cheek)
      for (const sign of [-1, 1])
        if (sign < 0 ? left : right) {
          f.col(slate);
          for (const face of cheek)
            f.quad(
              face.map((j) => p(section[j], sign)),
              [sign, 0, 0],
            );
        }
    f.pop();
  }
}
export function band(f, B, y, h, d, col) {
  perimeter(f, B, [
    [0, y, col],
    [d, y, col],
    [d, y + h, col],
    [0, y + h],
  ]);
}
export function coping(f, B, H) {
  const glass = B.style === 'glass',
    top = H + (glass ? 0.55 : 0.95);
  const classic = ['classic', 'deco'].includes(B.style);
  const trim = B.colors?.trim || pearl;
  if (tiled(B)) {
    // A single pitched tile surface connected to its soffit, fascia, coping and inner wall.
    // No paper-thin strips or overlapping corner panels; the well returns all the way to the deck.
    const clay = B.style === 'terracotta' ? '#b45436' : '#b96445';
    perimeter(f, B, [
      [0, H + 0.34, '#85583b'],
      [0.73, H + 0.34, '#714635'],
      [0.73, H + 0.48, '#9c5136'],
      [0.78, H + 0.48, clay],
      [0.78, H + 0.57, clay, SURFACE.slate],
      [-0.52, H + 1.59, '#894130'],
      [-0.52, H + 1.67, clay],
      [-0.75, H + 1.67, '#723b2c'],
      [-0.75, H + 1.54, '#d1bba2'],
      [-0.7, H + 1.54, '#d1bba2'],
      [-0.7, H],
    ]);
    return;
  }
  if (B.roofKind === 'mansard') return;
  band(f, B, H + 0.095, glass ? 0.13 : 0.17, glass ? 0.24 : classic ? 0.43 : 0.32, classic ? pearl : iron);
  // The top wraps over the original 30 cm parapet and down its inner face.
  const c = glass ? iron : trim,
    d = classic ? 0.33 : 0.19;
  perimeter(f, B, [
    [0, top - 0.135, c],
    [d, top - 0.135, c],
    [d, top + 0.075, c],
    [-0.375, top + 0.075, c],
    [-0.375, top - 0.075, c],
    [-0.3, top - 0.075],
  ]);
}

export function mansard(f, B, H) {
  const top = H + (B.style === 'glass' ? 0.55 : 0.95),
    rise = 1.84;
  const cut = EDGES.map((edge) => B.roofSigns?.some((s) => s.edge === edge));
  // Leave a full-width service well, backed right down to the slab. The flat top,
  // front and back of each interrupted skirt share the same two end caps.
  perimeter(
    f,
    B,
    [
      [0, top - 0.13, slate],
      [0.09, top - 0.13, slate],
      [0.09, top, B.colors?.roof || slate, SURFACE.slate],
      [-0.94, top + rise, slate],
      [-1.16, top + rise, slate],
      [-1.16, H, slate],
      [-0.3, H, slate],
      [-0.3, top - 0.13],
    ],
    cut,
    [
      [0, 1, 2, 7],
      [7, 2, 3, 4],
      [7, 4, 5, 6],
    ],
  );
  for (let i = 0; i < 4; i++) {
    if (cut[i]) continue;
    const w = (i % 2 ? B.d : B.w) / 2,
      z = (i % 2 ? B.w : B.d) / 2;
    const n = Math.max(1, Math.floor((2 * w - 3.4) / 4));
    f.push(0, top, 0, (i * Math.PI) / 2);
    for (let j = 0; j < n; j++) {
      const x = ((2 * j + 1 - n) * (w - 1.8)) / n;
      f.col(pearl).box(x - 0.62, 0.09, z - 0.83, x + 0.62, 1.36, z + 0.085, 'kt');
      f.col('#263e50').box(x - 0.5, 0.25, z + 0.085, x + 0.5, 1.25, z + 0.12, 'k');
      f.col(pearl).box(x - 0.036, 0.24, z + 0.12, x + 0.036, 1.28, z + 0.146, 'k');
      f.col(slate).box(x - 0.72, 1.36, z - 0.86, x + 0.72, 1.49, z + 0.18, 'k');
    }
    f.pop();
  }
}

// A shop awning is a folded solid, including the reverse of its valance and both end returns.
// Adjacent stripes tile the same sloping plane; there is no overlay at the same depth.
export function awning(f, B, hd, top) {
  const color = B.colors?.accent || '#2a9d8f',
    w = (B.w - 1.1) / 2;
  const striped = B.type === 'cafe' || B.mixed === 'cafe' || (['brick', 'terracotta'].includes(B.style) && B.type !== 'gym');
  const n = striped ? Math.round((2 * w) / 0.53) * 2 + 1 : 1;
  const run = striped ? 1.16 : 1.42,
    drop = striped ? 0.4 : 0.13,
    y = top - drop;
  const side = (x) => [
    [x, top, hd],
    [x, y, hd + run],
    [x, y - 0.19, hd + run],
    [x, y - 0.19, hd + run - 0.085],
    [x, y - 0.075, hd + run - 0.085],
    [x, top - 0.075, hd],
  ];
  const a = side(-w),
    b = side(w);
  const face = (l, r, i, j, normal) => f.quad([l[i], r[i], r[j], l[j]], normal);
  let l = a;
  for (let k = 1; k <= n; k++) {
    const r = side(w * ((2 * k) / n - 1));
    f.col(k % 2 ? color : '#f4e9d1');
    face(l, r, 0, 1, [0, run, drop]);
    face(l, r, 1, 2, [0, 0, 1]);
    l = r;
  }
  f.col('#34414b');
  face(a, b, 2, 3, [0, -1, 0]);
  face(a, b, 3, 4, [0, 0, -1]);
  f.col('#756151');
  face(a, b, 4, 5, [0, -run + 0.085, -drop]);
  f.col(color);
  for (const edge of [a, b]) {
    const n = [Math.sign(edge[0][0]), 0, 0];
    f.quad([edge[0], edge[1], edge[4], edge[5]], n);
    f.quad([edge[1], edge[2], edge[3], edge[4]], n);
  }
  f.col('#ffe3ad', 0, 2).box(-w + 0.06, y - 0.163, hd + run - 0.117, w - 0.06, y - 0.13, hd + run - 0.085, 'f');
}

// Setback mechanical screen. Scale around the core; this keeps the roof terrace, ads and helipad free.
export function screen(f, B, H, x, z, w, d) {
  const h = Math.min(3.2, 0.24 * B.floors),
    trim = B.colors?.trim || pearl;
  f.push(x, H, z);
  f.col('#203643').box(-w, 0, -d, w, h, d, 'tb');
  f.col(trim).box(-w - 0.09, h, -d - 0.09, w + 0.09, h + 0.14, d + 0.09);
  for (let i = 0; i < 4; i++) {
    const a = i % 2 ? d : w,
      b = i % 2 ? w : d;
    f.push(0, 0, 0, (i * Math.PI) / 2);
    f.col('#ffdb91', 0, 2).box(-a, h - 0.16, b, a, h - 0.08, b + 0.03, 'ktbrl');
    for (let j = -2; j <= 2; j++) {
      const u = j * a * 0.44;
      f.col(trim).box(u - 0.058, 0, b, u + 0.058, h, b + 0.12, 'kbt');
    }
    f.pop();
  }
  f.pop();
}
