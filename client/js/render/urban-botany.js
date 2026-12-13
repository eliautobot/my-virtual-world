// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Rooted, pruned relatives of the woodland models. Dimensions in metres; the same
// origin is used by the street grates, picking, planted borders and all three tiers.
import * as THREE from 'three';
import { branchTree, Branches } from './branch-canopy.js';

const TAU = Math.PI * 2,
  TURN = 2.39996323;
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const radial = (a, r, y) => point(Math.cos(a) * r, y, Math.sin(a) * r);
const up = point(0, 1, 0);
const rgb = (hex) => new THREE.Color(hex).toArray();
// The canopy width factor only applies to the reduced spray count at distance.
// Nursery stock has a higher first fork to keep paths clear.
const stock = {
  plane: ['tree', 1.04, 6.8, { seed: 248, stem: 2.42, spread: 2.35, radius: 0.179, shoot: 1.07, arms: 13 }],
  linden: ['tree2', 1.03, 6.95, { seed: 172, stem: 2.14, spread: 1.95, radius: 0.168, shoot: 1.04, arms: 14 }],
  blossom: ['tree', 1, 6.54, { seed: 17, stem: 2.16, spread: 2.27, radius: 0.178, shoot: 1.06, arms: 14 }],
  column: ['tree2', 0.606, 8, { seed: 99, stem: 1.72, spread: 1.17, radius: 0.14, shoot: 0.635, arms: 16 }],
  spruce: ['conifer', 0.72, 7.6, { stem: 1.78, whorls: 10, radials: 5, spread: 1.61, radius: 0.15 }],
  tree: ['tree', 1.01, 6.5, { seed: 62, stem: 1.84, spread: 2.24, radius: 0.19, shoot: 1.08, arms: 13 }],
  rowan: ['birch', 1.05, 6.68, { seed: 121, stem: 1.95, spread: 1.86, radius: 0.148, shoot: 1.0, arms: 12 }],
  pine: ['conifer', 0.76, 7.5, { seed: 78, whorls: 10, radials: 5, stem: 1.47, spread: 1.66, radius: 0.16 }],
  bush: ['bush', 0.79, 1.1, { stem: 0.093, spread: 0.66, radius: 0.043, shoot: 0.36, arms: 10 }],
};
export const streetKind = ['plane', 'linden', 'plane', 'column', 'spruce', 'blossom'];
const roadside = new Set(streetKind);
export function skyline(kind, band) {
  return band === 'far' && !!stock[kind];
}

// A white texel in the spray atlas lets wood, petals, grates and soil share
// the very same draw as foliage. 0 = wood, 1 = editable leaves, 2 = fixed
// greenery (wind, no tint), 3 = editable masonry (tint, no wind).
function vertex(b, p, n, c, shade = 1, flag = 0) {
  return b.vertex(p, n.clone(), c, shade, 0.0234375, 0.015625, flag);
}
function quad(b, a, c, d, e, n, color, flag = 0) {
  const i = vertex(b, a, n, color, 0.9, flag);
  vertex(b, c, n, color, 0.96, flag);
  vertex(b, d, n, color, 1, flag);
  vertex(b, e, n, color, 1, flag);
  b.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
function box(b, x, z, w, d, y0, y1, color, flag = 0) {
  const a = x - w / 2,
    c = x + w / 2,
    l = z - d / 2,
    r = z + d / 2;
  quad(b, point(a, y1, l), point(a, y1, r), point(c, y1, r), point(c, y1, l), up, color, flag);
  if (y1 <= y0) return;
  for (const s of [-1, 1]) {
    const u = x + (s * w) / 2,
      v = z + (s * d) / 2;
    quad(b, point(u, y0, l), point(u, y0, r), point(u, y1, r), point(u, y1, l), point(s, 0, 0), color, flag);
    quad(b, point(a, y0, v), point(c, y0, v), point(c, y1, v), point(a, y1, v), point(0, 0, s), color, flag);
  }
}

// Curved leaf fans at the foot of a tree. Keep them inside the tree well or
// beside the buttress roots, never a band of grass across the pavement.
function rosettes(b, radius, count, height) {
  const { r } = b,
    colors = ['#486329', '#618234', '#96a849', '#749138'].map(rgb);
  for (let k = 0; k < count; k++) {
    const p = radial(TURN * k, radius * (0.68 + r() * 0.3), 0.031);
    for (let j = 0; j < 8; j++) {
      const a = j * TURN + k,
        h = height * (0.36 + 0.85 * r()),
        w = h * 0.052;
      const dir = radial(a, h * (0.32 + r() * 0.61), 0),
        side = radial(a + Math.PI / 2, w, 0);
      const mid = p.clone().addScaledVector(dir, 0.41);
      mid.y += h * 0.69;
      const end = p.clone().add(dir);
      end.y += h * (0.49 + r() * 0.68);
      const c = colors[(j + k) % colors.length],
        n = radial(a, 0.5, 1);
      const i = vertex(b, p, n, c, 0.31, 2);
      vertex(b, mid.clone().sub(side), n, c, 0.87, 2);
      vertex(b, mid.clone().add(side), n, c, 1, 2);
      vertex(b, end, up, c, 1.24, 2);
      b.indices.push(i, i + 1, i + 2, i + 1, i + 2, i + 3);
    }
  }
}
function well(b) {
  const iron = rgb('#404340'),
    soil = rgb('#473426');
  box(b, 0, 0, 1.24, 1.24, 0, 0.017, iron);
  box(b, 0, 0, 1.13, 1.13, 0.018, 0.022, soil);
  if (!b.close) return;
  for (let j = 0; j < 4; j++) {
    const a = (j * Math.PI) / 2;
    for (let k = -4; k <= 4; k++) {
      const t = k * 0.113,
        u = 0.52;
      const x = Math.cos(a) * u + Math.sin(a) * t,
        z = Math.sin(a) * u - Math.cos(a) * t;
      box(b, x, z, j % 2 ? 0.045 : 0.147, j % 2 ? 0.147 : 0.045, 0.032, 0.032, iron);
    }
  }
  rosettes(b, 0.413, 13, 0.216);
}
function mulch(b) {
  const soil = rgb('#59402c'),
    n = 16,
    k = vertex(b, point(0, 0.043, 0), up, soil, 0.46);
  for (let i = 0; i < n; i++) {
    vertex(b, radial((i * TAU) / n, 0.45 + 0.14 * b.r(), 0.021), up, soil, 0.76 + b.r() * 0.24);
    b.indices.push(k, k + 1 + i, k + 1 + ((i + 1) % n));
  }
  if (b.close) rosettes(b, 0.53, 13, b.kind === 'bush' ? 0.15 : 0.243);
}

// On a skyline, tilted fans still have thickness from the side and overhead.
// Keep a real shaft below them: no crossed planes with intersecting trunks,
// shrunk texture cutouts or green squares turning pink at a distance.
function silhouette(family, width, height, spec) {
  const pine = family === 'conifer',
    shrub = family === 'bush',
    { stem, radius } = spec;
  const b = new Branches(family, 'far', { ...spec, height, leaf: [0.7, 0.76, 0.66] });
  const { r } = b;
  b.wood([point(0, -0.09, 0), point(0.03, stem, 0), point(0, height * 0.85, 0)], [radius * 1.24, radius, 0.029], 3);
  const turns = pine ? 9 : 5,
    span = height - stem;
  for (let i = 0; i < turns; i++) {
    const u = i / turns,
      n = pine ? 3 : 5;
    const extent =
      (spec.spread + (pine ? 0.09 : shrub ? 0.018 : 0.16 * width)) * (pine ? 1 - 0.89 * u : 1 - 0.67 * u * u);
    for (let j = 0; j < n; j++) {
      const a = i * TURN + ((j + r() * 0.38) * TAU) / n;
      const from = point(0, stem + u * span * 0.89, 0);
      const len = extent * (0.88 + 0.21 * r());
      const lift = pine ? u * 0.29 + (0.26 - r() * 0.53) * len : span * (0.36 - 0.136 * u + r() * 0.14);
      const size = pine ? extent * 1.18 + 0.64 : (shrub ? 0.63 : 1.86 * width) * (0.97 + 0.25 * r());
      b.spray(from, radial(a, len, lift), size, (r() - 0.5) * 1.5, pine ? 2 : 3, 1.07 + 0.33 * r());
    }
  }
  if (pine) for (const a of [0, 1.57]) b.spray(point(0, height - 1.32, 0), radial(a, 0.12, 1.36), 0.82, 0, 2, 1.18);
  return b.finish();
}

// Low leafy sprays overlap the open forks without hiding the interior entirely.
function underplant(b, shrub) {
  const { r } = b,
    first = b.tint.length;
  const saved = b.spec;
  if (!shrub) b.spec = { ...b.spec, height: 0.4, spread: 0.56, leaf: [0.19, 0.345, 0.056] };
  const n = shrub ? 18 : 11;
  for (let i = 0; i < n; i++) {
    const a = i * TURN,
      wide = i % 2;
    const from = radial(a, shrub ? 0.11 : 0.278, 0.018);
    const dir = radial(
      a,
      shrub ? 0.31 + 0.29 * r() : 0.137 + 0.125 * r(),
      shrub ? 0.24 + wide * 0.25 + 0.135 * r() : 0.158 + 0.116 * r(),
    );
    b.spray(from, dir, (shrub ? 0.41 : 0.205) * (0.89 + 0.34 * r()), (r() - 0.5) * 1.82, 3, 1.2 + 0.6 * r());
  }
  if (!shrub) for (let i = first; i < b.tint.length; i++) b.tint[i] = 2;
  b.spec = saved;
}

function crown(kind, band) {
  const [family, width, height, spec] = stock[kind],
    pine = family === 'conifer';
  if (band === 'far') return silhouette(family, width, height, spec);
  const b = branchTree(family, band, { ...spec, height, leaf: [0.69, 0.72, 0.67] });
  // Bright tips above a cooler inner crown, with pockets of green among
  // the blossom clusters. Keep the old instance tint off bark and the well.
  for (let i = 0; i < b.tint.length; i++) {
    if (!b.tint[i]) continue;
    const j = 3 * i,
      y = b.position[j + 1];
    const wave = Math.sin(b.position[j] * 3.1 + b.position[j + 2] * 1.7 + y * 2.7);
    const t = Math.min(1, y / height);
    const v = b.colors[j + 1] * (0.87 + 0.23 * t + 0.12 * wave);
    const warm = pine ? 0.97 : 0.71 + 0.37 * t + 0.09 * wave;
    b.colors[j] = Math.min(255, v * warm);
    b.colors[j + 1] = Math.min(255, v);
    b.colors[j + 2] = Math.min(255, v * (1.09 - 0.33 * t));
    if (kind === 'blossom' && y < 4.56 + 0.47 * wave) {
      b.tint[i] = 2;
      b.colors[j] = v * 0.25;
      b.colors[j + 1] = v * 0.49;
      b.colors[j + 2] = v * 0.12;
    }
  }
  if (b.close && kind === 'bush') mulch(b);
  if (kind === 'bush' || (b.close && !roadside.has(kind))) underplant(b, kind === 'bush');
  if (roadside.has(kind)) well(b);
  else if (kind !== 'bush') mulch(b);

  return b.finish();
}

// A clipped hedge with woody centres, a dark uneven interior and sprays that
// break the top and sides. The end sections clip to the run, including on turns.
function hedge(b, planter, far) {
  const y0 = planter ? 0.48 : 0,
    h = planter ? 0.64 : 0.97,
    { r } = b;
  if (planter) {
    box(b, 0, 0, 2, 0.6, 0, 0.436, rgb('#c8bfae'), 3);
    box(b, 0, 0, 2.06, 0.66, 0.425, 0.48, rgb('#eee4d7'), 3);
    box(b, 0, 0, 1.93, 0.55, 0.481, 0.481, rgb('#493724'));
  }
  const start = b.tint.length,
    n = far ? 2 : b.close ? 15 : 8;
  const section = [
    [-0.135, 0.05],
    [-0.218, 0.32],
    [-0.217, 0.74],
    [-0.127, 0.91],
    [0.13, 0.92],
    [0.213, 0.73],
    [0.22, 0.28],
    [0.13, 0.042],
  ];
  const base = planter ? [0.036, 0.095, 0.017] : [0.26, 0.33, 0.21];
  for (let i = 0; i <= n; i++) {
    const x = ((i * 2) / n - 1) * (planter ? 0.923 : 1);
    const rise = (far ? 0.99 : 0.82) + 0.091 * r();
    for (let j = 0; j < section.length; j++) {
      const [z, t] = section[j],
        y = t * rise;
      const idx = vertex(
        b,
        point(x, y0 + y * h, z * ((far ? 0.99 : 0.66) + 0.22 * r())),
        point(0, t - 0.49, z * 1.8),
        base,
        (0.47 + 0.67 * t) * (0.79 + 0.3 * r()),
        planter ? 2 : 1,
      );
      if (i && j) b.indices.push(idx - 9, idx - 8, idx, idx - 9, idx, idx - 1);
    }
  }
  for (const a of [start, start + n * 8]) for (let j = 1; j < 7; j++) b.indices.push(a, a + j, a + j + 1);
  if (far) return;
  const shootStart = b.tint.length;
  const steps = b.close ? 15 : 9;
  for (let i = 0; i < steps; i++) {
    const x = ((i + 0.5) * 2) / steps - 1,
      z = (r() - 0.5) * 0.088;
    const foot = point(x, y0 - 0.018, z),
      head = point(x + 0.045 * (r() - 0.5), y0 + h * 0.78, z);
    if (b.close) b.wood([foot, head], [0.036, 0.013], 4);
    for (const s of [-1, 1]) {
      const layers = b.close ? 5 : 4;
      for (let k = 0; k < layers; k++) {
        const top = k === layers - 1,
          t = k / (layers - 1);
        const dy = top ? 0.64 + 0.08 * r() : t * 0.72 + 0.068 * r();
        const from = point(x, y0 + h * dy, z * 0.48 + s * (top ? 0.028 : 0.145 + 0.055 * r()));
        const dir = point(
          (r() - 0.5) * 0.152,
          h * (top ? 1.04 - dy : 0.334 + 0.087 * r()),
          s * (top ? 0.211 : 0.084 + 0.035 * r()),
        );
        b.spray(
          from,
          dir,
          (b.close ? 0.417 : 0.56) * (0.89 + 0.25 * r()),
          (r() - 0.5) * 1.17,
          3,
          1.14 + 0.64 * r(),
          b.close && top,
        );
      }
    }
  }
  for (let i = shootStart; i < b.tint.length; i++) {
    const j = 3 * i;
    b.position[j] = THREE.MathUtils.clamp(b.position[j], -0.998, 0.998);
    b.position[j + 1] = Math.max(y0, b.position[j + 1]);
    b.position[j + 2] = THREE.MathUtils.clamp(b.position[j + 2], -0.323, 0.323);
    if (planter && b.tint[i]) b.tint[i] = 2;
  }
}

// Real stems carry radial heads. The editable colour belongs to petals only,
// never the soil, leaves or warm centres.
function flowerBox(b, far, border) {
  const { r } = b,
    lip = rgb('#af8861'),
    oak = rgb('#896041');
  if (!border) {
    box(b, 0, 0, 1.94, 0.94, 0, 0.27, oak);
    box(b, 0, 0, 2, 1, 0.243, 0.292, lip);
    box(b, 0, 0, 1.91, 0.91, 0.294, 0.294, rgb('#443225'));
    if (b.close) {
      for (const x of [-0.909, 0.909]) for (const z of [-0.433, 0.433]) box(b, x, z, 0.119, 0.11, 0, 0.298, lip);
      for (const z of [-0.475, 0.475]) box(b, 0, z, 1.95, 0.013, 0.126, 0.141, rgb('#63422e'));
    }
  }
  const stems = rgb('#487035'),
    leaf = rgb('#5d9532'),
    heart = rgb('#ffb329');
  // A ground-level border has no timber box and is rooted directly in its soil.
  const count = b.close ? 48 : far ? 10 : 27;
  for (let i = 0; i < count; i++) {
    const cols = b.close ? 12 : far ? 5 : 9;
    const x = (((i % cols) + 0.25 + 0.5 * r()) / cols - 0.5) * 1.775;
    const z = ((Math.floor(i / cols) + 0.24 + 0.55 * r()) / (count / cols) - 0.5) * 0.814;
    const base = point(x, 0.285, z),
      tip = point(x + 0.08 * (r() - 0.5), 0.471 + r() * 0.151, z + 0.11 * (r() - 0.5));
    if (b.close) b.wood([base, tip], [0.008, 0.004], 3);
    const offset = r() * TAU;
    if (far) {
      const k = vertex(b, point(x - 0.205, 0.308, z), up, leaf, 0.56, 2);
      vertex(b, point(x + 0.202, 0.323, z), up, leaf, 0.86, 2);
      vertex(b, point(x, 0.536, z + 0.13), up, leaf, 1, 2);
      b.indices.push(k, k + 1, k + 2);
    } else {
      const j = b.tint.length;
      for (let a = 0; a < (b.close ? 3 : 2); a++) {
        b.spray(
          base,
          radial(offset + TURN * a, 0.108 + 0.062 * r(), 0.087 + 0.139 * r()),
          b.close ? 0.241 : 0.362,
          r() - 0.5,
          3,
          1.28 + r() * 0.55,
        );
      }
      for (let u = j; u < b.tint.length; u++) b.tint[u] = 2;
    }
    const n = b.close ? 9 : far ? 4 : 6,
      radius = (0.043 + 0.035 * r()) * (b.close ? 1 : far ? 2.1 : 1.3);
    const normal = radial(offset, 0.89 * r(), 1).normalize(),
      side = normal
        .clone()
        .cross(point(1, 0, 0))
        .normalize();
    const axis = normal.clone().cross(side);
    const at = (a, rad, h) =>
      tip
        .clone()
        .addScaledVector(axis, Math.cos(a) * rad)
        .addScaledVector(side, Math.sin(a) * rad)
        .addScaledVector(normal, h);
    const core = b.close ? vertex(b, at(0, 0, 0.018), normal, heart) : 0;
    const petal = [0.68, 0.68, 0.68];
    for (let j = 0; j < n; j++) {
      const a = (TAU * j) / n,
        t = (TAU * (j + 1)) / n;
      if (b.close) {
        const k = vertex(b, at(a, 0.018, 0.004), normal, heart, 0.79);
        vertex(b, at(t, 0.018, 0.004), normal, heart);
        b.indices.push(core, k, k + 1);
      }
      const c = vertex(b, b.close ? at(a, 0.014, 0) : tip, normal, petal, 0.52, 1);
      vertex(b, at(a + 0.086, radius * 0.89, 0.011), normal, petal, 0.95, 1);
      vertex(b, at((a + t) * 0.5, radius, 0.017 + 0.011 * r()), normal, petal, 1.22, 1);
      vertex(b, at(t - 0.086, radius * 0.91, 0.011), normal, petal, 1, 1);
      b.indices.push(c, c + 1, c + 2, c, c + 2, c + 3);
    }
  }
}

export function urbanModel(kind, band) {
  if (stock[kind]) return crown(kind, band);
  const flowers = kind === 'flowers' || kind === 'border',
    planter = kind === 'hedge_planter';
  const b = new Branches('bush', band, {
    seed: 65,
    height: flowers ? 0.57 : planter ? 1.12 : 0.97,
    leaf: flowers || planter ? [0.112, 0.27, 0.047] : [0.72, 0.78, 0.66],
  });
  if (flowers) flowerBox(b, band === 'far', kind === 'border');
  else hedge(b, planter, band === 'far');
  if (kind === 'border') for (let i = 1; i < b.position.length; i += 3) b.position[i] -= 0.293;
  return b.finish();
}
