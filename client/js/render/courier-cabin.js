// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Courier: two individual cloth seats, a walk-through floor, storage
// shelves and a dash-mounted selector. The cargo bay is not a third seat.
import { utilitySeats, utilitySteering } from './atlas-cabin.js';
import { carMotion } from './car-motion.js';
const sides = [-1, 1],
  ink = 0x090f14,
  soft = 0x262f39,
  hard = 0x384550,
  black = 0x131a21,
  steel = 0x8d9ca3,
  bright = 0xc7d0d4,
  cloth = 0x495961,
  ochre = 0xbd7331,
  green = 0x5ac0b1;
function dash({ box, patch, steps, cylinder, bar }, wheel) {
  const panels = [];
  function display(type, x, y, z, w, h) {
    box(x, y, z + 0.039, w + 0.043, h + 0.042, 0.079, black);
    box(x, y, z - 0.002, w + 0.018, h + 0.017, 0.008, hard);
    box(x, y, z - 0.007, w + 0.01, h + 0.009, 0.006, ink);
    panels.push({ type, x, y, z: z - 0.013, w, h });
  }
  // A continuous soft upper pad over the utility fascia, returning
  // into the door on each end. Leave a deep unobstructed pedal box.
  patch(
    steps(14, -1, 1),
    [
      [1.143, 1.977],
      [1.19, 1.858],
      [1.21, 1.661],
      [1.189, 1.594],
      [1.155, 1.56],
      [0.994, 1.559],
      [0.929, 1.604],
      [0.848, 1.739],
      [0.604, 1.926],
    ],
    (u, [y, z]) => [u * 0.854, y - 0.028 * u * u, z - 0.108 * u * u],
    soft
  );
  box(0.426, 1.257, 1.536, 0.429, 0.173, 0.147, black);
  display('cluster', wheel.x, 1.267, 1.433, 0.341, 0.134);
  box(0.426, 1.357, 1.493, 0.43, 0.018, 0.163, hard);
  display('courier', -0.006, 1.231, 1.453, 0.354, 0.188);
  for (const s of sides) {
    // Upright edge vents, open cup holders and the large grab rails.
    const x = 0.734 * s;
    box(x, 1.083, 1.478, 0.119, 0.193, 0.084, steel);
    box(x, 1.083, 1.43, 0.109, 0.184, 0.02, black);
    for (let i = 0; i < 7; i++) box(x, 0.999 + i * 0.027, 1.417, 0.103, 0.009, 0.026, hard, 0.186);
    box(x, 1.077, 1.401, 0.043, 0.011, 0.023, bright);
    bar([0.759 * s, 1.354, 1.619], [0.733 * s, 1.781, 1.278], 0.023, hard, 9);
    for (const [y, z] of [
      [1.354, 1.619],
      [1.781, 1.278],
    ])
      bar([0.786 * s, y, z + 0.081], [0.748 * s, y, z], 0.024, hard, 8);
    const ring = steps(16, 0, Math.PI * 2);
    const rim = ([r, y], t) => [s * 0.723 + r * Math.cos(t), y, 1.63 + r * Math.sin(t)];
    patch(
      [
        [0.071, 1.18],
        [0.067, 1.213],
        [0.055, 1.217],
      ],
      ring,
      rim,
      steel
    );
    patch(
      [
        [0.055, 1.217],
        [0.049, 1.188],
        [0.003, 1.186],
      ],
      ring,
      rim,
      ink
    );
    for (let i = 0; i < 5; i++) box(s * (0.242 + i * 0.058), 1.218, 1.867, 0.038, 0.006, 0.081, ink, 0.045);
  }
  // Full-width document bin, rubber mat and glove box latch.
  box(-0.442, 1.11, 1.516, 0.446, 0.121, 0.079, black);
  box(-0.442, 1.119, 1.469, 0.413, 0.079, 0.02, ink);
  box(-0.442, 1.066, 1.425, 0.448, 0.022, 0.119, hard);
  box(-0.441, 1.083, 1.424, 0.423, 0.011, 0.091, soft);
  box(-0.441, 0.963, 1.508, 0.478, 0.144, 0.062, hard);
  box(-0.441, 0.986, 1.473, 0.123, 0.041, 0.012, black);
  box(-0.441, 0.994, 1.464, 0.103, 0.014, 0.01, steel);
  box(-0.443, 1.208, 1.687, 0.337, 0.026, 0.151, ink);
  box(-0.448, 1.224, 1.68, 0.301, 0.011, 0.118, hard);
  for (const s of sides) {
    box(0.102 * s, 1.061, 1.477, 0.156, 0.087, 0.097, black);
    for (let i = 0; i < 3; i++) box(0.102 * s, 1.037 + i * 0.026, 1.422, 0.141, 0.009, 0.026, steel);
    box(0.086 * s, 1.06, 1.401, 0.02, 0.048, 0.023, hard);
  }
  box(0, 1.061, 1.436, 0.035, 0.051, 0.053, hard);
  box(0, 1.063, 1.405, 0.017, 0.021, 0.013, 0xd96242);
  box(0, 0.909, 1.469, 0.392, 0.23, 0.198, black);
  for (const x of [-0.118, 0, 0.118]) {
    cylinder(0.044, 0.034, 16, steel, x, 0.949, 1.365);
    cylinder(0.039, 0.039, 16, ink, x, 0.949, 1.354);
    cylinder(0.032, 0.018, 16, soft, x, 0.949, 1.329);
    box(x + 0.012, 0.971, 1.318, 0.006, 0.012, 0.006, x > 0 ? ochre : green, -0.14);
  }
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.056;
    box(x, 0.868, 1.354, 0.051, 0.046, 0.038, hard);
    box(x, 0.874, 1.333, 0.024, 0.006, 0.005, i === 2 ? green : bright);
  }
  box(0.095, 0.758, 1.406, 0.164, 0.126, 0.198, hard, -0.16);
  bar([0.096, 0.768, 1.343], [0.096, 0.869, 1.184], 0.021, black, 9);
  box(0.096, 0.862, 1.177, 0.081, 0.085, 0.085, black, -0.145);
  box(0.096, 0.879, 1.139, 0.058, 0.036, 0.013, steel);
  box(-0.099, 0.748, 1.417, 0.191, 0.117, 0.169, soft);
  box(-0.099, 0.748, 1.329, 0.167, 0.077, 0.009, ink);
  for (const x of [0.366, 0.492]) {
    bar([x, 0.617, 1.84], [x, 0.798, 1.783], 0.013, hard, 6);
    box(x, 0.611, 1.832, 0.084, 0.096, 0.027, ink, 0.216);
    for (let i = 0; i < 3; i++) box(x, 0.582 + i * 0.025, 1.806, 0.071, 0.006, 0.01, steel);
  }
  return panels;
}
export function courierCabin(mesh, hinge, tail) {
  const { pen, box, bar } = mesh;
  pen.joint = 0;
  pen.bucket = 'details';
  // Lift only the seat/column assembly, before constructing the cabin
  // around it. Contact points and steering pivot use the same offset.
  const { p } = mesh.stream(),
    start = p.length,
    offset = 0.746,
    lift = 0.156;
  const seats = utilitySeats(mesh, offset, { frontOnly: true, face: cloth, accent: soft, insert: 0x374952, piping: 0xc0cbcb });
  utilitySteering(mesh, offset, soft);
  for (let i = start + 1; i < p.length; i += 3) p[i] += lift;
  for (const seat of seats) {
    seat.top += lift;
    seat.floor += lift;
    seat.lining = 1.941;
    seat.carHalfLength = 2.7;
    seat.carHalfWidth = 1;
    seat.toeStop = 1.884;
    seat.kneeStop = 1.531;
  }
  const wheel = seats[0].wheel;
  wheel.y += lift;
  box(0, 0.469, 1.121, 1.679, 0.096, 1.604, black);
  box(0, 2.059, 0.638, 1.544, 0.054, 0.702, soft);
  for (const s of sides) {
    box(0.424 * s, 0.587, 0.802, 0.487, 0.146, 0.48, black);
    box(0.426 * s, 0.954, 0.543, 0.542, 0.115, 0.039, soft);
    box(0.167 * s, 0.977, 0.778, 0.064, 0.063, 0.343, soft);
    box(0.166 * s, 1.009, 0.778, 0.06, 0.013, 0.292, cloth);
    bar([0.729 * s, 0.706, 0.516], [0.734 * s, 1.732, 0.442], 0.016, black, 6);
    box(0.738 * s, 1.736, 0.434, 0.056, 0.084, 0.036, steel);
    box(0.454 * s, 1.989, 0.959, 0.484, 0.044, 0.216, soft, 0.19);
    box(0.456 * s, 1.956, 0.971, 0.262, 0.008, 0.124, hard, 0.19);
  }
  box(0, 1.988, 0.884, 0.362, 0.061, 0.486, black);
  box(0, 1.951, 0.904, 0.25, 0.02, 0.169, steel);
  box(0, 1.936, 0.904, 0.227, 0.011, 0.151, bright);
  mesh.mirrorMount(1.17, [1.875, 1.281], black);
  box(0, 1.833, 1.274, 0.351, 0.096, 0.035, black);
  box(0, 1.833, 1.253, 0.33, 0.08, 0.01, 0x526471);
  const panels = dash(mesh, wheel);
  return {
    seats,
    motion: carMotion(0.926, hinge, tail, wheel.x, wheel.y, wheel.z, true),
    cockpit: { kind: 'van', name: 'Courier', panels, eye: [wheel.x, 1.513, 0.677], aim: [wheel.x, 1.28, 3.05] },
  };
}
