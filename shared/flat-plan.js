// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Apartment Unit Configurator's plan (2026-11-30, the product owner: "an Apartment Unit Configurator ... lay out flats
// based on layouts that fit, taking into consideration hallways because all flats need to be accessible ... say I want 6
// flats, and see ... the floor plan ... before applying"; "hallways to have size settings so that there's a minimum size";
// "# of flats self adjust based on the available space and minimum flat unit size"; then: "this floor plan can easily fit
// way more if divided and adding more halls ... either side is empty ... at least 3 distinct floor layout options ... a
// hallway between rows, or 1 long hallway and units on either side ... configurations that can maximize space"). One plan
// for the page's preview (ui/floor-settings.js, render/flat-preview.js) and the server's floor (server/world/layouts.js
// plannedFlats), so what is previewed is what is built.
//
// A floor's flats stand in rows off hallways that reach the elevator, in one of these layouts (FLAT_LAYOUTS):
//   - side: one row of flats off a hallway along the elevator's wall;
//   - center: two rows off one long hallway down the middle — an apartment building's elevator stands at its end; one
//     against the back wall (an office tower's, a shop's) opens on a lobby to it, and the back row takes the room on
//     either side of the lobby;
//   - spine: a hallway from an elevator against the back wall straight to the front wall, a column of flats on each side
//     with their windows on the side walls.
// Every flat's door is on a hallway and every flat has windows; a flat is at least FLAT_MIN_W wide and FLAT_MIN_D deep
// (its bed, kitchen and bathroom fit: layouts.js apartmentUnit makes sure of it). A row's flats share its length evenly
// and the flats are shared out between the rows so they come out as wide as they can; a flat's kind follows its width
// (and depth): a studio, a one- or a two-bedroom flat. Nothing of the floor is left over: what is not a flat is hallway.
import { WALL_T } from './constants.js';
import { CATALOG } from './catalog.js';

export const FLAT_MIN_W = 5.0;        // m wall to wall: the smallest flat (a studio)
export const FLAT_MIN_D = 6.5;        // m from the hallway wall to the windows: shallower, a flat's bed, bathroom and kitchen don't always fit (measured: tests/unit/flat-plan.test.mjs)
export const HALL_MIN = 1.5;          // m: the narrowest hallway
export const HALL_DEFAULT_2 = 2.9;    // m: an apartment building's usual hallway (two rows)
export const UNIT_W = Object.freeze({ studio: 6.2, one: 8.4, two: 10.8 });   // wall to wall, when the floor lays its flats out by itself
const IW = 0.06;                      // an inner wall's half thickness (layouts.js)
const DOOR_CLEAR = 2.1;               // m in front of the elevator's doors that stays hallway
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
// hallway widths on a 0.1 m grid (the page's slider steps by 0.1 m): the narrowest rounded up, the widest down
const up1 = v => Math.ceil(r2(v) * 10 - 1e-6) / 10, down1 = v => Math.floor(r2(v) * 10 + 1e-6) / 10, near1 = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v * 10) / 10));

/** A flat's kind by its width and depth. */
export const unitKind = (w, ud) => (ud < 6.0 ? 'studio' : w >= 10 ? 'two' : w >= 7.4 ? 'one' : 'studio');
/** The flats along a row of length W: [{ kind, w }], fixed widths from the elevator end, the last one taking the rest. */
export function packUnits(W, kindAt, ud) {
  const out = [];
  let x = 0;
  for (let k = 0; k < 64; k++) {
    const rest = W - x, want = kindAt(k), w = UNIT_W[want];
    if (rest < FLAT_MIN_W) { if (out.length) { out[out.length - 1].w += rest; out[out.length - 1].kind = unitKind(out[out.length - 1].w, ud); } else out.push({ kind: 'studio', w: rest }); break; }
    if (rest - w < FLAT_MIN_W) { out.push({ kind: unitKind(rest, ud), w: rest, flex: true }); break; }
    out.push({ kind: unitKind(w, ud), w });
    x += w;
  }
  return out;
}
/** A row of a floor's plan ([{ k, w, s }]) fitted to a row of length W: every flat keeps its width but the last, which
 *  takes what is left (and goes into the one before it when too narrow). Kinds follow widths. */
export function fitRow(row, W, ud) {
  const out = row.map(u => ({ kind: u.k, w: u.w, s: u.s }));
  while (out.length > 1 && W - out.slice(0, -1).reduce((a, u) => a + u.w, 0) < FLAT_MIN_W) out.pop();
  if (!out.length) return [{ kind: 'studio', w: W, s: '0:0' }];
  out[out.length - 1].w = W - out.slice(0, -1).reduce((a, u) => a + u.w, 0);
  for (const u of out) u.kind = unitKind(u.w, ud);
  return out;
}

/** The elevator's footprint on a floor of B (its core, turned): { x0, z0, x1, z1 } in the building's own frame, or null. */
export function coreBox(B) {
  const c = B?.core;
  if (!c) return null;
  const rect = CATALOG[c.t]?.rect || [-1.3, -1.25, 1.3, 1.25], r = c.r || 0, cs = Math.abs(Math.cos(r)), sn = Math.abs(Math.sin(r));
  const hw = (rect[2] - rect[0]) / 2, hd = (rect[3] - rect[1]) / 2, ex = hw * cs + hd * sn, ez = hw * sn + hd * cs;
  return { x0: c.x - ex, z0: c.z - ez, x1: c.x + ex, z1: c.z + ez };
}
/** Whether B's elevator stands as an apartment building's: at the west end of the middle, turned along the floor. */
export const middleCore = B => !!B?.core && Math.abs((B.core.r || 0) - Math.PI / 2) < 1e-6;

/** The layouts a floor's flats can take. */
export const FLAT_LAYOUTS = Object.freeze({
  center: { name: 'Center hallway', blurb: 'Two rows of flats off one long hallway down the middle' },
  spine: { name: 'Spine', blurb: 'A hallway from the lift straight to the front, a column of flats on each side' },
  side: { name: 'Side hallway', blurb: "One row of flats off a hallway along the lift's wall" },
});
const ORDER = ['center', 'spine', 'side'];
const LOBBY_PAD = 0.3;     // m on each side of the elevator, in the lobby from it to the middle hallway
const HALL_USUAL = 2.0;    // m: the hallway a floor gets unless one is chosen (an apartment building's middle one: HALL_DEFAULT_2)

/** Where B's elevator stands: 'west' (an apartment building's: the middle of the west wall, turned along the floor),
 *  'back' (against the back wall: an office tower's in the middle, a shop's in a corner) or null (no elevator). */
export function coreWall(B) {
  if (!B?.core) return null;
  if (middleCore(B)) return 'west';
  return Math.abs(B.core.r || 0) < 1e-6 ? 'back' : null;
}
const capOf = len => Math.max(0, Math.floor(len / FLAT_MIN_W + 1e-9));
/** The hallways and the rows of flats of layout `layout` on B's floor with a hallway `h` wide: { halls: [rects], rows:
 *  [{ group, x0, z0, x1, z1, door: the side the hallway is on ('-z' | '+z' | '-x' | '+x'), len: along the row }] }. */
function shape(B, fr, layout, h) {
  const { ix0, ix1, iz0, iz1, core } = fr, wall = coreWall(B), D = IW;
  const row = (group, x0, z0, x1, z1, door) => ({ group, x0: r3(x0), z0: r3(z0), x1: r3(x1), z1: r3(z1), door, len: r3(door === '-z' || door === '+z' ? x1 - x0 : z1 - z0) });
  const box = (x0, z0, x1, z1) => ({ x0: r3(x0), z0: r3(z0), x1: r3(x1), z1: r3(z1) });
  void D;
  if (layout === 'side') return { halls: [box(ix0, iz0, ix1, iz0 + h)], rows: [row('0', ix0, iz0 + h, ix1, iz1, '-z')] };
  if (layout === 'center') {
    const rows = [row('0', ix0, h / 2, ix1, iz1, '-z')], halls = [box(ix0, -h / 2, ix1, h / 2)];
    if (wall === 'west') rows.push(row('1', ix0, iz0, ix1, -h / 2, '+z'));
    else {
      // the lobby from the elevator to the hallway; the back row on either side of it (a piece too narrow for a flat: lobby)
      let lx0 = Math.max(ix0, core.x0 - LOBBY_PAD), lx1 = Math.min(ix1, core.x1 + LOBBY_PAD);
      if (lx0 - ix0 < FLAT_MIN_W) lx0 = ix0;
      if (ix1 - lx1 < FLAT_MIN_W) lx1 = ix1;
      halls.push(box(lx0, iz0, lx1, -h / 2));
      if (lx0 > ix0) rows.push(row('1', ix0, iz0, lx0, -h / 2, '+z'));
      if (lx1 < ix1) rows.push(row('1', lx1, iz0, ix1, -h / 2, '+z'));
    }
    return { halls, rows };
  }
  // spine: a lobby before the elevator (as wide as it, or as the hallway), the hallway from it to the front wall; each
  // side a column of flats, those beside the lobby opening on it (a piece too shallow for a flat: lobby)
  const cx = (core.x0 + core.x1) / 2, sx0 = cx - h / 2, sx1 = cx + h / 2, lz1 = spineLobby(fr);
  let lx0 = Math.min(sx0, core.x0 - LOBBY_PAD), lx1 = Math.max(sx1, core.x1 + LOBBY_PAD);
  if (lx0 - ix0 < FLAT_MIN_D + IW) lx0 = ix0;
  if (ix1 - lx1 < FLAT_MIN_D + IW) lx1 = ix1;
  const rows = [];
  if (lx0 > ix0) rows.push(row('w', ix0, iz0, lx0, lz1, '+x'));
  rows.push(row('w', ix0, lz1, sx0, iz1, '+x'));
  if (lx1 < ix1) rows.push(row('e', lx1, iz0, ix1, lz1, '-x'));
  rows.push(row('e', sx1, lz1, ix1, iz1, '-x'));
  return { halls: [box(lx0, iz0, lx1, lz1), box(sx0, lz1, sx1, iz1)], rows };
}
/** How far the spine's lobby reaches from the back wall: past the elevator's doors, and a flat's width at least (so the
 *  flats beside it are flats). */
const spineLobby = fr => r3(Math.max(fr.core.z1 + DOOR_CLEAR, fr.iz0 + FLAT_MIN_W));
/** Layout `layout` on B's floor: { layout, hallMin, hallMax, hallDefault, max, min } — or null where it doesn't fit. */
function optionOf(B, fr, layout) {
  const { ix0, ix1, iz0, iz1, depth, core } = fr, wall = coreWall(B);
  if (!wall || capOf(fr.length) < 1) return null;
  const deep = FLAT_MIN_D + IW;   // a row of flats from its hallway wall to the windows
  let hallMin, hallMax, usual;
  if (layout === 'side') {
    hallMin = Math.max(HALL_MIN, up1(wall === 'west' ? core.z1 + 0.15 - iz0 : core.z1 + DOOR_CLEAR - iz0));
    hallMax = down1(depth - deep);
    usual = wall === 'west' ? hallMin : Math.min(iz1 - 4.2, core.z1 + DOOR_CLEAR) - iz0;   // (a Residential floor laid out by itself: layouts.js)
  } else if (layout === 'center') {
    hallMin = Math.max(HALL_MIN, wall === 'west' ? up1(2 * (Math.max(Math.abs(core.z0), Math.abs(core.z1)) + 0.15)) : 0);
    hallMax = down1(depth - 2 * deep);
    usual = wall === 'west' ? HALL_DEFAULT_2 : HALL_USUAL;
  } else {
    if (wall !== 'back') return null;
    const cx = (core.x0 + core.x1) / 2;
    hallMin = HALL_MIN;
    hallMax = down1(2 * (Math.min(cx - ix0, ix1 - cx) - deep));
    usual = HALL_USUAL;
    if (iz1 - spineLobby(fr) < FLAT_MIN_W) return null;
  }
  if (!(hallMax >= hallMin)) return null;
  const hallDefault = near1(usual, hallMin, hallMax), g = shape(B, fr, layout, hallDefault);
  const caps = g.rows.map(r => capOf(r.len));
  if (caps.some(c => c < 1)) return null;
  if (layout === 'center' && g.rows.length < 2) return null;   // (the back all lobby: the side hallway is the same floor)
  return { layout, hallMin, hallMax, hallDefault, max: caps.reduce((a, c) => a + c, 0), min: g.rows.length };
}

/**
 * The ways a floor of B can hold flats: { ix0, ix1, iz0, iz1, length, depth, core, wall, options: { center?, spine?, side? },
 * best } — for each layout that fits: its hallway's narrowest, usual and widest width and the fewest and most flats; best:
 * the layout with the most flats. None fit: options {} (why: flatsWhy).
 */
export function flatFrame(B) {
  const ix0 = -B.w / 2 + WALL_T, ix1 = B.w / 2 - WALL_T, iz0 = -B.d / 2 + WALL_T, iz1 = B.d / 2 - WALL_T;
  const fr = { ix0, ix1, iz0, iz1, length: ix1 - ix0, depth: iz1 - iz0, core: coreBox(B), wall: coreWall(B), options: {}, best: null };
  if (fr.core) for (const k of ORDER) { const o = optionOf(B, fr, k); if (o) fr.options[k] = o; }
  for (const k of ORDER) if (fr.options[k] && (!fr.best || fr.options[k].max > fr.options[fr.best].max)) fr.best = k;
  return fr;
}
/** Why B's floors can't hold flats (none fit), or null. */
export function flatsWhy(B) {
  if (!B || B.gone || B.type === 'park') return 'No flats here';
  if (!B.core) return 'A building of one floor has no floors for flats';
  const fr = flatFrame(B);
  if (fr.best) return null;
  return fr.length < FLAT_MIN_W ? `Too narrow for a flat (${FLAT_MIN_W} m at least)` : `Too shallow for flats with a hallway (a flat is ${FLAT_MIN_D} m deep at least)`;
}
/** n flats shared out between rows of these lengths, one each at least: the next to the row whose flats are widest. */
function share(lens, n) {
  const caps = lens.map(capOf), k = lens.map(() => 1);
  for (let left = n - lens.length; left > 0; left--) {
    let best = -1, bw = -1;
    lens.forEach((len, i) => { if (k[i] < caps[i] && len / k[i] > bw + 1e-9) { bw = len / k[i]; best = i; } });
    if (best < 0) break;
    k[best]++;
  }
  return k;
}
/** The layout o asks for: o.layout, or (as asked before layouts) o.rows 1 or 2. */
const askedLayout = o => (o.layout ? String(o.layout) : Number(o.rows) === 1 ? 'side' : Number(o.rows) === 2 ? 'center' : null);

/**
 * A floor plan of flats for B: o { layout, hall (m), count } — each kept to what fits, the reason said (notes); no layout:
 * the one with the most flats; no count: the most. → { ok, why, layout, hall, count, max, min, hallMin, hallMax, depth (the
 * shallowest flat), halls: [rects], rows: [{ group, x0, z0, x1, z1, door, len, n }], core, flats: [{ s, group, k, row, x0,
 * z0, x1, z1, w (along its row), d (hallway to windows), kind, door }], notes, options }. Flats are listed row by row (the
 * front row first, west to east; a column from the back); seeds ("group:k") are what residents and flat records follow.
 */
export function planFlats(B, o = {}) {
  const why = flatsWhy(B);
  if (why) return { ok: false, why };
  const fr = flatFrame(B), notes = [];
  let layout = askedLayout(o);
  if (!fr.options[layout]) { if (layout) notes.push(`${FLAT_LAYOUTS[layout]?.name || 'That layout'} doesn't fit this floor`); layout = fr.best; }
  const opt = fr.options[layout];
  let hall = o.hall !== undefined && o.hall !== null && o.hall !== '' && Number.isFinite(Number(o.hall)) ? r2(Number(o.hall)) : opt.hallDefault;
  if (hall < opt.hallMin) { hall = opt.hallMin; notes.push(`The hallway is ${opt.hallMin} m wide at least`); }
  if (hall > opt.hallMax) { hall = opt.hallMax; notes.push(`The hallway is ${opt.hallMax} m wide at most here (a flat needs ${FLAT_MIN_D} m)`); }
  let count = o.count !== undefined && o.count !== null && o.count !== '' && Number.isInteger(Number(o.count)) ? Number(o.count) : opt.max;
  if (count > opt.max) { notes.push(`At most ${opt.max} flats fit (${FLAT_MIN_W} m wide each)`); count = opt.max; }
  if (count < opt.min) { notes.push(opt.min > 1 ? `This layout has ${opt.min} rows: a flat in each at least` : 'One flat at least'); count = opt.min; }
  const g = shape(B, fr, layout, hall), per = share(g.rows.map(r => r.len), count), flats = [], seen = {};
  g.rows.forEach((r, ri) => {
    r.n = per[ri];
    const along = r.door === '-z' || r.door === '+z', d = r3((along ? r.z1 - r.z0 : r.x1 - r.x0) - IW), step = r.len / r.n;
    for (let j = 0; j < r.n; j++) {
      const a0 = (along ? r.x0 : r.z0) + j * step, a1 = j === r.n - 1 ? (along ? r.x1 : r.z1) : a0 + step, k = seen[r.group] = (seen[r.group] ?? -1) + 1;
      const rect = along ? { x0: r3(a0), z0: r.z0, x1: r3(a1), z1: r.z1 } : { x0: r.x0, z0: r3(a0), x1: r.x1, z1: r3(a1) };
      flats.push({ s: `${r.group}:${k}`, group: r.group, k, row: ri, ...rect, w: r3(a1 - a0), d, kind: unitKind(a1 - a0, d), door: r.door });
    }
  });
  return { ok: true, layout, hall, count, max: opt.max, min: opt.min, hallMin: opt.hallMin, hallMax: opt.hallMax, depth: Math.min(...flats.map(u => u.d)), halls: g.halls, rows: g.rows, core: fr.core, flats, notes, options: fr.options };
}
/** The configuration floor f of B has now (its layout L): { layout, hall, count } — as chosen (B.flatCfg[f]) or read from
 *  its flats (a floor laid out by itself: an apartment building's middle hallway, or a hallway along a side). */
export function flatsNow(B, L, f = null) {
  const units = (L?.units || []).filter(Boolean);
  if (!units.length) return null;
  const cfg = f === null || f === undefined ? null : B.flatCfg?.[f];
  if (cfg?.layout) return { layout: cfg.layout, hall: cfg.hall, count: units.length };
  const fr = flatFrame(B), back = units.some(U => U.z0 + U.z1 < 0);
  if (back) return { layout: 'center', hall: cfg?.hall ?? r2(2 * Math.min(...units.filter(U => U.z0 + U.z1 > 0).map(U => U.z0))), count: units.length };
  return { layout: 'side', hall: cfg?.hall ?? r2(Math.min(...units.map(U => U.z0)) - fr.iz0), count: units.length };
}
