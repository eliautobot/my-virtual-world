// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Summit: a lifted long-bed crew cab with a separate lined box. Metres, nose +Z.
// The bed, doors, fenders and bumper returns all meet on the same stations.
import { wingMirror } from './wing-mirrors.js';
import { PICKUP_CHASSIS, PICKUP_MODEL } from '../../../shared/vehicle-specs.js';
import { createCarMesh } from './car-mesh.js';
import { mix, pt, range, ease, wave, delta, curve, tooling, badge, finishCoach } from './coachwork.js';
import { summitCabin } from './summit-cabin.js';
const paint = 0xffffff,
  glass = 0x2c4055,
  tint = 0x172635,
  ink = 0x090c11,
  black = 0x15191f,
  rubber = 0x191b20,
  iron = 0x2c3138,
  graphite = 0x464d54,
  metal = 0x939da6,
  chrome = 0xcbd2d8,
  leather = 0x885339,
  copper = 0xd88038,
  lamp = 0xc8d4d5,
  stop = 0x8b3034;
// Draft the panels around the door pillars. The crew cab sits forward of
// the chassis midpoint. Hub height is relative to this lifted body datum.
const sides = [-1, 1],
  forward = 0.28,
  lift = 0.132;
const { radius: R, track, axles: contact } = PICKUP_CHASSIS;
const axles = contact.map((z) => z - forward),
  [front, rear] = axles,
  hub = R - lift,
  archWidth = 0.611,
  archHeight = 0.64;
const hinge = 1.027,
  split = -0.039,
  post = -0.928,
  wall = -1.043,
  tail = -2.911,
  nose = 2.277,
  cowl = 1.157;
const joint = (s, row) => 1 + 2 * row + (s < 0 ? 1 : 0);
const crown = curve([
  [-1.044, 1.194, 0],
  [-0.986, 1.179],
  [-0.905, 1.152],
  [-0.761, 1.129],
  [-0.213, 1.108],
  [0.617, 1.092],
  [1.155, 1.107],
  [1.738, 1.128],
  [2.277, 1.112, -0.083],
]);
const belt = (z) => (z <= wall ? 1.194 : crown(z));
const width = (z) => 0.911 + 0.08 * wave(z - front, 0.581) + 0.079 * wave(z - rear, 0.667) + 0.025 * wave(z + 2.92, 0.461);
const windowX = (z, y) => 0.837 - 0.119 * (y - 1.1) - 0.12 * (y - 1.1) ** 2 - 0.006 * z * z;
const edge = (s, z) => [s * windowX(z, belt(z)), belt(z), z];
// A flattened top on each arch, with a small bevel above the cladding.
const outline = [
  [0, 1],
  [0.218, 0.998],
  [0.474, 0.964],
  [0.664, 0.873],
  [0.827, 0.699],
  [0.951, 0.449],
  [0.994, 0.22],
  [1, 0],
  [1, -0.073],
  [1, -0.136],
];
const yRows = outline.map(([, v]) => hub + archHeight * v);
const fold = [0, 0.003, 0.017, 0.038, 0.058, 0.081, 0.109];
const start = fold.length,
  levels = range(start + yRows.length),
  bottom = levels.length - 1;
const reach = (i) => (i < start ? 0 : archWidth * outline[i - start][0]);
function section(s, z, i) {
  const w = width(z);
  if (i < start) {
    const [x, h] = edge(1, z);
    return [s * [x, mix(x, w, 0.594), w - 0.012, w - 0.001, w, w - 0.009, w - 0.013][i], h - fold[i], z];
  }
  const y = yRows[i - start],
    swell = wave(z - front, 0.701) + wave(z - rear, 0.749);
  const recess = ease((z + 0.989) / 0.339) * ease((1.112 - z) / 0.415);
  const x =
    w - 0.015 + 0.037 * swell * wave(y - 0.799, 0.317) - 0.033 * recess * wave(y - 0.504 + 0.02 * z, 0.119) - 0.048 * ease((0.441 - y) / 0.199);
  return [s * x, y, z];
}
function sideskin(mesh, loft, s) {
  const { pen, steps, box, patch } = mesh;
  const frontCut = (i) => hinge - 0.012 * Math.cos(0.339 * i);
  const mid = (i) => split + 0.011 * Math.sin(0.289 * i);
  const backCut = (i) => post + 0.047 * ease((i - 9) / 6);
  for (const [from, to, n, id] of [
    [() => tail, (i) => rear - reach(i), 4, 0],
    [(i) => rear + reach(i), backCut, 4, 0],
    [backCut, mid, 6, joint(s, 1)],
    [mid, frontCut, 7, joint(s, 0)],
    [frontCut, (i) => front - reach(i), 4, 0],
    [(i) => front + reach(i), () => nose, 4, 0],
  ]) {
    const z = (u, i) => mix(from(i), to(i), u);
    pen.bucket = 'paint';
    pen.joint = id;
    loft(
      steps(n),
      levels,
      (u, i) => section(s, z(u, i), i),
      paint,
      s < 0,
      (u, i) => delta((v) => section(s, v, i), z(u, i)),
      (u, i) => [section(s, z(u, i), Math.max(0, i - 1)), section(s, z(u, i), Math.min(bottom, i + 1))]
    );
    if (!id) continue;
    pen.bucket = 'details';
    const skin = (u, i, t) => {
      const p = section(s, z(u, i), i);
      return [mix(p[0], s * 0.796, t), p[1], p[2]];
    };
    for (const u of [0, 1]) patch(levels, [0, 1], (i, t) => skin(u, i, t), iron);
    for (const i of [0, bottom]) patch(steps(n), [0, 1], (u, t) => skin(u, i, t), black);
    patch([0, 1], levels, (u, i) => skin(u, i, 1), black);
    // Two-tone inner card, brushed pulls and a switch bank on the armrest.
    const long = id < 3,
      len = long ? 0.967 : 0.776,
      midZ = long ? 0.483 : -0.481;
    box(s * 0.79, 0.793, midZ, 0.043, 0.372, len, iron);
    box(s * 0.763, 0.891, midZ, 0.024, 0.139, len - 0.026, leather);
    box(s * 0.746, 0.965, midZ, 0.008, 0.013, len - 0.029, metal);
    box(s * 0.762, 0.731, midZ, 0.068, 0.068, len - 0.093, black);
    box(s * 0.778, 0.588, midZ, 0.038, 0.092, len - 0.132, graphite);
    box(s * 0.745, 0.888, midZ + 0.147, 0.018, 0.069, 0.173, ink);
    box(s * 0.732, 0.889, midZ + 0.155, 0.012, 0.018, 0.132, chrome, 0.074);
    for (let j = 0; j < (long ? 3 : 1); j++) box(s * 0.743, 0.767, midZ + 0.206 - 0.042 * j, 0.023, 0.01, 0.031, metal);
    // Grab handles and scalloped inserts sit on the actual shoulder.
    const handle = long ? 0.103 : -0.765;
    for (const [w, h, offset, col] of [
      [0.211, 0.071, 0.001, iron],
      [0.186, 0.048, 0.004, ink],
      [0.194, 0.03, 0.019, graphite],
      [0.145, 0.007, 0.022, metal],
    ]) {
      patch(
        steps(6, -1, 1),
        [-1, 1],
        (u, t) => {
          const v = handle + u * w * 0.5;
          return [s * (width(v) - 0.013 + offset * (1 - 0.59 * u ** 6)), belt(v) - 0.132 + t * h * 0.5 * (1 - 0.46 * u ** 6), v];
        },
        col
      );
    }
  }
  pen.bucket = 'details';
  for (const [line, id] of [
    [backCut, 1],
    [mid, 0],
    [frontCut, 0],
  ]) {
    pen.joint = joint(s, id);
    patch(
      levels,
      [-1, 1],
      (i, t) => {
        const [x, y, z] = section(s, line(i), i);
        return [x + s * 0.002, y + 0.002, z + t * 0.0027];
      },
      ink
    );
  }
  pen.joint = 0;
  // Cab-to-box gap runs the full height, clear of the rear arch.
  patch(
    levels,
    [-1, 1],
    (i, t) => {
      const [x, y, z] = section(s, wall - 0.018, i);
      return [x + s * 0.002, y + 0.002, z + t * 0.0022];
    },
    ink
  );
  if (s > 0) {
    // Flush fuel door, on the driver's bed rail only.
    patch(
      steps(20, 0, Math.PI * 2),
      [0.062, 0.067],
      (a, r) => {
        const z = -1.266 + r * Math.sin(a),
          y = 0.918 + r * Math.cos(a);
        let x;
        for (let i = 5; i < levels.length; i++) {
          const a = section(1, z, i - 1),
            b = section(1, z, i);
          if (y >= b[1]) {
            x = mix(a[0], b[0], (a[1] - y) / (a[1] - b[1]));
            break;
          }
        }
        return [x + 0.003, y, z];
      },
      iron
    );
  }
  const loop = [
    ...levels
      .slice(start)
      .reverse()
      .map((i) => [-reach(i), i]),
    ...levels.slice(start + 1).map((i) => [reach(i), i]),
  ];
  for (const z of axles) {
    // The steering tyres sweep farther inward at full lock.
    const inner = z === front ? -0.482 : -0.318;
    const lip = ([dz, i], [d, o]) => {
      const [x, y] = section(s, z + dz, i);
      return [x + s * o, y - (d * Math.max(y - hub, 0)) / archHeight, z + dz * (1 - d / archWidth)];
    };
    pen.bucket = 'paint';
    patch(
      loop,
      [
        [0, 0],
        [0.013, 0.016],
        [0.025, 0.023],
      ],
      lip,
      paint,
      s < 0
    );
    pen.bucket = 'details';
    patch(
      loop,
      [
        [0.025, 0.023],
        [0.032, 0.036],
        [0.077, 0.039],
        [0.084, 0.029],
        [0.088, inner],
      ],
      lip,
      black
    );
    patch(
      loop,
      [
        [0.033, 0.037],
        [0.039, 0.038],
      ],
      lip,
      graphite
    );
    patch(
      loop,
      [0, 1],
      (p, t) => pt(lip(p, [0.088, inner]), [s * (z === front ? 0.473 : 0.589), 0.428 + 0.11 * (yRows[p[1] - start] - hub), z + p[0] * 0.154], t),
      ink
    );
    box(s * 0.964, hub + 0.016, z - 0.173, 0.022, 0.132, 0.053, copper, 0.191);
  }
  for (const z of axles) {
    patch(
      [
        [0.718, 0.018],
        [0.906, 0],
        [0.981, 0.031],
      ],
      [
        [0.157, -0.601],
        [0.225, -0.581],
        [0.412, -0.557],
      ],
      ([x, up], [y, dz]) => [s * x, y + up, z + dz],
      black
    );
  }
  // Extruded non-slip step with two cast mounts and a bright leading edge.
  box(s * 0.779, 0.283, -0.066, 0.092, 0.101, 2.198, black);
  for (const z of [-0.669, 0.676]) box(s * 0.764, 0.222, z, 0.168, 0.072, 0.084, iron);
  const step = (z, [x, y]) => [s * (x - 0.035 * ease((Math.abs(z + 0.086) - 1.008) / 0.119)), y - 0.022, z];
  const run = [-1.193, -1.148, -1.082, 0.901, 0.999, 1.046];
  patch(
    run,
    [
      [0.79, 0.26],
      [0.996, 0.26],
      [1.017, 0.247],
      [1.017, 0.219],
      [0.996, 0.208],
      [0.79, 0.208],
      [0.79, 0.26],
    ],
    step,
    black
  );
  patch(
    run,
    [
      [1.018, 0.239],
      [1.018, 0.225],
    ],
    step,
    metal
  );
  for (let j = 0; j < 3; j++)
    patch(
      run,
      [
        [0.931 + j * 0.019, 0.261],
        [0.942 + j * 0.019, 0.261],
      ],
      step,
      graphite
    );
  // Wing badge with vertical vent.
  for (const [w, h, b, c] of [
    [0.174, 0.114, 0.003, black],
    [0.12, 0.02, 0.006, metal],
    [0.11, 0.009, 0.008, ink],
  ]) {
    patch(
      steps(4, -1, 1),
      [-1, 1],
      (u, t) => {
        const z = 1.182 + 0.5 * w * u + 0.011 * t;
        const y = belt(z) - 0.132 + t * h * 0.5 + 0.021 * (w < 0.15);
        return [s * (width(z) + 0.01 + b), y, z];
      },
      c
    );
  }
}
// The back of the cab and the front wall of the bed are distinct.
// The rear window slopes forward just enough to clear the headrests.
const aft = -0.959,
  top = 0.509,
  frontEdge = hinge - 0.012;
const rails = [
  wall,
  -1.009,
  -0.981,
  aft,
  post,
  -0.885,
  -0.823,
  -0.755,
  -0.611,
  -0.429,
  -0.263,
  -0.142,
  split,
  0.078,
  0.202,
  0.302,
  0.381,
  0.444,
  top,
  0.607,
  0.73,
  0.856,
  0.945,
  frontEdge,
  1.083,
  cowl,
];
const heights = curve([
  [wall, 1.197],
  [-1.009, 1.387],
  [aft, 1.626],
  [post, 1.632],
  [-0.836, 1.64],
  [-0.196, 1.654, 0],
  [0.173, 1.647],
  [0.314, 1.626],
  [0.444, 1.574],
  [0.607, 1.472],
  [0.945, 1.213],
  [frontEdge, 1.158],
  [cowl, 1.107],
]);
const capHeight = curve([
  [aft, 1.684, 0.64],
  [-0.895, 1.729],
  [-0.776, 1.744],
  [-0.163, 1.756, 0],
  [0.218, 1.749],
  [0.38, 1.735],
  [top, 1.694, -0.358],
  [0.741, 1.572],
  [1.02, 1.372],
  [1.325, 1.124, -0.71],
]);
const capW = curve([
  [aft, 0.72],
  [-0.803, 0.692],
  [0.18, 0.691],
  [top, 0.687],
  [0.968, 0.742],
  [cowl, 0.778],
]);
const us = [0, 0.144, 0.316, 0.489, 0.618, 0.761, 0.877, 0.945, 1],
  rounds = [0, 0.45, 0.769, 1];
const span = (lo, hi) => rails.filter((z) => z >= lo && z <= hi);
function cap(z, u, s) {
  const x = capW(z) * u;
  const off = 0.165 * ease((z - 0.327) / 0.83) + 0.017 * ease((z + 0.63) / 1.17);
  // Blend out the deep forward bow over the glass, not the roof or
  // the door frames. Keep the cowl above the raised centre stamping.
  const bow = off - 0.136 * ease((z - top) / (cowl - top));
  const w = z + bow * (1 - u * u);
  return [s * x, capHeight(w) - 0.087 * x * x, w];
}
function gutter(s, z, t) {
  const a = cap(z, 1, s),
    h = heights(z),
    b = windowX(z, h);
  return [mix(a[0], s * b, Math.sin((t * Math.PI) / 2)), mix(h, a[1], Math.cos((t * Math.PI) / 2)), z];
}
function back(s, u, t) {
  const p = pt([s * u * windowX(wall, belt(wall)), belt(wall), wall], cap(aft, u, s), t);
  p[2] -= 0.012 * (1 - u * u) * t * (1 - t);
  return p;
}
function cabTop(mesh, loft, s) {
  const { pen, box, steps, patch } = mesh;
  pen.bucket = 'paint';
  const skin = (z, u) => cap(z, u, s);
  const pane = (z, y, p = 0) => [s * (windowX(z, y) + p), y, z];
  for (const clear of [false, true]) {
    const grid = clear ? span(top, cowl) : span(aft, top);
    pen.bucket = clear ? 'glass' : 'paint';
    loft(
      grid,
      us,
      skin,
      clear ? glass : paint,
      s < 0,
      (z, u) => delta((v) => skin(v, u), z),
      (z, u) => delta((v) => skin(z, v), u)
    );
  }
  pen.bucket = 'paint';
  loft(
    span(aft, cowl),
    rounds,
    (z, t) => gutter(s, z, t),
    paint,
    s < 0,
    (z, t) => delta((v) => gutter(s, v, t), z),
    (z, t) => delta((v) => gutter(s, z, v), t)
  );
  const backPane = (u, t) => back(s, u, t);
  const bw = [0, 0.176, 0.324, 0.472, 0.621, 0.758, 0.863, 0.94, 1];
  pen.bucket = 'glass';
  loft(
    bw,
    [0, 0.25, 0.5, 0.75, 1],
    backPane,
    tint,
    s > 0,
    (u, t) => delta((v) => backPane(v, t), u),
    (u, t) => delta((v) => backPane(u, v), t)
  );
  pen.bucket = 'details';
  // Frit band around both windscreens. A framed centre pane and rubber
  // dividers are visible from the bed as well as the rear bench.
  const frit = (u, t) => {
    const p = backPane(u, t);
    p[2] -= 0.004;
    return p;
  };
  for (const [a, b] of [
    [0, 0.065],
    [0.891, 1],
  ])
    patch(bw, [a, b], frit, black);
  for (const [a, b] of [
    [0.329, 0.359],
    [0.863, 1],
  ])
    patch([a, b], [0, 0.25, 0.5, 0.75, 1], frit, black);
  pen.bucket = 'paint';
  patch(
    [0.933, 1.003],
    [0, 0.25, 0.5, 0.75, 1],
    (u, t) => {
      const p = frit(u, t);
      p[2] -= 0.003;
      return p;
    },
    paint,
    s > 0
  );
  patch(
    bw,
    [0.94, 1],
    (u, t) => {
      const p = frit(u, t);
      p[2] -= 0.003;
      return p;
    },
    paint,
    s > 0
  );
  // Fill the rounded corner above the back window where the gutter ends.
  const a = back(s, 1, 1),
    b = gutter(s, aft, 1);

  const c = back(s, 1, 0);
  if (s > 0) mesh.panel(c, a, gutter(s, aft, 0.64), b, paint);
  else mesh.panel(c, b, gutter(s, aft, 0.64), a, paint);
  pen.bucket = 'details';
  const seal = (z, u) => {
    const p = skin(z, u);
    p[1] += 0.004;
    return p;
  };
  for (const dz of [
    [top, 0.546],
    [1.128, cowl],
  ])
    patch(dz, us, seal, black);
  patch(span(top, cowl), [0.952, 1], seal, black);
  // Shallow pressings on the painted cab and a short roof drip strip.
  const roofGrid = span(-0.895, 0.444);
  const molding = (z, [u, h]) => {
    const p = skin(z, u);
    p[1] += h;
    return p;
  };
  patch(
    roofGrid,
    [
      [0.911, 0.002],
      [0.931, 0.006],
      [0.951, 0.004],
    ],
    molding,
    iron
  );
  pen.bucket = 'paint';
  for (const u of [0.179, 0.493, 0.748])
    patch(
      span(-0.885, 0.302),
      [
        [u - 0.044, 0],
        [u - 0.021, 0.008],
        [u + 0.021, 0.008],
        [u + 0.044, 0],
      ],
      (z, [v, h]) => molding(z, [v, h * ease((z + 0.885) / 0.136) * ease((0.302 - z) / 0.122)]),
      paint,
      s < 0
    );
  const rearTrim = (z, t) => pane(z, mix(belt(z) - 0.002, heights(z), t));
  for (const [a, b, id] of [
    [wall, post, 0],
    [post, split, joint(s, 1)],
    [split, frontEdge, joint(s, 0)],
    [frontEdge, cowl, 0],
  ]) {
    const rows = span(a, b);
    pen.joint = id;
    if (!id) {
      pen.bucket = 'paint';
      patch(rows, steps(4), rearTrim, paint, s > 0);
      continue;
    }
    const bottom = (z) => belt(z) + 0.024;
    const side = (z, t) => pane(z, mix(bottom(z) - 0.002, heights(z), t));
    pen.bucket = 'glass';
    loft(
      rows,
      steps(4),
      side,
      a === post ? tint : glass,
      s > 0,
      (z, t) => delta((v) => side(v, t), z),
      (z, t) => delta((v) => side(z, v), t)
    );
    pen.bucket = 'details';
    patch(rows, [0, 1], (z, t) => pane(z, mix(belt(z) - 0.002, bottom(z), t), 0.002), ink);
    for (const high of [false, true]) {
      const trim = (z, t) => pane(z, high ? heights(z) - t : bottom(z) + t, 0.005);
      patch(rows, [-0.004, 0.019], trim, black);
      if (!high) patch(rows, [-0.014, -0.007], trim, graphite);
    }
    for (const end of [a, b]) {
      const w = end === post ? 0.115 : end === frontEdge ? 0.073 : 0.047;
      const inner = end === post ? 0.016 : end === frontEdge ? -0.046 : 0;
      patch(
        steps(5),
        [0, 0.5, 1],
        (t, u) => {
          const z = end + (end === a ? 1 : -1) * u * w + inner * u * t;
          return pane(z, mix(bottom(z) - 0.004, heights(z) + 0.002, t), 0.008);
        },
        black
      );
    }
  }
  pen.joint = 0;
  pen.bucket = 'details';
  // Inner lining also seals the edge where glass and the cab meet.
  patch(
    span(aft, cowl),
    [0, 1],
    (z, t) => {
      const a = gutter(s, z, 0),
        b = gutter(s, z, 1);
      return pt([a[0] - s * 0.017, a[1] - 0.007, z], [b[0] - s * 0.024, b[1] - 0.021, z], t);
    },
    black
  );
  box(s * 0.782, 0.713, split, 0.051, 0.81, 0.08, black);
  patch(steps(5), [-0.042, 0.042], (t, u) => pane(split + u, mix(0.975, heights(split + u), t), -0.042), black);
  box(0.087 * s, 1.673, -0.977, 0.18, 0.067, 0.057, black);
  box(0.059 * s, 1.676, -1.008, 0.119, 0.028, 0.008, stop);
  box(0.145 * s, 1.676, -1.008, 0.039, 0.026, 0.008, metal);
  pen.joint = joint(s, 0);
  wingMirror(mesh, 'pickup', s);
  pen.joint = 0;
}
// Each station is a height and a centreline depth; the final column
// curls back into the matching side vertex. Lamps use these same rows.
const grille = [
  [1.14, 2.432],
  [1.122, 2.484],
  [1.09, 2.517],
  [1.047, 2.524],
  [0.998, 2.522],
  [0.945, 2.521],
  [0.884, 2.524],
  [0.82, 2.516],
  [0.752, 2.512],
  [0.697, 2.508],
  [0.649, 2.524],
  [0.597, 2.549],
  [0.525, 2.548],
  [0.461, 2.54],
  [0.394, 2.527],
  [0.336, 2.494],
  [0.29, 2.373],
];
const gate = [
  [1.194, 3.045],
  [1.16, 3.051],
  [1.127, 3.051],
  [1.071, 3.047],
  [1.004, 3.051],
  [0.963, 3.057],
  [0.924, 3.056],
  [0.891, 3.036],
  [0.828, 3.035],
  [0.742, 3.035],
  [0.694, 3.054],
  [0.628, 3.054],
  [0.589, 3.047],
  [0.567, 3.113],
  [0.475, 3.12],
  [0.373, 3.114],
  [0.317, 3.038],
];
const across = [0, 0.144, 0.278, 0.418, 0.55, 0.649, 0.709, 0.786, 0.851, 0.901, 0.945, 0.972, 0.989, 1];
const sections = [tail, nose].map((z) => levels.map((i) => section(1, z, i)));
function end(d, s, u, i) {
  const front = d > 0,
    [y, L] = (front ? grille : gate)[i],
    side = sections[front ? 1 : 0][i];
  const roll = ease((u - 0.723) / 0.277),
    z0 = front ? nose : -tail;
  const x = (1.1 * u - 0.1 * u ** 11) * mix(front ? 0.959 : 0.96, side[0], roll);
  const inset = front ? 0 : 0.072 * ease((i - 12) / 1.048) * (1 - ease((u - 0.237) / 0.102));
  const z = L - (front ? 0.102 * u * u : 0.011 * u * u + 0.057 * u ** 8) - inset;
  return [s * x, mix(y + (front ? 0.003 : 0) * u * u, side[1], roll), d * mix(z, z0, u ** 11)];
}
function outside(d, s, u, i, pad = 0) {
  const n = Math.min(Math.floor(i), bottom - 1),
    p = pt(end(d, s, u, n), end(d, s, u, n + 1), i - n);
  p[2] += d * pad;
  return p;
}
function bodyEnds(mesh, loft, d, s) {
  const { pen, patch, steps } = mesh;
  const shape = (u, i) => end(d, s, u, i);
  pen.bucket = 'paint';
  const crease = d > 0 ? 10 : 12;
  loft(
    across,
    levels.slice(d < 0 ? 1 : 0, crease + 1),
    shape,
    paint,
    d === s,
    (u, i) => delta((v) => shape(v, i), u),
    (u, i) => [shape(u, Math.max(0, i - 1)), shape(u, Math.min(bottom, i + 1))]
  );
  pen.bucket = 'details';
  if (d < 0) patch(across, [0, 1], shape, black);
  patch(across, levels.slice(crease), shape, d > 0 ? iron : black, d === s);
  if (d < 0) return;
  pen.bucket = 'paint';
  // Raised central stamping, then a crease aligned with each fender.
  const grid = [...us, ...rounds.slice(1).map((t) => 1 + t)];
  const hood = (v, u) => {
    const p = u <= 1 ? cap(cowl, u, s) : gutter(s, cowl, u - 1);
    const k = u <= 1 ? 0.833 * u : 0.833 + 0.167 * (u - 1);
    const q = pt(p, shape(k, 0), v);
    const high = 0.008 + 0.007 * (1 - ease((k - 0.371) / 0.218)) + 0.007 * wave(k - 0.694, 0.061);
    q[1] += Math.sin(v * Math.PI) * high * (1 - ease((k - 0.813) / 0.187));
    const r = ease((k - 0.94) / 0.06),
      e = edge(s, q[2]);
    q[0] = mix(q[0], e[0], r);
    q[1] = mix(q[1], e[1], r);
    return q;
  };
  const rows = steps(8);
  patch(rows, grid, hood, paint, d !== s);
  pen.bucket = 'details';
  const shut = (v, u) => {
    const q = hood(v, u);
    q[1] += 0.002;
    return q;
  };
  patch(rows, [0.945, 0.954], shut, black);
  patch([0, 0.028], us, shut, black);
}
function frontTrim({ patch, steps, box }, s) {
  const f = (u, i, b = 0.009) => outside(1, s, u, i, b);
  const span = (lo, hi, n = 6) => steps(n, lo, hi);
  // Chamfered graphite grille with two satin bars and three rows of
  // inset polygon cells, meeting C-shaped lights at either end.
  const grille = (u, r, b) => f(u * (0.507 - 0.043 * ease((r - 6) / 2.92)), r - 0.128 * u * u, b);
  patch(span(0, 1, 9), [2.48, 3, 5, 7, 8, 8.788], (u, r) => grille(u, r, 0.008), graphite);
  patch(span(0, 0.958, 9), [2.835, 3, 5, 7, 8, 8.391], (u, r) => grille(u, r, 0.013), ink);
  for (let i = 0; i < 3; i++) {
    const y = 3.245 + i * 1.852;
    for (let j = 0; j < 6; j++) {
      const c = (j + 0.492) * 0.15;
      const hex = (u, t) => grille(c + (0.071 - 0.017 * Math.abs(t)) * u, y + 0.517 + t * 0.493, 0.017);
      patch([-1, -0.71, 0.71, 1], [-1, -0.738], hex, graphite);
      patch([0.831, 1], [-0.738, 0, 0.854], hex, iron);
      patch([-1, -0.855], [-0.738, 0, 0.854], hex, iron);
    }
  }
  for (const y of [4.74, 5.374]) {
    patch(span(0, 1, 8), [y, y + 0.311], (u, i) => grille(u, i, 0.022), metal);
    patch(span(0, 1, 8), [y, y + 0.06], (u, i) => grille(u, i, 0.023), chrome);
  }
  const head = (u, t, b) => f(0.49 + u * 0.477 - 0.031 * t, 2.527 + 0.041 * u + t * (5.972 - 0.381 * u - 1.831 * u ** 6), b);
  const light = (a, b, c, d, h, col, n = 8) =>
    patch(span(a, b, n), span(c, d, Math.max(1, Math.ceil((d - c) * 5))), (u, t) => head(u, t, h), col);
  light(0, 1, 0, 1, 0.01, black, 12);
  light(0.045, 0.944, 0.071, 0.92, 0.016, 0x27323d, 11);
  light(0.08, 0.646, 0.184, 0.758, 0.018, ink);
  for (const u of [0.123, 0.38]) {
    light(u, u + 0.197, 0.232, 0.649, 0.02, graphite, 4);
    light(u + 0.019, u + 0.178, 0.276, 0.595, 0.021, 0x142032, 3);
    light(u + 0.037, u + 0.16, 0.324, 0.441, 0.023, lamp, 3);
    light(u + 0.037, u + 0.16, 0.456, 0.517, 0.023, metal, 3);
  }
  light(0.065, 0.826, 0.093, 0.184, 0.024, lamp, 10);
  light(0.691, 0.826, 0.181, 0.79, 0.024, lamp, 3);
  light(0.19, 0.826, 0.787, 0.87, 0.024, lamp, 10);
  light(0.858, 0.932, 0.209, 0.717, 0.022, 0xf39036, 3);
  light(0.052, 0.259, 0.455, 0.568, 0.025, metal, 3);
  patch(across.slice(0, -3), [1.755, 1.839], (u, i) => f(u, i, 0.003), black);
  // Lower bumper, intake slats, fog pods and brushed skid plate.
  const bumper = (u, i, b = 0.011) => f(u, i - 0.556 * u * u, b);

  patch(span(0, 0.467), [11.142, 12, 13, 13.868], (u, i) => bumper(u, i), ink);
  for (const i of [11.599, 12.345, 13.14]) patch(span(0, 0.45), [i, i + 0.143], (u, t) => bumper(u, t, 0.018), graphite);
  patch(span(0.514, 0.848), [11.117, 12, 13, 13.793], (u, i) => bumper(u, i, 0.017), black);
  patch(span(0.574, 0.746), [11.611, 12, 12.49], (u, i) => bumper(u, i, 0.022), metal);
  patch(span(0.603, 0.717), [11.871, 12.161], (u, i) => bumper(u, i, 0.027), lamp);
  patch(span(0, 0.539), [14.096, 15, 15.823], (u, i) => bumper(u, i, 0.022), metal);
  for (const u of [0.047, 0.166, 0.285]) patch([u, u + 0.054], [14.45, 14.994, 15.33], (v, i) => bumper(v, i, 0.027), iron);
  box(0.481 * s, 0.46, 2.52, 0.121, 0.045, 0.07, ink);
  box(0.481 * s, 0.446, 2.552, 0.083, 0.029, 0.03, copper);
}
function tailTrim({ patch, steps, box }, s) {
  const f = (u, i, b = 0.008) => outside(-1, s, u, i, b);
  // Reinforced trailing edge, recessed plate, outer tread and corner step.

  patch(across.slice(0, -3), [12.588, 13, 13.132], (u, i) => f(u, i, 0.007), graphite);
  for (let j = 0; j < 9; j++) {
    const x = 0.34 + j * 0.058;
    patch([x, x + 0.027], [12.654, 12.994], (u, i) => f(u, i, 0.01), iron);
  }
  patch(steps(8, 0.32, 0.887), [15.166, 15.395], (u, i) => f(u, i, 0.011), graphite);
  patch(steps(7, 0.671, 0.926), [13.599, 14, 14.708], (u, i) => f(u, i, 0.011), ink);
  patch(steps(7, 0.709, 0.885), [13.66, 13.913], (u, i) => f(u, i, 0.019), stop);
  patch([0.704, 0.711], levels.slice(0, 13), (u, i) => f(u, i, 0.004), ink);
  patch(steps(9, 0, 0.711), [11.952, 12.071], (u, i) => f(u, i, 0.007), ink);
  // Vertical wraparound lenses, continuous perimeter and white reverse bar.
  const at = (u, t, b) => f(0.731 + u * 0.25, 1.92 + t * (9.764 - 1.442 * u ** 4), b);
  const lens = (a, b, top, end, bias, col, n = 6) =>
    patch(steps(n, a, b), steps(Math.max(1, Math.ceil((end - top) * 9)), top, end), (u, t) => at(u, t, bias), col);
  lens(0, 1, 0, 1, 0.01, ink, 10);
  lens(0.039, 0.982, 0.042, 0.953, 0.017, 0x4a111b, 9);
  lens(0.136, 0.673, 0.16, 0.857, 0.022, 0x27131b);
  lens(0.112, 0.816, 0.075, 0.129, 0.024, stop);
  lens(0.686, 0.816, 0.125, 0.878, 0.026, stop, 3);
  lens(0.121, 0.816, 0.878, 0.92, 0.024, stop);
  for (let i of [0.193, 0.337, 0.673, 0.774]) lens(0.181, 0.587, i, i + 0.056, 0.029, stop, 4);
  lens(0.115, 0.614, 0.459, 0.592, 0.03, metal);
  lens(0.162, 0.597, 0.484, 0.544, 0.031, chrome);
  // The handle, camera and badge are centred above stamped lettering.
  box(0.083 * s, 1.095, -3.064, 0.167, 0.086, 0.036, black);
  box(0.081 * s, 1.102, -3.086, 0.126, 0.024, 0.009, graphite);
  box(0.798 * s, 0.357, -2.96, 0.105, 0.031, 0.112, black);
}
function stamp({ panel, box }) {
  const M = [
    [0, 0, 0, 1],
    [0, 1, 0.5, 0.43],
    [0.5, 0.43, 1, 1],
    [1, 1, 1, 0],
  ];
  const letters = [
    [
      [1, 1, 0, 1],
      [0, 1, 0, 0.5],
      [0, 0.5, 1, 0.5],
      [1, 0.5, 1, 0],
      [1, 0, 0, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [1, 0, 1, 1],
    ],
    M,
    M,
    [
      [0.5, 1, 0.5, 0],
      [0.22, 1, 0.78, 1],
      [0.22, 0, 0.78, 0],
    ],
    [
      [0, 1, 1, 1],
      [0.5, 1, 0.5, 0],
    ],
  ];
  for (const [j, glyph] of letters.entries())
    for (const [a, b, c, d] of glyph) {
      const dx = c - a,
        dy = d - b,
        k = 0.08 / Math.hypot(dx, dy);
      const p = (x, y, v, w) => [
        0.439 - j * 0.159 - 0.083 * (x + k * (v * dy + w * dx)),
        0.769 + 0.086 * (y + k * (w * dy - v * dx)),
        -3.041 + (0.006 * (j - 2.5) ** 2) / 6.25,
      ];
      panel(p(a, b, -1, -1), p(c, d, -1, 1), p(c, d, 1, 1), p(a, b, 1, -1), iron);
    }
  box(0, 1.068, -3.086, 0.028, 0.021, 0.012, metal);
  box(0, 1.068, -3.095, 0.016, 0.014, 0.009, ink);
  // Receiver below the lower step.
  box(0, 0.328, -3.04, 0.128, 0.116, 0.14, graphite);
  box(0, 0.33, -3.12, 0.081, 0.077, 0.014, ink);
}
// Load box: no roof, parcel shelf or hidden solid from the SUV. The
// liner has a real drop to the deck and rises around the wheel housings.
const floorY = 0.716,
  bedEnd = -2.944,
  bedFront = -1.102;
function bed({ pen, box, patch, bar, steps }) {
  pen.bucket = 'details';
  const center = (bedFront + bedEnd) / 2,
    len = bedFront - bedEnd;
  // Leave actual openings for the rear tyres instead of burying them
  // in a full-width floor. The same curve cuts the sidewall and the tub.
  const pod = [
    [-0.527, 0.714],
    [-0.46, 0.813],
    [-0.379, 0.921],
    [-0.265, 0.987],
    [-0.108, 1.005],
    [0.141, 1.005],
    [0.292, 0.974],
    [0.403, 0.885],
    [0.529, 0.714],
  ];
  box(0, floorY - 0.052, center, 1.222, 0.104, len + 0.061, black);
  box(0, 0.524, center, 1.249, 0.311, len + 0.151, ink);
  box(0, 0.946, bedFront + 0.031, 1.641, 0.483, 0.069, iron);
  box(0, 0.947, bedEnd - 0.037, 1.664, 0.481, 0.082, black);
  box(0, 0.548, bedEnd - 0.051, 1.487, 0.323, 0.084, ink);
  // Full-width compression ribs and a cap over the top edge of the gate.

  for (const s of sides) {
    patch(across, [0, 1], (u, t) => pt([s * 0.767 * u, 1.194, bedEnd], end(-1, s, u, 0), t), black);

    const row = [tail, -2.686, ...pod.map(([z]) => rear + z), -1.247, wall - 0.009];
    for (const [from, to] of [
      [bedEnd, rear + pod[0][0]],
      [rear + pod.at(-1)[0], bedFront],
    ])
      patch([from, to], [0.611, 0.773], (z, x) => [s * x, floorY, z], black);
    const rim = (z, [x, y]) => [s * x, y, z];
    patch(
      row,
      [
        [0.76, 1.183],
        [0.771, 1.206],
        [0.91, 1.206],
        [0.92, 1.195],
      ],
      (z, [x, y]) => rim(z, [x > 0.902 ? width(z) - (0.92 - x) - 0.012 : x, y]),
      iron
    );
    patch(row, [0, 1], (z, t) => pt(rim(z, [width(z) - 0.012, 1.195]), section(s, z, 2), t), black);
    patch(
      [[tail, 0.713], ...pod.map(([z, y]) => [rear + z, y]), [wall - 0.009, 0.713]],
      [0, 1],
      ([z, y], t) => rim(z, [0.76, mix(y, 1.183, t)]),
      iron
    );
    for (const z of [tail, wall - 0.009])
      patch(
        [0, 1],
        [
          [0.76, 1.183],
          [0.771, 1.206],
          [0.91, 1.206],
          [0.92, 1.195],
        ],
        (u, [x, y]) => rim(z, [x > 0.902 ? width(z) - (0.92 - x) - 0.012 : x, mix(1.141, y, u)]),
        black
      );
    for (const z of [bedEnd + 0.131, bedFront - 0.112]) {
      box(0.822 * s, 1.208, z, 0.067, 0.004, 0.118, ink);
      box(0.822 * s, 1.211, z, 0.053, 0.003, 0.094, graphite);
    }
    patch(
      pod,
      [
        [0.773, 0],
        [0.621, 0],
        [0.589, 0.03],
        [0.58, 0.07],
        [0.573, 1],
      ],
      ([z, y], [x, t]) => [s * x, mix(y, 0.701, t), rear + z * (1 + 0.026 * t)],
      iron
    );
    for (const z of [bedEnd + 0.118, bedFront - 0.106]) {
      box(s * 0.751, 1.028, z, 0.024, 0.061, 0.092, ink);
      bar([s * 0.714, 1.031, z - 0.032], [s * 0.714, 1.031, z + 0.032], 0.007, metal, 5);
      for (const d of sides) bar([s * 0.714, 1.031, z + d * 0.032], [s * 0.746, 1.031, z + d * 0.032], 0.006, metal, 5);
    }
    box(s * 0.748, 1.095, center, 0.021, 0.063, 0.152, black);
    box(s * 0.736, 1.095, center, 0.008, 0.032, 0.112, metal);
    for (const i of [0.711, 0.648, 0.56, 0.478, 0.39, 0.302, 0.214, 0.126, 0.038]) {
      // The two outer beads stop at each tub, resuming ahead of it.
      const spans =
        i > 0.57
          ? [
              [bedEnd + 0.034, rear - 0.556],
              [rear + 0.556, bedFront - 0.043],
            ]
          : [[bedEnd + 0.034, bedFront - 0.043]];
      for (const [from, z] of spans)
        patch(
          [from, from + 0.038, z - 0.03, z],
          [
            [i - 0.025, 0],
            [i - 0.016, 0.019],
            [i + 0.016, 0.019],
            [i + 0.025, 0],
          ],
          (v, [x, h]) => rim(v, [x, floorY + h * (v === z || v === from ? 0.021 : 1)]),
          iron
        );
      // Tapered stamped ribs instead of hidden faces behind both liners.
      for (const d of sides) {
        const face = d > 0 ? bedFront - 0.006 : bedEnd + 0.005;
        patch(
          [-0.021, 0.021],
          [
            [0.79, 0],
            [0.808, 0.01],
            [1.073, 0.01],
            [1.093, 0],
          ],
          (v, [y, h]) => [s * (i + v), y, face - d * h],
          d > 0 ? 0x343a42 : iron
        );
      }
    }
  }
}
function wheel({ pen, patch, panel, steps }) {
  pen.bucket = 'wheel';
  pen.joint = 0;
  const circle = steps(24, 0, Math.PI * 2);
  for (const s of sides) {
    const p = (r, t, x) => [s * x, r * Math.cos(t), r * Math.sin(t)];
    const strip = (rows, color, ring = circle) => patch(rows, ring, ([x, r], a) => p(r, a, x), color, s > 0);
    const quad = (a, b, c, d, col) => (s > 0 ? panel(a, b, c, d, col) : panel(a, d, c, b, col));
    strip(
      [
        [0, R - 0.009],
        [0.112, R - 0.009],
        [0.145, 0.424],
        [0.156, 0.36],
        [0.144, 0.274],
      ],
      rubber
    );
    // Recessed 20-inch barrel, a fine polished lip and a vented dark hub.
    strip(
      [
        [0.144, 0.278],
        [0.153, 0.269],
        [0.154, 0.252],
      ],
      iron
    );
    strip(
      [
        [0.154, 0.252],
        [0.154, 0.244],
      ],
      metal
    );
    // Directional shoulder blocks wrap onto the crown. Share the vertices
    // of the side and tread faces to keep the four rolling wheels cheap.
    for (let j = 0; j < 24; j++) {
      const stagger = (j % 2) * 0.041;
      patch(
        [
          [0, R, 0],
          [0.116, R, 0.084],
          [0.152, 0.43, 0.027],
          [0.156, j % 2 ? 0.39 : 0.374, 0],
        ],
        [0, 0.154],
        ([x, r, angle], u) => p(r, circle[j] + angle + u + stagger, x),
        j % 2 ? 0x22262b : 0x25292f,
        s > 0
      );
    }
    if (s < 0) {
      // Inboard bead, uninterrupted barrel and back of the hub, no second face.
      strip([[0.154, 0.244], [0.133, 0.235], [-0.069, 0.212]], 0x30353d);
      strip([[-0.069, 0.212], [-0.068, 0.012]], 0x464b54);
      continue;
    }
    strip(
      [
        [0.154, 0.244],
        [0.069, 0.212],
        [0.073, 0.064],
      ],
      ink
    );
    strip(
      [
        [0.098, 0.205],
        [0.101, 0.055],
      ],
      0x32353b,
      steps(16, 0, Math.PI * 2)
    );
    for (let i = 0; i < 6; i++) {
      const t = circle[4 * i],
        q = (r, a, x) => p(r, t + a, x);
      // Six flared spokes with a deep centre pocket and milled edges.
      quad(q(0.065, -0.41, 0.122), q(0.247, -0.287, 0.151), q(0.247, 0.243, 0.151), q(0.065, 0.393, 0.122), 0x42464b);
      quad(q(0.088, -0.295, 0.128), q(0.241, -0.259, 0.152), q(0.237, -0.165, 0.152), q(0.088, -0.119, 0.128), metal);
      quad(q(0.088, 0.084, 0.128), q(0.237, 0.149, 0.152), q(0.241, 0.22, 0.152), q(0.088, 0.28, 0.128), graphite);
      quad(q(0.046, -0.167, 0.15), q(0.066, -0.155, 0.15), q(0.066, 0.155, 0.15), q(0.046, 0.167, 0.15), metal);
    }
    for (const [r, x, c] of [
      [0.088, 0.144, iron],
      [0.037, 0.151, metal],
      [0.029, 0.153, black],
    ]) {
      const point = (i) => p(r, circle[i], x);
      for (let i = 0; i < 24; i += 4) quad([s * x, 0, 0], point(i), point(i + 2), point(i + 4), c);
    }
  }
}
// One far instance, with the gap above the bed left open. Joint 1 is a
// fixed-colour mask for glass, cladding and tyres, not a moving part.
function distant({ pen, patch, steps, panel }) {
  pen.bucket = 'far';
  const zs = [aft, post, split, 0.302, top, 0.856, cowl];
  for (const s of sides) {
    pen.joint = 0;
    patch([tail, rear, wall, post, split, frontEdge, front, nose], [0, 4, 10, bottom], (z, i) => section(s, z, i), paint, s < 0);
    for (const d of sides) {
      pen.joint = 0;
      patch([0, 0.515, 0.81, 0.933, 1], [0, 4, 11, bottom], (u, i) => end(d, s, u, i), paint, d === s);
      if (d > 0)
        patch(
          [0, 1],
          [0, 0.72, 1, 2],
          (t, u) => pt(u <= 1 ? cap(cowl, u, s) : gutter(s, cowl, u - 1), end(d, s, u <= 1 ? u * 0.833 : 1, 0), t),
          paint
        );
      pen.joint = 1;
      patch(
        d > 0 ? [0.504, 0.715, 0.889] : [0.741, 0.839, 0.938],
        d > 0 ? [3, 7] : [2, 11],
        (u, i) => outside(d, s, u, i, 0.023),
        d > 0 ? lamp : stop
      );
      patch([0, 0.477, 0.797], d > 0 ? [11, 15] : [13, 15], (u, i) => outside(d, s, u, i, 0.012), black);
      if (d > 0) patch([0, 0.478], [3, 8], (u, i) => outside(d, s, u, i, 0.018), ink);
    }
    pen.joint = 0;
    patch(zs, [0, 1], (z, t) => gutter(s, z, t), paint, s < 0);
    for (const [a, b, m, col] of [
      [aft, top, 0, paint],
      [top, cowl, 1, glass],
    ]) {
      pen.joint = m;
      patch(
        zs.filter((z) => z >= a && z <= b),
        [0, 0.782, 1],
        (z, u) => cap(z, u, s),
        col,
        s < 0
      );
    }
    patch([0, 0.867, 1], [0, 1], (u, t) => back(s, u, t), tint);
    patch(
      [wall, ...zs],
      [0, 1],
      (z, t) => {
        const y = mix(belt(z), heights(z), t);
        return [s * windowX(z, y), y, z];
      },
      glass,
      s > 0
    );
    patch(
      [tail, wall],
      [
        [0, 0.723],
        [0.75, 0.723],
        [0.75, 1.194],
        [0.843, 1.194],
      ],
      (z, [x, y]) => [s * x, y, z],
      iron
    );
    patch([0, 1], [0, 1], (u, t) => [s * 0.838 * u, 0.72 + 0.474 * t, wall], black);
    const ring = steps(10, 0, Math.PI * 2);
    for (const z of axles) {
      const disc = (x, r, t) => [s * x, hub + r * Math.cos(t), z + r * Math.sin(t)];
      patch([0.724, 1.034], ring, (x, t) => disc(x, R, t), black);
      const m = (i) => disc(1.036, 0.251, s * ring[i]);
      for (let i = 0; i < 10; i += 2) panel(disc(1.036, 0, 0), m(i), m(i + 1), m(i + 2), metal);
      patch([0.251, R], ring, (r, t) => disc(1.036, r, t), rubber);
    }
  }
  pen.joint = 0;
}

export function buildSummit() {
  const mesh = createCarMesh(),
    loft = tooling(mesh);
  for (const s of sides) {
    sideskin(mesh, loft, s);
    cabTop(mesh, loft, s);
    for (const d of sides) bodyEnds(mesh, loft, d, s);
    mesh.pen.bucket = 'details';
    frontTrim(mesh, s);
    tailTrim(mesh, s);
  }
  bed(mesh);
  stamp(mesh);
  badge(mesh, { front: [0.94, 2.547], rear: [0.974, -3.064], plate: [0.468, -3.08] });
  // Boxed rails, two crossmembers and exposed axle housings beneath
  // the lifted body. Stop the frame inside the inner tyre sidewalls.
  mesh.box(0, 0.303, -forward, 1.016, 0.099, 5.076, ink);
  for (const s of sides) {
    mesh.box(0.466 * s, 0.225, -forward, 0.107, 0.133, 5.128, black);
    for (const z of axles) {
      mesh.bar([0.506 * s, 0.196, z - 0.25], [0.706 * s, hub + 0.083, z], 0.037, graphite, 6);
      mesh.bar([0.587 * s, 0.486, z + 0.169], [0.692 * s, hub - 0.031, z], 0.031, copper, 6);
    }
  }
  for (const z of axles) {
    mesh.box(0, 0.212, z - 0.25, 1.111, 0.099, 0.114, black);
    mesh.bar([-0.806, hub, z], [0.806, hub, z], 0.065, iron, 8);
    mesh.box(0, hub - 0.043, z, 0.242, 0.231, 0.232, black);
  }
  mesh.box(0, 0.645, 1.863, 1.011, 0.709, 1.089, ink);
  const cabin = summitCabin(mesh, hinge, split, lift, forward, PICKUP_MODEL);
  wheel(mesh);
  distant(mesh);
  const lamps = { front: sides.map((s) => outside(1, s, 0.682, 4.72, 0.022)), rear: sides.map((s) => outside(-1, s, 0.813, 4.2, 0.026)) };
  // Bake the same rigid offset into both LODs, leaving the tyres
  // hub-local for steering, suspension and spin. No per-frame transforms.
  for (const bucket of ['paint', 'details', 'glass', 'far']) {
    mesh.pen.bucket = bucket;
    const { p } = mesh.stream();
    for (let i = 0; i < p.length; i += 3) {
      p[i + 1] += lift;
      p[i + 2] += forward;
    }
  }
  for (const lamp of [...lamps.front, ...lamps.rear]) {
    lamp[1] += lift;
    lamp[2] += forward;
  }
  return finishCoach(mesh, {
    type: 'suv',
    label: 'Summit',
    model: 'Summit',
    axles: contact,
    track,
    radius: R,
    size: [PICKUP_MODEL.W, PICKUP_MODEL.H, PICKUP_MODEL.L],
    lamps,
    cabin,
  });
}
