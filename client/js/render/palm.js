// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A coconut palm for the coastal scatter pools. One indexed mesh per band,
// with the same crown, attachment points, UVs and frond tips at every distance.
import { Vector3 } from 'three';
import { Branches } from './branch-canopy.js';
import { frondArc, frondWidth } from './palm-fronds.js';
import { AROUND, BARK_X, BARK_Y, HEIGHT, LENGTH, RIB, SIZE, SPAN, TILE } from './palm-atlas.js';

const TAU = 2 * Math.PI, TURN = 2.39996323, HEAD = 7.3;
const ray = (a, r, y = 0) => new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
function axis(t) {
  const s = Math.sin(Math.PI * t);
  return new Vector3(1.1 * t + 0.39 * s - 0.12 * Math.sin(TAU * t), HEAD * t, 0.15 * s * Math.sin(5 * t));
}

// Wrap the texture once around the circumference. Extra pairs of rings project
// out from the trunk up close; they aren't intersecting sleeves or overlays.
function trunk(mesh, close, far) {
  const sides = close ? 10 : far ? 4 : 8;
  const levels = [[-0.045, 0.39], [0.036, 0.287]];
  if (close) {
    for (let i = 1; i <= 17; i++) {
      const t = i * 2 / 37, r = 0.202 - 0.057 * t + 0.048 * Math.exp(-9 * t);
      levels.push([t, r - 0.006], [t + 0.006, r + 0.012]);
    }
  } else {
    const steps = far ? 4 : 10;
    for (let i = 1; i < steps; i++) levels.push([i / steps, 0.203 - 0.057 * i / steps]);
  }
  levels.push([0.961, 0.215], [0.99, 0.183], [1, 0.031]);
  for (let j = 0; j < levels.length; j++) {
    const [t, r] = levels[j], center = axis(t), tangent = axis(t + 0.001).sub(axis(t - 0.001)).normalize();
    const color = t > 0.95 ? [0.315, 0.286, 0.087] : [0.525, 0.418, 0.306];
    for (let i = 0; i <= sides; i++) {
      const a = TAU * i / sides;
      const outward = ray(a, 1), normal = outward.clone().addScaledVector(tangent, -outward.dot(tangent)).normalize();
      const ripple = Math.sin(2 * a + 25 * t) * 0.1 + Math.sin(a * 7 - t * 19) * 0.041;
      const warp = j > 1 && t < 0.95 ? ripple / 37 : 0;
      const p = center.clone().addScaledVector(normal, r * (1 + Math.sin(5 * a + 3 * t) * (t < 0.04 ? 0.13 : 0.035)));
      p.addScaledVector(tangent, -warp * HEAD);
      const gain = j === 0 ? 0.39 : t > 0.93 ? 0.72 : close && j % 2 === 0 ? 0.77 : 1.03;
      const k = mesh.vertex(p, normal, color, gain, (BARK_X + AROUND * i / sides) / SIZE,
        (BARK_Y + HEIGHT * Math.max(0, t - warp)) / SIZE, 0);
      if (i && j) {
        const b = k - sides - 1;
        mesh.indices.push(b - 1, k - 1, b, b, k - 1, k);
      }
    }
  }
}

// Rounded, slightly angular green and ripening drupes. The stems go inside
// both the fruit and trunk rather than hovering beneath a floating crown.
function fruit(mesh) {
  const center = axis(0.962);
  for (let i = 0; i < 3; i++) {
    const a = i * TURN + 0.34;
    const fork = center.clone().add(ray(a, 0.27, -0.038));
    mesh.spec.bark = [0.38, 0.224, 0.03];
    mesh.wood([center, fork], [0.046, 0.033], 4);
    for (let j = 0; j < 3; j++) {
      const c = fork.clone().add(ray(a, j ? 0.095 : 0.02, j ? -0.094 - 0.055 * i : -0.30));
      c.add(ray(a + TAU / 4, j === 1 ? 0.139 : j === 2 ? -0.135 : 0.015));
      mesh.wood([fork, c], [0.021, 0.009], 3);
      const color = i === 1 ? [0.42, 0.256, 0.039] : j ? [0.263, 0.332, 0.043] : [0.153, 0.206, 0.032];
      const base = mesh.tint.length;
      const point = (n, gain) => {
        const p = c.clone().add(new Vector3(n.x * 0.123, n.y * 0.157, n.z * 0.123));
        return mesh.vertex(p, n, color, gain, 0.0234375, 0.015625, 0);
      };
      for (const v of [-0.48, 0.41]) for (let l = 0; l < 6; l++) {
        point(ray(a + TAU * l / 6, Math.sqrt(1 - v * v), v), l % 2 ? 1.06 : 0.83);
      }
      const lo = point(new Vector3(0, -1, 0), 0.55), hi = point(new Vector3(0, 1, 0), 0.72);
      for (let l = 0; l < 6; l++) {
        const k = base + l, next = base + (l + 1) % 6;
        mesh.indices.push(lo, k, next, k, k + 6, next, next, k + 6, next + 6, hi, next + 6, k + 6);
      }
    }
  }
}

const greens = [
  [0.302, 0.466, 0.059], [0.197, 0.404, 0.053], [0.097, 0.271, 0.052],
  [0.094, 0.229, 0.046], [0.139, 0.237, 0.04], [0.31, 0.217, 0.088],
];

function leaf(mesh, i, close, far) {
  const age = i / 22, spread = Math.sin(Math.PI * age);
  const a = TURN * i + 0.19 * Math.sin(i * 8.4);
  const length = 2.28 + 1.98 * spread + 0.69 * age + 0.31 * Math.sin(i * 7.3);
  const pitch = 1.44 - 1.74 * age ** 1.26 + 0.136 * Math.sin(i * 5.4);
  const sweep = 0.43 + 1.03 * age + 0.88 * spread + 0.18 * Math.sin(i * 1.8);
  const width = (0.125 + 0.616 * Math.sqrt(spread) + 0.13 * age) * (1 + 0.09 * Math.sin(5 * i));
  const base = axis(0.996 - 0.054 * age);
  const arc = frondArc(base, a, length, pitch, sweep, 0.48 * Math.sin(4.7 * i), 0.86 * Math.cos(2.73 * i));
  const old = i === 22;
  const green = greens[old ? 5 : Math.min(4, 1 + Math.floor((i - 3) / 4))];
  const rows = close ? 12 : far ? (i % 2 === 0 ? 2 : 3) : 7, cols = close ? 5 : 3;
  const tile = old ? 3 : (i * 7 + 1) % 3;
  const light = (0.82 + 0.14 * Math.cos(i * 8.59)) * (old ? 0.83 : 1);
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, { p, up, across } = arc(t);
    const span = width * frondWidth(t);
    for (let l = 0; l < cols; l++) {
      const v = 2 * l / (cols - 1) - 1;
      // A central ridge, then two bowed wings. Give opposite leaf edges
      // independent, gentle twists, but keep their common midrib welded.
      const drop = (0.32 + 0.62 * age + 0.14 * Math.sin(t * 13 + i + v)) * v;
      const tip = p.clone().addScaledVector(across, span * v * (1 - 0.22 * drop * drop));
      tip.addScaledVector(up, -drop * span * v);
      tip.y -= 0.26 * span * v * v;
      const n = up.clone().addScaledVector(across, 1.58 * drop);
      const gain = (0.59 + Math.min(0.55, t * 1.55) + 0.18 * Math.abs(v)) * light;
      const k = mesh.vertex(tip, n, green, gain, (RIB + t * LENGTH) / SIZE,
        (tile * TILE + 8 + SPAN * Math.abs(v)) / SIZE, 1);
      if (l && j) {
        const b = k - cols;
        mesh.indices.push(b - 1, b, k - 1, b, k, k - 1);
      }
    }
  }
  if (!far) {
    mesh.spec.bark = old ? [0.36, 0.18, 0.057] : [0.37, 0.397, 0.084];
    const end = arc(1 / rows).p;
    if (close) {
      // Raised leaf boots and tapered yellow-green midribs.
      mesh.wood([base, end, arc(2 / rows).p, arc(3 / rows).p, arc(4 / rows).p],
        [0.124, 0.082, 0.045, 0.028, 0.012], 5);
    } else mesh.wood([base, end], [0.108, 0.039], 3);
  }
}

export function coconutPalm(band) {
  const mesh = new Branches('palm', band, { seed: 81 });
  const close = band === 'close', far = band === 'far';
  trunk(mesh, close, far);
  for (let i = 0; i < 23; i++) leaf(mesh, i, close, far);
  if (close) fruit(mesh);
  return mesh.finish();
}
