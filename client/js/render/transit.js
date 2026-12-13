// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// City Transit 06. A low-entry two-axle midibus built to the actual
// 8.56 m collision body, not the nominal 11.6 m lane reservation.
import { createCarMesh } from './car-mesh.js';
import { curve, ease, finishCoach, mix, pt } from './coachwork.js';
import { streetWheel, paintText } from './street-trim.js';
import { transitCabin } from './transit-cabin.js';
import { bays } from './transit-doors.js';
const sides = [-1, 1],
  axles = [2.52245, -2.29778],
  R = 0.428919,
  half = 4.273,
  end = 4.018;
const cream = 0xf4f2e9,
  turquoise = 0x00a99f,
  teal = 0x006471,
  navy = 0x123344,
  glass = 0x23465b,
  black = 0x0b131d,
  coal = 0x202b33,
  steel = 0x8594a2,
  yellow = 0xf7b842,
  light = 0xd0dcd9,
  red = 0xa1393e;
const front = curve([
  [0.206, 0.138],
  [0.276, 0.069],
  [0.449, 0.015],
  [0.612, 0.018],
  [0.86, 0.031],
  [1.093, 0.048],
  [1.461, 0.055],
  [2.078, 0.085],
  [2.433, 0.127],
  [2.733, 0.164],
  [2.861, 0.219],
]);
const rear = curve([
  [0.206, 0.081],
  [0.303, 0.033],
  [0.516, 0.014],
  [0.776, 0.034],
  [1.124, 0.039],
  [2.365, 0.065],
  [2.735, 0.096],
  [2.861, 0.162],
]);
const width = (y) => 1.165 - 0.046 * (1 - ease((y - 0.204) / 0.222)) - 0.033 * ease((y - 2.06) / 0.776);
const perimeter = [0, 0.174, 0.34, 0.51, 0.68, 0.812, 0.878, 0.916, 0.943, 0.968, 0.984, 0.997, 1];
// The nose wraps into the sides; glass, rubber, wipers and light inserts
// all follow the same sweep. Also used by the lower detail instance.
function face(dir, s, t, y, pad = 0) {
  const round = (Math.max(0, (t - 0.812) / 0.188) * Math.PI) / 2;
  const z = half - (dir > 0 ? front(y) : rear(y));
  const bow = 0.055 * Math.min(1, t / 0.812) ** 2;
  const x = t <= 0.812 ? t : 0.812 + 0.188 * Math.sin(round);
  return [s * x * width(y), y, dir * (end + (z - end - bow) * Math.cos(round) + pad)];
}
function fascia(m, dir, s) {
  const { pen, steps, patch, box, bar } = m;
  const nose = dir > 0;
  const p = (t, y, d = 0) => face(dir, s, t, y, d);
  const band = (bucket, h, col, offset = 0, ts = perimeter) => {
    pen.bucket = bucket;
    patch(ts, h, (t, y) => p(t, y, offset), col, s !== dir);
  };
  band('paint', [0.206, 0.251, 0.322, 0.447, 0.581, 0.751, 0.865, 0.95, 1.08, 1.196], cream);
  band('details', [0.206, 0.236, 0.29], navy, 0.006);
  band('details', [0.304, 0.326], turquoise, 0.006);
  if (nose) {
    // The light blades sweep up into the lower edge of the windscreen.
    band('details', [0.933, 1.084, 1.196], black, 0.003);
    band('glass', [1.196, 1.405, 1.68, 1.99, 2.243, 2.441], glass);
    band('details', [0.978, 1.04, 1.197, 1.415, 1.674, 1.99, 2.243, 2.441], black, 0.008, [0.902, 0.937, 0.963, 0.985, 1]);
    pen.bucket = 'details';
    const stroke = (a, b, top, base, c, pad, n = 12) => {
      patch(
        steps(n),
        steps(Math.ceil(Math.max(...[0, 0.5, 1].map((u) => top(u) - base(u))) / 0.069)),
        (u, t) => p(mix(a, b, u), mix(top(u), base(u), t), pad),
        c
      );
    };
    stroke(
      0,
      0.954,
      (u) => 1.089 + 0.098 * u ** 5,
      (u) => 0.772 - 0.294 * u ** 5,
      black,
      0.007,
      20
    );
    stroke(
      0,
      0.937,
      (u) => 0.893 + 0.122 * u ** 5,
      (u) => 0.865 + 0.122 * u ** 5,
      turquoise,
      0.018,
      20
    );
    stroke(
      0.488,
      0.92,
      (u) => 0.848 + 0.093 * u ** 2,
      (u) => 0.817 + 0.092 * u ** 2,
      light,
      0.024
    );
    for (let i = 0; i < 3; i++) {
      const a = 0.603 + i * 0.085;
      stroke(
        a,
        a + 0.061,
        () => 0.8 + 0.012 * i,
        () => 0.755 + 0.008 * i,
        light,
        0.027,
        3
      );
    }
    stroke(
      0.859,
      0.895,
      (u) => 0.913 + 0.002 * u,
      (u) => 0.637 + 0.032 * u,
      light,
      0.028,
      5
    );
    stroke(
      0.905,
      0.936,
      () => 0.781,
      () => 0.682,
      amber,
      0.028,
      4
    );
    stroke(
      0.568,
      0.899,
      (u) => 0.643 - 0.126 * u,
      (u) => 0.349 + 0.015 * u,
      navy,
      0.017
    );
    stroke(
      0.639,
      0.762,
      (u) => 0.475 - 0.016 * u,
      (u) => 0.459 - 0.014 * u,
      steel,
      0.023,
      5
    );
    for (let j = 0; j < 3; j++)
      stroke(
        0,
        0.467,
        (u) => 0.62 - j * 0.056 - 0.034 * u * u,
        (u) => 0.6 - j * 0.056 - 0.034 * u * u,
        coal,
        0.009
      );
    // Wiper following the compound screen and a low parked arm.
    bar(p(0.313, 1.037, 0.025), p(0.607, 1.216, 0.028), 0.011, coal, 6);
    stroke(
      0.13,
      0.852,
      (u) => 1.192 + 0.068 * u,
      (u) => 1.176 + 0.068 * u,
      coal,
      0.033,
      10
    );
  } else {
    band('details', [1.196, 1.511, 1.558], black);
    band('glass', [1.558, 1.85, 2.19, 2.441], glass);
    band('details', [0.439, 0.733, 1.163, 1.57, 2.1, 2.441], black, 0.013, [0.808, 0.852, 0.89, 0.916, 0.943, 0.968, 0.982]);
    band('details', [1.445, 1.483], turquoise, 0.011);
    for (let j = 0; j < 6; j++) band('details', [0.673 + 0.069 * j, 0.702 + 0.069 * j], coal, 0.007, [0, 0.21, 0.43, 0.57, 0.719]);
    for (const [a, b, y, h, c] of [
      [0.844, 0.891, 0.612, 0.757, red],
      [0.844, 0.891, 1.422, 0.91, red],
      [0.891, 0.949, 2.259, 0.073, red],
      [0.891, 0.949, 0.612, 0.071, red],
      [0.898, 0.945, 0.84, 0.064, steel],
      [0.898, 0.945, 0.944, 0.097, amber],
    ]) {
      band('details', steps(Math.ceil(h / 0.235), y, y + h), c, 0.022, steps(4, a, b));
    }
    band('details', [2.31, 2.347], red, 0.012, [0, 0.34]);
  }
  band('details', [2.441, 2.612, 2.747], black);
  band('details', [2.738, 2.772], turquoise, 0.006);
  band('paint', [2.747, 2.811, 2.861], cream);
  band('details', [2.566, 2.612], amber, 0.016, [0.884, 0.919]);
  // Roof and undertray run back to the side seams.
  pen.bucket = 'paint';
  patch(perimeter, [0, 1], (t, u) => pt(p(t, 2.861), [s * width(2.861) * t, 2.868, dir * (end - 0.052)], u), cream, s === dir);
  pen.bucket = 'details';
  patch(perimeter, [0, 1], (t, u) => pt(p(t, 0.206), [s * width(0.206) * t, 0.213, dir * (end - 0.046)], u), black);
  if (s < 0) return;
  const at = (x, y, d) => face(dir, Math.sign(x) || 1, Math.abs(x) / width(y), y, d);
  const name = nose ? '06 CENTRAL' : '06';
  pen.joint = 14;
  paintText(m, name, (x, h) => at(dir * x, 2.601 + h, 0.015), 0.16, 0xffc451, 0.081, 0.757);
  pen.joint = 0;
  if (!nose) paintText(m, 'CITY TRANSIT', (x, h) => at(-x, 1.321 + h, 0.017), 0.099, cream, 0.066);
  const plateZ = dir * (half - 0.006);
  box(0, 0.422, plateZ - dir * 0.026, 0.465, 0.153, 0.05, black);
  box(0, 0.422, plateZ, 0.438, 0.123, 0.005, 0xf0d995);
  paintText(m, 'CT 06', (x, h) => [dir * x, 0.422 + h, dir * half], 0.075, black, 0.079);
}
const amber = 0xe87c13;
function flank(m, s) {
  const { patch, pen, steps, box } = m;
  const passages = s < 0 ? bays : [];
  const parts =
    s < 0
      ? [
          [-end, -0.595],
          [0.595, 3.1],
        ]
      : [[-end, end]];
  const p = (z, y, d = 0) => [s * (width(y) + d), y, z];
  const strip = (a, b, heights, c, pad = 0, bucket = 'details') => {
    pen.bucket = bucket;
    patch([a, b], heights, (z, y) => p(z, y, pad), c, s > 0);
  };
  for (const [a, b] of parts) {
    strip(a, b, [0.964, 1.048, 1.196], cream, 0, 'paint');
    // Continuous top band; black rubber surrounds individual curved panes.
    strip(a, b, [1.196, 1.271], black);
    strip(a, b, [2.421, 2.589, 2.747], black);
    const cuts = [a, ...[-3.44, -2.044, -0.697, 0.71, 2.028, 3.071].filter((z) => z > a + 0.07 && z < b - 0.07), b];
    for (let i = 1; i < cuts.length; i++) {
      const lo = cuts[i - 1],
        hi = cuts[i];
      const h = [1.271, 1.82, 2.041, 2.201, 2.421];
      strip(lo, lo + 0.033, h, black);
      strip(lo + 0.033, hi - 0.033, h, glass, 0, 'glass');
      strip(hi - 0.033, hi, h, black);
      strip(lo, hi, [2.14, 2.164], black, 0.004);
    }
    const lo = a,
      hi = b;
    const cutsAtWheels = axles.filter((z) => z > lo && z < hi).reverse();
    let last = lo;
    const panel = (a, b) => {
      if (b <= a) return;
      strip(a, b, [0.206, 0.266, 0.337, 0.416, 0.6, 0.801, 0.964], cream, 0, 'paint');
      strip(a, b, [0.206, 0.257, 0.318], navy, 0.005);
      strip(a, b, [0.319, 0.354, 0.423], teal, 0.006);
      strip(a, b, [0.435, 0.475], turquoise, 0.006);
      if (b - a > 0.81) strip((a + b) / 2 - 0.003, (a + b) / 2 + 0.003, [0.492, 0.948], 0x6a8388, 0.003);
    };
    for (const z of cutsAtWheels) {
      const radius = 0.526;
      panel(last, z - radius);
      const edge = [
        [-radius, 0.206],
        [-radius, 0.276],
        [-radius, 0.334],
        ...steps(20, 0, Math.PI).map((t) => [-radius * Math.cos(t), R + radius * Math.sin(t)]),
        [radius, 0.334],
        [radius, 0.276],
        [radius, 0.206],
      ];
      pen.bucket = 'paint';
      patch(edge.slice(3, -3), [0, 1], ([u, y], v) => p(z + u, mix(y, 0.964, v)), cream, s > 0);
      pen.bucket = 'details';
      const arch = ([u, y], v, d) => [s * (width(y) + d), y - v * Math.max(0, (y - R) / radius), z + u * (1 - v / radius)];
      patch(
        edge,
        [
          [0, 0],
          [0.012, 0.007],
          [0.034, 0.006],
          [0.042, -0.004],
        ],
        (e, [v, d]) => arch(e, v, d),
        coal
      );
      patch(edge, [-0.004, -0.447], (e, d) => arch(e, 0.042, d), black);
      patch(edge, [0, 1], (e, t) => pt(arch(e, 0.042, -0.447), [s * 0.6, 0.361, z + e[0] * 0.19], t), black);
      last = z + radius;
      strip(z - 0.717, z - 0.621, [0.617, 0.651], amber, 0.005);
    }
    panel(last, hi);
  }
  strip(-end, end, [2.747, 2.811, 2.861], cream, 0, 'paint');
  strip(-end, end, [2.738, 2.772], turquoise, 0.006);
  strip(-end, end, [2.557, 2.631], navy, 0.004);
  // Short run number over the curbside windows.
  if (s < 0) {
    box(-1.166, 2.351, 2.541, 0.024, 0.221, 0.883, black);
    pen.joint = 14;
    paintText(m, '06 CENTRAL', (u, v) => [-1.183, 2.352 + v, 2.541 + u], 0.082, 0xffc451, 0.077, 0.67);
  }
  pen.joint = 0;
  // A rising ribbon behind the rear axle. Inset service hatch and intakes.
  const sweep = (u, t) => {
    const z = -end + u * 2.93,
      rise = ease((z + 2.391) / 0.96);
    return p(z, 1.096 - 0.639 * rise + (0.033 + 0.02 * rise) * t, 0.011);
  };
  patch(steps(17), [-0.63, 0.62], sweep, turquoise);
  patch(steps(17), [0.65, 1.09], sweep, teal);
  strip(-3.915, -3.048, [0.52, 0.852], navy, 0.008);
  for (let j = 0; j < 6; j++) strip(-3.88, -3.081, [0.562 + j * 0.047, 0.579 + j * 0.047], steel, 0.012);
  const x = s * 1.175,
    z = s > 0 ? 0.247 : 1.263;
  paintText(m, 'CITY TRANSIT', (u, v) => [x, 0.791 + v, z - s * u], s > 0 ? 0.158 : 0.112, navy, 0.072);
  paintText(m, '06', (u, v) => [s * 1.171, 1.003 + v, -3.712 - s * u], 0.11, teal, 0.079);
  for (const b of passages) plugDoor(m, b);
}
function plugDoor(m, bay) {
  const { box, pen, patch } = m;
  const front = bay === bays[0],
    z = bay.z,
    w = bay.half;
  for (const s of sides) {
    const center = z + (s * w) / 2;
    pen.joint = (front ? 10 : 12) + (s > 0 ? 1 : 0);
    pen.bucket = 'details';
    for (const t of sides) box(-1.159, 1.447, center + t * (w / 2 - 0.025), 0.044, 2.33, 0.05, black);
    for (const [a, b] of [
      [0.282, 0.451],
      [1.147, 1.246],
      [2.409, 2.611],
    ])
      box(-1.159, (a + b) / 2, center, 0.044, b - a, w - 0.087, black);
    box(-1.182, 1.197, center, 0.008, 0.022, w - 0.042, turquoise);
    box(-1.13, 1.244, z + s * 0.074, 0.029, 1.33, 0.028, yellow);
    box(-1.182, 0.389, center, 0.009, 0.015, w - 0.097, steel);
    pen.bucket = 'glass';
    for (const h of [
      [0.45, 1.15],
      [1.244, 2.416],
    ])
      patch([center - w / 2 + 0.044, center + w / 2 - 0.044], h, (t, y) => [-1.16, y, t], glass);
  }
  pen.joint = 0;
  pen.bucket = 'details';
  box(-1.148, 2.682, z, 0.094, 0.131, 2 * w, black);
  box(-1.202, 2.611, z, 0.033, 0.055, 2 * w, navy);
  box(-1.181, 2.754, z, 0.034, 0.025, 2 * w, turquoise);
  box(-1.108, 0.275, z, 0.145, 0.069, 2 * w, navy);
  box(-1.139, 0.329, z, 0.085, 0.019, 2 * w, yellow);
}
function equipment(m) {
  const { box, bar, pen, patch, steps } = m;
  pen.bucket = 'paint';
  box(0, 2.849, 0, 2 * width(2.861), 0.038, 2 * end, cream);
  // Radiused rooftop modules kept below the original height limit.
  for (const [z, l, h] of [
    [-1.85, 2.976, 0.245],
    [1.296, 2.907, 0.164],
  ]) {
    pen.bucket = 'details';
    box(0, 2.885, z, 1.898, 0.079, l, coal);
    pen.bucket = 'paint';
    const curve = (t) => (Math.abs(t) < 1e-5 ? 0 : Math.sign(t) * Math.abs(t) ** 0.266);
    patch(
      [
        [0.006, 1],
        [h - 0.062, 0.972],
        [h - 0.009, 0.924],
        [h, 0.788],
        [h, 0],
      ],
      steps(28, 0, Math.PI * 2),
      ([y, r], t) => [r * 0.977 * curve(Math.cos(t)), 2.886 + y, z + r * l * 0.512 * curve(Math.sin(t))],
      cream
    );
    pen.bucket = 'details';
    for (const s of sides) {
      box(s * 0.419, 2.887 + h, z, 0.646, 0.011, l * 0.534, coal);
      for (let j = -5; j <= 5; j++) box(s * 0.419, 2.896 + h, z + 0.126 * j, 0.639, 0.013, 0.026, steel);
    }
  }
  for (const s of sides) {
    bar([s * 1.069, 2.436, 3.993], [s * 1.201, 2.412, 4.139], 0.028, black);
    bar([s * 1.201, 2.412, 4.139], [s * 1.204, 2.169, 4.147], 0.021, black);
    box(s * 1.204, 2.041, 4.136, 0.124, 0.322, 0.094, navy);
    box(s * 1.204, 2.04, 4.085, 0.109, 0.296, 0.012, steel);
  }
}
function distant(m) {
  const { patch, pen, steps, box } = m;
  pen.bucket = 'far';
  pen.joint = 1;
  for (const s of sides) {
    const side = (a, b, c) => patch([-end, end], [a, b], (z, y) => [s * width(y), y, z], c, s > 0);
    side(0.214, 0.408, teal);
    side(0.408, 1.196, cream);
    side(1.196, 2.746, glass);
    side(2.746, 2.86, cream);
    for (const z of [-3.44, -2.044, -0.697, 0.71, 2.028, 3.071])
      patch([z - 0.037, z + 0.037], [1.196, 2.746], (u, y) => [s * (width(y) + 0.01), y, u], black);
    for (const z of axles) {
      const arc = steps(11, 0, 2 * Math.PI);
      const at = (x, r, t) => [s * x, R * (1 + r * Math.cos(t)), z + R * r * Math.sin(t)];
      patch([0.929, 1.183], arc, (x, t) => at(x, 1, t), black, s > 0);
      for (const [a, b, col] of [
        [0, 0.61, steel],
        [0.61, 1, black],
      ])
        patch([a, b], arc, (r, t) => at(1.183, r, t), col, s < 0);
    }
    for (const dir of sides) {
      const band = (a, b, c, cols = [0, 0.81, 0.958, 1], pad = 0) =>
        patch(cols, [a, b], (t, y) => face(dir, s, t, y, pad), c, s !== dir);
      band(0.214, 1.053, cream);
      band(1.053, 2.746, glass);
      band(2.746, 2.861, cream);
      band(0.708, 0.853, dir > 0 ? light : red, [0.622, 0.812, 0.92], 0.037);
    }
  }
  box(0, 2.823, 0, 2.251, 0.084, 8.062, cream);
  box(0, 2.966, -0.266, 1.89, 0.207, 6.179, cream);
  for (const { half, z } of bays) box(-1.161, 1.419, z, 0.058, 2.253, 2 * half, black);
}
export function buildTransit() {
  const m = createCarMesh();
  for (const s of sides) {
    for (const dir of sides) fascia(m, dir, s);
    flank(m, s);
  }
  equipment(m);
  const cabin = transitCabin(m);
  streetWheel(m, R, 0.164, 'bus');
  distant(m);
  const lamps = { front: sides.map((s) => face(1, s, 0.728, 0.85, 0.024)), rear: sides.map((s) => face(-1, s, 0.864, 1.23, 0.022)) };
  return finishCoach(m, {
    type: 'bus',
    model: 'City Transit',
    label: 'Transit',
    axles,
    track: 1.879072,
    radius: R,
    size: [half * 2, 2.54, 3.15],
    lamps,
    cabin,
    fixed: true,
    beamLength: 12,
  });
}
