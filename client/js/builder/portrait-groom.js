// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Close portrait grooms. Keys are the saved editor IDs, not the current crowd slots.
// Shape seeds are stable between the worker, builder and fallback.
import { portraitCuts } from './portrait-cuts.js';
const { sin, cos, PI, abs, max, min } = Math;
const TAU = 2 * PI,
  mix = (a, b, t) => a + (b - a) * t,
  clamp = (v, l = 0, h = 1) => min(h, max(l, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, k) => [k * a[0], k * a[1], k * a[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => scale(a, 1 / (len(a) || 1));
const front = [0, 0, 1];
const wrap = (a) => a - TAU * Math.floor(a / TAU + 0.5);
function interp(A, u) {
  const f = clamp(u) * (A.length - 1),
    i = min(A.length - 2, Math.floor(f)),
    t = f - i;
  return A[i].map((b, k) => {
    const c = A[i + 1][k],
      m = 0.5 * (c - A[max(i - 1, 0)][k]),
      v = 0.5 * (A[min(A.length - 1, i + 2)][k] - b);
    return b + t * (m + t * (3 * (c - b) - 2 * m - v + t * (2 * (b - c) + m + v)));
  });
}
// Fit one continuous arc from the forehead to above the ear. The former
// preauricular spur dipped to 900 mm, leaving an opaque, pointed wedge.
const rim = [954, 953.5, 952.2, 950, 947.6, 944, 939, 932.5, 926.8, 921, 918, 917.5, 915.5, 908.5, 896, 883, 876].map((y) => [
  y,
]);
// All levels share the same front arc; changing camera distance must
// not bring back the dip in front of the ear on a gathered cut.
export function portraitRoot(scalp, profile, style, a, t, d) {
  const id = portraitCuts.female[style]?.seed;
  if (id === undefined) return scalp(profile, a, t, d);
  const bob = id === 5,
    coils = id === 7,
    bun = id === 3;
  const ang = abs(wrap(a)),
    fr = 1 - smooth(1.91, 2.09, ang);
  const root = scalp(profile, a, 0),
    next = scalp(profile, a, 0.1);
  const part = bob ? -0.3 : -0.082;
  const arch = 1 - smooth(0.0, 0.56, abs(wrap(a - part)));
  const aim =
    interp(rim, (ang * 1.5) / PI)[0] +
    (coils ? 0.3 : bun ? 3.3 : 6.2) * arch +
    0.26 * sin(a * 17) +
    0.47 * sin(8 * a) +
    0.18 * sin(27 * a);
  const start = (fr * 0.1 * (aim - root[1])) / (next[1] - root[1]);
  const u = t + start * (1 - t) * (1 - t);
  const q = scalp(profile, a, max(0, u), d);
  if (u < 0) {
    q[0] += (next[0] - root[0]) * u * 8;
    q[1] += (next[1] - root[1]) * u * 10;
    q[2] += (next[2] - root[2]) * u * 7.35;
  }
  return q;
}

export function portraitGroom(woman, style, profile, scalp) {
  const id = (woman ? portraitCuts.female : portraitCuts.male)[style]?.seed;
  if (id === undefined) return null;
  const bob = id === 5,
    bun = id === 3,
    coils = id === 7,
    long = id === 1,
    fade = id === 0 || id === 2;
  let state = (id + 1) * 70493;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const rnd = (lo, hi) => mix(lo, hi, rand()),
    R = () => 2 * rand() - 1;
  const p = [],
    uv = [],
    tone = [],
    aux = [],
    flow = [],
    ix = [];
  function point(v, u, t, pig, dir, amt, seed) {
    p.push(...scale(v, 0.001));
    uv.push(u, t - 3.5);
    tone.push(clamp(pig, 0.085, 1.64));
    flow.push(...dir);
    aux.push(amt, seed);
  }
  function grid(at, m, n) {
    for (let j = 1; j < m; j++)
      for (let i = 1; i < n; i++) {
        let a = at + (j - 1) * n + i - 1;
        ix.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
      }
  }
  const guides = [];
  function lock(P, w, dep, rows = 13, cols = 4, op = {}) {
    const at = tone.length,
      seed = rand(),
      dye = op.dye ?? rnd(0.65, 1.28),
      curl = op.tw ?? R() * 0.21;
    if (Array.isArray(P) && !op.no)
      P = P.map((p, i) =>
        i === 0 || i === P.length - 1
          ? p
          : p.map(
              (x, j) =>
                x * (1 - 2 * (op.smooth ?? (woman ? 0.14 : 0.17))) +
                (op.smooth ?? (woman ? 0.14 : 0.17)) * (P[i - 1][j] + P[i + 1][j]),
            ),
      );
    const path = typeof P === 'function' ? P : (t) => interp(P, t);
    if (!op.no && w > 2.4) guides.push({ path, w, dep, op, rows });
    let prev = null;
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1),
        q = path(t),
        T = nrm(sub(path(min(1, t + 0.002)), path(max(0, t - 0.002))));
      let N = typeof op.face === 'function' ? op.face(q, t) : op.face || V(q);
      let W = nrm(cross(T, N));
      if (prev) {
        const old = nrm(sub(prev, scale(T, dot(T, prev))));
        const f = op.turn ?? 0.48;
        W = nrm(add(scale(old, 1 - f), scale(W, dot(W, old) < 0 ? -f : f)));
      }
      prev = W;
      N = nrm(cross(W, T));
      let a = curl * (t - 0.4),
        U = add(scale(W, cos(a)), scale(N, sin(a))),
        B = add(scale(N, cos(a)), scale(W, -sin(a)));
      const radius = mix(op.root ?? 0.41, 1, smooth(0, 0.24, t)) * mix(1, op.end ?? 0.026, smooth(op.fall ?? 0.56, 1, t));
      for (let j = 0; j < cols; j++) {
        const u = j / (cols - 1),
          x = 2 * u - 1;
        let v = add(q, add(scale(U, x * w * radius), scale(B, dep * (1 - x * x) * radius)));
        point(
          v,
          u,
          t,
          dye * (op.no ? 1 : 0.69 + 0.31 * (1 - x * x)) * (0.53 + 0.52 * smooth(0, 0.41, t) - 0.13 * t),
          T,
          op.sparse ?? 1,
          seed,
        );
      }
    }
    const strength = op.no ? (woman ? 0.16 : 0.22) : (op.relax ?? (woman ? 0.112 : rows > 14 ? 0.135 : 0.105));
    const end = p.length;
    for (let pass = 0; pass < 2; pass++) {
      const line = p.slice(at * 3, end);
      for (let b = cols * 3; b < line.length - cols * 3; b++)
        p[at * 3 + b] += strength * (line[b - cols * 3] + line[b + cols * 3] - 2 * line[b]);
    }
    grid(at, rows, cols);
  }
  const V = (c) => nrm([c[0], (c[1] - 940) * 0.95, c[2] + 1]);
  // Rounded ribbons carry a tangent, density/lock seed, pigment and the
  // standard negative groom UV band. Fine wisps use the remaining vertex budget.
  if (woman) {
    function bed(a, t, d = 0) {
      const vol = (bun ? 4 : coils ? 13 : 9) * smooth(-0.03, 0.36, t);
      return portraitRoot(scalp, profile, style, a, t, d + vol);
    }
    function roots() {
      const n = 80,
        rows = 13;
      for (let j = 0; j < rows; j++) {
        let t = [0, 0, 0.039, 0.099, 0.175, 0.268, 0.37, 0.48, 0.59, 0.7, 0.82, 0.92, 1][j];
        for (let i = 0; i <= n; i++) {
          let a = (i / n - 0.5) * TAU;
          let d = j === 0 ? -2.9 : 0.36 + 0.45 * sin(a * 9 + 3 * t) * sin(t * PI);
          if (coils) d += smooth(0.04, 0.38, t) * (9 + 1.8 * sin(12 * a + 7 * t) - 2.1 * smooth(0.34, 0.69, t));
          const dir = nrm(sub(bed(a, min(1, t + 0.05)), bed(a, max(0, t - 0.05))));
          point(bed(a, t, d), a / TAU, t, 0.58 + 0.1 * t + 0.04 * sin(a * 18), dir, -3, 0);
        }
      }
      grid(0, rows, n + 1);
    }
    function wisps() {
      // Short tapered flyaways turn backwards above, not down in front of, the ears.
      for (let s of [-1, 1])
        for (let j = 0; j < 8; j++) {
          let f = R(),
            a = s * (0.75 + j * 0.094),
            l = 0.15 + rand() * 0.23;
          lock(
            (t) => {
              let v = bed(a + s * (0.23 + 0.06 * f) * t, l * t, 1.54 * sin(PI * t) + 0.34);
              v[1] -= (1 - t) ** 3 * (1.9 + f * 1.32);
              return v;
            },
            0.77 + 0.42 * f,
            0.6,
            9,
            2,
            { root: 0.045, end: 0.14, tw: 0, sparse: 0.29, dye: 0.91 },
          );
        }
    }
    roots();
    const cost = () => tone.length;
    function backCurtain() {
      // Close the negative space behind the ears as the length floats off the neck.
      const at = cost(),
        m = 12,
        n = 25;
      const arc = (a, v) => {
        let r = sin(PI * v),
          f = abs(a),
          x = a * (coils ? 2.27 : long ? 2.24 - 0.55 * smooth(0.24, 0.87, v) : 2.23),
          k = a * 11 + v * 4;
        let width = coils ? 62 + 4 * r - 9 * v : bob ? 55 + 4 * r - 11 * v : 51 + 3 * r - 6 * v;
        let length = coils ? 102 - 19 * f : bob ? 79 + 12 * f : 135 - 10 * f;
        let y = 942 - v * (length + 3 * sin(k) + 2 * sin(6 * k) * v);
        let z = coils ? 62 + 5 * r - 11 * v : bob ? 57 + 2 * r - 5 * v : 56 - 2 * v;
        return [width * sin(x), y, -z * cos(x) + v * f * (long ? 13 : bob ? 5 : 0) - 3];
      };
      for (let j = 0; j < m; j++)
        for (let i = 0; i < n; i++) {
          const a = (2 * i) / (n - 1) - 1,
            t = j / (m - 1);
          let dir = nrm(sub(arc(a, t + 0.01), arc(a, t)));
          point(arc(a, t), a * 0.59, 1 - t, 0.56 + 0.058 * sin(47 * a), dir, -1, 0);
        }
      grid(at, m, n);
    }
    function drape() {
      backCurtain();
      const part = bob ? -19 : -5,
        sides = bob ? 15 : 16;
      const originalSeed = state;
      // Bridge from the fringe to the rolled crown, continuing under the part.
      for (let s of [-1, 1])
        for (let i = 0; i < 3; i++) {
          let t = i / 2;
          lock(
            [
              [part, 979, 20 + 21 * t],
              [part + s * 8, 1003 - 4 * t, 29 + 16 * t],
              [part + s * 21, 1001 - 5 * t, 35 + 15 * t],
              [s * 37 + part * 0.4, 989 - 6 * t, 43 + 14 * t],
              [s * 48, 965, 46 + 8 * t],
              [s * 54, 938, 39 + 5 * t],
            ],
            10,
            5,
            12,
            3,
            { root: 0.44, turn: 0.59, tw: 0.34 * s, dye: 0.74 },
          );
        }
      state = originalSeed;
      for (let s of [-1, 1])
        for (let j = 0; j < sides; j++) {
          let u = (j + 0.17 + rand() * 0.55) / sides,
            a = 0.83 + 2.34 * u,
            k = R(),
            sz = sin(a),
            cz = cos(a),
            front = smooth(0.42, 0, u);
          let x = s * sz * (bob ? 63 : 65),
            z = cz * 68;
          const end = bob ? 846 + 20 * u + 4 * k - 5 * front : 781 + 10 * u + 9 * k + 5 * sin(u * 17);
          const pts = [
            [part + 1.8 * s, 992 - 12 * u, 35 - 63 * u],
            [part + s * 20 * sz, 1008 - 9 * u + 3 * k, 40 - 81 * u],
            [s * 46 * sz + part * 0.48, 995 - 15 * u + 2 * k, z * (cz < 0 ? 1.04 : 1.3)],
            [x, 970 - 15 * u, z + 4 * k],
            [x + s * (3 + k), 940, z + 4 * front],
          ];
          for (let j = 1; j <= 7; j++) {
            let v = j / 7,
              phase = v * 7.7 + 2.83 * u + 1.35 * s + 0.48 * k;
            const roll = sin(v * PI),
              bottom = smooth(0.53, 1, v);
            pts.push([
              x * (1 - (bob ? 0.232 : 0.095) * bottom) + s * (1.85 * k + roll * (2 + (bob ? 3 : 10) * cos(phase))),
              mix(940, end, v),
              z + (bob ? 6 : 21) * front * v + (bob ? 4 : 10) * sin(phase + 0.5) * roll + (bob ? 7 : 0) * bottom,
            ]);
          }
          lock(pts, 12.0 + 1.9 * k, 7.2, bob ? 21 : 25, 4, {
            root: 0.27,
            fall: bob ? 0.77 : 0.762,
            turn: 0.64,
            tw: k * 0.37,
            end: bob ? 0.31 : 0.15,
          });
          if (j % 4 === 1) {
            let secondary = pts.map(([x, y, z], l) => [
              x + s * sz * (4 + 2 * k),
              y + (l < 3 ? -1.75 : 6),
              z + (l < 3 ? 1 : 4) * cz,
            ]);
            lock(secondary, 6, 3, bob ? 20 : 23, 3, { root: 0.27, tw: k * 0.59, fall: 0.57 });
          }
        }
    }
    // Loose centre curtains separate and roll away, curving back towards the cheek.
    function curtains() {
      for (let s of [-1, 1])
        for (let i = 0; i < 16; i++) {
          const t = i / 15,
            f = R();
          let lower = i % 3 === 1;
          const pts = [
            [-5 + s, 974 + 15 * t, 55 - 30 * t],
            [-5 + s * (3 + 6 * t), 970 + 28 * t, 70 - 24 * t],
            [-5 + s * (10 + 10 * t), 951 + 35 * t + 3 * f, 77 - 16 * t],
            [-5 + s * (23 + 17 * t), 940 + 32 * t + 4 * f, 77 - 18 * t],
            [-3 + s * (35 + 16 * t), 930 + 23 * t + 3 * f, 68 - 19 * t],
            [s * (46 + 14 * t), 922 + 14 * t + 5 * f, 55 - 26 * t],
            [s * (52 + 12 * t), 907 + 12 * t + 4 * f, 41 - 31 * t],
            [s * (48 + 13 * t), 892 + 11 * t + f * 5, 48 - 34 * t],
            [s * (44 + 17 * t), 879 + 4 * t + 6 * f, 53 - 30 * t],
            [s * (49 + 13 * t), 858 - 8 * t + 4 * f, 59 - 27 * t],
            [s * (59 + 7 * f), 841 - 9 * t + 5 * f, 52 - 25 * t],
            [s * (54 + 6 * f), 821 - 8 * t + 8 * f, 50 - 18 * t],
          ];
          if (lower)
            pts.push(
              [s * (47 + 7 * f), 810 + 9 * f, 59 - 12 * t],
              [s * (52 + 6 * f), 799 + 10 * f, 69 - 16 * t],
              [s * (59 + 6 * f), 804 + 8 * f, 68 - 15 * t],
            );
          lock(pts, 5.39 + 1.4 * f, 3.45, lower ? 27 : 23, 3, {
            turn: 0.71,
            root: 0.2,
            fall: 0.61,
            tw: 0.61 * s * f,
            face: [s * 0.57, 0.23, 1],
          });
        }
      for (let s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          let f = R(),
            k = j / 2;
          lock(
            [
              [-5, 963, 55],
              [-5 + s * 6, 964 + 8 * k, 77],
              [s * 16 - 4, 944 + k * 9 + f * 3, 81],
              [s * 32, 932 + k * 4, 73],
              [s * 48, 923 + f * 7, 57],
              [s * 46, 903, 57],
              [s * 43, 894 + 6 * f, 60],
              [s * 46, 878 + 8 * f, 56],
              [s * 56, 869 + 9 * f, 50],
            ],
            1.64 + 0.77 * f,
            1.1,
            20,
            3,
            { root: 0.14, face: [s * 0.61, 0.1, 1], turn: 0.51, fall: 0.39, tw: 0.44 * f },
          );
        }
    }
    function bobFringe() {
      // Deep diagonal side part. The leading edge sweeps just above one brow.
      for (let i = 0; i < 23; i++) {
        const t = i / 22,
          f = R(),
          x = -22 + 6 * t,
          y = 936 + 27 * t + f * 3;
        let pts = [
          [x, 978 + 14 * t, 46 - 44 * t],
          [x + 3, 985 + 17 * t, 60 - 34 * t],
          [x + 9, 971 + 33 * t, 73 - 22 * t],
          [x + 19, 950 + 38 * t + f * 3, 79 - 22 * t],
          [x + 36, y + 5, 78 - 16 * t],
          [x + 57, y - 5, 69 - 23 * t],
          [50 + 5 * t, 924 + 15 * t + f * 5, 53 - 29 * t],
          [56 + 4 * t, 912 + 13 * t, 36 - 31 * t],
          [51 + 7 * t, 899 + 7 * t + 4 * f, 31 - 29 * t],
        ];
        lock(pts, 5.75 + 1.22 * f, 3.5, 20, 4, { root: 0.25, turn: 0.68, tw: 0.33 * f, fall: 0.57, face: [0.43, 0.14, 1] });
      }
      for (let s of [-1, 1])
        for (let i = 0; i < (s > 0 ? 8 : 12); i++) {
          let t = i / (s > 0 ? 7 : 11),
            f = R(),
            right = s > 0,
            part = -21;
          let pts = right
            ? [
                [3, 986, 42],
                [32, 987, 57 - 21 * t],
                [54, 971, 54 - 20 * t],
              ]
            : [
                [part, 983, 45 - 21 * t],
                [-23 - 5 * t, 973 + 22 * t, 65 - 28 * t],
                [-29 - 13 * t, 954 + 32 * t, 71 - 28 * t],
              ];
          pts.push(
            [s * (41 + 15 * t), 934 + 17 * t + f * 4, 59 - 28 * t],
            [s * (47 + 16 * t), 918 + 9 * t + 4 * f, 55 - 33 * t],
            [s * (51 + 17 * t), 901 + 4 * f, 45 - 33 * t],
            [s * (50 + 15 * t), 877 + 6 * f, 49 - 32 * t],
            [s * (41 + 12 * t), 856 + 5 * f, 54 - 31 * t],
            [s * (31 + 14 * t), 850 + 6 * f, 54 - 30 * t],
          );
          lock(pts, 6.1, 3.7, 20, 3, { root: 0.28, fall: 0.62, turn: 0.63, tw: s * 0.36, face: [s * 0.64, 0, 1] });
        }
      for (let i = 0; i < 7; i++) {
        const t = i / 6,
          k = R();
        lock(
          [
            [-21, 983, 44],
            [-15, 972 + 5 * t, 73],
            [-7, 946 + 14 * t + 4 * k, 80],
            [11, 933 + 9 * t + 3 * k, 82],
            [34, 927 + 8 * t, 73 - 5 * t],
            [47, 913 + 10 * t, 55],
            [49, 894 + 8 * k, 48],
            [40, 883 + 6 * k, 53],
          ],
          1.55 + k * 0.56,
          1.24,
          18,
          3,
          { turn: 0.57, face: [0.4, 0.19, 1], root: 0.12, fall: 0.41, tw: k * 0.76 },
        );
      }
    }
    function chignon() {
      for (let i = 0; i < 46; i++) {
        const a = (i * TAU) / 46,
          s = a < PI ? 1 : -1,
          k = R();
        let path = (t) => {
          let b = 0.017 + 0.97 * t,
            u = a + s * 0.33 * sin(t * PI) + 0.08 * k * t;
          let p = bed(u, b, -0.89 + (4.3 + 1.45 * k) * sin(PI * t));
          p[2] -= smooth(0.45, 0.98, t) * 33;
          p[1] += smooth(0.55, 1, t) * 9;
          return p;
        };
        lock(path, 6.2, 2.7, 14, 4, { root: 0.16, turn: 0.41, tw: k * 0.33, fall: 0.69 });
      }
      // Asymmetric wrapped bun made from crossed sections and loose ends.
      for (let i = 0; i < 25; i++) {
        let a = (TAU * i) / 25,
          f = R(),
          r = 29 + 3 * f,
          k = i < 18 ? 1 : -1;
        const path = (t) => {
          let u = a + k * t * 2.72,
            d = r * (0.039 + 1.01 * sin(t * PI) ** 0.58);
          return [cos(u) * d - 2 + 5 * t, 994 + 46 * t + 1.12 * f - 3 * sin(u) * sin(t * PI), -29 + d * sin(u)];
        };
        lock(path, 9.2, 5.6, 17, 4, {
          face: (v) => nrm([v[0], v[1] - 1014, v[2] + 29]),
          turn: 0.66,
          tw: 0.25 * f,
          root: 0.32,
          fall: 0.78,
          end: 0.19,
        });
      }
      // Swept back layers from an off-centre part. Turn up and pass above the ears.
      for (const s of [-1, 1])
        for (let i = 0; i < 12; i++) {
          let t = i / 11,
            k = R(),
            x = -7 + 4 * t;
          let pts = [
            [x + s, 972 + 11 * t, 49 - 12 * t],
            [x + 6 * s, 966 + 23 * t, 68 - 17 * t],
            [x + s * (15 + 9 * t), 950 + t * 34 + 2 * k, 73 - 18 * t],
            [x + s * (32 + 9 * t), 941 + t * 34 + 3 * k, 66 - 15 * t],
            [s * (44 + 7 * t), 932 + t * 29 + 2 * k, 49 - 9 * t],
            [s * (54 + 6 * t), 925 + t * 29 + 3 * k, 27 - 6 * t],
            [s * (55 + 3 * t), 936 + t * 21, 1],
            [s * 48, 966 + 8 * t, -20],
            [s * 26, 988, -29],
            [s * 6, 1004, -31],
          ];
          lock(pts, 5.1, 3.05, 19, 3, { turn: 0.64, root: 0.16, fall: 0.65, tw: k * 0.32 });
        }
      // Cheekbone-length S-shaped pieces, not straight spikes reaching the jaw.
      for (let s of [-1, 1])
        for (let i = 0; i < 6; i++) {
          let t = i / 5,
            k = R(),
            h = 4 * t + 5 * k + 2 * s;
          let pts = [
            [s * (15 + 8 * t), 956, 55 - 9 * t],
            [s * (27 + 10 * t), 953, 65 - t * 12],
            [s * (39 + 5 * t), 939 + h, 63 - 7 * t],
            [s * (48 + 3 * t), 923 + h, 57 - 5 * t],
            [s * (54 + 2 * t), 910 + h, 47 - 3 * t],
            [s * (49 + 3 * t), 896 + h, 51 - 4 * t],
            [s * (41 + 4 * t), 884 + h, 61 - 5 * t],
            [s * (47 + 3 * t), 874 + h, 57 - 6 * t],
            [s * (52 + 4 * t), 872 + h, 52 - 8 * t],
          ];
          lock(pts, 1.65 + 0.55 * k, 1.16, 21, 3, {
            root: 0.25,
            face: [s * 0.66, 0, 1],
            fall: 0.53,
            tw: k * 0.36,
            smooth: 0.22,
          });
        }
      // Tuck a handful of fine curved hairs around each ear.
      for (let s of [-1, 1])
        for (let j = 0; j < 5; j++) {
          const t = j / 4,
            k = R();
          lock(
            [
              [s * 38, 950 + 4 * t, 43],
              [s * 50, 935 + 6 * t, 37],
              [s * (53 + 3 * t), 923 + 5 * t, 29 - 5 * t],
              [s * 53, 919 + 4 * t + 2 * k, 21 - 8 * t],
              [s * 52, 917 + 3 * t + 3 * k, 16 - 8 * t],
            ],
            1.19 + 0.35 * k,
            0.71,
            10,
            3,
            { root: 0.19, turn: 0.45, fall: 0.34, tw: 0.4 * k, face: [s, 0, 0.37] },
          );
        }
      for (let s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          let k = R();
          lock(
            [
              [s * 40, 948, -19],
              [s * 49, 925, -18],
              [s * (46 + 2 * k), 901, -19],
              [s * 37, 888, -19],
              [s * 35, 873 + k * 7, -17],
              [s * 41, 862 + k * 6, -14],
            ],
            2 + 0.63 * k,
            1.3,
            14,
            3,
            { root: 0.48, fall: 0.39, face: [s, 0, -0.39] },
          );
        }
    }
    function curls() {
      backCurtain();
      // Stagger the crown in spirals. Fold each coil onto its root rather than
      // leaving a regular row of bangs along the forehead.
      for (let i = 0; i < 40; i++) {
        const a = i * 2.39996 + R() * 0.15,
          t = 0.43 + 0.54 * (1 - ((i + 0.5) / 40) ** 0.68),
          f = R();
        let center = bed(a, t, 4 + 1.1 * f),
          N = V(center),
          ax = nrm(cross(N, [0, 1, 0.003])),
          ay = nrm(cross(ax, N));
        const phase = TAU * rand(),
          r = 7 + 2 * f,
          l = 5.6 + 2 * R();
        const curve = (u) => {
          let k = phase + TAU * u * 0.96,
            w = r * (0.72 + 0.29 * sin(PI * u));
          return add(
            center,
            add(
              scale(N, -7 + (l + 7) * sin(PI * u * 0.87) + w * 0.38 * sin(k)),
              add(scale(ax, w * cos(k)), scale(ay, 6 - 17 * u + w * sin(k))),
            ),
          );
        };
        lock(curve, 7.35, 4.95, 12, 3, { face: N, turn: 0.48, tw: f * 0.44, fall: 0.73, root: 0.55, end: 0.16 });
      }
      // Spirals follow the head first, then drop past the ears.
      for (let i = 0; i < 43; i++) {
        let t = (i + rand() * 0.35) / 42.4,
          a = 0.675 + 4.93 * t,
          s = a > PI ? -1 : 1,
          h = R();
        let x = sin(a),
          z = cos(a),
          front = smooth(0.2, 0.81, z),
          phi = TAU * rand();
        let end = 829 + 9 * h + 6 * R() + front * 14 - 6 * sin(a * 3 - 1),
          cycles = 2.85 + 0.5 * R(),
          w = 7.88 + 1.63 * R();
        let path = (u) => {
          let theta = phi + TAU * u * cycles,
            r = w * (0.4 + 0.6 * smooth(0.05, 0.27, u));
          let radial =
            23 + 50 * smooth(-0.055, 0.405, u) + 6 * sin(PI * u) - 11 * smooth(0.73, 1, u) + r * cos(theta) * 0.88 + 3 * h;
          let side = r * sin(theta) - 7 * s * (1 - u),
            x0 = x * radial + z * side,
            z0 = z * radial - x * side;
          let tip = smooth(0.866, 1, u);
          return [
            x0 + s * front * (5 + 6 * u),
            1009 - 3 * h + (end - 1009 + 3 * h) * u ** 1.48 + 4.8 * sin(theta + 0.8) + 17 * tip * tip - 12 * smooth(0.16, 0, u),
            z0 - 4 + front * 6,
          ];
        };
        lock(path, 9.65 + 1.62 * h, 5.7, 29, 3, {
          face: (v, t) => nrm([x, 1.6 * (1 - smooth(0.0, 0.39, t)), z]),
          turn: 0.53,
          tw: h * 1.82,
          fall: 0.81,
          end: 0.19,
          root: 0.27,
          relax: 0.053,
        });
      }
      for (let s of [-1, 1])
        for (let i = 0; i < 5; i++) {
          let k = R(),
            ph = TAU * rand(),
            u = i / 4,
            x = 46 + 17 * u,
            z = 56 - 30 * u,
            r = 7 + 2 * u;
          let pts = (t) => {
            let a = ph + t * 16.9;
            return [
              s * (x + r * cos(a) + 9 * sin(t * PI)),
              970 - (128 + 11 * k) * t + r * 0.8 * sin(a) + 16 * smooth(0.87, 1, t) ** 2,
              z + r * sin(a),
            ];
          };
          lock(pts, 5.5 + 1.8 * k, 3.2, 23, 3, {
            face: [s * 0.77, 0, 1],
            tw: 1.9 * k,
            root: 0.34,
            fall: 0.72,
            turn: 0.43,
            relax: 0.067,
          });
        }
      for (let i = 0; i < 15; i++) {
        let f = R(),
          t = i / 14,
          x = -46 + 92 * t,
          side = abs(x / 46),
          z = 69 - 24 * side * side,
          h = 943 + f * 5 + 6 * sin(t * 5 + 0.3) - 17 * side ** 3;
        let pts = [
          [x * 0.66 - 9, 994, 26],
          [x * 0.79 - 12, 982, 54 - 9 * side],
          [x - 8, 978 + 7 * f, z + 1],
          [x + 2, 971 + 4 * f, z + 9],
          [x + 8, 958 + 4 * f, z + 6],
          [x - 3, h + 10, z + 5],
          [x - 5, h + 2, z + 10],
          [x + 2, h, z + 14],
          [x + 7, h + 6, z + 9],
        ];
        lock(pts, 6.9, 4.1, 19, 3, { root: 0.39, face: front, turn: 0.47, tw: 0.72 * f, fall: 0.62, smooth: 0.063 });
      }
    }
    if (bun) chignon();
    else if (coils) curls();
    else {
      drape();
      if (bob) bobFringe();
      else curtains();
    }
    if (!coils) wisps();
    // Flyaways are charged against the same close-view cap, not a second draw.
    for (let j = 0; j < 140; j++) {
      const guide = guides[Math.floor(rand() * guides.length)];
      const { path, w, dep, op } = guide,
        m = clamp(guide.rows, 11, 25);
      if (cost() + 2 * m > 8520) break;
      const shift = R() * 0.87,
        ht = rnd(0.63, 1.86),
        sway = rnd(-4, 4),
        c = R();
      let pts = [];
      for (let i = 0; i < m; i++) {
        const t = i / (m - 1),
          q = path(t),
          T = nrm(sub(path(min(1, t + 0.004)), path(max(0, t - 0.004)))),
          N = V(q),
          X = nrm(cross(T, N));
        const dist = (op.root ?? 0.25) * (1 - t) + 0.77 * sin(PI * t);
        let v = add(
          q,
          add(scale(N, (dep + ht) * dist), scale(X, (shift * w * dist + sway * t + 0.9 * sin(7 * t + c)) * sin(2.62 * t))),
        );
        if (i === m - 1 && q[1] < 933) v[1] -= 1.37 * ht;
        pts.push(v);
      }
      lock(pts, rnd(0.36, 1.07), 0, m, 2, {
        no: true,
        tw: 0.31 * c,
        sparse: 0.28,
        root: 0.04,
        end: 0.018,
        fall: 0.58,
        dye: rnd(0.95, 1.41),
      });
    }
  } else {
    const bulk = [2.4, 4, 8, 6][id / 2],
      lift = [10, 10, 10, 8][id / 2];
    const bed = (a, t, d = 0) => scalp(profile, a, t, d + mix(bulk, lift, smooth(0.04, 0.77, t)) * smooth(-0.035, 0.31, t));
    // Continuous underlayer against the existing fitted scalp.
    for (let j = 0; j < 13; j++) {
      let t = max(0, (j - 1) / 11);
      for (let i = 0; i <= 64; i++) {
        let a = (i / 64 - 0.5) * TAU,
          h = smooth(0.28, 0.98, cos(a));
        let d = j === 0 ? -2.6 : 0.3 + sin(a * 9 + t * 2) * sin(t * PI) * 0.6;
        const wool = id === 2;
        if (wool) d += smooth(0.14, 0.49, t) * (15 + 1.5 * cos(a * 26 + t * 21) + 2.2 * sin(a * 13 - 13 * t));
        const q = bed(a, t, d);
        q[1] += (1 - smooth(0.01, 0.31, t)) * (1.25 * sin(7 * a) + 0.49 * sin(27 * a) + h * 1.1 + 4 * h * (1 - cos(5 * a)));
        const dir = nrm(sub(bed(a, min(1, t + 0.05)), bed(a, max(0, t - 0.05))));
        point(q, a / TAU, t, 0.51 + 0.13 * t + 0.06 * sin(7 * a), dir, fade ? -2 : -1, h);
      }
    }
    grid(0, 13, 65);
    // Short temple layers flow away from the part and continue around the nape.
    function taper(n) {
      for (let j = 0; j < n; j++) {
        let a = 1.04 + ((TAU - 2.08) * (j + rand() * 0.66)) / n,
          s = a > PI ? -1 : 1;
        let end = fade ? rnd(0.02, 0.116) : rnd(-0.028, 0.03),
          lift = R() * 1.15;
        let path = (t) => {
          let k = mix(0.72, end, t),
            r = a - s * (k * 0.52 + 0.14 * sin(4 * k));
          let q = bed(r, max(0, k), mix(-2, 2.3 + lift, sin(PI * t)) - 0.48 * t);
          q[1] += min(0, k) * 98;
          return q;
        };
        lock(path, fade ? 5.3 : 7, 2.6, 10, 4, { end: 0.09, dye: rnd(0.53, 0.95) });
      }
    }
    function quiff(slick) {
      taper(31);
      if (!slick) {
        for (let j = 0; j < 42; j++) {
          const t = j / 41,
            f = R(),
            top = sin(PI * t),
            x = 31 - t * 16,
            z = 50 - 72 * t,
            h = 995 + 18 * top + 4 * f;
          const tip = 944 + f * 6 - 8 * t;
          lock(
            [
              [x, 967 - 7 * t, z - 3],
              [x + 6, 976 + t * 11, z + 6],
              [x - 1, 984 + 21 * top + f * 2, z + 16 - 7 * t],
              [x - 20, h + 2, z + 20 - 13 * t],
              [-29 - t * 7, h - 2 + f * 4, z + 9 - 14 * t],
              [-50 - 6 * top, h - 20 + 3 * f, z - 6 - 13 * t],
              [-54 + 12 * t, tip + 8, z - 15 - 15 * t],
              [-51 + 13 * t, tip - 8, z - 29 - 3 * t],
            ],
            rnd(4, 8),
            rnd(2.8, 5.7),
            18,
            4,
            { root: 0.2, fall: 0.55, turn: 0.75, tw: f * 0.36, dye: rnd(0.73, 1.21) },
          );
        }
        for (let i = 0; i < 13; i++) {
          let t = i / 12,
            f = R(),
            x = 30 - 12 * t;
          lock(
            [
              [x, 960, 44],
              [x + 6, 968 + t * 4, 56 - t * 2],
              [x - 6, 973 + 15 * t + f * 5, 69 - t * 4],
              [x - 31, 963 + 28 * t + 6 * f, 74 - 7 * t],
              [-28, 956 + 24 * t + 4 * f, 66 - t * 3],
              [-46, 945 + 28 * t + 3 * f, 54 - t * 8],
              [-58, 941 + 14 * t, 15],
            ],
            rnd(2, 5.1),
            2.7,
            17,
            4,
            { root: 0.12, fall: 0.46, tw: 0.15 },
          );
        }
        return;
      }
      for (let i = 0; i < 34; i++) {
        const v = i < 18 ? (i / 17) * 2 - 1 : R(),
          f = R(),
          x = 43 * v,
          side = v * v,
          frontZ = 62 - side * 21;
        const h = 1014 - 24 * side + f * 1.7 - 5 * v,
          a = 18;
        let path = [
          [x, 967 - 11 * side, frontZ - 9],
          [x * 0.96 + f, 972 - 14 * side + f * 3, frontZ + f * 3],
          [x + a * 0.68 * (1 - side * 0.73), h - 9, frontZ - 12 + f * 5],
          [x + a * (1 - side * 0.52), h, 31 + f * 5],
          [x + a * 0.58, h - 4, -1 + f * 6],
          [x * 0.96 + a * 0.36, 996 - 17 * side + f * 3, -34],
          [x * 0.84, 972 - 20 * side, -57 + side * 13],
          [x * 0.68, 939 - 12 * side, -64 + side * 11],
        ];
        if (i >= 18) {
          for (let j = 1; j < 5; j++) path[j][1] += rnd(1, 4);
          path[1][2] += 2;
          path[2][2] += 3;
        }
        lock(path, i < 18 ? 7.1 : 3.75, i < 18 ? 4.9 : 2.9, 18, i < 18 ? 5 : 4, { fall: 0.57, root: 0.19, tw: f * 0.42 });
      }
      for (let i = 0; i < 30; i++) {
        let x = -43 + i * 2.89,
          f = R(),
          k = (x * x) / 2000;
        lock(
          [
            [x, 957 - k * 10, 56 - k * 26],
            [x + 5, 972 - k * 17, 67 - k * 21],
            [x + 17 - k * 7, 991 - k * 15 + 2 * f, 56 - 22 * k],
            [x + 23 - 10 * k, 1009 - 21 * k + 1.7 * f, 32],
            [x + 18 - 8 * k, 1010 - 18 * k + 2 * f, 2],
            [x + 7, 993 - 19 * k, -31],
          ],
          4.5,
          3.1,
          14,
          4,
          { root: 0.09, fall: 0.41 },
        );
      }
    }
    // Long sections lie on concentric arcs. The face-framing layers curl out,
    // the underlayers turn inwards against the neck.
    function lengths() {
      const sides = 16,
        rows = 16,
        part = 2;
      for (const s of [-1, 1])
        for (let j = 0; j < sides; j++) {
          let t = (j + rand() * 0.42) / sides,
            a = 0.88 + 2.29 * t,
            sz = sin(a),
            cz = cos(a),
            k = R();
          const X = s * 54 * sz,
            Z = 59 * cz;
          let wave = 3.7,
            phase = t * 4 + 0.42 * k + 1.14 * s;
          const end = 919 - 33 * t + 5 * k;
          let path = [
            [part + s * 1, 994 - 16 * t, 31 - 58 * t],
            [part + s * 25 * sz, 1013 - 11 * t + 4 * k, 37 - 84 * t],
            [s * 48 * sz + part * 0.45, 992 - 18 * t + k * 4, Z * (cz < 0 ? 0.93 : 1.23)],
            [X, 968 - 15 * t, Z + 3 * k],
            [X + s * (3 + k), 939, Z + wave * 0.7],
          ];
          for (let b = 1; b <= 5; b++) {
            let l = b / 5,
              xx = wave * sin(phase + TAU * l * 1.31) * sin(l * PI);
            path.push([
              X * (1 - 0.12 * l) + s * (xx + 2 * k + 4 * sin(l * 3.1)),
              mix(939, end, l),
              Z + wave * cos(phase + TAU * l * 1.2) + l * -2,
            ]);
          }
          lock(path, 9.7, 7.8, rows, 4, { turn: 0.67, fall: 0.55, root: 0.3, end: 0.15, tw: 0.46 * k });
        }
      for (const s of [-1, 1])
        for (let j = 0; j < 9; j++) {
          let t = j / 8,
            f = R(),
            h = 1002 + 8 * t + f * 4,
            dd = 946 + 12 * t + 7 * f;
          const X = 49;
          let path = [
            [part + s * 3, 983, 43 - t * 50],
            [part + s * 14, h - 7, 58 - 31 * t],
            [s * 32 + part * 0.5, h - 12, 64 - t * 25],
            [s * (45 + 8 * t), 974 - t * 3 + f * 8, 53 - 25 * t],
            [s * (X + 3 * t + f * 3), dd + 7, 40 - 20 * t + 5 * f],
            [s * (X + 2 * f), dd + 5, 33 - t * 22],
          ];
          path[1][0] -= s * 4;
          path[2][0] -= s * 8;
          path[2][1] -= 8 * (1 - t);
          path[3][0] -= s * 5;
          path[3][1] -= 10 * (1 - t);
          path[3][2] += 10 * (1 - t);
          lock(path, j < 2 ? 6 : 8, j < 2 ? 3 : 5, 15, 4, { turn: 0.59, tw: s * 0.4, root: 0.15, fall: 0.52 });
        }
    }
    function ringlets() {
      const count = 135,
        base = 0.239;
      for (let i = 0; i < count; i++) {
        let t = base + (0.985 - base) * (1 - ((i + 0.28) / count) ** 0.68),
          a = i * 2.39996 + R() * 0.13;
        let q = bed(a, t, 13 * smooth(0.11, 0.48, t)),
          updir = V(q),
          ax = nrm(cross(updir, [0, 1, 0.002])),
          ay = nrm(cross(ax, updir));
        let phi = 6.28 * rand(),
          rad = rnd(3.3, 5.9),
          l = rnd(4, 11),
          rot = rnd(0.74, 1.25);
        const curl = (u) => {
          let k = phi + rot * TAU * u,
            w = rad * (0.66 + 0.39 * sin(PI * u));
          let v = add(
            q,
            add(
              scale(updir, -10 + (l + 10) * sin(PI * u * 0.87) + w * 0.6 * sin(k)),
              add(scale(ax, w * cos(k)), scale(ay, 7 - 18 * u + w * sin(k))),
            ),
          );
          v[1] -= 5 * (1 - t) * u * u;
          if (t < 0.4) {
            const pull = smooth(0.4, 0.238, t) * smooth(37, 62, abs(q[0]));
            v[0] *= 1 - pull * 0.126 * u;
            v[1] += pull * 1.7;
          }
          return v;
        };
        lock(curl, 6, 4.8, 12, 3, { face: updir, turn: 0.5, tw: 0.54, root: 0.64, fall: 0.7, end: 0.18 });
      }
      taper(19);
      for (let j = 0; j < 21; j++) {
        const f = R(),
          x = 2 * j - 20,
          y = 952 + f * 7;
        const x1 = x * 2.2,
          z = 69 - (21 * x * x) / 400;
        lock(
          [
            [x1 * 0.83, 987, z - 26],
            [x1 * 0.92 + 8, 980 + f * 6, z - 4],
            [x1 - 3, 974 + f * 6, z + 4],
            [x1 - 5, 965 + 8 * f, z + 8],
            [x1 + 2, y + 5, z + 1],
            [x1 + 5, y, z + 2],
            [x1 + 3, y + 5, z + 10],
            [x1 - 4, y + 9, z + 4],
          ],
          4.1,
          3,
          16,
          3,
          { turn: 0.62, root: 0.37, tw: 1.23, fall: 0.58, face: front },
        );
      }
    }

    if (id === 0 || id === 6) quiff(id === 6);
    else if (id === 2) ringlets();
    else lengths();
    const countMax = [8450, 8430, 8490, 8320][id / 2];
    if (id === 4) {
      for (let s of [-1, 1])
        for (let i = 0; i < 10; i++) {
          const f = R(),
            t = i / 9,
            part = 3;
          let path = [
            [part, 977, 39 - 18 * t],
            [part + s * 4, 990 + 10 * t, 55 - 18 * t],
            [part + s * (10 + t * 8), 984 + 5 * t + 5 * f, 70 - t * 12],
            [part * 0.77 + s * (15 + 18 * t), 960 + 15 * t + f * 5, 74 - t * 12],
            [s * (29 + 15 * t) + part * 0.46, 942 + t * 19 + f * 5, 65 - 18 * t],
            [s * (49 + 4 * t), 937 + 6 * t + 3 * f, 38 + 4 * f],
          ];
          if (i < 3) {
            path[2][0] *= 0.59;
            path[3][0] *= 0.71;
            path[4][0] *= 0.61;
            path[4][2] += 6;
            path[4][1] += 4;
            path[5][1] += 8;
          }
          lock(path, 4.8 + f * 2, 2.7, 16, 3, { root: 0.15, turn: 0.64, fall: 0.45 });
        }
      taper(23);
    }
    for (let j = 0; j < 155; j++) {
      const guide = guides[Math.floor(rand() * guides.length)];
      const { path, w, dep, op } = guide;
      let m = id === 2 ? 17 : clamp(Math.ceil(guide.rows * 0.94), 11, 23);
      if (tone.length + 2 * m > countMax) break;
      const shift = R() * 0.92,
        ht = rnd(0.79, 2.3),
        sway = rnd(-5, 5),
        c = R();
      let pts = [];
      for (let i = 0; i < m; i++) {
        const t = i / (m - 1),
          q = path(t),
          T = nrm(sub(path(min(1, t + 0.004)), path(max(0, t - 0.004)))),
          N = V(q),
          X = nrm(cross(T, N));
        const dist = (op.root ?? 0.25) * (1 - t) + 0.77 * sin(PI * t);
        let v = add(
          q,
          add(scale(N, (dep + ht) * dist), scale(X, (shift * w * dist + sway * t + 0.9 * sin(7 * t + c)) * sin(2.62 * t))),
        );
        if (id === 2) v = add(q, scale(N, dist * 3.5));
        if (i === m - 1 && q[1] < 933) v[1] -= 3 * ht;
        pts.push(v);
      }
      lock(pts, rnd(0.35, 1.12), 0, m, 2, {
        no: true,
        tw: 0.37 * c,
        sparse: 0.27,
        root: 0.04,
        end: 0.018,
        fall: 0.58,
        dye: rnd(0.95, 1.52),
      });
    }
  }
  const count = tone.length;
  const joints = new Uint16Array(4 * count),
    weights = new Float32Array(4 * count);
  for (let i = 0; i < count; i++) {
    let j = 3 * i,
      x = p[j],
      y = p[j + 1],
      z = p[j + 2];
    if (coils) {
      const top = smooth(0.985, 1.027, y);
      const rad = Math.hypot(x, z);
      p[j + 1] -= top * 0.0045;
      const inset = 0.012 * smooth(0.045, 0.069, rad) * smooth(0.98, 1.009, y);
      p[j + 1] -= inset;
      // Keep the leading edge of a high curl against the head as the ribbon turns.
      const cap = 1.02 - 7.06 * rad * rad;
      const height = p[j + 1];
      if (height > cap && rad < 0.076) {
        p[j + 1] -= smooth(0.076, 0.048, rad) * 0.92 * (height - cap);
      }
      if (aux[2 * i] > 0 && y > 0.996) {
        p[j + 1] -= 0.0032 * smooth(0.996, 1.013, y) * Math.abs(uv[2 * i] * 2 - 1);
      }
      p[j] *= 1 - top * 0.043;
      p[j + 2] *= 1 - top * 0.055;
      const outer = smooth(0.948, 0.992, y) * smooth(0.058, 0.088, rad);
      p[j] *= 1 - outer * 0.099;
      p[j + 2] *= 1 - outer * 0.118;
      const lower = smooth(0.943, 0.859, y);
      p[j] -= x * 0.048 * lower;
      p[j + 1] -= 0.003 * lower;
      p[j + 2] -= 0.006 * lower * smooth(0.027, 0.059, z);
      p[j] += 0.0033 * lower * smooth(0.03, 0.055, z) * clamp(x / 0.047, -1, 1);
    }
    if (bob || long) {
      let k = smooth(0.961, 1.003, y);
      p[j + 1] += k * (0.0037 * cos(x * 48) * cos(z * 34) - 0.003 * smooth(0.028, 0.058, z));
      p[j + 2] -= 0.005 * smooth(0.036, 0.067, z) * k;
    }
    if (bun) {
      let drag = smooth(0.946, 0.977, y) * smooth(0.05, 0.071, z);
      p[j + 2] -= 0.0021 * drag;
    }
    if (bob && y < 0.897) {
      let k = smooth(0.898, 0.842, y);
      p[j] -= 0.009 * k * clamp(x / 0.039, -1, 1);
      p[j + 2] += 0.004 * k;
      p[j + 1] += 0.0018 * k * cos(x * 198 - z * 93);
    }
    if (long && y < 0.947) {
      let h = smooth(0.947, 0.89, y),
        f = smooth(0.86, 0.787, y),
        side = clamp(x / 0.036, -1, 1);
      const k = (0.939 - y) * 59 + z * 14 + side * 0.26;
      p[j] += h * (side * (0.0068 * sin(k) - 0.002 * f) + 0.0029 * cos(63 * y));
      p[j + 2] += h * (0.0075 * cos(k + side * 0.44) + 0.006 * f);
      p[j + 1] += f * (0.003 * sin(192 * x - 117 * z) + 0.002 * sin(334 * z));
      flow[j] += h * (-0.4 * side * cos(k) - 0.18 * sin(63 * y)) * flow[j + 1];
      flow[j + 2] += h * 0.44 * sin(k + side * 0.44) * flow[j + 1];
    }
    if (id === 6) {
      let k = smooth(0.975, 0.955, y) * smooth(0.04, 0.059, z);
      p[j + 1] += k * -0.0018 * cos(x * 69);
    }
    if (id === 4) {
      let k = smooth(0.955, 1.003, y);
      p[j + 1] += k * (0.006 + 0.0018 * sin(105 * x + 55 * z));
      p[j] += 0.003 * k * sin(70 * z + 55 * x);
      p[j + 2] += 0.008 * smooth(0.909, 0.874, y) * smooth(-0.04, -0.06, z);
    }
    if (id === 2) {
      let u = smooth(0.978, 0.936, y);
      p[j] *= 1 - u * 0.144 * smooth(0.052, 0.071, abs(x));
      let radius = Math.hypot(x, z + 0.006, y - 0.94);
      let trim = smooth(0.076, 0.089, radius) * 0.055;
      p[j] *= 1 - trim;
      p[j + 1] -= (y - 0.94) * trim;
      p[j + 2] -= (z + 0.006) * trim;
      p[j + 2] += 0.005 * u * smooth(-0.05, -0.08, z);
    }
    const t = smooth(woman ? 0.866 : 0.865, woman ? 0.787 : 0.779, p[j + 1]);
    joints.set([39, 38, 13, 0], i * 4);
    weights.set([1 - 0.76 * t, 0.29 * t, 0.47 * t, 0], 4 * i);
  }
  return {
    position: new Float32Array(p),
    tone: new Float32Array(tone),
    uv: new Float32Array(uv),
    index: new Uint16Array(ix),
    joints,
    weights,
    flow: new Float32Array(flow),
    aux: new Float32Array(aux),
  };
}
