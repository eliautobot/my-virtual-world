// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import {
  STEEL,
  DARK,
  WHITE,
  GREY,
  SEAL,
  GLASS,
  WOOD,
  VINYL,
  NAVY,
  GOLD,
  TEAL,
  RED,
  sides,
  TAU,
  trunk,
  tube,
  ring,
  pad,
  badge,
} from './marine-yard.js';

// The origin is the actual steering pivot, not the middle of the cowling.
// The inclined bracket holds the gearcase clear at full steering lock.
export function outboard(f, big) {
  const metal = '#394859',
    paint = big ? '#eef1ef' : '#253340';
  const s = big ? 1 : 0.657;
  f.push();
  f.m.scale(new T.Vector3(s, s, s));
  f.col(DARK).boxC(0, -0.089, 0.009, 0.146, 0.2, 0.091);
  f.col(STEEL).rod([0, -0.2, 0.023], [0, -0.42, -0.342], 0.067, 7);
  const shell = [
    [-0.02, 0, -0.348, 0.192, 0.221, 0.122, SEAL],
    [0.125, 0, -0.394, 0.266, 0.354, 0.165, paint],
    [0.17, 0, -0.406, 0.28, 0.377, 0.164, paint],
    [0.42, 0, -0.445, 0.292, 0.388, 0.18, paint],
    [0.51, 0, -0.45, 0.29, 0.375, 0.177, paint],
    [0.704, 0, -0.484, 0.27, 0.309, 0.147, DARK],
    [0.729, 0, -0.484, 0.269, 0.306, 0.149, big ? TEAL : RED],
    [0.751, 0, -0.484, 0.265, 0.305, 0.148, DARK],
    [0.807, 0, -0.482, 0.25, 0.299, 0.149, paint],
    [0.877, 0, -0.482, 0.209, 0.224, 0.13, paint],
    [0.91, 0, -0.47, 0.13, 0.149, 0.091, paint],
  ];
  trunk(f, f.far ? shell.filter((_, i) => [0, 2, 4, 5, 8, 10].includes(i)) : shell, paint);
  trunk(
    f,
    [
      [-1.155, 0, -0.376, 0.048, 0.155, 0.041],
      [-0.59, 0, -0.39, 0.097, 0.189, 0.066],
      [-0.138, 0, -0.414, 0.131, 0.214, 0.091],
      [0.05, 0, -0.367, 0.151, 0.229, 0.126],
    ],
    metal,
    2
  );
  f.col(DARK).boxC(0, -1.042, -0.458, 0.19, 0.021, 0.263);
  if (!f.far) {
    // Inset exhaust grille, crown intake, trim flashes and ignition cover.
    pad(f, 0, 0.216, -0.825, 0.334, 0.308, 0.058, 0.027, DARK, 0.01);
    badge(f, big ? 2 : 3, 0, 0.391, -0.855, 0.305, 0.138);
    for (let i = 0; i < 3; i++) f.col(metal).boxC(0, 0.213 + i * 0.027, -0.852, 0.136, 0.006, 0.008);
    for (const h of sides) {
      f.col(SEAL).boxC(h * 0.287, 0.309, -0.445, 0.01, 0.044, 0.207);
      f.col(big ? TEAL : RED).boxC(h * 0.297, 0.292, -0.445, 0.0015, 0.008, 0.207);
      f.col(GREY).rod([h * 0.116, -0.08, 0.04], [h * 0.108, -0.445, -0.286], 0.024, 6);
      for (let j = 0; j < 4; j++) f.col(DARK).boxC(h * 0.276, 0.58, -0.405 - j * 0.044, 0.008, 0.038, 0.01);
    }
    f.col(metal).sph(0, -1.241, -0.374, 0.092, 0.089, 0.322, 12, 6);
    f.col(STEEL).rod([0, -1.241, -0.62], [0, -1.241, -0.777], 0.057, 9);
    for (let k = 0; k < 3; k++) {
      f.push(0, -1.241, -0.694);
      f.m.multiply(new T.Matrix4().makeRotationZ((k * TAU) / 3));
      f.col(STEEL).sph(0.026, 0.117, 0, 0.059, 0.114, 0.021, 7, 4);
      f.pop();
    }
    f.col(DARK).quad(
      [
        [-0.01, -1.288, -0.29],
        [-0.01, -1.28, -0.54],
        [-0.01, -1.49, -0.54],
        [-0.01, -1.49, -0.47],
      ],
      [-1, 0, 0]
    );
    f.col(metal).boxC(0, -1.37, -0.464, 0.014, 0.111, 0.069);
  }
  f.pop();
}
export function hatch(f, x, y, z, w, d, c = WHITE, handle = true) {
  if (f.far) return;
  const r = Math.min(0.061, w * 0.123, d * 0.13);
  pad(f, x, y - 0.004, z, w, 0.009, d, r, DARK, 0.002);
  pad(f, x, y + 0.004, z, w - 0.022, 0.007, d - 0.022, r - 0.009, c, 0.002);
  if (handle) {
    f.col(STEEL).cyl(x, z - d * 0.32, 0.039, y + 0.01, y + 0.018, 10);
    f.col(DARK).boxC(x, y + 0.018, z - d * 0.32, 0.016, 0.002, 0.006);
    for (const s of sides) f.col(STEEL).boxC(x + s * w * 0.31, y + 0.012, z + d * 0.468, 0.05, 0.006, 0.018);
  }
}
export function nav(f, x, y, z, side, r = 0.042) {
  f.col(STEEL).cyl(x, z, r * 1.22, y - 0.025, y + 0.008, 9);
  f.col(side > 0 ? '#ff2e24' : '#13e593', 0, 2).sph(x, y + 0.009, z, r, r * 0.78, r, 9, 4);
}
export function seat(f, x, y, z, w, d, c = VINYL, back = 0.415) {
  // Seat cushion, contrasting piping, wraparound shoulders, fluted inserts.
  pad(f, x, y, z, w, 0.104, d, 0.085, c, 0.029, true);
  if (f.far) return;
  trunk(
    f,
    [
      [y + 0.05, x, z - d * 0.47, w * 0.493, 0.061, 0.056, NAVY],
      [y + back, x, z - d * 0.59, w * 0.47, 0.089, 0.077, NAVY],
      [y + back + 0.046, x, z - d * 0.59, w * 0.415, 0.062, 0.059],
    ],
    c,
    3
  );
  pad(f, x, y + 0.11, z - d * 0.36, w * 0.73, back - 0.08, 0.092, 0.044, c, 0.021);
  for (const s of sides) {
    pad(f, x + s * w * 0.426, y + 0.098, z - d * 0.315, w * 0.145, back - 0.084, d * 0.354, 0.051, c, 0.028);
    f.col(NAVY).boxC(x + s * w * 0.328, y + 0.103, z + 0.032, 0.005, 0.004, d * 0.309);
  }
  for (let j = -2; j <= 2; j++)
    f.col('#af9d88').boxC(x + j * w * 0.105, y + back * 0.56 + 0.04, z - d * 0.36 + 0.046, 0.003, back * 0.23, 0.002);
}
export const consoles = {
  coastal: { x: 0, y: 1.622, z: -0.678, w: 0.687, h: 0.273 },
  skiff: { x: -0.586, y: 1.184, z: -1.37, w: 0.36, h: 0.211 },
};
export const wheels = {
  coastal: { at: [0.136, 1.255, -0.937], radius: 0.163 },
  skiff: { at: [-0.578, 0.879, -1.539], radius: 0.13 },
};
// Build at the hub: the same rigid wheel rotates around +Z on the
// skipper's boat and is baked into neutral on the dock and for observers.
export function helmWheel(f, type) {
  const R = wheels[type].radius;
  ring(f, 0, 0, 0, R, 0.016, SEAL, 0, 36);
  for (const a of [Math.PI / 8, (7 * Math.PI) / 8, -Math.PI / 2]) {
    f.col(STEEL).rod([0, 0, 0], [R * Math.cos(a), R * Math.sin(a), 0], 0.013, 8);
  }
  f.col(STEEL).rod([0, 0, 0.019], [0, 0, -0.024], 0.049, 20);
  f.col(NAVY).rod([0, 0, -0.024], [0, 0, -0.031], 0.035, 18);
  f.col(GOLD).boxC(0, R, -0.014, 0.007, 0.014, 0.003);
}
// Shared by the outward-facing shell and the pilot's transparent face.
export function windshield(type) {
  const big = type === 'coastal',
    { x, y, h } = consoles[type],
    left = big ? 0.544 : 0.236,
    front = big ? 0.292 : -0.953,
    hi = y + h * 0.5 + 0.055;
  const glass = big ? 0.354 : 0.188,
    panes = [];
  for (let j = -5; j <= 5; j++) {
    const a = j * 0.2,
      b = front - 0.091 - 0.264 * Math.pow(Math.abs(a), 3);
    panes.push([
      [x + (left - 0.058) * a, hi - 0.018, b],
      [x + (left - 0.088) * a, hi + glass, b - (big ? 0.179 : 0.104)],
    ]);
  }
  return panes;
}
export function consoleUnit(f, type) {
  const big = type === 'coastal',
    D = consoles[type],
    { x, y, z, w, h } = D;
  const left = big ? 0.544 : 0.236,
    low = big ? 0.418 : 0.196,
    front = big ? 0.292 : -0.953,
    rear = big ? -0.833 : -1.445;
  const hi = y + h * 0.5 + 0.055;
  const c = big ? WHITE : '#414f57';
  trunk(
    f,
    [
      [low, x, (front + rear) / 2, left - 0.058, (front - rear) / 2 - 0.011, 0.062, NAVY],
      [low + 0.082, x, (front + rear) / 2, left - 0.036, (front - rear) / 2, 0.063, c],
      [low + (big ? 0.61 : 0.444), x, (front + rear) / 2, left - 0.012, (front - rear) / 2, 0.077, big ? WHITE : RED],
      [low + (big ? 0.658 : 0.474), x, (front + rear) / 2, left - 0.009, (front - rear) / 2, 0.077, c],
      [y - h * 0.56 - 0.131, x, (front + rear) / 2, left, (front - rear) / 2, 0.089, c],
      [y - h * 0.56 - 0.069, x, (front + rear) / 2, left, (front - rear) / 2, 0.087, c],
      [y - h * 0.5 - 0.043, x, (front + z) / 2, left, (front - z) / 2 - 0.006, 0.083, NAVY],
      [hi - 0.034, x, (front + z) / 2 - 0.022, left - 0.016, (front - z) / 2 - 0.038, 0.07, DARK],
      [hi, x, (front + z) / 2 - 0.022, left - 0.028, (front - z) / 2 - 0.049, 0.074, DARK],
    ],
    c
  );
  const panes = windshield(type);
  for (let j = 1; j < panes.length; j++) {
    const a = panes[j - 1],
      b = panes[j],
      normal = [-(a[1][2] - b[1][2]) / (a[1][0] - b[1][0]), 0.51, 1];
    f.col(GLASS).quad([a[0], b[0], b[1], a[1]], normal);
  }
  tube(
    f,
    panes.map((p) => p[1]),
    big ? 0.014 : 0.011,
    SEAL,
    6
  );
  for (const p of [panes[0], panes.at(-1)]) f.col(DARK).rod(p[0], p[1], 0.014, 5);
  if (f.far) return;
  // The black bezel also fits the running instruments on the local boat.
  pad(f, x, y - h / 2 - 0.021, z + 0.006, w + 0.064, h + 0.042, 0.088, 0.036, SEAL, 0.012);
  badge(f, big ? 10 : 11, x, y, z - 0.039, w * 0.91, h * 0.267);
  const [wx, wy, wz] = wheels[type].at;
  // A horizontal shaft: even the lower grip clears the console face.
  f.col(DARK).rod([wx, wy, rear + 0.018], [wx, wy, wz + 0.009], 0.046, 14);
  f.col(STEEL).rod([wx, wy, rear + 0.009], [wx, wy, rear - 0.018], 0.063, 16);
  const sx = x - (big ? 0.315 : 0.192);
  f.col(DARK).boxC(sx, wy - 0.027, rear - 0.007, big ? 0.094 : 0.038, 0.067, 0.057);
  for (let j = 0; j < (big ? 2 : 1); j++) {
    const tx = sx + (big ? (j - 0.5) * 0.079 : 0);
    f.col(STEEL).rod([tx, wy, rear - 0.052], [tx, wy + 0.14, rear - 0.142], 0.013, 6);
    f.col(SEAL).rod([tx - 0.029, wy + 0.14, rear - 0.142], [tx + 0.029, wy + 0.14, rear - 0.142], 0.031, 8);
  }
  if (!big) {
    tube(
      f,
      [
        [-0.778, 0.719, -1.366],
        [-0.807, 1.269, -1.342],
        [-0.804, 1.426, -1.204],
        [-0.789, 1.302, -1.072],
      ],
      0.013,
      STEEL
    );
    f.col(GREY).boxC(-0.584, 0.709, -1.45, 0.16, 0.061, 0.009);
    for (let i = 0; i < 5; i++) f.col(i === 0 ? RED : DARK).boxC(-0.691 + i * 0.055, 0.71, -1.466, 0.016, 0.027, 0.009);
    return;
  }
  for (const s of sides) {
    tube(
      f,
      [
        [s * 0.494, hi - 0.049, front - 0.021],
        [s * 0.494, hi + 0.075, front - 0.046],
        [s * 0.474, hi + 0.365, front - 0.263],
        [s * 0.421, hi + 0.405, front - 0.29],
        [0, hi + 0.405, front - 0.29],
      ],
      0.016,
      STEEL
    );
    pad(f, s * 0.538, 0.57, -0.214, 0.034, 0.568, 0.45, 0.016, GREY, 0.007);
    for (let j = 0; j < 4; j++) f.col(DARK).boxC(s * 0.555, 1.02 - j * 0.039, -0.205, 0.005, 0.009, 0.137);
  }
  for (let j = 0; j < 6; j++)
    f.col(j % 2 ? DARK : STEEL).rod([-0.295 + j * 0.069, 1.412, rear + 0.027], [-0.295 + j * 0.069, 1.412, rear - 0.017], 0.017, 6);
}
// Tapered graphite blanks leaning out over the aft cockpit. Guides, reel,
// gold spool and EVA grips follow the rod, not the boat's vertical axis.
export function fishingRod(f, x, y, z, angle, l) {
  f.push(x, y, z);
  f.m.multiply(new T.Matrix4().makeRotationZ(angle)).multiply(new T.Matrix4().makeRotationX(-0.318));
  f.col(STEEL).cyl(0, 0, 0.034, -0.085, 0.154, 7);
  f.col(DARK).cyl(0, 0, 0.026, 0.149, 0.388, 7);
  f.col(SEAL).cyl(0, 0, 0.013, 0.38, l, 6, 0.004, false);
  if (!f.far) {
    f.col(GOLD).cyl(0, 0, 0.036, 0.147, 0.169, 8);
    f.col(DARK).rod([-0.051, 0.335, -0.058], [0.051, 0.335, -0.058], 0.055, 9);
    f.col(GOLD).rod([-0.031, 0.335, -0.058], [0.031, 0.335, -0.058], 0.059, 10);
    f.col(STEEL).rod([0.047, 0.335, -0.058], [0.079, 0.277, -0.069], 0.009, 5);
    f.col(SEAL).rod([0.072, 0.277, -0.069], [0.112, 0.277, -0.069], 0.013, 5);
    for (const y of [0.49, 0.724, l - 0.28, l - 0.056]) {
      f.col(GOLD).cyl(0, 0, 0.013, y - 0.012, y + 0.012, 6);
      f.col(STEEL).rod([0, y, 0], [0, y, -0.025], 0.006, 4);
    }
  }
  f.pop();
}
