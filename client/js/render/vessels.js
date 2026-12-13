// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Scheduled island ferry and non-boardable water traffic. Each shape has
// a lightweight version, with the same waterline, silhouette and colours.
import {
  Yard,
  WHITE,
  GREY,
  STEEL,
  DARK,
  SEAL,
  GLASS,
  WOOD,
  VINYL,
  NAVY,
  GOLD,
  RED,
  BLUE,
  sides,
  TAU,
  trunk,
  pad,
  tube,
  ring,
  rail,
  cleat,
  badge,
  join,
} from './marine-yard.js';
import { outboard, hatch, seat, nav } from './marine-fittings.js';
export const WATERLINES = {
  dinghy: { L: 4.2, B: 1.62, free: 0.55, rise: 0.12, draft: 0.22, vee: 0.15, transom: 0.72 },
  launch: { L: 7.5, B: 2.6, free: 1, rise: 0.35, draft: 0.5, vee: 0.75, transom: 0.92 },
  ferry: { L: 22, B: 7.2, free: 2.3, rise: 0.6, draft: 1.2, vee: 0.35, transom: 0.86 },
};
function sail(f, jib) {
  // The foot, luff and leech all meet their fittings. The billow goes
  // to zero at the edges. Put the seams in the cloth, not on top of it.
  const n = f.far ? 3 : 9,
    camber = jib ? 0.131 : 0.252;
  const bands = jib
    ? [[0, RED], [0.072, WHITE], [0.738, NAVY], [0.802, WHITE], [1]]
    : [[0, NAVY], [0.061, WHITE], [0.092, RED], [0.144, WHITE], [0.635, BLUE], [0.677, NAVY], [0.795, RED], [0.848, WHITE], [1]];
  const rows = [
    ...new Set([...bands.map((p) => p[0]), ...Array.from({ length: f.far ? 2 : 15 }, (_, i) => i / (f.far ? 2 : 15))]),
  ].sort((a, b) => a - b);
  const cloth = (u, h) => {
    const width = (jib ? 1.298 : 2.722) * (1 - h) * (1 + 0.116 * h);
    const edge = jib ? 2.169 - 1.272 * h : 0.87;
    const z = edge - u * width,
      y = (jib ? 0.719 : 1.073) + h * (jib ? 4.22 : 4.838) + Math.sin(Math.PI * u) * 0.043 * (1 - h);
    const x = 0.011 + camber * (1 - h) * Math.sin(u * Math.PI);
    return [x, y, z];
  };
  for (let j = 1; j < rows.length; j++) {
    const lo = rows[j - 1],
      hi = rows[j];
    const base = bands.findLast(([p]) => lo >= p)[1];
    for (const s of sides) {
      f.col(base);
      join(
        f,
        [lo, hi].map((h) =>
          Array.from({ length: n + 1 }, (_, i) => {
            const u = i / n,
              [x, y, z] = cloth(u, h);
            return f.vert(x, y, z, s, 0.029 * s, (Math.cos(Math.PI * u) * camber * Math.PI * s) / (jib ? 1.298 : 2.722));
          })
        )
      );
    }
    if (!f.far && j % 2 === 0 && hi < 0.93)
      tube(
        f,
        Array.from({ length: n + 1 }, (_, i) => cloth(i / n, hi)),
        0.0045,
        '#b2babd',
        4
      );
  }
}
export function dinghy(far = false) {
  const f = new Yard(far);
  const st = f.hull(WATERLINES.dinghy, {
    body: '#28589a',
    accent: '#e46839',
    cap: WOOD,
    sole: WOOD,
    wall: 0.096,
    floors: [[-2.1, 2.1, 0.176]],
    rake: 0.023,
  });
  f.col(STEEL).cyl(0, 0.897, 0.047, 0.163, 6, far ? 6 : 12, 0.028);
  f.col(STEEL).rod([0, 1.062, 0.897], [0, 1.062, -1.894], 0.032, 7);
  sail(f, false);
  sail(f, true);
  tube(
    f,
    [
      [0, 0.658, 2.154],
      [0, 4.92, 0.896],
      [0, 5.399, 0.896],
    ],
    0.009,
    STEEL,
    5
  );
  pad(f, 0, 0.177, 0.332, 0.173, 0.251, 1.311, 0.041, WHITE);
  for (const z of [-1.302, -0.097]) pad(f, 0, 0.394, z, z < -1 ? 1.312 : 1.521, 0.069, 0.285, 0.05, WOOD);
  f.col(NAVY).boxC(0, 0.02, -2.139, 0.032, 0.48, 0.075);
  f.col(WOOD).rod([0, 0.427, -2.177], [0.129, 0.676, -1.02], 0.029);
  if (!far) {
    for (const s of sides) {
      const q = st.find((q) => q.z > 0.25);
      tube(
        f,
        [
          [s * (q.b - 0.038), q.s, q.z],
          [0, 4.027, 0.89],
        ],
        0.008,
        STEEL,
        4
      );
      const pts = st.filter((q) => q.z > -1.8 && q.z < 0.63).map((q) => [s * (q.b - 0.149), q.s - 0.092, q.z]);
      tube(f, pts, 0.092, WOOD, 8);
      tube(
        f,
        [
          [0, 0.719, 0.865],
          [s * 0.543, 0.559, -0.18],
          [s * 0.615, 0.387, -0.839],
        ],
        0.008,
        RED,
        5
      );
      for (const q of [st[3], st[21]]) cleat(f, s * (q.b - 0.038), q.s, q.z, 0.66);
    }
    f.col(GREY).rod([0, 0.41, -1.303], [0, 1.069, -1.62], 0.011, 5);
    f.col(NAVY).cyl(0, -1.289, 0.062, 0.451, 0.517, 9);
    f.col(RED).quad(
      [
        [0, 5.975, 0.901],
        [0, 5.879, 0.883],
        [0, 5.864, 0.428],
        [0, 5.935, 0.551],
      ],
      [1, 0, 0]
    );
  }
  return f.build().geo;
}
// Cabin launch: sweeping wraparound windscreen, two skylights and a
// transom bench. The swim step straddles the single outboard.
export function launch(far = false) {
  const f = new Yard(far);
  const st = f.hull(WATERLINES.launch, {
    body: NAVY,
    edge: WHITE,
    accent: GOLD,
    cap: WOOD,
    sole: WOOD,
    wall: 0.114,
    rake: 0.045,
    floors: [
      [-3.75, 1.319, 0.452],
      [1.319, 3.75, 1.049],
    ],
    marks: [1.5, 2.912],
  });
  trunk(
    f,
    [
      [0.449, 0, -0.15, 0.849, 1.774, 0.251],
      [1.072, 0, -0.091, 0.934, 1.842, 0.294],
      [1.288, 0, -0.077, 0.927, 1.73, 0.279, NAVY],
      [1.384, 0, -0.08, 0.929, 1.721, 0.294, GLASS],
      [2.188, 0, -0.357, 0.878, 1.352, 0.285, WHITE],
      [2.263, 0, -0.353, 0.884, 1.361, 0.283],
    ],
    WHITE,
    5
  );
  trunk(
    f,
    [
      [2.212, 0, -0.437, 0.963, 1.642, 0.269, NAVY],
      [2.262, 0, -0.422, 0.997, 1.7, 0.307, WHITE],
      [2.341, 0, -0.445, 0.936, 1.606, 0.354],
      [2.376, 0, -0.438, 0.797, 1.448, 0.393],
    ],
    WHITE,
    4
  );
  for (const s of sides) {
    const fore = st.filter((q) => q.z > 1.05 && q.b > 0.15).map((q) => [s * (q.b - 0.057), q.s - 0.017, q.z + q.dz]);
    rail(f, fore, 0.484, 0.91, 0.021, far ? 1 : 2);
    f.col(WHITE).rod([s * 0.916, 1.326, 0.64], [s * 0.866, 2.255, 0.176], 0.037, 6);
    f.col(NAVY).rod([s * 0.916, 1.326, -0.793], [s * 0.866, 2.237, -0.924], 0.032, 6);
    pad(f, s * 0.812, 0.474, -3.982, 0.613, 0.117, 0.612, 0.088, WHITE);
    if (!far) {
      pad(f, s * 0.812, 0.591, -3.982, 0.554, 0.029, 0.561, 0.077, WOOD);
      tube(
        f,
        [
          [s * 0.73, 2.33, -1.629],
          [s * 0.73, 2.462, -1.514],
          [s * 0.73, 2.462, 0.758],
          [s * 0.73, 2.33, 0.898],
        ],
        0.019,
        STEEL
      );
      pad(f, s * 0.324, 2.369, 0.236, 0.502, 0.039, 0.71, 0.062, GLASS);
      f.col(WHITE).rod([s * 0.022, 1.31, 1.708], [s * 0.022, 2.225, 0.97], 0.024, 6);
      for (const z of [-1.445, -0.669, 0.187]) f.col(STEEL).rod([s * 0.936, 0.958, z], [s * 0.946, 1.159, z], 0.04);
      nav(f, s * 0.887, 2.323, 0.654, s);
      tube(
        f,
        [
          [s * 0.559, 2.345, -1.339],
          [s * 0.42, 2.842, -1.487],
          [0, 2.842, -1.487],
        ],
        0.049,
        STEEL
      );
      cleat(f, s * 1.2, 1.046, -1.814);
      cleat(f, s * 1.246, 1.085, 0.026);
    }
  }
  f.push(0, 0.75, -3.763);
  outboard(f, true);
  f.pop();
  pad(f, 0, 0.44, -3.32, 1.774, 0.35, 0.55, 0.079, WHITE);
  seat(f, 0, 0.787, -3.294, 1.731, 0.525);
  if (!far) {
    pad(f, 0, 2.822, -1.483, 0.484, 0.133, 0.431, 0.153, WHITE);
    f.col(DARK).boxC(0, 1.257, -1.881, 0.312, 0.782, 0.072);
    f.col(GLASS, 0, 12).boxC(0, 1.645, -1.955, 0.268, 0.31, 0.009);
    f.col(STEEL).boxC(0.215, 1.188, -1.974, 0.061, 0.021, 0.015);
    hatch(f, 0, 1.049, 2.317, 0.867, 0.764, GLASS);
    badge(f, 4, 0, 1.518, -1.968, 0.444, 0.082);
  }
  return f.build().geo;
}
// One passenger saloon with rounded corner windows and inset mullions.
function saloon(f, y, w, d, z, h, deck, bridge = false) {
  const lip = bridge ? 0.185 : -0.197;
  trunk(
    f,
    [
      [y - 0.055, 0, z, w, d, 0.65],
      [y + h * 0.316, 0, z, w, d, 0.634, NAVY],
      [y + h * 0.381, 0, z, w + 0.018, d + 0.018, 0.644, GLASS],
      [y + h * 0.874, 0, z, w + lip * 0.45, d + lip, 0.649, NAVY],
      [y + h * 0.912, 0, z, w + lip * 0.45, d + lip, 0.656],
      [y + h, 0, z, w + lip * 0.45, d + lip, 0.656],
    ],
    WHITE,
    5
  );
  trunk(
    f,
    [
      [y + h - 0.08, 0, z, w + 0.258, d + 0.346, 0.636, NAVY],
      [y + h + 0.088, 0, z, w + 0.258, d + 0.346, 0.636, WHITE],
      [y + h + 0.193, 0, z, w + 0.167, d + 0.278, 0.633, deck],
    ],
    WHITE,
    4
  );
  if (f.far) return;
  for (const s of sides) {
    const count = Math.ceil((2 * d - 1.58) / 1.534);
    const panel = (d * 2 - 1.58) / count;
    for (let j = 0; j < count; j++) {
      const a = z - d + 0.79 + j * panel,
        b = a + panel - 0.094;
      const x = s * (w + 0.028),
        xt = s * (w + lip * 0.45 + 0.011);
      f.col(GLASS, 0, 12).quad(
        [
          [x, y + h * 0.391, a],
          [x, y + h * 0.391, b],
          [xt, y + h * 0.87, b],
          [xt, y + h * 0.87, a],
        ],
        [s, 0.07, 0]
      );
      f.col(bridge ? DARK : WHITE).rod([x, y + h * 0.365, a - 0.048], [xt, y + h * 0.89, a - 0.048], 0.039, 5);
    }
    for (let i = -2; i <= 2; i++) {
      const x = i * (w - 0.76) * 0.478;
      f.col(WHITE).rod([x, y + h * 0.362, z + s * (d + 0.029)], [x, y + h * 0.91, z + s * (d + lip + 0.017)], 0.048, 6);
    }
  }
}
export function ferry(far = false) {
  const f = new Yard(far),
    c = '#137b8a';
  const st = f.hull(WATERLINES.ferry, {
    body: '#154268',
    accent: '#e5b052',
    edge: WHITE,
    boot: '#a4382a',
    cap: WHITE,
    sole: '#9daeb2',
    rake: 0.037,
    wall: 0.233,
    floors: [[-11, 11, 2.137]],
  });
  saloon(f, 2.121, 2.781, 6.648, -1.871, 2.382, '#abb8bd');
  saloon(f, 4.676, 2.475, 4.327, -0.421, 2.062, WHITE);
  saloon(f, 6.918, 1.891, 1.577, 1.635, 1.788, WHITE, true);
  // Tapered stack and crown. The stern's upper observation deck is open.
  trunk(
    f,
    [
      [6.902, 0, -2.443, 0.726, 1.151, 0.474, NAVY],
      [7.26, 0, -2.54, 0.712, 1.101, 0.459, c],
      [8.284, 0, -2.839, 0.574, 0.842, 0.42, WHITE],
      [8.434, 0, -2.88, 0.559, 0.82, 0.416, RED],
      [8.801, 0, -2.969, 0.532, 0.768, 0.384, DARK],
      [9.067, 0, -3.046, 0.497, 0.727, 0.371],
    ],
    NAVY
  );
  f.col(WHITE).cyl(0, 1.772, 0.11, 8.787, 11.057, 9, 0.049);
  f.col(WHITE).rod([-0.811, 10.21, 1.772], [0.811, 10.21, 1.772], 0.051, 6);
  f.col('#fff2cf', 0, 2).sph(0, 11.067, 1.772, 0.098, 0.11, 0.098, 7, 5);
  for (const s of sides) {
    const pts = st.filter((q) => q.b > 0.37).map((q) => [s * (q.b - 0.119), q.s, q.z + q.dz]);
    rail(f, pts, 0.86, 1.9, 0.036, far ? 1 : 3);
    rail(
      f,
      [
        [s * 2.745, 4.68, -8.498],
        [s * 2.787, 4.68, -4.401],
        [s * 2.787, 4.68, 3.993],
      ],
      0.997,
      2,
      0.033,
      far ? 1 : 2
    );
    const x = s * 2.292;
    // Enclosed life rafts with mounting cradles on the aft promenade.
    for (const z of [-2.309, -3.875]) {
      f.col(STEEL).boxC(x, 7.049, z, 0.264, 0.123, 0.438);
      pad(f, x, 7.146, z, 0.618, 0.39, 1.31, 0.247, '#f0642e', 0.101);
      if (!far) for (const u of [-0.294, 0.294]) f.col(WHITE).boxC(x, 7.342, z + u, 0.317, 0.202, 0.039);
    }
    if (far) continue;
    for (const q of [st[3], st[10], st[17], st[22]]) {
      const x = s * (q.b + 0.077),
        z = q.z + q.dz;
      f.col(DARK).rod([x, 1.1, z - 0.186], [x, q.s + 0.018, z], 0.126, 8);
      f.col(STEEL).rod([x, q.s, z], [x - s * 0.17, q.s + 0.044, z], 0.037);
    }
    for (const z of [-6.68, -0.18, 2.511]) {
      f.push(s * 2.837, 5.161, z, Math.PI * 0.5);
      ring(f, 0, 0, 0, 0.274, 0.057, RED);
      for (let a = 0; a < 4; a++) {
        const u = Math.sin((a * TAU) / 4),
          v = Math.cos((a * TAU) / 4);
        f.col(WHITE).rod(
          [0.274 * u - 0.041 * v, 0.274 * v + 0.041 * u, 0],
          [0.274 * u + 0.041 * v, 0.274 * v - 0.041 * u, 0],
          0.061,
          7
        );
      }
      f.pop();
    }
    nav(f, s * 1.823, 8.888, 2.738, s, 0.078);
    for (const z of [-7.608, -6.594, -5.58]) {
      f.col(DARK).boxC(s * 0.863, 4.856, z, 0.552, 0.177, 0.203);
      pad(f, s * 0.863, 5.025, z, 1.255, 0.088, 0.44, 0.061, WOOD);
      f.col(WHITE).boxC(s * 0.863, 5.198, z - 0.192, 0.612, 0.201, 0.051);
    }
    const x0 = s * 2.488;
    for (let j = 0; j < 10; j++) f.col(GREY).boxC(x0, 2.21 + j * 0.263, -10.631 + j * 0.23, 0.292, 0.067, 0.129);
    for (const side of sides) {
      const u = x0 + side * 0.24;
      f.col(NAVY).rod([u, 2.111, -10.634], [u, 4.647, -8.425], 0.061, 6);
      tube(
        f,
        [
          [u, 2.118, -10.636],
          [u, 3.017, -10.636],
          [u, 5.56, -8.461],
          [u, 4.619, -8.461],
        ],
        0.039,
        STEEL
      );
    }
    const end = st.find((q) => q.z > 7.3);
    cleat(f, s * (end.b - 0.135), end.s, end.z + end.dz, 2.8);
    badge(f, 5, s * 2.792, 2.675, -1.029, 3.551, 0.433, s);
    badge(f, 6, s * 1.902, 7.262, 1.584, 1.376, 0.243, s);
  }
  if (!far) {
    rail(
      f,
      [
        [-2.776, 4.677, -8.538],
        [0, 4.677, -8.538],
        [2.776, 4.677, -8.538],
      ],
      0.993,
      1.2,
      0.036,
      2
    );
    f.col(DARK).boxC(0, 3.459, -8.527, 0.88, 1.296, 0.09);
    for (const s of sides) f.col(GLASS, 0, 12).boxC(s * 0.421, 3.376, -8.622, 0.382, 1.12, 0.011);
    badge(f, 14, 0, 1.391, -11.005, 3.818, 0.496);
    f.col(WHITE).cyl(0, 1.772, 0.222, 9.453, 9.726, 12);
    f.col(WHITE).boxC(0, 9.737, 1.779, 1.417, 0.085, 0.113);
    pad(f, 0, 2.125, 7.884, 1.18, 0.57, 0.996, 0.166, DARK);
    f.col(STEEL).rod([-0.817, 2.763, 7.878], [0.817, 2.763, 7.878], 0.236, 10);
    for (const s of sides) f.col(DARK).cyl(s * 0.841, 7.881, 0.286, 2.149, 2.98, 10);
  }
  return f.build().geo;
}
