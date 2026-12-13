// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One shared, linear-colour cutout map. The narrow vertical strip wraps around
// the trunk; the other four strips each run from the heel to the tip of a frond.
import { foliageTexture } from './branch-canopy.js';

export const SIZE = 768, RIB = 138, LENGTH = 618, TILE = 192, SPAN = 174;
export const BARK_X = 8, BARK_Y = 52, AROUND = 112, HEIGHT = 706;

function bark(data, random) {
  // Solid texels for petioles / fruit in the same gutter as Branches.wood().
  for (let y = 0; y < 46; y++) data.fill(255, y * SIZE * 4, (y * SIZE + 128) * 4);
  // Uneven horizontal leaf scars with a dark groove and bleached lower lip.
  // Periodic offsets keep the join on the back of the trunk invisible.
  const fibers = Array.from({ length: AROUND }, () => random() - 0.5);
  for (let y = 46; y < SIZE; y++) {
    const h = (y - BARK_Y) / HEIGHT;
    for (let x = 0; x < 128; x++) {
      const i = (x - BARK_X + AROUND) % AROUND, a = i * Math.PI * 2 / AROUND;
      const band = h * 37 + 0.26 * Math.sin(29 * h) + 0.1 * Math.sin(2 * a + 25 * h)
        + 0.041 * Math.sin(a * 7 - 19 * h) + 0.052 * fibers[i] + 0.06 * random();
      const t = band - Math.floor(band);
      const crack = t < 0.1 ? -72 : t < 0.19 ? 39 : t > 0.89 ? -18 : 0;
      const weave = 14 * Math.sin(4 * a + h * 16) + 16 * Math.sin(a * 2 - h * 19);
      const value = 176 + crack + weave + 51 * fibers[i] + 56 * (random() - 0.5);
      const k = (y * SIZE + x) * 4;
      data[k] = Math.min(255, value + 8);
      data[k + 1] = Math.min(255, value);
      data[k + 2] = Math.min(255, value - 9);
      data[k + 3] = 255;
    }
  }
}

function comb(data, tile, random) {
  const base = tile * TILE + 8;
  const paint = (x, y, r, g, b) => {
    const i = ((base + y) * SIZE + RIB + x) * 4;
    data[i] = Math.min(255, r); data[i + 1] = Math.min(255, g);
    data[i + 2] = Math.min(255, b); data[i + 3] = 255;
  };
  // Each leaflet follows its own swept curve. Adjacent tips travel in small
  // groups, with long tapered splits and occasional wind damage on old leaves.
  const torn = tile === 3;
  const n = [83, 89, 77, 71][tile], step = LENGTH * 0.88 / n;
  let drift = 0;
  for (let j = 0; j < n; j++) {
    if (j % 5 === 0) drift = random() * 26 - 13;
    if (random() < (torn ? 0.13 : 0.018)) continue;
    const root = 0.094 * LENGTH + step * (j + 0.32 * random());
    const t = j / n, sweep = Math.min(LENGTH - root - 3, 39 + 31 * t + drift + 14 * random());
    const bend = (random() - 0.39) * 31, split = random() < 0.36 ? 0.44 + 0.43 * random() : 1;
    const cut = random() < (torn ? 0.45 : 0.09) ? 0.24 + random() * 0.58 : 1;
    const height = SPAN * (0.72 + 0.27 * random()) * (0.21 + 0.79 * Math.min(1, t * 11));
    const width = step * (0.41 + random() * 0.19);
    const light = 145 + 72 * random(), amber = torn ? 0.25 + random() * 0.4 : 0.045 * random();
    for (let y = 0; y < height * cut; y++) {
      const v = y / height;
      const mid = root + v * (sweep + bend * (1 - v));
      const w = width * (1 - 0.23 * v - 0.77 * v ** 3);
      for (let x = Math.ceil(mid - w); x <= mid + w; x++) {
        const u = (x - mid) / w;
        if (v > split && Math.abs(u) < (v - split) * 1.2) continue;
        const shade = light * (0.89 + 0.2 * v + (u > 0 ? 0.07 : -0.095) + (Math.abs(u) < 0.15 ? 0.14 : 0));
        const dry = amber + Math.max(0, v - 0.83);
        paint(x, y, shade * (1 + 0.7 * dry), shade * (1 - 0.39 * dry), shade * (1 - 0.63 * dry));
      }
    }
  }
  // Opaque centreline extends into the solid petiole, even between the splits.
  for (let x = -6; x <= LENGTH + 4; x++) {
    for (let y = -7; y <= 3; y++) paint(x, y, y < 2 ? 255 : 138, y < 2 ? 227 : 152, 77);
  }
}

let atlas;
export function palmMap() {
  if (!atlas) {
    let state = 829;
    const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
    const data = new Uint8Array(SIZE * SIZE * 4);
    // Bilinear samples at the fine splits must not pick up black RGB from
    // an empty texel before the first coverage-filtered level.
    for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 156;
    bark(data, random);
    for (let i = 0; i < 4; i++) comb(data, i, random);
    atlas = foliageTexture(data, SIZE, 'coconut-palm');
  }
  return atlas;
}
