// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Two front clips, spare carriers and fitted running gear. The spare is part
// of the body batch; it never spins and isn't a fifth suspension ray.
import { badge } from './coachwork.js';
const white = 0xffffff,
  coal = 0x080b10,
  vent = 0x13171c,
  graphite = 0x262b32,
  tyre = 0x171a20,
  tread = 0x20242a,
  steel = 0x666f76,
  alloy = 0xa2acb6,
  silver = 0xc3ced2,
  brass = 0xc1955a,
  red = 0xc94121,
  glass = 0x1a2a36,
  lamp = 0xc8d4d5,
  tail = 0x8b3034,
  amber = 0xed9533,
  sides = [-1, 1],
  tau = Math.PI * 2;
function circle(m, x, y, z, r, b, c, n = 24) {
  m.patch([r - b, r], m.steps(n, 0, tau), (a, t) => [x + a * Math.cos(t), y + a * Math.sin(t), z], c);
}
export function front(m, o) {
  const { face: z, trail } = o,
    end = o.spec.L / 2 - (trail ? 0 : 0.015);
  const { paint, trim, pad, box, cylinder, bar, patch, steps } = m;
  const dx = trail ? 0.535 : 0.659,
    hy = trail ? 0.914 : 0.96;
  paint();
  pad(
    0,
    trail ? 0.89 : 0.902,
    z - 0.047,
    trail ? 1.334 : 1.769,
    trail ? 0.443 : 0.519,
    0.113,
    trail ? 0.077 : 0.065,
    white,
    'z',
    0.019
  );
  trim();
  if (trail) {
    // Recessed six-slot intake. Thick continuous painted dividers, inset
    // graphite lips, angled slats and a metal skid with twin recovery eyes.
    for (let i = 0; i < 6; i++) {
      const x = (i - 2.5) * 0.124;
      pad(x, 0.884, z + 0.01, 0.09, 0.359, 0.019, 0.044, graphite);
      pad(x, 0.883, z + 0.02, 0.072, 0.333, 0.008, 0.034, coal);
      for (let j = 0; j < 8; j++) {
        const y = 0.76 + j * 0.035;
        const p = (a, b) => [x + a * 0.032, y + b * 0.003, z + 0.026];
        m.panel(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), 0x393f42);
      }
    }
    box(0, 0.591, z - 0.014, 1.292, 0.188, 0.183, coal);
    pad(0, 0.549, end - 0.157, 1.89, 0.206, 0.286, 0.059, graphite, 'z', 0.024);
    pad(0, 0.546, end - 0.009, 0.895, 0.127, 0.018, 0.02, coal);
    for (let j = -3; j <= 3; j++) box(0.105 * j, 0.541, end - 0.001, 0.016, 0.113, 0.002, graphite);
    box(0, 0.41, z + 0.054, 1.115, 0.177, 0.124, steel, 0.47);
    for (let i = -2; i <= 2; i++) box(i * 0.173, 0.411, z + 0.129, 0.092, 0.025, 0.012, coal, 0.47);
    for (const s of sides) {
      pad(s * 0.725, 0.548, end - 0.013, 0.224, 0.147, 0.022, 0.059, coal);
      cylinder(0.054, 0.012, 14, alloy, s * 0.728, 0.546, end - 0.007);
      cylinder(0.04, 0.005, 14, lamp, s * 0.728, 0.546, end - 0.0025);
      const a = s * 0.489;
      bar([a, 0.627, z + 0.137], [a, 0.712, z + 0.137], 0.022, red, 7);
      bar([a, 0.712, z + 0.137], [a, 0.712, z + 0.034], 0.022, red, 7);
      bar([a, 0.712, z + 0.034], [a, 0.647, z + 0.034], 0.022, red, 7);
      for (const e of [-1, 1]) cylinder(0.011, 0.008, 6, steel, s * 0.887, 0.545 + 0.047 * e, end - 0.005);
    }
  } else {
    // Satin horizontal bridge, vertical smoked fins and ring projectors.
    pad(0, 0.931, z + 0.016, 0.988, 0.429, 0.042, 0.087, alloy);
    pad(0, 0.931, z + 0.04, 0.959, 0.392, 0.018, 0.08, coal);
    for (let i = -7; i <= 7; i++) box(i * 0.059, 0.931, z + 0.056, 0.016, 0.354, 0.022, graphite);
    for (const d of sides) {
      box(0, 0.933 + d * 0.052, z + 0.073, 0.935, 0.042, 0.025, steel);
      box(0, 0.941 + d * 0.052, z + 0.087, 0.933, 0.012, 0.005, silver);
    }
    cylinder(0.124, 0.042, 32, coal, 0, 0.932, z + 0.087);
    circle(m, 0, 0.932, z + 0.111, 0.117, 0.012, silver);
    paint();
    pad(0, 0.55, end - 0.148, 1.88, 0.342, 0.296, 0.067, white, 'z', 0.024);
    trim();
    pad(0, 0.56, end - 0.028, 1.758, 0.236, 0.06, 0.052, coal);
    for (const s of sides) {
      box(s * 0.454, 0.557, end, 0.054, 0.233, 0.024, graphite, 0, 0, s * 0.28);
      for (let j = -1; j <= 1; j++) box(s * 0.659, 0.555 + j * 0.055, end + 0.003, 0.324, 0.016, 0.022, steel);
    }
    for (let i = -7; i <= 7; i++) box(0.056 * i, 0.555, end + 0.004, 0.014, 0.191, 0.022, graphite);
    box(0, 0.349, end - 0.099, 1.66, 0.068, 0.19, vent);
    box(0, 0.354, end - 0.014, 0.966, 0.045, 0.029, alloy);
  }
  for (const s of sides) {
    const x = s * dx;
    if (!trail) pad(x, hy, z + 0.017, 0.32, 0.348, 0.046, 0.061, vent);
    const at = z + (trail ? 0.039 : 0.068),
      rad = trail ? 0.129 : 0.142;
    cylinder(rad + 0.011, 0.078, 24, coal, x, hy, at - 0.03);
    cylinder(rad, 0.021, 24, steel, x, hy, at + 0.005);
    cylinder(rad - 0.011, 0.013, 24, glass, x, hy, at + 0.016);
    circle(m, x, hy, at + 0.024, rad - 0.022, 0.016, lamp);
    circle(m, x, hy, at + 0.026, rad - 0.048, 0.009, alloy);
    cylinder(0.052, 0.014, 18, 0x394a55, x, hy, at + 0.026);
    box(x, hy - 0.017, at + 0.036, trail ? 0.158 : 0.091, 0.012, 0.008, lamp);
    if (!trail) box(x, hy + 0.017, at + 0.036, 0.096, 0.009, 0.008, silver);
  }
  // The end of the projecting bumper, not the light grille, sets the envelope.

  return sides.map((s) => [s * dx, hy, z + (trail ? 0.083 : 0.11)]);
}

export function rear(m, o) {
  const { trail, end: z, w, belt } = o,
    back = -o.spec.L / 2 + (trail ? 0 : 0.007);
  const { paint, trim, pad, box, cylinder, bar, steps, patch } = m;
  paint();
  pad(0, (belt + 0.42) / 2, z + 0.067, w * 2 + 0.011, belt - 0.408, 0.172, 0.056, white, 'z', 0.021);
  trim();
  pad(0, 0.529, z - 0.038, trail ? 1.86 : 1.9, 0.256, 0.264, 0.059, trail ? graphite : vent, 'z', 0.021);
  pad(0, 0.394, z - 0.031, 1.57, 0.061, 0.205, 0.026, coal);
  if (!trail) {
    paint();
    box(0, 0.465, z - 0.104, 1.755, 0.094, 0.141, white);
    trim();
    box(0, 0.407, z - 0.143, 1.64, 0.024, 0.051, silver);
  }
  const xLamp = trail ? 0.735 : 0.673,
    yLamp = trail ? 0.926 : 0.675;
  for (const s of sides) {
    const x = s * xLamp;
    if (trail) {
      pad(x, yLamp, z - 0.07, 0.196, 0.288, 0.112, 0.039, vent);
      pad(x, yLamp, z - 0.13, 0.168, 0.253, 0.017, 0.035, tail);
      pad(x, yLamp, z - 0.143, 0.118, 0.198, 0.014, 0.023, 0x55131b);
      box(x, yLamp + 0.012, z - 0.154, 0.108, 0.032, 0.013, 0xd6cab6);
      box(x, yLamp - 0.037, z - 0.154, 0.108, 0.014, 0.013, tail);
      box(s * 0.759, 0.523, z - 0.171, 0.149, 0.038, 0.012, tail);
    } else {
      pad(x, yLamp, z - 0.092, 0.353, 0.142, 0.113, 0.039, coal);
      pad(x, yLamp, z - 0.154, 0.321, 0.102, 0.017, 0.029, tail);
      box(x, yLamp + 0.004, z - 0.166, 0.278, 0.035, 0.01, 0x40191b);
      box(x - s * 0.037, yLamp + 0.004, z - 0.174, 0.157, 0.014, 0.01, tail);
      box(x + s * 0.098, yLamp + 0.003, z - 0.174, 0.074, 0.026, 0.01, 0xe0e5e3);
      box(x, 0.513, z - 0.18, 0.176, 0.018, 0.012, tail);
    }
    box(s * 0.604, 0.967, z - 0.025, 0.01, 0.484, 0.016, coal);
    for (const y of [0.794, 1.129]) {
      if (s > 0) box(s * 0.596, y, z - 0.044, 0.089, 0.061, 0.058, trail ? graphite : steel);
      else if (y > 1) box(s * 0.525, y, z - 0.056, 0.129, 0.039, 0.064, trail ? vent : alloy);
    }
  }
  const y = trail ? 1.037 : 1.067;
  // Swing-away carrier with a high-mounted brake light.
  box(0, 1.27, z - 0.074, 0.107, 0.461, 0.103, vent);
  box(0, 1.526, z - 0.098, 0.359, 0.055, 0.06, coal);
  box(0, 1.527, z - 0.131, 0.31, 0.024, 0.015, tail);
  cylinder(0.205, 0.183, 20, coal, 0, y, z - 0.054);
  if (trail) {
    const mid = back + 0.151;
    const rings = [
      [0.218, -0.119],
      [0.311, -0.144],
      [0.39, -0.133],
      [0.426, -0.105],
      [0.438, -0.085],
      [0.438, 0.085],
      [0.421, 0.116],
      [0.354, 0.144],
      [0.22, 0.124],
    ];
    patch(rings, steps(32, 0, tau), ([r, d], t) => [r * Math.cos(t), y + r * Math.sin(t), mid + d], tyre);
    for (let i = 0; i < 32; i++) {
      const t = (i * tau) / 32;
      box(0.435 * Math.sin(t), y + 0.435 * Math.cos(t), mid, 0.064, 0.022, 0.241, tread, 0, i % 2 ? 0.103 : -0.103, -t);
    }
    cylinder(0.222, 0.034, 24, coal, 0, y, mid - 0.11);
    circle(m, 0, y, back + 0.016, 0.231, 0.014, brass);
    for (let i = 0; i < 7; i++) {
      const t = (tau * i) / 7;
      box(0.14 * Math.sin(t), y + 0.14 * Math.cos(t), mid - 0.138, 0.048, 0.155, 0.023, brass, 0, 0, -t);
      cylinder(0.011, 0.01, 6, alloy, 0.064 * Math.sin(t), y + 0.064 * Math.cos(t), mid - 0.145);
    }
    cylinder(0.087, 0.026, 14, vent, 0, y, back + 0.013);
    for (let i = 0; i < 19; i++) circleBolt(m, i, 19, 0.253, back + 0.024, y);
  } else {
    const mid = back + 0.143;
    patch(
      [
        [0.315, 0.14],
        [0.382, 0.126],
        [0.405, 0.09],
        [0.41, 0.076],
        [0.41, -0.085],
        [0.405, -0.119],
        [0.369, -0.134],
      ],
      steps(40, 0, tau),
      ([r, d], t) => [r * Math.cos(t), y + r * Math.sin(t), mid + d],
      steel
    );
    // The two inlaid rings used to coincide exactly with the cover face.
    cylinder(0.379, 0.03, 40, vent, 0, y, back + 0.018);
    circle(m, 0, y, back, 0.373, 0.014, silver, 36);
    circle(m, 0, y, back, 0.318, 0.006, graphite, 36);
    circle(m, 0, y, back - 0.001, 0.103, 0.007, alloy);
  }
  badge(m, {
    front: [trail ? 1.034 : 0.932, o.face + (trail ? 0.039 : 0.115)],
    rear: trail ? null : [y, back - 0.002],
    plate: [0.529, z - 0.177],
  });
  return sides.map((s) => [s * xLamp, yLamp, z - 0.173]);
}
function circleBolt(m, i, n, r, z, y) {
  const t = (tau * i) / n;
  const corner = (a, b) => [r * Math.cos(t) + a * 0.007, y + r * Math.sin(t) + b * 0.007, z];
  m.panel(corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1), steel);
}
export function rollingStock(m, o) {
  const { pen, patch, panel, box, steps } = m;
  pen.bucket = 'wheel';
  pen.joint = 0;
  const { trail, radius: R } = o,
    w = trail ? 0.148 : 0.14,
    hub = trail ? 0.231 : 0.267;
  const arc = steps(24, 0, tau);
  const rim = (x, r, t) => [x, r * Math.cos(t), r * Math.sin(t)];
  const profile = [
    [-w, hub],
    [-w - 0.004, hub + 0.046],
    [-w + 0.009, R - 0.046],
    [-w + 0.04, R - 0.012],
    [-0.096, R],
    [0.096, R],
    [w - 0.04, R - 0.012],
    [w - 0.009, R - 0.046],
    [w + 0.004, hub + 0.046],
    [w, hub],
  ];
  patch(profile, arc, ([x, r], t) => rim(x, r, t), tyre, true);
  for (const s of sides) {
    for (const [r, d, x, c] of [
      [hub + 0.013, 0.013, w, trail ? brass : alloy],
      [hub - 0.01, 0.021, w, vent],
      [hub + 0.036, 0.006, w + 0.006, graphite],
    ]) {
      patch([r - d, r], arc, (u, t) => rim(s * x, u, t), c, s < 0);
    }
    if (s < 0) {
      patch([-w, 0.047], arc, (x, t) => rim(x, hub - 0.011, t), vent);
      patch([hub - 0.011, 0.012], arc, (r, t) => rim(0.047, r, t), graphite);
      continue;
    }
    // A wheel is a single-sided template used on both ends of the axle.
    const spoke = (a, b, c, d, h) => (s > 0 ? panel(d, c, b, a, h) : panel(a, b, c, d, h));
    const disc = (a, b, c, d, h) => (s < 0 ? panel(d, c, b, a, h) : panel(a, b, c, d, h));
    patch([0.047, w], arc, (x, t) => rim(s * x, hub - 0.011, t), vent, s > 0);
    const n = trail ? 7 : 10;
    for (let i = 0; i < n; i++) {
      const t = (i * tau) / n;
      for (const f of trail ? [1] : [-1, 1]) {
        const point = (r, d, dx) => rim(s * (w + dx), r, t + d);
        spoke(
          point(0.062, -0.17, -0.021),
          point(0.069, 0.17, -0.025),
          point(hub, 0.115 * f + (trail ? 0.095 : 0.042), 0.001),
          point(hub, 0.12 * f - (trail ? 0.115 : 0.048), 0.001),
          trail ? brass : alloy
        );
      }
    }
    const core = (t) => rim(s * (w - 0.018), 0.076, t);
    const hubR = steps(16, 0, tau);
    for (let i = 0; i < 16; i += 2) disc([s * (w - 0.018), 0, 0], ...hubR.slice(i, i + 3).map(core), graphite);
    for (let i = 0; i < 6; i++) {
      const t = (tau * i) / 6;
      disc(
        ...[0, 1, 2, 3].map((j) => [
          s * (w - 0.015),
          0.048 * Math.cos(t) + 0.009 * Math.cos((j * Math.PI) / 2),
          0.048 * Math.sin(t) + 0.009 * Math.sin((j * Math.PI) / 2),
        ]),
        silver
      );
    }
    for (let i = 0; i < 32; i++) {
      const t = (tau * i) / 32;
      const lug = (x, r, a) => rim(s * x, r, t + s * a);
      const a = lug(0.025, R, -0.025),
        b = lug(0.025, R, 0.061),
        c = lug(w - 0.03, R - 0.004, 0.026),
        d = lug(w - 0.03, R - 0.004, -0.072);
      panel(a, b, c, d, tread);
      panel(d, c, lug(w - 0.002, R - 0.044, 0.026), lug(w - 0.002, R - 0.044, -0.072), i % 2 ? graphite : coal);
    }
  }
  m.cylinder(hub, 0.094, 20, coal, 0, 0, 0, m.alongX);
}
export function distant(m, o) {
  const { pen, steps, box, patch, panel, cylinder } = m;
  const { trail, w, top, belt, eave, hinge, screen, end, face, axles, track, radius: R } = o;
  pen.bucket = 'far';
  pen.joint = 0;
  box(0, (belt + 0.4) / 2, -0.495, 2 * w, belt - 0.4, hinge + 1.93, white);
  box(0, 0.838, (hinge + face) / 2, 2 * o.hoodWidth, trail ? 0.574 : 0.689, face - hinge + 0.017, white);
  const a = [end, hinge],
    b = [end + 0.05, screen];
  for (const s of sides) {
    pen.joint = 1;
    panel([s * w, belt, end], [s * w, belt, hinge], [s * top, eave, screen], [s * top, eave, b[0]], glass);
    const i = s > 0 ? 1 : 0;
    panel([-w, belt, a[i]], [w, belt, a[i]], [top, eave, b[i]], [-top, eave, b[i]], glass);
    box(s * 0.79, 0.529, 2.23, 0.298, 0.205, 0.24, graphite);
    box(s * (trail ? 0.535 : 0.659), 0.946, face + 0.031, 0.187, 0.18, 0.066, lamp);
    box(
      s * (trail ? 0.735 : 0.673),
      trail ? 0.92 : 0.686,
      end - 0.125,
      trail ? 0.139 : 0.303,
      trail ? 0.233 : 0.106,
      0.112,
      tail
    );
    pen.joint = 0;
    for (const z of [-1.172, -0.145]) box((s * (w + top)) / 2, 1.52, z, 0.114, 0.624, 0.064, white);
    pen.joint = 1;
    for (const z of axles) {
      const at = (x, r, t) => [s * x, R + r * Math.sin(t), z + r * Math.cos(t)];
      const ts = steps(8, 0, tau);
      const wheel = (t) => at(0.996, R, t);
      for (let j = 0; j < 8; j += 2) panel([s * 0.996, R, z], ...ts.slice(j, j + 3).map(wheel), tyre);
      patch([0.651, 0.996], ts, (x, t) => at(x, R, t), tyre);
      patch([R + 0.066, R + 0.125], steps(6, 0, Math.PI), (r, t) => at(1, r, t), graphite);
      for (let j = 0; j < 8; j += 2)
        panel([s * 0.998, R, z], ...ts.slice(j, j + 3).map((t) => at(0.998, 0.237, t)), trail ? brass : steel);
    }
  }
  pen.joint = trail ? 1 : 0;
  box(0, eave + 0.039, (end + screen) / 2, 2 * top + 0.041, 0.108, screen - end + 0.079, trail ? graphite : white);
  pen.joint = 1;
  box(0, 0.937, face + 0.012, 0.803, 0.379, 0.046, coal);
  box(0, 0.536, face + 0.075, 1.717, 0.247, 0.169, vent);
  box(0, 0.511, end - 0.074, 1.763, 0.232, 0.185, vent);
  cylinder(0.412, 0.299, 12, tyre, 0, 1.047, end - 0.168);
  cylinder(0.245, 0.016, 10, trail ? brass : steel, 0, 1.047, end - 0.32);
  pen.joint = 0;
}
