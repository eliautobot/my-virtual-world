// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Seating and cabin controls share their anchors with the actual poses.
import { carMotion } from './car-motion.js';
const black = 0x11161d,
  coal = 0x272e38,
  metal = 0xaeb7bd,
  dark = 0x090d12,
  grey = 0x4a5462;
const sides = [1, -1],
  tau = Math.PI * 2;
const round = (t) => Math.sign(t) * Math.sqrt(Math.abs(t));
function chair(m, seat, cab) {
  const { patch, steps, box, bar } = m;
  const { x, top: y, back: z, tilt, row } = seat;
  const bolster = cab ? 0x352f2c : 0x203042,
    cloth = cab ? 0x786550 : 0x617780,
    edge = cab ? 0xba9c72 : 0xf37840;
  const face = (h) => z + tilt * (h - 0.12);
  // Rolled bolster around a recessed insert.
  patch(
    [
      [-0.249, -0.018],
      [-0.22, 0.025],
      [-0.169, 0.003],
      [0, 0],
      [0.169, 0.003],
      [0.22, 0.025],
      [0.249, -0.018],
    ],
    [
      [-0.04, -0.089],
      [-0.04, -0.012],
      [0.274, 0],
      [0.368, -0.011],
      [0.38, -0.085],
      [-0.04, -0.089],
    ],
    ([a, b], [c, d]) => [x + a, y + b + d, z + c],
    bolster
  );
  patch(
    [
      [-0.05, -0.09],
      [-0.04, 0.16],
      [-0.062, 0.42],
      [-0.09, 0.53],
    ],
    [
      [-0.04, -0.7],
      [0.036, -1],
      [0.144, -0.94],
      [0.17, -0.762],
      [0.159, 0.762],
      [0.144, 0.94],
      [0.036, 1],
      [-0.04, 0.7],
      [-0.04, -0.7],
    ],
    ([a, h], [u, t]) => [x + t * (h > 0.38 ? 0.211 : 0.244), y + h, face(h) - u + 0.047 + a],
    bolster
  );
  const pad = (u, v, bias = 0) => {
    const h = 0.096 + 0.382 * v;
    return [x + u * (0.159 - 0.034 * v), y + h, face(h) + 0.008 + 0.034 * u * u - 0.03 * v * v + bias];
  };
  patch(steps(5, -1, 1), [0, 0.32, 0.83, 1], (u, v) => pad(u, v), cloth);
  box(x, y - 0.004, z + 0.214, 0.311, 0.012, 0.277, cloth, 0.02);
  for (let j = 1; j < 6; j++) patch(steps(5, -1, 1), [j / 6, j / 6 + 0.014], (u, v) => pad(u, v, 0.003), cab ? 0x473a32 : 0x313e51);
  for (const s of sides) {
    patch([s * 0.893, s * 0.93], [0, 0.5, 1], (u, v) => pad(u, v, 0.003), edge);
    bar([x + s * 0.061, y + 0.411, z - 0.131], [x + s * 0.061, y + 0.575, z - 0.131], 0.009, metal, 6);
  }
  const h = row ? 0.624 : 0.676;
  patch(
    [
      [0.507, 0],
      [0.509, 0.79],
      [0.537, 1],
      [h - 0.042, 0.958],
      [h, 0.72],
      [h, 0],
    ],
    steps(12, 0, tau),
    ([v, r], a) => [x + 0.127 * r * round(Math.cos(a)), y + v, z - 0.125 + 0.068 * r * round(Math.sin(a))],
    bolster
  );
  box(x, y - 0.108, z + 0.131, 0.436, 0.071, 0.246, black);
  box(x - seat.side * 0.259, y - 0.027, z + 0.047, 0.039, 0.104, 0.052, black, -0.16);
  box(x - seat.side * 0.259, y + 0.028, z + 0.045, 0.031, 0.009, 0.045, 0xbc4433, -0.16);
  if (cab && !row) {
    box(x, y + 0.308, z - 0.218, 0.264, 0.145, 0.026, black, 0.104);
    box(x, y + 0.306, z - 0.23, 0.194, 0.099, 0.009, 0x5b7379, 0.104);
    bar([x - 0.129, y + 0.435, z - 0.236], [x + 0.129, y + 0.435, z - 0.236], 0.014, metal, 6);
  }
}

// Shared steering spindle with model-specific rim profile, spokes and pods.
export function helm(m, wheel, kind) {
  const { pen, patch, steps, cylinder, box, bar } = m;
  const { x, y, z, r } = wheel,
    mini = kind === 'compact',
    bus = kind === 'bus',
    accent = mini ? 0xf16b3e : bus ? 0x3cc8c7 : 0xd4ba8d;
  bar([x, y - 0.023, z + 0.018], [x, y - 0.098, z + 0.214], 0.032, coal, 10);
  for (const s of sides) bar([x, y - 0.06, z + 0.102], [x + s * r * 1.05, y + 0.04, z + 0.064], 0.012, black, 6);
  pen.joint = 5;
  const hoop = (t, v) => {
    const R = r - 0.015 + 0.016 * Math.cos(v);
    return [x + R * Math.cos(t), y + Math.max(mini || bus ? -r : -r * 0.858, R * Math.sin(t)), z + 0.018 * Math.sin(v)];
  };
  patch(steps(36, 0, tau), steps(7, 0, tau), hoop, black);
  patch(
    steps(2, 1.512, 1.631),
    steps(6, 0, tau),
    (t, v) => {
      const p = hoop(t, v);
      return [p[0], p[1] + 0.002 * Math.cos(v), p[2] + 0.003 * Math.sin(v)];
    },
    accent
  );
  for (const s of sides) {
    box(x + s * 0.104, y - 0.018, z, 0.102, 0.05, 0.026, coal, 0, 0, 0.19 * s);
    box(x + s * 0.097, y - 0.015, z - 0.015, 0.057, 0.032, 0.009, dark);
    for (let j = 0; j < 3; j++) box(x + s * (0.08 + j * 0.016), y - 0.014, z - 0.02, 0.008, 0.006, 0.002, metal);
    bar([x + s * 0.025, y - 0.026, z], [x + s * 0.047, y - r * 0.79, z], 0.013, metal, 6);
  }
  cylinder(0.071, 0.041, mini ? 16 : 8, coal, x, y - 0.028, z - 0.004);
  cylinder(0.03, 0.008, 12, metal, x, y - 0.025, z - 0.026);
  cylinder(0.025, 0.008, 12, black, x, y - 0.025, z - 0.028);
  box(x, y - 0.025, z - 0.033, 0.029, 0.005, 0.003, accent);
  pen.joint = 0;
}

export function screen(m, { x, y, z, w, h }) {
  m.box(x, y, z + 0.021, w + 0.032, h + 0.031, 0.036, coal);
  m.box(x, y, z + 0.004, w + 0.017, h + 0.015, 0.006, dark);
}
function dashboard(m, cab, wheel) {
  const { box, patch, steps, bar, cylinder } = m,
    { x, y, z } = wheel;
  const accent = cab ? 0xccaa81 : 0xf07148;
  const cap = cab ? 0.851 : 0.897;
  const panels = [
    { type: 'cluster', x, y: y + 0.032, z: z + 0.108, w: 0.306, h: 0.121 },
    {
      type: cab ? 'regent' : 'pico',
      x: 0,
      y: cab ? 0.796 : 0.823,
      z: cab ? 0.606 : 0.621,
      w: cab ? 0.351 : 0.241,
      h: cab ? 0.157 : 0.152,
    },
  ];
  const trim = (u, h, b) => [u, cap + h, 0.677 + b + 0.096 * u * u];
  patch(
    steps(14, -0.694, 0.694),
    [
      [0, 0.191],
      [0.011, 0.057],
      [0, -0.002],
      [-0.034, -0.014],
      [-0.112, -0.007],
      [-0.156, 0.011],
      [-0.261, 0.088],
      [-0.343, 0.11],
      [-0.367, 0.262],
    ],
    (u, [h, b]) => trim(u, h, b),
    black
  );
  patch(
    steps(12, -0.692, 0.692),
    [
      [-0.04, -0.017],
      [-0.113, -0.012],
    ],
    (u, [h, b]) => trim(u, h, b),
    cab ? 0x765846 : 0x6b8188
  );
  patch(
    steps(12, -0.693, 0.693),
    [
      [-0.12, -0.009],
      [-0.131, -0.006],
    ],
    (u, [h, b]) => trim(u, h, b),
    accent
  );
  box(0, cap - 0.329, 0.899, 1.356, 0.571, 0.062, coal);
  box(0, cap - 0.454, 0.228, 0.249, 0.208, 0.845, coal);
  box(0, cap - 0.336, -0.011, 0.26, 0.063, 0.358, cab ? 0x483c37 : 0x243240);
  box(0, cap - 0.294, 0.503, 0.255, 0.238, 0.266, black);
  for (const s of sides) {
    if (cab) {
      for (const dx of [0.526, 0.229]) {
        box(s * dx, 0.793, 0.654 + dx * 0.064, 0.102, 0.049, 0.025, metal);
        box(s * dx, 0.793, 0.637 + dx * 0.064, 0.098, 0.044, 0.018, dark);
        for (let j = 0; j < 3; j++) box(s * dx, 0.778 + 0.014 * j, 0.626 + dx * 0.064, 0.096, 0.003, 0.005, grey);
      }
    } else {
      cylinder(0.058, 0.028, 16, metal, s * 0.576, 0.836, 0.693);
      cylinder(0.052, 0.029, 16, dark, s * 0.576, 0.836, 0.688);
      for (let j = 0; j < 3; j++) box(s * 0.576, 0.819 + 0.017 * j, 0.672, 0.084, 0.004, 0.006, grey);
    }
  }
  if (!cab) {
    cylinder(0.172, 0.026, 32, metal, 0, 0.823, 0.645);
    cylinder(0.164, 0.027, 32, coal, 0, 0.823, 0.642);
    cylinder(0.156, 0.025, 32, dark, 0, 0.823, 0.639);
    for (let k = 0; k < 5; k++) cylinder(0.009, 0.008, 6, k === 2 ? accent : metal, 0.031 * (k - 2), 0.712, 0.623);
  } else {
    box(0, 0.944, 0.711, 0.221, 0.068, 0.079, black);
    box(0, 0.944, 0.668, 0.205, 0.054, 0.01, dark);
    panels.push({ type: 'taxiHeader', x: 0, y: 0.944, z: 0.662, w: 0.191, h: 0.046 });
  }
  for (const p of panels) if (p.type !== 'taxiHeader' && p.type !== 'pico') screen(m, p);
  for (let j = -1; j <= 1; j++) {
    const x = j * 0.085;
    cylinder(0.031, 0.021, 14, metal, x, 0.593, 0.404);
    cylinder(0.026, 0.023, 14, black, x, 0.593, 0.399);
    box(x, 0.609, 0.385, 0.004, 0.011, 0.003, accent);
  }
  box(0, 0.483, 0.306, 0.183, 0.015, 0.14, grey);
  bar([0, 0.485, 0.327], [0, 0.56, 0.289], 0.016, metal, 8);
  box(0, 0.556, 0.283, 0.064, 0.042, 0.085, coal, 0.22);
  // The Pico's steeper glass also cuts through the forward corner of
  // the housing. Bring the housing and its reflective insert back together.
  const h = cab ? 1.153 : 1.26,
    mirrorZ = cab ? 0.343 : 0.292;
  m.mirrorMount(cab ? 0.263 : 0.247, [h + 0.03, mirrorZ + 0.006], black);
  box(0, h, mirrorZ, 0.238, 0.068, 0.03, black, -0.06, 0.14);
  box(0, h, mirrorZ - 0.016, 0.226, 0.056, 0.004, 0x81909b, -0.06, 0.14);
  return panels;
}
export function cityCabin(m, d) {
  const { box, pen } = m,
    cab = d.type === 'taxi',
    x = cab ? 0.39 : 0.368,
    top = cab ? 0.444 : 0.493,
    floor = top - 0.306;
  pen.bucket = 'details';
  pen.joint = 0;
  const wheel = { x, y: top + 0.381, z: 0.535, r: 0.177 };
  const seats = [];
  for (const row of [0, 1])
    for (const side of sides) {
      const driver = !row && side > 0;
      const seat = {
        role: driver ? 'driver' : 'passenger',
        row,
        side,
        x: x * side,
        top,
        back: row ? (cab ? -0.996 : -0.932) : -0.11,
        front: row ? (cab ? -0.628 : -0.564) : 0.258,
        tilt: -0.103,
        room: 0.527,
        wallIn: cab ? 0.279 : 0.272,
        carDoor: true,
        coupe: false,
        lining: cab ? (row ? 1.239 : 1.282) : row ? 1.396 : 1.394,
        floor,
        soleSlack: 0,
        toeStop: row ? 0.07 : 1.183,
        kneeStop: row ? (cab ? -0.356 : -0.325) : 0.668,
        ...(driver ? { wheel } : {}),
      };
      seats.push(seat);
      chair(m, seat, cab);
    }
  box(0, floor - 0.012, 0, 1.389, 0.024, 2.416, black);
  box(0, 0.492, -1.25, 1.309, 0.672, 0.095, coal);
  box(0, 0.868, -1.385, 1.391, 0.087, 0.47, black);
  box(0, top - 0.056, -0.789, 0.414, 0.09, 0.319, coal);
  box(0, top + 0.212, -1.023, 0.421, 0.466, 0.105, coal, 0.107);
  for (const s of sides) {
    box(s * 0.644, 0.511, -1.339, 0.153, 0.687, 0.517, coal);
    box(s * 0.643, 0.513, 1.202, 0.162, 0.634, 0.621, coal);
  }
  box(0, top + 0.027, -0.263, 0.202, 0.127, 0.036, black);
  for (let j = 0; j < 3; j++) box(0, top + 0.019 + j * 0.023, -0.282, 0.179, 0.005, 0.013, grey);
  const panels = dashboard(m, cab, wheel);
  helm(m, wheel, d.kind);
  return {
    seats,
    cockpit: { name: d.name, kind: d.kind, panels, eye: [x, top + 0.7, -0.061], aim: [x, top + 0.463, 2.37] },
    motion: carMotion(d.side - 0.01, d.hinge, d.split, x, wheel.y, wheel.z),
  };
}
