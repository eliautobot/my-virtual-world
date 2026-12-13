// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Airport aircraft: +z to the nose, +x to port. Sections are [z, half-width,
// keel, crown, roundness]. The outside and the pilot's window reveals use
// the same continuous surface, including the turn round the nose.
import * as T from 'three';
import { FB } from './furniture.js';

export const modelNames = Object.freeze({ prop: 'MX-12', jet: 'MX-620', heli: 'MX-4' });
export const sides = [1, -1];
export const profiles = {
  prop: [
    [-4.157, 0.018, 0.298, 0.552, 2],
    [-3.93, 0.077, 0.244, 0.568, 2.5],
    [-3.34, 0.148, 0.109, 0.608, 2.8],
    [-2.63, 0.226, -0.064, 0.687, 2.98],
    [-1.96, 0.296, -0.249, 0.794, 3.24],
    [-1.25, 0.384, -0.436, 0.896, 3.55],
    [-0.77, 0.44, -0.536, 0.932, 3.64],
    [-0.25, 0.477, -0.57, 0.94, 3.72],
    [0.4, 0.491, -0.57, 0.94, 3.72],
    [0.863, 0.49, -0.548, 0.932, 3.56],
    [1.032, 0.48, -0.503, 0.829, 3.27],
    [1.427, 0.45, -0.444, 0.409, 2.86],
    [1.551, 0.447, -0.43, 0.361, 2.78],
    [1.98, 0.452, -0.406, 0.322, 2.7],
    [2.316, 0.416, -0.351, 0.283, 2.65],
    [2.464, 0.371, -0.284, 0.238, 2.4],
    [2.528, 0.265, -0.214, 0.18, 2.1],
  ],
  jet: [
    [-6.191, 0.042, 0.415, 0.527, 2],
    [-5.968, 0.16, 0.296, 0.593, 2],
    [-5.34, 0.319, 0.138, 0.674, 2.04],
    [-4.4, 0.509, -0.166, 0.796, 2.03],
    [-3.3, 0.717, -0.572, 0.933, 2.07],
    [-2.07, 0.847, -0.847, 1.015, 2.1],
    [-1.24, 0.875, -0.91, 1.035, 2.14],
    [1.94, 0.875, -0.91, 1.035, 2.14],
    [2.84, 0.867, -0.903, 1.016, 2.14],
    [3.43, 0.834, -0.879, 0.956, 2.17],
    [3.794, 0.789, -0.842, 0.821, 2.19],
    [4.39, 0.689, -0.755, 0.315, 2.19],
    [4.66, 0.636, -0.707, 0.149, 2.15],
    [5.26, 0.53, -0.61, -0.003, 2.08],
    [5.87, 0.358, -0.499, -0.135, 2],
    [6.122, 0.226, -0.425, -0.217, 2],
    [6.212, 0.117, -0.38, -0.271, 2],
    [6.236, 0.009, -0.334, -0.326, 2],
  ],
  heli: [
    [-2.213, 0.228, 0.195, 0.784, 2.36],
    [-1.984, 0.411, -0.032, 0.877, 2.32],
    [-1.58, 0.664, -0.391, 1.014, 2.39],
    [-1.073, 0.824, -0.718, 1.055, 2.67],
    [-0.51, 0.916, -0.877, 1.048, 2.94],
    [0.045, 0.943, -0.92, 1.023, 3.06],
    [0.738, 0.931, -0.925, 0.98, 3.04],
    [1.376, 0.887, -0.916, 0.907, 2.94],
    [1.685, 0.843, -0.886, 0.806, 2.78],
    [2.046, 0.784, -0.86, 0.647, 2.53],
    [2.439, 0.683, -0.805, 0.365, 2.35],
    [2.705, 0.537, -0.706, 0.094, 2.18],
    [2.868, 0.328, -0.579, -0.109, 2.08],
    [2.926, 0.176, -0.477, -0.244, 2],
    [2.946, 0.01, -0.371, -0.359, 2],
  ],
};
export const paintRows = { prop: 0, jet: 2, heli: 4 };
export const pad = 0.026;
export function frame(far = false) {
  const f = new FB();
  f.far = far;
  f.ext.uv = [0, 0];
  return f;
}

// Monotone cubic slopes keep the joins tangent without raising the cowling
// into the sight line. Sample the true longitudinal slope for the normals.
export function sectionAt(rows) {
  const slope = rows.map((p, i) =>
    p.map((v, j) => {
      const a = rows[i - 1],
        b = rows[i + 1],
        dl = a ? (v - a[j]) / (p[0] - a[0]) : 0,
        dr = b ? (b[j] - v) / (b[0] - p[0]) : 0;
      if (!a || !b) return a ? dl : dr;
      return dl * dr <= 0 ? 0 : (2 * dl * dr) / (dl + dr);
    })
  );
  return (z) => {
    let i = 0;
    while (i + 2 < rows.length && z > rows[i + 1][0]) i++;
    const a = rows[i],
      b = rows[i + 1],
      h = b[0] - a[0],
      t = (z - a[0]) / h;
    return a.map((v, j) => v + (b[j] - v) * t * t * (3 - 2 * t) + h * t * (1 - t) * ((1 - t) * slope[i][j] - t * slope[i + 1][j]));
  };
}
function point([z, w, b, t, n], a, side) {
  const c = Math.cos(a),
    s = Math.sin(a),
    r = Math.pow(Math.abs(c) ** n + Math.abs(s) ** n, -1 / n);
  return new T.Vector3(side * w * c * r, (b + t + (t - b) * s * r) * 0.5, z);
}
export function shell(f, type, inside = false) {
  // A finer matching inner and outer section prevents the raked jet
  // windscreen and its centre post from bending at triangle boundaries.
  skin(f, profiles[type], type, inside, '#ffffff', type === 'jet' && !f.far ? 26 : 20);
}
export function pod(f, rows, color, n = 9) {
  skin(f, rows, null, false, color, n);
}
function skin(f, rows, type, inside, color, resolution) {
  const at = sectionAt(rows),
    lo = rows[0][0],
    hi = rows.at(-1)[0];
  const zs = [lo],
    n = f.far ? Math.ceil(resolution * 0.4) : resolution;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1][0],
      b = rows[i][0],
      pitch = type !== 'jet' ? 0.214 : a >= 2.84 && a < 4.66 ? 0.115 : 0.31,
      steps = f.far ? 1 : Math.max(2, Math.ceil((b - a) / pitch));
    for (let j = 1; j <= steps; j++) zs.push(a + ((b - a) * j) / steps);
  }
  f.col(color);
  for (const side of sides) {
    const ring = (paintRows[type] || 0) + (side < 0 ? 1 : 0);
    let prev;
    for (const z of zs) {
      const p = at(z),
        l = at(z - 0.0001),
        r = at(z + 0.0001),
        row = [];
      for (let j = 0; j <= n; j++) {
        const t = j / n,
          a = (t - 0.5) * Math.PI,
          v = point(p, a, side);
        const tan = point(p, a + 0.0001, side).sub(point(p, a - 0.0001, side)),
          dz = point(r, a, side).sub(point(l, a, side));
        const normal = tan
          .cross(dz)
          .normalize()
          .multiplyScalar(inside ? -side : side);
        if (type)
          f.ext.uv = [pad + ((1 - 2 * pad) * (z - lo)) / (hi - lo), ((inside ? -1 : 1) * (ring + pad + (1 - 2 * pad) * (1 - t))) / 6];
        row.push(f.vert(v.x, v.y, z, normal.x, normal.y, normal.z));
      }
      if (prev)
        for (let j = 0; j < n; j++) {
          f.tri(prev[j], prev[j + 1], row[j]);
          f.tri(row[j], prev[j + 1], row[j + 1]);
        }
      prev = row;
    }
  }
  f.ext.uv = [0, 0];
  if (inside) return;
  for (const d of sides) {
    const z = d > 0 ? hi : lo,
      p = at(z);
    if (type) f.col(type === 'heli' ? '#25323d' : type === 'jet' ? '#e9eef0' : '#24262b');
    const mid = f.vert(0, (p[2] + p[3]) / 2, z, 0, 0, d);
    let last;
    for (let j = 0; j <= n * 2; j++) {
      const v = point(p, (j / n - 0.5) * Math.PI, 1),
        ix = f.vert(v.x, v.y, z, 0, 0, d);
      if (j) f.tri(mid, last, ix);
      last = ix;
    }
  }
}

// Planform stations [span, leading, trailing, offset, thickness ratio, colour
// of the following strip]. The foil follows the sweep *and* the bend into the
// winglet. Hinge lines are narrow bands of the skin rather than loose decals.
export function foil(f, stations, base, { fin = false, mirror = 1, seam = 0.747, edge, detail = 8 } = {}) {
  const n = f.far ? 4 : detail;
  const u = Array.from({ length: n + 1 }, (_, i) => (1 - Math.cos((Math.PI * i) / n)) * 0.5);
  if (!f.far && seam) u.push(seam, seam + 0.008);
  if (!f.far && edge) u.push(0.086);
  u.sort((a, b) => a - b);
  function sample(i, t, s) {
    const [r, front, back, o, k] = stations[i],
      ch = front - back;
    const thickness = 5 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4) * ch * k * s;
    // Rotate the section normal through a rounded tip instead of turning
    // every foil horizontally into an increasingly thin vertical knife edge.
    const a = stations[Math.max(i - 1, 0)],
      b = stations[Math.min(i + 1, stations.length - 1)];
    const angle = Math.atan2(b[3] - a[3], b[0] - a[0]);
    const span = r - Math.sin(angle) * thickness,
      h = o + Math.cos(angle) * thickness;
    return fin ? new T.Vector3(mirror * h, span, front - t * ch) : new T.Vector3(mirror * span, h, front - t * ch);
  }
  const last = stations.length - 1;
  for (const s of sides) {
    const rows = stations.map((station, i) =>
      u.map((t) => {
        const p = sample(i, t, s);
        const chord = sample(i, Math.min(1, t + 0.0001), s).sub(sample(i, Math.max(0, t - 0.0001), s));
        const across = sample(Math.min(i + 1, last), t, s).sub(sample(Math.max(0, i - 1), t, s));
        const norm = across
          .cross(chord)
          .normalize()
          .multiplyScalar((fin ? -1 : 1) * mirror * s);
        if (t === 0) norm.set(0, 0, 1);
        return [p.x, p.y, p.z, norm.x, norm.y, norm.z];
      })
    );
    for (let i = 0; i < last; i++) {
      const body = stations[i][5] || base;
      let prev;
      for (let j = 0; j < u.length - 1; j++) {
        const mid = (u[j] + u[j + 1]) / 2;
        const col = edge && mid < 0.086 ? edge : seam && mid > seam && mid < seam + 0.008 ? '#687078' : body;
        if (!prev || col !== prev.col) {
          f.col(col);
          prev = { a: f.vert(...rows[i][j]), b: f.vert(...rows[i + 1][j]), col };
        }
        const c = f.vert(...rows[i][j + 1]),
          d = f.vert(...rows[i + 1][j + 1]);
        f.tri(prev.a, prev.b, c);
        f.tri(prev.b, d, c);
        prev = { a: c, b: d, col };
      }
    }
  }
  for (const i of [0, last]) {
    const normal = sample(i, 0.5, 1)
      .sub(sample(i === 0 ? 1 : last - 1, 0.5, 1))
      .normalize();
    const p = sample(i, 0.5, 0);
    f.col(stations[i ? last - 1 : 0][5] || base);
    const vertex = (v) => f.vert(v.x, v.y, v.z, normal.x, normal.y, normal.z);
    const root = vertex(p);
    for (const s of sides) {
      let a = vertex(sample(i, 0, s));
      for (let j = 1; j < u.length; j++) {
        const b = vertex(sample(i, u[j], s));
        f.tri(root, a, b);
        a = b;
      }
    }
  }
}
const alongZ = new T.Matrix4().makeRotationX(Math.PI / 2),
  alongX = new T.Matrix4().makeRotationZ(-Math.PI / 2);
export function turned(f, x, y, z, axis, profile, col, n = 18) {
  f.push(x, y, z);
  f.m.multiply(axis === 'x' ? alongX : alongZ);
  f.col(col).lathe(0, 0, profile, f.far ? Math.max(6, Math.floor(n * 0.47)) : n);
  f.pop();
}
export function wheel(f, x, y, z, r, width, hub) {
  const u = width / 2;
  const draw = (p, c, n = 20) =>
    turned(
      f,
      x,
      y,
      z,
      'x',
      p.map(([a, b]) => [a * r, b * u]),
      c,
      n
    );
  if (f.far) {
    draw(
      [
        [0, -1],
        [0.88, -1],
        [1, -0.48],
        [1, 0.48],
        [0.88, 1],
        [0, 1],
      ],
      '#23262b',
      16
    );
    return;
  }
  draw(
    [
      [0.446, -0.935],
      [0.74, -1],
      [0.89, -0.88],
      [0.977, -0.57],
      [1, -0.32],
      [1, 0.32],
      [0.977, 0.57],
      [0.89, 0.88],
      [0.74, 1],
      [0.446, 0.935],
    ],
    '#202228'
  );
  for (const d of sides) {
    const part = (p, c) => draw(d > 0 ? p : p.map(([a, b]) => [a, -b]).reverse(), c, 16);
    part(
      [
        [0.47, 0.895],
        [0.452, 0.98],
        [0.38, 0.98],
        [0.356, 0.893],
      ],
      '#9faab2'
    );
    part(
      [
        [0.376, 0.903],
        [0.19, 0.911],
        [0.16, 1.019],
        [0, 1.032],
      ],
      hub
    );
    if (r > 0.2)
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        f.col('#282c32').sph(
          x + u * d * 0.919,
          y + 0.286 * r * Math.sin(a),
          z + 0.286 * r * Math.cos(a),
          0.009,
          0.047 * r,
          0.047 * r,
          5,
          2
        );
      }
  }
}
export function light(f, col, x, y, z, r = 0.045) {
  f.col(col, 0, 2).sph(x, y, z, r, 0.82 * r, 1.45 * r, f.far ? 5 : 8, f.far ? 3 : 5);
}
