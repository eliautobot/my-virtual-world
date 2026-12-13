// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Furniture uses a single opaque, tintable material. Build the leaflets into
// that same mesh so previews, shadows and room cutaways see the same plant.
import { Vector3 } from 'three';
import { frondArc, frondWidth } from './palm-fronds.js';

const TURN = 2.39996323;
const V = (x, y, z) => new Vector3(x, y, z);

// A tapered triangular rib, with two rows of individually folded blades. The
// stations are shared by the stem and both ranks even on the very bent fronds.
function spray(f, arc, pairs, width, heel, color, phase) {
  // Sample several leaflet roots per span of the bend. Keep them on the
  // actual stem chords rather than floating on a different, smoother curve.
  const segments = Math.ceil(pairs / 3);
  const stations = [arc(0), arc(heel * 0.5)];
  for (let j = 0; j <= segments; j++) stations.push(arc(heel + (1 - heel) * j / segments));
  f.col('#88913e');
  let prev;
  const vert = (p, n, gain) => f.vert(p.x, p.y, p.z, n.x, n.y, n.z, gain);
  for (let j = 0; j < stations.length; j++) {
    const { p, up, across } = stations[j];
    const r = width * (0.052 - 0.048 * j / (segments + 2));
    const row = [up, across.clone().addScaledVector(up, -0.6), across.clone().negate().addScaledVector(up, -0.6)]
      .map(n => vert(p.clone().addScaledVector(n, r), n, j === 0 ? 0.56 : 0.92));
    if (prev) for (let k = 0; k < 3; k++) {
      const l = (k + 1) % 3;
      f.tri(prev[k], row[k], row[l]); f.tri(prev[k], row[l], prev[l]);
    }
    prev = row;
  }

  f.col(color);
  const roots = Array.from({ length: pairs + 1 }, (_, j) => {
    const u = j * segments / pairs, k = Math.min(segments - 1, Math.floor(u));
    const { p, up, across, along } = stations[k + 2];
    const other = stations[k + 3], t = u - k;
    const center = p.clone().lerp(other.p, t), n = up.clone().lerp(other.up, t).normalize();
    return { center, n, lateral: across.clone().lerp(other.across, t), tangent: along.clone().lerp(other.along, t),
      front: vert(center, n, 0.79), back: vert(center, n.clone().negate(), 0.71) };
  });
  for (let j = 0; j < pairs; j++) {
    const root = roots[j], next = roots[j + 1], { center, n, lateral, tangent } = root;
    const t = (j + 0.5) / pairs, spread = width * (0.12 + 0.88 * frondWidth(t));
    const step = center.distanceTo(next.center);
    for (const sign of [-1, 1]) {
      const wave = Math.sin(j * 3.8 + phase + sign * 1.9);
      const size = spread * (0.94 + 0.135 * wave), forward = (0.61 + t * 0.5 + 0.092 * wave) * size;
      const mid = center.clone().addScaledVector(lateral, sign * size * 0.56).addScaledVector(tangent, forward * 0.55);
      mid.addScaledVector(n, size * (0.054 + 0.12 * wave));
      mid.y -= 0.164 * size;
      const edge = mid.clone().addScaledVector(tangent, step * 0.81).addScaledVector(n, -0.29 * step);
      const end = center.clone().addScaledVector(lateral, sign * size).addScaledVector(tangent, forward + step * 0.47);
      end.addScaledVector(n, size * (-0.073 + 0.22 * wave));
      end.y -= (0.35 + 0.145 * wave) * size;
      const ridge = n.clone().addScaledVector(lateral, sign * 0.29);
      const tip = n.clone().addScaledVector(lateral, sign * 0.84);
      // The room material culls backfaces. Give the underside its own light.
      for (const face of [1, -1]) {
        const gain = (0.96 + wave * 0.16) * (face === 1 ? 1 : 0.88);
        const normal = ridge.clone().multiplyScalar(face);
        const a = face === 1 ? root.front : root.back, b = face === 1 ? next.front : next.back;
        const c = vert(mid, normal, gain * 1.3), d = vert(edge, normal, gain * 0.81);
        const e = vert(end, tip.clone().multiplyScalar(face), gain * 1.25);
        f.tri(a, b, c); f.tri(c, b, d); f.tri(c, d, e);
      }
    }
  }
}

function crown(f, base, scale, count, phase, royal) {
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1), a = phase + i * TURN;
    const root = base.clone(); root.y -= t * 0.099 * scale;
    const length = scale * (0.785 + 0.51 * Math.sin(t * Math.PI) + 0.19 * t + 0.11 * Math.sin(a));
    const arc = frondArc(root, a, length, 1.45 - t * 1.5 + 0.18 * Math.cos(2 * a), 0.46 + 1.17 * Math.sin(t * 2.32), 0.135 * scale * Math.sin(2 * a), 0.78 * Math.cos(a));
    const color = i === 0 ? '#87ae46' : i % 3 === 1 ? '#639943' : t > 0.65 ? '#38653b' : '#478445';
    spray(f, arc, royal ? 23 : 14, scale * (0.137 + 0.143 * Math.sqrt(Math.sin(Math.PI * t))), 0.105, color, a);
  }
}

function pebbles(f, soil) {
  for (let i = 0; i < 17; i++) {
    const a = i * TURN, r = 0.165 + 0.01 * i;
    f.col(['#84664b', '#655240', '#a28d75', '#5d5341'][i % 4]);
    f.sph(Math.cos(a) * r, soil, Math.sin(a) * r, 0.031 + 0.008 * Math.sin(a), 0.019, 0.044, 5, 2);
  }
}

// Two parlor palms with staggered heads in the same glazed pot.
export function cafePalm(f) {
  f.tint('#d9c7a8');
  f.lathe(0, 0, [[0, 0], [0.29, 0], [0.34, 0.035], [0.408, 0.49], [0.42, 0.51],
    [0.417, 0.55], [0.374, 0.55], [0.369, 0.47]], 18);
  f.col('#493827'); f.lathe(0, 0, [[0.375, 0.498], [0, 0.504]], 18);
  pebbles(f, 0.504);
  for (const side of [-1, 1]) {
    const x = side * 0.112, z = 0.05 * side, top = side < 0 ? 1.54 : 1.19;
    f.col('#827245');
    const stem = [[0.044, 0.48]];
    for (let y = 0.57; y < top - 0.15; y += 0.115) stem.push([0.023, y], [0.029, y + 0.012]);
    stem.push([0.022, top - 0.085]);
    f.lathe(x, z, stem, 7);
    f.col('#6b8a38'); f.cyl(x, z, 0.032, top - 0.096, top + 0.008, 7, 0.017);
    crown(f, V(x, top, z), side < 0 ? 0.577 : 0.43, side < 0 ? 11 : 8, side * 0.95, false);
  }
  for (let i = 0; i < 5; i++) {
    const a = TURN * i;
    const arc = frondArc(V(0.018, 0.48, 0.11), a, 0.515 + 0.06 * Math.sin(a), 1.44, 0.5 + 0.44 * i, 0.043, Math.cos(a));
    spray(f, arc, 10, 0.126, 0.26, i % 2 ? '#638f35' : '#3f6a34', a);
  }
}

// Clumping areca: sprays rise directly from the soil in nested, widening fans.
export function loungePalm(f) {
  f.tint(); f.lathe(0, 0, [[0, 0], [0.309, 0], [0.32, 0.022], [0.427, 0.45],
    [0.43, 0.5], [0.38, 0.5], [0.37, 0.425]], 20);
  f.col('#3d2b1e'); f.lathe(0, 0, [[0.38, 0.46], [0, 0.47]], 20);
  pebbles(f, 0.47);
  for (let i = 0; i < 15; i++) {
    const t = i / 14, a = TURN * i, radius = 0.018 + 0.115 * t;
    const root = V(radius * Math.cos(a), 0.445, radius * Math.sin(a));
    const arc = frondArc(root, a, 1.828 - 0.982 * t + Math.sin(2 * a) * 0.085, 1.681 - 0.301 * t,
      0.48 + 1.69 * t, 0.108 * Math.sin(a * 3), 0.79 * Math.cos(2 * a));
    const color = i < 2 ? '#8ebc4d' : t > 0.65 ? '#396e38' : i % 2 ? '#71a941' : '#4b8b36';
    spray(f, arc, 19, 0.161 + 0.082 * Math.sin(Math.PI * t), 0.28, color, a);
  }
}

// Silver bole, leaf scars and a long living crownshaft above the gold rim.
export function royalPalm(f) {
  f.col('#f7f5ee'); f.lathe(0, 0, [[0, 0], [0.34, 0], [0.48, 0.2], [0.498, 0.62],
    [0.46, 0.68], [0.429, 0.68], [0.422, 0.595]], 24);
  f.col('#dba54b'); f.lathe(0, 0, [[0.5, 0.591], [0.5, 0.626], [0.489, 0.639]], 24);
  f.col('#3d2b1e'); f.lathe(0, 0, [[0.432, 0.636], [0, 0.648]], 24);
  pebbles(f, 0.648);
  f.col('#aba290');
  const stem = [[0.161, 0.623], [0.122, 0.72]];
  for (let i = 0; i < 12; i++) {
    const y = 0.789 + 0.117 * i, r = 0.095 + 0.012 * Math.sin(0.54 * i);
    stem.push([r, y], [r + 0.006, y + 0.018]);
  }
  f.lathe(0, 0, stem, 10);
  f.col('#7e953f'); f.lathe(0, 0, [[0.105, 2.09], [0.123, 2.16], [0.092, 2.61], [0.08, 2.745], [0, 2.77]], 12);
  crown(f, V(0, 2.753, 0), 0.96, 17, 0.38, true);
}
