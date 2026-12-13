// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Builders use metres, +z bow, +x port. Everything bakes into one indexed
// FB mesh except a skipper's independently turning motors and removable roof.
import * as T from 'three';
import { FB } from './furniture.js';
export const WHITE = '#f6f5ec',
  GREY = '#a2abb2',
  STEEL = '#c2ccd3',
  DARK = '#16202a',
  SEAL = '#0e151e',
  GLASS = '#163247',
  WOOD = '#bd814d',
  GRIP = '#6b777d',
  VINYL = '#ecdfc9',
  NAVY = '#142d49',
  GOLD = '#dda553',
  TEAL = '#118c94',
  RED = '#ec4a2a',
  BLUE = '#1985ae';
export const sides = [-1, 1],
  TAU = Math.PI * 2;
const vec = (a) => new T.Vector3(...a);
const finish = new Map([
  [STEEL, 1],
  [GLASS, 2],
  [WOOD, 3],
  [GRIP, 4],
  [GOLD, 1],
  [VINYL, 6],
]);
export class Yard extends FB {
  constructor(far = false) {
    super();
    this.far = far;
    this.ext.coat = [0, 0, 0];
  }
  col(c, t = 0, e = 0) {
    this.ext.coat[0] = finish.get(c) || 0;
    return super.col(c, t, e);
  }
  // Loft a fair, raked hull with a chine, boot stripe and a rolled rail.
  // Keep the same waterline envelope as hullOf / water-marks. The sheer
  // overhang and flare start ABOVE it. A break is a real deck step.
  hull(
    F,
    {
      body,
      accent,
      edge = WHITE,
      liner = WHITE,
      cap = WHITE,
      boot = NAVY,
      sole = GRIP,
      floors,
      wall = 0.108,
      marks = [],
      flare = 0.09,
      rake = 0.023,
    }
  ) {
    const { L, B, transom, free, rise, draft, vee } = F;
    const n = this.far ? 12 : 32;
    const levels = floors || [[-L * 0.5, L * 0.5, free - 0.075]];
    const points = new Set(
      [...Array.from({ length: n + 1 }, (_, i) => L * (i / n - 0.5)), ...marks, ...levels.slice(1).map((row) => row[0])].map(
        (x) => +x.toFixed(6)
      )
    );
    const st = [...points]
      .sort((a, b) => a - b)
      .map((z) => {
        const t = z / L + 0.5,
          fwd = Math.max(0, Math.min(1, (1 - t) / 0.45)) ** 0.75,
          aft = transom + (1 - transom) * Math.min(1, t / 0.3);
        const w = B * 0.5 * Math.min(fwd, aft);
        // round the shoulder and the transom run without changing the water mask
        const r = Math.max(0, 1 - Math.abs(t - 0.55) / 0.108);
        const fair = w - 0.013 * B * r * r;
        const b = Math.max(0.012, Math.min(B * 0.5, fair + flare * B * t ** 3 * (1 - t) * 6 * T.MathUtils.smoothstep(t, 0.55, 0.81)));
        const s = free + rise * t * t,
          keel = -draft * (t > 0.85 ? 1 - ((t - 0.85) / 0.15) * 0.8 : t < 0.08 ? 0.8 + t * 2.5 : 1);
        return {
          z,
          b,
          s,
          w: Math.max(0.007, fair * 0.936),
          keel,
          dz: rake * L * t ** 7,
          inner: Math.max(0.003, b - wall),
          floor: Math.max(0.002, b - wall - 0.025 * B),
        };
      });
    const row = (frac, delta = 0, dy = 0) =>
      st.map((q) => [q.w + (q.b - q.w) * frac + delta * q.b, q.s * frac + dy, q.z + q.dz * frac]);
    const skin = [
      [st.map((q) => [0, q.keel, q.z]), boot],
      [st.map((q) => [q.w * 0.62, q.keel * (0.34 + 0.23 * vee), q.z]), boot],
      [st.map((q) => [q.w * 0.94, q.keel * 0.115, q.z]), boot],
      [row(0.048), boot],
      [row(0.079), edge],
      [row(0.113), accent],
      [row(0.767), body],
      [row(0.797), accent],
      [row(0.848), body],
      [row(0.916, 0.004), edge],
      [row(0.925, 0.012), DARK],
      [row(0.946, 0.013), STEEL],
      [row(0.959, 0.009), DARK],
      [row(1), edge],
    ];
    if (this.far) for (const i of [12, 11, 9, 8, 5, 2, 1]) skin.splice(i, 1);
    const strip = (lo, hi, c, sign) => {
      this.col(c);
      const faces = lo.map((p, j) => {
        const before = Math.max(j - 1, 0),
          after = Math.min(j + 1, lo.length - 1);
        return [lo, hi].map((line) => {
          const tan = vec(line[after]).sub(vec(line[before]));
          const norm = vec(hi[j]).sub(vec(p)).cross(tan).normalize();
          const [x, y, z] = line[j];
          return this.vert(x * sign, y, z, norm.x * sign, norm.y, norm.z);
        });
      });
      join(this, faces);
    };
    const cross = (a, b, y) => [
      [-a.floor, y, a.z],
      [a.floor, y, a.z],
      [b.floor, y, b.z],
      [-b.floor, y, b.z],
    ];
    for (const sign of sides) {
      for (let j = 1; j < skin.length; j++) {
        const [lo] = skin[j - 1],
          [hi, c] = skin[j];
        strip(lo, hi, c, sign);
        // Close the transom and narrow stem in the same colour bands.
        for (const i of [0, st.length - 1]) {
          const [x0, y0, z0] = lo[i],
            [x1, y1, z1] = hi[i];
          this.col(c).quad(
            [
              [0, y0, z0],
              [sign * x0, y0, z0],
              [sign * x1, y1, z1],
              [0, y1, z1],
            ],
            [0, i ? -(z1 - z0) : 0, i ? y1 - y0 : -1]
          );
        }
      }
      const rail = st.map((q) => [q.inner, q.s, q.z + q.dz]);
      strip(row(1), rail, cap, sign);
      strip(
        rail,
        st.map((q) => [q.floor, Math.min(...levels.map((a) => a[2])) - 0.06, q.z]),
        liner,
        sign
      );
    }
    // Floor, risers and inner faces at both ends. The sole extends a
    // little way into the liner; no cracks between adjacent stations.
    let last = levels[0][2];
    for (let i = 1; i < st.length; i++) {
      const a = st[i - 1],
        b = st[i],
        y = levels.find((r) => r[1] > (a.z + b.z) / 2)?.[2] ?? levels.at(-1)[2];
      const p = cross(a, b, y);
      for (const [j, q] of [
        [0, a],
        [1, b],
      ])
        for (const s of sides) {
          const ix = j ? (s === 1 ? 2 : 3) : s === 1 ? 1 : 0;
          p[ix][0] = s * Math.min(q.b - 0.001, q.floor + Math.min(0.023 * B, (q.s - y) * 0.27));
        }
      this.col(sole).quad(p, [0, 1, 0]);
      if (i === 1 || last !== y) {
        const y0 = i === 1 ? a.s : last,
          x = a.inner;
        this.col(liner).quad(
          [
            [-x, y0, a.z],
            [x, y0, a.z],
            [x, y, a.z],
            [-x, y, a.z],
          ],
          [0, 0, y0 > y ? 1 : -1]
        );
      }
      last = y;
    }
    // Close the small triangular forepeak between the flared bow and the deck.
    const p = st.at(-1);
    this.col(liner).quad(
      [
        [-p.inner, p.s, p.z + p.dz],
        [p.inner, p.s, p.z + p.dz],
        [p.floor, last - 0.08, p.z],
        [-p.floor, last - 0.08, p.z],
      ],
      [0, 0.4, -1]
    );
    return st;
  }
}
// Join the rows of a mesh. FB orients each face using the vertex normals.
export function join(f, rows, closed = false) {
  for (let j = 1; j < rows.length; j++) {
    const a = rows[j - 1],
      b = rows[j];
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const k = (i + 1) % a.length;
      f.tri(a[i], a[k], b[k]);
      f.tri(b[k], b[i], a[i]);
    }
  }
}
// Rounded horizontal sections: [height,centre x,centre z,half beam,
// half length,corner radius,paint up to the next section].
export function trunk(f, rows, c, seg = 3) {
  const n = f.far ? 1 : seg;
  const loops = rows.map(([y, x, z, w, d, r]) => {
    const loop = [];
    r = Math.min(r, w * 0.998, d * 0.998);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j <= n; j++) {
        const a = ((i + j / n) * Math.PI) / 2,
          u = Math.sin(a),
          v = Math.cos(a);
        loop.push([x + (i < 2 ? 1 : -1) * (w - r) + u * r, y, z + (i === 0 || i === 3 ? 1 : -1) * (d - r) + v * r, u, v]);
      }
    return loop;
  });
  for (let j = 1; j < rows.length; j++) {
    f.col(rows[j - 1][6] || c);
    join(
      f,
      [loops[j - 1], loops[j]].map((loop) =>
        loop.map(([x, y, z, u, v], i) => {
          const a = loops[j - 1][i],
            b = loops[j][i],
            dy = b[1] - a[1];
          return f.vert(x, y, z, u * dy, -((b[0] - a[0]) * u + (b[2] - a[2]) * v), v * dy);
        })
      ),
      true
    );
  }
  for (const sign of sides) {
    const j = sign < 0 ? 0 : rows.length - 1;
    const [y, x, z] = rows[j];
    f.col(rows[j][6] || c);
    const mid = f.vert(x, y, z, 0, sign, 0),
      idx = loops[j].map(([x, y, z]) => f.vert(x, y, z, 0, sign, 0));
    idx.forEach((v, i) => f.tri(mid, v, idx[(i + 1) % idx.length]));
  }
}
export function pad(f, x, y, z, w, h, d, r, c, lip = 0.018, stitched = false) {
  const l = Math.min(lip, h * 0.4, w * 0.15, d * 0.15, r * 0.7),
    a = w * 0.5,
    b = d * 0.5;
  if (f.far) {
    f.col(c).boxC(x, y + h * 0.5, z, a, h * 0.5, b);
    return;
  }
  const rows = [
    [y, x, z, a - l, b - l, r - l],
    [y + l, x, z, a, b, r],
    [y + h - l, x, z, a, b, r],
    [y + h, x, z, a - l, b - l, r - l],
  ];
  if (stitched) rows.splice(2, 0, [y + h * 0.56, x, z, a + 0.002, b + 0.002, r, WHITE], [y + h * 0.67, x, z, a, b, r]);
  trunk(f, rows, c, 2);
}
export function tube(f, pts, r, c, n = 7, loop = false) {
  f.col(c);
  const vs = pts.map(vec),
    rows = [],
    len = pts.length;
  let ref;
  for (let j = 0; j < len; j++) {
    const before = vs[j ? j - 1 : loop ? len - 1 : 0],
      after = vs[j < len - 1 ? j + 1 : loop ? 0 : j];
    const tangent = after.clone().sub(before).normalize();
    if (!ref) ref = new T.Vector3(...(Math.abs(tangent.y) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = tangent.clone().cross(ref).normalize(),
      u = (ref = v.clone().cross(tangent).normalize());
    const row = [];
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n,
        norm = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
      const p = vs[j].clone().addScaledVector(norm, r);
      row.push(f.vert(p.x, p.y, p.z, norm.x, norm.y, norm.z));
    }
    rows.push(row);
  }
  if (loop) rows.push(rows[0]);
  join(f, rows, true);
}
export function ring(f, x, y, z, r, th, c, tilt = 0, n = 20) {
  tube(
    f,
    Array.from({ length: n }, (_, k) => {
      const a = (TAU * k) / n;
      return [x + r * Math.cos(a), y + r * Math.sin(a) * Math.cos(tilt), z - r * Math.sin(a) * Math.sin(tilt)];
    }),
    th,
    c,
    6,
    true
  );
}
export function rail(f, pts, height, spacing, th = 0.018, rails = 1) {
  const top = pts.map(([x, y, z]) => [x, y + height, z]);
  tube(f, top, th, STEEL, f.far ? 4 : 7);
  for (let j = 1; j < rails; j++)
    tube(
      f,
      pts.map(([x, y, z]) => [x, y + (height * j) / rails, z]),
      th * 0.67,
      STEEL,
      5
    );
  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) dist += vec(pts[i]).distanceTo(vec(pts[i - 1]));
    if (i && i !== pts.length - 1 && dist < spacing) continue;
    f.col(STEEL).rod(pts[i], top[i], th * 0.91, f.far ? 4 : 6);
    dist = 0;
  }
}
export function cleat(f, x, y, z, s = 1) {
  if (f.far) return;
  f.col(STEEL);
  for (const dir of sides) f.rod([x, y - 0.025 * s, z + dir * 0.05 * s], [x, y + 0.05 * s, z + dir * 0.066 * s], 0.018 * s, 6);
  f.rod([x, y + 0.05 * s, z - 0.138 * s], [x, y + 0.05 * s, z + 0.138 * s], 0.018 * s, 7);
}
// A label embossed on one surface, corners seen from the outside: bottom
// left, bottom right, top right, top left. A single shared print atlas.
export function mark(f, id, p, n) {
  if (f.far) return;
  f.col(WHITE);
  const idx = p.map(([x, y, z], i) => {
    f.ext.coat = [5, i === 1 || i === 2 ? 1 : 0, (id + (i > 1 ? 0.025 : 0.975)) / 16];
    return f.vert(x, y, z, ...n);
  });
  f.ext.coat = [0, 0, 0];
  f.tri(idx[0], idx[1], idx[2]);
  f.tri(idx[0], idx[2], idx[3]);
}
export function badge(f, id, x, y, z, w, h, side = 0) {
  const a = w * 0.5,
    b = h * 0.5,
    p = (u, v) => [x + (side ? 0 : -u), y + v, z + (side ? -side * u : 0)];
  mark(f, id, [p(-a, -b), p(a, -b), p(a, b), p(-a, b)], side ? [side, 0, 0] : [0, 0, -1]);
}
