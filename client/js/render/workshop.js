// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { receiveGlow } from './underglow.js';
import * as T from 'three';
import { pickupHalf } from '/shared/showroom.js';
import { BAY, collection, workshopSolids } from '/shared/workshop.js';
import { toFrame } from '/shared/airport-layout.js';
import { carSpec, stock } from '/shared/garage.js';
import { S } from '../core/state.js';
import { workshopCue } from '../audio/garage-sound.js';
import { FB } from './furniture.js';
import { makeFurnMat, SURFACE } from './mats.js';
import { lettering } from './airport.js';
import { customCar, workLights } from './garage-car.js';
import { partsStore } from './parts-store.js';
import { GU } from './scene.js';

const ink = '#151b21',
  steel = '#384450',
  grey = '#788796',
  silver = '#b0bac3',
  cream = '#eee9dc',
  rubber = '#191c20',
  white = '#ecf6ff',
  amber = '#ffc647',
  tau = Math.PI * 2,
  flank = [-1, 1];
const Z = BAY.f;
function bake(f, root, shadow = false) {
  const mesh = f.build();
  for (const glass of [false, true]) {
    const g = glass ? mesh.glass : mesh.geo;
    if (!g) continue;
    const mat = makeFurnMat({ lit: true, withB: false, glass });
    if (!glass && !shadow) receiveGlow(mat);
    if (glass) {
      mat.opacity = 0.22;
      mat.side = T.DoubleSide;
      mat.forceSinglePass = true;
    }
    const part = new T.Mesh(g, mat);
    part.receiveShadow = !glass;
    part.castShadow = shadow && !glass;
    root.add(part);
  }
}
function boxFor(f) {
  return (c, x, y, z, w, h, d, em = 0, yaw = 0) =>
    f.col(c, 0, em === 3 ? 1 : em).boxC(x, y, z, w / 2, h / 2, d / 2, yaw);
}
function letters(root, title, x, y, z, w, h, c = white, yaw = Math.PI / 2, flat = false) {
  const o = lettering(title, w, h, c);
  o.position.set(x, y, z);
  o.rotateY(yaw);
  if (flat) o.rotateX(-Math.PI / 2);
  root.add(o);
  return o;
}
// Wheel display faces +s. Sidewalls, inner barrel, rim lip, fasteners
// and alternating spoke designs are one static furniture batch.
function wheel(f, x, y, z, r, n, tone) {
  const axis = (c, rad, lo, hi, seg = 20) => f.col(c).rod([x + lo, y, z], [x + hi, y, z], rad, seg);
  axis(rubber, r, -0.16, 0.11);
  axis(tone, r * 0.73, 0.109, 0.128);
  axis(ink, r * 0.66, 0.127, 0.14);
  axis(tone, r * 0.22, 0.141, 0.168, 12);
  for (let i = 0; i < n; i++) {
    const a = (tau * i) / n;
    f.col(tone).rod(
      [x + 0.15, y + r * 0.14 * Math.cos(a), z + r * 0.14 * Math.sin(a)],
      [x + 0.151, y + r * 0.69 * Math.cos(a + 0.12), z + r * 0.69 * Math.sin(a + 0.12)],
      0.024,
      5
    );
  }
  axis(ink, r * 0.09, 0.167, 0.179, 8);
}
function tire(f, x, y, z) {
  f.col(rubber).lathe(
    x,
    z,
    [
      [0.213, y],
      [0.312, y],
      [0.346, y + 0.025],
      [0.346, y + 0.189],
      [0.318, y + 0.21],
      [0.213, y + 0.21],
      [0.213, y],
    ],
    16
  );
  for (const j of [0.078, 0.134]) f.col('#3a3f43').cyl(x, z, 0.348, y + j, y + j + 0.009, 16, 0.348, false);
}
function equipment(f, accent) {
  const box = boxFor(f);
  // Modular roller chests, pegboard shadow outlines, socket sets, oils,
  // compressor gauges, a bench vise, inspection terminals and cable reels.
  for (const j of flank) {
    const z = Z + j * 5.78;
    for (let k = 0; k < 7; k++) {
      const x = -12.35 + k * 1.45;
      box(ink, x, 0.12, z, 1.39, 0.22, 0.76);
      box(k % 3 === 0 ? accent : steel, x, 0.615, z, 1.4, 0.91, 0.84, SURFACE.enamel);
      if (k === 2 || k === 5) {
        box(ink, x, 0.62, z - j * 0.431, 0.018, 0.87, 0.023);
        for (const side of flank) box(silver, x + side * 0.09, 0.73, z - j * 0.457, 0.03, 0.29, 0.042);
      } else
        for (let n = 0; n < 5; n++) {
          box(ink, x, 0.26 + n * 0.168, z - j * 0.428, 1.33, 0.018, 0.025);
          box(silver, x, 0.36 + n * 0.168, z - j * 0.447, 1.09, 0.023, 0.048);
        }
      box(silver, x, 1.106, z, 1.444, 0.082, 0.92, SURFACE.satin);
      box(ink, x, 2.005, z + j * 0.38, 1.415, 1.65, 0.077);
      box(steel, x, 2.97, z + 0.19 * j, 1.42, 0.5, 0.56);
      box(white, x, 2.697, z - 0.08 * j, 1.26, 0.046, 0.042, 3);
      if (k % 3 === 0) {
        for (let i = 0; i < 8; i++) {
          const X = x - 0.53 + i * 0.15,
            H = 0.5 - i * 0.036;
          box(i % 2 ? grey : silver, X, 2.13 - H * 0.5, z + j * 0.3, 0.035, H, 0.036);
          f.col(silver).rod([X, 2.15, z + j * 0.27], [X, 2.15, z + j * 0.33], 0.045, 8);
          box(i < 3 ? accent : grey, X, 1.349, z + 0.019 * j, 0.113, 0.4, 0.153);
          box(white, X, 1.35, z - 0.062 * j, 0.082, 0.126, 0.009);
          box(rubber, X, 1.57, z, 0.067, 0.052, 0.083);
        }
      } else if (k % 3 === 1) {
        box(grey, x, 1.24, z, 0.37, 0.178, 0.24);
        box(ink, x, 1.63, z, 0.94, 0.585, 0.104);
        box('#133950', x, 1.63, z - j * 0.059, 0.858, 0.51, 0.017, 1);
        for (let n = 0; n < 12; n++) {
          const h = 0.13 + 0.17 * Math.sin(0.41 * n + 0.12) ** 2;
          box(n === 10 ? amber : '#40c7ee', x - 0.356 + n * 0.064, 1.46 + h / 2, z - j * 0.073, 0.042, h, 0.009, 3);
        }
        box(ink, x, 1.171, z - j * 0.287, 0.63, 0.034, 0.175);
      } else {
        for (let a = 0; a < 3; a++) {
          box(silver, x, 1.35 + a * 0.34, z + j * 0.17, 1.34, 0.041, 0.32);
          for (let n = 0; n < 5; n++)
            box(
              [grey, accent, amber, '#2b8e95'][(n + a) % 4],
              x - 0.52 + n * 0.26,
              1.46 + a * 0.34,
              z + j * 0.154,
              0.208,
              0.156,
              0.241
            );
        }
      }
    }
    for (const X of [-14.98, -1.12]) {
      box(steel, X, 2.6, Z + 6.064 * j, 0.57, 5.18, 0.29);
      box(white, X, 2.78, Z + 5.89 * j, 0.152, 4.46, 0.09, 3);
    }
    for (let i = 0; i < 6; i++) tire(f, -13.48, 0.002 + i * 0.214, Z + j * 5.74);
    // Painted pressure tank, regulator, hoses.
    const xf = -2.86;
    f.col('#cc3e30').cyl(xf, z, 0.26, 1.14, 1.86, 14);
    f.col(ink).cyl(xf, z, 0.16, 1.86, 2.05);
    f.col(cream).rod([xf, 1.948, z - 0.135 * j], [xf, 1.948, z - 0.19 * j], 0.085, 12);
    for (let i = 0; i < 5; i++)
      f.col(rubber).lathe(
        xf,
        z,
        [
          [0.265, 1.18 + i * 0.062],
          [0.28, 1.2 + i * 0.062],
          [0.266, 1.233 + i * 0.062],
        ],
        14
      );
  }
  // Wheel catalogue on a raked, illuminated wall behind the front glass.
  box(steel, -3.8, 2.16, 8.88, 0.24, 4.39, 8.47);
  for (let k = 0; k < 6; k++)
    for (let n = 0; n < 3; n++) {
      const z = 5.5 + k * 1.36,
        y = 0.89 + n * 1.13;
      box(ink, -3.63, y, z, 0.19, 1.07, 1.31);
      wheel(f, -3.365, y, z, 0.453, 5 + ((k + n) % 4), [silver, '#c6965a', grey, cream][(2 * n + k) % 4]);
      box(white, -3.255, y - 0.527, z, 0.48, 0.027, 0.044, 3);
    }
  for (const z of [5.13, 12.52]) for (let i = 0; i < 6; i++) tire(f, -1.35, i * 0.214, z);
  for (let x = -14; x < -4; x += 2.1) for (const z of [5.2, 12.5]) for (let k = 0; k < 4; k++) tire(f, x, k * 0.216, z);
  // The service wing has a raised vehicle, actual support arms, limit
  // stops, a control pendant and a single run of safety-yellow lift pads.
  const X = -5.22,
    F = 29.96;
  for (const j of flank) {
    const z = F + j * 1.99;
    box(ink, X, 0.055, z, 1.29, 0.11, 0.59);
    box(accent, X, 2.137, z, 0.59, 4.17, 0.355, SURFACE.enamel);
    box(ink, X, 2.121, z - j * 0.184, 0.36, 3.96, 0.052);
    box(grey, X, 2.094, z - j * 0.225, 0.066, 3.88, 0.06);
    box(amber, X, 1.46, z, 0.704, 0.55, 0.51);
    box(ink, X + 0.328, 1.08, z, 0.089, 0.42, 0.24);
    for (let i = 0; i < 3; i++)
      box([amber, white, '#fd3530'][i], X + 0.385, 0.971 + i * 0.118, z, 0.053, 0.069, 0.089, 3);
    for (const k of flank) {
      f.col(amber).rod([X, 1.379, z], [X + k * 1.21, 1.379, F + j * 0.744], 0.103, 7);
      f.col(steel).cyl(X + k * 1.21, F + j * 0.744, 0.089, 1.39, 1.584, 10);
    }
    box(ink, X, 1.466, F + j * 0.744, 5.31, 0.122, 0.51);
    box(steel, -15, 1.56, F + j * 1.51, 1.14, 3.23, 2.92);
    for (let k = 0; k < 4; k++) {
      box(silver, -14.3, k * 0.746 + 0.15, F + j * 1.51, 0.72, 0.067, 2.935);
      for (let i = 0; i < 3; i++)
        box(k % 2 ? rubber : accent, -14.17, k * 0.746 + 0.425, F + j * 1.51 + (i - 1) * 0.854, 0.61, 0.477, 0.733);
    }
  }
  box(ink, X, 4.2, F, 0.57, 0.26, 4.35);
  box(white, X, 4.05, F, 0.55, 0.046, 3.45, 3);
}
// Open-air apron: the equipment sits outside the roll-up track.
// Keep narrow profiles so a player can walk behind the display cars.
function forecourt(f, accent) {
  const box = boxFor(f);
  // A two-tier steel tyre rack with stop rails and an offset end stack.
  for (const x of [0.81, 1.51])
    for (const z of [4.89, 7.93]) {
      box(steel, x, 0.974, z, 0.078, 1.94, 0.075);
      box(ink, x, 0.043, z, 0.19, 0.079, 0.176);
    }
  for (const y of [0.171, 1.049]) {
    for (const x of [0.87, 1.45]) box(accent, x, y, 6.41, 0.081, 0.106, 3.11);
    for (const z of [4.89, 7.93]) box(steel, 1.16, y, z, 0.74, 0.105, 0.092);
    for (let i = 0; i < 7; i++) {
      const z = 5.197 + i * 0.404;
      f.col(rubber).rod([1.16, y + 0.337, z - 0.183], [1.16, y + 0.337, z + 0.183], 0.378, 16);
      for (const d of [-0.083, 0.076])
        f.col('#32383e').rod([1.16, y + 0.337, z + d], [1.16, y + 0.337, z + d + 0.024], 0.38, 16);
      box(i % 3 === 0 ? amber : cream, 1.539, y + 0.337, z, 0.008, 0.144, 0.089);
    }
  }
  box(ink, 1.16, 1.901, 6.41, 0.858, 0.195, 3.12);
  box(white, 1.599, 1.819, 6.41, 0.02, 0.027, 3.11, 3);
  // Air post: bolted plinth, pressure tank, illuminated dial and yellow hose.
  const x = 1.23,
    z = 12.25;
  box(steel, x, 0.065, z, 1.11, 0.114, 1.35);
  f.col('#bd3b30').lathe(
    x,
    z,
    [
      [0.03, 0.12],
      [0.247, 0.145],
      [0.311, 0.224],
      [0.311, 1.08],
      [0.234, 1.196],
      [0.072, 1.255],
      [0.072, 1.39],
    ],
    16
  );
  for (const y of [0.293, 0.984]) f.col(ink).cyl(x, z, 0.32, y, y + 0.046, 16);
  box(cream, x + 0.309, 0.641, z, 0.02, 0.274, 0.28);
  box(ink, x + 0.326, 0.642, z, 0.022, 0.142, 0.143);
  box(steel, x, 1.506, z, 0.27, 0.301, 0.65);
  f.col(ink).rod([1.339, 1.61, z], [1.473, 1.61, z], 0.27, 18);
  f.col(cream).rod([1.47, 1.61, z], [1.49, 1.61, z], 0.225, 18);
  f.col('#c6341b').rod([1.502, 1.54, z - 0.065], [1.502, 1.745, z + 0.127], 0.012, 6);
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 15; i++) {
      const pt = (n) => [
        1.4 + 0.044 * k,
        0.844 + 0.531 * Math.cos((tau * n) / 15),
        11.727 + 0.263 * Math.sin((tau * n) / 15),
      ];
      f.col(amber).rod(pt(i), pt(i + 1), 0.021, 5);
    }
  box(ink, 1.36, 1.347, 11.735, 0.32, 0.068, 0.171);
  // Portable tool chest with castors, chrome drawer pulls and loose tools.
  for (const x of [0.68, 1.22])
    for (const z of [27.34, 28.66]) {
      f.col(ink).rod([x - 0.05, 0.112, z], [x + 0.05, 0.112, z], 0.118, 10);
      f.col(silver).rod([x + 0.05, 0.112, z], [x + 0.064, 0.112, z], 0.049, 9);
    }
  box(accent, 0.95, 0.631, 28, 0.868, 0.851, 1.682, SURFACE.enamel);
  box(ink, 0.95, 1.096, 28, 0.946, 0.095, 1.81);
  for (let i = 0; i < 5; i++) {
    box(ink, 1.406, 0.398 + i * 0.143, 28, 0.054, 0.123, 1.56);
    box(silver, 1.436, 0.437 + i * 0.143, 28, 0.034, 0.024, 1.259);
  }
  for (let i = 0; i < 9; i++)
    f.col(silver).cyl(1.21, 27.47 + i * 0.111, 0.025 + i * 0.0025, 1.146, 1.209 + i * 0.008, 8);
  for (const x of [0.677, 0.855]) {
    box(steel, x, 1.162, 28, 0.052, 0.044, 0.799);
    box('#d2412d', x, 1.166, 28.417, 0.082, 0.067, 0.343);
  }
  for (let i = 0; i < 2; i++) {
    const z = 31.79 + i * 0.899;
    f.col(i ? accent : '#366597').cyl(0.81, z, 0.411, 0.015, 1.018, 18);
    for (const y of [0.066, 0.344, 0.71, 1.001]) f.col(ink).cyl(0.81, z, 0.426, y, y + 0.036, 18);
    f.col(cream).cyl(0.81, z, 0.414, 0.405, 0.653, 18);
    f.col(silver).cyl(0.99, z, 0.076, 1.03, 1.068, 10);
    box(ink, 1.223, 0.529, z, 0.023, 0.128, 0.202);
  }
  // Service-wing floor, bright inspection strips and column guards.
  box('#323d48', -5.34, -0.004, 29.96, 10.39, 0.018, 6.134);
  for (const j of flank) {
    box(amber, -5.31, 0.013, 29.96 + j * 2.653, 10.24, 0.013, 0.104);
    box(accent, -6.51, 2.97, 29.96 + j * 3.281, 12.16, 0.23, 0.126);
    for (const x of [-11.89, -8.78, -3.25, -1.74]) {
      box(ink, x, 2.2, 29.96 + j * 3.234, 0.29, 4.31, 0.165);
      box(white, x, 2.57, 29.96 + j * 3.143, 0.154, 3.418, 0.055, 3);
    }
  }
  for (let i = 0; i < 7; i++) box(amber, -0.47, 0.011, 28.066 + i * 0.64, 0.495, 0.014, 0.293, 0, -0.33);
}
function buildShop(root, f, m, over, integrated) {
  const mech = m.kind === 'mechanic',
    name = mech ? 'TORQUE' : 'SHIFT',
    accent = mech ? '#228cbc' : '#ef552d',
    trim = mech ? '#50cdf2' : '#ff9d38';
  const box = boxFor(f),
    rf = new FB(),
    cap = boxFor(rf);
  const label = (...args) => letters(root, ...args);
  const deck = (txt, x, z, w, h, yaw = Math.PI / 2, c = cream) => label(txt, x, 0.015, z, w, h, c, yaw, true);
  for (const b of workshopSolids()) {
    const x = (b.s0 + b.s1) / 2,
      z = (b.f0 + b.f1) / 2,
      w = b.s1 - b.s0,
      d = b.f1 - b.f0;
    if (b.kind === 'shopWall') box(steel, x, b.h / 2 - 0.012, z, w, b.h, d);
    if (b.kind === 'glass') f.glass('#b4dceb').boxC(x, 2.386, z, 0.036, 2.39, d / 2);
  }
  // Weathered concrete, saw cuts, embedded plates, roller seams and alignment guides.
  box('#636a70', -8, -0.019, Z, 16, 0.028, 29.22);
  for (let x = -15.96; x < 0.1; x += 1.994) box('#414950', x, -0.003, Z, 0.021, 0.009, 12.6);
  for (const j of flank) {
    box('#303b45', -8, -0.002, Z + 1.041 * j, 15.9, 0.011, 0.6);
    box(silver, -8, 0.004, Z + 1.358 * j, 15.9, 0.009, 0.035);
    for (let i = 0; i < 24; i++) box(ink, -10.86 + i * 0.246, 0.006, Z + j * 1.048, 0.048, 0.01, 0.495);
    box(amber, -8, 0.007, Z + 2.68 * j, 7.956, 0.012, 0.115);
    for (const k of flank) box(amber, -8 + 3.93 * k, 0.007, Z + 2.16 * j, 0.106, 0.012, 0.97);
    box(white, -8, 0.01, Z + 2.9 * j, 8.01, 0.015, 0.039, 3);
    for (let x = -15.62; x < 0.2; x += 0.57) box(amber, x, 0.006, Z + j * 4.92, 0.354, 0.011, 0.58, 0, 0.41 * j);
    for (let i = 0; i < 5; i++) box(white, 1.1 + 1.294 * i, 0.002, Z + 3.33 * j, 1.01, 0.013, 0.102, 3);
    box('#242d38', -8, 4.637, Z + j * 6.207, 15.96, 3.11, 0.115);
    box(accent, -8, 3.45, Z + j * 6.105, 15.87, 0.254, 0.078);
    box(white, -8, 5.62, Z + j * 6.07, 15.86, 0.098, 0.11, 3);
    label(
      mech ? 'TORQUE   /   SERVICE' : 'SHIFT   /   PERFORMANCE',
      -8,
      4.53,
      Z + j * 6.132,
      9.78,
      1.23,
      cream,
      j > 0 ? Math.PI : 0
    );
    // Suspended extraction ducts, roof trusses and hanging strip lights.
    rf.col(grey).rod([-15.92, 5.93, Z + 4.91 * j], [-0.1, 5.93, Z + 4.91 * j], 0.263, 12);
    for (let i = -15; i < 0; i += 2)
      rf.col(silver).rod([i, 5.93, Z + 4.91 * j], [i + 0.058, 5.93, Z + 4.91 * j], 0.287, 12);
    for (let x = -15; x < 0; x += 2) {
      cap(ink, x, 6.42, Z, 0.11, 0.31, 12.5);
      cap(steel, x, 5.779, Z + j * 2.44, 0.28, 0.191, 3.13);
      cap(white, x, 5.682, Z + j * 2.44, 0.165, 0.048, 2.927, 3);
    }
  }
  // Roof and central monitor with seam caps, skylights and exhaust fans.
  cap(ink, -8, 6.936, Z, 16.5, 0.246, 13.17);
  for (let z = Z - 5.9; z < Z + 6.21; z += 0.686) cap('#303943', -8, 7.088, z, 16.43, 0.068, 0.053);
  for (const z of [8.95, 30]) {
    cap('#404a53', -8, 5.947, z, 16.46, 0.17, z < Z ? 9.53 : 7.56);
    for (let i = -15.6; i < 0; i += 0.85) cap(steel, i, 6.055, z, 0.09, 0.058, z < Z ? 9.5 : 7.32);
    for (let k = 0; k < 2; k++) {
      const x = -12.35 + 3.11 * k;
      cap(grey, x, 6.396, z, 2.6, 0.69, 2.8);
      rf.col(ink).cyl(x, z, 1.071, 6.736, 6.831, 20);
      for (let a = 0; a < 6; a++) cap('#56616d', x, 6.846, z, 0.13, 0.02, 1.893, 0, (a * Math.PI) / 6);
      rf.col(silver).cyl(x, z, 0.211, 6.84, 6.88, 14);
      for (let n = 0; n < 6; n++) cap(ink, x + 1.31, 6.172 + n * 0.083, z, 0.023, 0.044, 2.15);
    }
    for (let x = -13; x < 0; x += 2.4) cap(white, x, 5.57, z, 0.105, 0.073, 5.87, 3);
  }
  for (const j of flank) {
    const z = Z + 3.061 * j;
    cap(silver, -7.84, 7.177, z, 9.53, 0.158, 2.58);
    for (let i = 0; i < 6; i++) cap('#7e9caa', -11.753 + i * 1.562, 7.262, z, 1.437, 0.047, 2.416);
  }
  // Independent facade: deep channel letters, slatted rainscreen, stripe
  // motif, half-height shop window on one side and open lift on the other.
  for (const [z, d, t] of [
    [8.86, 9.46, 'WHEELS   /   PARTS'],
    [29.98, 7.455, 'SERVICE   /   02'],
  ]) {
    box(ink, 0.046, 5.363, z, 0.69, 1.358, d);
    box(accent, 0.4, 5.944, z, 0.047, 0.102, d);
    box(white, 0.42, 4.773, z, 0.093, 0.054, d - 0.34, 3);
    label(t, 0.419, 5.358, z, d - 1.22, 0.696);
    for (const x of [-15.99, -0.057])
      for (const side of flank) box(steel, x, 2.39, z + (d / 2 - 0.196) * side, 0.52, 4.806, 0.385);
  }
  for (let i = 0; i < 7; i++) box(ink, 0.031, 2.393, 4.517 + i * 1.443, 0.176, 4.819, 0.072);
  for (const j of flank) {
    const z = Z + 5.51 * j;
    box(ink, 0.153, 2.539, z, 0.53, 5.066, 1.338);
    for (let i = 0; i < 5; i++) box(accent, 0.448, 2.538, z + (i - 2) * 0.209, 0.106, 4.819, 0.103);
    box(white, 0.457, 2.38, z - 0.6 * j, 0.11, 4.506, 0.093, 3);
    for (const x of [-15.75, 0.21]) {
      box(ink, x, 0.613, Z + j * 4.947, 0.67, 1.252, 0.304);
      for (let i = 0; i < 4; i++) box(amber, x, 0.205 + i * 0.299, Z + j * 4.947, 0.688, 0.15, 0.329);
    }
  }
  box(ink, 0.096, 5.99, Z, 0.97, 2.192, 12.95);
  box(accent, 0.598, 6.979, Z, 0.063, 0.185, 12.9);
  box(white, 0.595, 4.98, Z, 0.101, 0.075, 9.19, 3);
  label(mech ? 'TORQUE  /  MECHANIC' : 'SHIFT  /  BODY SHOP', 0.626, 6.267, Z, 11.82, 1.19);
  label('0 1    •    D R I V E   I N', 0.628, 5.392, Z, 9, 0.494, trim);
  box(ink, -15.934, 5.929, Z, 0.52, 2.09, 12.86);
  label('EXIT   /   KEEP CLEAR', -16.22, 5.859, Z, 9.4, 0.814, cream, -Math.PI / 2);
  label('D R I V E    T H R O U G H', -15.646, 5.321, Z, 7.69, 0.413, white);
  for (const z of [4.27, 33.62]) {
    const j = z < Z ? -1 : 1;
    for (let x = -15.65; x < 0; x += 0.476) box(ink, x, 2.944, z + j * 0.172, 0.092, 5.87, 0.124);
    box(accent, -8, 1.422, z + j * 0.252, 16, 0.326, 0.105);
    box(ink, -7.93, 3.415, z + j * 0.246, 9.59, 2.886, 0.105);
    label(name, -7.93, 3.404, z + j * 0.312, 8.668, 2.493, cream, j > 0 ? 0 : Math.PI);
  }
  // Older edited lobbies and preserved mechanics retain their original shell.
  if(!integrated){
  box(ink, 8.32, 7.65, -14, 0.79, 1.319, 31.96);
  box(accent, 8.732, 7.12, -14, 0.065, 0.135, 31.87);
  label(mech ? 'TORQUE     /     SERVICE CENTRE' : 'SHIFT     /     CUSTOM WORKS', 8.756, 7.731, -14, 23, 0.951);
  for (const j of flank) {
    for (let i = 0; i < 5; i++) box(accent, 8.195, 3.564, -14 + j * (13.96 + 0.398 * i), 0.413, 7.168, 0.168);
    for (let i = 0; i < 3; i++) box(trim, 8.752, 7.724, -14 + j * (11.42 + i * 0.648), 0.085, 0.836, 0.193);
  }
  box(ink, 9, 3.512, -14, 2.653, 0.283, 10.54);
  label('SERVICE  DESK', 10.36, 3.676, -14, 6.492, 0.493, cream);
  box(accent, 10.335, 3.423, -14, 0.1, 0.123, 10.52);
  }
  for (const [i, pt] of collection.entries()) {
    const { s: x, f: z } = pt;
    if (i !== 0) box(trim, x - pickupHalf + 0.04, -0.005, z, 0.08, 0.012, 4.13);
    for (const j of flank) box(trim, x, -0.004, z + 2.11 * j, pickupHalf * 2, 0.016, 0.091);
    deck(i === 0 ? 'DRIVE IN' : 'PICKUP  0' + (i + 1), x + pickupHalf - 0.42, z, 3.49, 0.536);
  }
  // Exit flows round the back, then rejoins the parking aisle.
  function arrow(x, z, a) {
    box(cream, x, -0.008, z, 2.396, 0.012, 0.197, 0, a);
    for (const j of flank) {
      const c = Math.cos(a),
        s = Math.sin(a);
      box(
        cream,
        x + c * 0.871 + s * 0.343 * j,
        -0.007,
        z - s * 0.871 + c * 0.343 * j,
        1.086,
        0.014,
        0.192,
        0,
        a + j * 0.801
      );
    }
  }
  arrow(15.55, Z, Math.PI);
  arrow(3.154, Z, Math.PI);
  arrow(-19.974, Z, Math.PI);
  arrow(-26.41, 25.94, -Math.PI / 2);
  arrow(-26.41, 32.69, -Math.PI / 2);
  for (let x = -19.3; x < 17; x += 10.2) arrow(x, 37.37, 0);
  arrow(21, 36.672, Math.PI / 2);
  deck('EXIT', -23.48, Z, 3.535, 0.69);
  for (let x = -23; x < 19; x += 2.8) box(amber, x, -0.012, 39.45, 1.32, 0.012, 0.125);
  bake(rf, over, true);
  return { accent, trim };
}

function shutter(parent, x, accent) {
  const panel = new T.Group(),
    fb = new FB(),
    box = boxFor(fb);
  panel.name = x === 0 ? 'Intake roller' : 'Exit roller';
  panel.position.set(x === 0 ? -0.32 : -15.68, BAY.height, Z);
  for (let i = 0; i < 16; i++) {
    const y = (-(i + 0.5) * BAY.height) / 16;
    box(i === 11 || i === 12 ? accent : steel, 0, y, 0, 0.099, 0.294, BAY.width);
    box(ink, 0, y - 0.131, 0, 0.119, 0.035, BAY.width);
    if (i === 9)
      for (let a = -3; a <= 3; a++) {
        box(ink, 0, y, 1.236 * a, 0.122, 0.226, 0.897);
        box('#7ca7b5', 0, y, 1.236 * a, 0.126, 0.164, 0.806);
      }
  }
  box(ink, 0, -BAY.height + 0.034, 0, 0.135, 0.087, BAY.width);
  bake(fb, panel);
  parent.add(panel);
  return panel;
}
export function createWorkshop(m, B, root, ground) {
  const over = new T.Group(),
    detail = new T.Group();
  over.name = 'Workshop · roof, trusses and plant';
  detail.name = 'Workshop · service equipment';
  root.add(over, detail);
  const { accent } = buildShop(root, ground, m, over, B?.partsHall);
  bake(ground, root);
  const small = new FB();
  equipment(small, accent);
  forecourt(small, accent);
  bake(small, detail);
  workLights(root, GU.uNight, 0.44);
  const store = B?.partsHall ? partsStore(B,root) : null;
  const doors = [shutter(root, BAY.front, accent), shutter(root, BAY.rear, accent)];
  const identity = new T.Matrix4();
  const front = m.kind === 'mechanic' ? 'sedan' : 'z32';
  let car,
    open = 0,
    hold = 0;
  function buildDisplay() {
    const spec = carSpec(front);
    car = customCar(spec, { ...stock(spec), rim: 3, paint: m.kind === 'mechanic' ? '#eda342' : '#3689cf' });
    workLights(car.group, GU.uNight, 0.84);
    car.group.position.set(-5.22, 1.545, 29.96);
    car.group.rotation.y = Math.PI / 2;
    car.pose(identity, [0, 0, 0, 0], 0, 0, null, 0);
    detail.add(car.group);
  }
  return {
    root,
    m,
    B,
    doors,store,
    warm() {
      if (!car) buildDisplay();
      detail.visible = false;
    },
    update(p, dt, app) {
      const d = Math.hypot(p.x - m.x, p.z - m.z);
      root.visible = d < 1450;
      if (!root.visible) return;
      const near = (detail.visible = d < 108);
      const cutaway = S.focus.b === B?.idx && !app.player?.active;
      over.visible = !cutaway;
      store?.update(near,cutaway);
      if (near && !car) buildDisplay();
      let range = Infinity;
      const approach = (q) => {
        if (!q || Math.abs(q.y - m.y) > 3 || Math.abs(q.x - m.x) > 62 || Math.abs(q.z - m.z) > 62) return;
        const a = toFrame(m, q.x, q.z);
        if (Math.abs(a.f - Z) < 5.96) range = Math.min(range, Math.abs(a.s - BAY.s) - 8);
      };
      if (near) {
        if (app.player?.active) {
          approach(app.player);
          if (range < 16 && open === 0 && hold === 0) workshopCue(app.sfx, true);
        }
        for (const v of app.driving?.byId?.values() || []) approach(v.draw || v.latest);
      }
      hold = range < 16 ? 2.1 : Math.max(0, hold - dt);
      // Even after reconnects or dropped frames the door cannot sweep
      // down through a car, and the far shutter clears a moving exit.
      open = T.MathUtils.clamp(open + dt * (hold ? 1.13 : -0.64), T.MathUtils.clamp((10 - range) / 6, 0, 1), 1);
      for (const panel of doors) panel.scale.y = Math.max(0.009, 1 - open);
    },
    dispose() {
      car?.dispose();
      root.removeFromParent();
      root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.map?.dispose();
        o.material?.dispose();
      });
    },
  };
}
