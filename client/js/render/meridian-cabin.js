// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Meridian GT: two sculpted front seats and a divided rear bench, a low
// console and paired displays. All dimensions are in the body frame.
import { carMotion } from './car-motion.js';
const sides = [1, -1],
  leather = 0xa85d39,
  saddle = 0x874128,
  piping = 0xe2af84,
  shell = 0x21252b,
  dash = 0x282d35,
  charcoal = 0x363c44,
  dark = 0x0d1016,
  black = 0x070a10,
  aluminium = 0xb8bfc6,
  steel = 0x717b87,
  ambient = 0x84daee;
const driverX = 0.389,
  seatY = 0.451,
  floor = seatY - 0.305,
  wheelY = seatY + 0.384,
  wheelZ = 0.536;
const tau = Math.PI * 2;
const soft = (t) => Math.sign(t) * Math.sqrt(Math.abs(t));

// Return the occupant constraints from the same stations as the upholstery.
// The two rows keep the stock boarding order and centre of rotation.
function upholstery({ patch, pen, steps, box, panel }) {
  const seats = [],
    ring = steps(12, 0, tau);
  for (const [row, z] of [
    [0, 0.038],
    [1, -0.797],
  ])
    for (const side of sides) {
      const driver = !row && side > 0,
        x = driverX * side;
      const pad = (sections, col) =>
        patch(sections, ring, ([y, w, d, dz], angle) => [x + w * soft(Math.cos(angle)), seatY + y, z + dz + d * soft(Math.sin(angle))], col);
      box(x, (floor + seatY - 0.091) / 2, z + 0.034, 0.344, seatY - floor - 0.091, 0.29, shell);
      pad(
        [
          [-0.117, 0.209, 0.187, 0.009],
          [-0.064, 0.26, 0.223, 0.007],
          [-0.024, 0.263, 0.225, 0.002],
        ],
        shell
      );
      pen.joint = 7;
      pad(
        [
          [-0.026, 0.264, 0.231, 0],
          [0.004, 0.245, 0.226, 0],
          [0, 0.148, 0.224, 0],
          [0, 0.001, 0.001, 0],
        ],
        saddle
      );
      pad(
        [
          [-0.047, 0.227, 0.055, -0.209],
          [0.105, 0.259, 0.063, -0.219],
          [0.307, 0.245, 0.058, -0.24],
          [0.416, 0.207, 0.058, -0.253],
          [0.454, 0.151, 0.041, -0.256],
          [0.454, 0.002, 0.002, -0.25],
        ],
        leather
      );
      pen.joint = 0;
      // Face panels, shoulder piping, calf seams and metal headrest slides.
      const inset = (u, v, d = 0) => [x + u * (0.147 - 0.017 * v), seatY + 0.024 + 0.385 * v, z - 0.141 - 0.041 * v - 0.01 * u * u + d];
      pen.joint = 6;
      patch(steps(5, -1, 1), [0, 0.5, 1], inset, saddle);
      pen.joint = 0;
      for (const s of sides) {
        const line = (t, v) => inset((0.953 + t * 0.014) * s, v, 0.001);
        panel(line(-1, 0), line(1, 0), line(1, 1), line(-1, 1), piping);
        box(x + s * 0.065, seatY + 0.475, z - 0.246, 0.014, 0.075, 0.014, steel);
        panel(
          [x + s * 0.135, seatY + 0.003, z - 0.093],
          [x + s * 0.132, seatY + 0.003, z - 0.093],
          [x + s * 0.132, seatY + 0.003, z + 0.183],
          [x + s * 0.135, seatY + 0.003, z + 0.183],
          piping
        );
      }
      for (const v of [0.21, 0.35, 0.49, 0.63, 0.77]) patch([-0.904, 0, 0.904], [v, v + 0.013], (u, t) => inset(u, t, 0.001), 0x532f26);
      pen.joint = 7;
      pad(
        [
          [0.487, 0.068, 0.032, -0.247],
          [0.506, 0.122, 0.063, -0.243],
          [0.607, 0.113, 0.063, -0.254],
          [0.646, 0.082, 0.045, -0.259],
          [0.65, 0.002, 0.002, -0.26],
        ],
        leather
      );
      pen.joint = 0;
      if (!row) {
        box(x, seatY + 0.168, z - 0.287, 0.359, 0.324, 0.047, shell, -0.105);
        box(x, seatY + 0.114, z - 0.314, 0.316, 0.119, 0.011, charcoal, -0.105);
      }
      box(x - side * 0.264, seatY - 0.004, z - 0.089, 0.038, 0.094, 0.053, dark, 0.16);
      box(x - side * 0.264, seatY + 0.044, z - 0.084, 0.034, 0.009, 0.041, 0xbc3531, 0.16);
      seats.push({
        role: driver ? 'driver' : 'passenger',
        row,
        side,
        x,
        top: seatY,
        back: z - 0.142,
        front: z + 0.226,
        room: 0.532,
        tilt: -0.105,
        lining: row ? 1.287 : 1.325,
        floor,
        carDoor: true,
        coupe: false,
        soleSlack: 0,
        wallIn: 0.666 - driverX,
        toeStop: row ? 0.07 : 1.235,
        kneeStop: row ? -0.339 : 0.69,
        ...(driver ? { wheel: { x, y: wheelY, z: wheelZ, r: 0.177 } } : {}),
      });
    }
  // Fixed centre section of rear bench.
  pen.joint = 7;
  box(0, 0.376, -0.829, 0.35, 0.148, 0.493, saddle);
  box(0, 0.654, -1.037, 0.346, 0.462, 0.167, saddle, -0.103);
  box(0, 0.642, -0.946, 0.22, 0.324, 0.03, leather, -0.103);
  pen.joint = 0;
  return seats;
}

function helm({ pen, box, cylinder, bar, patch, steps, panel }) {
  const x = driverX,
    y = wheelY,
    z = wheelZ;
  cylinder(0.039, 0.223, 10, shell, x, y, z + 0.128);
  for (const s of sides) {
    bar([x, y, z + 0.128], [x + s * 0.202, y + 0.014, z + 0.084], 0.009, black, 5);
    box(x + s * 0.194, y + 0.014, z + 0.084, 0.042, 0.027, 0.026, shell);
    box(x + s * 0.195, y + 0.015, z + 0.07, 0.009, 0.017, 0.002, aluminium);
  }
  pen.joint = 5;
  // A closed, flat-bottom grip, metal inner rim, switch pods and paddles.
  const rim = (a, r, t) => [x + r * Math.cos(a), y + Math.max(-0.154, r * Math.sin(a)), z + t];
  patch(
    steps(40, 0, tau),
    steps(7, 0, tau),
    (a, v) => {
      const r = 0.015 + 0.004 * Math.cos(a) ** 8;
      const p = rim(a, 0.163, 0);
      return [p[0] + r * Math.cos(a) * Math.cos(v), p[1] + r * Math.sin(a) * Math.cos(v), z + r * Math.sin(v)];
    },
    shell
  );
  const face = (p, s, depth) => [x + s * p[0], y + p[1], z + depth];
  const spoke = (s, a, b, c, d, h, depth) => panel(...[a, b, c, d].map((p) => face(p, s, depth)), h);
  for (const s of sides) {
    box(x + s * 0.109, y + 0.012, z + 0.053, 0.034, 0.113, 0.016, steel, 0, 0, -s * 0.16);
    box(x + s * 0.107, y + 0.051, z + 0.043, 0.019, 0.004, 0.004, aluminium);
    if (s < 0) box(x + s * 0.107, y + 0.051, z + 0.043, 0.004, 0.019, 0.004, aluminium);
    spoke(s, [0.022, 0.027], [0.152, 0.022], [0.154, -0.017], [0.038, -0.059], aluminium, -0.002);
    spoke(s, [0.021, 0.025], [0.15, 0.021], [0.148, -0.013], [0.042, -0.045], dark, -0.006);
    spoke(s, [0.02, -0.039], [0.057, -0.046], [0.025, -0.152], [0.005, -0.151], steel, 0);
    spoke(s, [0.028, -0.051], [0.048, -0.052], [0.025, -0.135], [0.012, -0.135], black, -0.003);
    box(x + s * 0.097, y - 0.003, z - 0.009, 0.069, 0.034, 0.018, shell, 0, 0, 0.089 * s);
    for (let i = 0; i < 3; i++) {
      const bx = x + s * (0.077 + i * 0.021);
      box(bx, y - 0.002, z - 0.019, 0.017, 0.021, 0.005, i === 1 ? steel : black);
      box(bx, y - 0.002, z - 0.022, 0.009, 0.002, 0.002, aluminium);
    }
  }
  cylinder(0.062, 0.043, 16, dark, x, y, z - 0.006);
  cylinder(0.057, 0.013, 16, charcoal, x, y, z - 0.032);
  cylinder(0.026, 0.004, 12, aluminium, x, y, z - 0.04);
  cylinder(0.023, 0.004, 12, black, x, y, z - 0.042);
  for (const s of sides)
    for (const [a, b] of [
      [
        [0, -0.006],
        [0.01, 0.006],
      ],
      [
        [0.01, 0.006],
        [0.019, -0.004],
      ],
    ])
      bar(face(a, s, -0.045), face(b, s, -0.045), 0.0018, aluminium, 4);
  pen.joint = 0;
}

function fascia({ box, steps, patch, bar, cylinder, mirrorMount }) {
  const panels = [];
  const display = (type, x, y, z, w, h) => {
    box(x, y, z + 0.02, w + 0.026, h + 0.019, 0.035, dark);
    box(x, y, z + 0.002, w + 0.006, h + 0.006, 0.005, black);
    panels.push({ type, x, y, z: z - 0.002, w, h });
  };
  // Cap and cowl meet the swept lower edge of the windscreen. A continuous
  // light pipe runs above the veneer and folds out to meet both door cards.
  const span = steps(14, -1, 1);
  const mould = (u, [y, z]) => [0.713 * u, y - 0.012 * u * u, z - 0.041 * u * u];
  patch(
    span,
    [
      [0.592, 0.788],
      [0.761, 0.753],
      [0.847, 0.74],
      [0.87, 0.762],
      [0.89, 0.846],
      [0.896, 1.133],
    ],
    mould,
    dash
  );
  box(0, 0.693, 0.975, 1.411, 0.31, 0.395, shell);
  box(0, 0.49, 1.245, 1.344, 0.688, 0.02, dark);
  for (const s of sides) {
    const x = driverX + s * 0.083;
    box(x, 0.236, 1.216, 0.071, 0.113, 0.016, shell, -0.31);
    for (const t of [-0.018, 0, 0.018]) box(x + t, 0.236, 1.206, 0.007, 0.095, 0.005, steel, -0.31);
  }
  patch(
    span,
    [
      [0.754, 0.747],
      [0.798, 0.739],
      [0.813, 0.737],
    ],
    mould,
    0x634538
  );
  patch(
    span,
    [
      [0.811, 0.735],
      [0.817, 0.735],
    ],
    mould,
    ambient
  );
  patch(
    span,
    [
      [0.817, 0.736],
      [0.824, 0.736],
    ],
    mould,
    steel
  );
  patch(
    span,
    [
      [0.641, 0.765],
      [0.742, 0.749],
    ],
    mould,
    saddle
  );
  patch(
    span,
    [
      [0.742, 0.747],
      [0.752, 0.747],
    ],
    mould,
    aluminium
  );
  for (const [x, w] of [
    [-0.595, 0.146],
    [0.595, 0.146],
    [0, 0.344],
  ]) {
    const z = 0.724 - 0.066 * x * x;
    box(x, 0.775, z + 0.012, w + 0.017, 0.064, 0.037, steel);
    box(x, 0.775, z, w + 0.009, 0.056, 0.02, black);
    for (const y of [0.761, 0.775, 0.789]) box(x, y, z - 0.012, w, 0.003, 0.009, charcoal);
    for (const s of sides) {
      if (!x || s > 0) box(x + s * w * 0.229, 0.775, z - 0.016, 0.033, 0.006, 0.008, aluminium);
    }
  }
  box(0, 0.774, 0.703, 0.045, 0.047, 0.019, dash);
  for (const s of sides) bar([s * 0.011, 0.765, 0.691], [0, 0.784, 0.691], 0.002, 0xea4240, 4);
  box(0, 0.765, 0.691, 0.022, 0.004, 0.003, 0xea4240);
  // The readouts sit within the wheel opening, with the map on a wider
  // freestanding centre panel. Both use the existing local instrument atlas.
  display('cluster', driverX, 0.896, 0.701, 0.334, 0.128);
  display('wide', -0.012, 0.896, 0.691, 0.369, 0.143);
  box(0.174, 0.827, 0.723, 0.804, 0.027, 0.054, shell);
  box(-0.373, 0.68, 0.742, 0.347, 0.008, 0.013, steel);
  // Climate, defrost, volume and knurled control rings.
  box(0, 0.681, 0.753, 0.362, 0.094, 0.115, shell);
  box(0, 0.681, 0.692, 0.346, 0.076, 0.016, black);
  for (const s of sides) {
    cylinder(0.029, 0.023, 12, aluminium, s * 0.141, 0.681, 0.675);
    cylinder(0.024, 0.008, 12, dark, s * 0.141, 0.681, 0.662);
    box(s * 0.141, 0.697, 0.657, 0.003, 0.009, 0.003, ambient);
    for (let n = 0; n < 3; n++) {
      const v = s * (0.022 + n * 0.035);
      box(v, 0.687, 0.68, 0.031, 0.026, 0.013, charcoal);
      box(v, 0.687, 0.672, 0.012, 0.003, 0.002, n === 1 ? ambient : aluminium);
    }
  }
  box(0, 0.656, 0.681, 0.206, 0.005, 0.011, steel);
  cylinder(0.019, 0.018, 12, steel, 0.207, 0.721, 0.717);
  cylinder(0.015, 0.012, 12, 0x822621, 0.207, 0.721, 0.705);
  // Windscreen mirror with an angled stem and thin bright lower rim.
  mirrorMount(0.2, [1.229, 0.327], shell);
  box(0, 1.196, 0.319, 0.236, 0.071, 0.029, dark, 0, -0.133);
  box(0, 1.196, 0.303, 0.221, 0.059, 0.005, steel, 0, -0.133);
  box(0.002, 1.164, 0.302, 0.18, 0.002, 0.002, aluminium, 0, -0.133);
  return panels;
}

function tunnel({ box, bar, pen }) {
  box(0, 0.338, 0.248, 0.25, 0.375, 1.036, shell);
  box(0, 0.576, 0.664, 0.291, 0.126, 0.209, shell, 0.334);
  box(0, 0.526, 0.347, 0.232, 0.017, 0.603, dark);
  for (const s of sides) box(s * 0.116, 0.531, 0.347, 0.009, 0.009, 0.627, aluminium);
  box(0, 0.563, -0.074, 0.218, 0.084, 0.362, charcoal);
  pen.joint = 7;
  box(0, 0.606, -0.074, 0.218, 0.039, 0.361, saddle);
  pen.joint = 0;
  for (const s of sides) box(s * 0.091, 0.626, -0.069, 0.003, 0.002, 0.304, piping);
  box(0.052, 0.538, 0.298, 0.085, 0.012, 0.183, steel);
  box(0.052, 0.545, 0.298, 0.074, 0.006, 0.17, black);
  box(0.052, 0.559, 0.305, 0.047, 0.046, 0.064, steel, 0.4);
  box(0.052, 0.58, 0.296, 0.051, 0.021, 0.077, shell, 0.4);
  bar([-0.052, 0.533, 0.239], [-0.052, 0.567, 0.239], 0.039, aluminium, 12);
  bar([-0.052, 0.566, 0.239], [-0.052, 0.57, 0.239], 0.032, charcoal, 12);
  for (let i = 0; i < 3; i++) box(-0.05, 0.541, 0.315 + i * 0.031, 0.071, 0.013, 0.025, steel);
  // Rear air outlets.
  box(0, 0.477, -0.276, 0.204, 0.074, 0.026, dark);
  for (let i = 0; i < 3; i++) box(0, 0.458 + i * 0.018, -0.291, 0.19, 0.004, 0.005, steel);
}

export function meridianCabin(mesh, hinge, split) {
  const { pen, box } = mesh;
  pen.bucket = 'details';
  pen.joint = 0;
  box(0, floor - 0.009, 0.004, 1.468, 0.018, 2.559, shell);
  box(0, 0.912, -1.485, 1.442, 0.064, 0.732, dash);
  box(0, 0.523, -1.155, 1.388, 0.761, 0.081, shell);
  for (const s of sides) {
    box(s * 0.658, 0.54, -1.244, 0.161, 0.746, 0.54, shell);
    box(s * 0.68, 0.486, 1.077, 0.158, 0.687, 0.414, shell);
    box(s * 0.706, 0.652, -1.395, 0.07, 0.58, 0.54, shell);
  }
  const seats = upholstery(mesh);
  const panels = fascia(mesh);
  tunnel(mesh);
  helm(mesh);
  return {
    seats,
    cockpit: { kind: 'sedan', name: 'Meridian GT', panels, eye: [driverX, seatY + 0.69, -0.072], aim: [driverX, seatY + 0.455, 2.35] },
    motion: carMotion(0.844, hinge, split, driverX, wheelY, wheelZ),
  };
}
