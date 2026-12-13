// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { transitMotion } from './car-motion.js';
import { helm, screen } from './city-cabin.js';
const coal = 0x242d35,
  black = 0x11151c,
  pale = 0xdcdeda,
  steel = 0x858e94,
  blue = 0x185769,
  bright = 0x179896,
  gold = 0xfeb82c;
const sides = [1, -1];
const aisle = 0.359,
  platform = 0.957,
  driverX = 0.684;
const wheel = { x: driverX, y: 1.801, z: 3.544, r: 0.211 };
// A real step above each axle, not legs or seat cushions through the tyres.
// Leave the curbside place opposite the middle entry clear.
const rows = [
  [2.938, platform],
  [1.785, platform],
  [0.873, aisle],
  [-0.066, aisle],
  [-1.153, aisle],
  [-2.043, platform],
  [-2.907, platform],
  [-3.778, platform],
];
function seating(m) {
  const { box, patch, bar } = m,
    seats = [];
  for (const [row, [back, floor]] of rows.entries()) {
    const driver = !row;
    for (const side of sides) {
      if ((driver || row === 3) && side < 0) continue;
      const x = side * (driver ? driverX : 0.763),
        top = floor + (driver ? 0.492 : 0.465);
      seats.push({
        role: driver ? 'driver' : 'passenger',
        row,
        x,
        side,
        back,
        top,
        floor,
        front: back + 0.414,
        tilt: -0.061,
        room: 0.554,
        wallIn: 1.095 - Math.abs(x),
        lining: 2.568,
        carHalfWidth: 1.269,
        carHalfLength: 4.28,
        ...(driver ? { wheel } : {}),
      });
      const frame = driver ? coal : row === 2 ? bright : blue;
      box(x, (floor + top) / 2 - 0.029, back + 0.136, 0.223, top - floor - 0.059, 0.165, steel);
      box(x, top - 0.064, back + 0.189, 0.481, 0.117, 0.449, coal);
      box(x, top - 0.018, back + 0.202, 0.443, 0.036, 0.394, frame);
      // Slightly dished, tapering one-piece shells with contrasting inserts.
      patch(
        [
          [0, 0.24],
          [0.281, 0.244],
          [0.548, 0.216],
          [0.632, 0.182],
        ],
        [
          [-0.88, -0.081],
          [-1, 0],
          [-0.795, 0.024],
          [0, 0],
          [0.795, 0.024],
          [1, 0],
          [0.88, -0.081],
          [-0.88, -0.081],
        ],
        ([h, w], [t, b]) => [x + t * w, top + h, back + b - h * 0.061],
        frame
      );
      patch(
        [-0.79, 0, 0.79],
        [0.108, 0.493],
        (t, h) => [x + 0.206 * t, top + h, back + 0.008 + 0.029 * Math.abs(t) - h * 0.061],
        driver ? black : 0x316980
      );
      box(x, top + 0.628, back - 0.071, 0.361, 0.024, 0.08, frame);
      if (driver) {
        box(x, top + 0.705, back - 0.088, 0.264, 0.163, 0.114, coal);
      } else {
        const a = [x - 0.121, top + 0.706, back - 0.071],
          b = [x + 0.121, top + 0.706, back - 0.071];
        bar(a, b, 0.014, gold, 6);
        for (const p of [a, b]) bar(p, [p[0], top + 0.62, p[2]], 0.014, gold, 6);
      }
    }
  }
  return seats;
}
function deck(m) {
  const { box, bar } = m;
  box(0, 0.289, -0.026, 1.204, 0.14, 8.23, coal);
  for (const s of sides)
    for (const [a, b] of [
      [-4.14, -2.85],
      [-1.747, 1.965],
      [3.066, 4.105],
    ]) {
      box(s * 0.865, 0.289, (a + b) / 2, 0.544, 0.14, b - a, coal);
    }
  box(0, 2.79, 0, 2.217, 0.094, 8.126, pale);
  box(0, 1.119, -3.992, 2.272, 0.912, 0.157, 0x58636c);
  // Central low aisle and step edges, front and rear wheel plinths.
  for (const s of sides) {
    for (const [a, b] of [
      [1.712, s > 0 ? 3.972 : 3.069],
      [-4.014, -1.284],
    ]) {
      // A bridge above the wheel, not a solid block hiding the hubs.
      const axle = a < 0 ? -2.29778 : 2.52245;
      box(s * 0.549, (aisle + platform) / 2, (a + b) / 2, 0.287, platform - aisle, b - a, coal);
      for (const [lo, hi] of [
        [a, axle - 0.543],
        [axle + 0.543, b],
      ]) {
        if (hi > lo) box(s * 0.91, (aisle + platform) / 2, (lo + hi) / 2, 0.435, platform - aisle, hi - lo, coal);
      }
      box(s * 0.774, platform - 0.016, (a + b) / 2, 0.737, 0.032, b - a, steel);
      box(s * 0.414, platform + 0.003, (a + b) / 2, 0.028, 0.011, b - a, gold);
    }
    box(s * 0.361, 2.695, 0.046, 0.143, 0.056, 7.902, 0xfff6dc);
    box(s * 0.927, 2.67, 0.046, 0.373, 0.155, 7.92, pale);
    bar([s * 0.39, 2.364, -3.674], [s * 0.39, 2.364, 3.129], 0.02, gold, 8);
    for (const z of [-3.684, -1.598, 0.702, 1.711, 2.949]) {
      bar([s * 0.388, aisle, z], [s * 0.388, 2.665, z], 0.019, gold, 7);
      box(s * 0.388, 1.256, z, 0.062, 0.127, 0.059, coal);
      box(s * 0.388, 1.265, z - 0.032, 0.036, 0.047, 0.011, 0xd44f32);
    }
    for (const z of [-3.326, -2.435, -1.984, -1.134, -0.511, 0.115, 0.927, 1.321, 2.086, 2.499]) {
      box(s * 0.389, 2.253, z, 0.027, 0.224, 0.022, coal);
      bar([s * 0.388, 2.135, z - 0.066], [s * 0.388, 2.135, z + 0.066], 0.018, gold, 6);
    }
  }
  for (const z of [-1.634, 1.673]) {
    const sign = Math.sign(z);
    for (let i = 0; i < 3; i++) {
      const y = aisle + (i + 1) * 0.149;
      box(0, y - 0.078, z + i * sign * 0.246, 0.81, 0.156, 0.249, coal);
      box(0, y, z + (i * 0.246 - 0.106) * sign, 0.804, 0.004, 0.026, gold);
    }
    box(0, 0.819, z + sign * 1.529, 0.815, 0.276, 1.858, coal);
  }
  box(-1.021, 0.352, 3.525, 0.217, 0.014, 0.896, steel);
  box(-1.021, 0.352, 0, 0.217, 0.014, 1.137, steel);
}
function cockpit(m) {
  const { box, bar, cylinder } = m;
  const panels = [
    { type: 'cluster', x: driverX, y: 1.847, z: 3.756, w: 0.35, h: 0.141 },
    { type: 'transit', x: 0.215, y: 1.785, z: 3.622, w: 0.394, h: 0.216 },
  ];
  // Driver console and windscreen return.
  box(0.554, 1.316, 3.989, 1.099, 0.783, 0.272, coal);
  box(0.553, 1.706, 3.938, 1.112, 0.083, 0.351, black);
  box(0.524, 1.546, 3.836, 1.069, 0.093, 0.317, steel);
  box(0.166, 1.587, 3.765, 0.436, 0.104, 0.437, coal);
  box(0.21, 1.723, 3.727, 0.117, 0.189, 0.094, black);
  for (const p of panels) screen(m, p);
  for (let i = 0; i < 6; i++) {
    box(0.074 + 0.051 * i, 1.618, 3.571, 0.038, 0.032, 0.071, i === 1 ? gold : i === 4 ? bright : black);
    box(0.074 + 0.051 * i, 1.636, 3.57, 0.023, 0.003, 0.015, pale);
  }
  box(1.026, 1.627, 3.575, 0.124, 0.157, 0.599, coal);
  for (let i = 0; i < 5; i++) box(1.014, 1.715, 3.479 + 0.061 * i, 0.061, 0.028, 0.046, i === 2 ? gold : black);
  cylinder(0.062, 0.03, 12, black, 0.932, 1.751, 3.722);
  for (const s of sides) {
    bar([s * 0.926, 2.601, 3.983], [s * 0.926, 2.343, 3.851], 0.017, black, 6);
    box(s * 0.926, 2.313, 3.844, 0.228, 0.122, 0.072, black, 0.082, s * 0.209);
    box(s * 0.926, 2.315, 3.808, 0.205, 0.101, 0.008, steel, 0.082, s * 0.209);
  }
  // Validator and divider, out of the driver's sightline.
  bar([-0.062, aisle, 3.214], [-0.062, 1.566, 3.214], 0.024, gold);
  box(-0.062, 1.424, 3.214, 0.189, 0.283, 0.141, coal);
  box(-0.162, 1.428, 3.214, 0.013, 0.171, 0.123, bright);
  box(0.791, 1.629, 2.732, 0.638, 1.328, 0.06, coal);
  helm(m, wheel, 'bus');
  return { kind: 'bus', name: 'City Transit', panels, eye: [driverX, 2.151, 3.061], aim: [driverX, 1.712, 5.572] };
}
export function transitCabin(m) {
  m.pen.bucket = 'details';
  m.pen.joint = 0;
  deck(m);
  const seats = seating(m);
  return { seats, cockpit: cockpit(m), plugs: transitMotion(wheel) };
}
