// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Utility seat rails and column are shared with Atlas, set forward in
// the crew cab. Everything behind the rear bench ends at the bulkhead.
import { utilitySeats, utilitySteering } from './atlas-cabin.js';
import { carMotion } from './car-motion.js';
const shift = 0.207,
  sides = [-1, 1],
  black = 0x15191f,
  vinyl = 0x333942,
  ink = 0x080c12,
  saddle = 0x865337,
  copper = 0xd17836,
  steel = 0x959da3,
  stitch = 0xe7a56b;
function fascia({ box, patch, steps, cylinder, mirrorMount }, driver) {
  const panels = [];
  const screen = (type, x, y, z, w, h) => {
    box(x, y, z + 0.021, w + 0.031, h + 0.031, 0.049, black);
    box(x, y, z - 0.004, w + 0.016, h + 0.016, 0.009, steel);
    box(x, y, z - 0.009, w + 0.011, h + 0.01, 0.004, ink);
    panels.push({ type, x, y, z: z - 0.012, w, h });
  };
  const across = steps(12, -1, 1);
  // Deep upper crash pad with a square binnacle. The centre stack projects
  // ahead of the vents so both front seats can see the screen.
  const row = (u, [y, z]) => [u * 0.769, y - 0.022 * u * u, z - 0.061 * u * u];
  patch(
    across,
    [
      [0.739, 1.129],
      [0.82, 0.975],
      [1.033, 0.969],
      [1.077, 0.932],
      [1.116, 0.941],
      [1.141, 1.019],
      [1.142, 1.257],
      [1.105, 1.39],
    ],
    row,
    black
  );
  patch(
    across,
    [
      [0.862, 0.966],
      [0.924, 0.948],
      [1.031, 0.948],
    ],
    row,
    saddle
  );
  patch(
    across,
    [
      [1.026, 0.945],
      [1.044, 0.945],
    ],
    row,
    steel
  );
  patch(
    across,
    [
      [1.045, 0.943],
      [1.052, 0.943],
    ],
    row,
    copper
  );
  const x = driver.x;
  screen('cluster', x, 1.113, 0.909, 0.332, 0.131);
  patch(
    steps(12, -1, 1),
    [
      [0.884, 0],
      [0.959, 0.005],
      [1.112, -0.08],
    ],
    (u, [z, h]) => [x + u * 0.188, 1.212 + h - 0.123 * u ** 8, z],
    vinyl
  );
  screen('summit', 0, 0.993, 0.879, 0.263, 0.288);
  box(0, 0.844, 0.952, 0.401, 0.226, 0.126, black);
  box(0, 0.816, 0.887, 0.337, 0.064, 0.05, vinyl);
  for (const s of sides) {
    for (const [v, z, w, h] of [
      [0.187, 0.917, 0.064, 0.174],
      [0.693, 0.874, 0.081, 0.156],
    ]) {
      box(v * s, 1.007, z, w + 0.013, h + 0.018, 0.059, steel);
      box(v * s, 1.007, z - 0.015, w + 0.004, h + 0.008, 0.04, ink);
      for (let i = -2; i <= 2; i++) box(v * s, 1.007 + i * 0.025, z - 0.036, w, 0.008, 0.011, vinyl);
      box(v * s, 1.009, z - 0.043, w * 0.466, 0.011, 0.01, copper);
    }
    cylinder(0.034, 0.032, 12, steel, s * 0.121, 0.812, 0.853);
    cylinder(0.028, 0.02, 12, black, s * 0.121, 0.812, 0.832);
    box(s * 0.121, 0.831, 0.82, 0.005, 0.009, 0.004, stitch);
    for (const u of [0.034, 0.063]) box(s * u, 0.811, 0.856, 0.021, 0.011, 0.012, black);
    box(0.727 * s, 0.689, 1.291, 0.118, 0.647, 0.337, black);
  }
  box(0, 0.814, 0.849, 0.032, 0.02, 0.013, 0xb8493a);
  // Passenger grab rail, cubby, pedals, mirror and roof mount.
  box(-0.437, 1.023, 0.927, 0.375, 0.091, 0.036, ink);
  for (const v of [-0.59, -0.281]) box(v, 1.013, 0.88, 0.031, 0.054, 0.085, vinyl);
  box(-0.436, 1.017, 0.837, 0.341, 0.036, 0.042, black);
  box(-0.436, 1.018, 0.813, 0.284, 0.01, 0.006, steel);
  box(-0.439, 0.903, 0.891, 0.102, 0.018, 0.046, steel);
  for (const v of [0.331, 0.497]) box(v, 0.451, 1.349, 0.081, 0.11, 0.026, vinyl, -0.352);
  mirrorMount(0.59, [1.539, 0.501], black);
  box(0, 1.507, 0.495, 0.257, 0.077, 0.029, ink);
  box(0, 1.507, 0.479, 0.235, 0.059, 0.007, 0x54677b);
  return panels;
}
function tunnel({ box, bar, patch, steps }) {
  box(0, 0.542, 0.388, 0.278, 0.359, 1.057, black);
  box(0, 0.639, 0.11, 0.293, 0.246, 0.423, vinyl);
  box(0, 0.79, 0.124, 0.313, 0.079, 0.41, saddle);
  for (const s of sides) {
    box(0.129 * s, 0.831, 0.119, 0.004, 0.002, 0.35, stitch);
    box(0.138 * s, 0.725, 0.598, 0.009, 0.018, 0.541, steel);
  }
  // Shifter, short-throw switches and two rubber-lined cup wells.
  bar([0.072, 0.717, 0.581], [0.072, 0.825, 0.546], 0.022, vinyl, 8);
  box(0.072, 0.831, 0.548, 0.071, 0.046, 0.078, steel, 0.177);
  box(0.072, 0.837, 0.541, 0.062, 0.052, 0.078, black, 0.177);
  box(0.072, 0.855, 0.502, 0.046, 0.009, 0.007, copper);
  for (const z of [0.43, 0.582]) {
    const p = ([r, y], a) => [-0.06 + r * Math.cos(a), y, z + r * Math.sin(a)];
    patch(
      [
        [0.063, 0.722],
        [0.059, 0.732],
        [0.052, 0.732],
      ],
      steps(10, 0, 2 * Math.PI),
      p,
      steel
    );
    patch(
      [
        [0.052, 0.732],
        [0.002, 0.725],
      ],
      steps(10, 0, 2 * Math.PI),
      p,
      ink
    );
  }
  for (const z of [0.38, 0.411, 0.442]) box(0.073, 0.725, z, 0.047, 0.01, 0.019, vinyl);
  box(0, 0.678, -0.116, 0.213, 0.101, 0.038, steel);
  box(0, 0.678, -0.135, 0.207, 0.09, 0.013, ink);
  for (let j = 0; j < 4; j++) box(0, 0.644 + j * 0.02, -0.143, 0.194, 0.006, 0.009, vinyl);
}
export function summitCabin(mesh, hinge, split, lift, forward, model) {
  const { pen, box } = mesh;
  pen.joint = 0;
  pen.bucket = 'details';
  const seats = utilitySeats(mesh, shift, { face: saddle, accent: 0x463431, piping: stitch, insert: 0x774932 });
  const wheel = seats[0].wheel;
  utilitySteering(mesh, shift, copper);
  box(0, 0.328, 0.185, 1.59, 0.066, 2.35, black);
  box(0, 0.769, -1.013, 1.625, 0.853, 0.06, black);
  box(0, 1.186, -1.002, 1.586, 0.045, 0.084, vinyl);
  const panels = fascia(mesh, wheel);
  tunnel(mesh);
  // Match the shell's rigid translation without scaling the people,
  // changing the reach to the controls or shortening a door animation.
  for (const seat of seats) {
    seat.carHalfLength = model.L / 2;
    seat.carHalfWidth = model.W / 2;
    for (const k of ['floor', 'top', 'lining']) seat[k] += lift;
    for (const k of ['front', 'back', 'toeStop', 'kneeStop']) seat[k] += forward;
  }
  for (const anchor of [wheel, ...panels]) {
    anchor.y += lift;
    anchor.z += forward;
  }
  return {
    seats,
    motion: carMotion(0.911, hinge + forward, split + forward, wheel.x, wheel.y, wheel.z),
    cockpit: {
      kind: 'pickup',
      name: 'Summit',
      panels,
      eye: [wheel.x, 1.357 + lift, 0.138 + forward],
      aim: [wheel.x, 1.199 + lift, 2.393 + forward],
    },
  };
}
