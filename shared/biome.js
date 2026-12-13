// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Biomes of the island (WP4.2, WP4.17): what grows at a point and its ground colour, from the shared deterministic
// generator — the terrain worker paints the ground and places the scatter with it, the server's wildlife finds its
// habitats with it (server/world/wildlife.js), so both agree on where the meadows, fields and woods are. Farmland is
// laid out field by field (shared/farms.js).
import { noise2, fbm, SNOW_LINE, lakeShore } from './terrain.js';
export { SNOW_LINE };
import { editWeight } from './terrain-edits.js';
import { toFarm, fromFarm, fieldOf, fieldRect, fieldPlace, CROP } from './farms.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Biome palette (sRGB components 0..1). 2026-10-03: "smooth ... cozy, a bit cartoon but semi-realistic" — fresh,
// warm, clean colours (lush greens, warm cream sand, clear turquoise shallows, soft greys), the ground's variety drawn
// per pixel by the ground shader (render/ground-detail.js), never as speckle baked into the mesh's corners.
export const C = {
  deep: [0.1, 0.3, 0.38], shelf: [0.8, 0.76, 0.6], sand: [0.93, 0.84, 0.64], dune: [0.96, 0.89, 0.7],
  meadow: [0.42, 0.63, 0.24], meadowDry: [0.6, 0.66, 0.3], forest: [0.22, 0.4, 0.15], conifer: [0.17, 0.33, 0.15],
  rock: [0.55, 0.55, 0.53], scree: [0.66, 0.65, 0.61], snow: [0.95, 0.96, 0.99], wet: [0.4, 0.48, 0.3],
  wheat: [0.9, 0.76, 0.38], crop: [0.46, 0.63, 0.24], soil: [0.52, 0.39, 0.27], lawn: [0.47, 0.68, 0.3], stone: [0.66, 0.64, 0.6],
};
/** Each crop as seen from afar (sRGB), by shared/farms.js CROPS order; the ground shader draws its rows over it. */
export const CROP_COL = [
  [0.34, 0.55, 0.2], [0.4, 0.56, 0.27], [0.5, 0.67, 0.27], [0.91, 0.76, 0.38], [0.84, 0.8, 0.48], [0.87, 0.79, 0.53],
  [0.52, 0.68, 0.28], [0.84, 0.72, 0.22], [0.6, 0.52, 0.76], [0.8, 0.46, 0.46], [0.53, 0.39, 0.27],
];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Whether a field is farmed: its middle on gentle, drier land of a farm cluster, between ~0.5 and 2 km from the city.
// Decided once per field (on the natural ground, so roads and buildings never flip it) and remembered per island.
const FARMED = new WeakMap();
const FARM_D0 = 520, FARM_D1 = 2000;
export function farmed(island, row, fx) {
  let M = FARMED.get(island); if (!M) FARMED.set(island, M = new Map());
  const key = row * 1048576 + fx;
  let v = M.get(key); if (v !== undefined) return v;
  const R = fieldRect(row, fx), [x, z] = fromFarm((R.u0 + R.u1) / 2, (R.v0 + R.v1) / 2);
  v = false;
  const d = island.cityDist(x, z);
  if (d > FARM_D0 && d < FARM_D1 && fbm(x * 0.0016 + 40, z * 0.0016 - 12, 777, 3) < 0.1 && fbm(x * 0.0011 - 30, z * 0.0011 + 70, 4321, 3) > 0.08) {
    const e = 8, h = island.baseHeight(x, z), gx = (island.baseHeight(x + e, z) - island.baseHeight(x - e, z)) / (2 * e), gz = (island.baseHeight(x, z + e) - island.baseHeight(x, z - e)) / (2 * e);
    v = h > island.p.seaLevel + 2.5 && 1 - 1 / Math.sqrt(1 + gx * gx + gz * gz) < 0.08;
  }
  if (M.size > 50000) M.clear();
  M.set(key, v);
  return v;
}
/** The farmed field at (x, z) with where the point is in it (shared/farms.js fieldPlace), or null. */
export function farmAt(island, x, z) {
  const d = island.cityDist(x, z);
  if (d < FARM_D0 - 120 || d > FARM_D1 + 120) return null;
  const [u, v] = toFarm(x, z), f = fieldOf(u, v);
  if (!farmed(island, f.row, f.fx)) return null;
  return { ...f, u, v, place: fieldPlace(f, u) };
}

// A field's far corner can move with its middle (half 110 × 56 m, warped, plus the 8 m
// slope sample). Invalidate that whole neighbourhood on either side of an edit/undo.
export const ECO_MARGIN = 96;
export const BANK_REACH = 24;
export const snowLineAt = (x, z) => SNOW_LINE + noise2(x * 0.004, z * 0.004, 5) * 40;

// Don't scan all lakes, tarns, plunge pools and edited ponds for EVERY texel. Immutable
// per island; rebuilding on undo also discards the old influence. The farthest bay reaches
// 1.145 r (lakeShore); its basin ends at 1.2 times that. No trigonometry outside that cell.
const BODIES = new WeakMap(), CELL = 128;
const address = (i, j) => i * 65536 + j;
function bodiesNear(lakes, x, z) {
  let grid = BODIES.get(lakes);
  if (!grid) {
    BODIES.set(lakes, grid = new Map());
    for (const k of lakes) {
      const reach = k.r * (k.pond ? 1.2 : 1.38) + BANK_REACH;
      for (let i = Math.floor((k.x - reach) / CELL); i <= Math.floor((k.x + reach) / CELL); i++)
        for (let j = Math.floor((k.z - reach) / CELL); j <= Math.floor((k.z + reach) / CELL); j++) {
          const a = address(i, j);
          (grid.get(a) || grid.set(a, []).get(a)).push(k);
        }
    }
  }
  return grid.get(address(Math.floor(x / CELL), Math.floor(z / CELL)));
}

/** Biome on the actual, edited surface. 'wet' marks gravel, 'bank' extends farther up
 *  gentle banks, 'moisture' includes local rain and drainage. All three are 0..1.
 *  Cover, ice and shore are decisions, not shader guesses: map, trees, animals and
 *  residents see the same result. No iterative growth or dependence on tile order. */
export function biome(island, x, z, h, ny) {
  const P = island.p, sea = P.seaLevel, slope = 1 - ny;
  if (h < sea) {
    const t = clamp((sea - h) / 14, 0, 1);
    return { col: mix3(C.shelf, C.deep, t), kind: 'water', farm: 0, rock: 0, snow: 0, forest: 0, sand: 1, wet: 0, bank: 0, moisture: 1 };
  }
  const rv = island.riverAt(x, z), edge = rv ? rv.d - rv.width / 2 : Infinity;
  let wet = 0, bank = 0, shore = false, ice = false;
  if (rv) {
    // A cliff over the stream does not get a strip of wet grass along its summit.
    const fed = 1 - sstep(1, 5, h - rv.level);
    wet = (1 - sstep(1.5, 7, edge)) * fed;
    bank = (1 - sstep(3, 16, edge)) * fed;
    shore = (edge < 1.5 && h < rv.level + 1.2) || (edge < 4 && h < rv.level + 0.25);
  }
  const bodies = bodiesNear(island.lakes, x, z);
  if (bodies) for (const k of bodies) {
    const rise = h - k.level;
    if (rise > 6) continue;
    const dx = x - k.x, dz = z - k.z, r = k.r * lakeShore(k, Math.atan2(dz, dx)), d = Math.sqrt(dx * dx + dz * dz);
    if (k.frozen) {
      if (d < r * 1.2 && rise < 0.02) ice = true;
      continue;
    }
    const gap = d - r * 1.2, fed = 1 - sstep(1, 6, rise);
    if (gap < 1.5 && rise < 1.2) shore = true;
    wet = Math.max(wet, (1 - sstep(0, 5, gap)) * fed);
    bank = Math.max(bank, (1 - sstep(0, BANK_REACH, gap)) * fed);
  }
  if (ice) return { col: C.snow, kind: 'snow', ice: true, farm: 0, rock: 0, snow: 1, forest: 0, sand: 0, wet: 0, bank: 0, moisture: 0 };
  if (shore) return { col: rv ? mix3(C.wet, C.scree, 0.35 + 0.3 * clamp(rv.slope * 3, 0, 1)) : C.wet,
    kind: 'shore', farm: 0, rock: 0, snow: 0, forest: 0, sand: 0, wet: 1, bank: 1, moisture: 1 };

  // A low floodplain stays green even in a dry district. Thin, sloping soil drains
  // faster. Digging a pond or lifting the ground away from it changes both.
  const rain = fbm(x * 0.0016 + 40, z * 0.0016 - 12, 777, 3);
  const moist = rain + bank * 0.24 - sstep(0.04, 0.3, slope) * 0.2;
  const moisture = clamp(0.5 + moist * 1.3 + bank * 0.13, 0, 1);
  let cover = island.edits?.cover(x, z) ?? null;
  const d = island.cityDist(x, z);
  let sandT = 0;
  if (h < sea + 6 && slope < 0.3) {
    const hs = d < P.plainMargin + 60 ? Math.max(h, P.plainY) : h;
    // The coast generator describes the original land. High reclaimed interiors
    // can take root; their low, exposed rim stays sandy like the rest of the coast.
    let L = island.landness(x, z);
    if (L < 0.08 && island.edits) {
      const list = island.edits.at(x, z);
      if (list) for (const i of list) {
        const e = island.edits.list[i];
        if (e.kind === 'reclaim') L = Math.max(L, editWeight(e, x, z) * 0.1);
      }
    }
    sandT = 1 - sstep(0.035, 0.08, L) * sstep(sea + 1.2, sea + 3.5, hs);
    // With no city, keep the open plain grassy as it falls towards the coast.
    if (P.cityStreets === null) sandT *= sstep(P.plainMargin, P.plainMargin + 260, d);
    if (sandT > 0.5) {
      const sand = mix3(C.sand, C.dune, clamp(0.5 - moist, 0, 1));
      return { col: mix3(C.meadowDry, sand, sandT), kind: 'beach', farm: 0, rock: 0, snow: 0, forest: 0, sand: sandT, wet, bank, moisture, cover: cover === 'clear' ? cover : null };
    }
  }
  const snowLine = snowLineAt(x, z);
  const rockT = Math.max(sstep(0.36, 0.48, slope), sstep(snowLine - 90, snowLine - 30, h));
  const snowT = sstep(snowLine - 10, snowLine + 15, h) * (1 - sstep(0.5, 0.62, slope));
  if (snowT > 0.98) return { col: C.snow, under: C.rock, kind: 'snow', farm: 0, rock: rockT, snow: 1, forest: 0, sand: 0, wet: 0, bank, moisture };
  if (ny < 0.8 || rockT > 0.6 || d < P.plainMargin) cover = null;
  let base, kind = 'meadow', density = 0, forestT = 0;
  const meadowCol = mix3(C.meadow, C.meadowDry, clamp(0.45 - moist * 1.5, 0, 1));
  if (d < P.plainMargin + 30 && cover !== 'plant') {
    base = mix3(meadowCol, C.lawn, 0.35 * (1 - sstep(P.plainMargin - 80, P.plainMargin + 30, d))); kind = 'lawn';
  } else {
    const F = slope < 0.14 && rockT < 0.6 && cover !== 'plant' && sandT < 0.02 ? farmAt(island, x, z) : null;
    if (F) {
      const pl = F.place;
      const field = { col: meadowCol, kind: 'field', farm: 1, rock: 0, snow: 0, forest: 0, sand: 0, wet, bank, moisture, cover };
      if (pl.on && pl.kind === 0) { field.kind = 'hedge'; field.col = C.forest; }
      else if (!pl.inCrop) { if (pl.on && pl.kind === 2) field.col = mix3(meadowCol, C.stone, 0.6); }
      else {
        field.crop = F.crop; field.col = CROP_COL[F.crop];
        if (F.crop !== CROP.hay && F.crop !== CROP.stubble) field.kind = 'crop';
      }
      return field;
    }
    // Woodland tools change the actual biome, not just which trees are drawn.
    // Clearing opens a meadow; undo reveals the original canopy without mutating
    // the generator. Respect a hard beach, rock, stream, tarn or snow boundary.
    const forest = moist + noise2(x * 0.006, z * 0.006, 33) * 0.25;
    forestT = cover === 'plant' ? 1 : cover === 'clear' || h <= 3 || ny < 0.8 ? 0 : sstep(0.06, 0.2, forest);
    const trees = h > 160 ? mix3(C.forest, C.conifer, sstep(160, 280, h)) : C.forest;
    base = mix3(meadowCol, trees, forestT);
    if (forestT > 0.5) {
      kind = h > 200 ? 'conifer' : 'forest';
      density = cover === 'plant' ? 0.8 + moisture * 0.2 : sstep(0.12, 0.35, forest);
    }
  }
  if (sandT > 0.02) base = mix3(base, C.sand, sandT);
  let col = mix3(base, C.rock, rockT);
  col = mix3(col, C.snow, snowT);
  if (rockT > 0.6) kind = 'rock';
  if (snowT > 0.5) kind = 'snow';
  // Shade retains a little more surface moisture, including at the woodland
  // edge. Apply it once, after deciding cover, to avoid self-seeding feedback.
  const forest = forestT * (1 - rockT);
  return { col, under: base, kind, density, farm: 0, rock: rockT, snow: snowT, forest, sand: sandT, wet, bank,
    moisture: moisture + (1 - moisture) * forest * 0.16, cover };
}

/** Point query for the editor, inhabitants and shared herds. Not a second terrain
 *  generator: use the same height, two-metre slope sample and surface decision. */
export function habitatAt(island, x, z, h = island.height(x, z)) {
  const hx = island.height(x + 2, z) - h, hz = island.height(x, z + 2) - h;
  const ny = 1 / Math.sqrt(1 + (hx * hx + hz * hz) / 4);
  const b = biome(island, x, z, h, ny), water = island.waterAt(x, z, h);
  const footing = water ? 'water' : b.ice ? 'ice' : ny < 0.8 ? 'steep' : b.kind === 'rock' ? 'rock'
    : b.kind === 'snow' ? 'snow' : b.wet > 0.5 ? 'soft' : b.forest > 0.65 ? 'brush' : 'firm';
  const habitat = water || b.ice || ny < 0.8 || b.kind === 'crop' || b.kind === 'hedge' ? null
    : b.kind === 'conifer' ? 'forest' : b.kind === 'lawn' ? 'meadow' : b.kind;
  return { h, ny, biome: b, water, habitat, footing };
}
