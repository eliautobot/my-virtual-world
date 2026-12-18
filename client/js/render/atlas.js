// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Atlas. Four independent doors on the stock SUV rig. Metres, +Z forward.
// An upright nose, long black canopy, undercut doors and flush tailgate.
import { wingMirror } from './wing-mirrors.js';
import { createCarMesh } from './car-mesh.js';
import { curve, delta, ease, mix, pt, range, wave, tooling, panelTrim, badge, finishCoach } from './coachwork.js';
import { atlasCabin } from './atlas-cabin.js';

const paint = 0xffffff,
  glass = 0x243448,
  smoke = 0x162330,
  black = 0x11151b,
  ink = 0x080b0f,
  rubber = 0x191c21,
  graphite = 0x2d333a,
  grey = 0x474e57,
  alloy = 0x858e97,
  silver = 0xc2cbd3,
  lamp = 0xc8d4d5,
  stop = 0x8b3034;
const sides = [-1, 1],
  axles = [1.498, -1.385],
  R = 0.394,
  archR = 0.468;
const hinge = 0.962,
  split = -0.237,
  rearEdge = -1.353;
const joint = (s, row) => 1 + (s < 0 ? 1 : 0) + 2 * row;
const edgeZ = [-2.157, 2.021],
  endZ = (d) => edgeZ[d > 0 ? 1 : 0];

// One set of physical stations for the roof cap, windscreens and door headers.
// Side panes are sampled at a given height so the two moving leaves can meet
// across a B-post without introducing a change of reflection.
const sill = curve([
  [-2.197, 1.178],
  [-2.138, 1.182, -0.032],
  [-1.811, 1.181],
  [-1.24, 1.164],
  [-0.73, 1.136],
  [-0.24, 1.111],
  [0.38, 1.083],
  [0.984, 1.066],
  [1.493, 1.053],
  [1.865, 1.032],
  [2.021, 1.017, -0.117],
]);
const crown = curve([
  [-2.42, 1.017],
  [-2.294, 1.205, 1.527],
  [-2.165, 1.391],
  [-2.004, 1.582],
  [-1.938, 1.643],
  [-1.86, 1.68],
  [-1.665, 1.705],
  [-1.166, 1.725],
  [-0.49, 1.736, 0],
  [-0.094, 1.732],
  [0.165, 1.708],
  [0.275, 1.672],
  [0.464, 1.579],
  [0.945, 1.28],
  [1.237, 1.105],
  [1.38, 1.062],
]);
const rake = curve([
  [-2.138, -0.156],
  [-2, -0.108],
  [-1.842, -0.061],
  [-1.638, -0.016],
  [-0.74, 0],
  [0.031, 0.037],
  [0.207, 0.08],
  [0.601, 0.176],
  [0.984, 0.253],
]);
const rail = curve([
  [-2.138, 0.735],
  [-1.978, 0.696],
  [-1.845, 0.671],
  [-1.454, 0.664],
  [-0.74, 0.661],
  [0.13, 0.665],
  [0.661, 0.71],
  [0.984, 0.747],
]);
const header = curve([
  [-2.138, 1.182],
  [-1.995, 1.389],
  [-1.851, 1.558],
  [-1.709, 1.591],
  [-1.218, 1.62],
  [-0.516, 1.636, 0],
  [-0.203, 1.633],
  [0.057, 1.618],
  [0.212, 1.576],
  [0.502, 1.399],
  [0.783, 1.194],
  [0.916, 1.092],
  [0.984, 1.066],
]);
const glassX = (y, z) => 0.823 - 0.153 * (y - 1.09) - 0.119 * (y - 1.09) ** 2 - 0.004 * z - 0.006 * z * z;
// The backlight has a single shallow bow between the liftgate and
// spoiler. Do not carry the much tighter roll of the roof onto the glass.
const roof = (z, u, s, backlight = z <= -1.866) => {
  const x = rail(z) * u,
    w = z + rake(z) * (1 - u * u);
  if (backlight) {
    const foot = -2.294 + 0.156 * u * u,
      top = -1.927 + 0.061 * u * u;
    const t = (w - foot) / (top - foot);
    const h = crown(top) - (0.086 + 0.01 * 1.866 ** 2) * (u * rail(-1.866)) ** 2;
    return [s * x, mix(1.205 + 0.087 * u * u, h, t) + 0.044 * t * (1 - t), w];
  }
  // Set the height of the lower glass independently of its plan-view
  // bow. Lower the whole foot slightly for a clear view over the hood.
  const skirt = ease((z - 0.21) / (0.984 - 0.21)),
    foot = skirt * (1 - u * u);
  return [s * x, crown(w - 0.187 * foot) - 0.035 * skirt - x * x * (0.086 + 0.01 * z * z), w - 0.112 * foot];
};
const shoulder = (z, u, s) => {
  const a = roof(z, 1, s),
    b = header(z),
    t = (u * Math.PI) / 2;
  return [s * mix(rail(z), glassX(b, z), Math.sin(t)), mix(b, a[1], Math.cos(t)), z];
};
const widths = [0, 0.131, 0.258, 0.386, 0.516, 0.644, 0.756, 0.861, 0.951, 1];
const roll = [0, 0.39, 0.72, 1];
const stations = [
  -2.138,
  -2.091,
  -2.048,
  -2.004,
  -1.958,
  -1.912,
  -1.866,
  -1.833,
  -1.805,
  -1.742,
  -1.648,
  -1.516,
  rearEdge,
  -1.194,
  -1.012,
  -0.794,
  -0.619,
  -0.426,
  split,
  -0.122,
  -0.008,
  0.083,
  0.155,
  0.21,
  0.273,
  0.359,
  0.493,
  0.637,
  0.753,
  0.832,
  0.891,
  0.916,
  hinge,
  0.984,
];
const span = (a, b) => stations.filter((z) => z >= a && z <= b);

// The wheel and shoulder stations coincide with a row in the bumper
// sections. The cut line at the rear is an offset of the actual arch.
const width = (z) => 0.91 + 0.04 * wave(z - axles[0], 0.564) + 0.045 * wave(z - axles[1], 0.554) - 0.008 * wave(z + 2.183, 0.32);
const waist = (z) => sill(z) - 0.052;
const arc = [0, 0.177, 0.357, 0.544, 0.742, 0.946, 1.141, 1.355, Math.PI / 2];
const down = [...arc.map((a) => R + archR * Math.cos(a)), 0.337, 0.293, 0.27, 0.241, 0.216];
const spread = [...arc.map((a) => archR * Math.sin(a)), ...Array(5).fill(archR)];
const first = 6,
  levels = range(first + down.length),
  bottom = levels.length - 1;
function section(s, z, i) {
  const w = width(z);
  if (i < first) {
    const h = sill(z),
      gx = glassX(h, z);
    const x = [gx, mix(gx, w, 0.55), w - 0.013, w - 0.001, w - 0.004, w - 0.007][i];
    return [s * x, h - [0, 0.004, 0.021, 0.042, 0.054, 0.083][i], z];
  }
  const y = down[i - first];
  const pressure = ease((z + 1.044) / 0.5) * ease((1.166 - z) / 0.588);
  const channel = wave(y - 0.449 + 0.041 * z, 0.101);
  const flare = wave(z - axles[0], 0.71) + wave(z - axles[1], 0.712);
  let x = w - 0.011 + 0.013 * wave(y - 0.776, 0.233) + 0.005 * wave(y - 0.582, 0.122) * flare - 0.044 * channel * pressure;
  if (y <= 0.394) x -= 0.015 * ease((0.394 - y) / 0.094) + 0.05 * ease((0.289 - y) / 0.074);
  return [s * x, y, z];
}
const arch = (i) => (i < first ? 0 : spread[i - first]);
const aft = (i) =>
  i < first ? [rearEdge, -1.342, -1.303, -1.278, -1.257, -1.22][i] : axles[1] + Math.sqrt(0.544 ** 2 - Math.max(0, down[i - first] - R) ** 2);
const middle = (i) => split + 0.019 * Math.sin(i * 0.238);
const forward = (i) => hinge + 0.038 * Math.sin(i * 0.172);

function flank(mesh, loft, s) {
  const { pen, box, steps, patch } = mesh;
  const [front, rear] = axles;
  const pieces = [
    [() => edgeZ[0], (i) => rear - arch(i), 5, 0],
    [(i) => rear + arch(i), aft, 1, 0],
    [aft, middle, 7, joint(s, 1)],
    [middle, forward, 9, joint(s, 0)],
    [forward, (i) => front - arch(i), 2, 0],
    [(i) => front + arch(i), () => edgeZ[1], 4, 0],
  ];
  for (const [from, to, count, id] of pieces) {
    const z = (t, i) => mix(from(i), to(i), t);
    pen.joint = id;
    pen.bucket = 'paint';
    loft(
      steps(count),
      levels,
      (t, i) => section(s, z(t, i), i),
      paint,
      s < 0,
      (t, i) => delta((v) => section(s, v, i), z(t, i)),
      (t, i) => [section(s, z(t, i), Math.max(0, i - 1)), section(s, z(t, i), Math.min(bottom, i + 1))]
    );
    pen.bucket = 'details';
    if (!id) continue;
    const frontDoor = id < 3;
    // Fold the skin inwards into an opaque door card. Use the same edge
    // for the jamb so the body doesn't grow a slot when the door is open.
    const fold = (edge, i, t) => {
      const [x, y, v] = section(s, edge(i), i);
      return [mix(x, 0.802 * s, t), y, v];
    };
    for (const edge of [from, to]) patch(levels, [0, 1], (i, t) => fold(edge, i, t), rubber);
    for (const i of [0, bottom]) patch(steps(6), [0, 1], (t, v) => pt(fold(from, i, v), fold(to, i, v), t), graphite);
    patch(levels, [0, 1], (i, v) => pt(fold(from, i, 1), fold(to, i, 1), v), rubber);
    // Raised two-tone panel, brushed strip, pocket, armrest and pulls.
    const len = frontDoor ? 1.014 : 0.576,
      mid = frontDoor ? 0.346 : -0.568;
    box(s * 0.79, 0.818, mid, 0.042, 0.304, len, 0xb9a58e);
    box(s * 0.77, 0.961, mid, 0.042, 0.074, len, 0x473830);
    box(s * 0.748, 0.929, mid, 0.006, 0.009, len, 0xe3b578);
    box(s * 0.782, 0.636, mid, 0.052, 0.09, len * 0.952, black);
    box(s * 0.763, 0.735, mid, 0.078, 0.064, len * 0.91, graphite);
    const latch = mid + 0.248 * len;
    box(s * 0.765, 0.859, latch, 0.021, 0.057, 0.162, ink);
    box(s * 0.752, 0.86, latch, 0.014, 0.012, 0.117, silver, 0.104);
    box(s * 0.746, 0.767, latch, 0.036, 0.009, 0.142, black);
    for (let n = 0; n < (frontDoor ? 3 : 1); n++) box(s * 0.744, 0.774, latch + 0.04 - n * 0.037, 0.018, 0.005, 0.024, alloy);
    // Flush handle above the secondary crease. The actual outer face
    // follows the convex door rather than bridging it with a rigid box.
    const handle = frontDoor ? -0.07 : -1.034;
    for (const [w, h, b, col] of [
      [0.203, 0.039, 0.001, black],
      [0.177, 0.021, 0.005, silver],
      [0.154, 0.014, 0.006, grey],
    ]) {
      patch(
        steps(6, -1, 1),
        [-1, 1],
        (u, t) => {
          const z = handle + w * 0.5 * u;
          return [s * (width(z) - 0.004 + b), waist(z) - 0.074 + h * 0.5 * t * (1 - 0.58 * u ** 6), z];
        },
        col
      );
    }
  }
  for (const line of [middle, forward, aft]) {
    pen.joint = joint(s, line === aft ? 1 : 0);
    patch(
      levels,
      [-1, 1],
      (i, t) => {
        const [x, y, z] = section(s, line(i), i);
        return [x + s * 0.002, y + 0.002, z + 0.0026 * t];
      },
      black
    );
  }
  pen.joint = 0;
  // Three-piece satin side blade in the wing. It stops short of the door.
  for (const [w, h, p, c] of [
    [0.321, 0.074, 0.005, black],
    [0.239, 0.017, 0.007, alloy],
    [0.214, 0.009, 0.008, silver],
  ]) {
    patch(
      steps(6),
      [-1, 1],
      (u, t) => {
        const z = 1.042 + u * w;
        return [s * (width(z) - 0.007 + p), sill(z) - 0.104 + 0.014 * u + h * 0.5 * t * (1 - 0.618 * u ** 3), z];
      },
      c
    );
  }
  // Painted flares, black arch extensions, inner tubs and brake calipers.
  const ring = [
    ...levels
      .slice(first)
      .reverse()
      .map((i) => [-arch(i), i]),
    ...levels.slice(first + 1).map((i) => [arch(i), i]),
  ];
  for (const z of axles) {
    const lip = ([dz, i], [offset, x]) => {
      const p = section(s, z + dz, i),
        h = p[1] - R,
        k = 1 - offset / archR;
      return [p[0] + s * x, R + (h > 0 ? k * h : h), z + dz * k];
    };
    pen.bucket = 'paint';
    patch(
      ring,
      [
        [0, 0],
        [0.007, 0.006],
        [0.014, 0.008],
      ],
      lip,
      paint,
      s < 0
    );
    pen.bucket = 'details';
    patch(
      ring,
      [
        [0.014, 0.008],
        [0.023, 0.011],
        [0.037, 0.01],
        [0.043, 0.004],
      ],
      lip,
      graphite
    );
    patch(
      ring,
      [
        [0.043, 0.004],
        [0.043, -0.272],
      ],
      lip,
      ink
    );
    patch(ring, [0, 1], (p, v) => pt(lip(p, [0.043, -0.272]), [s * 0.589, R + 0.01 * Math.cos(p[1]), z + p[0] * 0.27], v), black);
    box(s * 0.917, R + 0.021, z - 0.17, 0.016, 0.182, 0.067, 0x973c32, 0.137);
  }
  const rock = steps(8, -0.957, 1.07);
  patch(
    rock,
    [
      [0.876, 0.289],
      [0.901, 0.274],
      [0.904, 0.222],
      [0.855, 0.201],
      [0.764, 0.196],
    ],
    (z, [x, y]) => [s * x, y, z],
    graphite
  );
  patch(
    rock,
    [
      [0.905, 0.257],
      [0.906, 0.24],
    ],
    (z, [x, y]) => [s * x, y, z],
    alloy
  );
  box(0.787 * s, 0.278, 0.04, 0.118, 0.105, 1.92, rubber);
}

function greenhouse(mesh, loft, s) {
  const { pen, steps, patch, box, bar } = mesh;
  const surface = (z, u) => roof(z, u, s);
  for (const [a, b, window] of [
    [-2.138, -1.866, true],
    [-1.866, -1.516, false],
    [-1.516, -0.008, false],
    [-0.008, 0.21, false],
    [0.21, 0.984, true],
  ]) {
    const rows = span(a, b);
    pen.bucket = window ? 'glass' : 'details';
    loft(
      rows,
      widths,
      surface,
      window ? (a < 0 ? smoke : glass) : a === -1.516 ? 0x1d2836 : black,
      s < 0,
      (z, u) => delta((v) => roof(v, u, s, a === -2.138), z),
      (z, u) => delta((v) => surface(z, v), u)
    );
    pen.bucket = 'details';
    if (!window) continue;
    const seal = (z, u) => {
      const p = surface(z, u);
      p[1] += 0.002;
      p[2] += a < 0 ? -0.002 : 0.002;
      return p;
    };
    patch(rows, [a < 0 ? 0.921 : 0.958, 1], seal, ink);
    for (const [e, k] of [
      [a, 1],
      [b, -1],
    ])
      patch([e, e + k * (a < 0 ? 0.018 : 0.024)], widths, seal, ink);
  }
  // Gloss surround, contrasting pillars, fixed rear quarter with separate
  // moving rear pane. All the side panels share a single camber function.
  loft(
    stations,
    roll,
    (z, t) => shoulder(z, t, s),
    black,
    s < 0,
    (z, u) => delta((v) => shoulder(v, u, s), z),
    (z, u) => delta((v) => shoulder(z, v, s), u)
  );
  const side = (z, y, p = 0) => [s * (glassX(y, z) + p), y, z];
  const lower = (z) => sill(z) + 0.018 + 0.088 * ease((-z - 1.738) / 0.273);
  patch(
    stations,
    [0, 1],
    (z, t) => {
      const a = shoulder(z, 0, s),
        b = shoulder(z, 1, s);
      return pt([a[0] - s * 0.012, a[1] - 0.005, z], [b[0] - s * 0.026, b[1] - 0.029, z], t);
    },
    graphite
  );
  for (const [a, b, door] of [
    [-2.138, -2.004, null],
    [-2.004, rearEdge, 0],
    [rearEdge, split, joint(s, 1)],
    [split, 0.916, joint(s, 0)],
    [0.916, 0.984, null],
  ]) {
    const rows = span(a, b);
    pen.joint = door || 0;
    if (door == null) {
      patch(rows, [0, 0.5, 1], (z, t) => side(z, mix(sill(z) - 0.003, header(z), t)), black);
      continue;
    }
    patch(rows, [0, 1], (z, t) => side(z, mix(sill(z) - 0.001, lower(z), t)), black);
    const pane = (z, t) => side(z, mix(lower(z) - 0.005, header(z), t));
    pen.bucket = 'glass';
    loft(
      rows,
      steps(4),
      pane,
      a === split ? glass : smoke,
      s > 0,
      (z, t) => delta((v) => pane(v, t), z),
      (z, t) => delta((v) => pane(z, v), t)
    );
    pen.bucket = 'details';
    for (const high of [false, true]) {
      const trim = (z, t, p) => side(z, high ? header(z) - t : lower(z) + t, p);
      patch(rows, [-0.005, 0.02], (z, t) => trim(z, t, 0.003), ink);
      patch(rows, [-0.003, 0.005], (z, t) => trim(z, t, 0.005), high ? alloy : silver);
    }
    const post = (z, w, slant) => {
      patch(
        steps(6),
        [0, 1],
        (t, u) => {
          const v = z + w * u + slant * t;
          return side(v, mix(lower(v), header(v), t), 0.006);
        },
        black
      );
    };
    if (a === split) post(a, 0.056, -0.028);
    if (b === split) post(b, -0.057, -0.028);
    if (b === rearEdge) post(b, -0.068, -0.048);
    if (a === rearEdge) post(a, 0.041, -0.048);
    if (a === -2.004)
      patch(
        steps(6),
        [0, 0.5, 1],
        (t, u) => {
          const v = a + (0.047 + 0.163 * t) * u;
          return side(v, mix(lower(v) - 0.004, header(v) + 0.003, t), 0.004);
        },
        black
      );
    if (b === 0.916) post(b, -0.086, 0);
  }
  pen.joint = 0;
  // Fixed B-pillar and C-pillar seals. The rearward slant is shared by
  // both sides of the shut line; the painted roof is never a door joint.
  for (const [z, width, slant, height] of [
    [split, 0.086, -0.028, 0.236],
    [rearEdge, 0.088, -0.048, 0.985],
  ]) {
    patch(
      steps(8),
      [-0.5, 0.5],
      (t, u) => {
        const v = z + u * width + slant * t;
        return side(v, mix(height, header(v), t), -0.034 - 0.081 * (1 - t) ** 2);
      },
      graphite
    );
  }
  box(s * 0.786, 0.726, split, 0.051, 0.789, 0.081, black);
  // Long rails track the crown, with a small gap over the roof skin.
  const railSpan = span(-1.742, 0.155);
  const railPoint = (z, [dx, h]) => {
    const p = roof(z, 0.897, s),
      end = Math.min(1, (z + 1.742) / 0.168, (0.155 - z) / 0.151);
    return [p[0] + s * dx, p[1] + (h + 0.018) * ease(end) - 0.007, p[2]];
  };
  patch(
    railSpan,
    [
      [-0.02, -0.004],
      [-0.018, 0.024],
      [0.014, 0.027],
      [0.021, 0.016],
      [0.019, -0.004],
    ],
    railPoint,
    alloy
  );
  patch(
    railSpan,
    [
      [0.019, -0.004],
      [-0.02, -0.004],
    ],
    railPoint,
    ink
  );
  // Floating overhang follows the curved trailing edge. The strip under
  // its lip is the high stop lamp, the lower screen carries a short wiper.
  const foil = (u, [dz, dy]) => {
    const p = roof(-1.866, u, s);
    return [p[0] * 1.021, p[1] + dy - 0.021 * u ** 4, p[2] + dz + 0.016 * u * u];
  };
  const profile = [
    [0.107, 0.002],
    [-0.138, 0.004],
    [-0.173, -0.007],
    [-0.166, -0.031],
    [-0.139, -0.045],
    [0.044, -0.047],
    [0.107, 0.002],
  ];
  patch(widths, profile, foil, black);
  patch([1, 0.96], profile, (t, p) => (t === 1 ? foil(t, p) : pt(foil(0.996, p), foil(1, [0, -0.021]), 0.962)), black);
  patch(
    [0, 0.322, 0.603],
    [
      [-0.172, -0.014],
      [-0.171, -0.025],
    ],
    foil,
    stop
  );
  if (s > 0) {
    bar([0.252, 1.268, -2.244], [0.158, 1.275, -2.26], 0.014, black, 6);
    bar([0.158, 1.275, -2.26], [-0.213, 1.263, -2.264], 0.009, black, 6);
    bar([0.038, 1.26, -2.269], [-0.443, 1.255, -2.248], 0.008, ink, 5);
  }
  pen.joint = joint(s, 0);
  wingMirror(mesh, 'suv', s);
  pen.joint = 0;
}

// Profile samples are [height, distance from centre]. The rear pocket
// is in the tailgate skin, the front intake sits under a separate hood lip.
const nose = [
  [1.019, 2.303],
  [1.005, 2.343],
  [0.982, 2.359],
  [0.954, 2.364],
  [0.923, 2.366],
  [0.887, 2.367],
  [0.849, 2.369],
  [0.817, 2.38],
  [0.78, 2.393],
  [0.738, 2.397],
  [0.691, 2.392],
  [0.646, 2.381],
  [0.593, 2.374],
  [0.541, 2.366],
  [0.484, 2.351],
  [0.423, 2.34],
  [0.377, 2.337],
  [0.321, 2.349],
  [0.264, 2.307],
  [0.223, 2.204],
];
const hatch = [
  [1.187, 2.315],
  [1.166, 2.33],
  [1.144, 2.347],
  [1.12, 2.351],
  [1.088, 2.352],
  [1.052, 2.349],
  [1.026, 2.338],
  [0.977, 2.33],
  [0.908, 2.322],
  [0.819, 2.318],
  [0.751, 2.318],
  [0.68, 2.31],
  [0.61, 2.309],
  [0.573, 2.32],
  [0.539, 2.38],
  [0.48, 2.397],
  [0.413, 2.38],
  [0.358, 2.353],
  [0.291, 2.315],
  [0.233, 2.278],
];
const sweep = [0, 0.123, 0.222, 0.294, 0.342, 0.376, 0.431, 0.493, 0.558, 0.625, 0.701, 0.763, 0.816, 0.859, 0.899, 0.934, 0.961, 0.982, 1];
const ends = edgeZ.map((z) => ({ width: width(z), points: levels.map((i) => section(1, z, i)) }));
function endPoint(d, s, t, i) {
  const front = d > 0,
    { width: w, points } = ends[front ? 1 : 0],
    p = points[i];
  const [y, len] = (front ? nose : hatch)[i],
    k = ease((t - 0.718) / 0.282),
    bend = t ** 10;
  const x = s * (1.1 * t - 0.1 * t ** 11) * mix(w, p[0], k);
  const cove = front ? 0 : 0.056 * ease((i - 8.39) / 1.53) * ease((13.651 - i) / 1.61) * (1 - ease((t - 0.308) / 0.284));
  const depth = len - (front ? 0.144 : 0.089) * t * t - cove;
  return [x, mix(y + (front ? 0.025 : -0.012) * t * t, p[1], k), d * mix(depth, Math.abs(endZ(d)), bend)];
}
function face(d, s, t, row, pad = 0) {
  const i = Math.min(bottom - 1, Math.floor(row));
  const p = pt(endPoint(d, s, t, i), endPoint(d, s, t, i + 1), row - i);
  p[2] += d * pad;
  return p;
}
const lidU = [...widths, ...roll.slice(1).map((t) => 1 + t)];
function lid(d, s, v, u) {
  const front = d > 0,
    z0 = front ? 0.984 : -2.138;
  const a = u <= 1 ? roof(z0, u, s) : shoulder(z0, u - 1, s);
  const k = u <= 1 ? u * 0.823 : 0.823 + 0.177 * (u - 1);
  const b = endPoint(d, s, k, 0),
    p = pt(a, b, v);
  const rise = sill(p[2]) - mix(sill(z0), sill(endZ(d)), v);
  p[0] += ease((k - 0.942) / 0.058) * (s * glassX(sill(p[2]), p[2]) - p[0]);
  p[1] += ease((k - 0.68) / 0.32) * rise;
  if (front) p[1] += Math.sin(Math.PI * v) * (0.016 * (1 - k ** 4) + 0.008 * wave(k - 0.628, 0.069) + 0.003 * wave(k - 0.326, 0.066));
  return p;
}
function fascia(mesh, loft, d, s) {
  const { pen, patch } = mesh;
  pen.bucket = 'paint';
  const p = (t, i) => endPoint(d, s, t, i);
  loft(
    sweep,
    levels,
    p,
    paint,
    d === s,
    (t, i) => delta((v) => p(v, i), t),
    (t, i) => [p(t, Math.max(i - 1, 0)), p(t, Math.min(i + 1, bottom))]
  );
  const rows = d > 0 ? [0, 0.07, 0.195, 0.327, 0.494, 0.658, 0.832, 0.942, 1] : [0, 0.23, 0.658, 1];
  patch(rows, lidU, (v, u) => lid(d, s, v, u), paint, d !== s);
  pen.bucket = 'details';
  const gap = (v, u) => {
    const p = lid(d, s, v, u);
    p[1] += 0.002;
    return p;
  };
  if (d > 0) patch([0, 0.034], widths, gap, ink);
  else patch([0, 0.23, 0.658], lidU, gap, black);
  if (d > 0) {
    patch(rows, [0.98, 0.994], gap, graphite);
    frontTrim(mesh, s);
  } else tailTrim(mesh, s);
}
function frontTrim(mesh, s) {
  const { patch } = mesh;
  const { f, band, stripe } = panelTrim(mesh, s, 1, face);
  // The thin lights share the leading edge of a broad grille. Each pair
  // of reflectors has separate upper and lower LED segments.
  const lampUV = (u, t) => [u + 0.032 * t * (1 - u), 2.52 - 0.97 * u + t * (3.61 + 0.56 * u - 3.76 * u ** 4)];
  band(0.436, 0.974, [0, 0.35, 0.71, 1], lampUV, ink, 0.007, 13);
  band(0.436, 0.974, [0.077, 0.199], (u, t) => lampUV(0.01 + 0.953 * u, t), alloy, 0.012, 12);
  band(0.436, 0.974, [0.247, 0.796], (u, t) => lampUV(0.051 + 0.829 * u, t), 0x233142, 0.011, 12);
  for (const x of [0.1, 0.424]) {
    const cell = (u, t) => lampUV(x + u * 0.262, t);
    band(0.436, 0.974, [0.243, 0.758], cell, grey, 0.014, 5);
    band(0.436, 0.974, [0.293, 0.685], (u, t) => cell(0.055 + 0.87 * u, t), ink, 0.015, 4);
    band(0.436, 0.974, [0.349, 0.526], (u, t) => cell(0.186 + 0.57 * u, t), lamp, 0.019, 4);
    band(0.436, 0.974, [0.686, 0.816], (u, t) => lampUV(x - 0.012 + 0.31 * u, t - 0.044 * u), lamp, 0.018, 5);
    band(0.436, 0.974, [0, 1], (u, t) => lampUV(x + 0.262 + 0.035 * u + 0.014 * t, 0.333 + 0.434 * t), lamp, 0.018, 1);
  }
  band(0.436, 0.974, [0.336, 0.55], (u, t) => lampUV(0.821 + 0.096 * u, t), 0xeb912e, 0.014, 4);
  const grille = (u, i) => [u * (0.463 - 0.061 * ease((i - 2.588) / 4.38)), i - 0.322 * u * u];
  band(0, 1, [2.231, 2.428, 3, 4, 5, 6, 6.744, 6.98], grille, alloy, 0.005, 8);
  band(0, 1, [2.419, 3, 4, 5, 6, 6.762], (u, i) => grille(u * 0.983, i), ink, 0.008, 8);
  for (let j = 0; j < 3; j++) {
    const r = 3.014 + j * 1.153;
    band(0, 1, [r, r + 0.196], (u, v) => grille(0.961 * u, v), grey, 0.013, 6);
    for (let n = 0; n < 7; n++) {
      const x = (n + 0.412 + (j % 2) * 0.358) / 7.6;
      band(0, 1, [r + 0.158, r + 0.711], (u, v) => grille(x + 0.018 * u - 0.044 * (v - r), v), graphite, 0.014, 1);
    }
  }
  patch(sweep.slice(0, -4), [1.061, 1.188], (t, i) => f(t, i, 0.004), ink);
  // Lower intake and the upright air curtains with metallic kickers.
  const lower = (u, v) => [u * (0.453 + 0.099 * ease((v - 11) / 6)), v - 0.4 * u * u];
  band(0, 1, [11.711, 12, 13, 14, 15, 16, 16.798], lower, black, 0.006, 9);
  for (const i of [12.09, 13.05, 14.01, 14.97, 15.93]) band(0, 1, [i, i + 0.158], (u, t) => lower(u * 0.978, t), grey, 0.011, 7);
  for (let j = 0; j < 7; j++) {
    const x = (j + 0.411) / 7;
    band(0, 1, [11.813, 12.5, 13.5, 14.5, 15.5, 16.61], (u, t) => lower(x + 0.019 * u, t), graphite, 0.01, 1);
  }
  band(0, 1, [16.603, 16.782], (u, t) => lower(u, t), alloy, 0.013, 8);
  const pocket = (u, i) => [mix(0.575 + 0.064 * ease((i - 10) / 6), 0.892 - 0.059 * ease((i - 10) / 6), u), i - 0.47 * u];
  band(0, 1, [10.69, 11, 12, 13, 14, 15, 16, 16.69], pocket, ink, 0.007, 6);
  band(0, 1, [11.094, 12, 13, 14, 15.6], (u, i) => pocket(0.447 + 0.101 * u, i), alloy, 0.012, 2);
  for (const i of [11.67, 12.541, 13.421, 14.313]) band(0, 1, [i, i + 0.156], (u, v) => pocket(0.069 + u * 0.323, v), grey, 0.011, 4);
  patch(sweep, [17, 18, 19], (u, i) => f(u, i, 0.005), rubber);
  stripe(
    0,
    0.63,
    (u) => 17.249 - 0.111 * u,
    (u) => 17.781 - 0.208 * u,
    alloy,
    0.009,
    9
  );
}
function tailTrim(mesh, s) {
  const { patch, steps, box } = mesh;
  const { f, band, stripe } = panelTrim(mesh, s, -1, face);
  // A continuous gloss bridge, not a continuous red strip. Each side has a
  // short upper signature and three inset lenses that wrap the rear corner.
  const blade = (u, t) => [u - 0.024 * u * t, 2.116 - 0.463 * u + 0.229 * u * u + t * (3.794 - 0.823 * u * u - 2.197 * u ** 10)];
  band(0, 0.992, [0, 0.32, 0.706, 1], blade, ink, 0.009, 19);
  const lens = (u, t) => blade(0.393 + 0.593 * u, t);
  band(0, 0.992, [0.099, 0.385, 0.84], lens, 0x451320, 0.012, 14);
  band(0, 0.992, [0.187, 0.344], (u, t) => lens(0.026 + 0.944 * u, t), stop, 0.016, 14);
  band(0, 0.992, [0.504, 0.69], (u, t) => lens(0.253 + 0.722 * u, t), stop, 0.016, 11);
  for (let i = 0; i < 3; i++) band(0, 0.992, [0.311, 0.717], (u, t) => lens(0.296 + 0.152 * i + 0.058 * u + 0.078 * t, t), stop, 0.018, 2);
  band(0, 0.992, [0.48, 0.63], (u, t) => lens(0.058 + 0.157 * u, t), silver, 0.017, 4);
  // Liftgate cut, recessed plate brow and upper bumper tread.
  const line = (i) => 0.732 - 0.105 * ease((i - 6.26) / 6.221);
  patch([...levels.slice(0, 13), 12.991], [-0.0026, 0.0026], (i, o) => f(line(i) + o, i, i >= 1 && i <= 6 ? 0.021 : 0.003), ink);
  stripe(
    0,
    0.626,
    (u) => 12.922 - 0.12 * u * u,
    (u) => 13.01 - 0.12 * u * u,
    black,
    0.003,
    9
  );
  stripe(
    0,
    0.468,
    (u) => 8.764 + 0.346 * u * u,
    (u) => 8.862 + 0.314 * u * u,
    grey,
    0.005,
    10
  );
  if (s > 0) box(0, 0.795, -2.267, 0.075, 0.021, 0.018, black);
  patch(sweep, [15.764, 16, 17, 18, 19], (u, i) => f(u, i, 0.005), graphite);
  stripe(
    0.582,
    0.885,
    (u) => 14.492 - 0.465 * u,
    (u) => 14.994 - 0.477 * u,
    ink,
    0.009,
    8
  );
  stripe(
    0.611,
    0.868,
    (u) => 14.619 - 0.465 * u,
    (u) => 14.852 - 0.477 * u,
    stop,
    0.012,
    8
  );
  const guard = (u, t) => [u * 0.727, 16.25 + 0.235 * u * u + t * (2.212 - 0.421 * u * u)];
  band(0, 1, [0, 0.24, 0.845, 1], guard, alloy, 0.011, 11);
  band(0, 1, [0.094, 0.376, 0.66], (u, t) => guard(0.976 * u, t), black, 0.017, 11);
  for (let n = 0; n < 4; n++) {
    const x = 0.071 + n * 0.107;
    patch([x, x + 0.037], [16.572, 17.479], (u, i) => f(u, i, 0.023), grey);
  }
  // Recessed finishers at either end of the silver guard.
  const tip = ([w, h, o], a) => f(0.58 + w * Math.sign(Math.cos(a)) * Math.sqrt(Math.abs(Math.cos(a))), 17.174 + h * Math.sin(a), o);
  patch(
    [
      [0.083, 0.552, 0.021],
      [0.096, 0.692, 0.024],
      [0.107, 0.78, 0.018],
    ],
    steps(14, 0, Math.PI * 2),
    tip,
    silver
  );
}

// Small asymmetric model lettering pressed above the number-plate recess.
// The tailgate faces -Z, so the observer's right is the model's -X.
function modelLetters({ panel }) {
  const A = [
    [0, 0, 0.5, 1],
    [0.5, 1, 1, 0],
    [0.202, 0.401, 0.794, 0.401],
  ];
  const glyphs = [
    A,
    [
      [0, 1, 1, 1],
      [0.5, 1, 0.5, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 0, 1, 0],
    ],
    A,
    [
      [1, 1, 0, 1],
      [0, 1, 0, 0.5],
      [0, 0.5, 1, 0.5],
      [1, 0.5, 1, 0],
      [1, 0, 0, 0],
    ],
  ];
  for (const [i, g] of glyphs.entries())
    for (const [a, b, c, d] of g) {
      const dx = c - a,
        dy = d - b,
        r = 0.069 / Math.hypot(dx, dy);
      const p = (u, v, t, k) => {
        const x = 0.192 - 0.086 * i - 0.042 * (u + r * (t * dy + k * dx));
        const y = 0.926 + 0.038 * (v + r * (-t * dx + k * dy));
        return [x, y, -2.332 - 0.119 * (y - 0.931) + 0.105 * x * x];
      };
      panel(p(a, b, -1, -1), p(c, d, -1, 1), p(c, d, 1, 1), p(a, b, 1, -1), graphite);
    }
}

function wheels({ pen, steps, panel, patch }) {
  pen.bucket = 'wheel';
  pen.joint = 0;
  const arc = steps(26, 0, Math.PI * 2);
  for (const s of sides) {
    const ring = (r, t, x) => [s * x, r * Math.cos(t), r * Math.sin(t)];
    const sweep = (rows, c) => patch(rows, arc, ([x, r], a) => ring(r, a, x), c, s > 0);
    sweep(
      [
        [0, R],
        [0.094, R],
        [0.116, 0.383],
        [0.128, 0.346],
        [0.127, 0.28],
      ],
      rubber
    );
    sweep(
      [
        [0.128, 0.28],
        [0.127, 0.268],
      ],
      alloy
    );
    if (s < 0) {
      // Inboard bead, uninterrupted barrel and back of the hub, no second face.
      sweep([[0.127, 0.268], [0.106, 0.259], [-0.036, 0.23]], 0x30353d);
      sweep([[-0.036, 0.23], [-0.071, 0.012]], 0x464b54);
      continue;
    }
    sweep(
      [
        [0.127, 0.268],
        [0.036, 0.23],
      ],
      ink
    );
    sweep(
      [
        [0.076, 0.194],
        [0.078, 0.04],
      ],
      grey
    );
    const quad = (a, b, c, d, h) => (s > 0 ? panel(a, b, c, d, h) : panel(d, c, b, a, h));
    // Five forged forks with a milled edge running down each blade.
    for (let i = 0; i < 5; i++) {
      const spoke = (r, t, x) => ring(r, t + i * Math.PI * 0.4, x);
      for (const k of sides) {
        const p = (r, t, x) => spoke(r, t * k, x);
        const face = (a, b, c, d, h) => (k > 0 ? quad(a, b, c, d, h) : quad(d, c, b, a, h));
        face(p(0.043, -0.27, 0.106), p(0.172, 0.014, 0.116), p(0.178, 0.316, 0.122), p(0.05, 0.506, 0.111), graphite);
        face(p(0.153, 0.021, 0.116), p(0.275, 0.156, 0.115), p(0.276, 0.453, 0.126), p(0.147, 0.339, 0.118), graphite);
        face(p(0.054, 0.071, 0.123), p(0.156, 0.14, 0.128), p(0.159, 0.238, 0.13), p(0.057, 0.408, 0.124), alloy);
        face(p(0.156, 0.14, 0.128), p(0.274, 0.246, 0.132), p(0.274, 0.368, 0.129), p(0.159, 0.238, 0.13), silver);
      }
      quad(spoke(0.033, -0.186, 0.137), spoke(0.05, -0.115, 0.137), spoke(0.05, 0.115, 0.137), spoke(0.033, 0.186, 0.137), ink);
    }
    for (const [r, x, h] of [
      [0.062, 0.133, grey],
      [0.031, 0.136, ink],
      [0.018, 0.137, alloy],
    ]) {
      const at = (i) => ring(r, (Math.PI * i) / 6, x);
      for (let i = 0; i < 12; i += 2) quad([s * x, 0, 0], at(i), at(i + 1), at(i + 2), h);
    }
  }
}

// One opaque traffic silhouette. Preserve the belt, contrast roof, wheel
// centres, overhangs and lamp positions without shipping another mesh.
function distant({ pen, steps, patch, panel }) {
  pen.bucket = 'far';
  const zs = [-2.138, -2.004, -1.866, -1.194, -0.237, 0.21, 0.637, 0.984];
  for (const s of sides) {
    pen.joint = 0;
    patch([edgeZ[0], ...zs, edgeZ[1]], [0, 4, 11, bottom], (z, i) => section(s, z, i), paint, s < 0);
    for (const d of sides) {
      pen.joint = 0;
      patch([0, 0.447, 0.731, 0.897, 1], [0, 5, 11, bottom], (t, i) => endPoint(d, s, t, i), paint, d === s);
      patch([0, 1], [0, 0.5, 1, 2], (v, u) => lid(d, s, v, u), paint, d !== s);
      pen.joint = 1;
      patch([0.418, 0.675, 0.854], [3, 5], (t, i) => face(d, s, t, i, 0.017), d > 0 ? lamp : stop);
      patch([0, 0.531, 0.818], d > 0 ? [11, 16] : [16, 18], (t, i) => face(d, s, t, i, 0.011), black);
    }
    patch(zs, [0, 1], (z, t) => shoulder(z, t, s), black, s < 0);
    patch(zs, [0, 0.76, 1], (z, t) => roof(z, t, s), smoke, s < 0);
    patch(
      zs,
      [0, 1],
      (z, t) => {
        const y = mix(sill(z), header(z), t);
        return [s * glassX(y, z), y, z];
      },
      glass,
      s > 0
    );
    const ring = steps(10, 0, Math.PI * 2);
    for (const z of axles) {
      const disc = (x, r, t) => [s * x, R + r * Math.cos(t), z + r * Math.sin(t)];
      patch([0.661, 0.965], ring, (x, t) => disc(x, R, t), black);
      // At traffic distance a solid hub takes ten triangles, not another
      // full strip. Keep the same silhouette, tyre and wheel centre.
      const rim = (i) => disc(0.966, 0.245, s * ring[i]);
      for (let i = 0; i < 10; i += 2) panel(disc(0.966, 0, 0), rim(i), rim(i + 1), rim(i + 2), alloy);
      patch([0.245, R], ring, (r, t) => disc(0.966, r, t), rubber);
    }
  }
  pen.joint = 0;
}

export function buildAtlas() {
  const mesh = createCarMesh(),
    loft = tooling(mesh);
  for (const s of sides) {
    flank(mesh, loft, s);
    greenhouse(mesh, loft, s);
    for (const d of sides) fascia(mesh, loft, d, s);
  }
  mesh.pen.bucket = 'details';
  mesh.box(0, 0.238, 0.018, 1.324, 0.064, 4.157, ink);
  mesh.box(0, 0.255, 0.063, 1.62, 0.074, 1.921, rubber);
  for (const d of sides) mesh.box(0, 0.548, d * 2.056, 1.28, 0.566, 0.222, ink);
  modelLetters(mesh);
  badge(mesh, { front: [0.911, 2.388], rear: [1.09, -2.371], plate: [0.713, -2.263] });
  const cabin = atlasCabin(mesh, hinge, split);
  wheels(mesh);
  distant(mesh);
  const lamps = { front: sides.map((s) => face(1, s, 0.64, 4.045, 0.017)), rear: sides.map((s) => face(-1, s, 0.659, 4.413, 0.018)) };
  return finishCoach(mesh, { type: 'suv', label: 'Atlas', model: 'Atlas', axles, track: 1.65, radius: R, size: [1.95, 1.78, 4.8], lamps, cabin });
}
