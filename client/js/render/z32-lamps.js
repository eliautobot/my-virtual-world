// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { mix, ease, pt } from './coachwork.js';
// Bonnet cut stations; shared by the skin, gaskets and lens.
export const lampRows = [1.574, 1.6, 1.702, 1.786, 1.852, 1.882, 1.901, 1.919, 1.93];
export function aperture(q, u) {
  const t = (q - 1.574) / 0.356;
  const corner = 0.082 * ease((q - 1.88) / 0.081) + 0.008 * ease((1.59 - q) / 0.02);
  return mix(0.359 - 0.017 * t, 0.929 - 0.024 * t - 0.018 * t * t - corner, u);
}
// 1992 U.S. lamps. All measurements below are in metres. The rear of the
// reflector bucket is inboard of the hood, not painted onto its upper face.
const gasket = 0x141519,
  satin = 0x38393c,
  nickel = 0xb7b9b7,
  clear = 0xb9c6ce;
const lowBeam = 0xd8ddd6,
  stop = 0x85252b;
const top = lampRows[0],
  bottom = lampRows.at(-1);

function headlamp(m, { cap, mirror, cheek }, s) {
  const { pen, steps, patch, skin } = m;
  const span = steps(7);
  const surface = (q, u, d = 0) => {
    const p = cap(q, aperture(q, u));
    p[1] += d;
    return mirror(p, s);
  };
  pen.bucket = 'details';
  // The outer gasket, aluminium flange and tapered well use the actual
  // aperture stations; both sides of the cover terminate on the rolled edge.
  const rim = [
    ...span.map((t) => [top, t]),
    ...lampRows.slice(1).map((q) => [q, 1]),
    ...span
      .slice(0, -1)
      .reverse()
      .map((t) => [bottom, t]),
    ...lampRows
      .slice(0, -1)
      .reverse()
      .map((q) => [q, 0]),
  ];
  const seal = ([inset, depth], [q, u]) => {
    const p = surface(mix(q, 1.745, inset), mix(u, 0.5, inset), depth);
    return p;
  };
  patch(
    [
      [0, 0],
      [0.025, 0.002],
      [0.067, -0.003],
    ],
    rim,
    seal,
    gasket
  );
  patch(
    [
      [0.067, -0.003],
      [0.083, -0.012],
    ],
    rim,
    seal,
    0x798286
  );
  patch(
    [0, 1],
    rim,
    (d, a) => {
      const p = seal([0.083, -0.012], a);
      p[1] = mix(p[1], 0.526, d);
      return p;
    },
    0x606567
  );
  patch(
    lampRows,
    [0, 1],
    (q, t) => {
      const p = surface(q, t);
      p[1] = 0.526;
      return p;
    },
    0x71787c
  );
  // Outboard projector: an axial, bell-shaped reflector, a chromium retaining
  // ring and an aspheric lens. The light points forward (not normal to the hood).
  const angles = steps(18, 0, 2 * Math.PI);
  const optic = ([z, r], a) => [s * (0.547 + r * Math.cos(a)), 0.621 + r * Math.sin(a), z];
  const barrel = (rows, c) => patch(rows, angles, optic, c, s < 0);
  barrel(
    [
      [1.655, 0.066],
      [1.714, 0.065],
      [1.738, 0.054],
    ],
    0x626975
  );
  barrel(
    [
      [1.739, 0.054],
      [1.749, 0.049],
      [1.746, 0.043],
    ],
    nickel
  );
  barrel(
    [
      [1.746, 0.043],
      [1.75, 0.037],
    ],
    0x30383a
  );
  barrel(
    [
      [1.75, 0.037],
      [1.764, 0.029],
    ],
    0x697b91
  );
  barrel(
    [
      [1.764, 0.029],
      [1.768, 0.026],
    ],
    0x405063
  );
  barrel(
    [
      [1.768, 0.026],
      [1.772, 0.016],
      [1.773, 0],
    ],
    lowBeam
  );
  pen.bucket = 'glass';
  patch(
    [
      [1.754, 0.036],
      [1.773, 0.025],
      [1.782, 0],
    ],
    angles,
    optic,
    0x405a73,
    s < 0
  );
  pen.bucket = 'details';
  patch(
    [0, 1],
    steps(8, 0, 2 * Math.PI),
    (r, t) => [s * (0.539 + r * 0.011 * Math.cos(t)), 0.635 + r * 0.004 * Math.sin(t), 1.779],
    0xd9e7ec
  );
  // Rectangular high-beam reflector, with a stepped silver surround and
  // molded radial facets. Only the circular projector emits when cruising.
  const bowl = (u, v, d) => {
    const q = u * 2 - 1,
      r = v * 2 - 1;
    return [s * (0.387 + 0.085 * q - 0.004 * r), 0.618 - 0.052 * r, 1.71 + d + 0.056 * (q * q * 0.52 + r * r * 0.48)];
  };
  skin('reflector', steps(4), steps(6), (v, u) => bowl(u, v, 0));
  skin(
    'prism',
    [0, 0.5, 1],
    steps(8),
    (v, t) => {
      const p = surface(1.68 + 0.233 * v, mix(0.049, 0.97, t), 0.0);
      p[1] = 0.545 + 0.016 * (v - 0.5);
      return p;
    },
    0xe1e1e0
  );
  for (const h of [0, 1]) {
    patch(steps(5), [0, 0.005], (u, t) => bowl(u, h, t), nickel);
    patch(steps(4), [0, 0.006], (v, t) => bowl(h, v, t), 0x858991);
  }
  // Prismatic lower shelf, vertical ribs and two small lens fasteners.
  skin(
    'prism',
    [0, 1],
    steps(6),
    (v, u) => {
      const p = seal([0.105, -0.017], [bottom, u]);
      p[1] = mix(0.529, p[1], v);
      p[2] -= 0.055 * (1 - v);
      return p;
    },
    0xb1b1b0
  );
  for (const u of [0.247, 0.712]) {
    patch(
      [0, 1],
      steps(7, 0, 6.283185307),
      (r, a) => surface(1.897 + 0.011 * r * Math.sin(a), u + 0.015 * r * Math.cos(a), -0.003),
      nickel
    );
  }
  pen.bucket = 'glass';
  skin(
    'glass',
    lampRows,
    span,
    (q, u) => surface(q, u, 0.001 + 0.004 * Math.sin(Math.PI * u) * Math.sin((Math.PI * (q - top)) / (bottom - top))),
    0xfffffe,
    (q, u) => [u, (q - top) / (bottom - top)],
    s < 0
  );
  pen.bucket = 'details';
  // Thin hood gaps: upper line is shared by the bonnet and the emblem panel.
  const hood = (q, u) => {
    const p = cap(q, u);
    p[1] += 0.003;
    return mirror(p, s);
  };
  patch(steps(11, 0.803, top), [0, 0.005], (q, t) => hood(q, mix(0.939, 0.932, (q - 0.803) / 0.771) + t), gasket);
  patch([top - 0.0045, top], steps(8, 0, 0.94), (q, u) => hood(q, u), gasket);
  patch([bottom, bottom + 0.005], steps(9), (q, u) => hood(q, u), gasket);
  patch(
    [bottom, bottom + 0.005],
    steps(5),
    (q, t) => {
      const p = cheek(q, t);
      p[1] += 0.0025;
      p[0] += 0.002 * t;
      return mirror(p, s);
    },
    gasket
  );
  patch(lampRows, [0, 0.005], (q, t) => hood(q, aperture(q, 0) - t), gasket);
  return [s * 0.547, 0.621, 1.814];
}

// Soft rectangular lenses follow the bumper arc. Y runs from the top of the
// lens to the bottom in atlas space. Edge returns are in physical depth.
function fascia(m, { mirror, face }, s, end) {
  const { pen, steps, skin, patch } = m;
  const point = (u, y, d) => mirror(face(end, u, y, d), s);
  const sheet = (u0, u1, Y, d, k, n = 7) => patch(Y, steps(n, u0, u1), (y, u) => point(u, y, d), k, s * end < 0);
  const soft = (u0, u1, y, h, rx, d, mat, segments, cover = false) => {
    const rows = [0, 0.124, 0.5, 0.876, 1],
      U = steps(segments);
    const pane = (v, t, depth) => {
      const fillet = rx * (1 - Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 2)));
      return point(mix(u0 + fillet, u1 - fillet, t), y + (0.5 - v) * h, depth);
    };
    const front = (v, t) => pane(v, t, d + 0.003 * Math.sin(Math.PI * v));
    skin(mat, rows, U, front);
    if (cover) {
      pen.bucket = 'glass';
      patch(rows, U, (v, t) => pane(v, t, d + 0.001 + 0.006 * Math.sin(Math.PI * v)), clear, s * end < 0);
      pen.bucket = 'details';
    }
  };
  return { soft, point, sheet };
}
function frontValance(m, o, s) {
  const { patch, skin, steps } = m;
  const { sheet, soft, point } = fascia(m, o, s, 1);
  // Naturally aspirated 2+2: no turbo intercooler slits. Two continuous
  // openings recessed below the pointed edge of the fascia.
  sheet(0, 0.623, [0.433, 0.407, 0.355, 0.331], 0.009, 0x505255, 9);
  sheet(0, 0.531, [0.387, 0.341], 0.014, 0x0e1012, 8);
  sheet(0, 0.529, [0.388, 0.38], 0.018, 0x202022);
  sheet(0, 0.959, [0.451, 0.444], 0.004, gasket, 11);
  sheet(0, 0.929, [0.33, 0.323], 0.002, 0x18171a, 11);
  sheet(0, 0.575, [0.279, 0.264, 0.228, 0.218], 0.005, gasket, 8);
  sheet(0, 0.566, [0.269, 0.222], 0.009, 0x090b0e);
  sheet(0, 0.577, [0.226, 0.22], 0.008, 0x4e4c4a);
  // Continuous reveal from the inset fog lights to the wraparound indicators.
  sheet(0.512, 0.963, [0.436, 0.424, 0.39, 0.337, 0.324], 0.013, satin, 11);
  soft(0.53, 0.711, 0.383, 0.099, 0.016, 0.017, 'fog', 4, true);
  soft(0.729, 0.958, 0.384, 0.097, 0.02, 0.019, 'indicator', 7, true);
  const { wall, mirror } = o;
  const band = (t, y) => {
    const q = mix(1.961, 2.028, t),
      p = wall(q, y);
    p[0] += 0.009;
    return mirror(p, s);
  };
  skin(
    'indicator',
    [0.422, 0.39, 0.348],
    [0, 0.5, 1],
    (y, t) => band(t, y),
    0xecdacc,
    (y, t) => [1 - 0.29 * t, 0.49 - (y - 0.386) * 11]
  );
  skin(
    'indicator',
    [0.427, 0.388, 0.339],
    [0, 0.4, 0.8, 1],
    (y, t) => {
      const p = pt(point(0.937, y, 0.021), band(1, y), t);
      p[0] += 0.035 * s * t * (1 - t);
      p[2] += 0.036 * t * (1 - t);
      return p;
    },
    0xe6d7c2,
    (y, t) => [0.904 + 0.065 * t, 0.5 - (y - 0.383) * 10]
  );
}

function tailLamp(m, o, s) {
  const { sheet, soft, point } = fascia(m, o, s, -1);
  const { pen, patch, steps, skin } = m;
  // Gloss black wraparound finish panel. Red running/brake lens above the
  // amber signal. The reversing lights are horizontal pairs, not vertical.
  patch(
    [
      [0.795, 0.948],
      [0.785, 0.985],
      [0.759, 0.997],
      [0.672, 1],
      [0.596, 0.994],
      [0.557, 0.982],
      [0.529, 0.939],
    ],
    steps(15),
    ([y, w], u) => point(u * w, y, 0.01),
    gasket
  );
  sheet(0, 0.939, [0.793, 0.787], 0.011, 0x656367, 13);
  sheet(0, 0.93, [0.54, 0.529], 0.01, 0x252324, 13);
  sheet(0.352, 0.366, [0.784, 0.542], 0.012, 0x474247, 1);
  const base = 0.39,
    end = 0.943;
  soft(base, end, 0.714, 0.082, 0.041, 0.016, 'tail', 9, true);
  soft(base, end, 0.603, 0.078, 0.04, 0.016, 'turn', 9, true);
  for (const y of [0.713, 0.604]) soft(0.222, 0.339, y, 0.067, 0.023, 0.015, 'reverse', 3, true);
  // Behind the red prism, two emitting cells; the mesh splits share a single
  // light pool per side so the networked fleet adds no individual lights.
  for (const [a, b] of [
    [0.412, 0.602],
    [0.732, 0.93],
  ]) {
    const fn = (v, t) => {
      const lip = 0.018 * (2 * v - 1) ** 2;
      return point(mix(a + lip, b - lip, t), 0.714 + (0.5 - v) * 0.061, 0.02);
    };
    skin('tail', [0, 0.22, 0.78, 1], steps(4), fn, stop, (v, t) => [0.18 * t + 0.12, 0.18 + v * 0.66]);
  }
  pen.bucket = 'glass';
  patch([0.783, 0.711, 0.607, 0.533], steps(12, 0, 0.981), (y, t) => point(t, y, 0.014), 0x97989b, s > 0);
  pen.bucket = 'details';
  // Narrow line over the wraparound bumper.
  sheet(0.215, 0.997, [0.399, 0.39], 0.002, 0x252326, 13);
  return point(0.674, 0.711, 0.03);
}
export function addZ32Lamps(m, o) {
  const { pen, skin, steps, patch } = m;
  const lamps = { front: [], rear: [] };
  pen.joint = 0;
  for (const s of [-1, 1]) {
    lamps.front.push(headlamp(m, o, s));
    frontValance(m, o, s);
    lamps.rear.push(tailLamp(m, o, s));
  }
  // Registration pocket and centre garnish. Looking from behind reverses X.
  const rear = (x, y, d) => o.face(-1, -x, y, d);
  skin('panel', [0.781, 0.742, 0.665, 0.592, 0.541], steps(6, -0.216, 0.216), (y, u) => rear(u, y, 0.015));
  patch(
    [0.374, 0.351, 0.293, 0.241, 0.205],
    [-0.249, -0.225, 0.225, 0.249],
    (y, u) => {
      const p = rear(u, y, 0.004);
      p[2] = Math.abs(u) < 0.24 ? -2.226 : p[2];
      return p;
    },
    satin
  );
  m.box(0, 0.288, -2.207, 0.369, 0.168, 0.05, gasket);
  skin('plate', [0, 1], [0, 1], (t, u) => [(0.5 - u) * 0.334, 0.365 - t * 0.147, -2.234]);
  const crest = (r, a) => {
    const p = o.cap(1.765 + 0.044 * r * Math.sin(a), 0.056 * r * Math.cos(a));
    p[1] += 0.006;
    return p;
  };
  patch([0.88, 1], steps(16, 0, Math.PI * 2), crest, nickel);
  skin('badge', [0, 0.907], steps(16, 0, Math.PI * 2), crest, 0xffffff, (r, a) => [
    0.5 + 0.54 * r * Math.cos(a),
    0.5 + 0.54 * r * Math.sin(a),
  ]);
  return lamps;
}
