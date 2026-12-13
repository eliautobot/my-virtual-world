// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Native furniture only. Keep FB itself neutral: buildings, character props, plants and other
// generators use the same primitives. All geometry here is baked once into the existing batches.
import { SURFACE } from './surface-codes.js';

const materials = new Map();
function palette(code, colors) {
  for (const color of colors.split(' ')) materials.set('#' + color, code);
}
palette(
  SURFACE.veneer,
  '644432 b78054 855331 a87a50 6e4a31 d6b88f 5b3a26 c9a878 5a3a24 a37c55 8a6040 8a5a36 9c6b41 7a5230 8a6242 895836 b98b57 c49a62 945c37 72482e',
);
palette(
  SURFACE.satin,
  'c79b60 a5afb4 8e9da9 9aa0a8 d2d6dc b9bec5 9aa1a6 d7dbe0 b8924a b8734a 9aa1aa 5c626b d4d8de c9a227 6f757e a7abb0 c9ced4 c9a45a a8802f e2bc72 788591 a7b6be',
);
palette(
  SURFACE.enamel,
  '273035 f4f1eb 202a36 374454 1b1c1f 1b1d22 121317 15171b 141416 2a2e35 24272b 2b2f36 111215 1d2030 0d0d12 eef0f2 f1f0ec ecf0ed 172736 243642 d43c37 0b5260',
);
palette(SURFACE.linen, '30343b 3c4048 4b5563 6b7280 3b2418 26313f 1e2a36 2b2f3a');
const fabric = new Set(
  'sofa sofa_l armchair beanbag rug gallery_bench loveseat sofa_lounge club_chair booth_round curve_sofa serp_sofa boucle_chair shell_chair pouf organic_rug chaise cafe_rug bed_double bed_single wingback_set yoga_mat vip_booth clothes_rack cafe_booth gaming_chair banquette_long'.split(
    ' ',
  ),
);
const timber = new Set(
  'desk desk_l desk_exec cubicle standing_desk meeting_table desk_home filing wardrobe nightstand kitchen counter dining_table cafe_table cafe_table4 bar_counter cafe_counter reception library_table communal_table'.split(
    ' ',
  ),
);

// One inset face for each axis at each of eight corners, sharing its vertices with bevels.
// Build topology once. FB.tri chooses winding even when a builder rotates the local frame.
const corners = [],
  triangles = [];
for (let i = 0; i < 8; i++) {
  const v = 3 * i;
  triangles.push(v, v + 1, v + 2);
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3,
      c = (a + 2) % 3;
    const A = 3 * (i ^ (1 << a)),
      B = 3 * (i ^ (1 << b)),
      C = 3 * (i ^ (1 << c));
    corners.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1, a]);
    if (A > v) triangles.push(v + b, v + c, A + c, v + b, A + c, A + b);
    if (B > v && C > v) {
      const opposite = 3 * (i ^ (1 << b) ^ (1 << c)) + a;
      triangles.push(v + a, B + a, opposite, v + a, opposite, C + a);
    }
  }
}

export const nativeBuilder = (Base) =>
  class extends Base {
    constructor(type) {
      super();
      this.tone = fabric.has(type) ? SURFACE.linen : timber.has(type) ? SURFACE.veneer : 0;
      // The repeated debate benches already have their own shaped edge profiles.
      this.soft = !type.startsWith('debate_') && type !== 'bench' && !type.includes('sign') && !type.startsWith('art_');
    }
    col(hex, tint = 0, emit = 0) {
      return super.col(hex, tint, emit || (tint ? this.tone : materials.get(hex)) || 0);
    }
    box(x0, y0, z0, x1, y1, z1, skip = '') {
      const x = Math.abs(x1 - x0),
        y = Math.abs(y1 - y0),
        z = Math.abs(z1 - z0);
      const thin = Math.min(x, y, z),
        mode = this.c[3] >> 1;
      // Only substantial closed solids. Never round a sign face, a glass pane, a seam, a light
      // or the tiny packages that can appear hundreds of times on a shelf.
      if (!this.soft || this.gl || skip || (mode && mode < 13) || thin < 0.034 || x * y + x * z + y * z < 0.19 || Math.max(x, y, z) > 4) {
        return super.box(x0, y0, z0, x1, y1, z1, skip);
      }
      const r = mode === SURFACE.linen ? Math.min(0.036, thin * 0.34) : Math.min(0.012, thin * 0.16);
      const base = this.o.P.length / 3,
        X = (x0 + x1) / 2,
        Y = (y0 + y1) / 2,
        Z = (z0 + z1) / 2;
      for (const [u, v, w, a] of corners) {
        this.vert(
          X + u * (x / 2 - (a === 0 ? 0 : r)),
          Y + v * (y / 2 - (a === 1 ? 0 : r)),
          Z + w * (z / 2 - (a === 2 ? 0 : r)),
          a === 0 ? u : 0,
          a === 1 ? v : 0,
          a === 2 ? w : 0,
        );
      }
      for (let j = 0; j < triangles.length; j += 3) this.tri(base + triangles[j], base + triangles[j + 1], base + triangles[j + 2]);
      return this;
    }
    // Real flat caps instead of two 0.1 mm transition rings and a duplicated pole per segment.
    // The sharp junction also leaves a clean highlight on brushed metal posts and knobs.
    cyl(x, z, r, y0, y1, n = 12, r1 = r, cap = true) {
      if (!cap || y1 <= y0 || !r || !r1) return super.cyl(x, z, r, y0, y1, n, r1, cap);
      this.lathe(
        x,
        z,
        [
          [r, y0],
          [r1, y1],
        ],
        n,
      );
      for (const up of [-1, 1]) {
        const y = up > 0 ? y1 : y0,
          radius = up > 0 ? r1 : r;
        const mid = this.vert(x, y, z, 0, up, 0);
        for (let j = 0; j < n; j++) {
          const t = (2 * Math.PI * j) / n;
          this.vert(x + radius * Math.sin(t), y, z + radius * Math.cos(t), 0, up, 0);
        }
        for (let j = 0; j < n; j++) this.tri(mid, mid + 1 + j, mid + 1 + ((j + 1) % n));
      }
      return this;
    }
    build() {
      this.endPart();
      // Baked contact falloff and sky bounce, including moving components before their pivot is
      // subtracted. Don't modify glass, lamps, emissive artwork, screens or the tint bit.
      for (const { o } of [this, ...(this.parts || [])]) {
        for (let i = 0, j = 0; i < o.P.length; i += 3, j += 4) {
          const mode = o.C[j + 3] >> 1;
          if (mode && mode < 13) continue;
          const h = Math.max(0, o.P[i + 1]),
            up = o.N[i + 1];
          const bounce = 0.95 + 0.09 * Math.min(1, h) + 0.08 * up - 0.21 * Math.max(0, -up);
          const k = bounce - 0.23 * Math.max(0, 1 - h / 0.22) * (1 - Math.max(0, up));
          o.C[j] *= k;
          o.C[j + 1] *= k;
          o.C[j + 2] *= k + 0.026 * (1 - up);
        }
      }
      return super.build();
    }
  };
