// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// An outer skin, not extra walkable floor area. Street openings, every room and the picking footprint remain
// at their original positions. A set of closed projecting profiles replaces the four flat upper walls.
import { FLOOR_H as F } from '/shared/constants.js';
import { SURFACE } from './surface-codes.js';
import { hsh } from './qb.js';
import { coping, band } from './envelope.js';

// per style: column width, window width, sill, head (metres within a storey)
export const FACADE = [
  [1.5, 1.44, 0.14, 3.26],
  [2.8, 1.25, 0.95, 2.55],
  [3.0, 2.6, 0.95, 2.45],
  [3.2, 2.3, 0.6, 2.85],
  [2.6, 1.15, 0.9, 2.7],
  [3.0, 1.1, 1.0, 2.45],
  [3.6, 0.45, 0.35, 3.25],
];
export function facadeCols(sty, W) {
  const cw = FACADE[sty][0],
    n = Math.max(1, Math.floor((W - 1) / cw));
  return { n, cw, off: (W - n * cw) / 2 };
}

const charcoal = '#253747',
  ivory = '#eadcc2',
  copper = '#be7646',
  brass = '#cca05c',
  iron = '#384453';
const rand = (B) => Math.floor(hsh(B.seed | 0, 743) * 1000);
export function profile(B, side, W, grid) {
  const { n, cw, off } = grid,
    S = B.style,
    end = B.floors * F,
    seed = rand(B),
    store = !!B.mixed || ['shop', 'cafe', 'gym', 'restaurant'].includes(B.type);
  const base = !side && (store || B.sign) ? F + 0.36 : F;
  const high = !side && B.type === 'hq' ? end - 3.08 : end;
  const out = [];
  if (high - base < 2 || n < 2 || S === 'glass' || S === 'museum' || B.top > 0) return out;
  // Each tier returns to the unmodified corners. At each setback, a horizontal surface closes the mass.
  const tier = (y, h, points, mode) => {
    if (h <= y) return;
    const path = [[0, 0], ...points, [W, 0]];
    out.push({ y, h, path, mode });
  };
  if (S === 'modern' || S === 'cedar' || S === 'concrete') {
    // Alternating occupied boxes cantilever over the street. The remaining half of each level is a recess.
    const span = Math.max(1, Math.ceil(n * (S === 'concrete' ? 0.62 : 0.52)));
    const step = Math.max(seed % 3 === 1 ? 3 : 2, Math.ceil(B.floors / 7));
    for (let j = 1, k = 0; j * F < high - 0.1; j += step, k++) {
      const left = (k + seed + side) % 2 === 0;
      const x = off + (left ? 0 : n - span) * cw,
        r = x + span * cw,
        d = (S === 'concrete' ? 1.28 : 1.44) - (side % 2) * 0.18;
      const y = j === 1 ? base : j * F + 0.02,
        h = Math.min(high, (j + step) * F - 0.02);
      if (h - y < 0.6) continue;
      tier(
        y,
        h,
        [
          [x, 0],
          [x, d],
          [r, d],
          [r, 0],
        ],
        left ? 'left' : 'right',
      );
    }
    return out;
  }
  // Oriel windows on masonry wings, a central risalit on stone, stepped piers on the Art Deco buildings.
  const stone = S === 'classic' || S === 'deco',
    two = !stone && n >= 5;
  const count = two ? (n > 7 && seed % 3 !== 1 ? 2 : 1) : Math.max(1, n - 2 * Math.round(n * 0.26));
  const indices = two ? [0, n - count] : [Math.floor((n - count) / 2)],
    pts = [];
  for (const i of indices) {
    const l = off + i * cw,
      r = l + cw * count,
      b = stone ? 0.025 : Math.min(0.57, cw * 0.2),
      d = stone ? 0.91 : 1.05 + 0.14 * (seed % 3);
    pts.push([l, 0], [l + b, d], [r - b, d], [r, 0]);
  }
  tier(base, high, pts, stone ? 'portico' : 'oriel');
  return out;
}

// Project local wall distance and height onto a folded envelope. Full width window coordinates are shared
// across the fold: turning, moving, or lengthening a building cannot stretch one floor over the next.
export function skin(q, B, a, n, W, y0, y1, base, tiers) {
  const t = [n[2], -n[0]],
    point = (u, y, d) => [a[0] + t[0] * u + n[0] * d, y0 + y, a[1] + t[1] * u + n[2] * d];
  const paint = { ...base, aS: [base.aS[0], 2, 0, 0], aF: [0, 0, 0, 0] };
  const panel = (l, r, d, e, y, h, mode) => {
    const width = r - l,
      delta = e - d,
      s = Math.hypot(width, delta);
    if (s < 0.0001 || h <= y + 0.001) return;
    const normal = [(width * n[0] - delta * t[0]) / s, 0, (width * n[2] - delta * t[1]) / s];
    const corners = [point(l, y, d), point(r, y, e), point(r, h, e), point(l, h, d)];
    const reveal = width < 0.06 || (mode === 'oriel' && width < 0.8);
    if (reveal) q.quad(corners, normal, paint);
    else {
      const main = d + e > 0.1;
      let wall = base;
      if (mode === 'oriel' && main && B.style === 'brick') {
        wall = { ...base, aWC: base.aWC.map((v) => v * 0.62), aTC: [0.052, 0.072, 0.078] };
      } else if (mode && !main) {
        wall = { ...base, aWC: base.aWC.map((v) => v * 0.76) };
      }
      q.quad(corners, normal, null, (v) => ({ ...wall, aF: [v === 1 || v === 2 ? r : l, y0 + (v < 2 ? y : h), W, B.floors] }));
    }
    if (d + e < 0.001 || width < 0.001) return;
    for (const [v, sign] of [
      [y, -1],
      [h, 1],
    ])
      q.quad([point(l, v, 0), point(r, v, 0), point(r, v, e), point(l, v, d)], [0, sign, 0], paint);
  };
  let y = 0;
  for (const tier of tiers) {
    panel(0, W, 0, 0, y, tier.y);
    for (let j = 1; j < tier.path.length; j++) {
      const [l, d] = tier.path[j - 1],
        [r, e] = tier.path[j];
      panel(l, r, d, e, tier.y, tier.h, tier.mode);
    }
    y = tier.h;
  }
  panel(0, W, 0, 0, y, y1 - y0);
}

// Use the builder's current transform before its nested frames are popped.
// The building id follows each planting through edits and floor cutaways.
export function planting(f, x, y, z, spec) {
  if (!f.plots) return;
  const a = f.m.elements;
  const frame = {
    x: a[12] + x*a[0] + z*a[8], y: a[13] + y,
    z: a[14] + x*a[2] + z*a[10], rot: Math.atan2(a[8], a[0]),
  };
  f.plots.push({ frame, building: f.ext.aB[0], ...spec });
}

// Keep small fixtures out of shadow and long-distance draws. These join the near range
// of the same index buffer; they never need their own objects or draw calls.
export function nearby(f, start) {
  if (!f.micro) return;
  for (let i = start; i < f.o.I.length; i++) f.micro.push(f.o.I[i]);
  f.o.I.length = start;
}
// Use the actual window opening (the same grid as the interior), including on a projecting
// bay. Both blocks sit against the wall. Never put a ledge across a shop window or doorway.
export function windowTrim(f, B, sty, grid, tiers, store) {
  const [, width, sill, head] = FACADE[sty],
    half = width / 2 + 0.165;
  const start = f.o.I.length;
  const colour = B.style === 'brick' ? '#d6c0a4' : B.style === 'terracotta' ? '#f1d4ad' : ivory;
  f.col(colour);
  for (let i = 0; i < grid.n; i++) {
    const u = grid.off + (i + 0.5) * grid.cw,
      x = u - B.w / 2;
    for (let fl = 0; fl < B.floors; fl++) {
      if (!fl && (store || Math.abs(x - (B.door?.x || 0)) < half + (B.door?.w || 2.4) / 2 + 1.07)) continue;
      if (B.type === 'hq' && fl === B.floors - 1) continue;
      const y = fl * F;
      let depth = 0;
      for (const { y: base, h, path } of tiers) {
        if (y + sill - 0.14 < base || y + head + 0.14 > h) continue;
        for (let j = 1; j < path.length; j++) {
          const [l, z] = path[j - 1],
            [r, end] = path[j];
          if (l <= u - half && r >= u + half && z === end) {
            depth = z;
            break;
          }
        }
      }
      f.box(x - half, y + head, depth, x + half, y + head + 0.14, depth + 0.15, 'k');
      f.box(x - half, y + sill - 0.14, depth, x + half, y + sill, depth + 0.205, 'k');
    }
  }
  nearby(f, start);
}

// Close the ends of a string course as well as the front. The return sits inside the wall.
function course(f, path, W, y, h, over, color, emit = 0) {
  f.col(color, 0, emit);
  for (let j = 1; j < path.length; j++) {
    const [l, d] = path[j - 1],
      [r, e] = path[j];
    if (d + e < 0.01 || r === l) continue;
    const a = l - W * 0.5,
      b = r - W * 0.5;
    const plane = (u, v) => [
      [a, v, d + u],
      [b, v, e + u],
    ];
    const [A, B] = plane(over, y),
      [C, D] = plane(over, y + h);
    const [E, G] = plane(-0.035, y),
      [K, M] = plane(-0.035, y + h);
    f.quad([A, B, D, C], [d - e, 0, r - l]);
    f.quad([E, G, B, A], [0, -1, 0]);
    f.quad([K, M, D, C], [0, 1, 0]);
    if (!d) f.quad([E, A, C, K], [-1, 0, 0]);
    if (!e) f.quad([G, B, D, M], [1, 0, 0]);
  }
}
function terrace(f, a, b, y, d, wood, green) {
  if (b - a < 1.45) return;
  f.col('#dad9cf').box(a, y, 0, b, y + 0.18, d, 'k');
  const start = f.o.I.length;
  // Glass uses FrontSide, so give the rail its inner and outer panes and closed end returns.
  f.col(iron).box(a - 0.04, y + 1.01, d - 0.085, b + 0.04, y + 1.075, d + 0.01);
  for (const normal of [-1, 1]) {
    const z = d - 0.04 + normal * 0.011;
    f.glass('#7597aa').quad(
      [
        [a, y + 0.18, z],
        [b, y + 0.18, z],
        [b, y + 1.01, z],
        [a, y + 1.01, z],
      ],
      [0, 0, normal],
    );
  }
  for (const x of [a, b]) {
    f.col(iron).box(x - 0.032, y + 0.18, d - 0.08, x + 0.032, y + 1.01, d, 'tb');
    f.box(x - 0.032, y + 1.01, 0, x + 0.032, y + 1.075, d - 0.085, 'kf');
    for (const normal of [-1, 1]) {
      const u = x + normal * 0.011;
      f.glass('#7597aa').quad(
        [
          [u, y + 0.18, 0],
          [u, y + 0.18, d - 0.06],
          [u, y + 1.01, d - 0.06],
          [u, y + 1.01, 0],
        ],
        [normal, 0, 0],
      );
    }
  }
  if (green) {
    const x = wood ? b - 1.29 : a + 0.12;
    f.col(wood ? copper : charcoal).box(x, y + 0.18, d - 0.68, x + 1.16, y + 0.56, d - 0.15, 'b');
    planting(f, x + .58, y + .55, d - .42, { color: '#487444', pot: [.6, .34, .25] });
  }
  nearby(f, start);
}
export function architecture(f, B, sty, cols, H, store) {
  const C = B.colors || {},
    trim = C.trim || ivory,
    seed = rand(B),
    S = B.style;
  const glass = S === 'glass',
    brick = S === 'brick',
    deco = S === 'deco',
    stone = deco || S === 'classic',
    villa = S === 'terracotta' || S === 'stucco',
    wood = S === 'cedar';
  const apartment = B.type === 'apartment';
  coping(f, B, H);
  // Keep the curtain wall on four planes. A continuous square datum marks the podium,
  // not a bulge, diagonal brace, freestanding fin or projection into the roof.
  if (glass && B.floors > 2) {
    const datum = (B.floors > 10 ? 3 : 2) * F;
    band(f, B, datum - 0.23, 0.35, 0.42, iron);
    band(f, B, datum + 0.12, 0.09, 0.33, trim);
    if (B.floors >= 10) {
      const step = 5 + (seed % 4);
      for (let y = datum + step * F; y < H - 3.1; y += step * F) band(f, B, y - 0.115, 0.23, 0.27, seed % 2 ? trim : iron);
    }
  }
  for (let side = 0; side < 4; side++) {
    const W = side % 2 ? B.d : B.w,
      D = side % 2 ? B.w : B.d,
      L = W / 2,
      grid = cols(sty, W);
    const { n, cw, off } = grid;
    const tiers = profile(B, side, W, grid);
    const front = side === 0,
      main = front || side === 2;
    f.push(0, 0, 0, (side * Math.PI) / 2);
    f.push(0, 0, D / 2);
    const rail = (l, r, lo, hi, depth, col, flag = 0) => {
      if (hi > lo && r > l) f.col(col, 0, flag).box(l, lo, 0, r, hi, depth, 'k');
    };
    const upright = (x, y, h, z, w, d, color, flag = 0) => {
      if (h > y) f.col(color, 0, flag).box(x - w / 2, y, z, x + w / 2, h, z + d, z <= 0 ? 'k' : '');
    };
    const small = f.o.I.length;
    if (glass) {
      const step = 2 + (seed % 3),
        y = B.floors > 10 ? 3 * F : 2 * F;
      const end = front && B.type === 'hq' ? H - 3.06 : H;
      for (let j = 0; j <= n; j++) {
        if (j > 0 && j < n && j % step) continue;
        const edge = j === 0 || j === n;
        upright(off + j * cw - L, y, end, 0, edge ? 0.17 : 0.079, edge ? 0.2 : 0.125, edge || seed % 2 ? trim : iron);
      }
    }
    if (!store || !front)
      for (const s of [-1, 1]) {
        const x = s * (L - 0.5 * off);
        upright(
          x,
          0.04,
          H,
          0,
          Math.min(off * (glass ? 0.54 : 0.78), stone ? 0.7 : 0.38),
          0.25,
          stone ? ivory : glass ? charcoal : trim,
        );
      }
    nearby(f, small);
    for (const { path, y, h, mode } of tiers) {
      const start = f.o.I.length;
      if (mode === 'left' || mode === 'right') {
        const a = path[1][0] - L,
          b = path[3][0] - L,
          d = path[2][1],
          left = mode === 'left',
          alt = left ? charcoal : wood ? copper : ivory;
        // Thick, three-sided frames around alternating projecting rooms. Timber screen at the closed end.
        const k = wood ? SURFACE.oak : 0;
        rail(a - 0.17, b + 0.17, y - 0.012, y + 0.215, d + 0.26, alt, k);
        rail(a - 0.17, b + 0.17, h - 0.215, h + 0.012, d + 0.26, alt, k);
        for (const x of [a, b]) upright(x, y + 0.215, h - 0.215, d - 0.03, 0.32, 0.29, alt, k);
        if (wood || (S === 'modern' && front)) {
          for (let i = 0; i < 5; i++)
            upright(
              (left ? a + 0.25 : b - 0.25) + (left ? 1 : -1) * i * 0.215,
              y + 0.215,
              h - 0.215,
              d - 0.01,
              0.087,
              0.35,
              copper,
              SURFACE.oak,
            );
        }
        nearby(f, start);
        if (main && (apartment || wood || S === 'modern')) {
          const inset = off * 0.5 + Math.min(off * 0.39, 0.19) + 0.075;
          const l = left ? b + 0.22 : -L + inset,
            r = left ? L - inset : a - 0.22;
          for (let m = Math.round(y / F); m * F < h - 1; m++) terrace(f, l, r, Math.max(m * F, y), 1.1, wood, m % 2 === 0);
        }
      } else {
        course(f, path, W, y - 0.055, 0.235, 0.17, stone ? ivory : charcoal);
        course(f, path, W, h - 0.23, 0.285, 0.23, stone ? ivory : charcoal);
        for (let m = 3; m < B.floors; m += 3)
          if (m * F < h - 0.2) course(f, path, W, m * F - 0.08, 0.16, 0.15, stone ? ivory : trim);
        for (const [x, d] of path)
          if (d > 0.5) upright(x - L, y + 0.18, h - 0.23, d - 0.04, deco ? 0.24 : 0.14, 0.14, deco ? brass : trim);
        if (stone && main) {
          const a = path[2][0] - L,
            b = path[3][0] - L,
            d = path[2][1];
          if (!deco)
            for (const x of [a, b]) {
              f.col(ivory).cyl(x, d + 0.23, 0.22, y + 0.33, h - 0.32, 8, 0.18, false);
              for (const y0 of [y + 0.15, h - 0.4]) f.box(x - 0.31, y0, d, x + 0.31, y0 + 0.28, d + 0.54);
            }
          if (deco) for (let i = -1; i <= 1; i++) upright((a + b) / 2 + i * 0.22, y, h, d, 0.1, 0.33, brass, 2);
        }
        nearby(f, start);
        if (stone && front && apartment) {
          const a = path[1][0] - L - 0.12,
            b = path[4][0] - L + 0.12;
          for (let m = 2; m * F < h - 1; m += 2) {
            terrace(f, -L + 0.25, a, m * F, 0.93, false, false);
            terrace(f, b, L - 0.25, m * F, 0.93, false, false);
          }
        }
        if (apartment && front && path.length > 6) {
          const a = path[4][0] - L + 0.11,
            b = path[5][0] - L - 0.11;
          for (let m = 2; m * F < h - 1; m++) terrace(f, a, b, m * F, 1.11, false, m % 2 === 0);
          if (villa && b - a > 3.2 && B.floors >= 3) {
            // The balcony has a straight, supported lintel too, with posts between windows.
            const first = f.o.I.length;
            const l = path[4][0] - L,
              r = path[5][0] - L;
            for (let x = l; x < r + 0.01; x += cw)
              upright(Math.max(a + 0.08, Math.min(b - 0.08, x)), h - F + 0.18, h - 0.58, 0.87, 0.14, 0.2, ivory);
            f.col(ivory).box(a, h - 0.58, 0.84, b, h - 0.41, 1.11);
            nearby(f, first);
          }
        }
      }
    }
    if ((stone || villa || brick) && front) windowTrim(f, B, sty, grid, tiers, store);
    if (front && tiers.length && stone && !store) {
      // A carved entrance portico. Column centres are derived from the real opening, never in its path.
      const dx = B.door?.x || 0,
        span = (B.door?.w || 2.4) / 2 + 1.21;
      if (Math.abs(dx) + span + 0.42 < L) {
        const start = f.o.I.length;
        for (const x of [dx - span, dx + span]) {
          f.col(ivory).cyl(x, 1.07, 0.19, 0.32, 2.91, 8, 0.16, false);
          f.box(x - 0.26, 0.03, 0.75, x + 0.26, 0.32, 1.39);
          f.box(x - 0.28, 2.9, 0.76, x + 0.28, 3.12, 1.38);
        }
        if (!B.sign) rail(dx - span - 0.31, dx + span + 0.31, 3.03, 3.34, 1.45, ivory);
        nearby(f, start);
      }
    }
    f.pop();
    f.pop();
  }
}
