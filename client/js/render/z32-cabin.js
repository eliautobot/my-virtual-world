// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Low 1992 T-bar cabin. Shared metre-space seat points drive hand, foot,
// camera and door animation. Only the local driver cluster updates dynamically.
import { carMotion } from './car-motion.js';

const ink = 0x1b1c20,
  vinyl = 0x404146,
  pad = 0x525358,
  cloth = 0xb4b1ae,
  hide = 0x78767b,
  nickel = 0x94948f,
  red = 0xa73426;
const offset = 0.369,
  column = 0.479,
  hub = 0.678,
  radius = 0.169;
const sides = [1, -1];
const squash = (x) => Math.sign(x) * Math.abs(x) ** 0.55;
function buckets({ pen, patch, box, steps, skin }) {
  const seats = [],
    floor = 0.044,
    ring = steps(12, 0, 2 * Math.PI);
  box(0, floor - 0.008, 0, 1.369, 0.016, 2.496, ink);
  box(0, 0.316, 1.18, 1.296, 0.54, 0.038, ink);
  box(0, 0.389, -1.23, 1.361, 0.73, 0.078, vinyl);
  box(0, 0.742, -1.486, 1.413, 0.045, 0.686, pad, 0.057);
  for (const s of sides) {
    box(s * 0.651, 0.316, 0.957, 0.111, 0.529, 0.488, ink);
    box(s * 0.681, 0.428, -0.92, 0.156, 0.69, 0.606, pad);
    box(s * 0.673, 0.719, -0.916, 0.185, 0.121, 0.606, vinyl);
    box(s * 0.593, 0.48, -0.852, 0.05, 0.044, 0.239, hide, 0.046);
  }
  for (const [row, z] of [
    [0, 0.04],
    [1, -0.761],
  ])
    for (const s of sides) {
      const x = s * offset,
        driver = !row && s === 1,
        top = row ? 0.31 : 0.34;
      const seat = (rows, c) =>
        patch(rows, ring, ([y, w, r, d], a) => [x + w * squash(Math.cos(a)), top + y, z + d + r * squash(Math.sin(a))], c);
      seat(
        [
          [-0.177, 0.203, 0.198, 0],
          [-0.049, 0.224, 0.225, 0],
          [-0.005, 0.207, 0.224, 0],
          [0, 0, 0, 0],
        ],
        hide
      );
      seat(
        [
          [-0.065, 0.201, 0.052, -0.214],
          [0.174, 0.233, 0.072, -0.228],
          [0.356, 0.225, 0.056, -0.248],
          [0.444, 0.16, 0.045, -0.259],
          [0.451, 0, 0, -0.26],
        ],
        hide
      );
      const padPoint = (u, h, d) => [
        x + u,
        top + h,
        z - 0.139 - h * 0.137 + d + 0.017 * (u / 0.141) ** 2 + 0.018 * Math.sin(h * 8.45),
      ];
      pen.joint = 7;
      const seam = [-0.139, -0.084, 0, 0.084, 0.139];
      skin('velour', [0.398, 0.331, 0.28, 0.178, 0.11, 0.042, 0.012], seam, (y, u) => padPoint(u, y, 0.006), cloth);
      skin(
        'velour',
        [0.211, 0.144, 0.092, -0.055, -0.139],
        seam,
        (q, u) => [x + u, top + 0.007 + 0.009 * (u / 0.139) ** 2, z + q],
        cloth
      );
      for (const y of [0.113, 0.28]) patch([y, y + 0.003], seam, (h, u) => padPoint(u, h, 0.007), vinyl);
      for (const y of [0.038, 0.123])
        patch([y, y + 0.003], seam, (h, u) => [x + u, top + 0.009 + 0.009 * (u / 0.139) ** 2, z + h], vinyl);
      for (const dir of sides) {
        skin(
          'fabric',
          [0.018, 0.118, 0.22, 0.316, 0.414],
          [
            [0.127, 0.002],
            [0.163, 0.035],
            [0.192, 0.046],
            [0.217, 0.006],
            [0.224, -0.083],
          ],
          (y, [w, d]) => padPoint(dir * (w - y * 0.057), y, d * Math.min(1, (0.43 - y) * 9)),
          hide
        );
        skin(
          'fabric',
          [-0.142, 0.069, 0.198],
          [
            [0.125, 0],
            [0.17, 0.043],
            [0.2, 0.037],
            [0.216, -0.034],
          ],
          (q, [w, d]) => [x + w * dir, top + d, z + q],
          hide
        );
        if (!row) box(x + dir * 0.068, top + 0.46, z - 0.26, 0.012, 0.087, 0.012, nickel);
      }
      if (!row)
        seat(
          [
            [0.46, 0.105, 0.046, -0.262],
            [0.503, 0.131, 0.053, -0.262],
            [0.592, 0.126, 0.048, -0.27],
            [0.611, 0.087, 0.038, -0.271],
            [0.618, 0, 0, -0.272],
          ],
          hide
        );
      pen.joint = 0;
      box(x - s * 0.205, top + 0.034, z - 0.088, 0.032, 0.049, 0.05, ink, -0.37);
      box(x - s * 0.205, top + 0.058, z - 0.092, 0.022, 0.008, 0.031, red, -0.37);
      seats.push({
        role: driver ? 'driver' : 'passenger',
        row,
        side: s,
        x,
        top,
        back: z - 0.141,
        front: z + 0.225,
        room: 0.522,
        tilt: -0.116,
        lining: row ? 1.108 : 1.175,
        floor,
        carDoor: true,
        coupe: true,
        soleSlack: 0,
        wallIn: 0.275,
        toeStop: row ? 0.062 : 1.14,
        kneeStop: row ? -0.338 : 0.675,
        ...(driver ? { wheel: { x, y: hub, z: column, r: radius } } : {}),
      });
    }
  return seats;
}

function cards({ box, pen, patch, steps, skin }, hinge) {
  for (const s of sides) {
    pen.joint = s > 0 ? 1 : 2;
    const card = (x, y, z, w, h, d, c, rx = 0) => box(s * x, y, z, w, h, d, c, rx);
    const strip = (lines, c) =>
      patch(steps(6, -0.603, hinge), lines, (z, [w, h]) => [s * (w + 0.038 * z * z), h + 0.009 * z * z, z], c);
    strip(
      [
        [0.79, 0.241],
        [0.72, 0.241],
        [0.703, 0.422],
        [0.697, 0.677],
        [0.699, 0.757],
        [0.728, 0.79],
        [0.797, 0.798],
        [0.823, 0.749],
      ],
      vinyl
    );
    // A swept handle shelf rises into the end vent, over a textile insert.
    const zs = [-0.578, -0.291, -0.11, 0.143, 0.329, 0.467, 0.593, 0.684];
    const rise = (z) => 0.128 * Math.max(0, Math.min(1, (z - 0.016) * 1.96)) ** 1.62;
    skin(
      'fabric',
      [1, 0.81, 0.24, 0],
      zs,
      (t, z) => [s * (0.691 + 0.011 * z * z - 0.009 * t), 0.282 + t * (0.267 + rise(z)), z],
      0x858288
    );
    skin(
      'leather',
      [
        [0.68, 0.504],
        [0.642, 0.506],
        [0.626, 0.532],
        [0.641, 0.56],
        [0.689, 0.572],
      ],
      zs,
      ([w, y], z) => [w * s, y + rise(z), z],
      0x56585b
    );
    for (const z of [-0.596, hinge - 0.01]) card(0.768, 0.483, z, 0.098, 0.445, 0.018, ink);
    skin(
      'leather',
      [0.327, 0.373, 0.399],
      [-0.544, -0.492, -0.28, 0.142, 0.216],
      (y, z) => [s * (0.66 + 0.3 * z * z * 0.26), y, z],
      vinyl
    );
    const ring = steps(14, 0, 2 * Math.PI);
    const driver = s === 1;
    const speaker = ([r, d], a) => [s * (0.67 - d), 0.408 + r * Math.sin(a), 0.435 + r * Math.cos(a)];
    patch(
      [
        [0.099, 0],
        [0.088, 0.021],
        [0.076, 0.027],
      ],
      ring,
      speaker,
      vinyl
    );
    skin(
      'speaker',
      [
        [0.077, 0.026],
        [0, 0.023],
      ],
      ring,
      speaker,
      0xffffff,
      ([r, d], a) => [0.5 + r * 6.45 * Math.sin(a), 0.5 + r * 6.45 * Math.cos(a)]
    );
    card(0.672, 0.657, 0.476, 0.036, 0.082, 0.115, ink);
    for (const y of [0.632, 0.648, 0.664, 0.68]) card(0.65, y, 0.476, 0.012, 0.006, 0.106, pad);
    card(0.659, 0.486, 0.264, 0.021, 0.057, 0.202, ink, -0.084);
    card(0.644, 0.489, 0.277, 0.015, 0.023, 0.103, nickel, -0.08);
    for (const z of driver ? [0.05, 0.108, 0.166] : [0.134]) card(0.651, 0.563 + rise(z), z, 0.036, 0.014, 0.048, ink, -0.24);
    card(0.678, 0.299, -0.531, 0.032, 0.03, 0.065, red);
    pen.joint = 0;
    box(s * 0.727, 0.208, 0.074, 0.145, 0.101, 1.59, ink);
    box(s * 0.765, 0.257, 0.036, 0.046, 0.005, 1.074, nickel);
    box(s * 0.651, 0.465, -0.621, 0.153, 0.562, 0.045, vinyl);
  }
}
function wheel({ pen, bar, box, patch, steps, cylinder, skin }) {
  const p = (x, y, z) => [offset + x, hub + y, column + z];
  cylinder(0.04, 0.097, 16, ink, ...p(0, -0.041, 0.064));
  for (const s of sides) {
    bar(p(0.058 * s, -0.013, 0.109), p(0.223 * s, 0.027, 0.079), 0.007, ink, 7);
    box(...p(0.221 * s, 0.027, 0.078), 0.059, 0.022, 0.025, vinyl, 0, 0, 0.144 * s);
  }
  pen.joint = 5;
  skin(
    'leather',
    steps(34, 0, Math.PI * 2),
    steps(7, 0, Math.PI * 2),
    (a, t) => {
      const rr = radius + (0.016 + 0.004 * Math.max(0, Math.cos(2 * a))) * Math.sin(t);
      return p(rr * Math.cos(a), rr * Math.sin(a), 0.018 * Math.cos(t));
    },
    0x414248
  );
  for (const s of sides) {
    patch(
      [
        [0.059, 0.005, 0.033],
        [0.137, 0.014, 0.023],
        [0.168, 0.026, 0.024],
      ],
      [
        [1, 0.012],
        [1, -0.013],
        [-1, -0.013],
        [-1, 0.016],
        [1, 0.012],
      ],
      ([x, y, h], [u, t]) => p(s * x, y + h * u, t),
      vinyl
    );
    patch(
      [
        [0.061, -0.031],
        [0.076, -0.098],
        [0.095, -0.139],
      ],
      [
        [1, 0.01],
        [1, -0.014],
        [-1, -0.014],
        [-1, 0.01],
        [1, 0.01],
      ],
      ([x, y], [u, t]) => p(s * x + u * 0.016, y, t),
      ink
    );
  }
  // 1992 airbag wheel: large padded centre, narrow lower opening, two horn pads.
  const ring = steps(18, 0, 2 * Math.PI);
  const hubPoint = ([z, w, h], a) => {
    const y = squash(Math.sin(a));
    return p(w * squash(Math.cos(a)) * (0.926 + 0.111 * y), -0.039 + h * y, z);
  };
  skin(
    'leather',
    [
      [0.016, 0.107, 0.076],
      [-0.025, 0.108, 0.084],
      [-0.041, 0.099, 0.079],
      [-0.048, 0.079, 0.072],
      [-0.052, 0, 0],
    ],
    ring,
    hubPoint,
    0x56565a
  );
  for (const s of sides) {
    patch(
      [
        [0.009, -0.033],
        [0.016, -0.025],
        [0.017, -0.019],
      ],
      steps(10, 0, 2 * Math.PI),
      ([r, z], a) => p(s * (0.115 + r * squash(Math.cos(a))), 0.014 + r * squash(Math.sin(a)), z),
      pad
    );
    box(...p(0.116 * s, 0.017, -0.034), 0.017, 0.021, 0.003, ink);
  }
  skin(
    'emblem',
    [0, 0.017],
    ring,
    (r, a) => p(Math.cos(a) * r, -0.008 + r * Math.sin(a), -0.054),
    0xffffff,
    (r, a) => [0.5 - r * 29 * Math.cos(a), 0.5 - r * 29 * Math.sin(a)]
  );
  patch([-0.032, -0.035, -0.038], [-0.081, -0.047, 0, 0.047, 0.081], (y, x) => p(x, y, -0.053 + 0.46 * x * x), 0x25262a);
  skin('steering', [-0.051, -0.079], [0.048, 0, -0.048], (y, x) => p(x, y, -0.053 + 0.51 * x * x));
  pen.joint = 0;
}
export function z32Cabin(m, hinge) {
  const { box, bar, pen, patch, steps, cylinder, skin } = m;
  pen.bucket = 'details';
  pen.joint = 0;
  const seats = buckets(m);
  cards(m, hinge);
  // The pad rolls down to meet the doors, then over the glove compartment.
  const xs = steps(18, -0.718, 0.718);
  skin(
    'pad',
    [
      [0.642, 0.475],
      [0.628, 0.575],
      [0.626, 0.649],
      [0.65, 0.706],
      [0.697, 0.743],
      [0.759, 0.765],
      [0.856, 0.773],
      [0.923, 0.726],
    ],
    xs,
    ([z, y], x) => [x, y - 0.053 * x * x - 0.012 * Math.abs(x), z - 0.068 * x * x],
    0x5d5d60
  );
  const glove = ([z, y], x) => [x, y - 0.059 * x * x, z - 0.073 * x * x];
  skin(
    'fabric',
    [
      [0.654, 0.402],
      [0.613, 0.484],
      [0.61, 0.539],
      [0.62, 0.565],
      [0.626, 0.57],
    ],
    steps(7, -0.655, -0.163),
    glove,
    0x79777b
  );
  patch(
    [
      [0.62, 0.577],
      [0.62, 0.584],
    ],
    steps(7, -0.655, -0.163),
    glove,
    ink
  );
  box(-0.366, 0.519, 0.593, 0.12, 0.021, 0.012, ink);
  // Single continuous peaked binnacle with a deep dark undercut.
  const hood = (u, [z, w, h]) => [offset + w * u, 0.64 + h * Math.sqrt(Math.max(0, 1 - u ** 4)), z + 0.027 * u * u];
  patch(
    steps(20, -1, 1),
    [
      [0.684, 0.224, 0.148],
      [0.56, 0.23, 0.158],
      [0.544, 0.234, 0.165],
      [0.57, 0.242, 0.176],
      [0.761, 0.243, 0.174],
      [0.87, 0.245, 0.143],
      [0.924, 0.251, 0.092],
    ],
    hood,
    0x393a3e
  );
  box(offset, 0.703, 0.651, 0.403, 0.166, 0.094, ink);
  // Continuous lower windshield seal and both defrost grilles.
  patch(
    xs,
    [
      [0.829, 0.797],
      [0.913, 0.795],
      [0.963, 0.729],
    ],
    (x, [z, y]) => [x, y - 0.053 * x * x, z - 0.159 * x * x],
    0x28292b
  );
  for (const side of sides)
    for (const z of [0.801, 0.817, 0.833]) {
      patch(steps(6, 0.174, 0.552), [0, 0.007], (x, t) => [side * x, 0.777 - 0.061 * x * x, z + t - 0.103 * x * x], 0x242527);
    }
  const panels = [{ type: 'cluster', x: offset, y: 0.719, z: 0.596, w: 0.365, h: 0.127 }];
  for (const s of sides) {
    const x = offset + s * 0.241;
    // Switch satellites lean inward. Their ribbed barrels sit below the keys.
    const a = steps(12, 0, Math.PI * 2);
    patch(
      [
        [0.61, 0.033, 0.044],
        [0.66, 0.043, 0.063],
        [0.744, 0.042, 0.057],
        [0.765, 0.032, 0.041],
        [0.772, 0, 0],
      ],
      a,
      ([y, w, d], t) => [x + w * squash(Math.cos(t)), y, 0.602 + d * squash(Math.sin(t))],
      0x35363a
    );
    skin(s === 1 ? 'left' : 'right', [0.748, 0.7, 0.653, 0.621], [0.035, 0, -0.035], (y, u) => [
      x + u,
      y,
      0.535 + 0.055 * (y - 0.615) + 0.08 * u * u,
    ]);
    patch(
      [
        [0.631, 0.026],
        [0.57, 0.024],
        [0.546, 0.029],
        [0.53, 0.027],
        [0.53, 0],
      ],
      a,
      ([z, r], t) => [x + r * Math.cos(t), 0.591 + r * Math.sin(t), z],
      vinyl
    );
    skin(
      'stick',
      [0, 0.022],
      a,
      (r, t) => [x + r * Math.cos(t), 0.591 + r * Math.sin(t), 0.528],
      0xffffff,
      (r, t) => [0.5 - r * 22 * Math.cos(t), 0.5 - r * 22 * Math.sin(t)]
    );
    for (const z of [0.553, 0.567]) cylinder(0.0255, 0.002, 8, pad, x, 0.591, z);
    const duct = ([r, z], t) => [s * (0.633 + r * squash(Math.cos(t))), 0.676 + r * 0.63 * squash(Math.sin(t)), z];
    patch(
      [
        [0.062, 0.609],
        [0.059, 0.593],
        [0.052, 0.591],
      ],
      a,
      duct,
      pad
    );
    patch(
      [
        [0.053, 0.592],
        [0, 0.591],
      ],
      a,
      duct,
      ink
    );
    for (let j = 0; j < 4; j++) box(s * 0.633, 0.653 + 0.014 * j, 0.589, 0.088, 0.004, 0.005, pad);
  }
  // Moulded surround joining both vents, the cassette unit and open storage
  // cubby to the centre tunnel. Kept clear of the right-hand switch pod.
  const centre = ([z, y, w], u) => [-0.025 + w * u, y, z + 0.016 * u * u];
  const edges = [-1, -0.95, -0.84, 0, 0.84, 0.95, 1];
  skin(
    'leather',
    [
      [0.432, 0.347, 0.118],
      [0.482, 0.369, 0.122],
      [0.521, 0.414, 0.121],
      [0.541, 0.523, 0.118],
      [0.58, 0.643, 0.111],
      [0.623, 0.714, 0.111],
      [0.643, 0.747, 0.123],
      [0.727, 0.757, 0.122],
    ],
    edges,
    centre,
    0x878689
  );
  const grille = (x, y, w, h, z) => {
    box(x, y, z, w, h, 0.012, ink);
    for (let j = 0; j < 4; j++) box(x, y + ((j - 1.5) * h) / 4, z - 0.008, w - 0.004, 0.004, 0.011, pad);
    box(x, y - 0.004, z - 0.016, 0.018, 0.006, 0.004, nickel);
  };
  grille(-0.075, 0.663, 0.091, 0.064, 0.568);
  grille(0.025, 0.663, 0.091, 0.064, 0.568);
  patch([0.721, 0.706], [-0.106, 0.047], (y, x) => [x, y, 0.61 + (y - 0.716) * 0.76], ink);
  skin('radio', [0.597, 0.548, 0.504], [0.075, -0.025, -0.124], (y, u) => [u, y, 0.523 + 0.23 * (y - 0.534)]);
  panels.push({ type: 'z32', x: -0.025, y: 0.548, z: 0.518, w: 0.127, h: 0.02 });
  for (const x of [-0.112, 0.062]) cylinder(0.014, 0.014, 12, pad, x, 0.548, 0.517);
  box(-0.026, 0.463, 0.508, 0.191, 0.059, 0.018, ink);
  box(-0.026, 0.439, 0.494, 0.181, 0.006, 0.039, 0x333337);
  box(-0.026, 0.404, 0.481, 0.096, 0.024, 0.017, vinyl);
  for (const x of [0.308, 0.399, 0.501]) box(x, 0.136, 1.011, 0.056, 0.085, 0.018, pad, 0.38);
  patch(
    [-0.284, -0.071, 0.158, 0.34, 0.519],
    [
      [0.132, 0.123],
      [0.123, 0.313],
      [0.114, 0.342],
      [0.086, 0.352],
      [-0.086, 0.352],
      [-0.114, 0.342],
      [-0.123, 0.313],
      [-0.132, 0.123],
    ],
    (z, [x, y]) => [x, y + 0.018 * z, z],
    0x515258
  );
  skin(
    'leather',
    [
      [0.328, 0.098, 0.158],
      [0.376, 0.108, 0.164],
      [0.392, 0.097, 0.156],
      [0.398, 0, 0],
    ],
    steps(12, 0, 2 * Math.PI),
    ([y, w, d], a) => [w * squash(Math.cos(a)), y, -0.074 + d * squash(Math.sin(a))],
    0x515357
  );
  box(0, 0.354, 0.316, 0.236, 0.026, 0.378, 0x68696e);
  skin(
    'leather',
    [
      [0.367, 0.093, 0.117],
      [0.379, 0.084, 0.105],
      [0.391, 0.072, 0.08],
      [0.403, 0.071, 0.07],
      [0.411, 0.058, 0.057],
      [0.429, 0.046, 0.045],
      [0.453, 0.021, 0.019],
    ],
    steps(12, 0, 2 * Math.PI),
    ([y, w, h], a) => [-0.018 + w * squash(Math.cos(a)), y, 0.333 + h * squash(Math.sin(a))],
    0x43444a
  );
  bar([-0.018, 0.446, 0.333], [-0.018, 0.504, 0.316], 0.012, nickel, 8);
  patch(
    [
      [0.469, 0.021],
      [0.493, 0.032],
      [0.522, 0.028],
      [0.529, 0],
    ],
    steps(12, 0, 2 * Math.PI),
    ([y, r], a) => [-0.018 + r * Math.cos(a), y, 0.317 + r * Math.sin(a)],
    ink
  );
  skin(
    'shifter',
    [0, 0.019],
    steps(10, 0, Math.PI * 2),
    (r, a) => [-0.018 + r * Math.cos(a), 0.53, 0.317 + r * Math.sin(a)],
    0xffffff,
    (r, t) => [0.5 - r * 26 * Math.cos(t), 0.5 - r * 26 * Math.sin(t)]
  );
  bar([0.105, 0.365, 0.04], [0.105, 0.452, 0.244], 0.017, ink);
  bar([0.105, 0.452, 0.244], [0.105, 0.459, 0.266], 0.011, nickel);
  bar([0, 1.195, 0.076], [0, 1.089, 0.213], 0.009, ink);
  box(0, 1.083, 0.218, 0.212, 0.054, 0.028, ink, 0, -0.15);
  box(0, 1.084, 0.202, 0.204, 0.047, 0.004, 0x647282, 0, -0.15);
  wheel(m);
  return {
    seats,
    motion: carMotion(0.799, hinge, -0.25, offset, hub, column),
    cockpit: { kind: 'z32', name: '300ZX', eye: [offset, 1.043, -0.065], aim: [offset, 0.702, 2.364], panels },
  };
}
