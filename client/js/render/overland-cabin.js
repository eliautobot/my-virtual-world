// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Distinct fasciae share the measured utility seat rails, tilt column and
// hand grips. Translate those parts as a unit; never scale an occupant.
import { utilitySeats, utilitySteering } from './atlas-cabin.js';
import { carMotion } from './car-motion.js';
const black = 0x0a0d12,
  charcoal = 0x21272b,
  alloy = 0xa7b0bb,
  stone = 0x414951,
  silver = 0xc2c5c9;
const sides = [-1, 1];
export function interior(m, o) {
  const { trail, hinge, w, split, belt, eave, spec } = o;
  const { pen, box, bar, patch, cylinder, steps, pad } = m;
  const leather = trail ? 0x35383a : 0x8a5845,
    thread = trail ? 0xed8827 : 0xd3ad89,
    metal = trail ? 0xba6031 : 0x86705b;
  const shift = trail ? 0.062 : 0.073,
    lift = trail ? 0.168 : 0.174;
  pen.joint = 0;
  m.trim();
  const buf = m.stream(),
    start = buf.p.length;
  const seats = utilitySeats(m, shift, {
    face: leather,
    accent: trail ? 0x24282c : 0x3e2728,
    piping: thread,
    insert: trail ? 0x484e52 : 0xa97357,
  });
  const wheel = seats[0].wheel;
  utilitySteering(m, shift, trail ? charcoal : 0x3b2f2b);
  for (let i = start + 1; i < buf.p.length; i += 3) buf.p[i] += lift;
  for (const seat of seats) {
    for (const k of ['top', 'floor']) seat[k] += lift;
    seat.lining = eave - 0.072;
    seat.carHalfLength = spec.L / 2;
    seat.carHalfWidth = spec.W / 2;
  }
  wheel.y += lift;
  const floor = seats[0].floor;
  box(0, floor - 0.039, -0.115, 1.576, 0.078, 2.781, black);
  box(0, 0.813, -1.568, 1.59, 0.708, 0.898, charcoal);
  box(0, 1.16, -1.582, 1.562, 0.043, 0.811, black);
  for (const s of sides) {
    box(s * (trail ? 0.597 : 0.725), 0.771, 1.135, trail ? 0.096 : 0.128, 0.602, 0.339, charcoal);
    box(s * 0.683, 0.905, -1.397, 0.231, 0.544, 0.635, black);
    box(s * 0.76, 1.169, -1.588, 0.116, 0.036, 0.837, stone);
  }
  // Rolled dash top with a contrasting continuous stitched rail.
  const z = wheel.z + 0.147,
    y = wheel.y + 0.065;
  const x = wheel.x;
  const main = steps(12, -1, 1),
    at = (u, [d, h]) => [0.786 * u, belt + h - 0.014 * u ** 4, z + d - 0.034 * u * u];
  patch(
    main,
    [
      [0.35, -0.177],
      [0.361, -0.032],
      [0.244, 0.032],
      [0.111, 0.036],
      [0.068, 0.021],
      [0.048, -0.018],
      [0.044, -0.245],
      [0.094, -0.282],
      [0.315, -0.329],
    ],
    at,
    charcoal
  );
  patch(
    main,
    [
      [0.049, -0.012],
      [0.035, -0.043],
      [0.033, -0.201],
      [0.058, -0.229],
    ],
    at,
    trail ? metal : leather
  );
  patch(
    main,
    [
      [0.041, -0.238],
      [0.037, -0.245],
    ],
    at,
    trail ? stone : silver
  );
  patch(
    main,
    [
      [0.039, -0.024],
      [0.038, -0.027],
    ],
    at,
    thread
  );
  for (const s of sides) {
    bar([s * 0.68, belt + 0.038, 0.951], [s * 0.633, belt + 0.047, 1.061], 0.016, black);
    box(s * 0.617, belt + 0.042, 0.875, 0.139, 0.012, 0.052, black);
  }
  const panels = [];
  function screen(type, cx, cy, cz, width, h) {
    pad(cx, cy, cz + 0.021, width + 0.036, h + 0.031, 0.052, 0.014, black);
    box(cx, cy, cz - 0.004, width + 0.016, h + 0.012, 0.006, stone);
    box(cx, cy, cz - 0.009, width + 0.007, h + 0.006, 0.005, black);
    panels.push({ type, x: cx, y: cy, z: cz - 0.013, w: width, h });
  }
  function nozzle(cx, cy, cz, r) {
    cylinder(r, 0.05, 16, trail ? stone : silver, cx, cy, cz);
    cylinder(r * 0.86, 0.012, 16, black, cx, cy, cz - 0.028);
    if (trail) {
      for (const i of [-1, 0, 1]) box(cx, cy + 0.023 * i, cz - 0.037, 0.088, 0.006, 0.012, alloy);
    } else {
      for (let i = 0; i < 6; i++) {
        const t = (i * Math.PI) / 3;
        box(cx + 0.026 * Math.sin(t), cy + 0.026 * Math.cos(t), cz - 0.037, 0.01, 0.044, 0.012, stone, 0, 0, -t - 0.34);
      }
      cylinder(0.018, 0.012, 10, alloy, cx, cy, cz - 0.041);
    }
  }
  if (trail) {
    pad(x, y + 0.015, z + 0.053, 0.431, 0.201, 0.128, 0.058, black);
    screen('cluster', x, y, z - 0.009, 0.352, 0.143);
    screen('ridgeback', -0.022, y - 0.065, z - 0.035, 0.354, 0.191);
    nozzle(0.686, belt - 0.098, z + 0.009, 0.063);
    nozzle(-0.679, belt - 0.098, z + 0.009, 0.063);
    for (const s of sides) nozzle(s * 0.098 - 0.023, y - 0.242, z - 0.027, 0.059);
    // Passenger grab handle, separate range lever, toggle row and stitched pad.
    for (const sx of [-0.591, -0.259]) box(sx, belt - 0.155, z - 0.024, 0.042, 0.095, 0.103, black);
    bar([-0.596, belt - 0.138, z - 0.067], [-0.251, belt - 0.138, z - 0.067], 0.024, black, 8);
    bar([-0.56, belt - 0.138, z - 0.067], [-0.29, belt - 0.138, z - 0.067], 0.026, stone, 8);
    box(0.075, 0.899, 0.521, 0.041, 0.16, 0.038, alloy, 0.317);
    cylinder(0.031, 0.048, 12, black, 0.075, 0.982, 0.544);
  } else {
    // Continuous wraparound binnacle, paired displays and turbine outlets.
    pad(0.199, y - 0.012, z + 0.055, 0.941, 0.228, 0.096, 0.046, black);
    screen('cluster', x, y, z, 0.391, 0.159);
    screen('monarch', -0.023, y, z, 0.418, 0.159);
    for (const cx of [-0.68, -0.119, 0.072, 0.69]) nozzle(cx, belt - 0.154, z - 0.012, 0.064);
    for (let i = -1; i <= 1; i++) {
      box(-0.027 + i * 0.025, belt - 0.142, z - 0.034, 0.021, 0.042, 0.026, alloy);
      box(-0.027 + i * 0.025, belt - 0.132, z - 0.049, 0.008, 0.007, 0.004, black);
    }
    for (let i = 0; i < 5; i++) box(-0.45, belt - 0.05 - i * 0.018, z + 0.012, 0.302, 0.009, 0.032, i % 2 ? 0x593527 : 0x694431);
    bar([-0.607, belt - 0.179, z - 0.039], [-0.29, belt - 0.179, z - 0.039], 0.019, silver, 8);
    for (const cx of [-0.612, -0.291]) box(cx, belt - 0.179, z, 0.025, 0.031, 0.086, charcoal);
  }
  const cy = belt - 0.324;
  box(-0.02, cy, z + 0.016, 0.36, 0.085, 0.129, black);
  for (let i = -3; i <= 3; i++) {
    const cx = i * 0.039 - 0.022;
    box(cx, cy, z - 0.052, 0.033, 0.036, 0.023, i ? stone : 0x992023, -0.21);
    box(cx, cy + 0.005, z - 0.066, 0.014, 0.004, 0.004, silver);
  }
  for (const s of sides) {
    cylinder(0.029, 0.04, 14, alloy, s * 0.17 - 0.02, cy, z - 0.046);
    cylinder(0.023, 0.012, 14, charcoal, s * 0.17 - 0.02, cy, z - 0.071);
  }
  // Console, cup recesses, parking selector and arm rest.
  box(0, 0.696, 0.192, 0.32, 0.327, 1.045, black);
  pad(0, 0.869, 0.247, 0.291, 0.826, 0.054, 0.042, trail ? stone : 0x43302b, 'y');
  for (const s of sides) {
    box(s * 0.136, 0.899, 0.235, 0.009, 0.011, 0.726, alloy);
  }
  const circles = steps(14, 0, 2 * Math.PI);
  for (const s of sides)
    for (const [r1, r2, c] of [
      [0.001, 0.042, black],
      [0.042, 0.049, alloy],
    ])
      patch([r1, r2], circles, (r, t) => [s * 0.054 + r * Math.cos(t), 0.9, 0.14 + r * Math.sin(t)], c);
  pad(0, 0.92, -0.083, 0.279, 0.287, 0.092, 0.036, leather, 'y');
  box(-0.043, 0.922, 0.417, 0.109, 0.049, 0.198, black);
  box(-0.043, 0.978, 0.416, 0.047, 0.114, 0.047, alloy, 0.217);
  pad(-0.043, 1.043, 0.426, 0.081, 0.067, 0.102, 0.021, charcoal);
  if (!trail) {
    patch([0.034, 0.044], circles, (r, t) => [0.072 + r * Math.cos(t), 0.926, 0.374 + r * Math.sin(t)], silver);
    box(0.072, 0.915, 0.374, 0.076, 0.023, 0.073, black);
  }
  // Slim central mirror leaves the driver a clear line over the bonnet.
  bar([0, eave - 0.055, o.screen - 0.078], [0, eave - 0.164, o.screen - 0.153], 0.013, black);
  pad(0, eave - 0.161, o.screen - 0.153, 0.245, 0.074, 0.042, 0.02, black);
  box(0, eave - 0.16, o.screen - 0.176, 0.218, 0.057, 0.007, 0x5a6970);
  return {
    seats,
    motion: carMotion(w + 0.003, hinge, split, x, wheel.y, wheel.z),
    cockpit: { kind: spec.n, name: o.name, panels, eye: [x, 1.357 + lift, -0.069 + shift], aim: [x, 1.185 + lift, 2.49] },
  };
}
