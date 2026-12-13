// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// 1992 300ZX: T-bar seals, glass furniture and cast 16-inch wheels.
// Handle and mirror geometry is articulated with the frameless door.
import { mix } from './coachwork.js';

const ink = 0x0b0e12,
  black = 0x191b20,
  gun = 0x424852,
  alloy = 0xa8b2bc,
  stop = 0x85252b,
  lamp = 0xd8ddd6,
  amber = 0xbd571b,
  white = 0xffffff;
const sides = [-1, 1];
const round = (x, p = 0.48) => Math.sign(x) * Math.abs(x) ** p;

export function z32Trim(m, o) {
  const { pen, patch, steps, box, bar, cylinder, skin } = m,
    { cap, mirror, wall, glass } = o;

  const loop = steps(12, 0, Math.PI * 2);
  for (const s of sides) {
    pen.bucket = 'details';
    pen.joint = 0;
    const wipe = (q, u) => {
      const p = glass(q, u);
      p[1] += 0.006;
      return mirror(p, s);
    };
    patch([0, 1], steps(9, 0.042, 0.836), (u, v) => wipe(0.727 + 0.036 * v + 0.011 * u, v), ink);
    bar(wipe(0.801, 0.57), wipe(0.75, 0.362), 0.006, ink, 5);
    // Flush pull, vertical key barrel and inset door moulding.
    pen.joint = s === 1 ? 1 : 2;
    const pull = ([w, h, lift], a) => {
      const p = wall(-0.438 + w * round(Math.cos(a)), 0.736 + h * round(Math.sin(a)));
      p[0] += lift;
      return mirror(p, s);
    };
    patch(
      [
        [0.106, 0.044, 0.004],
        [0.095, 0.035, 0.006],
        [0, 0, 0.007],
      ],
      loop,
      pull,
      ink
    );
    pen.bucket = 'paint';
    patch(
      [
        [-0.076, 0.009],
        [-0.058, 0.017],
        [0.065, 0.017],
        [0.079, 0.009],
      ],
      [
        [0.032, 0.006],
        [0.018, 0.014],
        [0.004, 0.012],
        [-0.008, 0.007],
      ],
      ([q, z], [y, d]) => {
        const p = wall(-0.432 + q, 0.737 + (y * z) / 0.017);
        p[0] += d;
        return mirror(p, s);
      },
      white,
      s < 0
    );
    pen.bucket = 'details';
    cylinder(0.011, 0.005, 8, alloy, s * 0.861, 0.726, -0.513, m.alongX);
    // The mirror stalk and shell move with the frameless door.
    const cx = 0.824 * s;
    const shoe = [
      [0.478, 0.803, 0.872],
      [0.667, 0.797, 0.815],
      [0.651, 0.766, 0.924],
    ];
    const plate = ([z, x, y], d) => [s * (x + d), y, z];
    patch([...shoe, shoe[0]], [0, 0.008], plate, black);
    for (const d of [0, 0.008]) {
      const [a, b, c] = shoe.map((v) => plate(v, d));
      m.panel(a, b, c, c, black);
    }
    pen.bucket = 'paint';
    patch(
      [
        [0.468, 0.789, 0.015],
        [0.53, 0.809, 0.038],
        [0.62, 0.806, 0.024],
        [0.633, 0.799, 0.012],
      ],
      loop,
      ([z, x, r], a) => [s * (x + r * Math.cos(a)), 0.856 + r * Math.sin(a), z],
      white,
      s > 0
    );
    const shell = ([z, w, h], a) => [cx + w * round(Math.cos(a), 0.754), 0.882 + h * round(Math.sin(a), 0.754), z];
    patch(
      [
        [0.466, 0.073, 0.046],
        [0.478, 0.076, 0.052],
        [0.523, 0.075, 0.057],
        [0.582, 0.064, 0.046],
        [0.618, 0.038, 0.028],
        [0.627, 0, 0],
      ],
      loop,
      shell,
      white,
      true
    );
    pen.bucket = 'details';
    patch(
      [
        [0.467, 0.074, 0.047],
        [0.463, 0.069, 0.044],
        [0.47, 0.06, 0.039],
      ],
      loop,
      shell,
      ink
    );
    patch(
      [
        [0.466, 0.065, 0.042],
        [0.468, 0, 0],
      ],
      loop,
      shell,
      0x7c8995
    );
    pen.joint = 0;
    skin('marker', [0.449, 0.425, 0.403], steps(5, -1.938, -1.779), (y, z) => {
      const p = wall(z, y);
      p[0] += 0.011;
      return mirror(p, s);
    });
    if (s === 1) {
      patch(
        loop,
        [0.078, 0.081],
        (a, r) => {
          const p = wall(-1.701 + r * round(Math.sin(a), 0.27), 0.704 + 0.792 * r * round(Math.cos(a), 0.26));
          p[0] += 0.003;
          return p;
        },
        black
      );
    }
    // Two rolled exhaust tips per side, inset well below the painted bumper.
    // Recessed black saddles join the silencer outlets to the valance.
    patch(
      [0.192, 0.231, 0.262],
      [0.415, 0.444, 0.524, 0.606, 0.632],
      (y, x) => [s * x, y, -2.105 - 0.035 * Math.sin((y - 0.192) * 44)],
      ink
    );
    for (const x of [0.481, 0.572]) {
      const pipe = ([z, r], a) => [s * x + r * Math.cos(a), 0.193 + r * Math.sin(a), z];
      patch(
        [
          [-2.078, 0.041],
          [-2.184, 0.039],
          [-2.202, 0.039],
          [-2.202, 0.033],
        ],
        steps(10, 0, Math.PI * 2),
        pipe,
        alloy
      );
      patch(
        [
          [-2.202, 0.033],
          [-2.167, 0.032],
          [-2.167, 0],
        ],
        steps(10, 0, Math.PI * 2),
        pipe,
        ink
      );
    }
    // No turbo wing on the US 2+2. The third stop lamp sits flush in the hatch finisher.
    const hatch = (u, t, d) => {
      const p = cap(t - 2.037, u);
      p[1] += d;
      return mirror(p, s);
    };
    patch([0, 0.064, 0.105], steps(9), (t, u) => hatch(u, t, 0.0035), black, s < 0);
    patch([0, 0.009], steps(9), (t, u) => hatch(u, 0.953, t + 0.002), ink);
    patch([0, 0.024], steps(5, 0, 0.38), (t, u) => hatch(u, t, 0.005), stop, s < 0);
    const edge = [-2.037, -2.007, -1.97, -1.922, -1.837];
    patch(edge, [0.939, 0.946], (q, u) => hatch(u, q + 2.037, 0.003), black);
    patch([0.104, 0.109], steps(9), (t, u) => hatch(u, t, 0.005), black);
    const seam = (q, u, h) => {
      const p = glass(q, u);
      p[1] += h;
      return mirror(p, s);
    };
    for (const q of [-1.471, -1.397, -1.323, -1.249, -1.175, -1.101, -1.027, -0.953])
      patch([q, q + 0.0025], steps(7, 0, 0.906), (v, u) => seam(v, u, 0.003), 0x433730);
  }
  pen.bucket = 'details';
  pen.joint = 0;
  const rearArm = (q, u) => {
    const p = glass(q, u);
    p[1] += 0.012;
    return p;
  };
  bar(rearArm(-1.784, -0.64), rearArm(-1.671, 0.07), 0.0075, black, 5);
  patch(steps(9, -0.35, 0.456), [0, 0.013], (u, t) => rearArm(-1.67 + u * 0.053 + t, u), ink);
}

// Each spoke spans part of the rim and curves down into a real opening.
// The brake face is set behind all five windows, not drawn on the wheel.
export function z32Wheels({ pen, patch, steps, skin }, radius) {
  pen.bucket = 'wheel';
  pen.joint = 0;
  const ring = steps(25, 0, Math.PI * 2);
  const wheel = ([x, r], a) => [x, r * Math.cos(a), r * Math.sin(a)];
  patch(
    [
      [-0.108, 0.279],
      [-0.098, 0.303],
      [-0.078, radius],
      [0.078, radius],
      [0.098, 0.303],
      [0.108, 0.279],
    ],
    steps(28, 0, Math.PI * 2),
    wheel,
    0x191a1e,
    true
  );
  for (const s of sides) {
    const slice = ([x, r], a) => wheel([s * x, r], a);
    const project =
      (R) =>
      ([x, r], a) => [0.5 - (s * r * Math.sin(a)) / (2 * R), 0.5 - (r * Math.cos(a)) / (2 * R)];
    skin(
      'rubber',
      [
        [0.108, 0.279],
        [0.112, 0.207],
      ],
      steps(28, 0, Math.PI * 2),
      slice,
      0x2b2b2e,
      project(0.316),
      s > 0
    );
    patch(
      [
        [0.105, 0.209],
        [0.114, 0.21],
        [0.115, 0.203],
        [0.104, 0.188],
      ],
      ring,
      slice,
      0xc8cccf,
      s > 0
    );
    skin(
      'rotor',
      [
        [0.067, 0.196],
        [0.067, 0],
      ],
      steps(15, 0, 2 * Math.PI),
      slice,
      white,
      project(0.196),
      s > 0
    );
    skin(
      'hub',
      [
        [0.107, 0.094],
        [0.11, 0],
      ],
      ring,
      slice,
      white,
      project(0.094),
      s > 0
    );
    const points = [];
    for (let i = 0; i < 5; i++) points.push([0.188, (i / 5 - 0.5) * Math.PI * 0.4, -0.931 + i * 0.3724]);
    points.push([0.188, Math.PI * 0.2, 0.931], [0.142, Math.PI * 0.2, Math.PI / 2]);
    for (let i = 0; i < 5; i++) points.push([0.094, (0.5 - i / 5) * Math.PI * 0.4, Math.PI - 0.931 + i * 0.3724]);
    points.push([0.094, -Math.PI * 0.2, Math.PI + 0.931], [0.142, -Math.PI * 0.2, -Math.PI / 2], points[0]);
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      const window = ([x, r], [rad, angle, t]) => {
        const d = r === 0 ? rad : 0.14 + 0.037 * r * round(Math.cos(t), 0.77);
        const q = a + (r === 0 ? angle : 0.406 * r * round(Math.sin(t), 0.79));
        return slice([r === 0 ? (rad > 0.16 ? 0.104 : rad < 0.1 ? 0.107 : 0.112) : x, d], q);
      };
      patch(
        [
          [0, 0],
          [0.114, 1.126],
          [0.107, 1],
        ],
        points,
        window,
        0xbac0c3,
        s > 0
      );
      patch(
        [
          [0.107, 1],
          [0.075, 0.851],
        ],
        points,
        window,
        0x727375,
        s > 0
      );
    }
  }
}
export function z32Distant({ pen, patch, steps, box }, { axles, radius }) {
  pen.bucket = 'far';
  pen.joint = 0;
  const deck = [
    [-2.25, 0.85, 0.73],
    [-1.84, 0.885, 0.876],
    [-1.23, 0.871, 0.891],
    [0.795, 0.824, 0.88],
    [1.4, 0.76, 0.884],
    [2.037, 0.558, 0.774],
    [2.253, 0.437, 0.706],
  ];
  for (const s of sides) {
    patch(
      deck,
      [
        [0, 1],
        [0.82, 1],
        [1, 0.91],
        [1, 0.55],
        [0.946, 0.21],
      ],
      ([z, h, w], [u, v]) => [s * w * u, h * v, z],
      white,
      s < 0
    );
    patch(
      [
        [-1.924, 0.882],
        [-0.72, 1.188],
        [-0.284, 1.249],
        [0.073, 1.205],
        [0.881, 0.824],
      ],
      [
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      ([z, y], [u, v]) => [s * u * mix(0.802, 0.622, v), mix(0.837, y, v), z],
      0x233240,
      s < 0
    );
    for (const z of axles)
      patch(
        [0.649, 0.878],
        steps(10, 0, Math.PI * 2),
        (x, t) => [s * x, radius + radius * Math.cos(t), z + radius * Math.sin(t)],
        black
      );
    for (const z of axles)
      patch(
        [0, 1],
        steps(10, 0, Math.PI * 2),
        (t, a) => [s * 0.889, 0.316 + t * 0.274 * Math.cos(a), z + t * 0.274 * Math.sin(a)],
        gun
      );
    box(s * 0.48, 0.618, 1.945, 0.335, 0.052, 0.234, lamp, 0.452);
    for (const y of [0.581, 0.704]) box(s * 0.499, y, -2.25, 0.451, 0.066, 0.021, y > 0.62 ? stop : amber);
  }
  box(0, 0.657, -2.229, 1.516, 0.278, 0.039, ink);
  box(0, 0.33, -2.223, 1.446, 0.244, 0.04, white);
  box(0, 0.379, 2.251, 1.34, 0.088, 0.018, black);
  box(0, 0.253, 2.246, 1.35, 0.118, 0.024, white);
  box(0, 0.835, -2.109, 1.45, 0.039, 0.135, ink);
}
