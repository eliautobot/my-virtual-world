// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The island's scatter. Each species is one indexed mesh per detail band. Closed crowns, swept limbs
// and overlapping sprays need no alpha maps, sorting, or extra material passes. Y up, in metres.
import * as THREE from 'three';
import { FB } from './furniture.js';
import { coconutPalm } from './palm.js';
import { reefModels } from './reef-models.js';

const TAU = Math.PI * 2;
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Convert FB's local linear colours and flags directly. Leave positions precise for tiny stalks,
// normals signed-normalized, aTint a single byte (0: wood/heart, 1: instance colour). Keep the
// meadow's above-white grass highlights; ordinary tints only need normalized bytes.
function mesh(f, bright = false) {
  const { P, N, C, I } = f.buf(), count = P.length / 3, g = new THREE.BufferGeometry();
  const colors = bright ? new Float32Array(P.length) : new Uint8Array(P.length), tint = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    tint[i] = C[i * 4 + 3];
    for (let k = 0; k < 3; k++) {
      const value = C[i * 4 + k];
      colors[i * 3 + k] = bright ? value : Math.min(255, Math.round(value * 255));
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Int8BufferAttribute(N.map(n => Math.round(n * 127)), 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3, !bright));
  g.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
  g.setIndex(I);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// Join two parallel rings from bottom to top. Counter-clockwise from x to z;
// stitch to a single vertex at a pole rather than collapsing a whole ring.
function join(f, bottom, top) {
  const idx = f.buf().I, a = bottom.length, b = top.length;
  for (let i = 0; i < Math.max(a, b); i++) {
    const p = bottom[i % a], q = top[i % b], r = bottom[(i + 1) % a], s = top[(i + 1) % b];
    if (a > 1) idx.push(p, q, r);
    if (b > 1) idx.push(q, s, r);
  }
}

const OAK = {
  bark: '#75503a', radius: 0.225, stem: 4.6, fork: 1.68, seed: 17,
  shades: ['#39714a', '#478541', '#619b3f', '#85ad43'],
  // Centre and radii of each leaf spray. First four carry main limbs.
  sprays: [
    [1.54, 3.67, 0.58, 1.28, 0.95], [-1.62, 3.88, -0.38, 1.2, 1.1],
    [-0.58, 3.46, 1.32, 1.35, 0.97], [0.54, 4.13, -1.44, 1.29, 0.96],
    [-0.23, 4.51, -0.32, 1.8, 1.42], [-1.15, 4.99, 0.78, 1.38, 1.04],
    [0.98, 4.92, 0.96, 1.25, 0.95], [1.56, 4.63, -0.52, 1.06, 0.9],
    [-1.06, 5.17, -1.17, 1.04, 0.98], [0.29, 5.71, -0.17, 1.53, 1.16],
  ],
  masses: [[-0.57, 4.19, -0.16, 2.37, 1.79], [1.14, 4.03, 0.44, 1.84, 1.54], [0.09, 5.35, -0.18, 2.04, 1.52]],
  envelope: [0, 4.66, 0, 2.99, 2.23],
};
const LIME = {
  bark: '#6a503c', radius: 0.19, stem: 6.4, fork: 2.34, seed: 31,
  shades: ['#46783d', '#669239', '#82aa3e', '#adbd4e'],
  sprays: [
    [-0.88, 4.31, 0.42, 1.01, 1.11], [0.37, 4.27, -0.91, 1.12, 1.13],
    [0.76, 4.67, 0.87, 1.03, 1.29], [-0.81, 5.72, -0.83, 1.15, 1.43],
    [0.09, 5.6, -0.04, 1.51, 1.68], [-0.56, 6.1, 0.86, 1.18, 1.36],
    [1.05, 6.05, -0.17, 1.08, 1.34], [-0.27, 7.42, -0.41, 1.22, 1.32],
    [0.49, 7.31, 0.47, 0.96, 1.18], [0.02, 8.19, -0.04, 0.79, 1.01],
  ],
  masses: [[-0.31, 4.9, 0.11, 1.76, 1.81], [0.29, 6.07, -0.28, 1.93, 1.91], [-0.17, 7.52, 0.18, 1.4, 1.69]],
  envelope: [0, 6.13, 0, 2.14, 3.08],
};
const BIRCH = {
  bark: '#dedac8', radius: 0.137, stem: 6.55, fork: 2.42, seed: 53,
  shades: ['#61904a', '#7cab51', '#98be5d', '#c2ce72'],
  sprays: [
    [-0.88, 4.44, 0.23, 0.78, 1.03], [0.94, 4.94, -0.08, 0.79, 1.07],
    [-0.29, 5.34, -0.87, 0.86, 1.21], [0.15, 4.62, 0.92, 0.71, 1.25],
    [-0.25, 5.93, 0.56, 0.95, 1.13], [-0.56, 6.5, -0.39, 1, 1.08],
    [0.76, 6.56, 0.21, 0.87, 1.23], [0.14, 7.32, -0.31, 0.84, 0.95],
  ],
  masses: [[-0.19, 5.2, 0.09, 1.52, 1.85], [0.14, 6.65, -0.08, 1.41, 1.64]],
  envelope: [0.04, 5.85, 0, 1.67, 2.46],
};

function trunk(f, species, near) {
  const { bark, radius, stem, seed } = species, r = rng(seed);
  const rows = near ? [[-0.28, 1.84], [0.18, 1.3], [0.72, 1], [stem * 0.52, 0.89], [stem, 0.47]] : [[-0.28, 1.33], [stem, 0.56]];
  const sides = near ? 8 : 3;
  const ridges = Array.from({ length: sides }, () => r());
  let prev;
  for (const [h, s] of rows) {
    const row = [];
    for (let j = 0; j < sides; j++) {
      const angle = j * TAU / sides + (near ? h * 0.08 : 0), x = Math.cos(angle), z = Math.sin(angle);
      const foot = near && h < 0.3 && j % 2 === 1;
      const size = radius * (s + (foot ? (h < 0 ? 2.4 : 0.52) : 0) + 0.12 * ridges[j]);
      f.col(bark);
      row.push(f.vert(x * size, h, z * size, x, foot ? 0.52 : 0.09, z, (0.65 + ridges[j] * 0.45) * (h < 0 ? 0.45 : 1)));
    }
    if (prev) join(f, prev, row);
    prev = row;
  }
  // Papery lenticels hug the taper instead of protruding through or floating off the bark.
  if (near && species === BIRCH) {
    f.col('#504637');
    for (let i = 0; i < 18; i++) {
      const h = 0.77 + i * 0.157, a = r() * TAU, w = 0.54 + 0.47 * r();
      const mark = (th, y, lift) => {
        const v = Math.cos(th), u = Math.sin(th), d = radius * (1.03 - 0.042 * (y - 0.72) + lift);
        return f.vert(v * d, y, u * d, v, 0.06, u);
      };
      const left = mark(a - w, h - 0.028, -0.09), right = mark(a + w, h + 0.025, -0.09);
      const high = mark(a, h + 0.035, 0.12), low = mark(a, h - 0.043, 0.12);
      f.tri(left, high, low); f.tri(high, right, low);
    }
  }
}

// Tapered shoots split above the root flare and climb outwards into the leaf masses.
function limb(f, species, k) {
  const [x, y, z] = species.sprays[k], start = species.fork + k * 0.33;
  const a = Math.atan2(z, x);
  f.col(species.bark);
  let prev;
  for (const [dist, h, size] of [[0, start, 0.68], [0.58, start + (y - start) * 0.41, 0.51], [1, y, 0.18]]) {
    const row = [];
    for (let j = 0; j < 4; j++) {
      const u = j * TAU / 4, c = Math.cos(u), s = Math.sin(u), R = size * species.radius;
      const nx = 0.8 * c * Math.cos(a) - s * Math.sin(a), nz = 0.8 * c * Math.sin(a) + s * Math.cos(a);
      row.push(f.vert(x * dist + R * nx, h - R * 0.6 * c, z * dist + R * nz, nx, -0.6 * c, nz, 0.75 - 0.24 * c));
    }
    if (prev) join(f, prev, row);
    prev = row;
  }
}

// The outside catches warm light, the core is cooler. A few folded sprays extend past the
// silhouette; their bases intersect the skin so they don't drift away in the wind.
function crown(f, bounds, colour, seed, sides, rings, tips = false) {
  const [x, y, z, radius, height] = bounds, r = rng(seed), phase = r() * TAU;
  f.col(colour, 1);
  const pole = s => [f.vert(x, y + s * height, z, 0, s, 0, s > 0 ? 1.22 : 0.4)];
  let prev = pole(-1);
  for (let j = 1; j < rings; j++) {
    const lat = (j / rings - 0.5) * Math.PI, v = Math.sin(lat), w = Math.cos(lat), row = [];
    for (let i = 0; i < sides; i++) {
      const a = phase + i * TAU / sides + (j % 2 ? 0.31 : 0) * TAU / sides;
      const u = Math.cos(a), t = Math.sin(a), thick = 1 + (r() - 0.5) * (tips ? 0.29 : 0.11);
      const dx = u * radius * w * thick, dz = t * radius * w * thick, dy = (v + (r() - 0.5) * w * 0.16) * height;
      const shade = (0.81 + 0.36 * v) * (0.83 + r() * 0.32);
      row.push(f.vert(x + dx, y + dy, z + dz, u * w, v * radius / height + 0.1, t * w, shade));
    }
    join(f, prev, row);
    if (tips && j === Math.ceil(rings / 2)) {
      const pos = f.buf().P;
      for (let i = 0; i < sides; i += 3) {
        const k = row[i] * 3, dx = pos[k] - x, dz = pos[k + 2] - z, h = pos[k + 1];
        // Two young leaves growing out of one point just inside the crown. Give the
        // underside its own normal, keeping the material single-sided for the whole tree.
        for (const side of [-1, 1]) {
          const rise = r() * 0.24 + 0.04, scale = 1.13 + 0.16 * r();
          for (const face of [1, -1]) {
            const bud = (d, b, v, shade) => f.vert(x + dx * d - dz * b, h + height * v, z + dz * d + dx * b,
              -face * (dx * rise + dz * side * 0.24), face * radius * 0.88, -face * (dz * rise - dx * side * 0.24), shade);
            const base = bud(0.83, 0, -0.01, 0.76);
            const mid = side * 0.085;
            const left = bud(1.09, mid - 0.131, rise * 0.41, 1.21), right = bud(1.08, mid + 0.132, rise * 0.46, 1.24);
            const tip = bud(scale, side * 0.245, rise, 1.53);
            f.tri(base, left, tip); f.tri(base, tip, right);
          }
        }
      }
    }
    prev = row;
  }
  join(f, prev, pole(1));
}

function deciduous(species, band) {
  const f = new FB(), near = band === 'near', far = band === 'far';
  trunk(f, species, near);
  const lobes = near ? species.sprays : far ? species.masses : [species.envelope];
  if (near) for (let k = 0; k < 4; k++) limb(f, species, k);
  lobes.forEach((bounds, i) => {
    const level = lobes.length === 1 ? 1 : Math.floor(i * 3.99 / lobes.length);
    crown(f, bounds, species.shades[level], species.seed + i * 181, near ? (i % 3 === 1 ? 6 : 8) : far ? 6 : 5, near ? 5 : far ? 4 : 3, near);
  });
  return mesh(f);
}

// Tips hang lower than the recessed folds. Offset each tier so the silhouette doesn't
// collapse into a stack of cones; the underside of every tier closes even at distance.
function conifer(band) {
  const f = new FB(), near = band === 'near', far = band === 'far';
  const tiers = near ? 7 : far ? 4 : 1, step = near ? 0.99 : 1.56, r = rng(161);
  trunk(f, { bark: '#664735', radius: 0.173, stem: 3.2, seed: 61 }, near);
  for (let i = 0; i < tiers; i++) {
    const h = 1.83 + i * step;
    const radius = (9.87 - h) * 0.283, sides = near ? (i < 4 ? 16 : 12) : far ? 8 : 5;
    const tip = 9.24 - (tiers - i - 1) * step;
    const lip = [], shoulder = [];
    f.col(i >= tiers * 0.75 ? '#548b54' : i < tiers / 3 && tiers > 1 ? '#32694c' : '#3b774d', 1);
    for (let j = 0; j < sides; j++) {
      const a = j * TAU / sides + i * 2.03, x = Math.cos(a), z = Math.sin(a);
      const fold = near && j % 2 === 0;
      const R = radius * (fold ? 0.63 + r() * 0.22 : 0.91 + r() * 0.18);
      lip.push(f.vert(x * R, h - R * (fold ? 0.06 : 0.24 + 0.13 * r()), z * R, x, -0.07, z, fold ? 0.51 : 0.93 + r() * 0.26));
      if (near) shoulder.push(f.vert(x * R * 0.46, h + 0.26 + 0.32 * r(), z * R * 0.46, x, 0.95, z, fold ? 0.53 : 1.04));
    }
    join(f, [f.vert(0, h - 0.21, 0, 0, -1, 0, 0.34)], lip);
    if (near) join(f, lip, shoulder);
    join(f, near ? shoulder : lip, [f.vert(0, tip, 0, 0, 1, 0, i === tiers - 1 ? 1.33 : 0.74)]);
  }
  return mesh(f);
}

function bush(near) {
  const f = new FB();
  if (near) {
    const sprays = [[0, 0.37, 0, 0.63, 0.61], [0.44, 0.32, 0.18, 0.46, 0.42], [-0.41, 0.3, -0.2, 0.51, 0.45],
      [0.04, 0.61, -0.32, 0.46, 0.52], [-0.27, 0.39, 0.39, 0.42, 0.48]];
    sprays.forEach((s, i) => crown(f, s, ['#3a693f', '#5d8b3a', '#548738', '#80a944', '#699f46'][i], 6 + i * 31, 7, 4, true));
  } else {
    crown(f, [0.04, 0.49, -0.16, 0.77, 0.64], '#638f3b', 8, 6, 4);
    crown(f, [0.21, 0.33, 0.28, 0.64, 0.47], '#578648', 6, 5, 3);
  }
  return mesh(f);
}

// Hand-cut profiles. Bedding angles and the thin mineral seam run through each block, not
// over a sphere. Matching planes survive decimation; the broader foundation sits below soil.
function stone(f, x, z, sx, sy, sz, seed, sides, detail) {
  const r = rng(seed), a = r() * TAU, shear = r() * 0.3 - 0.15, tilt = r() * 0.3 - 0.15;
  const colors = [
    ['#443e3d', '#756c60', '#b4a387', '#968c78', '#aba08a'],
    ['#37383d', '#62676d', '#a6a699', '#83817d', '#999990'],
    ['#353231', '#685f59', '#a9957d', '#8f7e6b', '#a3927e'],
  ][seed % 3];
  const edge = Array.from({ length: sides }, (_, j) => {
    const theta = a + j * TAU / sides, c = Math.cos(theta), s = Math.sin(theta);
    // Superelliptic outline plus a few missing corners.
    const q = (0.88 + 0.19 * r()) / Math.pow(c ** 4 + s ** 4, 0.25);
    return { u: c * q, v: s * q, cut: r() * 0.23, slope: c * shear + s * tilt, shade: 0.67 + r() * 0.48 };
  });
  const profile = detail === 2 ? [[-0.28, 0.82, -0.6, 0], [0.38, 1, 0.03, 1], [0.43, 0.99, 0.05, 2],
    [0.49, 0.97, 0.12, 1], [0.72, 0.92, 0.44, 3], [0.94, 0.64, 0.93, 4]]
    : detail === 1 ? [[-0.25, 0.83, -0.65, 0], [0.47, 1, 0.12, 1], [0.91, 0.72, 0.9, 4]]
      : [[-0.22, 0.78, -0.45, 0], [0.63, 0.91, 0.55, 3]];
  f.col(colors[0], 1);
  let prev = [f.vert(x, -0.31 * sy, z, 0, -1, 0)];
  for (const [y, width, ny, band] of profile) {
    const row = [];
    for (const { u, v, cut, slope, shade } of edge) {
      const w = width - cut * (y > 0.6 ? 1 : 0.25);
      const h = y + slope * 0.81 - (y > 0.6 ? cut * 0.39 : cut * 0.12);
      const side = Math.sqrt(1 - ny * ny);
      const moss = ny > 0.4 && v + u * 0.48 > 0.72 && cut > 0.12;
      f.col(moss ? '#76804d' : colors[band], 1);
      row.push(f.vert(x + (u * w + shear * y) * sx, h * sy, z + v * w * sz,
        u * side - shear * ny, ny, v * side - tilt * ny, shade * (band === 2 ? 0.44 + cut * 2.71 : 1)));
    }
    join(f, prev, row); prev = row;
  }
  f.col(colors[4], 1);
  join(f, prev, [f.vert(x + shear * sx, sy, z, -shear, 1, -tilt, 1.04)]);
}

function rock(kind, near) {
  const f = new FB();
  if (kind === 'boulder') {
    stone(f, 0, 0, 1.16, 1.04, 0.98, 19, near ? 14 : 8, near ? 2 : 1);
  } else if (kind === 'rock') {
    stone(f, 0, 0, 1.07, 0.9, 0.84, 42, near ? 13 : 7, near ? 2 : 1);
    stone(f, 1.04, 0.54, 0.44, 0.39, 0.4, 23, near ? 9 : 5, near ? 1 : 0);
    stone(f, -0.71, 0.69, 0.36, 0.31, 0.3, 25, near ? 8 : 5, near ? 1 : 0);
  } else {
    // Keep the largest pebbles identical across bands. No work for sub-pixel chips.
    const r = rng(47);
    for (let i = 0; i < (near ? 9 : 5); i++) {
      const a = i * 2.4 + r() * 0.64, d = 0.18 + i * 0.11, s = (0.32 - 0.022 * i) * (0.82 + 0.21 * r());
      stone(f, d * Math.cos(a), d * Math.sin(a), s * 1.13, s * (0.58 + 0.39 * r()), s * 0.9, 32 + i, near ? 7 : 4, near ? 1 : 0);
    }
  }
  return mesh(f);
}

// Short curved ribbons. Root halves share light, higher tips curl toward the sun.
// Use one extra joint only on the long blades; all of these are drawn double-sided.
function blades(f, kind) {
  const reed = kind === 'reed', sea = kind === 'seagrass', r = rng(reed ? 91 : sea ? 61 : 77), n = sea ? 9 : 8;
  const root = reed ? [0.065, 0.115, 0.044] : [0.45, 0.5, 0.38];
  const mid = reed ? [0.25, 0.41, 0.11] : [0.88, 0.94, 0.7];
  const tip = reed ? [0.59, 0.65, 0.24] : [1.21, 1.18, 0.81];
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + r() * 0.54, u = Math.cos(a), v = Math.sin(a), d = 0.025 + r() * (reed ? 0.26 : 0.14);
    const h = reed ? 0.84 + 0.86 * r() : (sea ? 0.55 : 0.39) + 0.48 * r();
    const lean = sea ? .035+.082*r() : (reed ? 0.1 : 0.16) + r()*.42;
    const width = (reed ? 0.038 : 0.027) + 0.017 * r();
    const vert = (t, reach, side, colour) => {
      f.c = [...colour, 1];
      const out = d + h * lean * reach;
      return f.vert(u * out - v * side * width, t * h - 0.04, v * out + u * side * width,
        u * 0.34 - v * side * 0.24, 1, v * 0.34 + u * side * 0.24, 1 + side * 0.085);
    };
    let l = vert(0, 0, -1, root), q = vert(0, 0, 1, root);
    if (sea) {
      // More sections for the short sand-bed ribbons. The current sets
      // the lean in world space; here the leaves only fan at the sheath.
      for (let j = 1; j <= 5; j++) {
        const t=j/6, w=.69+.26*Math.sin(Math.PI*t)-.43*t*t;
        const c=root.map((v,i)=>(1-t)*v+t*tip[i]);
        const ml=vert(t,t*t,-w,c),mr=vert(t,t*t,w,c);
        f.tri(l,q,ml); f.tri(ml,q,mr); l=ml; q=mr;
      }
    } else if (reed || k % 4 === 0) {
      const ml = vert(0.62, 0.31, -0.71, mid), mr = vert(0.62, 0.31, 0.71, mid);
      f.tri(l, q, ml); f.tri(ml, q, mr); l = ml; q = mr;
    }
    f.tri(l, q, vert(1, 1, 0, tip));
  }
}

function grasses(kind) {
  const f = new FB();
  blades(f, kind);
  if (kind === 'reed') {
    for (let k = 0; k < 3; k++) {
      const a = k * 2.4 + 0.4, x = Math.cos(a) * 0.16, z = Math.sin(a) * 0.17, y = 1.31 + k * 0.18;
      f.col('#83983a');
      const dx = Math.sin(a) * 0.011, dz = Math.cos(a) * 0.011;
      f.tri(f.vert(x - dx, -0.07, z + dz, 0, 1, 0), f.vert(x + dx, -0.07, z - dz, 0, 1, 0), f.vert(x, y + 0.46, z, 0, 1, 0));
      f.col('#854b2d');
      f.lathe(x, z, [[0, y], [0.039, y + 0.04], [0.034, y + 0.21], [0, y + 0.25]], 5);
    }
  }
  return mesh(f, kind !== 'reed');
}

function flowers(mid = false) {
  const f = new FB();
  // Leaves alternate left and right along the stem. Petals rise from a recessed ochre centre.
  for (let i = 0; i < 3; i++) {
    const a = i * 2.4 + 0.53, dx = Math.cos(a), dz = Math.sin(a), x = dx * 0.137, z = dz * 0.147;
    const h = [0.38, 0.54, 0.43][i], R = [0.077, 0.094, 0.071][i];
    f.col('#49742f');
    const stem = (s, v) => f.vert(x * v - s * dz * 0.008, v * h - 0.032 * (1 - v), z * v + s * dx * 0.008, dx, 1, dz);
    if (mid) {
      // At a few pixels per bloom, keep the splash of petal colour and tilt.
      // Three stems with six-sided cups cost a fifth of a single close bouquet.
      f.tri(stem(-2,0), stem(2,0), stem(0,1));
      f.col('#fff9ef', 1);
      const centre = f.vert(x, h, z, dx, 2, dz, 0.54);
      const ring = [];
      for (let j = 0; j < 6; j++) {
        const u = Math.cos(a + j*TAU/6), v = Math.sin(a + j*TAU/6);
        ring.push(f.vert(x+R*u, h + 0.021 - R*(dx*u+dz*v)*0.57, z+R*v, dx, 2, dz));
      }
      join(f, ring, [centre]);
      continue;
    }
    const l = stem(-1, 0), q = stem(1, 0), tl = stem(-0.58, 1), tq = stem(0.58, 1);
    f.tri(l, q, tl); f.tri(tl, q, tq);
    f.col('#73a447');
    for (const s of [-1, 1]) {
      const leaf = (u, v, step = 0) => f.vert(x * v + s * dz * u + step * dx, h * v - 0.032 * (1 - v) + u * 0.61, z * v - s * dx * u + step * dz, dx * s, 2, dz * s);
      const v = 0.45 + s * 0.13, start = leaf(0, v), end = leaf(0.129, v);
      f.tri(start, leaf(0.056, v, 0.035), end); f.tri(start, end, leaf(0.057, v, -0.035));
    }
    f.col('#f5ad35');
    const heart = f.vert(x, h, z, dx, 2, dz);
    f.col('#fff9ef', 1);
    const ring = [], n = i === 1 ? 20 : 16;
    for (let j = 0; j < n; j++) {
      const b = j / n * TAU + a, u = Math.cos(b), v = Math.sin(b), edge = j % 4 !== 0;
      const radius = edge ? R * (j % 2 ? 0.88 : 1.03) : R * 0.43;
      ring.push(f.vert(x + u * radius, h + (edge ? 0.019 : 0.003) - radius * (dx * u + dz * v) * 0.49, z + v * radius,
        dx * 0.5 - u * 0.47, 1, dz * 0.5 - v * 0.47, edge ? 1 : 0.65));
    }
    join(f, ring, [heart]);
  }
  return mesh(f);
}

function lilies() {
  const f = new FB();
  const pads = [[-0.27, -0.12, 0.372], [0.35, 0.18, 0.307], [0.31, -0.41, 0.244], [-0.19, 0.52, 0.212], [-0.57, 0.31, 0.193]];
  for (const [k, [x, z, R]] of pads.entries()) {
    f.col(k % 2 ? '#58803f' : '#698e37');
    const center = f.vert(x, 0, z, 0, 1, 0, 0.57);
    let prev;
    for (let j = 0; j <= 12; j++) {
      const a = k * 2.4 + (TAU - 0.44) * j / 12, u = Math.cos(a), v = Math.sin(a);
      const edge = f.vert(x + u * R, j % 3 === 0 ? 0.018 : 0.01, z + v * R, -u * 0.16, 1, -v * 0.16, j % 2 ? 1.18 : 0.97);
      if (j) f.tri(center, edge, prev);
      prev = edge;
    }
    if (k >= 2) continue;
    f.col('#f7bc33'); f.sph(x, 0.053, z, 0.034, 0.042, 0.034, 5, 2);
    f.col('#fffefa', 1);
    for (let j = 0; j < 10; j++) {
      const a = j * TAU / 10, u = Math.cos(a), v = Math.sin(a);
      const petal = (d, w, h, shade) => f.vert(x + u * d - v * w, h, z + v * d + u * w, -u * 0.7, 1, -v * 0.7, shade);
      const base = petal(0, 0, 0, 0.69), tip = j % 2 ? petal(0.08, 0, 0.137, 1) : petal(0.135, 0, 0.086, 1);
      f.tri(base, petal(0.063, 0.041, 0.044, 0.91), tip); f.tri(base, tip, petal(0.063, -0.041, 0.044, 0.97));
    }
  }
  return mesh(f);
}

const pair = make => ({ near: make(true), far: make(false) });

// Low keeps the forest line but has no close scatter pools. Avoid constructing a full
// second library (including coral colonies) only to throw it away in that mode.
export function natureModels({ layered = false, distantOnly = false } = {}) {
  const lods = distantOnly ? ['distant'] : ['near', 'far', 'distant'];
  const tree = species => Object.fromEntries(lods.map(lod => [lod, species ? deciduous(species, lod) : conifer(lod)]));
  const trees = layered ? {} : { tree: tree(OAK), tree2: tree(LIME), birch: tree(BIRCH), conifer: tree() };
  if (distantOnly) return trees;
  return {
    ...trees, palm: { near: coconutPalm('near'), far: coconutPalm('far') },
    ...(layered ? {} : { bush: pair(bush) }), rock: pair(near => rock('rock', near)), boulder: pair(near => rock('boulder', near)),
    pebbles: pair(near => rock('pebbles', near)), grass: { near: grasses('grass') },
    flower: { near: flowers(layered) }, reed: { near: grasses('reed') }, lily: { near: lilies() },
    seagrass: { near: grasses('seagrass') }, ...reefModels(),
  };
}
