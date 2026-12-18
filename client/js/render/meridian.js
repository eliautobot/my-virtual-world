// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Meridian GT. A three-box saloon drawn in metres, nose +Z, driver +X.
// The network and physics rig are unchanged. All tooling runs once at asset creation.

import { wingMirror } from './wing-mirrors.js';
import { createCarMesh } from './car-mesh.js';
import { curve, delta, ease, mix, pt, range, wave, tooling, panelTrim, badge, finishCoach } from './coachwork.js';
import { meridianCabin } from './meridian-cabin.js';

const paint = 0xffffff,
  glass = 0x293b4f,
  ink = 0x0b0e13,
  rubber = 0x191c21,
  black = 0x12171e,
  slate = 0x353e49,
  steel = 0x707d8a,
  chrome = 0xc3cbd2,
  light = 0xd8ddd6,
  red = 0x85252b;
const sides = [-1, 1],
  axles = [1.425, -1.3],
  R = 0.337;
// The sill continues down the wings into the two wraparound lamp pockets.
const sill = curve([
  [-1.88, 0.978, -0.027],
  [-1.58, 0.978],
  [-1.24, 0.971],
  [-0.72, 0.95],
  [-0.24, 0.928],
  [0.36, 0.905],
  [0.88, 0.891],
  [1.28, 0.863],
  [1.63, 0.825],
  [1.89, 0.783, -0.207],
]);
const crown = curve([
  [-1.94, 0.941],
  [-1.79, 1.004],
  [-1.49, 1.148],
  [-1.16, 1.29],
  [-0.921, 1.359],
  [-0.628, 1.395],
  [-0.367, 1.401, 0],
  [-0.122, 1.391],
  [0.092, 1.352],
  [0.317, 1.257],
  [0.695, 1.074],
  [1.12, 0.894],
  [1.28, 0.837],
]);
const railX = curve([
  [-1.57, 0.655],
  [-1.3, 0.62],
  [-0.902, 0.586],
  [-0.445, 0.579],
  [-0.132, 0.581],
  [0.26, 0.61],
  [0.633, 0.659],
  [0.88, 0.698],
]);
const rake = curve([
  [-1.57, -0.205],
  [-1.27, -0.134],
  [-0.983, -0.049],
  [-0.32, 0.001],
  [0.085, 0.064],
  [0.49, 0.181],
  [0.88, 0.247],
]);
const windowTop = curve([
  [-1.57, 0.978],
  [-1.484, 1.013],
  [-1.37, 1.082],
  [-1.14, 1.216],
  [-0.909, 1.299],
  [-0.64, 1.335],
  [-0.374, 1.343, 0],
  [-0.166, 1.333],
  [0.022, 1.29],
  [0.275, 1.167],
  [0.588, 0.992],
  [0.781, 0.911],
  [0.88, 0.891],
]);
const roofY = (x, z) => crown(z) - x * x * (0.089 + 0.012 * z + 0.017 * z * z);
const glassX = (y, z) => 0.752 - 0.239 * (y - 0.925) - 0.162 * (y - 0.925) ** 2 - 0.006 * z - 0.007 * z * z;
const roof = (z, u, s) => {
  const x = u * railX(z),
    w = z + rake(z) * (1 - u * u);
  // Reduce the forward bow as the screen opens out. Sampling the
  // old deep arc all the way down pulled the centre below both wings.
  const foot = w - 0.151 * ease((z - 0.097) / (0.88 - 0.097)) * (1 - u * u);
  return [s * x, roofY(x, foot), foot];
};
const upper = (z, u, s) => {
  const x = railX(z),
    h = roofY(x, z),
    y = windowTop(z),
    t = (u * Math.PI) / 2;
  return [s * mix(x, glassX(y, z), Math.sin(t)), mix(y, h, Math.cos(t)), z];
};
const joint = (s, row) => (s > 0 ? 1 : 2) + row * 2;
const split = -0.239,
  hinge = 0.869,
  rearEdge = -1.318;
const edgeZ = [-1.88, 1.89];
const startZ = (d) => (d > 0 ? edgeZ[1] : edgeZ[0]);
// Side section from glass to rocker. The shoulder line rises towards the rear;
// below it a concave relief grows out of the sill, then fades at the arches.
const width = (z) =>
  0.855 + 0.031 * wave(z - axles[0], 0.469) + 0.037 * wave(z - axles[1], 0.51) - 0.019 * wave(z - 2.067, 0.229) - 0.018 * wave(z + 2.03, 0.29);
const radius = 0.382;
const arch = [0, 0.182, 0.362, 0.542, 0.73, 0.923, 1.128, 1.348, Math.PI / 2];
const waist = (z) => 0.832 - 0.04 * z - 0.009 * ease((z - 1.56) / 0.33);
const down = [...arch.map((t) => R + radius * Math.cos(t)), 0.287, 0.254, 0.225, 0.197, 0.168, 0.143];
const spread = [...arch.map((t) => radius * Math.sin(t)), ...Array(6).fill(radius)];
const first = 6,
  levels = range(first + down.length);
function section(s, z, i) {
  const w = width(z);
  let x, v;
  if (i < first) {
    const h = sill(z),
      y = waist(z),
      gx = glassX(h, z);
    x = [gx, mix(gx, w, 0.39), w - 0.034, w - 0.009, w - 0.001, w - 0.005][i];
    v = [h, h - 0.004, h - (h - y) * 0.235, y + Math.min(0.024, (h - y) * 0.37), y, y - 0.014][i];
  } else {
    const j = i - first;
    v = down[j];
    const cut = 0.5 + 0.5 * Math.tanh((-z - 0.12) * 1.93);
    const door = ease((z + 0.98) / 0.557) * ease((1.046 - z) / 0.61);
    const dish = door * (0.017 + 0.019 * cut) * wave(v - 0.299 - 0.072 * cut, 0.098);
    const roll = Math.max(0.39 - v, 0);
    const lip = ease((0.7 - v) / 0.19);
    x = w - 0.011 + 0.013 * wave(v - 0.54, 0.197) - dish - 0.488 * roll * roll + 0.003 * lip;
    x += 0.006 * wave(v - 0.69, 0.124) * wave(z - axles[0], 0.486);
    if (v <= 0.225) x += v === 0.225 ? -0.006 : v === 0.197 ? 0.008 : v === 0.168 ? 0.011 : -0.009;
  }
  return [x * s, v, z];
}
const windowZ = [
  -1.57,
  -1.484,
  -1.407,
  -1.37,
  -1.353,
  rearEdge,
  -1.249,
  -1.211,
  -1.14,
  -1.014,
  -0.93,
  -0.823,
  -0.695,
  -0.542,
  -0.392,
  -0.303,
  split,
  -0.177,
  -0.083,
  0.017,
  0.097,
  0.167,
  0.257,
  0.351,
  0.466,
  0.588,
  0.689,
  0.747,
  0.781,
  hinge,
  0.88,
];
const span = (a, b) => windowZ.filter((z) => z >= a && z <= b);
const cross = [0, 0.117, 0.242, 0.382, 0.511, 0.636, 0.762, 0.878, 0.961, 1];
const edgeU = [0, 0.28, 0.56, 0.816, 1];

// Four real cut-outs. The rear door wraps around, rather than through,
// the wheel opening. The inner panel, hardware and glass have the same ID.
const archOffset = (i) => (i < first ? 0 : spread[i - first]);
const aft = (i) =>
  i < first ? [rearEdge, -1.29, -1.256, -1.217, -1.185, -1.167][i] : axles[1] + Math.sqrt(0.442 ** 2 - Math.max(down[i - first] - R, 0) ** 2);
const middle = (i) => split + 0.024 * Math.sin(i * 0.241);
const forward = (i) => hinge + 0.047 * Math.sin(i * 0.164);
const curb = (i) => Math.min(i, levels.length - 1);
const outline = (s, z, i) => section(s, z(i), i);
function flank(mesh, loft, s) {
  const { patch, box, bar, steps, pen } = mesh;
  const [front, rear] = axles;
  const panels = [
    [() => edgeZ[0], (i) => rear - archOffset(i), 6, 0],
    [(i) => rear + archOffset(i), aft, 1, 0],
    [aft, middle, 7, joint(s, 1)],
    [middle, forward, 8, joint(s, 0)],
    [forward, (i) => front - archOffset(i), 2, 0],
    [(i) => front + archOffset(i), () => edgeZ[1], 5, 0],
  ];
  for (const [from, to, count, id] of panels) {
    pen.bucket = 'paint';
    pen.joint = id;
    const station = (u, i) => mix(from(i), to(i), u);
    // Keep the waist at constant height in each cross-section, not
    // on a sloping diagonal between the bottom and the wheel cut-out.
    loft(
      steps(count),
      levels,
      (u, i) => section(s, station(u, i), i),
      paint,
      s < 0,
      (u, i) => delta((t) => section(s, t, i), station(u, i)),
      (u, i) => [section(s, station(u, i), Math.max(0, i - 1)), section(s, station(u, i), curb(i + 1))]
    );
    pen.bucket = 'details';
    if (!id) continue;
    const frontDoor = id < 3;
    const inside = (edge, i, t) => {
      const p = outline(s, edge, i);
      return [mix(p[0], s * 0.744, t), p[1], p[2]];
    };
    // Folded edges and perimeter gaskets seal the open leaf.
    for (const edge of [from, to]) {
      patch(levels, [0, 1], (i, t) => inside(edge, i, t), rubber);
    }
    for (const i of [0, levels.length - 1]) {
      patch(steps(6), [0, 1], (u, t) => pt(inside(from, i, t), inside(to, i, t), u), black);
    }
    patch(levels, [0, 1], (i, t) => pt(inside(from, i, 1), inside(to, i, 1), t), rubber);
    const z = frontDoor ? 0.302 : -0.605;
    // Two-tone leather door card, draw handle, latch and switches.
    const len = frontDoor ? 0.944 : 0.522;
    pen.joint = id;
    box(s * 0.731, 0.632, z, 0.036, 0.311, len, 0x844229);
    box(s * 0.708, 0.559, z, 0.083, 0.061, len * 0.826, 0x25282d);
    box(s * 0.705, 0.81, z, 0.032, 0.028, len, slate);
    box(s * 0.688, 0.815, z, 0.005, 0.006, len, 0x92cbda);
    const latch = z + len * 0.25;
    box(s * 0.711, 0.716, latch, 0.023, 0.058, 0.166, ink);
    box(s * 0.697, 0.719, latch, 0.012, 0.013, 0.124, chrome, 0.087);
    bar([s * 0.679, 0.581, latch - 0.129], [s * 0.707, 0.706, latch - 0.012], 0.014, steel, 5);
    box(s * 0.681, 0.59, latch, 0.038, 0.006, 0.116, ink);
    for (let j = 0; j < (frontDoor ? 3 : 1); j++) box(s * 0.68, 0.594, latch + 0.035 - j * 0.034, 0.02, 0.006, 0.019, steel);
    // Flush pull with a slim satin spine on top of its recessed backing.
    const handle = frontDoor ? -0.092 : -0.988;
    const y = waist(handle) - 0.035;
    for (const [len, h, d, c] of [
      [0.179, 0.037, 0.002, black],
      [0.158, 0.02, 0.007, chrome],
      [0.138, 0.011, 0.008, steel],
    ]) {
      patch(
        steps(6, -1, 1),
        [-1, 1],
        (u, t) => {
          const z = handle + u * len * 0.5;
          return [s * (width(z) + d - 0.006), y - 0.003 * u + t * h * 0.5 * (1 - 0.577 * u ** 6), z];
        },
        c
      );
    }
  }
  pen.joint = 0;
  // Panel gaps follow the curved cuts exactly, including their returns.
  for (const line of [aft, middle, forward]) {
    const rear = line === aft;
    pen.joint = rear ? joint(s, 1) : joint(s, 0);
    patch(
      levels,
      [-1, 1],
      (i, t) => {
        const p = outline(s, line, i);
        return [p[0] + s * 0.002, p[1] + 0.002, p[2] + t * 0.00255];
      },
      ink
    );
  }
  pen.joint = 0;
  // Hemmed arch lip with a separate dark return and an opaque wheel tub.
  const edge = [
    ...levels
      .slice(first)
      .reverse()
      .map((i) => [-archOffset(i), i]),
    ...levels.slice(first + 1).map((i) => [archOffset(i), i]),
  ];
  for (const axle of axles) {
    const rim = ([dz, i], d, bias) => {
      const p = section(s, axle + dz, i),
        h = p[1] - R;
      const scale = 1 - d / radius;
      return [p[0] + s * bias, R + (h > 0 ? h * scale : h), axle + dz * scale];
    };
    pen.bucket = 'paint';
    patch(
      edge,
      [
        [0, 0],
        [0.012, 0.006],
        [0.023, 0.005],
        [0.027, -0.004],
      ],
      (e, [d, x]) => rim(e, d, x),
      paint,
      s < 0
    );
    pen.bucket = 'details';
    patch(edge, [-0.004, -0.275], (e, x) => rim(e, 0.027, x), ink);
    patch(edge, [0, 1], (e, t) => pt(rim(e, 0.027, -0.275), [s * 0.556, R + 0.018 * Math.cos(e[1]), axle + 0.297 * e[0]], t), rubber);
    box(s * 0.849, R + 0.012, axle - 0.148, 0.017, 0.157, 0.055, 0xbb312a, 0.12);
  }
  // Rocker blade and painted kick-up just inside the door edge.
  patch(
    steps(9, -0.939, 1.05),
    [
      [0.788, 0.187],
      [0.842, 0.159],
      [0.847, 0.132],
      [0.785, 0.121],
    ],
    (z, [x, y]) => [s * x, y, z],
    rubber
  );
  patch(steps(8, -0.917, 1.034), [0, 1], (z, t) => [s * 0.85, 0.148 + 0.006 * t, z], steel);
  box(s * 0.733, 0.167, 0.035, 0.183, 0.054, 1.91, black);
}

function glazing(mesh, loft, s) {
  const { pen, patch, steps, box } = mesh;
  for (const [a, b, material] of [
    [-1.57, -0.93, 'glass'],
    [-0.93, -0.695, 'paint'],
    [-0.695, 0.017, 'details'],
    [0.017, 0.097, 'paint'],
    [0.097, 0.88, 'glass'],
  ]) {
    const zs = span(a, b);
    pen.bucket = material;
    const surface = (z, u) => roof(z, u, s);
    loft(
      zs,
      cross,
      surface,
      material === 'glass' ? glass : material === 'paint' ? paint : 0x171f2b,
      s < 0,
      (z, u) => delta((t) => surface(t, u), z),
      (z, u) => delta((t) => surface(z, t), u)
    );
    pen.bucket = 'details';
    if (material === 'glass') {
      // Frit strips inset into the same windscreen, not straight bars.
      const seal = (z, u) => {
        const p = surface(z, u);
        p[1] += 0.0025;
        return p;
      };
      patch(zs, [0.962, 1], seal, ink);
      for (const [e, k] of [
        [a, 1],
        [b, -1],
      ])
        patch([e, e + k * 0.024], cross, seal, ink);
    }
  }
  pen.bucket = 'paint';
  loft(
    windowZ,
    edgeU,
    (z, t) => upper(z, t, s),
    paint,
    s < 0,
    (z, u) => delta((t) => upper(t, u, s), z),
    (z, u) => delta((t) => upper(z, t, s), u)
  );
  pen.bucket = 'details';
  // Headlining, fascia returns, fixed A- and C-pillars.
  function side(z, y, x = 0) {
    return [s * (glassX(y, z) + x), y, z];
  }
  patch(
    windowZ,
    [0, 1],
    (z, t) => {
      const a = upper(z, 0, s),
        b = upper(z, 1, s);
      return pt([a[0] - s * 0.012, a[1] - 0.006, z], [b[0] - s * 0.021, b[1] - 0.026, z], t);
    },
    rubber
  );
  patch(span(-1.37, 0.781), [0, 1], (z, t) => side(z, windowTop(z) - 0.023 * t, -0.023 * t), ink);
  const lower = (z) => sill(z) + 0.006 + 0.028 * ease((-z - 1.14) / 0.214) + 0.059 * ease((-z - 1.304) / 0.089);
  for (const [a, b, row] of [
    [rearEdge, split, 1],
    [split, 0.781, 0],
    [-1.37, rearEdge, -1],
  ]) {
    pen.joint = row < 0 ? 0 : joint(s, row);
    pen.bucket = 'paint';
    const zs = span(a, b);
    patch(
      zs,
      [0, 1],
      (z, u) => {
        const h = sill(z);
        return side(z, mix(h - 0.003, Math.min(windowTop(z), lower(z)), u));
      },
      paint,
      s > 0
    );
  }
  pen.joint = 0;
  // The last fixed panes sit aft of the moving rear glazing. Taper the
  // painted return behind them to produce a hooked lower window corner.
  for (const [a, b] of [
    [-1.57, -1.37],
    [0.781, 0.88],
  ]) {
    patch(span(a, b), [0, 1], (z, u) => side(z, mix(sill(z) - 0.012, windowTop(z), u)), paint, s > 0);
  }
  for (const [a, b, id] of [
    [-1.37, rearEdge, 0],
    [rearEdge, split, joint(s, 1)],
    [split, 0.781, joint(s, 0)],
  ]) {
    const zs = span(a, b);
    pen.joint = id;
    pen.bucket = 'glass';
    const pane = (z, t) => side(z, mix(lower(z) - 0.004, windowTop(z), t));
    loft(
      zs,
      steps(4),
      pane,
      glass,
      s > 0,
      (z, t) => delta((r) => pane(r, t), z),
      (z, t) => delta((r) => pane(z, r), t)
    );
    pen.bucket = 'details';
    for (const high of [false, true]) {
      const trim = (z, t) => side(z, high ? windowTop(z) - t : lower(z) + t, 0.003);
      patch(zs, [-0.005, 0.023], trim, ink);
      patch(
        zs,
        [0.001, 0.008],
        (z, t) => {
          const p = trim(z, t);
          p[0] += s * 0.002;
          return p;
        },
        0xb8c3ca
      );
    }
    const post = (z, w, slant) => {
      patch(
        steps(5),
        [0, 1],
        (t, u) => {
          const p = z + u * w + slant * t;
          return side(p, mix(lower(p), windowTop(p), t), 0.005);
        },
        black
      );
    };
    if (a === split) post(a, 0.061, -0.021);
    if (b === split) post(b, -0.058, -0.021);
    if (a === rearEdge) post(a, 0.023, 0.012);

    if (b === 0.781) post(b, -0.047, 0);
  }
  pen.joint = 0;
  pen.bucket = 'details';
  // Structural centre post stays inside the two sliding seals.
  patch(
    steps(7),
    [-0.043, 0.043],
    (t, u) => {
      const z = split + u - 0.021 * t;
      return side(z, mix(0.162, windowTop(z), t), -0.044 - 0.103 * (1 - t) ** 2);
    },
    rubber
  );
  box(s * 0.737, 0.545, split, 0.061, 0.752, 0.085, black);
  pen.joint = joint(s, 0);
  wingMirror(mesh, 'sedan', s);
  pen.joint = 0;
}

// End sections are indexed by the same rows as the flank. Retain a
// clean separate trunk lid, vertical plate recess and proud lower bumper.
const nose = [
  [0.758, 2.161],
  [0.742, 2.18],
  [0.72, 2.191],
  [0.697, 2.196],
  [0.674, 2.199],
  [0.647, 2.202],
  [0.621, 2.206],
  [0.595, 2.209],
  [0.564, 2.214],
  [0.54, 2.222],
  [0.513, 2.238],
  [0.484, 2.248],
  [0.45, 2.236],
  [0.407, 2.229],
  [0.351, 2.215],
  [0.292, 2.202],
  [0.245, 2.191],
  [0.203, 2.198],
  [0.169, 2.222],
  [0.15, 2.226],
  [0.137, 2.184],
];
const trunk = [
  [0.993, 2.118],
  [1.001, 2.166],
  [0.999, 2.188],
  [0.984, 2.196],
  [0.938, 2.186],
  [0.896, 2.171],
  [0.856, 2.153],
  [0.805, 2.142],
  [0.747, 2.139],
  [0.696, 2.137],
  [0.64, 2.162],
  [0.584, 2.168],
  [0.551, 2.18],
  [0.504, 2.216],
  [0.451, 2.248],
  [0.398, 2.234],
  [0.352, 2.211],
  [0.315, 2.198],
  [0.271, 2.182],
  [0.208, 2.147],
  [0.178, 2.065],
];
const sweep = [0, 0.115, 0.215, 0.282, 0.333, 0.37, 0.407, 0.449, 0.488, 0.543, 0.626, 0.706, 0.76, 0.812, 0.855, 0.893, 0.927, 0.957, 0.98, 1];
// End geometry and all lamp strips reuse the same two flank sections.
const shoulders = edgeZ.map((z) => ({ w: width(z), points: levels.map((i) => section(1, z, i)) }));
function endPoint(d, s, t, i) {
  const front = d > 0,
    z = startZ(d),
    { w, points } = shoulders[front ? 1 : 0],
    p = points[i];
  const [y, length] = (front ? nose : trunk)[i];
  const bend = t ** 8;
  const k = ease((t - 0.719) / 0.281);
  const spread = 1.125 * t - 0.125 * t ** 9;
  const bevel = front ? 0.177 : 0.119;
  const pocket = front ? 0 : 0.043 * (1 - ease((t - 0.266) / 0.186)) * ease((i - 4.55) / 1.7) * (1 - ease((i - 10.3) / 1.62));
  const lift = (front ? 0.041 : -0.013) * t * t;
  return [s * mix(w, p[0], k) * spread, mix(y + lift, p[1], k), d * mix(length - bevel * t * t - pocket, Math.abs(z), bend)];
}
function face(d, s, t, r, pad = 0) {
  const i = Math.min(levels.length - 2, Math.floor(r));
  const p = pt(endPoint(d, s, t, i), endPoint(d, s, t, i + 1), r - i);
  p[2] += d * pad;
  return p;
}
const lipU = [...cross, ...edgeU.slice(1).map((t) => 1 + t)];
function bonnet(d, s, v, u) {
  const z0 = d > 0 ? 0.88 : -1.57;
  const a = u <= 1 ? roof(z0, u, s) : upper(z0, u - 1, s);
  const k = u <= 1 ? u * 0.817 : 0.817 + 0.183 * (u - 1);
  const b = endPoint(d, s, k, 0);
  const p = pt(a, b, v);
  p[0] += (s * glassX(sill(p[2]), p[2]) - p[0]) * ease((k - 0.943) / 0.057);
  const rise = sill(p[2]) - mix(sill(z0), sill(startZ(d)), v);
  const spine = wave(k - 0.621, 0.064) + 0.356 * wave(k - 0.31, 0.072);
  p[1] += Math.sin(v * Math.PI) * ((d > 0 ? 0.026 : -0.011) * (1 - k ** 4) + (d > 0 ? 0.008 : 0.006) * spine) + ease((k - 0.65) / 0.35) * rise;
  return p;
}
function ends(mesh, loft, d, s) {
  const { pen, patch, steps } = mesh;
  pen.bucket = 'paint';
  loft(
    sweep,
    levels,
    (t, i) => endPoint(d, s, t, i),
    paint,
    d === s,
    (t, i) => delta((u) => endPoint(d, s, u, i), t),
    (t, i) => [endPoint(d, s, t, Math.max(i - 1, 0)), endPoint(d, s, t, curb(i + 1))]
  );
  const rows = d > 0 ? [0, 0.036, 0.11, 0.25, 0.45, 0.66, 0.825, 0.929, 0.971, 1] : [0, 0.069, 0.24, 0.52, 0.784, 0.947, 1];
  patch(rows, lipU, (v, u) => bonnet(d, s, v, u), paint, d !== s);
  pen.bucket = 'details';
  // Glass seat, shut lines and the brake lamp under the backlight.
  const groove = (v, u) => {
    const p = bonnet(d, s, v, u);
    p[1] += 0.0017;
    return p;
  };
  patch([0, d > 0 ? 0.033 : 0.063], cross, groove, ink);
  patch(rows, [0.986, 1.002], groove, 0x30343b);
  if (d < 0)
    patch(
      [0.003, 0.052],
      [0, 0.115, 0.242],
      (v, u) => {
        let p = groove(v, u);
        p[1] += 0.002;
        return p;
      },
      red
    );
  patch(
    sweep.filter((t) => t < (d > 0 ? 0.938 : 0.43)),
    d > 0 ? [1.88, 2.017] : [11.37, 11.435],
    (t, i) => face(d, s, t, i, 0.002),
    black
  );
  if (d > 0) headlamps(mesh, s);
  else tailLamps(mesh, s);
}

function headlamps(mesh, s) {
  const { patch } = mesh;
  const { f, band, stripe } = panelTrim(mesh, s, 1, face);
  // Swept lens pockets. Paired folded DRLs frame two projector elements.
  const y = (u) => 3.756 - 0.645 * u - 0.646 * u * u;
  const depth = (u) => 3.85 + 0.922 * Math.sin(u * 3.7) - 3.05 * u ** 5;
  const head = (u, t) => [u + 0.043 * t * (1 - u), y(u) + depth(u) * t];
  band(0.417, 0.953, [0, 0.19, 0.45, 0.7, 1], head, ink, 0.007, 14);
  band(0.417, 0.953, [0.063, 0.183], (u, t) => head(0.018 + 0.942 * u, t), steel, 0.009, 12);
  band(0.417, 0.953, [0.22, 0.84], (u, t) => head(0.052 + 0.82 * u, t), 0x202936, 0.01, 11);
  for (const root of [0.112, 0.447]) {
    const cell = (u, t) => head(root + u * 0.231, t);
    band(0.417, 0.953, [0.352, 0.74], cell, 0x637182, 0.014, 4);
    band(0.417, 0.953, [0.396, 0.677], (u, t) => cell(0.064 + 0.878 * u, t), 0x101923, 0.015, 4);
    band(0.417, 0.953, [0.45, 0.574], (u, t) => cell(0.208 + 0.532 * u, t), light, 0.017, 3);
    band(0.417, 0.953, [0, 1], (u, t) => head(root - 0.014 + 0.308 * u, 0.768 + 0.109 * t - 0.091 * u), light, 0.016, 5);
    band(0.417, 0.953, [0, 0.63, 1], (u, t) => head(root - 0.059 + 0.035 * u + 0.045 * t, 0.238 + t * 0.633), light, 0.016, 1);
  }
  band(0.417, 0.953, [0.216, 0.431], (u, t) => head(0.823 + 0.104 * u, t), 0xe59144, 0.012, 3);
  // Satin-edged horizontal grille with a chamfered leading edge.
  const bars = [2.79, 3.12, 3.51, 4, 5, 6, 7, 8, 8.4, 8.82];
  const shape = (r, y) => [r * (0.433 - 0.041 * ease((y - 5.6) / 3) - 0.028 * ease((4 - y) / 1.2)), y - 0.41 * r * r];
  band(0, 1, bars, shape, steel, 0.004, 8);
  band(0, 1, bars.slice(1, -1), (u, t) => shape(u * 0.976, t), ink, 0.007, 8);
  for (let i = 0; i < 5; i++) {
    const top = 3.701 + i * 0.922;
    band(0, 1, [top, top + 0.122], (u, t) => shape(u * 0.94, t), 0x56606c, 0.011, 7);
  }
  // Lower full-width intake, vertical air curtains and a body colour bridge.
  const intake = (u, v) => [u * (0.365 + 0.104 * ease((v - 12) / 5) - 0.024 * ease((v - 17.14) / 1.21)), v - 0.33 * u * u];
  band(0, 1, [12.52, 13, 14, 15, 16, 17, 18, 18.62], intake, ink, 0.006, 10);
  for (const i of [13.44, 14.65, 15.78, 16.94]) band(0, 1, [i, i + 0.169], (u, t) => intake(0.957 * u, t), slate, 0.011, 6);
  const cheek = (u, v) => {
    const w = (v - 10.5) / 7;
    return [mix(0.703 - 0.169 * w + 0.017 * Math.cos(w * 6), 0.793 + 0.027 * w - 0.047 * w ** 5, u), v - 0.39 * u];
  };
  band(0, 1, [11.071, 11.28, 12, 13, 14, 15, 16, 17.4, 17.721], cheek, black, 0.006, 6);
  band(0, 1, [11.28, 12, 13, 14, 15, 16, 17.4], (u, v) => cheek(u * 0.75 + 0.087, v), ink, 0.009, 5);
  band(0, 1, [11.38, 12, 13, 14, 15, 16.27], (u, v) => cheek(0.043 + u * 0.076, v), steel, 0.013, 1);
  for (const i of [13.33, 14.38, 15.41, 16.52]) band(0, 1, [i, i + 0.132], (u, t) => cheek(0.096 + 0.654 * u, t), 0x343a41, 0.012, 4);
  patch(sweep, [18.66, 19, 20], (u, i) => f(u, i, 0.004), rubber);
  stripe(
    0.506,
    0.78,
    (u) => 17.89 - 0.31 * u,
    (u) => 18.22 - 0.28 * u,
    slate,
    0.009,
    6
  );
}
function tailLamps(mesh, s) {
  const { patch } = mesh;
  const { f, band, stripe } = panelTrim(mesh, s, -1, face);
  // A two-piece smoked housing cut into the trunk and the rear quarter.
  const outline = (u, t) => {
    const top = 5.41 - 1.09 * u - 0.273 * ease((u - 0.436) / 0.416);
    const depth = 2.231 + 1.023 * ease((u - 0.376) / 0.254) - 3.051 * ease((u - 0.736) / 0.264);
    return [u + 0.038 * t * (1 - u) - 0.12 * t * u ** 4, top + depth * t];
  };
  band(0.253, 0.974, [0, 0.27, 0.56, 0.81, 1], outline, 0x280f1a, 0.007, 16);
  const inset = (u, t) => outline(0.012 + 0.972 * u, t);
  band(0.253, 0.974, [0.068, 0.356, 0.6, 0.915], inset, 0x5e111e, 0.01, 16);
  band(0.253, 0.974, [0.12, 0.255], inset, red, 0.015, 16);
  band(0.253, 0.974, [0.34, 0.565], (u, t) => inset(0.01 + 0.577 * u, t), 0x202433, 0.012, 9);
  band(0.253, 0.974, [0.416, 0.509], (u, t) => inset(0.077 + 0.29 * u, t), chrome, 0.014, 4);
  const foot = (u) => 0.857 - 0.098 * u - 0.492 * ease((u - 0.703) / 0.201);
  band(0.253, 0.974, [0, 1], (u, t) => inset(0.009 + 0.966 * u, foot(u) - t * 0.155), red, 0.017, 16);
  band(0.253, 0.974, [0, 1], (u, t) => inset(0.018 + 0.935 * u, foot(u) - 0.143 - t * 0.057), 0xf0282d, 0.019, 15);
  for (let i = 0; i < 4; i++) band(0.253, 0.974, [0.331, 0.544], (u, t) => inset(0.605 + i * 0.037 + u * 0.021, t), 0xa92332, 0.013, 2);
  // The vertical parting intersects the lamp, then turns into the
  // recess just above the bumper, not a rectangle stuck on the deck.
  const seam = (i) => 0.535 - 0.132 * ease((i - 7.25) / 4.55);
  patch([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11.45], [-0.0027, 0.0027], (i, t) => f(seam(i) + t, i, i < 4 ? 0.004 : 0.021), ink);
  stripe(
    0.529,
    0.782,
    (u) => 14.93 - 0.51 * u,
    (u) => 15.327 - 0.546 * u,
    0x431523,
    0.008,
    8
  );
  stripe(
    0.549,
    0.766,
    (u) => 15 - 0.51 * u,
    (u) => 15.208 - 0.526 * u,
    red,
    0.011,
    8
  );
  const lower = (u) => 15.62 + 1.12 * ease((u - 0.484) / 0.33);
  patch(sweep, [0, 1, 2, 3, 4, 5], (u, t) => f(u, mix(lower(u), 20, t / 5), 0.008), black);
  stripe(
    0,
    0.457,
    (u) => 16.09 + 0.244 * u * u,
    (u) => 16.225 + 0.244 * u * u,
    steel,
    0.013,
    8
  );
  // Both returns are formed in the bumper coordinates. The lip sits
  // over an inset dark cavity, not through the curved valance.
  const tip = (a, w, h, d) => {
    const c = Math.cos(a),
      t = 0.59 + w * Math.sign(c) * Math.sqrt(Math.abs(c));
    return f(t, 17.59 + h * Math.sin(a), d);
  };
  const loop = mesh.steps(16, 0, 2 * Math.PI);
  patch(
    [
      [0.116, 1.05, 0.012],
      [0.112, 0.972, 0.022],
      [0.095, 0.749, 0.025],
    ],
    loop,
    ([w, h, d], a) => tip(a, w, h, d),
    chrome
  );
  patch(
    [
      [0.095, 0.749, 0.025],
      [0.084, 0.693, 0.016],
      [0.001, 0.005, 0.015],
    ],
    loop,
    ([w, h, d], a) => tip(a, w, h, d),
    ink
  );
  for (const x of [0.107, 0.239, 0.356]) mesh.box(s * x, 0.235, -2.104 + 0.15 * x * x, 0.012, 0.095, 0.128, ink, 0.024);
}
function wheels({ pen, patch, steps, panel }) {
  pen.bucket = 'wheel';
  const circle = steps(24, 0, Math.PI * 2);
  for (const s of sides) {
    const ring = (r, t, x) => [s * x, r * Math.cos(t), r * Math.sin(t)];
    const sweep = (rows, col) => patch(rows, circle, ([x, r], t) => ring(r, t, x), col, s > 0);
    sweep(
      [
        [0, R],
        [0.086, R],
        [0.109, 0.327],
        [0.116, 0.304],
        [0.112, 0.245],
      ],
      0x191c22
    );
    sweep(
      [
        [0.114, 0.245],
        [0.113, 0.235],
      ],
      chrome
    );
    if (s < 0) {
      // Inboard bead, uninterrupted barrel and back of the hub, no second face.
      sweep([[0.113, 0.235], [0.092, 0.226], [-0.022, 0.204]], 0x30353d);
      sweep([[-0.022, 0.204], [-0.067, 0.012]], 0x464b54);
      continue;
    }
    sweep(
      [
        [0.113, 0.235],
        [0.022, 0.204],
      ],
      ink
    );
    sweep(
      [
        [0.074, 0.175],
        [0.076, 0.043],
      ],
      0x393d44
    );
    const quad = (p, q, r, t, c) => (s > 0 ? panel(p, q, r, t, c) : panel(t, r, q, p, c));
    // Five split spokes. Machine-cut top faces above graphite webs.
    for (let j = 0; j < 5; j++) {
      const pt = (r, a, x) => ring(r, a + j * Math.PI * 0.4, x);
      for (const k of sides) {
        const p = (r, a, x) => pt(r, k * a, x);
        const spoke = (a, b, c, d, h) => (k > 0 ? quad(a, b, c, d, h) : quad(d, c, b, a, h));
        spoke(p(0.047, -0.35, 0.098), p(0.234, 0.131, 0.103), p(0.239, 0.487, 0.111), p(0.046, 0.536, 0.106), slate);
        spoke(p(0.05, 0.015, 0.11), p(0.115, 0.143, 0.114), p(0.118, 0.389, 0.112), p(0.048, 0.483, 0.117), steel);
        spoke(p(0.115, 0.143, 0.114), p(0.239, 0.314, 0.116), p(0.239, 0.436, 0.118), p(0.118, 0.343, 0.12), chrome);
        spoke(p(0.05, 0.245, 0.115), p(0.118, 0.258, 0.12), p(0.118, 0.343, 0.12), p(0.05, 0.463, 0.118), chrome);
      }
      quad(pt(0.029, -0.17, 0.123), pt(0.044, -0.108, 0.123), pt(0.044, 0.108, 0.123), pt(0.029, 0.17, 0.123), black);
      for (const t of [-0.062, 0.062])
        quad(pt(0.154, t - 0.024, 0.08), pt(0.165, t - 0.024, 0.08), pt(0.165, t + 0.024, 0.08), pt(0.154, t + 0.024, 0.08), black);
    }
    // Two-sided wheel template. Only the outboard cap of each hub is visible.
    for (const [r, x, c] of [
      [0.054, 0.121, slate],
      [0.028, 0.123, 0x7f888f],
    ]) {
      const hub = (i) => ring(r, (Math.PI * i) / 6, x);
      for (let i = 0; i < 12; i += 2) quad([s * x, 0, 0], hub(i), hub(i + 1), hub(i + 2), c);
    }
  }
}
// A single inexpensive opaque instance beyond the close-traffic threshold,
// drawn from the very same sections so the silhouette and axles stay put.
function distant({ pen, patch, steps }) {
  pen.bucket = 'far';
  const zs = [-1.57, -1.14, -0.93, -0.542, 0.097, 0.466, 0.88];
  for (const s of sides) {
    pen.joint = 0;
    patch([edgeZ[0], ...zs, edgeZ[1]], [0, 4, 12, 20], (z, i) => section(s, z, i), paint, s < 0);
    patch(zs, [0, 1], (z, u) => upper(z, u, s), paint, s < 0);
    patch([-0.93, -0.542, 0.097], [0, 1], (z, u) => roof(z, u, s), paint, s < 0);
    for (const d of sides) {
      pen.joint = 0;
      patch([0, 0.416, 0.736, 0.876, 1], [0, 5, 12, 20], (t, i) => endPoint(d, s, t, i), paint, d === s);
      patch([0, 1], [0, 0.5, 1, 2], (v, u) => bonnet(d, s, v, u), paint, d !== s);
      pen.joint = 1;
      patch(d > 0 ? [0.097, 0.466, 0.88] : [-1.57, -1.14, -0.93], [0, 0.72, 1], (z, u) => roof(z, u, s), glass, s < 0);
      patch([0.36, 0.623, 0.83], [4, 8], (t, i) => face(d, s, t, i, 0.015), d > 0 ? light : red);
      patch([0, 0.5, 0.807], [13, 19], (t, i) => face(d, s, t, i, 0.009), ink);
    }
    patch(
      zs,
      [0, 1],
      (z, t) => {
        const y = mix(sill(z), windowTop(z), t);
        return [s * glassX(y, z), y, z];
      },
      glass,
      s > 0
    );
    const ring = steps(10, 0, 2 * Math.PI);
    for (const z of axles) {
      const disc = (x, r, t) => [s * x, R + r * Math.cos(t), z + r * Math.sin(t)];
      patch([0.69, 0.904], ring, (x, t) => disc(x, R, t), black);
      patch([0.001, 0.209], ring, (r, t) => disc(0.905, r, t), steel);
      patch([0.209, R], ring, (r, t) => disc(0.905, r, t), rubber);
    }
  }
  pen.joint = 0;
}

export function buildMeridian() {
  const mesh = createCarMesh(),
    loft = tooling(mesh);
  for (const s of sides) {
    flank(mesh, loft, s);
    glazing(mesh, loft, s);
    for (const d of sides) ends(mesh, loft, d, s);
  }
  mesh.pen.bucket = 'details';
  mesh.box(0, 0.122, 0.028, 1.198, 0.024, 3.92, ink);
  mesh.box(0, 0.128, 0.03, 1.543, 0.023, 1.86, ink);
  for (const d of sides) {
    const z = d > 0 ? 1.914 : -1.9;
    mesh.box(0, 0.41, z, 1.26, 0.418, 0.207, ink);
  }
  badge(mesh, { front: [0.628, 2.229], rear: [0.924, -2.19], plate: [0.693, -2.105] });
  const cabin = meridianCabin(mesh, hinge, split);
  wheels(mesh);
  distant(mesh);
  const lamps = { front: sides.map((s) => face(1, s, 0.61, 5.5, 0.016)), rear: sides.map((s) => face(-1, s, 0.622, 7, 0.016)) };
  return finishCoach(mesh, {
    type: 'sedan',
    label: 'Meridian',
    model: 'Meridian GT',
    axles,
    track: 1.528,
    radius: R,
    size: [1.82, 1.44, 4.5],
    lamps,
    cabin,
  });
}
