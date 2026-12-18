// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Apex GT. Original rear-engined 2+2; dimensions in metres, nose +Z.
// q is the station on the centreline. Stations fan out around the ends,
// so the door belt, fender, glazing and bumper share exact cut edges.
import { wingMirror } from './wing-mirrors.js';
import { createCarMesh } from './car-mesh.js';
import { curve, mix, pt, ease, wave, delta, tooling, badge, finishCoach } from './coachwork.js';
import { apexCabin } from './apex-cabin.js';
const ink = 0x0b0e13,
  carbon = 0x191d23,
  slate = 0x333b45,
  steel = 0x818c99,
  silver = 0xd6e0e7,
  paint = 0xffffff,
  glass = 0x283849,
  stop = 0x85252b,
  led = 0xd8ddd6;
const sides = [-1, 1],
  axles = [1.236, -1.213],
  track = 1.51,
  radius = 0.357;
const tail = -2.126,
  deck = -1.585,
  header = -0.686,
  brow = 0.157,
  cowl = 0.964,
  nose = 2.147;
const cut = -0.583,
  hinge = 0.788,
  base = 0.165;
const sideZ = curve([
  [tail, -1.918],
  [deck, -1.47],
  [header, -0.668],
  [0, -0.025],
  [cowl, 0.835],
  [1.43, 1.355],
  [1.91, 1.744],
  [nose, 1.872],
]);
// Roof and both sheets of curved glass follow a single tangent field.
const roof = curve([
  [deck, 0.937, 0.353],
  [-1.043, 1.176, 0.364],
  [header, 1.272, 0.17],
  [-0.31, 1.308, 0],
  [-0.02, 1.285, -0.165],
  [brow, 1.241, -0.354],
  [0.42, 1.12, -0.504],
  [cowl, 0.862, -0.438],
]);
const waist = curve([
  [tail, 0.803],
  [deck, 0.918, 0.039],
  [-1.26, 0.923, 0],
  [-0.68, 0.876],
  [-0.22, 0.846],
  [0.37, 0.831, 0],
  [cowl, 0.8405, 0],
  [1.303, 0.821],
  [1.603, 0.787],
  [1.808, 0.739, -0.365],
  [1.993, 0.638, -0.741],
  [nose, 0.51, -0.888],
]);
const width = curve([
  [tail, 0.827],
  [-1.71, 0.878],
  [-1.28, 0.904, 0],
  [-0.976, 0.889],
  [-0.515, 0.833],
  [-0.064, 0.816, 0],
  [0.705, 0.841],
  [1.323, 0.878, 0],
  [1.775, 0.864],
  [nose, 0.802],
]);
const beltX = curve([
  [tail, 0.701],
  [deck, 0.683],
  [-1.19, 0.705],
  [-0.36, 0.728],
  [0.48, 0.737],
  [cowl, 0.714, 0],
  [1.58, 0.737],
  [1.947, 0.759],
  [nose, 0.736],
]);
const slope = curve([
  [tail, 0.113],
  [deck, 0.119],
  [-0.46, 0.082],
  [0.57, 0.088],
  [1.38, 0.054],
  [1.584, 0.064],
  [1.78, 0.079],
  [nose, 0.105],
]);
const mid = curve([
  [tail, 0.828, -0.03],
  [-2.036, 0.831, 0],
  [-1.882, 0.838, 0.149],
  [deck, 0.937, 0.353],
  [cowl, 0.862, -0.195],
  [1.27, 0.783, -0.249],
  [1.69, 0.671, -0.27],
  [2.026, 0.556, -0.469],
  [nose, 0.471, -1.085],
]);
const ledge = (q) => waist(q) - slope(q);

const archGap = 0.383;
const spread = (q, u) => q + (sideZ(q) - q) * u * u * (1 - 0.43 * ease((q - 1.238) / 0.915) - 0.42 * ease((deck - q) / 0.54));
function top(q, u) {
  const b = waist(q),
    h = mid(q),
    r = Math.abs(u);
  // The shoulder builds progressively away from the screen, not as an
  // extra hump on the bonnet. A narrow raised line breaks the hood highlight.
  const shape = ease((q - cowl) / 0.62);
  const across = mix(r * r, ease((r - 0.41) / 0.546), shape);
  const rib = 0.0085 * wave(r - 0.588, 0.067) * ease((q - cowl) / 0.35) * ease((nose - q) / 0.36);
  return [u * beltX(q), mix(h, b, across) + rib, spread(q, u)];
}
const crown = (q) =>
  mix(0.019, 0.0215, ease((q - deck) / (cowl - deck))) + 0.012 * wave(q + 0.25, 0.8) * ease((cowl - q) / 0.6) * ease((q - deck) / 0.48);
const gap = (q) => roof(q) - crown(q) - waist(q);
function canopy(q, u) {
  const h = gap(q);
  return [u * (beltX(q) - 0.413 * h - 0.025 * ease(h / 0.25)), roof(q) - crown(q) * u * u, spread(q, u)];
}
function pane(q, t) {
  const a = canopy(q, 1),
    b = top(q, 1);

  // Independent pillars roll in over the door glass.
  const y = mix(b[1], a[1], t),
    dy = y - b[1];
  return [beltX(q) - 0.368 * dy - 0.186 * dy * dy - 0.014 * dy * q * q, y, sideZ(q)];
}
const sideX = (q, y) => {
  const t = (ledge(q) - y) / (ledge(q) - base),
    sculpt = wave(q, 0.83);
  return (
    width(q) -
    0.009 * t -
    (0.054 - 0.021 * sculpt) * t * t * t -
    0.025 * sculpt * wave(t - 0.72, 0.219) +
    0.012 * sculpt * wave(t - 0.965, 0.08)
  );
};
function flank(q, t) {
  const z = sideZ(q),
    y = ledge(q),
    max = waist(q),
    w = beltX(q);
  const a = top(q, 1),
    d = [sideX(q, y), y, z];
  const b = [mix(w, d[0], 0.655), max + 0.004 - 0.012 * ease((q - 1.67) / 0.39), mix(a[2], z, 0.236)],
    c = [d[0] - 0.001, y + (max - y) * 0.678, mix(a[2], z, 0.682)];
  const e = pt(b, c, t);
  return pt(pt(pt(a, b, t), e, t), pt(e, pt(c, d, t), t), t);
}
function side(q, y) {
  const curveCut =
    0.217 * wave(q - cut, 0.215) * Math.max(0, (0.681 - y) / 0.521) ** 2.2 + 0.025 * wave(q - hinge, 0.11) * ease((0.56 - y) / 0.4);
  // Stop the lower crease before the wheel lips.
  const z = sideZ(q) + curveCut * ease((q + 0.85) / 0.23) * ease((0.89 - q) / 0.097);
  return [sideX(q, y), y, z];
}
const reflect = ([x, y, z], s) => [s * x, y, z];
const arc = (a, n) => (Math.PI * a) / n;
const columns = [0, 0.174, 0.339, 0.466, 0.537, 0.589, 0.65, 0.732, 0.826, 0.923, 1];
const fillet = [0, 0.28, 0.505, 0.705, 0.87, 1];
const wall = [0, 0.193, 0.383, 0.588, 0.747, 0.884, 0.952, 1];
// Only the sheet above the wheel is cut. The normals there come from
// the uncut side surface so a reflection never follows the tessellation.
function body(mesh) {
  const { pen, steps, patch, box } = mesh,
    loft = tooling(mesh);
  const station = (z) => {
    let lo = tail,
      hi = nose;
    for (let k = 0; k < 22; k++) {
      const q = (lo + hi) / 2;
      if (sideZ(q) < z) lo = q;
      else hi = q;
    }
    return (lo + hi) / 2;
  };
  const arches = axles.map((z) => steps(16, 0, Math.PI).map((a) => [station(z - archGap * Math.cos(a)), radius + archGap * Math.sin(a)]));
  const [front, rear] = arches;
  const intervals = [
    [tail, rear[0][0]],
    [rear.at(-1)[0], cut],
    [cut, hinge],
    [hinge, front[0][0]],
    [front.at(-1)[0], nose],
  ];
  const knots = [tail, deck, -1.32, -1.23, header, -0.638, cut, brow, hinge, 0.879, cowl, nose];
  const bays = intervals.map(([a, b], i) => steps([4, 5, 14, 3, 7][i], a, b).map((q) => [q, base]));
  bays.splice(1, 0, rear);
  bays.splice(5, 0, front);
  for (const v of bays)
    for (const q of knots) {
      const n = v.findIndex(([x]) => x > q);
      if (n > 0 && Math.min(v[n][0] - q, q - v[n - 1][0]) > 0.00001)
        v.splice(n, 0, [q, mix(v[n - 1][1], v[n][1], (q - v[n - 1][0]) / (v[n][0] - v[n - 1][0]))]);
    }
  const stations = bays.flatMap((v) => v.slice(0, -1).map(([q]) => q)).concat(nose);
  const rows = (a, b) => stations.filter((q) => q >= a && q <= b);
  for (const s of sides) {
    const door = s > 0 ? 1 : 2,
      flip = s < 0;
    const sample = (fn, q, t) => reflect(fn(q, t), s);
    const sheet = (rows, cols, fn, color = paint, rev = flip) =>
      loft(
        rows,
        cols,
        (q, t) => sample(fn, q, t),
        color,
        rev,
        (q, t) => delta((v) => sample(fn, v, t), q),
        (q, t) => delta((v) => sample(fn, q, v), t)
      );
    pen.bucket = 'paint';
    pen.joint = 0;
    sheet(rows(tail, deck), columns, top);
    sheet(rows(cowl, nose), columns, top);
    // Matching columns at the cowl. The same surface supplies the
    // surround, header, windscreen, rear screen and the drip rails.
    for (const [a, b, key] of [
      [deck, header, 'glass'],
      [header, brow, 'paint'],
      [brow, cowl, 'glass'],
    ]) {
      const qs = rows(a, b);
      pen.bucket = key;
      sheet(qs, columns, canopy, key === 'paint' ? paint : glass);
      pen.bucket = 'details';
      if (key === 'glass') {
        const trim = (q, u) => {
          const p = canopy(q, u);
          p[1] += 0.003;
          return p;
        };
        for (const q of [a, b]) patch(columns, [q, q + (q === a ? 0.03 : -0.03)], (u, v) => sample(trim, v, u), ink);
        patch(qs, [0.963, 1], (q, u) => sample(trim, q, u), ink);
        patch(qs, [1, 1.012], (q, u) => sample(trim, q, u), slate);
      }
    }
    // A curved sail panel joins the rear deck. Keep the fixed quarter
    // window on the body and the frameless side glass on the hinge.
    for (const [a, b, isGlass] of [
      [deck, -1.32, false],
      [-1.32, -0.638, true],
      [-0.638, cut, false],
      [cut, hinge, true],
      [hinge, cowl, false],
    ]) {
      const qs = rows(a, b);
      pen.joint = 0;
      pen.bucket = 'paint';
      const height = (q) => Math.max(0, gap(q));
      const lo = (q) => 0.029 + 0.136 * ease((-q - 1.154) / 0.185);
      const hi = (q) => 0.866 - 0.42 * ease((-q - 1.049) / 0.314) - 0.209 * ease((q - 0.569) / 0.262);
      const upper = (q, t) => {
        const c = canopy(q, 1),
          p = pane(q, hi(q)),
          k = ease(height(q) / 0.18);
        const out = [mix(p[0], c[0], 0.246), mix(p[1], c[1], 0.957), c[2]];
        return pt(pt(p, c, t), pt(pt(p, out, t), pt(out, c, t), t), k);
      };
      // Leave a painted rail over the black central post. The quarters
      // meet the narrow end of the same rail as the front windows.
      patch(qs, [0, 0.34, 0.64, 0.844, 1], (q, t) => sample(upper, q, t), paint, !flip);
      pen.joint = a === cut ? door : 0;
      if (isGlass || a === -0.638) pen.bucket = 'details';
      patch(qs, [0, 1], (q, t) => sample(pane, q, lo(q) * t), isGlass || a === -0.638 ? ink : paint, !flip);
      if (!isGlass) {
        patch(qs, [0, 0.32, 0.7, 1], (q, t) => sample(pane, q, mix(lo(q), hi(q), t)), a === -0.638 ? ink : paint, !flip);
        continue;
      }
      const windowAt = (q, t, d = 0) => {
        const p = sample(pane, q, mix(lo(q), hi(q), t));
        p[0] += s * d;
        return p;
      };
      pen.bucket = 'glass';
      sheet(qs, [0, 0.32, 0.7, 1], (q, t) => pane(q, mix(lo(q), hi(q), t)), glass, !flip);
      pen.bucket = 'details';
      for (const [l, r] of [
        [-0.031, 0.018],
        [0.955, 1.047],
      ])
        patch(qs, [l, r], (q, u) => windowAt(q, u, 0.003), ink);
      for (const e of [a, b]) patch([e, e + (a === e ? 0.017 : -0.017)], [0, 0.47, 1], (q, t) => windowAt(q, t, 0.004), ink);
    }
    for (const bay of bays) {
      const qs = bay.map(([q]) => q);
      const moving = qs[0] === cut;
      pen.joint = moving ? door : 0;
      pen.bucket = 'paint';
      sheet(qs, fillet, flank);
      const wy = ([q, y], t) => mix(ledge(q), y, t);
      const wallAt = (e, t) => sample(side, e[0], wy(e, t));
      loft(
        bay,
        wall,
        wallAt,
        paint,
        flip,
        (e, t) => delta((q) => sample(side, q, wy(e, t)), e[0]),
        (e, t) => delta((y) => sample(side, e[0], -y), -wy(e, t))
      );
      if (!moving) continue;
      pen.bucket = 'details';
      const sections = [...fillet, ...wall.slice(1).map((t) => t + 1)];
      const outer = (q, t) => sample(t <= 1 ? flank : side, q, t <= 1 ? t : mix(ledge(q), base, t - 1));
      const card = (q, t) => {
        const [, y, z] = outer(q, t);
        return [s * (0.678 + 0.018 * wave(y - 0.545, 0.102)), y, z];
      };
      patch(qs, sections, card, carbon);
      for (const q of [cut, hinge]) {
        patch(sections, [0, 1], (t, v) => pt(outer(q, t), card(q, t), v), slate);
        patch(
          sections,
          [-0.0045, 0.0045],
          (t, d) => {
            const p = outer(q, t);
            p[0] += s * 0.003;
            p[1] += 0.003;
            p[2] += d;
            return p;
          },
          ink
        );
      }
      for (const t of [0, 2]) patch(qs, [0, 1], (q, u) => pt(outer(q, t), card(q, t), u), carbon);
      for (const [y, h, c] of [
        [0.673, 0.031, slate],
        [0.652, 0.004, silver],
        [0.495, 0.05, ink],
      ]) {
        patch(qs, [y, y + h], (q, y) => [s * (0.659 + 0.017 * q * q), y - 0.044 * q, sideZ(q)], c);
      }
      box(s * 0.657, 0.561, 0.082, 0.057, 0.03, 0.427, carbon, 0.06);
      box(s * 0.651, 0.627, 0.218, 0.016, 0.025, 0.144, steel, 0.09);
      const handle = (q, t) => {
        const y = 0.687 + t * (0.022 - 0.011 * q * q),
          u = -0.376 + 0.107 * q;
        const p = sample(side, u, y);
        p[0] += s * 0.004;
        return p;
      };
      patch(steps(5, -1, 1), [-1, 1], handle, ink);
      patch(
        steps(5, -0.927, 0.95),
        [-0.382, 0.653],
        (q, t) => {
          const p = handle(q, t);
          p[0] += 0.003 * s;
          return p;
        },
        steel
      );
      wingMirror(mesh, 'apex', s);
    }
    pen.joint = 0;
    pen.bucket = 'details';
    for (const [i, arch] of arches.entries()) {
      const A = arch[0][0],
        B = arch.at(-1)[0];
      const edge = [[A, base], ...arch, [B, base]];
      const ring = ([q, y], r, d) => {
        const h = Math.max(0, y - radius) / archGap;
        const p = sample(side, q, y);
        p[0] += s * d;
        p[1] += r * h;
        p[2] += (r * (sideZ(q) - axles[i])) / archGap;
        return p;
      };
      patch(edge, [0.001, 0.013], (e, v) => ring(e, v, 0.0035), carbon);
      patch(edge, [0, 0.291], (e, v) => ring(e, 0.001, -v), ink);
      patch(edge, [0, 1], (e, t) => pt(ring(e, 0, -0.28), [s * 0.542, radius, axles[i]], t), ink);
    }
    // Filler cap on the passenger side; a two-stroke GT rocker insert.
    if (s < 0) {
      patch(
        steps(17, 0, Math.PI * 2),
        [0.063, 0.067],
        (a, r) => {
          const q = 1.034 + r * Math.cos(a),
            y = 0.673 + r * Math.sin(a);
          return [-sideX(q, y) - 0.003, y, sideZ(q)];
        },
        slate
      );
    }
    for (const [a, b, h, k] of [
      [0, 0.04, 0, 0.033],
      [0.05, 0.07, 0, 0.033],
      [0.08, 0.191, 0.022, 0.03],
      [0.091, 0.186, 0.008, 0.014],
    ]) {
      patch(
        [a, b],
        [h, k],
        (t, y) => {
          const q = 0.741 - t - 0.46 * y,
            v = 0.237 + y;
          return [(sideX(q, v) + 0.004) * s, v, sideZ(q)];
        },
        slate
      );
    }
    // Deep painted sill with a thin carbon extension below it.
    const qs = rows(rear.at(-1)[0], front[0][0]);
    pen.bucket = 'paint';
    patch(
      qs,
      [
        [0, 0.19],
        [0.026, 0.162],
        [0.018, 0.131],
      ],
      (q, [d, y]) => [s * (sideX(q, base) + d), y, sideZ(q)],
      paint,
      flip
    );
    pen.bucket = 'details';
    patch(
      qs,
      [
        [0.014, 0.14],
        [0.044, 0.127],
        [0.041, 0.106],
        [-0.122, 0.115],
      ],
      (q, [d, y]) => [s * (sideX(q, base) + d), y, sideZ(q)],
      carbon
    );
  }
  box(0, 0.097, 0.0, 1.26, 0.041, 3.905, ink);
}

// Rolled noses and returns. The air dams, lamps, vents and diffuser
// use face coordinates rather than flat rectangles in front of the car.
const chin = curve([
  [0, 0, 0.286],
  [0.148, 0.037, 0.132],
  [0.318, 0.05, 0],
  [0.735, 0.043, -0.015],
  [1, 0.054],
]);
const valance = curve([
  [0, 0, 0.404],
  [0.079, 0.023, 0.088],
  [0.19, 0.014, -0.204],
  [0.29, -0.009, -0.077],
  [0.445, -0.006, 0.16],
  [0.655, 0.064, 0.034],
  [0.825, 0.059, -0.031],
  [1, 0.039],
]);
function face(d, s, u, t, bias = 0) {
  const q = d > 0 ? nose : tail;
  const [x, h, z] = u <= 1 ? top(q, u) : flank(q, u - 1);
  const y = mix(h, base, t),
    k = x / width(q);
  const f = 1 - ease((u - 0.88) / 1.12);
  const x1 = x + k * (sideX(q, y) - sideX(q, h));
  const dz = (d > 0 ? chin : valance)(t) * (1 - 0.59 * k * k) * f;
  return [s * (x1 + bias * 0.46 * k), y, z + d * (dz + bias)];
}
const faceCols = [...columns, ...fillet.slice(1).map((u) => u + 1)];
function ends({ pen, patch, steps, box }, lamps) {
  for (const d of sides)
    for (const s of sides) {
      const front = d > 0;
      const f = (u, t, b = 0) => face(d, s, u, t, b);
      pen.bucket = 'paint';
      const cuts = front
        ? [0, 0.099, 0.164, 0.236, 0.374, 0.62, 0.84, 1]
        : [0, 0.048, 0.079, 0.17, 0.227, 0.29, 0.375, 0.46, 0.565, 0.653, 0.763, 0.881, 1];
      patch(faceCols, cuts, (u, t) => f(u, t), paint, s === d);
      pen.bucket = 'details';
      const stripe = (us, a, b, c, r) => patch(us, [a, b], (u, t) => f(u, typeof t === 'function' ? t(u) : t, r), c);
      const lip = (u, v) => {
        const [x, , z] = f(u, 1);
        const k = (x * s) / 0.75;
        return [
          x + s * (0.022 * v * k + 0.021 * k),
          0.112 + 0.034 * (1 - v) + 0.019 * k * k,
          z + d * ((front ? 0.045 : 0.081) * v - 0.015 * k * k - 0.158 * ease((u - 1) / 1.0)),
        ];
      };
      patch(faceCols, [-0.58, 0.23, 1], lip, carbon);
      patch(faceCols, [0, 1], (u, v) => pt(lip(u, -0.58), f(u, 1), v), ink);
      patch(
        faceCols,
        [0, 1],
        (u, v) => {
          const p = lip(u, 1);
          p[1] -= 0.021 * v;
          p[2] -= d * 0.006 * v;
          return p;
        },
        slate
      );
      patch(faceCols, [0, 1], (u, v) => pt(lip(u, 1), [0, 0.102, 0.15 * d], v), ink);
      if (front) {
        const U = steps(8, 0, 0.723);
        patch(U, [0, 0.333, 0.667, 1], (u, v) => f(u, mix(0.346 - 0.054 * u, 0.998, v), 0.01), ink);
        for (let i = 0; i < 5; i++) stripe(U, 0.37 + i * 0.125, 0.381 + i * 0.125, slate, 0.0115);
        for (const u of [0.165, 0.344, 0.504]) stripe([u, u + 0.009], 0.344, 1, 0x242830, 0.017);
        // Deep side ducts with a chamfered blade across the opening.
        const mouth = (u, v, b) =>
          f(
            mix(0.596 + 0.159 * v + 0.046 * (1 - ease(v / 0.286)), 1.067 + 0.448 * ease(v / 0.571), u),
            0.146 + 0.846 * v + 0.087 * (u - 0.426) ** 2,
            b
          );
        patch(steps(7), [0, 0.083, 0.23, 0.53, 0.84, 0.99], (u, v) => mouth(u, v, 0.009), carbon);
        patch(steps(6), [0.086, 0.271, 0.58, 0.927], (u, v) => mouth(0.085 + 0.798 * u, v, 0.019), ink);
        for (const b of [0.235, 0.577]) {
          patch(steps(6), [0, 1], (u, v) => mouth(0.069 + 0.866 * u, b + 0.061 * v - 0.037 * u, 0.031 - 0.008 * v), slate);
        }
        patch([0, 1], [0.019, 0.133, 0.68, 0.97], (u, v) => mouth(u * 0.054, v, 0.033 - 0.014 * u), steel);
        stripe([0.993, 1.246, 1.49, 1.73, 1.91], 0.044, 0.092, ink, 0.009);
        stripe([1.015, 1.194, 1.368, 1.605, 1.776], 0.054, 0.077, led, 0.018);
      } else {
        // A smoked, continuous lamp pocket. The thin blade carries through
        // to two layered brake elements above each rear tyre.
        const us = [...columns, ...[1.18, 1.38, 1.55, 1.707, 1.866]];
        stripe(us, 0.079, (u) => 0.207 - 0.088 * ease((u - 1.15) / 0.712), ink, 0.009);
        stripe(us, 0.095, (u) => 0.132 - 0.014 * ease((u - 0.915) / 0.8), stop, 0.016);
        stripe(us, 0.097, 0.107, 0xff3447, 0.018);
        stripe(steps(9, 0.536, 1.603), 0.139, (u) => 0.157 + 0.039 * wave(u - 0.824, 0.36), 0x561525, 0.016);
        stripe(
          steps(8, 0.576, 1.455),
          (u) => 0.162 - 0.03 * ease((u - 0.79) / 0.673),
          (u) => 0.182 - 0.046 * ease((u - 0.79) / 0.673),
          stop,
          0.022
        );
        lamps.rear.push(f(0.833, 0.132, 0.036));
        stripe(steps(7, 0.812, 1.495), 0.467, 0.536, ink, 0.008);
        stripe(steps(7, 0.828, 1.424), 0.471, 0.514, stop, 0.011);
        patch([0, 1], steps(6), (u, v) => f(1.329 + 0.175 * u + 0.275 * ease(v / 0.36), 0.469 + 0.519 * v, 0.009), carbon);
        patch(faceCols, [0, 0.235, 0.518, 0.737, 1], (u, v) => f(u, mix(0.754 + 0.144 * ease((u - 0.67) / 0.37), 1, v), 0.011), ink);
        stripe(
          columns,
          (u) => 0.798 + 0.146 * ease((u - 0.716) / 0.32),
          (u) => 0.824 + 0.142 * ease((u - 0.716) / 0.32),
          slate,
          0.034
        );
        for (const x of [0.263, 0.399, 0.532]) {
          const u = x / beltX(tail);
          const [, , z] = f(u, 0.897, 0.035);
          patch(
            [-0.013, 0.013],
            [
              [0.104, 0.016],
              [0.108, -0.009],
              [0.245, 0.026],
              [0.163, 0.293],
            ],
            (a, [y, t]) => [x * s + a, y, z + t],
            slate
          );
        }
        // Scale the barrel, bore and polished rim together about each
        // original centreline. The diffuser and outlet depth stay fixed.
        const tipScale = 0.75;
        for (const [r1, z1, r2, z2, c] of [
          [0.078, -2.155, 0.077, -2.239, slate],
          [0.077, -2.239, 0.066, -2.244, silver],
          [0.066, -2.244, 0.058, -2.226, carbon],
          [0.058, -2.226, 0, -2.221, ink],
        ]) {
          patch(
            [
              [r1, z1],
              [r2, z2],
            ],
            steps(15, 0, 2 * Math.PI),
            ([r, z], a) => [s * 0.089 + tipScale * r * Math.cos(a), 0.183 + tipScale * r * Math.sin(a), z],
            c
          );
        }
      }
    }
}
// Compound curved projector pods, with two horizontal light guides and
// independent high/low beams sunk into each black bezel.
function optics({ pen, patch, steps }, lamps) {
  pen.bucket = 'details';
  for (const s of sides) {
    const surf = (q, u, d = 0) => {
      const p = reflect(top(q, u), s);
      p[1] += d;
      return p;
    };
    const lens = (x, y, b) => {
      const q = 1.926 - 0.186 * y + 0.035 * x;
      return surf(q, (0.612 + 0.124 * x + 0.011 * y) / beltX(q), b * 0.532 + 0.013 * (1 - x * x - y * y));
    };
    const rim = (rows, c, n = 24) => patch(rows, steps(n, 0, Math.PI * 2), ([r, d], a) => lens(r * Math.cos(a), r * Math.sin(a), d), c);
    rim(
      [
        [1.068, 0.009],
        [1.023, 0.014],
        [0.944, 0.015],
      ],
      ink
    );
    rim(
      [
        [0.945, 0.015],
        [0.912, 0.015],
      ],
      steel
    );
    rim(
      [
        [0.914, 0.015],
        [0.694, 0.015],
        [0.389, 0.015],
        [0, 0.015],
      ],
      0x17212d
    );
    for (const k of sides) {
      for (const [r, b, c] of [
        [0.255, 0.02, slate],
        [0.195, 0.022, 0x536781],
        [0.151, 0.025, 0x213143],
        [0.108, 0.028, led],
      ]) {
        patch([0, r], steps(10, 0, Math.PI * 2), (v, a) => lens(0.003 + v * Math.cos(a), k * 0.34 + v * Math.sin(a), b + 0.004), c);
      }
      for (const j of sides)
        patch([0.132, 0.369, 0.574, 0.754], [-1, 1], (u, t) => lens(j * u, k * (0.207 + u * 0.032) + 0.041 * t, 0.041), led);
    }
    lamps.front.push(lens(0, 0, 0.034));
    // Inset cooling slots, bonnet lip and trailing outline, all riding
    // on the panel instead of intersecting the painted flanks.
    patch(steps(14, cowl, 2.077), [0, 0.007], (q, v) => surf(q, 0.762 - 0.217 * ease((q - cowl) / 0.98) + v, 0.004), slate);
    patch(steps(7, 0, 0.557), [2.074, 2.082], (u, q) => surf(q, u, 0.004), slate);
    patch(steps(7), [0, 0.279, 1], (u, v) => surf(2.012 + 0.055 * v, 0.116 + 0.395 * u + 0.024 * (v - 0.45) ** 2, 0.007), ink);
    patch(steps(7), [0, 1], (u, v) => surf(2.043 + 0.011 * v, 0.125 + 0.373 * u, 0.01), slate);
    patch(steps(9, 0, 1), [cowl, cowl + 0.018], (u, q) => surf(q, u, 0.003), carbon);
    const deckPoint = (u, v, d) => surf(-1.664 - 0.265 * v, 0.74 * u * (1 - 0.105 * v), d);
    patch(steps(9), [0, 0.24, 0.52, 0.74, 1], (u, v) => deckPoint(u, v, 0.009), carbon);
    for (let i = 0; i < 11; i++) {
      patch([0.025, 0.051], [-0.01, 0.3, 0.684, 1], (u, v) => deckPoint(i * 0.091 + u, v, 0.014), slate);
    }
  }
}
function wing({ pen, patch, steps, box }) {
  pen.bucket = 'details';
  // Inverted foil with a raised trailing edge and a swept planform.
  const point = (x, t, y = 0) => [
    x,
    1.143 - 0.027 * Math.sin(Math.PI * t) + 0.044 * t + 0.028 * x * x + y,
    -1.889 - 0.306 * t - 0.043 * x * x,
  ];
  const xs = steps(14, -0.856, 0.856),
    chord = steps(7);
  patch(xs, chord, (x, t) => point(x, t), slate);
  patch(xs, chord, (x, t) => point(x, t, -0.014 - 0.019 * Math.sin(Math.PI * t)), carbon, true);
  for (const t of [0, 1]) patch(xs, [-0.014, 0], (x, v) => point(x, t, v), carbon);
  for (const s of sides) {
    const end = (t, u) =>
      point(s * 0.856, t, mix(-0.093 + 0.042 * t - 0.03 * Math.sin(Math.PI * t), 0.029, u) + 0.022 * Math.sin(Math.PI * t));
    patch(chord, [0, 1], end, carbon);
    patch(chord, [0, 1], (t, u) => pt(end(t, 0), [s * 0.803, end(t, 0)[1] + 0.016, end(t, 0)[2]], u), slate);
    patch(chord, [0, 1], (t, v) => pt(end(t, 0.889), [s * 0.839, end(t, 1)[1], end(t, 1)[2]], v), steel);
    const path = [
      [0.842, -1.696, 0.082],
      [0.944, -1.78, 0.068],
      [1.083, -1.842, 0.047],
      [1.142, -1.871, 0.039],
      [1.163, -1.913, 0.03],
      [1.159, -1.973, 0.021],
      [1.126, -2.049, 0.018],
    ];
    const support = ([y, z, w], u, t) => {
      const k = ease((-z - 1.844) / 0.112);
      return [s * (0.315 + 0.066 * (y - 0.84) + u * 0.015), y - w * t * k, z + w * t * (1 - k)];
    };
    for (const a of sides) {
      patch(path, [-1, 1], (p, b) => support(p, a, b), carbon);
      patch(path, [-1, 1], (p, b) => support(p, b, a), slate);
    }
    box(0.326 * s, 0.875, -1.719, 0.091, 0.045, 0.238, carbon, 0.347);
  }
}

function wheels({ pen, patch, steps, panel, cylinder, alongX }) {
  pen.bucket = 'wheel';
  const bronze = 0xae905f,
    champagne = 0xffdb9b;
  const circle = steps(28, 0, 2 * Math.PI);
  for (const s of sides) {
    const at = (x, r, a) => [s * x, r * Math.cos(a), r * Math.sin(a)];
    const turn = (rows, c) => patch(rows, circle, ([x, r], a) => at(x, r, a), c, s > 0);
    turn(
      [
        [0, radius],
        [0.091, radius],
        [0.118, 0.343],
        [0.13, 0.303],
        [0.129, 0.274],
      ],
      0x1c1e22
    );
    turn(
      [
        [0.129, 0.274],
        [0.133, 0.268],
        [0.127, 0.257],
      ],
      bronze
    );
    if (s < 0) {
      // Inboard bead, uninterrupted barrel and back of the hub, no second face.
      turn([[0.127, 0.257], [0.106, 0.248], [-0.055, 0.242]], 0x30353d);
      turn([[-0.055, 0.242], [-0.05, 0.012]], 0x464b54);
      continue;
    }
    turn(
      [
        [0.127, 0.258],
        [0.055, 0.242],
        [0.051, 0.001],
      ],
      ink
    );
    patch([0.214, 0.057], steps(18, 0, 2 * Math.PI), (r, a) => at(0.079, r, a), 0x454854, s > 0);

    const quad = (a, b, c, d, col) => (s > 0 ? panel(a, b, c, d, col) : panel(d, c, b, a, col));
    for (let i = 0; i < 5; i++) {
      const a = arc(i * 2, 5);
      const p = (r, t, x = 0.136) => at(x, r, a + t);
      quad(p(0.032, -0.55), p(0.114, -0.129, 0.11), p(0.114, 0.129, 0.11), p(0.032, 0.55), bronze);
      for (const j of sides) {
        const k = 0.293 * j;
        const A = p(0.079, j * 0.027 - 0.151, 0.123),
          B = p(0.261, k - 0.038, 0.129),
          C = p(0.26, k + 0.038, 0.129),
          D = p(0.079, j * 0.027 + 0.151, 0.123);
        quad(A, B, C, D, bronze);
        quad(A, B, p(0.258, k - 0.014, 0.134), p(0.079, j * 0.027 - 0.091, 0.131), champagne);
        quad(D, C, p(0.248, k + 0.106, 0.096), p(0.078, j * 0.027 + 0.237, 0.094), 0x5a4838);
        const t = j * 0.316;
        quad(p(0.183, t - 0.036, 0.08), p(0.195, t - 0.035, 0.08), p(0.195, t + 0.035, 0.08), p(0.183, t + 0.036, 0.08), ink);
      }
    }
    for (const [a, b, c] of [
      [-2, -1.12, 0xf0ad20],
      [-1.83, -1.27, 0xffd860],
    ]) {
      patch([0.21, 0.151], steps(5, a, b), (r, t) => at(c === 0xf0ad20 ? 0.094 : 0.096, r, t), c, s > 0);
    }
    cylinder(0.054, 0.022, 10, bronze, s * 0.124, 0, 0, alongX);
    cylinder(0.035, 0.014, 8, ink, s * 0.137, 0, 0, alongX);
  }
}
// Distant traffic: the curved roof, haunches, wing, lamps and wheels
// collapse to a single opaque instance. No transparent or moving parts.
function distant({ pen, patch, steps, box }) {
  pen.bucket = 'far';
  const qs = [tail, -1.813, deck, -1.193, header, -0.321, brow, 0.539, cowl, 1.422, 1.8, nose];
  for (const s of sides) {
    const rev = s < 0;
    const draw = (a, b, fn, c = paint, r = rev) => {
      pen.joint = c === paint ? 0 : 1;
      patch(a, b, fn, c, r);
    };
    for (const [a, b, c] of [
      [tail, deck, paint],
      [deck, header, glass],
      [header, brow, paint],
      [brow, cowl, glass],
      [cowl, nose, paint],
    ]) {
      draw(
        qs.filter((q) => q >= a && q <= b),
        [0, 0.67, 1],
        (q, u) => reflect((q >= deck && q <= cowl ? canopy : top)(q, u), s),
        c
      );
    }
    const roofRows = qs.slice(2, 9);
    draw(roofRows, [0, 1], (q, t) => reflect(pt(canopy(q, 1), top(q, 1), t), s), glass);
    draw(qs, [0, 1], (q, t) => reflect(flank(q, t), s));
    draw(qs, [0, 1], (q, t) => reflect(side(q, mix(ledge(q), base, t)), s));
    for (const d of sides) {
      draw([0, 0.67, 1, 2], [0, 1], (u, t) => face(d, s, u, t), paint, s === d);
      if (d > 0) {
        draw(
          [0.651, 0.83, 0.978],
          [1.78, 2.069],
          (u, q) => {
            const p = reflect(top(q, u), s);
            p[1] += 0.024;
            return p;
          },
          led,
          !rev
        );
        draw([0, 0.65, 1], [0.29, 1], (u, t) => face(d, s, u, t, 0.041), ink, s === d);
      } else draw([0, 0.67, 1, 1.54], [0.081, 0.164], (u, t) => face(d, s, u, t, 0.03), stop, s === d);
    }
    for (const z of axles) {
      const at = (x, r, t) => [s * (track / 2 + x), radius + r * Math.cos(t), z + r * Math.sin(t)];
      const ring = steps(10, 0, 2 * Math.PI);
      draw(
        [
          [-0.112, radius],
          [0.129, radius],
          [0.134, 0.248],
        ],
        ring,
        ([x, r], t) => at(x, r, t),
        carbon,
        !rev
      );
      draw([0.248, 0], ring, (r, t) => at(0.134, r, t), 0x978370, !rev);
    }
    box(0.326 * s, 0.988, -1.851, 0.045, 0.344, 0.112, ink, -0.55);
  }
  box(0, 1.143, -2.041, 1.716, 0.041, 0.307, carbon, 0.103);
}
function badging(mesh) {
  // Apply the shared registration and MV crest in local panel coordinates.
  // The front shield sits between the bonnet slots, the plate leans with the rear apron.
  const plateY = 0.45,
    plateZ = -2.16;
  const fit = ([x, y, z]) => {
    if (z < 0) return [x, y, z + 0.433 * (y - plateY)];
    const p = top(2.028 - 1.09 * y, 0.864 * x);
    p[1] += 0.005 + (z - 1) * 0.811;
    return p;
  };
  mesh.box(0, 0.45, -2.133, 0.457, 0.141, 0.077, ink, 0.409);
  badge(
    {
      ...mesh,
      panel: (a, b, c, d, color) => mesh.panel(fit(a), fit(b), fit(c), fit(d), color),
      box: (x, y, z, w, h, d, color) => mesh.box(x, y, z, w, h * 1.089, d, color, 0.409),
    },
    { front: [0, 1], plate: [plateY, plateZ] }
  );
  // Spaced, brushed metal letters following the curve below the light bar.
  const letters = [
    [
      [0, 0, 0.5, 1],
      [0.5, 1, 1, 0],
      [0.25, 0.423, 0.75, 0.423],
    ],
    [
      [0, 0, 0, 1],
      [0, 1, 0.9, 1],
      [0.9, 1, 0.9, 0.48],
      [0.9, 0.48, 0, 0.48],
    ],
    [
      [0, 0, 0, 1],
      [0, 1, 1, 1],
      [0, 0.5, 0.82, 0.5],
      [0, 0, 1, 0],
    ],
    [
      [0, 0, 1, 1],
      [0, 1, 1, 0],
    ],
  ];
  for (const [i, letter] of letters.entries())
    for (const [x, y, u, v] of letter) {
      const point = (a, b, k) => {
        const tx = (i - 1.5) * 0.094 + (a - 0.5) * 0.051 + 0.0032 * k * (v - y);
        const ty = 0.308 - 0.06 * b + 0.0045 * k * (u - x);
        return face(-1, -Math.sign(tx), Math.abs(tx) / beltX(tail), ty, 0.014);
      };
      mesh.panel(point(x, y, -1), point(x, y, 1), point(u, v, 1), point(u, v, -1), slate);
    }
}
export function buildApex(noWing = false) {
  const mesh = createCarMesh(),
    lamps = { front: [], rear: [] };
  body(mesh);
  ends(mesh, lamps);
  optics(mesh, lamps);
  if (!noWing) wing(mesh);
  badging(mesh);
  const cabin = apexCabin(mesh, sideZ(hinge));
  wheels(mesh);
  distant(mesh);
  return finishCoach(mesh, { type: 'sedan', label: 'Apex', model: 'Apex GT', axles, track, radius, size: [1.82, 1.44, 4.5], lamps, cabin });
}
