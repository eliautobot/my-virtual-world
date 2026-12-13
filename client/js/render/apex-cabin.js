// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Apex has a low scuttle, close wheel and two sculpted rear seats.
// Positions shared by the seat fitter, steering pivot and instrument glass.
import { carMotion } from './car-motion.js';
const ink = 0x0f1014,
  leather = 0x262930,
  insert = 0x393b42,
  aluminum = 0xa2aab4,
  titanium = 0x636974,
  ice = 0xf0f3fa,
  vermilion = 0xe34832;
const sides = [1, -1],
  offset = 0.367,
  top = 0.353,
  hub = 0.72,
  column = 0.532;

function seats({ box, pen, patch, steps, panel }) {
  const out = [],
    floor = top - 0.305,
    ring = steps(10, 0, 2 * Math.PI);
  box(0, floor - 0.007, 0, 1.309, 0.014, 2.509, ink);
  box(0, 0.328, 1.31, 1.335, 0.561, 0.09, ink);
  for (const s of sides) box(s * 0.623, 0.352, 0.982, 0.128, 0.58, 0.647, ink);
  box(0, 0.752, -1.474, 1.289, 0.128, 0.552, leather, 0.098);
  box(0, 0.371, -1.54, 1.25, 0.67, 0.065, ink);
  for (const [row, z] of [
    [0, 0.028],
    [1, -0.792],
  ])
    for (const s of sides) {
      const x = offset * s,
        driver = !row && s === 1;
      const soften = (v) => Math.sign(v) * Math.abs(v) ** 0.573;
      const shell = (profile, c) =>
        patch(profile, ring, ([h, w, l, k], a) => [x + w * soften(Math.cos(a)), top + h, z + k + l * soften(Math.sin(a))], c);
      shell(
        [
          [-0.166, 0.196, 0.196, 0],
          [-0.032, 0.224, 0.229, 0],
          [0, 0.202, 0.222, 0],
          [0, 0, 0, 0],
        ],
        leather
      );
      shell(
        [
          [-0.051, 0.199, 0.058, -0.218],
          [0.208, 0.211, 0.056, -0.241],
          [0.361, 0.218, 0.052, -0.26],
          [0.453, 0.129, 0.053, -0.261],
          [0.58, 0.116, 0.046, -0.275],
          [0.628, 0.075, 0.032, -0.28],
          [0.629, 0, 0, -0.28],
        ],
        ink
      );
      const pad = (u, h, d) => [x + u, top + h, z - 0.151 - h * 0.111 + d];
      // Upholstered bolsters, twin harness slots and a coloured seam.
      pen.joint = 7;
      for (const dir of sides) {
        const bolster = (h, u, d) => pad(dir * (u - h * 0.069), h, d);
        patch(
          [0.016, 0.204, 0.354, 0.428],
          [
            [0.132, 0],
            [0.164, 0.042],
            [0.203, 0.044],
            [0.244, -0.073],
          ],
          (h, [u, d]) => bolster(h, u, d * Math.min(1, (0.45 - h) * 9)),
          leather
        );
        patch([0.027, 0.246, 0.385], [0.169, 0.174], (h, u) => bolster(h, u, 0.047), vermilion);
        patch([0.301, 0.367], [0.056, 0.137], (h, u) => pad(dir * u, h, 0.004), titanium);
        patch([0.31, 0.358], [0.064, 0.13], (h, u) => pad(dir * u, h, 0.007), ink);
        patch([-0.143, 0.196], [0.167, 0.204], (t, u) => [x + dir * u, top + 0.033, z + t], leather);
      }
      pen.joint = 0;
      patch([0.029, 0.295], [-0.137, 0.137], (h, u) => pad(u, h, 0), insert);
      for (const h of [0.066, 0.112, 0.158, 0.204, 0.25])
        panel(pad(-0.118, h, 0.002), pad(0.118, h, 0.002), pad(0.118, h + 0.005, 0.002), pad(-0.118, h + 0.005, 0.002), titanium);
      patch([0.408, 0.484, 0.583, 0.602], [-0.096, 0, 0.096], (h, u) => pad(u, h, -0.014 - 0.133 * Math.abs(u)), leather);
      for (const d of sides)
        panel(pad(0, 0.571, -0.014), pad(0.037 * d, 0.531, -0.014), pad(0.018 * d, 0.531, -0.014), pad(0, 0.551, -0.014), vermilion);
      out.push({
        role: driver ? 'driver' : 'passenger',
        row,
        side: s,
        x,
        top,
        back: z - 0.142,
        front: z + 0.226,
        room: 0.525,
        tilt: -0.105,
        lining: row ? 1.144 : 1.19,
        floor,
        carDoor: true,
        coupe: true,
        soleSlack: 0,
        wallIn: 0.277,
        toeStop: row ? 0.07 : 1.235,
        kneeStop: row ? -0.339 : 0.69,
        ...(driver ? { wheel: { x, y: hub, z: column, r: 0.173 } } : {}),
      });
    }
  return out;
}

function steering({ pen, patch, steps, box, cylinder, panel }) {
  const p = (x, y, z) => [offset + x, hub + y, column + z];
  const knob = (x, y, z, r, l, c, n = 12) => cylinder(r, l, n, c, ...p(x, y, z));
  const block = (x, y, z, w, h, l, c) => box(...p(x, y, z), w, h, l, c);
  knob(0, -0.036, 0.106, 0.054, 0.172, ink);
  for (const s of sides) {
    const paddle = (u, y) => p(s * (0.137 - y * y * 1.163 + u), y, 0.043 - u * 0.19);
    patch([-0.053, 0.021, 0.064, 0.112], [-0.013, 0.013], (y, u) => paddle(u, y), aluminum);
    block(0.131 * s, 0.066, 0.038, 0.013, 0.002, 0.002, ink);
    if (s < 0) block(0.131 * s, 0.066, 0.038, 0.002, 0.013, 0.002, ink);
    block(0.126 * s, -0.013, 0.093, 0.197, 0.011, 0.011, leather);
    block(0.209 * s, -0.013, 0.093, 0.05, 0.023, 0.022, insert);
    block(0.221 * s, -0.013, 0.093, 0.004, 0.024, 0.023, titanium);
  }
  pen.joint = 5;
  const loop = steps(7, 0, 2 * Math.PI);
  const rim = (t, a, b = 0) => {
    const c = Math.cos(t),
      d = Math.sin(t),
      thumb = Math.exp(-(((Math.abs(t) - 1.176) / 0.254) ** 2));
    const tube = 0.0179 + 0.004 * thumb + b;
    const r = 0.173 + tube * Math.cos(a) - 0.005 * thumb;
    return p(d * r, c * r, tube * Math.sin(a));
  };
  patch(steps(40, -Math.PI, Math.PI), loop, (t, a) => rim(t, a), leather);
  patch([-0.055, 0.055], loop, (t, a) => rim(t, a, 0.0018), vermilion);
  for (const s of sides) {
    const f = (x, y, z) => p(x * s, y, z);
    patch(
      [
        [0.037, 0.028, -0.052],
        [0.072, 0.025, -0.037],
        [0.133, 0.023, -0.027],
        [0.164, 0.039, -0.043],
      ],
      [
        [0, -0.012],
        [0.129, -0.021],
        [0.887, -0.02],
        [1, 0.004],
      ],
      ([x, a, b], [t, z]) => f(x, a + (b - a) * t, z),
      insert
    );
    panel(f(0.044, -0.024, -0.022), f(0.141, -0.017, -0.022), f(0.144, -0.025, -0.022), f(0.051, -0.042, -0.015), aluminum);
    panel(f(0.043, -0.035, -0.012), f(0.011, -0.159, -0.008), f(0.029, -0.164, -0.008), f(0.059, -0.034, -0.012), titanium);
    panel(f(0.035, -0.052, -0.017), f(0.012, -0.159, -0.013), f(0.02, -0.16, -0.013), f(0.044, -0.051, -0.02), aluminum);
    knob(0.087 * s, -0.001, -0.021, 0.018, 0.009, aluminum, 10);
    knob(0.087 * s, -0.001, -0.027, 0.015, 0.005, ink, 10);
    block(0.088 * s, -0.001, -0.031, 0.019, 0.008, 0.007, titanium);
    for (const y of [-0.007, 0.008]) block(0.123 * s, y, -0.023, 0.012, 0.002, 0.003, ice);
    block(0.123 * s, 0.008, -0.023, 0.002, 0.012, 0.003, ice);
  }
  knob(0, 0, 0.004, 0.065, 0.05, ink, 20);
  knob(0, 0, -0.023, 0.063, 0.012, titanium, 18);
  knob(0, 0, -0.029, 0.06, 0.009, leather, 18);
  for (const s of sides) {
    panel(p(0, 0.024, -0.036), p(0.026 * s, -0.014, -0.036), p(0.016 * s, -0.014, -0.036), p(0, 0.008, -0.036), aluminum);
    panel(p(0, -0.001, -0.036), p(0.009 * s, -0.014, -0.036), p(0.004 * s, -0.014, -0.036), p(0, -0.008, -0.036), vermilion);
  }
  block(-0.083, -0.039, 0, 0.034, 0.059, 0.015, leather);
  knob(-0.086, -0.065, -0.009, 0.025, 0.026, ink);
  knob(-0.086, -0.065, -0.024, 0.021, 0.004, aluminum);
  knob(-0.086, -0.065, -0.028, 0.018, 0.006, leather);
  block(-0.086, -0.058, -0.032, 0.004, 0.02, 0.005, vermilion);
  pen.joint = 0;
}

export function apexCabin(mesh, hinge) {
  const { pen, steps, patch, box, bar, cylinder } = mesh;
  pen.bucket = 'details';
  pen.joint = 0;
  const places = seats(mesh),
    panels = [];
  const dash = (rows, c) => patch(steps(14, -0.677, 0.677), rows, (x, [y, z]) => [x, y - 0.046 * x * x, z - 0.133 * x * x], c);
  dash(
    [
      [0.268, 1.223],
      [0.484, 0.889],
      [0.571, 0.787],
      [0.696, 0.752],
      [0.775, 0.751],
      [0.806, 0.788],
      [0.816, 0.923],
      [0.724, 1.343],
    ],
    leather
  );
  pen.joint = 6;
  dash(
    [
      [0.566, 0.781],
      [0.637, 0.737],
      [0.705, 0.736],
    ],
    insert
  );
  pen.joint = 0;
  dash(
    [
      [0.693, 0.729],
      [0.758, 0.732],
    ],
    ink
  );
  dash(
    [
      [0.775, 0.749],
      [0.78, 0.75],
    ],
    vermilion
  );
  dash(
    [
      [0.676, 0.727],
      [0.682, 0.727],
    ],
    aluminum
  );
  const panel = (type, x, y, z, w, h) => {
    box(x, y, z + 0.02, w + 0.019, h + 0.017, 0.035, titanium);
    box(x, y, z + 0.006, w + 0.015, h + 0.014, 0.01, ink);
    panels.push({ type, x, y, z, w, h });
  };
  // Deep brow over a central analogue scale, flanked by two readouts.
  patch(
    steps(18, -1, 1),
    [
      [0.638, 0.756],
      [0.637, 0.766],
      [0.703, 0.773],
      [0.864, 0.757],
    ],
    (u, [z, y]) => [offset + 0.189 * u, y + 0.087 * (1 - u ** 6), z + 0.034 * u * u],
    leather
  );
  panel('cluster', offset, 0.762, 0.672, 0.323, 0.139);
  panel('apex', 0.007, 0.714, 0.653, 0.264, 0.125);
  // Recessed horizontal ventilation blades and a contrasting metal tab.
  for (const [x, y, z, w] of [
    [-0.544, 0.712, 0.677, 0.157],
    [0.606, 0.71, 0.669, 0.107],
    [-0.061, 0.593, 0.655, 0.124],
    [0.074, 0.593, 0.655, 0.124],
  ]) {
    box(x, y, z, w, 0.063, 0.048, ink);
    for (const k of [-1, 0, 1]) box(x, y + k * 0.014, z - 0.025, w - 0.014, 0.005, 0.009, insert);
    box(x, y, z - 0.035, 0.03, 0.007, 0.01, aluminum);
  }
  for (const i of [0, 1, 2, 3, 4, 5, 6]) box(-0.076 + i * 0.027, 0.544, 0.627, 0.019, 0.022, 0.031, i === 3 ? vermilion : titanium, -0.28);
  for (const s of sides) {
    cylinder(0.022, 0.019, 12, aluminum, 0.11 * s, 0.539, 0.616);
    cylinder(0.018, 0.009, 10, ink, 0.11 * s, 0.539, 0.604);
    box(0.11 * s, 0.55, 0.598, 0.003, 0.008, 0.005, ice);
    box(offset + s * 0.065, 0.146, 1.116, 0.068, 0.094, 0.019, titanium, 0.314);
  }
  box(0.546, 0.634, 0.686, 0.06, 0.063, 0.037, ink);
  cylinder(0.021, 0.019, 12, vermilion, 0.546, 0.636, 0.663);
  // Embroidered seams along both door cards and the passenger shelf.
  for (const s of sides) {
    pen.joint = s > 0 ? 1 : 2;
    for (let i = 0; i < 14; i++) {
      const z = -0.381 + 0.064 * i;
      patch([z, z + 0.045], [0.686, 0.689], (u, y) => [s * 0.657, y - 0.048 * u, u], vermilion);
    }
    pen.joint = 0;
  }
  for (let i = 0; i < 19; i++) {
    const x = -0.578 + i * 0.021;
    patch([x, x + 0.013], [0.63, 0.632], (x, y) => [x, y - 0.046 * x * x, 0.735 - 0.133 * x * x], titanium);
  }
  // Short selector, raised tunnel and hand controls.
  box(0, 0.263, 0.31, 0.208, 0.243, 0.659, ink);
  box(0, 0.386, 0.281, 0.212, 0.051, 0.63, insert, -0.034);
  box(0, 0.423, 0.093, 0.186, 0.059, 0.255, leather);
  bar([0, 0.407, 0.356], [0, 0.529, 0.312], 0.016, aluminum, 8);
  box(0, 0.524, 0.313, 0.054, 0.058, 0.068, leather, -0.316);
  for (const s of sides) {
    box(s * 0.094, 0.412, 0.36, 0.005, 0.005, 0.354, aluminum, -0.04);
    for (const z of [0.278, 0.326, 0.374, 0.422]) box(s * 0.073, 0.418, z, 0.022, 0.015, 0.029, ink);
  }
  box(0, 1.235, 0.066, 0.064, 0.025, 0.064, ink);
  bar([0, 1.243, 0.066], [0, 1.139, 0.267], 0.01, ink, 6);
  box(0, 1.126, 0.269, 0.219, 0.063, 0.025, ink, 0, -0.171);
  box(0, 1.126, 0.255, 0.207, 0.054, 0.004, 0x667483, 0, -0.171);
  steering(mesh);
  return {
    seats: places,
    motion: carMotion(0.803, hinge, -0.256, offset, hub, column),
    cockpit: { name: 'Apex GT', kind: 'apex', eye: [offset, 1.059, -0.061], aim: [offset, 0.841, 2.35], panels },
  };
}
