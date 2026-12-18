// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Courier • medium-roof panel van. Origin on the road, +Z forward, +X driver.
// Shared stations keep the front doors, slider and fixed quarters flush.
import { wingMirror } from './wing-mirrors.js';
import { createCarMesh } from './car-mesh.js';
import { mix, pt, range, ease, wave, delta, curve, tooling, badge, finishCoach } from './coachwork.js';
import { courierCabin } from './courier-cabin.js';
import { VAN_CHASSIS, VEHICLE_KINDS } from '../../../shared/vehicle-specs.js';
const { axles, track, radius: R } = VAN_CHASSIS,
  [front, rear] = axles;
const sides = [-1, 1],
  paint = 0xffffff,
  glass = 0x254052,
  privacy = 0x122634,
  ink = 0x080d12,
  black = 0x161b22,
  graphite = 0x30373d,
  iron = 0x4e575e,
  rubber = 0x202327,
  steel = 0x83929d,
  alloy = 0xbac5ce,
  silver = 0xdce2e5,
  amber = 0xdf8331,
  stop = 0x8e3036,
  lamp = 0xc9d2d1;
const tail = -2.397,
  nose = 2.379,
  post = 0.326,
  rail = 0.225,
  slider = -0.975,
  sill = 1.143,
  roof = 2.051,
  hinge = 1.494,
  topZ = 1.028,
  cowl = 1.908;
const sideProfile = curve([
  [0.222, 0.884, 0.14],
  [0.31, 0.912],
  [0.463, 0.933],
  [0.78, 0.946, 0.019],
  [1.012, 0.949, 0],
  [1.08, 0.946],
  [1.119, 0.935],
  [sill, 0.902, -0.047],
  [1.612, 0.876],
  [1.91, 0.842],
  [roof, 0.813, -0.24],
  [2.157, 0.743],
]);
const width = (z, y) =>
  sideProfile(y) +
  (0.029 * wave(z - front, 0.45) + 0.029 * wave(z - rear, 0.46)) * wave(y - 0.728, 0.306) -
  0.012 * ease((-z - 2.07) / 0.38) -
  0.031 * ease((z - 1.925) / 0.524);
// Carry the hood slope into the front wings. The shoulder runs down
// from the A-post to the lamps; below the arch the section is unchanged.
const archTop = R + 0.459,
  lip = 1.009,
  cornerDrop = 0.152,
  hoodSteps = 5;
const side = (s, z, y, d = 0) => {
  const t = Math.max(0, (z - cowl) / (nose - cowl));
  const drop = t * (cornerDrop - 0.056 * (1 - t)) * Math.max(0, (y - archTop) / (sill - archTop));
  return [s * (width(z, y) + d), y - drop, z];
};
const cut = (y) => 1.238 + (hinge - 1.238) * ease((y - 0.565) / 0.475);
const lower = [sill, 1.129, 1.111, 1.079, 1.025, 0.968, 0.88];
const arc = [
  [0, 1],
  [0.246, 0.974],
  [0.479, 0.887],
  [0.684, 0.742],
  [0.845, 0.541],
  [0.948, 0.326],
  [0.992, 0.137],
  [1, 0],
  [1, -0.148],
  [1, -0.304],
];
const rows = [...lower, ...arc.map(([, y]) => R + 0.459 * y)],
  levels = range(rows.length);
const reach = (i) => (i < lower.length ? 0 : arc[i - lower.length][0] * 0.445);
const joint = (s) => (s > 0 ? 1 : 2);
function flank(mesh, loft, s) {
  const { pen, steps, patch, box } = mesh;
  const slide = s < 0 ? 9 : 0;
  for (const [lo, hi, n, j] of [
    [() => tail, (i) => rear - reach(i), 5, 0],
    [(i) => rear + reach(i), () => slider, 4, 0],
    [() => slider, () => rail, 5, slide],
    [() => rail, () => post, 1, 0],
    [() => post, (i) => cut(rows[i]), 6, joint(s)],
    [(i) => cut(rows[i]), (i) => front - reach(i), 4, 0],
    [(i) => front + reach(i), () => nose, hoodSteps + 1, 0],
  ]) {
    // From the A-post forward, match every row along the hood edge.
    const frontPanel = hi(0) === nose;
    const z = (u, i) => {
      if (!frontPanel || i >= lower.length) return mix(lo(i), hi(i), u);
      return u === 0 ? front : mix(cowl, nose, (u * n - 1) / hoodSteps);
    };
    const surface = (u, i) => side(s, z(u, i), rows[i]);
    pen.joint = j;
    pen.bucket = 'paint';
    loft(
      steps(n),
      levels,
      surface,
      paint,
      s < 0,
      (u, i) => delta((v) => side(s, v, rows[i]), z(u, i)),
      (u, i) => delta((y) => side(s, z(u, i), y), rows[i])
    );
    if (!j) continue;
    pen.bucket = 'details';
    const skin = (u, i, t) => pt(surface(u, i), [s * 0.807, rows[i], z(u, i)], t);
    for (const u of [0, 1]) {
      patch(levels, [0, 1], (i, t) => skin(u, i, t), graphite);
      patch(levels, [-1, 1], (i, t) => side(s, z(u, i) + 0.003 * t, rows[i], 0.003), ink);
    }
    patch([0, 1], [0, 4, 9, levels.length - 1], (u, i) => skin(u, i, 1), black);
    for (const i of [0, rows.length - 1]) patch(steps(n), [0, 1], (u, t) => skin(u, i, t), black);
  }
  pen.bucket = 'details';
  pen.joint = 0;
  const loop = [
    ...levels
      .slice(lower.length)
      .reverse()
      .map((i) => [-reach(i), rows[i]]),
    ...levels.slice(lower.length + 1).map((i) => [reach(i), rows[i]]),
  ];
  for (const z of axles) {
    const arch = ([l, y], [d, h]) => {
      const v = z + l * (1 - d / 0.445);
      return [s * (width(z + l, y) + h), y - (d * Math.max(0, y - R)) / 0.459, v];
    };
    pen.bucket = 'paint';
    patch(
      loop,
      [
        [0, 0],
        [0.014, 0.011],
        [0.023, 0.012],
      ],
      arch,
      paint,
      s < 0
    );
    pen.bucket = 'details';
    patch(
      loop,
      [
        [0.023, 0.012],
        [0.029, 0.008],
        [0.036, -0.006],
        [0.036, -0.376],
      ],
      arch,
      black
    );
    patch(loop, [0, 1], (p, t) => pt(arch(p, [0.036, -0.376]), [s * 0.519, 0.43 + 0.13 * (p[1] - R), z + 0.11 * p[0]], t), ink);
    box(s * 0.825, 0.26, z - 0.43, 0.169, 0.173, 0.024, black, -0.156);
    box(s * 0.865, R, z - 0.113, 0.024, 0.091, 0.047, iron);
  }
  // Low, replaceable rub strips and a sill moulding, broken at each door.
  for (const [a, b, j] of [
    [tail, -2.018, 0],
    [-1.104, slider, 0],
    [slider, rail, slide],
    [rail, post, 0],
    [post, 1.231, joint(s)],
    [2.194, nose, 0],
  ]) {
    pen.joint = j;
    const mold = (u, [y, d]) => side(s, mix(a + 0.003, b - 0.003, u), y, d);
    patch(
      steps(3),
      [
        [0.427, 0.001],
        [0.439, 0.014],
        [0.493, 0.016],
        [0.506, 0.009],
        [0.509, 0],
      ],
      mold,
      black
    );
    patch(
      steps(3),
      [
        [0.219, -0.063],
        [0.214, 0.008],
        [0.24, 0.017],
        [0.296, 0.007],
        [0.307, 0],
      ],
      mold,
      graphite
    );
    patch(
      steps(4),
      [
        [0.489, 0.018],
        [0.497, 0.016],
      ],
      mold,
      iron
    );
  }
  for (const z of [-2.229, 2.285])
    patch(steps(4, -1, 1), [-1, 1], (u, t) => side(s, z + u * 0.061, 0.467 + t * 0.014 * (1 - 0.31 * u ** 4), 0.019), amber);
  pen.joint = 0;
  box(0.697 * s, 0.317, 0.012, 0.198, 0.137, 2.196, black);
  box(0.831 * s, 0.245, 0.694, 0.173, 0.045, 1.075, graphite);
  for (const [z, j] of [[0.46, joint(s)], ...(slide ? [[0.097, slide]] : [])]) {
    pen.joint = j;
    for (const [w, h, d, c] of [
      [0.212, 0.082, 0.002, iron],
      [0.193, 0.069, 0.005, ink],
      [0.186, 0.039, 0.027, black],
      [0.127, 0.007, 0.031, steel],
    ]) {
      patch(steps(8, -1, 1), [-1, 1], (u, t) => side(s, z + w * 0.5 * u, 0.992 + h * 0.5 * t * (1 - 0.6 * u ** 6), d * (1 - 0.62 * u ** 6)), c);
    }
  }
  pen.joint = 0;
  if (s > 0) patch(steps(20, 0, Math.PI * 2), [0.069, 0.074], (a, r) => side(s, -1.148 + r * Math.sin(a), 0.944 + r * Math.cos(a), 0.004), black);
  else {
    for (const [y, h, d, c] of [
      [1.033, 0.06, 0.003, black],
      [1.031, 0.031, 0.006, ink],
      [1.051, 0.006, 0.008, steel],
    ])
      patch(steps(10, -2.311, slider - 0.003), [-1, 1], (z, t) => side(s, z, y + t * h * 0.5, d), c);
  }
}
const upperRows = [sill, 1.176, 1.209, 1.23, 1.26, 1.298, 1.329, 1.364, 1.602, 1.844, 1.879, 1.92, 1.958, 1.989, 2.01, roof];
function panels(mesh, loft, s) {
  const { pen, patch, box } = mesh;
  // Deep-drawn solid panels with rounded corners. The curbside one
  // slides back over the quarter; the inside return moves with it.
  for (const [a, b] of [
    [tail, slider],
    [slider, rail],
    [rail, post],
  ]) {
    const small = a === rail;
    const zs = small
      ? [rail, post]
      : [
          a,
          a + 0.041,
          a + 0.067,
          a + 0.084,
          a + 0.107,
          a + 0.14,
          a + 0.175,
          a + 0.21,
          (a + b) / 2,
          b - 0.21,
          b - 0.175,
          b - 0.14,
          b - 0.107,
          b - 0.084,
          b - 0.067,
          b - 0.041,
          b,
        ];
    const at = (z, y) => {
      const u = Math.max(0, Math.abs(z - (a + b) * 0.5) - (b - a) * 0.5 + 0.21),
        v = Math.max(0, Math.abs(y - 1.604) - 0.24);
      const d = small ? 0 : -0.015 * ease((0.158 - Math.hypot(u, v)) / 0.099);
      return side(s, z, y, d);
    };
    pen.joint = s < 0 && a === slider ? 9 : 0;
    pen.bucket = 'paint';
    loft(
      zs,
      upperRows,
      at,
      paint,
      s > 0,
      (z, y) => delta((v) => at(v, y), z),
      (z, y) => delta((h) => at(z, h), y)
    );
    pen.bucket = 'details';
    if (pen.joint)
      for (const z of [a, b]) {
        patch(upperRows, [-1, 1], (y, t) => side(s, z + 0.003 * t, y, 0.002), ink);
        patch(upperRows, [0, 1], (y, t) => pt(side(s, z, y), [s * 0.79, y, z], t), graphite);
      }
    if (small) continue;
    const inner = (z, y, d = 0) => [s * (0.826 - 0.059 * (y - sill) + d), y, z];
    patch([a, b], [sill, 1.612, roof], inner, iron);
    for (const j of [1, 2, 3, 4]) {
      const z = mix(a, b, j / 5);
      patch(
        [sill, roof],
        [
          [-0.044, 0],
          [-0.034, -0.015],
          [0.034, -0.015],
          [0.044, 0],
        ],
        (y, [v, d]) => inner(z + v, y, d),
        steel
      );
    }
    for (const y of [1.162, 1.927]) box(s * (y > 1.5 ? 0.777 : 0.806), y, (a + b) / 2, 0.028, 0.054, b - a - 0.023, graphite);
  }
  pen.joint = 0;
}

// One fixed rake for the windscreen, A-pillars and door apertures.
const rake = (t) => mix(cowl, topZ, t) + 0.036 * Math.sin(Math.PI * t);
const pillar = (s, t) => side(s, rake(t), mix(sill, roof, t));
const screen = (s, u, t) => {
  const [x, y, z] = pillar(1, t),
    v = 1 - u * u;
  return [s * x * u, y + v * mix(0.019, 0.051, t), z + v * mix(0.105, 0.085, t)];
};
// The glass, hood and grille share the same transverse stations.
const us = [0, 0.18, 0.335, 0.49, 0.62, 0.701, 0.788, 0.838, 0.901, 0.936, 0.965, 0.986, 1];
function greenhouse(mesh, loft, s) {
  const { pen, patch, steps, box, bar } = mesh;
  const ts = steps(9);
  const windshield = (u, t, d = 0) => {
    const p = screen(s, u, t);
    p[2] += d;
    p[1] += d * 0.78;
    return p;
  };
  pen.bucket = 'glass';
  loft(
    us,
    ts,
    windshield,
    glass,
    s < 0,
    (u, t) => delta((v) => screen(s, v, t), u),
    (u, t) => delta((v) => screen(s, u, v), t)
  );
  pen.bucket = 'details';
  for (const [a, b] of [
    [0, 0.081],
    [0.953, 1],
  ])
    patch(us, [a, b], (u, t) => windshield(u, t, 0.003), ink);
  patch([0.915, 0.96, 1], ts, (u, t) => windshield(u, t, 0.003), black);
  pen.bucket = 'paint';
  patch([0.965, 1], ts, (u, t) => windshield(u, t, 0.008), paint, s < 0);
  pen.bucket = 'details';
  // Paired articulated wipers and the bonnet intake.
  const blade = (u) => windshield(u, 0.079 + 0.026 * u, 0.016);
  patch(steps(7, 0.061, 0.819), [0, 0.012], (u, t) => windshield(u, 0.079 + t + 0.026 * u, 0.016), ink);
  bar(windshield(0.755, 0.037, 0.015), blade(0.49), 0.011, black, 5);
  box(s * 0.376, 1.917, 1.017, 0.276, 0.037, 0.104, graphite, 0.13);
  // A fixed quarter light ahead of the hinge prevents the lower corner
  // of the opening window swinging through the windshield.
  const join = 0.5113;
  const triangle = (t, u) => side(s, mix(hinge, rake(t), u), mix(sill, roof, t));
  pen.bucket = 'glass';
  joinCrown(mesh, steps(6, 0, join), [0, 0.5, 1], triangle, glass, s < 0);
  pen.bucket = 'details';
  patch(steps(6, 0, join), [-0.012, 0.012], (t, v) => side(s, hinge + v, mix(sill, roof, t), 0.006), black);
  patch(steps(6, 0, join), [-0.055, 0.001], (t, v) => side(s, rake(t) + v, mix(sill, roof, t), 0.007), black);
  patch([0, 0.042], [0, 1], (t, u) => side(s, mix(hinge, rake(t), u), mix(sill, roof, t), 0.006), ink);
  const win = (u, t, d = 0) => side(s, mix(post, Math.min(hinge, rake(t)), u), mix(sill, roof, t), d);
  // Glass, its seals, painted surround and inner A-post all belong
  // to the front leaf; the narrow windscreen gasket stays on the cab.
  pen.joint = joint(s);
  pen.bucket = 'glass';
  const grid = [0, 0.059, 0.12, 0.33, 0.58, 0.795, 0.899, 0.951, 1];
  loft(
    grid,
    [...ts.slice(0, 5), join, ...ts.slice(5)],
    win,
    glass,
    s > 0,
    (u, t) => delta((v) => win(v, t), u),
    (u, t) => delta((v) => win(u, v), t)
  );
  for (const [lo, hi, b, t, color, d] of [
    [0, 0.086, 0, 1, ink, 0.004],
    [0.884, 1, 0, 1, ink, 0.004],
    [0, 1, 0, 0.047, black, 0.004],
    [0, 1, 0.888, 1, black, 0.004],
    [0, 0.052, 0, 1, paint, 0.008],
    [0.943, 1, 0, 1, paint, 0.008],
    [0, 1, 0.938, 1, paint, 0.008],
  ]) {
    pen.bucket = color === paint ? 'paint' : 'details';
    patch(steps(hi - lo > 0.2 ? 7 : 1, lo, hi), steps(t - b > 0.2 ? 8 : 1, b, t), (u, v) => win(u, v, d), color, s > 0);
  }
  pen.bucket = 'details';
  for (const u of [0, 1]) {
    patch(ts, [0, 1], (t, v) => pt(win(u, t, 0.004), win(u === 0 ? 0.06 : 0.928, t, -0.033), v), black);
    patch(
      ts,
      [0, 0.004],
      (t, d) => {
        const p = win(u, t, 0.01);
        p[2] += d;
        return p;
      },
      ink
    );
  }

  wingMirror(mesh, 'van', s);
  // Door cards, pull pocket and glass switches.
  box(s * 0.82, 0.792, 0.81, 0.059, 0.551, 0.936, graphite);
  box(s * 0.787, 0.986, 0.82, 0.039, 0.14, 0.87, black);
  box(s * 0.767, 1.023, 0.989, 0.026, 0.061, 0.204, ink);
  box(s * 0.748, 1.028, 0.973, 0.014, 0.018, 0.139, alloy, 0.112);
  box(s * 0.778, 0.859, 0.821, 0.097, 0.078, 0.699, black);
  for (let i = 0; i < (s > 0 ? 3 : 1); i++) box(s * 0.761, 0.907, 0.994 - 0.039 * i, 0.039, 0.019, 0.024, steel);
  box(s * 0.781, 0.627, 0.765, 0.056, 0.113, 0.627, ink);
  box(s * 0.75, 0.599, 0.765, 0.031, 0.067, 0.627, black);
  pen.joint = 0;
}
const capRows = [0, 0.222, 0.444, 0.62, 0.761, 0.859, 0.904, 0.934, 0.961, 0.983, 1];
const capHeight = (u) => 2.241 - 0.041 * u * u - 0.149 * u ** 17;
function cap(s, u, z) {
  const [x] = side(1, z, roof);
  return [s * x * u, capHeight(u), z];
}
// Where a rolled roof edge converges to a point, use a fan instead
// of a stack of coincident vertices and zero-area triangles.
function joinCrown(mesh, us, ts, at, color, flip = false) {
  mesh.patch(us.slice(0, -1), ts, at, color, flip);
  const g = mesh.stream(),
    tip = g.j.length,
    start = tip - ts.length;
  // The fixed quarter pane ends halfway up the pillar, not at the roof.
  const p = at(us.at(-1), ts[0]);
  g.p.push(...p);
  g.n.push(...g.n.slice(start * 3, start * 3 + 3));
  g.c.push(...g.c.slice(-3));
  g.j.push(mesh.pen.joint);
  for (let i = start; i < tip - 1; i++) g.indices.push(i, flip ? i + 1 : tip, flip ? tip : i + 1);
}
function top(mesh, s) {
  const { pen, patch, steps } = mesh;
  pen.bucket = 'paint';
  const row = [tail, -2.31, -2.1, -1.8, -1.38, -0.93, -0.47, 0, 0.38, 0.649, 0.814, topZ];
  patch(row, capRows, (z, u) => cap(s, u, z), paint, s < 0);
  // The rounded brow ends above the windshield, not in a flat visor.
  joinCrown(
    mesh,
    capRows,
    [0, 0.28, 0.61, 1],
    (u, t) => {
      const p = pt(cap(s, u, topZ), screen(s, u, 1), t);
      p[1] += 0.025 * Math.sin(t * Math.PI) * (1 - u ** 4);
      p[2] += 0.045 * Math.sin(t * Math.PI) * (1 - u ** 4);
      return p;
    },
    paint,
    s > 0
  );
  for (const u of [0.121, 0.341, 0.562, 0.768]) {
    patch(
      [0, 0.035, 0.971, 1],
      [
        [-0.039, 0],
        [-0.024, 0.006],
        [0.024, 0.006],
        [0.039, 0],
      ],
      (t, [v, d]) => {
        const p = cap(s, u + v, mix(-2.266, 0.719, t));
        p[1] += t === 0 || t === 1 ? 0.001 : d + 0.001;
        return p;
      },
      paint,
      s < 0
    );
  }
  pen.bucket = 'details';
  patch(
    row,
    [0.863, 0.881],
    (z, u) => {
      const p = cap(s, u, z);
      p[1] += 0.003;
      return p;
    },
    black
  );
  // Fixed top rail above the doors.
  patch(row, [0, 1], (z, t) => pt(side(s, z, roof), [s * 0.74, 2.093, z], t), ink);
}

// Horizontal stations wrap the bumper and the lamp lenses back to the
// wing. The trim samples the very same surface as the painted part.
const noseDepth = curve([
  [0.222, 2.508, 0.66],
  [0.29, 2.611],
  [0.338, 2.645],
  [0.475, 2.673, 0],
  [0.606, 2.664],
  [0.681, 2.663],
  [0.753, 2.666],
  [0.942, 2.634],
  [lip, 2.571, -2.47],
  [1.091, 2.434],
]);
// Use the fender's actual section at the return above each lamp.
const faceRows = [
  0.222, 0.259, 0.29, 0.338, 0.383, 0.44, 0.475, 0.509, 0.581, 0.606, 0.652, 0.681, 0.753, archTop,
  ...lower.slice().reverse().map((h) => mix(archTop, lip, (h - archTop) / (sill - archTop))),
];
const spread = (u) => 1.1 * u - 0.1 * u ** 11;
const wingRow = (y) => Math.max(0, (y - archTop) / (lip - archTop));
const wing = (s, u, y, d = 0) => {
  const z = mix(noseDepth(y) - 0.086 * u ** 2, nose, u ** 11);
  // Reuse the side section at the corner without pulling the entire
  // headlight and the outer hood up to the original window sill.
  const t = wingRow(y),
    h = y + (sill - lip) * t,
    edge = y + (sill - lip - cornerDrop) * t * u ** 4;
  return [s * spread(u) * width(nose, h), edge, z + d];
};
function bow(mesh, loft, s) {
  const { pen, box, steps, patch } = mesh;
  pen.bucket = 'paint';
  const fascia = (u, y) => wing(s, u, y);
  loft(
    us,
    faceRows.slice(8),
    fascia,
    paint,
    s < 0,
    // Continue the fender's tangent around the outside of the lamp.
    (u, y) =>
      u === 1 ? delta((z) => side(s, z, y + (sill - lip) * wingRow(y)), nose).reverse() : delta((v) => fascia(v, y), u),
    (u, y) => delta((h) => fascia(u, h), y)
  );
  const hood = (u, t) => {
    const a = screen(s, u, 0),
      b = wing(s, u, lip),
      z = mix(a[2], b[2], t),
      x = mix(u, spread(u), t) * width(mix(cowl, nose, t), sill),
      crown = 0.068 - 0.012 * u * u;
    return [s * x, mix(a[1], b[1], t) + t * (1 - t) * crown, z];
  };
  const hoodRows = steps(hoodSteps);
  loft(
    us,
    hoodRows,
    hood,
    paint,
    s > 0,
    (u, t) => delta((v) => hood(v, t), u),
    (u, t) => delta((v) => hood(u, v), t)
  );
  pen.bucket = 'details';
  const seam = (u, t) => {
    const p = hood(u, t);
    p[1] += 0.003;
    return p;
  };
  patch([0.783, 0.789], hoodRows, seam, ink);
  patch(us, [0, 0.043], seam, black);
  patch(us, faceRows.slice(0, 9), (u, y) => wing(s, u, y), black, s < 0);
  const span = (a, b, n = 8) => steps(n, a, b);
  const trim = (us, ys, d, c) => patch(us, ys, (u, y) => wing(s, u, y, d), c);
  // Chamfered black grille, bright eyebrows and recessed hexagonal cells.
  const grille = (u, t, d) => {
    const y = mix(0.643, 0.97, t) + 0.01 * u * u;
    const x = u * (0.398 + 0.094 * t - 0.024 * (2 * t - 1) ** 8);
    return wing(s, x, y, d);
  };
  for (const [x, a, b, d, c] of [
    [1, 0, 1, 0.007, graphite],
    [0.968, 0.027, 0.98, 0.013, ink],
  ]) {
    patch(span(0, x, 9), steps(7, a, b), (u, t) => grille(u, t, d), c);
  }
  for (let row = 0; row < 4; row++)
    for (let j = 0; j < 6; j++) {
      const t = 0.134 + 0.229 * row,
        u = 0.074 + 0.151 * j + 0.045 * (row % 2);
      patch(steps(6, 0, Math.PI * 2), [0.8, 1], (a, r) => grille(u + 0.078 * r * Math.cos(a), t + 0.116 * r * Math.sin(a), 0.019), graphite);
    }
  for (const t of [0.301, 0.697]) patch(span(0, 0.979, 5), [t - 0.023, t + 0.023], (u, v) => grille(u, v, 0.024), iron);
  patch(span(0, 0.996), [0.493, 0.544], (u, t) => grille(u, t, 0.025), steel);
  // Two projector chambers under a swept daytime-running-light strip.
  const lens = (u, t, d) =>
    wing(s, 0.515 + 0.425 * u - 0.049 * (1 - t), 0.766 + 0.048 * u * u + t * (0.19 - 0.058 * u * u), d);
  const band = (a, b, y, h, d, c, n = 8) => patch(steps(n, a, b), [y, h], (u, t) => lens(u, t, d), c);
  band(0, 1, 0, 1, 0.012, graphite);
  band(0.015, 0.978, 0.032, 0.955, 0.018, ink);
  band(0.04, 0.965, 0.797, 0.908, 0.027, lamp);
  band(0.04, 0.097, 0.129, 0.801, 0.027, lamp, 2);
  band(0.04, 0.674, 0.087, 0.163, 0.025, lamp, 7);
  band(0.849, 0.923, 0.199, 0.775, 0.028, amber, 3);
  for (const u of [0.251, 0.564]) {
    band(u - 0.134, u + 0.125, 0.228, 0.727, 0.024, iron, 4);
    band(u - 0.111, u + 0.102, 0.25, 0.71, 0.03, glass, 4);
    band(u - 0.081, u + 0.066, 0.311, 0.633, 0.034, lamp, 4);
    band(u - 0.057, u + 0.047, 0.457, 0.633, 0.037, silver, 4);
  }
  trim(span(0, 0.506, 5), [0.303, 0.338, 0.456, 0.528], 0.006, ink);
  for (const y of [0.33, 0.381, 0.428, 0.478]) trim(span(0, 0.496, 4), [y, y + 0.013], 0.012, graphite);
  trim(span(0.548, 0.798), [0.333, 0.398, 0.51, 0.538], 0.009, ink);
  trim(span(0.597, 0.754, 4), [0.398, 0.447, 0.469], 0.014, iron);
  trim(span(0.623, 0.724, 3), [0.42, 0.447], 0.018, lamp);
  trim(span(0, 0.751), [0.259, 0.285, 0.31], 0.014, iron);
  box(0.112 * s, 0.551, 2.679, 0.221, 0.104, 0.018, black);
  box(0.102 * s, 0.551, 2.69, 0.211, 0.074, 0.004, steel);
}

// Rear body aperture. The lamps, bumper and roof header are fixed;
// hinge straps, wipers and all the inner trim belong to the two leaves.
const doorX = 0.773,
  gateZ = -2.614,
  baseY = 0.527,
  headY = 2.035;
const gate = (s, x, y, d = 0) => [s * x, y, gateZ + 0.023 * (x / doorX) ** 2 + 0.018 * ease((y - 1.72) / 0.329) - d];
const rearCols = [0, 0.096, 0.227, 0.362, 0.483, 0.644, 0.749, 0.848, 0.913, 0.961, 1];
const corner = (s, u, y, d = 0) => {
  const p = gate(1, doorX, y);
  return [s * mix(doorX, width(tail, y), Math.sin((Math.PI * u) / 2)), y, mix(p[2], tail, 1 - Math.cos((u * Math.PI) / 2)) - d];
};
function stern(mesh, s) {
  const { pen, steps, patch, box, bar } = mesh;
  const ys = [
    0.222,
    0.303,
    0.351,
    0.397,
    0.469,
    0.499,
    baseY,
    0.579,
    0.65,
    0.713,
    0.816,
    1.04,
    sill,
    1.221,
    1.433,
    1.663,
    1.856,
    1.947,
    headY,
    roof,
  ];
  pen.joint = 0;
  pen.bucket = 'paint';
  patch(rearCols, ys.slice(6), (u, y) => corner(s, u, y), paint, s > 0);
  // Folded jambs, over-door header and high stop light.
  pen.bucket = 'details';
  patch([0, 1], [baseY, 1.119, 1.584, headY], (t, y) => pt(gate(s, doorX, y), [s * 0.792, y, tail], t), black);
  patch([0, doorX], [0, 1], (x, t) => pt(gate(s, x, headY), [s * x, headY, tail], t), graphite);
  pen.bucket = 'paint';
  patch(steps(10, 0, doorX), [headY, roof], (x, y) => gate(s, x, y), paint, s > 0);
  const topEdge = (u) => (u < 0.8 ? gate(s, (doorX * u) / 0.8, roof) : corner(s, (u - 0.8) * 5, roof));
  joinCrown(
    mesh,
    [0, 0.2, 0.4, 0.6, 0.72, 0.8, 0.846, 0.9, 0.94, 0.976, 1],
    [0, 0.22, 0.57, 0.86, 1],
    (u, t) => {
      const p = pt(topEdge(u), cap(s, u, tail), t);
      p[1] += 0.044 * Math.sin(Math.PI * t) * (1 - u ** 7);
      p[2] -= 0.076 * Math.sin(Math.PI * t) * (1 - u ** 7);
      return p;
    },
    paint,
    s > 0
  );
  pen.bucket = 'details';
  box(s * 0.111, 2.102, -2.611, 0.223, 0.052, 0.037, black);
  box(s * 0.107, 2.103, -2.634, 0.211, 0.029, 0.013, stop);
  // Protective step bumper and plate well.
  const bumper = (u, y, d = 0) => {
    const p = u < 0.8 ? gate(s, (u * doorX) / 0.8, y) : corner(s, (u - 0.8) * 5, y);
    p[2] -= (0.062 - 0.051 * ease((0.337 - y) / 0.089)) * (1 - ease((u - 0.661) / 0.339)) + d;
    return p;
  };
  patch([0, 0.191, 0.294, 0.491, 0.69, 0.747, 0.8, 0.846, 0.903, 0.952, 0.99, 1], ys.slice(0, 7), (u, y) => bumper(u, y), black, s > 0);
  patch(steps(8, 0, 0.756), [0, 1], (u, t) => pt(bumper(u, baseY), [s * u, 0.522, -2.431], t), graphite);
  for (let i = 1; i <= 11; i++) patch([-0.008, 0.008], [-0.034, 0.034], (x, z) => [s * (i * 0.058 + x), 0.532, -2.634 + z], iron);
  patch(steps(8, 0.58, 0.758), [0.311, 0.364], (u, y) => bumper(u, y, 0.004), ink);
  patch(steps(8, 0.608, 0.734), [0.326, 0.355], (u, y) => bumper(u, y, 0.009), stop);
  // Fixed vertical lamps, with an outer blade continuing around the corner.
  const strip = (a, b, l, h, d, c) => patch(steps(4, a, b), steps(h - l > 0.58 ? 3 : 1, l, h), (u, v) => corner(s, u, v, d), c);
  strip(0.037, 0.759, 0.61, 1.744, 0.009, ink);
  strip(0.095, 0.684, 0.651, 1.718, 0.015, 0x581620);
  strip(0.166, 0.579, 0.71, 1.654, 0.02, 0x281521);
  strip(0.451, 0.603, 0.733, 1.674, 0.025, stop);
  for (const [y, h] of [
    [0.698, 0.052],
    [0.811, 0.071],
    [1.277, 0.074],
    [1.43, 0.074],
    [1.583, 0.095],
  ])
    strip(0.144, 0.473, y, y + h, 0.027, stop);
  strip(0.139, 0.473, 0.981, 1.162, 0.028, alloy);
  strip(0.178, 0.437, 1.066, 1.114, 0.032, silver);
  // Twin doors, seam, inward returns and formed lower panels.
  pen.joint = s > 0 ? 3 : 4;
  const xs = [0.006, 0.027, 0.064, 0.084, 0.108, 0.133, 0.195, 0.325, 0.48, 0.592, 0.642, 0.669, 0.702, 0.725, 0.754, 0.771];
  const low = [0.535, 0.567, 0.599, 0.629, 0.686, 0.776, 0.955, 1.029, 1.072, 1.112, 1.143, 1.194];
  pen.bucket = 'paint';
  patch(
    xs,
    low,
    (x, y) => {
      const a = Math.max(Math.abs(x - 0.389) - 0.234, 0),
        b = Math.max(Math.abs(y - 0.837) - 0.145, 0);
      return gate(s, x, y, 0.009 - 0.019 * ease((0.091 - Math.hypot(a, b)) / 0.067));
    },
    paint,
    s > 0
  );
  patch(xs, [1.194, 1.207], (x, y) => gate(s, x, y, 0.009), paint, s > 0);
  patch(xs, [1.925, 1.954, 1.99, 2.031], (x, y) => gate(s, x, y, 0.009), paint, s > 0);
  for (const [a, b] of [
    [0.006, 0.078],
    [0.708, 0.771],
  ])
    patch([a, b], [1.207, 1.478, 1.72, 1.878, 1.925], (x, y) => gate(s, x, y, 0.009), paint, s > 0);
  pen.bucket = 'details';
  patch([0.01, 0.77], [0.542, 1.194], (x, y) => gate(s, x, y, -0.049), graphite);
  for (const x of [0.006, 0.771]) patch([0.535, 1.194, 1.715, 1.91, 2.031], [-0.049, 0.009], (y, d) => gate(s, x, y, d), black);
  for (const y of [0.535, 1.194, 1.932, 2.031]) patch([0.006, 0.197, 0.478, 0.771], [-0.049, 0.009], (x, d) => gate(s, x, y, d), black);
  patch([0, 0.007], [0.533, 1.186, 1.707, 1.9, 2.03], (x, y) => gate(s, x, y, 0.013), black);
  for (const y of [0.777, 1.864]) {
    const z = gate(s, 0.737, y)[2];
    box(s * 0.733, y, z - 0.022, 0.109, 0.068, 0.041, black);
    box(s * 0.784, y, z - 0.047, 0.033, 0.106, 0.041, graphite);
    box(s * 0.711, y, z - 0.047, 0.066, 0.019, 0.009, iron);
  }
  // Inset smoked cargo glazing and a heated lower band.
  const pane = (u, t, d = 0) => {
    const round = 0.035 * (2 * t - 1) ** 10;
    return gate(s, mix(0.069 + round, 0.719 - round, u), mix(1.198, 1.933, t), 0.012 + d);
  };
  // A rectangular seal beneath the radiused edge.
  for (const [a, b] of [
    [0.064, 0.128],
    [0.667, 0.73],
  ])
    patch([a, b], [1.195, 1.61, 1.72, 1.878, 1.937], (x, y) => gate(s, x, y, 0.011), black);
  pen.bucket = 'glass';
  patch(steps(6), steps(8), pane, privacy, s > 0);
  pen.bucket = 'details';
  for (const [a, b] of [
    [0, 0.047],
    [0.95, 1],
  ]) {
    patch([a, b], steps(10), (u, t) => pane(u, t, 0.003), ink);
    patch(steps(8), [a, b], (u, t) => pane(u, t, 0.003), ink);
  }
  for (let i = 0; i < 6; i++) patch(steps(3, 0.087, 0.904), [0, 0.002], (u, t) => pane(u, 0.214 + i * 0.102 + t, 0.003), iron);
  bar(pane(0.243, 0.031, 0.018), pane(0.597, 0.098, 0.02), 0.009, black, 6);
  patch(steps(6, 0.175, 0.918), [0.093, 0.109], (u, t) => pane(u, t, 0.019), black);
  if (s < 0) {
    box(-0.136, 1.083, -2.633, 0.216, 0.081, 0.031, black);
    box(-0.131, 1.092, -2.651, 0.167, 0.026, 0.009, iron);
    box(-0.261, 1.083, -2.637, 0.022, 0.022, 0.014, alloy);
  }
  pen.joint = 0;
}

function cargo({ pen, box, patch, bar, steps }) {
  pen.bucket = 'details';
  pen.joint = 0;
  const deck = 0.536;
  box(0, 0.312, -0.146, 1.157, 0.168, 4.792, ink);
  box(0, 0.661, 2.224, 1.112, 0.533, 0.676, black);
  // Wood anti-slip deck with alloy edge guards. Cut the floor away
  // at both wheel tubs; the rows of tie-downs leave the centre clear.
  box(0, deck - 0.064, -1.095, 1.249, 0.128, 2.822, 0x806952);
  for (const z of [-2.248, -0.412]) for (const s of sides) box(0.728 * s, deck - 0.051, z, 0.207, 0.102, z < -1 ? 0.508 : 1.396, 0x806952);
  for (let i = -6; i <= 6; i++) patch([-0.003, 0.003], [-2.49, 0.274], (u, z) => [i * 0.096 + u, deck + 0.001, z], 0x514338);
  box(0, 0.526, -2.51, 1.545, 0.029, 0.059, steel);
  for (const s of sides) {
    patch(
      [
        [-0.399, 0.529],
        [-0.34, 0.685],
        [-0.236, 0.786],
        [-0.133, 0.821],
        [0.141, 0.821],
        [0.237, 0.788],
        [0.34, 0.684],
        [0.402, 0.529],
      ],
      [
        [0.84, 0],
        [0.649, 0],
        [0.603, 0.117],
        [0.582, 1],
      ],
      ([z, y], [x, t]) => [x * s, mix(y, 0.523, t), rear + z * (1 + 0.044 * t)],
      graphite
    );
    for (const z of [-2.284, -0.961, -0.058]) {
      box(0.566 * s, 0.54, z, 0.073, 0.009, 0.092, black);
      patch([0.548, 0.59], [-0.006, 0.006], (x, t) => [s * x, 0.548, z + t], alloy);
    }
    for (const z of [-2.395, rail + 0.037]) box(s * 0.763, 1.271, z, 0.068, 1.514, 0.068, graphite);
    box(s * 0.725, 1.319, rail, 0.033, 0.366, 0.036, amber);
    for (const y of [1.147, 1.496]) bar([s * 0.729, y, rail], [s * 0.8, y, rail], 0.016, graphite, 6);
  }
  box(0, 2.103, -0.854, 1.48, 0.046, 3.296, iron);
  for (const z of [-2.243, -1.706, -1.162, -0.625, -0.076]) {
    box(0, 2.069, z, 1.49, 0.042, 0.066, graphite);
    for (const s of sides) box(0.482 * s, 2.04, z, 0.208, 0.019, 0.068, silver);
  }
  // A steel load partition with a high mesh window into the cab.
  box(0, 0.898, 0.315, 1.677, 0.738, 0.074, graphite);
  for (const s of sides) box(s * 0.594, 1.656, 0.315, 0.379, 0.808, 0.073, graphite);
  box(0, 1.963, 0.315, 0.829, 0.193, 0.071, graphite);
  for (const s of sides) box(0.804 * s, 1.192, 0.294, 0.047, 1.496, 0.111, black);
  for (let i = -6; i <= 6; i++) box(i * 0.063, 1.564, 0.318, 0.009, 0.614, 0.018, iron);
  for (const y of [1.415, 1.578, 1.741]) box(0, y, 0.307, 0.83, 0.01, 0.012, iron);
  for (let i = -4; i <= 4; i++) box(i * 0.173, 0.911, 0.272, 0.093, 0.632, 0.029, iron);
}
function wheel({ pen, steps, patch, panel }) {
  pen.bucket = 'wheel';
  pen.joint = 0;
  const ring = steps(24, 0, Math.PI * 2);
  for (const s of sides) {
    const p = (r, t, x) => [s * x, r * Math.cos(t), r * Math.sin(t)];
    const band = (rows, c) => patch(rows, c === steel || c === ink ? steps(12, 0, Math.PI * 2) : ring, ([x, r], a) => p(r, a, x), c, s > 0);
    band(
      [
        [0, R],
        [0.082, R],
        [0.109, R - 0.021],
        [0.116, 0.282],
        [0.107, 0.224],
      ],
      rubber
    );
    band(
      [
        [0.106, 0.229],
        [0.119, 0.216],
        [0.119, 0.201],
      ],
      alloy
    );
    if (s < 0) {
      // Inboard bead, uninterrupted barrel and back of the hub, no second face.
      band([[0.119, 0.201], [0.098, 0.192], [-0.094, 0.184]], 0x30353d);
      band([[-0.094, 0.184], [-0.074, 0.012]], 0x464b54);
      continue;
    }
    band(
      [
        [0.119, 0.201],
        [0.094, 0.184],
        [0.075, 0.077],
      ],
      ink
    );
    band(
      [
        [0.119, 0.148],
        [0.125, 0.103],
        [0.123, 0.045],
      ],
      steel
    );
    const quad = (a, b, c, d, col) => (s > 0 ? panel(a, b, c, d, col) : panel(a, d, c, b, col));
    for (let i = 0; i < 12; i++) {
      const q = (r, v, x) => p(r, ring[2 * i] + v, x);
      quad(q(0.142, -0.175, 0.119), q(0.205, -0.125, 0.114), q(0.205, 0.123, 0.114), q(0.142, 0.174, 0.119), alloy);
      quad(q(0.132, -0.143, 0.121), q(0.189, -0.09, 0.118), q(0.189, 0.043, 0.118), q(0.132, 0.033, 0.121), steel);
      if (i % 2) quad(q(0.069, -0.125, 0.128), q(0.089, -0.091, 0.128), q(0.089, 0.091, 0.128), q(0.069, 0.125, 0.128), black);
      quad(q(0.302, 0.02, 0.118), q(0.343, 0.037, 0.112), q(0.343, 0.272, 0.112), q(0.302, 0.148, 0.118), 0x292e32);
    }
    for (const [r, x, c] of [
      [0.057, 0.131, black],
      [0.029, 0.132, alloy],
    ])
      for (let i = 0; i < 24; i += 4) quad(p(0, 0, x), p(r, ring[i], x), p(r, ring[i + 2], x), p(r, ring[i + 4], x), c);
  }
}
// One opaque distant draw. Keep the crown, tall cab glass and paired
// rear panes identifiable without sending the load bay or interior.
function distant(mesh) {
  const { pen, patch, steps, panel } = mesh;
  pen.bucket = 'far';
  for (const s of sides) {
    pen.joint = 0;
    patch([tail, -1.62, slider, post, 1, 1.71, nose], [0.222, 0.576, 1.053, sill], (z, y) => side(s, z, y), paint, s < 0);
    patch([tail, -1, post], [sill, 1.796, roof], (z, y) => side(s, z, y), paint, s > 0);
    patch([tail, 0, topZ], [0, 0.847, 1], (z, u) => cap(s, u, z), paint, s < 0);
    patch([0, 0.5, 0.87, 1], [0, 1], (u, t) => pt(screen(s, u, 0), wing(s, u, 1.009), t), paint, s > 0);
    joinCrown(mesh, [0, 0.84, 1], [0, 1], (u, t) => pt(screen(s, u, 1), cap(s, u, topZ), t), paint);
    patch([0, 0.384, 0.712, 0.898, 1], [0.222, 0.59, 0.951, 1.009], (u, y) => wing(s, u, y), paint, s < 0);
    patch([0, 0.6, 1], [0.222, 1.048, 1.925, roof], (u, y) => gate(s, u * doorX, y), paint, s > 0);
    patch([0, 0.57, 1], [0.222, 0.726, 1.702, roof], (u, y) => corner(s, u, y), paint, s > 0);
    joinCrown(
      mesh,
      [0, 0.8, 1],
      [0, 1],
      (u, t) => pt(u === 1 ? corner(s, 1, roof) : gate(s, (doorX * u) / 0.8, roof), cap(s, u, tail), t),
      paint
    );
    pen.joint = 1;
    patch([0, 0.45, 0.88, 1], [0, 0.54, 1], (u, t) => screen(s, u, t), glass);
    patch([0, 0.48, 1], [0, 0.5, 1], (u, t) => side(s, mix(post, rake(t), u), mix(sill, roof, t)), glass);
    patch([0.063, 0.723], [1.215, 1.92], (x, y) => gate(s, x, y, 0.016), privacy);
    patch([0, 0.57, 0.908], [0.59, 0.787, 0.938], (u, y) => corner(s, u, y, 0.035), stop);
    patch([0, 0.448, 0.732], [0.308, 0.509], (u, y) => gate(s, u, y, 0.069), black);
    patch([0, 0.427], [0.648, 0.951], (u, y) => wing(s, u, y, 0.025), ink);
    patch([0, 0.479, 0.729], [0.301, 0.563], (u, y) => wing(s, u, y, 0.017), black);
    patch([0.508, 0.753, 0.92], [0.808, 0.923], (u, y) => wing(s, u, y, 0.036), lamp);
    patch([tail, slider, post, front, nose], [0.416, 0.504], (z, y) => side(s, z, y, 0.03), black);
    const angles = steps(10, 0, Math.PI * 2);
    for (const z of axles) {
      const p = (r, t, x = 0.959) => [s * x, R + r * Math.cos(t), z + r * Math.sin(t)];
      patch([0.716, 0.957], angles, (x, t) => p(R, t, x), black);
      patch([0.198, R], angles, p, rubber);
      for (let i = 0; i < 10; i += 2) panel(p(0, 0), p(0.198, angles[i]), p(0.198, angles[i + 1]), p(0.198, angles[i + 2]), alloy);
    }
  }
  pen.joint = 0;
}
export function buildCourier() {
  const mesh = createCarMesh(),
    loft = tooling(mesh);
  for (const s of sides) {
    flank(mesh, loft, s);
    panels(mesh, loft, s);
    greenhouse(mesh, loft, s);
    top(mesh, s);
    bow(mesh, loft, s);
    stern(mesh, s);
  }
  cargo(mesh);
  badge(mesh, { front: [0.809, 2.686], plate: [0.416, -2.664] });
  const cabin = courierCabin(mesh, hinge, gateZ);
  wheel(mesh);
  distant(mesh);
  const lamps = { front: sides.map((s) => wing(s, 0.667, 0.866, 0.025)), rear: sides.map((s) => corner(s, 0.332, 1.321, 0.026)) };
  const { W, H, L } = VEHICLE_KINDS[3];
  return finishCoach(mesh, { type: 'van', label: 'Courier', model: 'Courier', axles, track, radius: R, size: [W, H, L], lamps, cabin });
}
