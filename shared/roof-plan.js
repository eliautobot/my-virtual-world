// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A roof is laid out in metres in the building's local axes. No saved placements or
// world edits. Rebuild from the current footprint, service core and sign frames each time.
import { roofSignFrame, bulkheadAt } from './signs.js';
function hsh(a, b = 0) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function tiled(B) {
  return (
    (B.style === 'terracotta' || B.style === 'stucco') &&
    !B.roofSigns?.length &&
    !['skylight', 'solar', 'mansard', 'helipad', 'none'].includes(B.roofKind)
  );
}


const gap = 0.5;
const border = 0.96;
const clear = (used, x, z, w, d) =>
  used.every(([a, b, c, e]) => Math.abs(x - a) >= w + c + gap || Math.abs(z - b) >= d + e + gap);

export function roofSpace(B) {
  const boards = (B.roofSigns || []).map((sg) => ({ sg, F: roofSignFrame(B, sg) }));
  // This includes the side rails, struts and concrete feet, not just the printed plane.
  const taken = boards.map(({ sg, F }) => {
    const span = F.w / 2 + 0.4;
    return sg.edge === 'front' || sg.edge === 'back' ? [F.lx, F.lz, span, 1.4] : [F.lx, F.lz, 1.4, span];
  });
  const margin = B.roofKind === 'mansard' ? 1.35 : tiled(B) ? 0.88 : 0.62;
  const X = B.w / 2 - margin,
    Z = B.d / 2 - margin;
  const free = (x, z, w, d) => Math.abs(x) + w <= X + 1e-6 && Math.abs(z) + d <= Z + 1e-6 && clear(taken, x, z, w, d);
  let core;
  // A single-storey shop has no furniture core. Its street-side call
  // station runs up to a compact lift, leaving the indoor layout intact.
  if (B.core || (B.floors === 1 && B.door && B.shell !== 'custom' && B.type !== 'park')) {
    const shaft = B.core || { x: B.door.x || 0, z: Z };
    const big = shaft.t === 'elevator';
    // Keep the exit facing clear paving even on a narrow lot with two signs.
    // Only the visual housing shrinks when the original size won't fit.
    outer: for (const [rx, rz] of big
      ? [
          [2.7, 1.65],
          [1.45, 1.45],
          [1.12, 1.1],
          [0.89, 0.82],
        ]
      : [
          [1.45, 1.45],
          [1.12, 1.1],
          [0.89, 0.82],
        ]) {
      const p = bulkheadAt(shaft, rx, rz, X + 0.45, Z + 0.45, boards);
      const xs = [p.x, 0, rx - X, X - rx],
        zs = [p.z, 0, rz - Z, Z - rz];
      for (const [a, b, c, e] of taken)
        for (const s of [-1, 1]) {
          xs.push(a + s * (c + rx + 0.54));
          zs.push(b + s * (e + rz + 0.54));
        }
      for (const x of xs)
        for (const z of zs) {
          if (!free(x, z, rx, rz)) continue;
          for (const sign of z > 0 ? [-1, 1] : [1, -1]) {
            const landing = [x, z + sign * (rz + 0.79), 0.86, 0.79];
            if (!free(...landing)) continue;
            core = { x, z, rx, rz, sign };
            taken.push([x, z, rx, rz], landing);
            break outer;
          }
        }
    }
  }
  return { boards, taken, margin, free, core };
}

// Subtract the union of occupied pads, clipped to the usable roof. Do not count
// a billboard's off-roof half, and do not subtract overlapping setbacks twice.
export function openArea(B, taken) {
  const X = B.w / 2 - border,
    Z = B.d / 2 - border;
  if (X <= 0 || Z <= 0) return 0;
  let parts = [[-X, -Z, X, Z]];
  for (const [x, z, w, d] of taken) {
    const l = x - w - gap,
      r = x + w + gap,
      b = z - d - gap,
      t = z + d + gap,
      next = [];
    for (const [L, B, R, T] of parts) {
      if (l >= R || r <= L || b >= T || t <= B) {
        next.push([L, B, R, T]);
        continue;
      }
      if (l > L) next.push([L, B, l, T]);
      if (r < R) next.push([r, B, R, T]);
      if (b > B) next.push([Math.max(L, l), B, Math.min(R, r), b]);
      if (t < T) next.push([Math.max(L, l), t, Math.min(R, r), T]);
    }
    parts = next;
  }
  return parts.reduce((s, [l, b, r, t]) => s + (r - l) * (t - b), 0);
}

// Candidate locations include the ends of already fitted pads, not just a fixed
// grid. Prefer the perimeter and leave walking space between separate groups.
export function reserve(B, free, taken, w, d, edgeFirst = false, spread = false) {
  const x = B.w / 2 - w - border,
    z = B.d / 2 - d - border;
  if (x < 0 || z < 0) return null;
  const flip = hsh(B.seed, 963) < 0.5 ? 1 : -1;
  // Scatter outdoor rooms across the usable deck, not just the first edge.
  // A bounded set of anchors keeps the cost independent of the size in metres.
  if (spread) {
    let best,
      score = -1;
    const anchors = edgeFirst ? [0.84, -0.84, 0, 0.42, -0.42] : [0, -0.42, 0.42, -0.84, 0.84];
    for (const v of anchors)
      for (const u of anchors) {
        const a = flip * x * u,
          b = z * v;
        if (!free(a, b, w, d)) continue;
        let space = Infinity;
        for (const [cx, cz, rx, rz] of taken) {
          const du = Math.max(0, Math.abs(a - cx) - w - rx),
            dv = Math.max(0, Math.abs(b - cz) - d - rz);
          space = Math.min(space, du * du + dv * dv);
        }
        if (space >= 1 && space > score) {
          best = [a, b];
          score = space;
        }
      }
    if (best) {
      taken.push([...best, w, d]);
      return best;
    }
  }
  const aisle = spread ? 0.98 : 0.61;
  const xs = edgeFirst ? [flip * x, -flip * x, 0] : [0, flip * x, -flip * x];
  const zs = edgeFirst ? [z, -z, 0] : [0, -z, z];
  for (const [cx, cz, rx, rz] of taken)
    for (const sign of [-1, 1]) {
      const a = cx + sign * (rx + w + aisle),
        b = cz + sign * (rz + d + aisle);
      if (Math.abs(a) <= x) xs.push(a);
      if (Math.abs(b) <= z) zs.push(b);
    }
  const extra = spread ? 0.48 : 0;
  for (const b of zs)
    for (const a of xs)
      if (free(a, b, w, d) && (!extra || clear(taken, a, b, w + extra, d + extra))) {
        taken.push([a, b, w, d]);
        return [a, b];
      }
  return null;
}

// Each row has one to three pairs of chairs or a communal table. The dimensions
// of the furnishings never stretch. Turn a row across a narrow footprint or
// shorten it when its preferred span is interrupted by a sign or equipment.
export function terracePlan(B, free, taken) {
  const garden = B.roofKind === 'garden',
    area = openArea(B, taken),
    groups = [];
  const row = (kind, units, perimeter) => {
    for (let n = units; n > 0; n--) {
      const w = kind === 'sun' ? 1.35 * n + 0.67 : 1.6 + n * 0.87;
      const d = kind === 'sun' ? 1.87 : 1.83;
      for (const turn of B.d > B.w * 1.16 ? [1, 0] : [0, 1]) {
        const pos = reserve(B, free, taken, turn ? d : w, turn ? w : d, perimeter, true);
        if (!pos) continue;
        const [x, z] = pos;
        const yaw = turn ? ((x > 0 ? -1 : 1) * Math.PI) / 2 : z > 0 ? Math.PI : 0;
        groups.push({ kind, n, x, z, w, d, yaw });
        return n;
      }
    }
    return 0;
  };
  // Aim for distinct social areas rather than filling every last walking gap.
  let pairs = Math.min(18, Math.round(area / (garden ? 132 : 174)));
  let tables = Math.min(5, Math.floor((area + 96) / (garden ? 310 : 450)));
  if (area > 33 && !pairs) pairs = 1;
  while (pairs > 0) {
    const count = row('sun', pairs >= 6 ? 3 : pairs >= 3 ? 2 : 1, true);
    if (!count) break;
    pairs -= count;
    if (tables > 0 && row('dining', area > 660 ? 3 : 2, tables % 2 === 0)) tables--;
  }
  for (; tables > 0; tables--) if (!row('dining', 2, true)) break;
  return groups;
}

export function autoSolar(B) {
  // Stable under resizing; never turn the owner's empty roof or helipad into a solar roof.
  return (
    (B.roofKind || 'hvac') === 'hvac' && hsh(B.seed, 842) < (B.type === 'apartment' ? 0.42 : B.style === 'glass' ? 0.3 : 0.1)
  );
}

// The renderer and the walkable deck consume the same packing decisions.
// Plan in local metres only: never sample the renderer’s mutable RNG.
export function bankPad(B, free, taken, line = false, extra = false) {
  for (const s of [1, 0.78, 0.6, 0.42, 0.32]) {
    const w = Math.min(6, B.w * 0.385) * s,
      d = Math.min(3.5, B.d * 0.335) * s;
    if (w < 1.15 || d < 0.84 || (extra && s < 0.6)) continue;
    const pos = reserve(B, free, taken, w, d, line || (B.type === 'apartment' && B.roofKind !== 'solar'));
    if (!pos) continue;
    return { pos, w, d };
  }
  return null;
}

export function bankPads(B, free, taken, solar) {
  const dedicated = B.roofKind === 'solar' || B.roofKind === 'skylight';
  const area = openArea(B, taken);
  const limit = Math.max(1, Math.min(dedicated ? 12 : 3, Math.round(area / (dedicated ? (solar ? 175 : 330) : 650))));
  const banks = [];
  while (banks.length < limit) {
    const pad = bankPad(B, free, taken, limit > 1, banks.length > 0);
    if (!pad) break;
    banks.push(pad);
  }
  return banks;
}

export function patioPads(B, free, taken) {
  let lounge = null;
  const garden = B.roofKind === 'garden';
  if (B.w >= 10 && B.d >= 8 && (garden || openArea(B, taken) >= 175 || hsh(B.seed, 953) >= .38)) {
    const w = garden ? 4.4 : 3.75, d = garden ? 3.25 : 2.74;
    const pos = reserve(B, free, taken, w, d, true, true);
    if (pos) lounge = { pos, w, d, yaw: pos[1] > 0 ? Math.PI : 0, flip: hsh(B.seed, 922) < .5 };
  }
  return { lounge, rows: terracePlan(B, free, taken) };
}

export function gardenPads(B, free, taken) {
  const area = openArea(B, taken), patio = patioPads(B, free, taken);
  const trees = [], beds = [];
  const count = Math.min(8, Math.max(1, Math.round(area / 209)));
  for (let k = 0; k < count; k++) {
    const pos = reserve(B, free, taken, 1.05, 1.05, true, true);
    if (!pos) break;
    trees.push({ pos, tree: k === 0 || count <= 3 });
  }
  const deep = B.d > B.w;
  const w = deep ? B.d : B.w,
    d = deep ? B.w : B.d;
  for (const sign of [-1, 1]) {
    const z = sign * (d / 2 - 1.45);
    for (let x = -w / 2 + 3.2; x < w / 2 - 3.15; x += 4.55) {
      const rect = deep ? [z, x, 0.48, 1.95] : [x, z, 1.95, 0.48];
      if (!free(...rect)) continue;
      taken.push(rect);
      beds.push(rect);
    }
  }
  return { patio, trees, beds };
}

export function layoutRoof(B) {
  const kind = B.roofKind || 'hvac', { boards, taken, margin, free, core } = roofSpace(B);
  const out = { kind, boards, core, margin, banks: [], cooling: [], vents: [], trees: [], beds: [] };
  const island = r => {
    const a = B.w / 2 - r - margin, b = B.d / 2 - r - margin;
    for (const x of [0, a, -a]) for (const z of [0, b, -b]) {
      if (free(x, z, r, r)) { taken.push([x, z, r, r]); return [x, z]; }
    }
    return null;
  };
  // Sign frames and the shaft are solid. The clearance in front of the
  // lift is reserved for people, not a collision box.
  out.solid = taken.slice(0, boards.length + (core ? 1 : 0));
  const service = taken.length;
  if (kind === 'helipad') {
    for (let r = Math.min(6.5, Math.min(B.w, B.d) / 2 - 1.2); r >= 1.35; r -= .25) {
      const pos = island(r);
      if (pos) { out.pad = { pos, r }; break; }
    }
    return out;
  }
  if (kind === 'hvac') {
    const area = openArea(B, taken);
    out.solar = autoSolar(B);
    if (out.solar) out.banks = bankPads(B, free, taken, true);
    let wanted = Math.max(1, Math.min(12, Math.round(area / (B.type === 'apartment' ? 215 : 155))));
    while (wanted > 0) {
      let n = Math.min(4, wanted), rack;
      while (n && !(rack = reserve(B, free, taken, n * 1.13, .72, true))) n--;
      if (!n) break;
      wanted -= n;
      for (let k = 0; k < n; k++) out.cooling.push([rack[0] + (2 * k + 1 - n) * 1.13, rack[1]]);
    }
    out.solid.push(...taken.slice(service));
    if (B.type === 'apartment') out.patio = patioPads(B, free, taken);
    if (!out.patio?.lounge && !out.patio?.rows.length && !out.banks.length && area > 190) {
      for (let i = 0; i < Math.min(6, Math.ceil(area / 440)); i++) {
        const pos = reserve(B, free, taken, 2.6, 1.07, false, true);
        if (!pos) break;
        out.vents.push(pos);
        out.solid.push(taken.at(-1));
      }
    }
  } else if (kind === 'solar' || kind === 'skylight') {
    out.solar = kind === 'solar';
    out.banks = bankPads(B, free, taken, out.solar);
    out.solid.push(...taken.slice(service));
  } else if (kind === 'water_tower') {
    out.tower = island(1.7);
    if (out.tower) {
      out.pump = reserve(B, free, taken, .95, .6, true);
      out.solid.push(...taken.slice(service));
      if (B.type === 'apartment') out.patio = patioPads(B, free, taken);
    }
  } else if (kind === 'garden') {
    Object.assign(out, gardenPads(B, free, taken));
    for (const { pos } of out.trees) out.solid.push([...pos, 1.05, 1.05]);
    out.solid.push(...out.beds);
  }
  return out;
}
