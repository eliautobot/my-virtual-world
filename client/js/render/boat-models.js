// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fishing fleet. Slip, spectator and skipper use the same moulds and deck
// plan. Bow +z, waterline y=0. The hull mask and seats remain the boat
// model's, including the step up to each casting platform.
import { BOATS } from '/shared/boat-model.js';
import {
  Yard,
  WHITE,
  GREY,
  STEEL,
  DARK,
  SEAL,
  GLASS,
  WOOD,
  GRIP,
  VINYL,
  NAVY,
  GOLD,
  TEAL,
  RED,
  sides,
  trunk,
  pad,
  tube,
  rail,
  cleat,
  badge,
  mark,
} from './marine-yard.js';
import { consoleUnit, helmWheel, wheels, hatch, seat, nav, outboard, fishingRod } from './marine-fittings.js';
const forms = Object.entries(BOATS).map(([k, b]) => [k, Object.freeze({ L: b.L, B: b.B, ...b.form })]);
export const HULL_FORM = Object.freeze(Object.fromEntries(forms));
const hardtop = { x: 0.912, z0: -1.755, z1: 0.665, y: 2.62 };
const engines = {
  coastal: [
    [-0.55, 0.75, -4.12],
    [0.55, 0.75, -4.12],
  ],
  skiff: [[0, 0.48, -2.52]],
};
const sand = '#d5b78c',
  coral = '#bd3929',
  graphite = '#283841';
function fittings(f, st, big) {
  for (const s of sides) {
    const ends = st.filter((q) => q.z >= (big ? 1.29 : 0.834) && q.b > 0.18);
    if (big) {
      const pts = ends.map((q) => [s * (q.b - 0.052), q.s - 0.003, q.z + q.dz]);
      const [x, y, z] = pts.at(-1);
      pts.push([x * 0.47, y + 0.002, z + 0.184]);
      rail(f, pts, 0.326, 0.84, 0.018);
      const [a, b, d] = pts.at(-1);
      f.col(STEEL).rod([a, b + 0.335, d], [0, b + 0.335, d + 0.036], 0.018, 6);
    }
    if (f.far) continue;
    for (const q of [st[2], st[Math.floor(st.length * 0.49)], ends[Math.floor(ends.length * 0.48)]]) {
      cleat(f, s * (q.b - 0.046), q.s, q.z + q.dz, big ? 1 : 0.68);
    }
    const pos = ends[Math.floor(ends.length * 0.68)];
    nav(f, s * (pos.b - 0.052), pos.s, pos.z + pos.dz, s, big ? 0.04 : 0.029);
    // A badge follows the gelcoat, above the water and below the cove.
    const q = st.find((q) => q.z >= (big ? -0.837 : -0.506));
    const a = (frac, z) => [s * (q.w + (q.b - q.w) * frac + 0.004), q.s * frac, q.z + z];
    const w = big ? 0.616 : 0.342;
    mark(
      f,
      big ? 0 : 1,
      [a(0.46, s * w), a(0.46, -s * w), a(0.46 + (big ? 0.157 : 0.17), -s * w), a(0.46 + (big ? 0.157 : 0.17), s * w)],
      [s, 0, 0]
    );
  }
}
function coastal(f, roof) {
  const S = BOATS.coastal;
  const st = f.hull(HULL_FORM.coastal, {
    body: '#137380',
    rake: 0.045,
    accent: '#e5af61',
    edge: WHITE,
    boot: NAVY,
    cap: WHITE,
    sole: WOOD,
    wall: 0.124,
    floors: S.deck.floors,
    marks: [-3.5, -2.36, -1.64, 1.35, 2.4, 3.17, 3.9],
  });
  fittings(f, st, true);
  consoleUnit(f, 'coastal');
  // Foredeck with split sun pads and flush non-skid centre hatch for the bow angler.
  const bow = st.filter((q) => q.z >= 2.4 && q.b > 0.116);
  for (const s of sides) {
    const edge = (q, dy = 0) => [s * (q.b - 0.158), q.s + dy, q.z + q.dz];
    if (!f.far) {
      const line = st.filter((q) => q.z >= -3.5 && q.z <= 2.4);
      tube(
        f,
        line.map((q) => [s * (q.b - 0.139), q.s - 0.132, q.z + q.dz]),
        0.059,
        VINYL,
        8
      );
      tube(
        f,
        line.map((q) => [s * (q.b - 0.143), q.s - 0.183, q.z + q.dz]),
        0.012,
        NAVY,
        5
      );
      const coaming = st.filter((q) => q.z >= -3.5 && q.z <= -0.2);
      tube(
        f,
        coaming.map((q) => [s * (q.b - 0.18), 0.58, q.z]),
        0.02,
        STEEL
      );
      for (const q of [coaming[0], coaming.at(-1)])
        f.col(STEEL).rod([s * (q.b - 0.18), 0.58, q.z], [s * (q.b - 0.11), 0.58, q.z], 0.021);
      for (const q of st.filter((q) => q.z >= -3.51 && q.z <= 0.45).filter((_, i) => i % 4 === 0)) {
        const x = s * (q.b - 0.057);
        f.col(STEEL).cyl(x, q.z, 0.042, q.s - 0.015, q.s + 0.011, 9);
        f.col(SEAL).cyl(x, q.z, 0.027, q.s + 0.01, q.s + 0.014, 9);
      }
      // Locker bench backs wrap around the narrowing bow without blocking its centre.
      tube(
        f,
        bow.filter((q) => q.b > 0.32).map((q) => edge(q, -0.171)),
        0.074,
        VINYL,
        9
      );
      tube(
        f,
        bow.filter((q) => q.b > 0.32).map((q) => edge(q, -0.258)),
        0.016,
        sand,
        6
      );
      pad(f, s * 0.553, 0.66, 2.648, 0.226, 0.117, 0.512, 0.098, VINYL, 0.042, true);
      pad(f, s * 0.399, 0.66, 3.077, 0.144, 0.115, 0.298, 0.082, VINYL, 0.043, true);
    }
  }
  hatch(f, 0, 0.66, 2.878, 0.566, 0.815, '#e3d3b6');
  hatch(f, 0, 0.66, 3.582, 0.312, 0.396, WHITE);
  hatch(f, 0, 0.42, 1.759, 0.89, 0.84, WOOD);
  if (!f.far) {
    // Anchor roller, stem plate and stock.
    const nose = st.at(-1);
    const z = nose.z + nose.dz;
    f.col(STEEL).boxC(0, nose.s - 0.015, z - 0.073, 0.065, 0.036, 0.197);
    f.col(DARK).rod([-0.083, nose.s, z + 0.087], [0.083, nose.s, z + 0.087], 0.043, 9);
    f.col(STEEL).rod([0, nose.s, z + 0.087], [0, nose.s - 0.22, z + 0.07], 0.019, 7);
    f.col(STEEL).rod([-0.153, nose.s - 0.218, z + 0.07], [0.153, nose.s - 0.218, z + 0.07], 0.029);
  }
  // Forward console seat with a strapped cooler and a split, piped back.
  pad(f, 0, 0.414, 0.744, 0.981, 0.412, 0.585, 0.068, WHITE);
  seat(f, 0, 0.826, 0.754, 0.955, 0.513, VINYL, 0.446);
  if (!f.far) {
    for (const s of sides) {
      f.col(NAVY).boxC(s * 0.331, 0.781, 1.036, 0.034, 0.092, 0.009);
      f.col(STEEL).boxC(s * 0.331, 0.756, 1.046, 0.025, 0.031, 0.011);
      f.col(STEEL).rod([s * 0.334, 0.417, 0.548], [s * 0.334, 0.73, 0.393], 0.021);
    }
    // Footrest at the helm.
    tube(
      f,
      [
        [-0.374, 0.693, -0.803],
        [-0.374, 0.683, -0.931],
        [0.374, 0.683, -0.931],
        [0.374, 0.693, -0.803],
      ],
      0.024,
      STEEL
    );
  }
  // Leaning post with two sculpted bolsters, tackle drawers, grab bar.
  pad(f, 0, 0.417, -1.97, 0.922, 0.663, 0.338, 0.056, WHITE);
  for (const s of sides) seat(f, s * 0.237, 1.052, -1.957, 0.468, 0.348, sand, 0.321);
  if (!f.far) {
    for (let i = 0; i < 3; i++) {
      pad(f, 0, 0.488 + 0.166 * i, -2.144, 0.755, 0.148, 0.041, 0.018, GREY, 0.006);
      f.col(WHITE).boxC(0, 0.56 + i * 0.166, -2.166, 0.355, 0.062, 0.009);
      f.col(STEEL).boxC(0, 0.581 + i * 0.166, -2.183, 0.074, 0.011, 0.01);
    }
    tube(
      f,
      [
        [-0.416, 1.24, -2.128],
        [-0.407, 1.253, -2.302],
        [0.407, 1.253, -2.302],
        [0.416, 1.24, -2.128],
      ],
      0.023,
      STEEL
    );
    hatch(f, -0.604, 0.42, -2.837, 0.468, 1.002, WOOD);
    hatch(f, 0.604, 0.42, -2.837, 0.468, 1.002, WOOD);
  }
  // Integrated transom, split lids, livewell and boarding ladder.
  pad(f, 0, 0.419, -3.795, 2.191, 0.514, 0.57, 0.088, WHITE);
  pad(f, 0, 0.912, -3.797, 2.212, 0.056, 0.579, 0.084, WHITE);
  if (!f.far) {
    hatch(f, 0, 0.969, -3.796, 0.751, 0.473, GLASS);
    for (const s of sides) {
      hatch(f, s * 0.743, 0.969, -3.796, 0.579, 0.426, WHITE);
      f.col(STEEL).cyl(s * 0.971, -3.655, 0.058, 0.972, 0.989, 10);
      f.col(DARK).cyl(s * 0.971, -3.655, 0.048, 0.988, 0.992, 10);
      tube(
        f,
        [
          [s * 0.228, 0.708, -4.039],
          [s * 0.235, 0.795, -4.24],
          [s * 0.38, 0.781, -4.446],
          [s * 0.532, 0.744, -4.446],
        ],
        0.033,
        SEAL
      );
      pad(f, s * 1.025, 0.515, -4.282, 0.331, 0.113, 0.443, 0.075, WHITE);
      pad(f, s * 1.025, 0.626, -4.283, 0.284, 0.019, 0.344, 0.044, WOOD, 0.007);
    }
    pad(f, 0, 0.569, -3.492, 0.721, 0.268, 0.048, 0.021, NAVY, 0.008);
    badge(f, 12, 0, 0.706, -3.519, 0.576, 0.108);
    for (const s of sides)
      tube(
        f,
        [
          [1.025 + s * 0.109, 0.638, -4.23],
          [1.025 + s * 0.109, 0.665, -4.481],
          [1.025 + s * 0.109, 0.612, -4.542],
          [1.025 + s * 0.109, 0.164, -4.542],
        ],
        0.013,
        STEEL
      );
    for (const y of [0.195, 0.39, 0.577]) f.col(DARK).boxC(1.025, y, -4.544, 0.13, 0.016, 0.038);
  }
  // Hardtop frame stays in place when the canopy hides for deck fishing.
  for (const s of sides) {
    const x = s * 0.62;
    tube(
      f,
      [
        [x, 0.41, -1.45],
        [x, 2.472, -1.45],
        [x, 2.624, -1.311],
        [x, 2.624, 0.151],
        [s * 0.55, 2.48, 0.266],
        [s * 0.527, 0.613, 0.25],
      ],
      0.029,
      STEEL,
      f.far ? 4 : 8
    );
    if (!f.far) {
      for (const y of [0.645, 1.28])
        tube(
          f,
          [
            [x, y, -1.45],
            [x, y, -0.95],
            [s * 0.533, y, -0.742],
          ],
          0.021,
          STEEL
        );
      tube(
        f,
        [
          [x, 2.233, -1.45],
          [x, 2.615, -0.997],
        ],
        0.024,
        STEEL
      );
      tube(
        f,
        [
          [s * 0.559, 2.219, 0.253],
          [x, 2.615, -0.108],
        ],
        0.024,
        STEEL
      );
      f.col(STEEL).cyl(x, -1.45, 0.061, 0.416, 0.458, 9);
    }
  }
  trunk(
    roof,
    [
      [2.584, 0, -0.568, 0.865, 1.074, 0.229, TEAL],
      [2.616, 0, -0.563, 0.91, 1.152, 0.219, NAVY],
      [2.648, 0, -0.562, 0.913, 1.169, 0.221, WHITE],
      [2.707, 0, -0.557, 0.89, 1.158, 0.235, WHITE],
      [2.746, 0, -0.526, 0.784, 1.049, 0.3],
    ],
    WHITE,
    4
  );
  if (!f.far) {
    pad(roof, 0, 2.435, 0.141, 1.024, 0.169, 0.346, 0.066, WHITE);
    roof.col(NAVY).boxC(0, 2.516, -0.034, 0.39, 0.054, 0.008);
    for (const s of sides) {
      roof.col('#ffdf9b', 0, 2).cyl(s * 0.606, -0.849, 0.069, 2.564, 2.59, 10);
      nav(roof, s * 0.815, 2.693, 0.27, s, 0.046);
      roof.col(WHITE).rod([s * 0.57, 2.675, -0.654], [s * 0.57, 3.68, -0.795], 0.012);
    }
    roof.col(STEEL).rod([-0.71, 2.703, -1.677], [0.71, 2.703, -1.677], 0.029, 8);
    roof.col(DARK).cyl(0, -0.125, 0.141, 2.744, 2.829, 14);
    roof.col(WHITE).lathe(
      0,
      -0.125,
      [
        [0, 2.815],
        [0.225, 2.815],
        [0.261, 2.861],
        [0.262, 2.947],
        [0.243, 2.991],
        [0.17, 3.01],
        [0, 3.011],
      ],
      24
    );
    roof.col(NAVY).cyl(0, -0.125, 0.263, 2.877, 2.899, 24);
    roof.col(STEEL).rod([0, 2.738, -0.783], [0, 3.166, -0.826], 0.023, 9);
    roof.col('#ffffdb', 0, 2).cyl(0, -0.826, 0.041, 3.151, 3.224, 10);
  }
  for (const i of [-2, -1, 0, 1, 2]) fishingRod(roof, i * 0.319, 2.701, -1.676, -i * 0.102, 1.414 + 0.076 * (2 - Math.abs(i)));
}
function skiff(f) {
  const st = f.hull(HULL_FORM.skiff, {
    body: graphite,
    rake: 0.041,
    accent: '#ed6038',
    edge: '#b8c1c5',
    liner: '#97a5a8',
    cap: graphite,
    boot: '#515f65',
    sole: GRIP,
    wall: 0.093,
    floors: BOATS.skiff.deck.floors,
    marks: [-2.08, -1.45, 0.6, 1.15, 1.65, 2.05],
  });
  fittings(f, st, false);
  consoleUnit(f, 'skiff');
  // Folding pedestal seat on the narrower bow, and the stowed trolling motor
  // down the port gunwale. The aft platform stays open for the second angler.
  f.col(DARK).cyl(0, 1.864, 0.116, 0.471, 0.516, 12);
  f.col(STEEL).cyl(0, 1.864, 0.043, 0.506, 0.843, 10);
  f.col(graphite).cyl(0, 1.864, 0.119, 0.816, 0.856, 10);
  seat(f, 0, 0.845, 1.857, 0.418, 0.363, '#d2d7d3', 0.291);
  pad(f, 0, 0.95, 1.67, 0.224, 0.191, 0.052, 0.025, coral);
  pad(f, -0.088, 0.19, -0.811, 0.658, 0.37, 0.351, 0.062, graphite);
  hatch(f, -0.088, 0.56, -0.811, 0.59, 0.301, '#9caaae');
  hatch(f, 0.005, 0.48, 1.383, 0.52, 0.4);
  hatch(f, 0.47, 0.48, -2.292, 0.414, 0.31, GRIP);
  hatch(f, -0.437, 0.48, -2.292, 0.51, 0.31, GRIP);
  if (f.far) return;
  // Tackle cabinet, anodised latches and a side grab rail.
  for (let j = 0; j < 2; j++) {
    f.col(DARK).boxC(-0.086, 0.31 + 0.132 * j, -0.99, 0.258, 0.056, 0.012);
    f.col(GREY).boxC(-0.086, 0.31 + 0.132 * j, -1.004, 0.249, 0.051, 0.007);
    f.col(SEAL).boxC(-0.086, 0.319 + 0.132 * j, -1.013, 0.064, 0.009, 0.009);
  }
  for (const s of sides) {
    const pts = st.filter((q) => q.z < 1.25);
    // Pressed longitudinal strakes, rivets and internal bracing.
    for (const frac of [0.271, 0.347]) {
      tube(
        f,
        pts.map((q) => [s * (q.w + (q.b - q.w) * frac), q.s * frac, q.z + q.dz * frac]),
        0.011,
        GREY,
        5
      );
    }
    for (const q of pts) {
      f.col(STEEL).sph(s * (q.b * 0.995), q.s * 0.858, q.z + q.dz * 0.858, 0.009, 0.009, 0.009, 5, 3);
    }
    for (const q of pts.filter((p) => p.z > -2 && p.z < 1.12).filter((_, i) => i % 3 === 0)) {
      tube(
        f,
        [
          [s * (q.floor - 0.044), 0.191, q.z],
          [s * (q.inner - 0.021), q.s - 0.086, q.z],
          [s * (q.inner + 0.022), q.s - 0.064, q.z],
        ],
        0.024,
        GREY,
        5
      );
    }
    tube(
      f,
      [
        [s * 0.782, 0.522, -2.276],
        [s * 0.782, 0.773, -2.331],
        [s * 0.687, 0.793, -2.435],
        [s * 0.569, 0.661, -2.458],
        [s * 0.547, 0.467, -2.459],
      ],
      0.019,
      STEEL
    );
  }
  hatch(f, 0.091, 0.2, 0.387, 0.641, 0.981, GRIP);
  // Two spinning outfits secured in low port-side clips.
  for (const z of [-1.4, -0.046]) f.col(DARK).boxC(0.744, 0.378, z, 0.118, 0.035, 0.063);
  for (const x of [0.697, 0.79]) {
    f.col(sand).rod([x, 0.426, -1.69], [x, 0.426, -1.22], 0.024, 7);
    f.col(DARK).rod([x, 0.426, -1.22], [x, 0.426, 0.595], 0.009, 5);
    f.col(STEEL).rod([x, 0.426, -1.272], [x, 0.501, -1.231], 0.013, 6);
    f.col(GOLD).rod([x, 0.509, -1.276], [x, 0.509, -1.158], 0.037, 9);
  }
  // Bow-mounted electric motor folded onto its bracket, cable and prop.
  f.push(0.432, 0.708, 1.641, -0.47);
  pad(f, 0, -0.082, 0, 0.152, 0.094, 0.699, 0.039, graphite);
  f.col(STEEL).rod([0, 0.085, -0.535], [0, 0.085, 0.528], 0.021, 8);
  f.col(DARK).rod([0, 0, -0.096], [0, 0.083, -0.178], 0.041, 8);
  pad(f, 0, 0.017, -0.507, 0.146, 0.131, 0.189, 0.051, SEAL);
  f.col(DARK).rod([-0.156, 0.085, 0.49], [0.148, 0.085, 0.49], 0.064, 9);
  f.col(RED).rod([-0.091, 0.085, 0.49], [-0.063, 0.085, 0.49], 0.065, 9);
  f.col(SEAL).boxC(0.159, 0.085, 0.49, 0.013, 0.149, 0.035);
  tube(
    f,
    [
      [0, 0.09, -0.534],
      [0.047, 0.15, -0.663],
      [0.12, 0.11, -0.683],
      [0.129, 0.04, -0.485],
      [0.059, -0.033, -0.237],
    ],
    0.012,
    DARK,
    5
  );
  f.pop();
  // Fixed bracket for the stern engine and the fuel line.
  f.col(GREY).boxC(0, 0.485, -2.456, 0.202, 0.106, 0.071);
  tube(
    f,
    [
      [-0.435, 0.495, -2.332],
      [-0.413, 0.621, -2.536],
      [-0.26, 0.611, -2.659],
      [0, 0.441, -2.686],
    ],
    0.019,
    DARK
  );
}
const build = { coastal, skiff },
  cache = new Map();
export function boatGeometry(type, far = false) {
  const key = type + (far ? '-far' : '');
  if (!cache.has(key)) {
    const f = new Yard(far);
    build[type](f, f);
    if (!far) {
      f.push(...wheels[type].at);
      helmWheel(f, type);
      f.pop();
    }
    for (const at of engines[type]) {
      f.push(...at);
      outboard(f, type === 'coastal');
      f.pop();
    }
    cache.set(key, f.build().geo);
  }
  return cache.get(key);
}
export function boatParts(type) {
  const key = type + ':parts';
  if (!cache.has(key)) {
    const f = new Yard(),
      roof = new Yard(),
      motor = new Yard(),
      wheel = new Yard();
    build[type](f, roof);
    helmWheel(wheel, type);
    outboard(motor, type === 'coastal');
    cache.set(key, {
      body: f.build().geo,
      wheel: wheel.build().geo,
      wheelAt: wheels[type].at,
      motor: motor.build().geo,
      motors: engines[type].map((at) => ({ at })),
      top: roof.build().geo,
      topBox: type === 'coastal' ? hardtop : null,
    });
  }
  return cache.get(key);
}
