// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Bespoke 2+2. Metres from the centre of the sedan rig, +Z nose, +X driver side.
import { wingMirror } from './wing-mirrors.js';
import * as T from 'three';
import { shell } from './veloce-shell.js';
import { createCarMesh, CoachFinish } from './car-mesh.js';
import { carMotion } from './car-motion.js';
import { createVehicleBeamGeometry, tagVehicleLenses } from './vehicle-effects.js';
const ink = 0x0b0e13,
  black = 0x181b21,
  graphite = 0x343c45,
  steel = 0x6d7982,
  alloy = 0xbfc6cf,
  silver = 0xdee6f1,
  paint = 0xffffff;
const hide = 0xa53926,
  glass = 0x293b4f,
  front = 0xd8ddd6,
  rear = 0x85252b,
  red = 0xee1832;
const sides = [1, -1],
  axles = [1.289, -1.369],
  track = 0.746,
  radius = 0.353;
const seatX = 0.365,
  seatY = 0.355,
  hubY = 0.715,
  hubZ = 0.514;
const colors = [paint, glass, ink, black, alloy, hide, 0x7892ad, black, paint, glass, 0x181e27, 0x1b1b22, front];

// Expand each indexed half-body group once. Mirroring swaps winding and
// hinge ID, not the UVs of an entire downloaded texture set.
function coachwork({ pen, stream }) {
  const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(shell) : Uint8Array.from(atob(shell), (c) => c.charCodeAt(0));
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const color = new T.Color();
  let at = 0;
  while (at < bytes.length) {
    const material = bytes[at++],
      door = bytes[at++],
      nv = data.getUint16(at, true),
      nf = data.getUint16(at + 2, true);
    at += 4;
    const normal = at + nv * 6,
      shade = normal + nv * 3;
    pen.bucket = material === 0 || material === 8 ? 'paint' : material === 1 || material === 9 ? 'glass' : 'details';
    const b = stream(),
      start = b.j.length;
    color.setHex(colors[material]);
    for (const side of sides) {
      for (let i = 0; i < nv; i++) {
        const p = at + i * 6,
          n = normal + i * 3,
          a = bytes[shade + i] / 255;
        b.p.push((side * data.getInt16(p, true)) / 10000, data.getInt16(p + 2, true) / 10000, data.getInt16(p + 4, true) / 10000);
        b.n.push(side * data.getInt8(n) * 258, data.getInt8(n + 1) * 258, data.getInt8(n + 2) * 258);
        b.c.push(a * color.r, a * color.g, a * color.b);
        b.j.push(door ? (side > 0 ? 1 : 2) : 0);
      }
    }
    at = shade + nv;
    // Index deltas are signed zigzag varints of at most two bytes.
    // Append a reflected copy of each triangle using the opposite winding.
    let last = start;
    for (let i = 0; i < nf; i++) {
      const face = b.indices.length;
      for (let k = 0; k < 3; k++) {
        let code = bytes[at++];
        if (code & 128) code = (code & 127) | (bytes[at++] << 7);
        last += (code >>> 1) ^ -(code & 1);
        b.indices.push(last);
      }
      b.indices.push(b.indices[face] + nv, b.indices[face + 2] + nv, b.indices[face + 1] + nv);
    }
  }
  pen.bucket = 'details';
}
function wheels({ pen, patch, steps, panel, cylinder, alongX }) {
  pen.bucket = 'wheel';
  const circle = steps(22, 0, Math.PI * 2);
  for (const side of sides) {
    const point = (x, r, a) => [side * x, r * Math.cos(a), r * Math.sin(a)];
    const turn = (rows, color) => patch(rows, circle, ([x, r], t) => point(x, r, t), color, side > 0);
    turn(
      [
        [0, radius],
        [0.084, radius],
        [0.115, 0.338],
        [0.125, 0.295],
        [0.121, 0.263],
      ],
      0x1b1c20
    );
    turn(
      [
        [0.122, 0.266],
        [0.117, 0.251],
      ],
      alloy
    );
    if (side < 0) {
      // Inboard bead, uninterrupted barrel and back of the hub, no second face.
      turn([[0.117, 0.251], [0.096, 0.242], [-0.061, 0.226]], 0x30353d);
      turn([[-0.061, 0.226], [-0.049, 0.012]], 0x464b54);
      continue;
    }
    turn(
      [
        [0.117, 0.252],
        [0.048, 0.001],
      ],
      ink
    );
    turn(
      [
        [0.076, 0.205],
        [0.077, 0.115],
      ],
      0x474951
    );
    turn(
      [
        [0.077, 0.115],
        [0.079, 0.061],
      ],
      graphite
    );
    const quad = (a, b, c, d, col) => (side > 0 ? panel(a, b, c, d, col) : panel(d, c, b, a, col));
    for (let k = 0; k < 5; k++) {
      const a = (k * 2 * Math.PI) / 5;
      const p = (r, t, d = 0.128) => point(d, r, a + t);
      quad(p(0.038, -0.47), p(0.133, -0.173, 0.11), p(0.128, 0.173, 0.11), p(0.038, 0.47), 0x878e96);
      for (const sign of sides) {
        const offset = sign * 0.308,
          edge = sign * 0.075;
        const A = p(0.052, edge - 0.146),
          B = p(0.254, offset - 0.052, 0.118),
          C = p(0.254, offset + 0.052, 0.118),
          D = p(0.052, edge + 0.146);
        quad(A, B, C, D, 0x929ca7);
        quad(A, B, p(0.246, offset - 0.035, 0.126), p(0.052, edge - 0.112, 0.131), silver);
        quad(D, C, p(0.235, offset + 0.101, 0.096), p(0.079, edge + 0.176, 0.088), graphite);
      }
      quad(p(0.033, -0.143, 0.136), p(0.046, -0.111, 0.136), p(0.046, 0.111, 0.136), p(0.033, 0.143, 0.136), ink);
    }
    cylinder(0.057, 0.021, 10, steel, side * 0.124, 0, 0, alongX);
    cylinder(0.026, 0.011, 8, ink, side * 0.136, 0, 0, alongX);
  }
}

// A single opaque mesh for distant traffic. Here the joint is a fixed-colour mask.
function distant({ pen, steps, patch }) {
  pen.bucket = 'far';
  pen.joint = 0;
  const sections = [
    [-2.22, 0.629, 0.838, 0.83],
    [-2.03, 0.817, 0.9, 0.873],
    [-1.77, 0.883, 0.94, 0.914],
    [-1.364, 0.89, 0.918, 1.049],
    [-1.04, 0.867, 0.9, 1.165],
    [-0.573, 0.863, 0.84, 1.244],
    [-0.065, 0.85, 0.799, 1.24],
    [0.48, 0.836, 0.78, 1.114],
    [1.05, 0.857, 0.77, 0.9],
    [1.423, 0.873, 0.788, 0.744],
    [1.84, 0.834, 0.67, 0.623],
    [2.135, 0.64, 0.492, 0.501],
    [2.25, 0.27, 0.398, 0.411],
  ];
  for (const s of sides) {
    const edge = ([z, w, y, h], k) => {
      const taper = Math.min(1, Math.max(0, (h - y) / 0.17));
      return [s * [w * 0.945, w, w * 0.91, w * (0.792 - 0.131 * taper), 0][k], [0.129, y * 0.76, y, h - 0.023, h][k], z];
    };
    patch(sections, [0, 1, 2], edge, paint);
    patch(sections.slice(0, 3), [2, 3, 4], edge, paint);
    patch(sections.slice(9), [2, 3, 4], edge, paint);
    for (const row of [sections[0], sections.at(-1)])
      patch(
        [0, 1, 2, 3],
        [0, 1],
        (k, t) => {
          const p = edge(row, k);
          p[0] *= t;
          return p;
        },
        paint
      );
    pen.joint = 1;
    patch(sections.slice(2, 10), [2, 3, 4], edge, glass);
    for (const z of axles) {
      const angles = steps(10, 0, Math.PI * 2);
      const disc = (x, r, a) => [s * x, radius + r * Math.cos(a), z + r * Math.sin(a)];
      patch([0.709, 0.899], angles, (x, a) => disc(x, radius, a), black);
      patch([0.0, 0.227], angles, (r, a) => disc(0.9, r, a), steel);
      patch([0.227, radius], angles, (r, a) => disc(0.9, r, a), black);
    }
    patch([0.345, 0.611], [0.668, 0.727], (x, y) => [x * s, y, -2.226], rear);
    patch([0.33, 0.616], [0.49, 0.523], (x, y) => [x * s, y, 2.22 - x * 0.1], front);
    pen.joint = 0;
  }
}
// Bumper tooling is new, not a reskin of the donor. The transverse
// stations follow the return on the baked deck, nose and lower apron.
function trim({ pen, patch, panel, steps, box, bar, mix, clamp }) {
  const ring = steps(20, 0, 2 * Math.PI);
  const curve = (x) => 0.112 * x * x + 0.25 * x ** 6;
  const rearFace = (x, y, d) => [x, y, -d + curve(x)];
  const carmine = 0x771121;

  const silverEdge = 0x989fa6;
  for (const s of sides) {
    // Recessed rib under the trailing edge and a wraparound carbon air outlet.
    const r = (x, y, d) => rearFace(x * s, y, d);
    const lip = [
      [1.802, 0.862],
      [2.037, 0.899],
      [2.147, 0.898],
      [2.21, 0.889],
      [2.25, 0.87],
      [2.247, 0.851],
      [2.147, 0.795],
    ];
    pen.bucket = 'paint';
    patch(
      steps(18, 0, 0.776),
      lip,
      (x, [d, y]) => {
        const u = x / 0.776;
        return r(x, y - 0.072 * u ** 7 - 0.008 * (1 - u * u), d - 0.189 * u ** 7);
      },
      paint,
      s < 0
    );
    pen.bucket = 'details';
    const span = steps(16);
    const bandPoint = (t, y, d, inset = 0) => {
      const x = t * (0.783 - 0.064 * clamp((y - 0.65) / 0.158) ** 2 - inset);
      return r(x, y + (0.029 - 0.058 * clamp((y - 0.64) / 0.17)) * t ** 5, d - (0.038 + 0.061 * clamp((y - 0.7) / 0.1)) * t ** 8);
    };
    patch(
      span,
      [
        [0.537, 2.2],
        [0.565, 2.191],
        [0.604, 2.166],
        [0.69, 2.157],
        [0.748, 2.172],
        [0.787, 2.204],
        [0.814, 2.22],
      ],
      (t, [y, d]) => bandPoint(t, y, d),
      ink
    );
    patch(span, [0.789, 0.799], (t, y) => bandPoint(t, y, 2.217), graphite);
    patch(span, [0.82, 0.835], (t, y) => bandPoint(t * 0.381, y, 2.223), rear);
    // Two concave LED lenses per corner. Black socket, bright outer
    // light pipe and smoked inner cavity.
    for (const [x, y, rad] of [
      [0.576, 0.69, 0.091],
      [0.373, 0.679, 0.076],
    ]) {
      const lamp = (lo, hi, z0, z1, c, n = 20) => {
        patch(
          [
            [lo, z0],
            [hi, z1],
          ],
          n === 20 ? ring : steps(n, 0, 2 * Math.PI),
          ([u, d], a) => r(x + rad * u * Math.cos(a), y + rad * u * Math.sin(a), d),
          c
        );
      };
      lamp(1.135, 1.05, 2.132, 2.191, black);
      lamp(1.05, 0.965, 2.191, 2.196, carmine);
      lamp(0.965, 0.765, 2.196, 2.195, rear);
      lamp(0.96, 0.881, 2.198, 2.198, 0xff2840);
      lamp(0.766, 0.656, 2.195, 2.178, carmine);
      lamp(0.657, 0.001, 2.178, 2.172, 0x211520, 14);
      lamp(0.431, 0.311, 2.18, 2.185, 0x8e2031, 12);
      lamp(0.295, 0.001, 2.18, 2.18, 0x361f26, 12);
    }
    // Shoulder accents, rear side markers and louvred corner extractors.
    for (let j = 0; j < 3; j++) {
      patch(
        steps(6),
        [0, 1],
        (t, v) => r(0.665 + t * (0.106 - j * 0.017), 0.615 + 0.038 * j + 0.037 * t + v * 0.009, 2.173 - 0.032 * t),
        j === 2 ? rear : steel
      );
    }
    patch(steps(8), [0, 1], (u, t) => r(0.526 + 0.139 * u, 0.487 + 0.022 * u + 0.014 * t, 2.219 - 0.026 * u ** 2), rear);
    // Rear undertray. Edge rolls forward around the exhaust sockets rather
    // than stopping at the vertical plane of the number plate.
    const tray = (x, y, d) => r(x, y + 0.006 * Math.cos(x * 5), d - 0.067 * x ** 5);
    patch(
      steps(14, 0, 0.789),
      [
        [0.149, 1.78],
        [0.118, 2.126],
        [0.191, 2.163],
        [0.304, 2.193],
        [0.394, 2.211],
      ],
      (x, [y, d]) => tray(x, y - 0.092 * clamp((x - 0.49) / 0.21) * (y > 0.32), d),
      0x13161c
    );
    patch(steps(12, 0, 0.78), [0.11, 0.139], (x, y) => tray(x, y, 2.178), graphite);
    for (const x of [0.066, 0.213, 0.359]) {
      const blade = (w, y, d) => tray(x + w, y, d);
      panel(blade(-0.011, 0.094, 2.199), blade(0.011, 0.094, 2.199), blade(0.011, 0.287, 2.188), blade(-0.011, 0.287, 2.188), graphite);
      for (const k of sides)
        panel(
          blade(k * 0.011, 0.094, 2.199),
          blade(k * 0.011, 0.11, 1.868),
          blade(k * 0.011, 0.226, 1.904),
          blade(k * 0.011, 0.287, 2.188),
          black
        );
    }
    for (const x of [0.52, 0.658]) {
      const outlet = (a, b, d, e, c) =>
        patch(
          [
            [a, d],
            [b, e],
          ],
          steps(14, 0, Math.PI * 2),
          ([k, z], t) => tray(x + k * Math.cos(t), 0.255 + k * 0.92 * Math.sin(t), z),
          c
        );
      outlet(0.071, 0.063, 2.085, 2.226, graphite);
      outlet(0.063, 0.054, 2.226, 2.229, silverEdge);
      outlet(0.054, 0.046, 2.229, 2.198, 0x493e3b);
      outlet(0.046, 0, 2.198, 2.196, ink);
    }
    // Fixed inner wheel tubs; the spokes and road tyres rotate separately.
    for (const z of axles) {
      patch(steps(14, -0.54, 3.68), [0.517, 0.816], (a, x) => [x * s, radius + 0.382 * Math.sin(a), z + 0.39 * Math.cos(a)], ink);
      patch(steps(14, -0.54, 3.68), [0, 1], (a, t) => [0.531 * s, radius + 0.396 * t * Math.sin(a), z + 0.391 * t * Math.cos(a)], ink);
      box(0.844 * s, radius + 0.012, z - 0.153, 0.039, 0.164, 0.055, 0x9e1e21, 0.12);
    }
    // Flat black sill blade and a small fluted wing vent.
    patch(
      steps(6, -0.961, 0.807),
      [
        [0.744, 0.151],
        [0.847, 0.152],
        [0.883, 0.125],
        [0.883, 0.106],
        [0.731, 0.108],
      ],
      (z, [x, y]) => [x * s, y, z],
      0x191d24
    );
    // Carbon rear brake duct with a rising upper edge and angled fins.
    const duct = (t, v) => [
      s * (0.85 + 0.036 * t - 0.022 * Math.sin(t * Math.PI) + 0.008 * v),
      0.163 + 0.286 * t,
      -0.585 - 0.22 * t - v * (0.368 - 0.232 * t),
    ];
    patch(steps(5), [0, 0.3, 1], duct, ink);
    for (const t of [0.176, 0.349, 0.518, 0.681]) {
      patch(
        [t, t + 0.027],
        [0.075, 0.953],
        (a, u) => {
          const p = duct(a, u);
          p[0] += 0.005 * s;
          return p;
        },
        graphite
      );
    }
    // Louvres at the rear of the bonnet.
    for (let j = 0; j < 5; j++) {
      patch(
        steps(5),
        [0, 0.012],
        (u, t) => {
          const z = 1.513 + 0.049 * j + t;
          return [s * u * (0.293 - 0.022 * j), 0.72 - (z - 1.517) * 0.298 - 0.012 * u * u, z];
        },
        graphite
      );
    }
    // Keep the vent and its two blades on the same curved face.
    const vent = (u, t, lift = 0) => {
      const y = 0.572 + 0.082 * u + (0.084 - 0.062 * u) * t;
      const z = 0.814 + 0.148 * u;
      const x = 0.863 - 0.187 * (y - 0.59) + 0.013 * u * u + lift;
      return [s * x, y, z];
    };
    patch(steps(6), [0, 0.5, 1], vent, ink);
    for (const h of [0.28, 0.65]) patch(steps(5, 0.045, 0.882), [h, h + 0.108], (u, t) => vent(u, t, 0.002), steel);
    pen.joint = s > 0 ? 1 : 2;
    box(0.844 * s, 0.694, -0.545, 0.016, 0.027, 0.16, ink, 0, -s * 0.05, 0.064 * s);
    box(0.851 * s, 0.697, -0.545, 0.013, 0.012, 0.143, steel, 0, -s * 0.05, 0.064 * s);
    pen.joint = 0;
    // Front bumper cross-section; wrap the mouth and lower splitter
    // around the corners rather than drawing rectangles on a flat nose.
    const bumper = (x, y, d) => [x * s, y, d - (0.182 * x * x + 0.624 * x ** 4 + 0.65 * x ** 8)];
    const apron = (f, t) => {
      const x = f * mix(0.459, 0.387, t);
      return bumper(x, 0.149 + 0.181 * t + 0.03 * f * f, 2.219 + 0.031 * t);
    };
    patch(steps(11), [0.0, 0.2, 0.56, 0.94, 1], apron, ink);
    for (const h of [0.18, 0.39, 0.6, 0.81])
      patch(
        steps(8),
        [h, h + 0.021],
        (f, t) => {
          const p = apron(f, t);
          p[2] += 0.004;
          return p;
        },
        graphite
      );
    patch(
      steps(13, 0, 0.782),
      [
        [0.113, 2.186],
        [0.113, 2.241],
        [0.139, 2.245],
        [0.155, 2.169],
      ],
      (x, [y, d]) => bumper(x, y, d),
      black
    );
    // Side intakes: a pressed reveal, three blades and an air curtain.
    const mouth = (u, v, d) => {
      const x = mix(0.496 - 0.053 * v, 0.709 - 0.035 * v, u);
      return bumper(x, 0.172 + 0.056 * u + 0.19 * v - 0.011 * u * v, d + 0.031 * v);
    };
    patch(steps(7), [0, 0.35, 0.68, 1], (u, v) => mouth(u, v, 2.227), ink);
    for (let i = 0; i < 3; i++) patch(steps(6), [0, 0.047], (u, h) => mouth(u, 0.13 + i * 0.253 + h, 2.233), graphite);
    patch([0, 0.052], [0.028, 1], (u, v) => mouth(u, v, 2.236), graphite);
    patch([0, 0.04], [0.028, 0.933], (u, v) => mouth(u, v, 2.241), silverEdge);
    // Swept pocket follows the shoulder cut. Projectors sit beneath a
    // continuous brow; only the optical parts participate in night emission.
    const housing = (u, t, d = 0) => {
      const x = 0.355 + 0.329 * u;
      const y = 0.487 + 0.101 * u - 0.058 * Math.sin(u * Math.PI) * t;
      return [s * x, y, 2.084 - 0.254 * u + 0.02 * Math.sin(u * Math.PI) + 0.014 * Math.sin(u * Math.PI) * t + d];
    };
    patch(steps(13), [0, 0.365, 0.82, 1], (u, t) => housing(u, t), 0x101a24);
    patch(steps(13), [0, 1], (u, v) => housing(u, 1, -0.092 * v), ink);
    patch(steps(12, 0.026, 0.98), [0.043, 0.202], (u, t) => housing(u, t, 0.006), front);
    for (let j = 0; j < 3; j++) {
      const u = 0.191 + 0.166 * j;
      patch(steps(3, u, u + 0.099), [0.391, 0.829], (a, t) => housing(a, t, 0.006), 0x788ea2);
      patch(steps(3, u + 0.013, u + 0.083), [0.432, 0.701], (a, t) => housing(a, t, 0.011), front);
    }
  }
  // Recessed registration and a split metal V on the rear panel.
  box(0, 0.436, -2.197, 0.392, 0.131, 0.043, ink);
  box(0, 0.436, -2.222, 0.37, 0.109, 0.01, 0xb7c3c6);
  const letters = ['101101101101010', '111100110100111', '100100100100111', '111101101101111', '111100100100111', '111100110100111'];
  for (const [j, bits] of letters.entries())
    for (let i = 0; i < 15; i++) {
      if (bits[i] !== '1') continue;
      const x = (2.5 - j) * 0.051 + (1 - (i % 3)) * 0.011,
        y = 0.437 + (0.026 - 0.013 * Math.floor(i / 3));
      panel(
        [x - 0.006, y - 0.007, -2.229],
        [x - 0.006, y + 0.007, -2.229],
        [x + 0.006, y + 0.007, -2.229],
        [x + 0.006, y - 0.007, -2.229],
        0x17202a
      );
    }
  for (const s of sides) {
    panel([0, 0.635, -2.175], [s * 0.058, 0.701, -2.172], [s * 0.036, 0.701, -2.172], [0, 0.669, -2.175], silver);
    panel([0, 0.404, 2.227], [s * 0.039, 0.444, 2.181], [s * 0.022, 0.444, 2.181], [0, 0.422, 2.212], silver);
  }
}
// Only the seat inserts, not the whole cockpit, pick up the trim variation.
// The same cushion, back and wheel centres feed the avatar fitting code.
function buckets({ pen, patch, steps, box, panel }) {
  const seats = [],
    floor = seatY - 0.305;
  const piping = 0xbb9e84,
    charcoal = 0x333338;
  box(0, floor - 0.006, -0.015, 1.25, 0.012, 2.439, ink);
  box(0, 0.697, -1.308, 1.2, 0.102, 0.503, black, 0.085);
  const ell = steps(10, 0, Math.PI * 2);
  const bulge = (v) => Math.sign(v) * Math.sqrt(Math.abs(v));
  for (const [row, z] of [
    [0, 0.038],
    [1, -0.797],
  ]) {
    for (const side of sides) {
      const x = side * seatX,
        driver = !row && side > 0;
      const cushion = (rows, c) =>
        patch(rows, ell, ([y, w, d, dz], t) => [x + w * bulge(Math.cos(t)), seatY + y, z + dz + d * bulge(Math.sin(t))], c);
      cushion(
        [
          [-0.108, 0.192, 0.173, 0],
          [-0.041, 0.235, 0.225, 0],
          [0, 0.218, 0.222, 0],
          [0, 0, 0, 0],
        ],
        charcoal
      );
      // Tapered shoulders and integral head restraint. The centre face
      // recedes with height so it stays behind the animated upper back.
      cushion(
        [
          [-0.072, 0.201, 0.048, -0.212],
          [0.097, 0.233, 0.052, -0.222],
          [0.31, 0.216, 0.058, -0.255],
          [0.428, 0.151, 0.05, -0.271],
          [0.473, 0.105, 0.057, -0.277],
          [0.595, 0.092, 0.047, -0.292],
          [0.616, 0.05, 0.038, -0.295],
          [0.619, 0, 0, -0.295],
        ],
        black
      );
      const pad = (u, h, d) => [x + u, seatY + h, z - 0.14 - h * 0.105 + d];
      pen.joint = 7;
      for (const k of sides) {
        const flap = (u, h, d) => pad(k * (u - 0.087 * h), h, d);
        patch(
          [0.018, 0.256, 0.395, 0.447],
          [
            [0.126, 0],
            [0.15, 0.049],
            [0.19, 0.052],
            [0.234, -0.064],
          ],
          (h, [u, d]) => flap(u, h, d * Math.min(1, (0.45 - h) * 10)),
          hide
        );
        patch([0.045, 0.346, 0.392], [0.148, 0.154], (h, u) => flap(u, h, 0.056), piping);
      }
      pen.joint = 0;
      for (const k of sides) {
        const vent = (u, h) => pad(k * (u - h * 0.091), h, 0.005);
        panel(vent(0.058, 0.344), vent(0.141, 0.349), vent(0.159, 0.391), vent(0.071, 0.389), steel);
        panel(vent(0.063, 0.352), vent(0.137, 0.356), vent(0.15, 0.384), vent(0.073, 0.382), ink);
      }
      patch([0.012, 0.304], [-0.118, 0, 0.118], (h, u) => pad(u, h, 0.005 - 0.038 * Math.abs(u)), charcoal);
      for (let i = 0; i < 5; i++) {
        const h = 0.055 + 0.055 * i;
        panel(pad(-0.107, h, 0.007), pad(0.107, h, 0.007), pad(0.109, h + 0.004, 0.007), pad(-0.109, h + 0.004, 0.007), 0x656065);
      }
      seats.push({
        role: driver ? 'driver' : 'passenger',
        row,
        side,
        x,
        top: seatY,
        back: z - 0.142,
        front: z + 0.226,
        room: 0.525,
        tilt: -0.105,
        lining: row ? 1.14 : 1.152,
        floor,
        carDoor: true,
        coupe: true,
        soleSlack: 0,
        wallIn: row ? 0.273 : 0.28,
        toeStop: row ? 0.07 : 1.235,
        kneeStop: row ? -0.339 : 0.69,
        ...(driver ? { wheel: { x, y: hubY, z: hubZ, r: 0.172 } } : {}),
      });
    }
  }
  return seats;
}

function helm({ pen, steps, patch, box, panel, cylinder }) {
  const leather = 0x28282e,
    gold = 0xf4bd55;
  const p = (x, y, d = 0) => [seatX + x, hubY + y, hubZ + d];
  const block = (x, y, d, w, h, t, c, a = 0) => box(...p(x, y, d), w, h, t, c, 0, 0, a);
  const knob = (x, y, z, r, d, c, n = 10) => cylinder(r, d, n, c, ...p(x, y, z));
  knob(0, -0.037, 0.098, 0.046, 0.144, black, 12);
  for (const s of sides) {
    // Aluminium shift paddles stay on the column as the wheel turns.
    const blade = (u, y, d) => p((0.138 + u - y * y * 1.35) * s, y, 0.046 + d);
    const rows = [-0.054, -0.025, 0.025, 0.084, 0.116];
    patch(rows, [-0.013, 0.011], (h, u) => blade(u, h, 0), steel);
    patch(rows, [0.01, 0.015], (h, u) => blade(u, h, -0.002), alloy);
    block(0.131 * s, 0.071, 0.042, 0.012, 0.002, 0.002, silver);
    if (s < 0) block(0.131 * s, 0.071, 0.042, 0.002, 0.012, 0.002, silver);
    block(0.119 * s, -0.009, 0.104, 0.189, 0.013, 0.012, black, -0.085 * s);
    block(0.208 * s, -0.017, 0.104, 0.044, 0.025, 0.024, graphite, -0.085 * s);
    block(0.221 * s, -0.019, 0.104, 0.003, 0.026, 0.025, alloy, -0.085 * s);
  }
  pen.joint = 5;
  // Flat lower rim with thumb grips and a contrasting twelve-o'clock marker.
  const grip = (a, t, extra = 0) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    const palm = Math.exp(-(((Math.abs(a) - 1.237) / 0.257) ** 2));
    const tube = 0.0175 + 0.0052 * palm + extra;
    return p(s * (0.172 - 0.005 * palm + tube * Math.cos(t)), 0.17 * Math.max(-0.825, c) + tube * Math.cos(t) * c, tube * Math.sin(t));
  };
  const around = steps(7, 0, 2 * Math.PI);
  patch(steps(40, -Math.PI, Math.PI), around, (a, t) => grip(a, t), leather);
  patch([-0.041, 0.041], around, (a, t) => grip(a, t, 0.0014), gold);
  for (const s of sides) {
    const f = (x, y, d) => p(s * x, y, d);
    // Sculpted thumb spokes and outer brushed edges.
    patch(
      [
        [0.024, 0.029, -0.044],
        [0.079, 0.024, -0.033],
        [0.136, 0.016, -0.021],
        [0.166, 0.034, -0.054],
      ],
      [
        [0, -0.004],
        [0.124, -0.021],
        [0.904, -0.018],
        [1, 0.01],
      ],
      ([x, a, b], [t, z]) => f(x, a + t * (b - a), z),
      black
    );
    panel(f(0.04, -0.045, -0.023), f(0.139, -0.025, -0.023), f(0.125, -0.016, -0.026), f(0.059, -0.033, -0.026), steel);
    panel(f(0.034, -0.041, -0.013), f(0.01, -0.14, 0), f(0.035, -0.143, 0), f(0.055, -0.04, -0.009), graphite);
    panel(f(0.038, -0.049, -0.018), f(0.023, -0.142, -0.009), f(0.031, -0.142, -0.009), f(0.049, -0.047, -0.017), alloy);
    knob(0.086 * s, -0.004, -0.023, 0.019, 0.008, steel);
    knob(0.086 * s, -0.004, -0.028, 0.015, 0.005, ink);
    block(0.086 * s, -0.005, -0.032, 0.019, 0.009, 0.005, graphite);
    for (const y of [-0.009, 0.005]) block(0.116 * s, y, -0.023, 0.012, 0.002, 0.002, silver);
    block(0.116 * s, 0.005, -0.023, 0.002, 0.011, 0.002, silver);
    // Colour-coded mode and ignition switches.
    block(0.078 * s, -0.036, -0.007, 0.038, 0.057, 0.016, leather, -0.31 * s);
    knob(0.081 * s, -0.06, -0.018, 0.023, 0.024, black, 12);
    knob(0.081 * s, -0.06, -0.031, 0.019, 0.003, alloy, 12);
    knob(0.081 * s, -0.06, -0.035, 0.016, 0.006, s > 0 ? 0xe82920 : 0x2c3139, 12);
    if (s > 0) {
      for (let i = 0; i < 2; i++) block(0.081, -0.057 - 0.005 * i, -0.039, 0.016 - 0.005 * i, 0.0017, 0.001, silver);
    } else block(-0.08, -0.058, -0.041, 0.009, 0.031, 0.01, red, 0.48);
  }
  knob(0, 0, 0.007, 0.071, 0.049, ink, 18);
  knob(0, 0, -0.017, 0.064, 0.022, graphite, 18);
  knob(0, 0, -0.027, 0.058, 0.013, leather, 18);
  knob(0, 0, -0.034, 0.034, 0.004, steel, 16);
  knob(0, 0, -0.037, 0.03, 0.003, ink, 16);
  for (const s of sides) panel(p(0, -0.018, -0.04), p(0.022 * s, 0.011, -0.04), p(0.012 * s, 0.011, -0.04), p(0, -0.005, -0.04), gold);
  pen.joint = 0;
}

function cabin(mesh) {
  const { pen, steps, patch, box, panel, cylinder, bar } = mesh;
  pen.bucket = 'details';
  pen.joint = 0;
  const seats = buckets(mesh),
    panels = [];
  const leather = 0x34343b,
    metal = 0x969ba1,
    thread = 0xe38455;
  const across = steps(22, -0.662, 0.662);
  // Wrapped dash with a swept wing on the passenger side. The top rolls
  // down to meet the lower edge of the windscreen and covers the wheel tubs.
  const skin = (x, y, z) => [x, y - 0.051 * x * x + 0.022 * Math.sin(4.5 * x), z - 0.119 * x * x];
  const roll = (rows, c) => patch(across, rows, (x, [y, z]) => skin(x, y, z), c);
  roll(
    [
      [0.247, 1.269],
      [0.484, 0.966],
      [0.529, 0.83],
      [0.684, 0.777],
      [0.756, 0.759],
      [0.788, 0.781],
      [0.791, 0.884],
      [0.735, 1.207],
      [0.683, 1.42],
    ],
    leather
  );
  roll(
    [
      [0.617, 0.785],
      [0.669, 0.755],
      [0.739, 0.751],
      [0.769, 0.759],
    ],
    hide
  );
  roll(
    [
      [0.713, 0.74],
      [0.734, 0.746],
    ],
    black
  );
  roll(
    [
      [0.732, 0.738],
      [0.739, 0.747],
    ],
    alloy
  );
  roll(
    [
      [0.763, 0.75],
      [0.766, 0.75],
    ],
    thread
  );
  box(0, 0.315, 1.256, 1.25, 0.54, 0.027, ink);
  // Hood over the recessed instrument cluster, tapering into the scuttle.
  const lid = (u, d, h) => [seatX + 0.203 * u, 0.862 - 0.014 * u * u - 0.023 * u ** 8 + h, d - 0.018 * u * u];
  const span = steps(14, -1, 1);
  patch(
    span,
    [
      [0.652, -0.029],
      [0.621, -0.021],
      [0.616, -0.011],
      [0.643, 0],
      [0.757, -0.005],
      [0.966, -0.101],
    ],
    (u, [d, h]) => lid(u, d, h),
    black
  );
  patch(span, [-0.013, -0.01], (u, h) => lid(u, 0.615, h), thread);
  const display = (type, x, y, z, w, h) => {
    box(x, y, z + 0.021, w + 0.027, h + 0.026, 0.04, black);
    box(x, y, z + 0.003, w + 0.012, h + 0.012, 0.004, metal);
    box(x, y, z, w + 0.009, h + 0.009, 0.004, ink);
    panels.push({ type, x, y, z: z - 0.0035, w, h });
  };
  display('cluster', seatX, 0.765, 0.676, 0.341, 0.133);
  display('passenger', -0.361, 0.691, 0.683, 0.308, 0.069);
  // Raised centre spine: a portrait navigator between turbine vents,
  // a row of toggles, ventilation dials, shift keys and an armrest.
  patch(
    [-0.122, -0.106, 0.106, 0.122],
    [
      [0.091, -0.364],
      [0.393, -0.127],
      [0.417, 0.317],
      [0.485, 0.517],
      [0.766, 0.648],
      [0.787, 0.709],
      [0.764, 0.813],
      [0.083, 1.01],
    ],
    (x, [y, z]) => [x, y - (Math.abs(x) > 0.11 ? 0.058 : 0), z],
    black
  );
  for (const s of sides) {
    const edge = [
      [0.392, 0.151],
      [0.405, 0.298],
      [0.468, 0.501],
      [0.756, 0.633],
      [0.765, 0.705],
    ];
    patch([0.107, 0.117], edge, (x, [y, z]) => [s * x, y - (x - 0.107), z], alloy);
    patch([0.116, 0.129], edge, (x, [y, z]) => [s * x, y - (x - 0.114) * 4, z + 0.012], hide);
  }
  display('race', 0, 0.67, 0.56, 0.177, 0.221);
  for (const [x, y, z] of [
    [0.59, 0.681, 0.655],
    [0.141, 0.691, 0.68],
    [-0.142, 0.687, 0.669],
    [-0.586, 0.662, 0.664],
  ]) {
    const turbine = (r, d) => [x + r * Math.sin(d), y + r * Math.cos(d), z];
    patch(
      [
        [0.057, 0.051],
        [0.054, -0.001],
        [0.049, -0.007],
        [0.045, 0.001],
      ],
      steps(14, 0, 2 * Math.PI),
      ([r, t], a) => {
        const p = turbine(r, a);
        p[2] += t;
        return p;
      },
      metal
    );
    cylinder(0.046, 0.011, 12, ink, x, y, z + 0.005);
    for (let k = -2; k <= 2; k++) {
      const w = Math.sqrt(0.042 ** 2 - (k * 0.014) ** 2);
      panel(
        [x - w, y + 0.014 * k, z - 0.001],
        [x + w, y + 0.014 * k, z - 0.001],
        [x + w, y + 0.014 * k + 0.004, z - 0.001],
        [x - w, y + 0.014 * k + 0.004, z - 0.001],
        graphite
      );
    }
    box(x, y, z - 0.004, 0.021, 0.007, 0.006, metal);
  }
  for (let i = -3; i <= 3; i++) box(0.024 * i, 0.532, 0.544, 0.018, 0.02, 0.033, i === 0 ? red : steel, -0.44);
  for (const s of sides) {
    cylinder(0.021, 0.018, 10, metal, s * 0.068, 0.487, 0.504);
    cylinder(0.018, 0.006, 10, black, s * 0.068, 0.492, 0.492);
    box(0.068 * s, 0.498, 0.487, 0.002, 0.008, 0.002, red);
    box(seatX + 0.064 * s, 0.137, 1.115, 0.067, 0.084, 0.013, steel, 0.31);
    pen.joint = s > 0 ? 1 : 2;
    box(0.657 * s, 0.636, 0.17, 0.011, 0.017, 0.119, metal, 0.17);
    box(0.663 * s, 0.707, 0.056, 0.014, 0.008, 0.537, steel, 0.003, -0.019 * s);
    pen.joint = 0;
  }
  for (let i = 0; i < 3; i++) {
    box(0, 0.445 - 0.013 * i, 0.419 - 0.056 * i, 0.084, 0.015, 0.041, metal, 0.232);
    box(0, 0.451 - 0.013 * i, 0.416 - 0.056 * i, 0.059, 0.014, 0.033, black, 0.232);
  }
  box(0, 0.397, 0.087, 0.17, 0.054, 0.303, hide, -0.054);
  bar([0, 1.201, 0.022], [0, 1.109, 0.296], 0.009, black, 6);
  box(0, 1.1, 0.3, 0.226, 0.061, 0.022, black, 0, -0.145);
  box(0, 1.101, 0.287, 0.211, 0.05, 0.004, 0x566678, 0, -0.145);
  helm(mesh);
  return { seats, panels };
}
export function buildVeloce() {
  const mesh = createCarMesh();
  coachwork(mesh);
  for (const s of sides) {
    mesh.pen.joint = s > 0 ? 1 : 2;
    wingMirror(mesh, 'veloce', s);
  }
  mesh.pen.joint = 0;
  trim(mesh);
  const { seats, panels } = cabin(mesh);
  wheels(mesh);
  distant(mesh);
  const { make } = mesh;
  const parts = ['paint', 'details', 'glass'].map((key) => {
    const geometry = make(key),
      name = 'Veloce' + key[0].toUpperCase() + key.slice(1);
    const counts = tagVehicleLenses(geometry, 'sedan', name);
    const props = { side: T.DoubleSide, vertexColors: true };
    const material =
      key === 'details'
        ? new T.MeshLambertMaterial(props)
        : new CoachFinish({ ...props, specular: 0x37434e, shininess: 115, transparent: key === 'glass', depthWrite: key !== 'glass' });
    material.forceSinglePass = true;
    return { geometry, material, tint: key === 'paint', lit: key === 'details', sourceNames: [name], counts };
  });
  const wheel = { geometry: make('wheel'), material: new T.MeshLambertMaterial({ vertexColors: true }), radius };
  const far = make('far');
  tagVehicleLenses(far, 'sedan', 'DistantDetails');
  mesh.dispose();
  const lamps = { front: sides.map((s) => [s * 0.512, 0.514, 2.003]), rear: sides.map((s) => [s * 0.576, 0.69, -2.153]) };
  return {
    sourceType: 'sedan',
    parts,
    wheel,
    far,
    lamps,
    wheels: axles.flatMap((z) => sides.map((s) => ({ centre: [s * track, radius, z], radius }))),
    lampCounts: parts[1].counts,
    beam: createVehicleBeamGeometry(lamps),
    beamLength: 8.1,
    scale: 1,
    triangles: (parts.reduce((n, p) => n + p.geometry.index.count, 0) + 4 * wheel.geometry.index.count) / 3,
    radius: Math.hypot(4.5, 1.82, 1.26) / 2,
    provenance: 'MVW Veloce',
    seats,
    motion: carMotion(0.839, 0.805, -0.25, seatX, hubY, hubZ),
    cockpit: { name: 'Veloce', kind: 'veloce', accent: hide, panels, eye: [seatX, seatY + 0.663, -0.065], aim: [seatX, seatY + 0.308, 2.35] },
  };
}
