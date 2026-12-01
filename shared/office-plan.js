// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Office Configurator's plan (2026-11-30, the product owner: "floor configurator tools for office floors ... prebuilt
// auto adjustable floor layouts, i want 10 options, where some have individual offices, others cubicles, others similar
// to now where its like open concept workspaces ... make the layouts configurable and also allow for 'hallway' spaces to
// be adjustable too"; "the layouts must update if building foot print changes ... if the foot print is increased then
// more space is given and more desks are added for the work zones, or more items are added for recreation zones, or
// bigger or more offices are added for office zones"; "different zones ... meetings/conference room or table, a break
// room ... office spaces ... work zones so maybe cubicles or standing desks or just work desks ... recreation zones ...
// maybe also a gym as an optional recreational zone"). One plan for the page's preview (ui/floor-settings.js) and the
// server's floor (server/world/layouts.js plannedOffice), so what is previewed is what is built.
//
// A floor is planned in the elevator's frame (the elevator against the "back" wall; an apartment building's, at the
// middle of its west wall, is turned there), in one of two shapes:
//   - band: rooms along the back wall either side of a lobby before the elevator, a hallway in front of them, and the
//     rest of the floor open — its zones side by side (a work area, a games corner, a kitchen corner...);
//   - corridor: a hallway down the middle with rooms on both sides (offices on the windows).
// Zones (OFFICE_ZONES) are sized Off / S / M / L: their sizes are shares of the floor, so a bigger floor gets more desks,
// more or bigger offices, more games; a layout (OFFICE_LAYOUTS) sets the shape, where each zone goes and its sizes.
import { WALL_T } from './constants.js';
import { coreBox, coreWall } from './flat-plan.js';

export const OFFICE_ZONES = Object.freeze({
  work: { name: 'Work area', icon: '💻', color: '#4f9dff', short: 'Work' },
  offices: { name: 'Private offices', icon: '🚪', color: '#c77dff', short: 'Office' },
  meeting: { name: 'Meeting rooms', icon: '🤝', color: '#ffc53d', short: 'Meeting' },
  board: { name: 'Conference room', icon: '📊', color: '#ff8a4c', short: 'Conference' },
  break: { name: 'Break room', icon: '☕', color: '#3cc68a', short: 'Break room' },
  rec: { name: 'Recreation', icon: '🎮', color: '#ff5f8f', short: 'Games' },
  gym: { name: 'Gym', icon: '🏋️', color: '#2ec4d6', short: 'Gym' },
  phones: { name: 'Phone booths', icon: '☎️', color: '#a3c94a', short: 'Phones' },
  space: { name: 'Lounge', icon: '🛋️', color: '#b4bcc8', short: 'Lounge' },   // (a nook or an open space with seats)
});
/** What a room along the walls can be, and a zone of the open floor (the layout editor's choices). */
export const ROOM_KINDS = Object.freeze(['offices', 'meeting', 'board', 'break', 'rec', 'gym', 'phones', 'work', 'space']);
export const OPEN_KINDS = Object.freeze(['work', 'rec', 'break', 'gym', 'space']);
export const ZONE_ORDER = ['work', 'offices', 'meeting', 'board', 'break', 'rec', 'gym', 'phones'];
export const SIZES = Object.freeze(['Off', 'S', 'M', 'L']);
export const WORK_STYLES = Object.freeze({ desks: 'Desks', cubicles: 'Cubicles', standing: 'Standing desks', benches: 'Bench desks' });
export const OFFICE_SIZES = Object.freeze({ small: 'Small', large: 'Large' });
const WEIGHT = [0, 1, 2, 3.2];
/** A room's width (m along its wall): [preferred, least, most]; offices by their size. */
// A meeting room is a real one: its 8-seat meeting table, every seat reached (2026-11-30, the product owner: "the table
// thats placed on a meeting room is an actual large meeting table and therefore the meeting rooms needs a certain
// minimum amount of space"): MEETING_MIN wide and deep at least (measured: tests/unit/office-plan.test.mjs). The
// conference room's the same, two tables end to end where it is wide enough.
export const MEETING_MIN = Object.freeze({ w: 6.2, d: 4.6 });
const ROOM_W = { offices: { small: [3.4, 3.0, 4.4], large: [4.8, 4.0, 6.6] }, meeting: [6.8, MEETING_MIN.w, 8.6], board: [9.8, 7.2, 13], phones: [2.8, 2.6, 6.2],
  break: [6.6, 5.0, 11], gym: [7.6, 5.6, 15], rec: [7.6, 5.6, 15], work: [6.4, 4.6, 16] };
const MULTI = new Set(['offices', 'meeting', 'work']);   // zones of several rooms (more of them on a bigger floor); the rest one room
const OPEN_MIN = { work: 5.0, rec: 4.6, break: 4.2, gym: 4.8, space: 3 };   // m wide at least, open
/** How wide a room of kind k is at least / usually (offices by their size); open: a zone of the open floor. */
export function minWidth(k, office = 'small', open = false) {
  if (open) return OPEN_MIN[k] ?? 3;
  if (k === 'space') return 2.6;
  return (k === 'offices' ? ROOM_W.offices[office] || ROOM_W.offices.small : ROOM_W[k])?.[1] ?? 3;
}
export function prefWidth(k, office = 'small', open = false) {
  if (open) return Math.max(OPEN_MIN[k] ?? 3, 6);
  if (k === 'space') return 4;
  return (k === 'offices' ? ROOM_W.offices[office] || ROOM_W.offices.small : ROOM_W[k])?.[0] ?? 4;
}
const ROOM_D_MIN = 3.4, OPEN_D_MIN = 3.6, HALL_MIN = 1.5, HALL_MAX = 4.0, LOBBY_PAD = 0.4, DOOR_CLEAR = 2.1;
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
const up1 = v => Math.ceil(r2(v) * 10 - 1e-6) / 10, down1 = v => Math.floor(r2(v) * 10 + 1e-6) / 10, near1 = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v * 10) / 10));

/**
 * The ten layouts: { name, blurb, shape: band | corridor, sizes: { zone: 0..3 }, place: { zone: 'back' | 'front' | 'open' },
 * style (the work area's), office (offices' size), order (the rooms along the walls, from the elevator out; the open
 * zones from west to east) }. A zone a layout leaves out (size 0) can be turned on: it goes where OFFICE_LAYOUTS' shape
 * puts it (placeOf).
 */
export const OFFICE_LAYOUTS = Object.freeze({
  open: { name: 'Open Plan', blurb: 'Desk clusters across the floor, meeting rooms and a kitchen along the back, a lounge corner',
    shape: 'band', sizes: { work: 3, meeting: 2, break: 2, phones: 1, rec: 1 }, place: { rec: 'open' }, style: 'desks', office: 'small' },
  cubicles: { name: 'Cubicle Farm', blurb: 'Rows of cubicles, meeting rooms, a few offices and a break room',
    shape: 'band', sizes: { work: 3, meeting: 2, offices: 1, break: 1, phones: 1 }, style: 'cubicles', office: 'small' },
  offices: { name: 'Private Offices', blurb: 'A hallway down the middle, private offices on both sides',
    shape: 'corridor', sizes: { offices: 3, meeting: 1, break: 1 }, place: { offices: 'both' }, style: 'desks', office: 'small' },
  executive: { name: 'Executive Suite', blurb: 'Large offices on the windows, a conference room and a break room at the back',
    shape: 'corridor', sizes: { offices: 3, board: 2, meeting: 1, break: 2 }, style: 'desks', office: 'large' },
  hybrid: { name: 'Hybrid', blurb: 'Private offices along the back, open desks in front',
    shape: 'band', sizes: { work: 2, offices: 3, meeting: 1, break: 1 }, style: 'desks', office: 'small' },
  agile: { name: 'Agile Teams', blurb: 'Standing desks, lots of meeting rooms and phone booths',
    shape: 'band', sizes: { work: 3, meeting: 3, phones: 2, break: 1, rec: 1 }, place: { rec: 'open' }, style: 'standing', office: 'small' },
  startup: { name: 'Startup Loft', blurb: 'Open desks with a big games area (ping-pong, foosball, arcade) and a kitchen',
    shape: 'band', sizes: { work: 2, rec: 3, break: 2, meeting: 1 }, place: { rec: 'open' }, style: 'desks', office: 'small' },
  wellness: { name: 'Wellness Office', blurb: 'A work area with a gym, a break room and a lounge',
    shape: 'band', sizes: { work: 2, gym: 3, break: 2, meeting: 1, rec: 1 }, place: { rec: 'open' }, style: 'desks', office: 'small' },
  conference: { name: 'Conference Center', blurb: 'Meeting rooms and a conference room, a few desks and a waiting lounge',
    shape: 'band', sizes: { meeting: 3, board: 2, break: 1, work: 1, rec: 1 }, place: { rec: 'open' }, style: 'benches', office: 'small' },
  cowork: { name: 'Co-working', blurb: 'Long bench desks, phone booths, a lounge and a café-style break room',
    shape: 'band', sizes: { work: 3, phones: 2, meeting: 2, break: 2, rec: 2 }, place: { rec: 'open', break: 'open' }, style: 'benches', office: 'small' },
});
export const LAYOUT_ORDER = ['open', 'cubicles', 'offices', 'executive', 'hybrid', 'agile', 'startup', 'wellness', 'conference', 'cowork'];
/** Where zone k goes in layout lay: 'back' | 'front' | 'both' | 'open'. */
export function placeOf(lay, k) {
  const L = OFFICE_LAYOUTS[lay], p = L.place?.[k];
  if (p) return p;
  if (L.shape === 'corridor') return k === 'offices' || k === 'work' ? 'front' : 'back';
  return k === 'work' || k === 'space' ? 'open' : 'back';
}

/** The office floor's frame: the elevator against its back wall. { wall, rot (0, or a quarter turn for an elevator on the
 *  west wall), length, depth, x0, x1, z0, z1, core (box) } — and toB(x, z): a point of the frame on B's own. */
export function officeFrame(B) {
  const wall = coreWall(B), cb = coreBox(B);
  const ix0 = -B.w / 2 + WALL_T, ix1 = B.w / 2 - WALL_T, iz0 = -B.d / 2 + WALL_T, iz1 = B.d / 2 - WALL_T;
  if (wall === 'west') {   // the west wall is the back: the frame's x along it (south to north), its z from it eastwards
    const fr = { wall, rot: 1, x0: -iz1, x1: -iz0, z0: ix0, z1: ix1, core: cb && { x0: -cb.z1, x1: -cb.z0, z0: cb.x0, z1: cb.x1 } };
    fr.toB = (x, z) => [z, -x];
    return { ...fr, length: fr.x1 - fr.x0, depth: fr.z1 - fr.z0 };
  }
  return { wall, rot: 0, x0: ix0, x1: ix1, z0: iz0, z1: iz1, core: cb, toB: (x, z) => [x, z], length: ix1 - ix0, depth: iz1 - iz0 };
}
const rectToB = (fr, r) => { const [ax, az] = fr.toB(r.x0, r.z0), [bx, bz] = fr.toB(r.x1, r.z1); return { ...r, x0: r3(Math.min(ax, bx)), z0: r3(Math.min(az, bz)), x1: r3(Math.max(ax, bx)), z1: r3(Math.max(az, bz)) }; };

/** Why B's floors can't be planned as offices, or null. */
export function officeWhy(B) {
  if (!B || B.gone || B.type === 'park') return 'No offices here';
  if (!B.core) return 'A building of one floor has no floors to plan';
  const fr = officeFrame(B);
  if (!fr.wall) return 'Its elevator stands where offices can\'t be planned round it';
  if (fr.length < 9 || fr.depth < ROOM_D_MIN + HALL_MIN + OPEN_D_MIN) return 'Too small a floor for an office plan (9 m long and 8.5 m deep at least)';
  return null;
}
/** The limits of layout lay on B's floor with zones sized `sizes` (its own, unless given): { hallMin, hallMax, hallDefault,
 *  depthMin, depthMax, depthDefault, tables } (room depth: how deep the rooms along the back wall are; in a corridor, the
 *  front rooms take the rest). With meeting rooms or a conference room, the rooms are deep enough for the meeting table
 *  where the floor allows it (tables: whether it does). */
export function officeLimits(B, lay, sizes = OFFICE_LAYOUTS[lay]?.sizes, shape = OFFICE_LAYOUTS[lay]?.shape) {
  const fr = officeFrame(B), L = { shape: shape || 'band' }, coreD = fr.core ? fr.core.z1 - fr.z0 : 2.5;
  const rooms = up1(Math.max(ROOM_D_MIN, coreD + 0.6)), meets = (sizes?.meeting || 0) > 0 || (sizes?.board || 0) > 0;
  const restMin = L.shape === 'corridor' ? ROOM_D_MIN : OPEN_D_MIN, tables = fr.depth - HALL_MIN - restMin >= MEETING_MIN.d - 1e-6;
  const depthMin = meets && tables ? Math.max(rooms, MEETING_MIN.d) : rooms;
  const rest = L.shape === 'corridor' ? ROOM_D_MIN : OPEN_D_MIN;
  const hallMin = HALL_MIN, hallMax = Math.max(hallMin, down1(Math.min(HALL_MAX, fr.depth - depthMin - rest)));
  const depthMax = Math.max(depthMin, down1(fr.depth - hallMin - rest));
  const depthWant = L.shape === 'corridor' ? (fr.depth - 1.8) / 2 : Math.min(5.2, Math.max(4.2, fr.depth * 0.3));
  return { hallMin, hallMax, hallDefault: near1(1.8, hallMin, hallMax), depthMin, depthMax, depthDefault: near1(depthWant, depthMin, depthMax), tables };
}

/** Rooms of the zones `zs` ([{ k, size }]) along segments `segs` ([{ a, b, dir }]: from a towards b) — sized by their
 *  shares of the length (as many of a zone's rooms as fit at its preferred width), each put in the segment with the most
 *  room left (a zone's rooms kept together where they fit); then each segment's rooms grow to fill it, a room of a zone of
 *  several grown past its widest split in two or more. A segment left without rooms is an open nook ('space').
 *  → { rooms: [{ k, a0, a1, seg }], nooks: [seg], dropped: { k: n } } */
function packRooms(zs, segs, office) {
  const W = k => (k === 'offices' ? ROOM_W.offices[office] : ROOM_W[k]);
  const total = segs.reduce((t, s) => t + Math.abs(s.b - s.a), 0), sum = zs.reduce((t, z) => t + WEIGHT[z.size], 0);
  const want = [];
  for (const z of zs) {
    const [pref, min, max] = W(z.k), len = total * WEIGHT[z.size] / (sum || 1);
    const n = MULTI.has(z.k) ? Math.max(1, Math.round(len / pref)) : 1;
    for (let i = 0; i < n; i++) want.push({ k: z.k, w: Math.min(max, Math.max(min, len / n)), min, max });
  }
  // more than fits at their narrowest: a zone of several gives up a room first (the largest), so every zone asked for keeps one
  while (want.reduce((t, r) => t + r.min, 0) > total + 1e-6) {
    const n = k => want.filter(r => r.k === k).length, many = [...new Set(want.map(r => r.k))].filter(k => n(k) > 1).sort((a, b) => n(b) - n(a))[0];
    if (!many) break;
    want.splice(want.findLastIndex(r => r.k === many), 1);
  }
  // into the segments at their narrowest; a zone left out altogether while another has several: that one gives up a room
  const pack = () => {
    const inSeg = segs.map(() => []), rest = segs.map(s => Math.abs(s.b - s.a)), dropped = {};
    let last = -1, lastK = null;
    // the zones of one room first (each where there is most room), then those of several (kept together where they fit)
    for (const r of [...want.filter(x => !MULTI.has(x.k)), ...want.filter(x => MULTI.has(x.k))]) {
      let si = -1;
      if (r.k === lastK && last >= 0 && rest[last] >= r.min - 1e-6) si = last;
      else rest.forEach((v, i) => { if (v >= r.min - 1e-6 && (si < 0 || v > rest[si] + 1e-6)) si = i; });
      if (si < 0) { dropped[r.k] = (dropped[r.k] || 0) + 1; continue; }
      inSeg[si].push(r); rest[si] -= r.min; last = si; lastK = r.k;   // (placed at its narrowest: the rest is shared out below)
    }
    return { inSeg, dropped };
  };
  let { inSeg, dropped } = pack();
  for (let guard = 0; guard < 40; guard++) {
    const placed = k => inSeg.flat().filter(r => r.k === k).length;
    const lost = Object.keys(dropped).some(k => !placed(k)), many = [...new Set(want.map(r => r.k))].filter(k => MULTI.has(k) && placed(k) > 1).sort((a, b) => placed(b) - placed(a))[0];
    if (!lost || !many) break;
    want.splice(want.findLastIndex(r => r.k === many), 1);
    ({ inSeg, dropped } = pack());
  }
  const rooms = [], nooks = [];
  segs.forEach((s, i) => {
    const len = Math.abs(s.b - s.a);
    if (!inSeg[i].length) { nooks.push(i); return; }
    // each its narrowest, and the room left by how much more each wanted
    const spare = Math.max(0, len - inSeg[i].reduce((t, r) => t + r.min, 0)), more = inSeg[i].reduce((t, r) => t + (r.w - r.min), 0);
    const rs = inSeg[i].flatMap(r => {
      const w = r.min + (more > 1e-6 ? spare * (r.w - r.min) / more : spare / inSeg[i].length), pref = W(r.k)[0];
      if (MULTI.has(r.k) && w > r.max) { const n = Math.max(2, Math.round(w / pref)); if (w / n >= r.min - 1e-6) return Array.from({ length: n }, () => ({ ...r, w: w / n })); }
      return [{ ...r, w }];
    });
    let pos = s.a;
    rs.forEach((r, j) => { const a1 = j === rs.length - 1 ? s.b : pos + s.dir * r.w; rooms.push({ k: r.k, a0: pos, a1, seg: i }); pos = a1; });
  });
  return { rooms, nooks, dropped };
}
/** The desks of a work area x0..x1 × z0..z1 (the frame's), by style: [{ t, x, z, r }] — on a grid kept clear of its
 *  edges with aisles between, so every desk is reached. (Desks face each other in pairs; cubicles back to back.) */
export function workDesks(style, x0, z0, x1, z1) {
  // (a way of 1.2 m at least down each side, so the aisles between the rows open on the hallway on any grid)
  const out = [], W = x1 - x0, D = z1 - z0, m = 1.2;
  if (style === 'cubicles') {   // a cubicle: 1.76 × 1.4 with its chair; pairs back to back, aisles 1.3 m
    const cw = 1.76, pairD = 2.8, aisle = 1.3, n = Math.floor((W - 2 * m + 0.01) / cw), rows = Math.floor((D - 2 * m + aisle) / (pairD + aisle));
    if (n < 1 || rows < 1) return out;
    const sx = x0 + (W - n * cw) / 2 + cw / 2, sz = z0 + (D - (rows * (pairD + aisle) - aisle)) / 2;
    for (let r = 0; r < rows; r++) { const zc = sz + r * (pairD + aisle) + pairD / 2; for (let i = 0; i < n; i++) { out.push({ t: 'cubicle', x: r3(sx + i * cw), z: r3(zc - 0.45), r: Math.PI }); out.push({ t: 'cubicle', x: r3(sx + i * cw), z: r3(zc + 0.45), r: 0 }); } }   // (back to back: 2.8 m a pair)
    return out;
  }
  const t = style === 'standing' ? 'standing_desk' : 'desk', dw = 1.4, half = t === 'desk' ? 0.37 : 0.37, pairD = t === 'desk' ? 2 * 1.29 : 2 * 0.74 + 0.8;
  const cols = style === 'benches' ? Math.max(2, Math.min(8, Math.floor((W - 2 * m + 0.01) / dw))) : W >= 12 ? 3 : 2;
  const pitch = cols * dw + 1.5, rowGap = 1.6;
  const n = style === 'benches' ? 1 : Math.floor((W - 2 * m + 1.5) / pitch), rows = Math.floor((D - 2 * m + rowGap) / (pairD + rowGap));
  if (n < 1 || rows < 1 || W - 2 * m < cols * dw - 0.01) return out;
  const used = style === 'benches' ? cols * dw : n * pitch - 1.5, sx = x0 + (W - used) / 2, sz = z0 + (D - (rows * (pairD + rowGap) - rowGap)) / 2;
  for (let r = 0; r < rows; r++) {
    const cz = sz + r * (pairD + rowGap) + pairD / 2;
    for (let c = 0; c < n; c++) for (let i = 0; i < cols; i++) {
      const x = sx + c * pitch + i * dw + dw / 2;
      out.push({ t, x: r3(x), z: r3(cz - half), r: Math.PI }); out.push({ t, x: r3(x), z: r3(cz + half), r: 0 });
    }
  }
  return out;
}

/** The configuration o asks for, kept to its kinds: { layout, hall, depth, sizes, style, office }. */
function asked(o) {
  if (o.layout === CUSTOM) {   // a layout of one's own: its rooms and zones as they are (the base: the layout it was made from)
    const base = OFFICE_LAYOUTS[o.base] ? o.base : 'open', L = OFFICE_LAYOUTS[base];
    return { layout: CUSTOM, base, hall: o.hall, depth: o.depth, sizes: {}, style: WORK_STYLES[o.style] ? o.style : L.style, office: OFFICE_SIZES[o.office] ? o.office : L.office, custom: cleanCustom(o.custom, L.shape) };
  }
  const layout = OFFICE_LAYOUTS[o.layout] ? o.layout : 'open', L = OFFICE_LAYOUTS[layout], sizes = {};
  for (const k of ZONE_ORDER) { const v = o.sizes?.[k]; sizes[k] = Number.isInteger(v) && v >= 0 && v <= 3 ? v : (L.sizes[k] || 0); }
  return { layout, hall: o.hall, depth: o.depth, sizes, style: WORK_STYLES[o.style] ? o.style : L.style, office: OFFICE_SIZES[o.office] ? o.office : L.office };
}
/** A custom layout as asked, kept to its kinds: { shape, west, east, front, open } — lists of { k, w } west to east (the
 *  rooms on either side of the lobby along the back wall; a corridor's rooms on the windows; the open floor's zones). */
export const CUSTOM = 'custom';
const SEGS = ['west', 'east', 'front', 'open'];
function cleanCustom(c, shape0) {
  const shape = c?.shape === 'corridor' || c?.shape === 'band' ? c.shape : shape0 || 'band', out = { shape };
  for (const seg of SEGS) {
    const kinds = seg === 'open' ? OPEN_KINDS : ROOM_KINDS;
    out[seg] = (Array.isArray(c?.[seg]) ? c[seg] : []).slice(0, 40).filter(x => x && kinds.includes(x.k) && Number.isFinite(Number(x.w)) && Number(x.w) > 0).map(x => ({ k: x.k, w: r3(Number(x.w)) }));
  }
  if (shape === 'corridor') out.open = []; else out.front = [];
  return out;
}
/** Widths for list (of { k, w }) along a stretch `len` long: each at least its least, as near the widths asked as that
 *  allows, filling it; those that don't fit at their least go, from the far end (farFirst: the list's start). */
function fitList(list, len, minOf, farFirst = false) {
  const items = list.map(x => ({ ...x, min: minOf(x.k) })), dropped = [];
  while (items.length && items.reduce((t, x) => t + x.min, 0) > len + 1e-6) dropped.push(farFirst ? items.shift() : items.pop());
  if (!items.length) return { items, dropped };
  let w = items.map(x => Math.max(x.min, x.w));
  for (let pass = 0; pass < 24; pass++) {
    const sum = w.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - len) < 1e-6) break;
    const free = w.map((v, i) => (sum > len ? v > items[i].min + 1e-9 : true));
    const pool = w.reduce((t, v, i) => t + (free[i] ? v : 0), 0), fixed = w.reduce((t, v, i) => t + (free[i] ? 0 : v), 0);
    if (pool <= 1e-9) break;
    const k = (len - fixed) / pool;
    w = w.map((v, i) => (free[i] ? Math.max(items[i].min, v * k) : v));
  }
  let a = 0;
  items.forEach((x, i) => { const v = i === items.length - 1 ? len - a : r3(w[i]); x.w = r3(v); a += v; });
  return { items: items.map(({ k, w: ww }) => ({ k, w: ww })), dropped };
}
/** The configuration a layout starts with (its own sizes, style, hallway and rooms' depth for B). */
export function officeDefaults(B, layout) {
  if (layout === CUSTOM) layout = 'open';
  const L = OFFICE_LAYOUTS[layout] || OFFICE_LAYOUTS.open, lim = officeLimits(B, layout in OFFICE_LAYOUTS ? layout : 'open', L.sizes);
  return { layout: layout in OFFICE_LAYOUTS ? layout : 'open', hall: lim.hallDefault, depth: lim.depthDefault, sizes: Object.fromEntries(ZONE_ORDER.map(k => [k, L.sizes[k] || 0])), style: L.style, office: L.office };
}

/**
 * An office floor plan for B: o { layout, hall, depth, sizes: { zone: 0..3 }, style, office } — each kept to what fits, the
 * reason said (notes). → { ok, why, cfg (as kept), shape, frame, halls: [rects], rooms: [{ k, x0, z0, x1, z1, door: the side
 * its hallway is on ('+z' | '-z'), side: which way from the elevator }], areas: [{ k, x0, z0, x1, z1 }], desks: [{ t, x, z, r }]
 * (the work areas'), counts: { desks, offices, meeting, board, ... }, notes } — rects in the frame's coordinates; view:
 * the same on B's own (halls, cells [{ k, x0, z0, x1, z1, label, sub }], marks: the desks, core) for the preview.
 */
export function planOffice(B, o = {}) {
  const why = officeWhy(B);
  if (why) return { ok: false, why };
  const cfg = asked(o), fr = officeFrame(B), notes = [], custom = cfg.layout === CUSTOM, C = cfg.custom;
  const L = custom ? { shape: C.shape } : OFFICE_LAYOUTS[cfg.layout];
  const meets = () => (custom ? [...C.west, ...C.east, ...C.front].some(x => x.k === 'meeting' || x.k === 'board') : cfg.sizes.meeting || cfg.sizes.board);
  const limSizes = () => (custom ? { meeting: meets() ? 1 : 0 } : cfg.sizes);
  if (!custom && !ZONE_ORDER.some(k => cfg.sizes[k] > 0)) { cfg.sizes.work = 2; notes.push('A floor has one zone at least: a work area'); }
  if (custom && !SEGS.some(sg => C[sg].length)) { if (C.shape === 'band') C.open = [{ k: 'work', w: 1 }]; else C.front = [{ k: 'work', w: 1 }]; notes.push('A floor has one zone at least: a work area'); }
  // meeting rooms need the room for their table: on a floor too shallow for it, none
  if (meets() && !officeLimits(B, custom ? cfg.base : cfg.layout, limSizes(), L.shape).tables) {
    if (custom) for (const sg of ['west', 'east', 'front']) C[sg] = C[sg].map(x => (x.k === 'meeting' || x.k === 'board' ? { ...x, k: 'offices' } : x));
    else { cfg.sizes.meeting = 0; cfg.sizes.board = 0; }
    notes.push(`Meeting rooms need rooms ${MEETING_MIN.d} m deep for their 8-seat table: this floor is too shallow`);
    if (!custom && !ZONE_ORDER.some(k => cfg.sizes[k] > 0)) cfg.sizes.work = 2;
  }
  const lim = officeLimits(B, custom ? cfg.base : cfg.layout, limSizes(), L.shape);
  const num = v => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v));
  cfg.hall = num(cfg.hall) ? r2(Number(cfg.hall)) : lim.hallDefault;
  cfg.depth = num(cfg.depth) ? r2(Number(cfg.depth)) : lim.depthDefault;
  if (cfg.hall < lim.hallMin) { cfg.hall = lim.hallMin; notes.push(`The hallway is ${lim.hallMin} m wide at least`); }
  if (cfg.hall > lim.hallMax) { cfg.hall = lim.hallMax; notes.push(`The hallway is ${lim.hallMax} m wide at most here`); }
  if (cfg.depth < lim.depthMin) { cfg.depth = lim.depthMin; notes.push(lim.depthMin === MEETING_MIN.d && meets() ? `With meeting rooms the rooms are ${MEETING_MIN.d} m deep at least (their 8-seat table)` : `The rooms are ${lim.depthMin} m deep at least`); }
  if (cfg.depth > lim.depthMax) { cfg.depth = lim.depthMax; notes.push(`The rooms are ${lim.depthMax} m deep at most here`); }
  const { x0, x1, z0, z1, core } = fr, H = cfg.hall, RD = cfg.depth, corridor = L.shape === 'corridor';
  const zb = z0 + RD, zh = zb + H;   // the back rooms' front, the hallway's front
  const halls = [], rooms = [], areas = [], counts = {};
  // the lobby before the elevator, through the back rooms to the hallway (a piece beside it too narrow for a room: lobby)
  let lx0 = Math.max(x0, core.x0 - LOBBY_PAD), lx1 = Math.min(x1, core.x1 + LOBBY_PAD);
  if (lx0 - x0 < 2.6) lx0 = x0;
  if (x1 - lx1 < 2.6) lx1 = x1;
  void DOOR_CLEAR;
  halls.push({ x0: lx0, z0, x1: lx1, z1: zb }, { x0, z0: zb, x1, z1: zh });
  const segs0 = { west: lx0 > x0 ? [x0, lx0] : null, east: lx1 < x1 ? [lx1, x1] : null, front: corridor ? [x0, x1] : null, open: !corridor && z1 - zh >= OPEN_D_MIN ? [x0, x1] : null };
  if (custom) {
    // a layout of one's own: its lists fitted to the floor as it is now (a resize stretches or squeezes them)
    const minOf = open => k => minWidth(k, cfg.office, open);
    if (!segs0.west && C.west.length) { C.east = [...C.west, ...C.east]; C.west = []; }
    if (!segs0.east && C.east.length) { C.west = [...C.west, ...C.east]; C.east = []; }
    const place = (sg, door, rz0, rz1, side) => {
      const r = segs0[sg];
      if (!r) { if (C[sg].length) notes.push(sg === 'open' ? 'No room for an open floor here: the rooms take it' : 'No room along that wall'); C[sg] = []; return; }
      const { items, dropped } = fitList(C[sg], r[1] - r[0], minOf(sg === 'open'), sg === 'west');
      for (const x of dropped) notes.push(`${OFFICE_ZONES[x.k]?.short || 'A room'} didn't fit: ${minWidth(x.k, cfg.office, sg === 'open')} m wide at least`);
      C[sg] = items;
      let a = r[0];
      // (a side left without rooms: a nook, a place to add one — empty: not one of its list)
      if (!items.length && sg !== 'open') areas.push({ k: 'space', x0: r3(r[0]), z0: r3(rz0), x1: r3(r[1]), z1: r3(rz1), nook: door, seg: sg, empty: true });
      for (const [i, x] of items.entries()) {
        const b = i === items.length - 1 ? r[1] : a + x.w, rect = { k: x.k, x0: r3(a), z0: r3(rz0), x1: r3(b), z1: r3(rz1), seg: sg, i };   // (the last to the end)
        if (sg === 'open') areas.push(rect); else rooms.push({ ...rect, door, side });
        a = b;
      }
    };
    place('west', '+z', z0, zb, -1); place('east', '+z', z0, zb, 1);
    if (corridor) place('front', '-z', zh, z1, 1); else place('open', null, zh, z1);
    if (!corridor && !segs0.open && z1 - zh > 0.3) areas.push({ k: 'space', x0, z0: zh, x1, z1 });
  }
  const zones = custom ? [] : ZONE_ORDER.filter(k => cfg.sizes[k] > 0).map(k => ({ k, size: cfg.sizes[k], place: placeOf(cfg.layout, k) }));
  const back = [], front = [], open = [];
  for (const z of zones) {
    if (z.place === 'open' && !corridor) open.push(z);
    else if (z.place === 'both' && corridor) { back.push({ ...z, size: Math.max(1, z.size - 1) }); front.push(z); }
    else if ((z.place === 'front' || z.place === 'both') && corridor) front.push(z);
    else if (z.place === 'open') front.push(z);   // (no open floor in a corridor: a room on the windows)
    else back.push(z);
  }
  // the back rooms: from the lobby out, west then east
  const segs = [];
  if (lx0 > x0) segs.push({ a: lx0, b: x0, dir: -1 });
  if (lx1 < x1) segs.push({ a: lx1, b: x1, dir: 1 });
  const putRooms = (zs, segsOf, rz0, rz1, door) => {
    if (!zs.length) return;
    if (!segsOf.length) { for (const z of zs) notes.push(`No room along the walls for ${OFFICE_ZONES[z.k].name.toLowerCase()}`); return; }
    const { rooms: rs, nooks, dropped } = packRooms(zs, segsOf, cfg.office);
    for (const r of rs) { const s = segsOf[r.seg]; rooms.push({ k: r.k, x0: r3(Math.min(r.a0, r.a1)), z0: r3(rz0), x1: r3(Math.max(r.a0, r.a1)), z1: r3(rz1), door, side: s.dir }); }
    for (const i of nooks) { const s = segsOf[i]; areas.push({ k: 'space', x0: r3(Math.min(s.a, s.b)), z0: r3(rz0), x1: r3(Math.max(s.a, s.b)), z1: r3(rz1), nook: door }); }
    for (const [k, n] of Object.entries(dropped)) notes.push(`${n} more of the ${OFFICE_ZONES[k].name.toLowerCase()} didn't fit along the walls`);
  };
  if (!custom) putRooms(back, segs, z0, zb, '+z');
  if (custom) { /* (laid out above) */ } else if (corridor) {
    putRooms(front, [{ a: x0, b: x1, dir: 1 }], zh, z1, '-z');
    if (!front.length && z1 - zh > 0.5) areas.push({ k: 'space', x0, z0: zh, x1, z1 });
  } else if (z1 - zh >= OPEN_D_MIN) {
    // the open floor: its zones side by side by their shares, the work area in the middle
    const list = open.length ? open : [{ k: 'space', size: 2 }];
    const ord = [...list.filter(z => z.k !== 'work' && list.indexOf(z) % 2 === 0), ...list.filter(z => z.k === 'work'), ...list.filter(z => z.k !== 'work' && list.indexOf(z) % 2 === 1)];
    const Wd = x1 - x0;
    // too many for the width: the smallest (never the work area) goes, its reason said
    while (ord.length > 1 && ord.reduce((t, z) => t + OPEN_MIN[z.k], 0) > Wd + 1e-6) {
      let i = -1; ord.forEach((z, j) => { if (z.k !== 'work' && (i < 0 || WEIGHT[z.size] < WEIGHT[ord[i].size])) i = j; });
      notes.push(`${OFFICE_ZONES[ord[i].k]?.name || 'A zone'} didn't fit on the open floor`); ord.splice(i, 1);
    }
    // each its least, and the rest by their shares
    const sum = ord.reduce((t, z) => t + WEIGHT[z.size], 0), spare = Math.max(0, Wd - ord.reduce((t, z) => t + OPEN_MIN[z.k], 0));
    const ws = ord.map(z => OPEN_MIN[z.k] + spare * WEIGHT[z.size] / sum), scale = Wd / ws.reduce((t, w) => t + w, 0);
    let a = x0;
    ord.forEach((z, i) => { const w = i === ord.length - 1 ? x1 - a : ws[i] * scale; areas.push({ k: z.k, x0: r3(a), z0: r3(zh), x1: r3(a + w), z1: r3(z1) }); a += w; });
  } else if (open.length) notes.push('No room for an open floor here: the rooms take it');
  if (!custom) tagSegs(rooms, areas, segs0, zh);
  // the work areas' desks (open, and a corridor's team rooms)
  const desks = [];
  for (const ar of areas) if (ar.k === 'work') desks.push(...workDesks(cfg.style, ar.x0, ar.z0 + 0.2, ar.x1, ar.z1));
  for (const rm of rooms) if (rm.k === 'work') desks.push(...workDesks(cfg.style === 'cubicles' ? 'cubicles' : 'desks', rm.x0 + 0.1, rm.z0 + (rm.door === '-z' ? 0.9 : 0.1), rm.x1 - 0.1, rm.z1 - (rm.door === '+z' ? 0.9 : 0.1)));
  counts.desks = desks.length;
  for (const k of ZONE_ORDER) if (k !== 'work') counts[k] = rooms.filter(r => r.k === k).length + areas.filter(r => r.k === k).length;
  if (corridor) counts.work = rooms.filter(r => r.k === 'work').length;
  // for the preview, on B's own: cells (rooms and areas) with their words, the desks as marks
  const cell = (r, room) => {
    const Z = OFFICE_ZONES[r.k], n = r.k === 'work' ? desks.filter(d => d.x >= r.x0 && d.x <= r.x1 && d.z >= r.z0 && d.z <= r.z1).length : 0;
    return { ...rectToB(fr, r), k: r.k, label: Z ? Z.short : 'Open space', sub: r.k === 'work' ? `${n} ${cfg.style === 'cubicles' ? 'cubicle' : 'desk'}${n === 1 ? '' : 's'}` : room ? `${r3(r.x1 - r.x0).toFixed(1)} × ${r3(r.z1 - r.z0).toFixed(1)}` : '' };
  };
  const view = {
    halls: halls.map(h => rectToB(fr, h)), core: coreBox(B),
    cells: [...rooms.map(r => cell(r, true)), ...areas.map(r => cell(r, false))],
    marks: desks.map(d => { const [x, z] = fr.toB(d.x, d.z), hw = d.t === 'cubicle' ? 0.85 : 0.7, hd = d.t === 'cubicle' ? 0.68 : 0.37; return fr.rot ? { x0: r3(x - hd), z0: r3(z - hw), x1: r3(x + hd), z1: r3(z + hw) } : { x0: r3(x - hw), z0: r3(z - hd), x1: r3(x + hw), z1: r3(z + hd) }; }),
  };
  return { ok: true, cfg, limits: lim, shape: L.shape, frame: fr, halls, rooms, areas, desks, counts, notes, view, segs: segs0, zb, zh };
}
/** The configuration floor f of B has now, if laid out in the Office Configurator (B.officeCfg[f]), else null. */
export const officeNow = (B, f) => (B?.officeCfg?.[f]?.layout ? structuredClone(B.officeCfg[f]) : null);
/** Whether two configurations lay a floor out the same. */
export function sameOffice(a, b) {
  if (!a || !b) return false;
  if (a.layout === CUSTOM || b.layout === CUSTOM) {
    const same = (x, y) => x.length === y.length && x.every((r, i) => r.k === y[i].k && Math.abs(r.w - y[i].w) < 0.021);
    return a.layout === b.layout && Math.abs(a.hall - b.hall) < 0.011 && Math.abs(a.depth - b.depth) < 0.011 && a.style === b.style && a.office === b.office
      && a.custom?.shape === b.custom?.shape && SEGS.every(sg => same(a.custom?.[sg] || [], b.custom?.[sg] || []));
  }
  return a.layout === b.layout && Math.abs(a.hall - b.hall) < 0.011 && Math.abs(a.depth - b.depth) < 0.011 && a.style === b.style && a.office === b.office && ZONE_ORDER.every(k => (a.sizes?.[k] || 0) === (b.sizes?.[k] || 0));
}

// ------------------------------------------------------------------------------------------------ the layout editor
// (2026-11-30, the product owner: "on the layout plan needs some tools to be able to move rooms around, change room type,
// and add rooms if layout actually fits, and resize rooms individually directly on the layout plan so its easy simple and
// powerful. and if a layout is modified it quickly creates a custom [layout] so that the default layouts can't be
// overwritten or modified")

/** Plan p as a layout of one's own (its rooms and zones as they stand): the configuration to edit. A layout of one's own
 *  stays one; any other becomes 'custom', made from it (base). */
export function toCustom(p) {
  const C = { shape: p.shape, west: [], east: [], front: [], open: [] };
  for (const r of [...p.rooms, ...p.areas]) if (r.seg && !r.empty) C[r.seg][r.i] = { k: r.k, w: r3(r.x1 - r.x0) };
  for (const sg of SEGS) C[sg] = C[sg].filter(Boolean);
  return { ...p.cfg, layout: CUSTOM, base: p.cfg.layout === CUSTOM ? p.cfg.base : p.cfg.layout, sizes: {}, custom: C };
}
/** Each of a layout's rooms and zones marked with its place in the lists a layout of one's own keeps (seg, i: west to
 *  east): the back rooms either side of the lobby (a nook there, a lounge), a corridor's rooms on the windows, the open
 *  floor's zones — what the editor picks up and toCustom keeps. */
function tagSegs(rooms, areas, segs, zh) {
  const lists = { west: [], east: [], front: [], open: [] };
  for (const r of rooms) lists[r.door === '-z' ? 'front' : r.side < 0 ? 'west' : 'east'].push(r);
  for (const a of areas) {
    if (a.nook) lists[a.nook === '-z' ? 'front' : segs.west && a.x1 <= segs.west[1] + 1e-6 ? 'west' : 'east'].push(a);
    else if (segs.open && a.z0 >= zh - 1e-6) lists.open.push(a);
  }
  for (const sg of SEGS) lists[sg].sort((a, b) => a.x0 - b.x0).forEach((r, i) => { r.seg = sg; r.i = i; });
}
const NAME = (k, open) => (open ? OPEN_NAME : ROOM_NAME)[k] || 'room', an = s => (/^[aeiou]/i.test(s) ? 'an' : 'a'), cap = s => s.replace(/^./, ch => ch.toUpperCase());
/** What a room along the walls and a zone of the open floor are called, one of each kind. */
const ROOM_NAME = { offices: 'private office', meeting: 'meeting room', board: 'conference room', break: 'break room', rec: 'games room', gym: 'gym', phones: 'phone booth room', work: 'team room', space: 'lounge' };
const OPEN_NAME = { work: 'work area', rec: 'games area', break: 'break area', gym: 'gym area', space: 'lounge' };
/** What can be added to plan p, and where (the side with most room to spare): { room: { kind: seg | null }, open: { kind:
 *  'open' | null } } — null: no room for it (each room at its least, as editOffice's 'add' finds). */
export function addable(p) {
  const C = p.cfg.layout === CUSTOM ? p.cfg.custom : toCustom(p).custom, office = p.cfg.office;
  const len = sg => (p.segs[sg] ? p.segs[sg][1] - p.segs[sg][0] : 0);
  const spare = sg => len(sg) - C[sg].reduce((t, x) => t + minWidth(x.k, office, sg === 'open'), 0);
  const out = { room: {}, open: {} };
  for (const k of ROOM_KINDS) {
    const ok = ['west', 'east', 'front'].filter(sg => p.segs[sg] && spare(sg) + 1e-6 >= minWidth(k, office));
    out.room[k] = ok.length ? ok.reduce((a, b) => (spare(b) > spare(a) ? b : a)) : null;
  }
  for (const k of OPEN_KINDS) out.open[k] = p.segs.open && spare('open') + 1e-6 >= minWidth(k, office, true) ? 'open' : null;
  return out;
}
/**
 * One edit of floor B's office plan cfg (any layout: the first edit makes it a layout of one's own) → { cfg, p } or { why }:
 *   { do: 'resize', seg, i, d }      the wall between room i and room i + 1 of segment seg moved by d m (to the east);
 *   { do: 'move', seg, i, to, at }   room i put at place `at` of segment `to` (the same or the other side of the lobby);
 *   { do: 'add', k, seg?, at? }      a room or zone of kind k (seg: where; else along the wall with most room, or the
 *                                    open floor for an open kind there) — only if it fits;
 *   { do: 'remove', seg, i } · { do: 'kind', seg, i, k } · { do: 'split', seg, i }.
 * Segments: 'west' and 'east' (the back rooms either side of the lobby), 'front' (a corridor's rooms on the windows),
 * 'open' (the open floor's zones), each listed west to east. Nothing is lost: what wouldn't fit is refused with its reason.
 * sel: the room the change leaves chosen ({ seg, i }: the one moved, added, changed; null when taken out).
 */
export function editOffice(B, cfg, op = {}, p0 = planOffice(B, cfg)) {
  if (!p0.ok) return { why: p0.why };
  const c = p0.cfg.layout === CUSTOM ? structuredClone(p0.cfg) : toCustom(p0), C = c.custom;
  const len = sg => (p0.segs[sg] ? p0.segs[sg][1] - p0.segs[sg][0] : 0), open = sg => sg === 'open', minOf = (k, sg) => minWidth(k, c.office, open(sg));
  const mins = (sg, list = C[sg]) => list.reduce((t, x) => t + minOf(x.k, sg), 0);
  const list = C[op.seg], it = list?.[op.i];
  let sel = list && it ? { seg: op.seg, i: op.i } : null;   // (the room the change leaves chosen)
  switch (op.do) {
    case 'resize': {
      const a = it, b = list?.[op.i + 1];
      if (!a || !b) return { why: 'No wall there to move' };
      const d = Math.max(minOf(a.k, op.seg) - a.w, Math.min(b.w - minOf(b.k, op.seg), Number(op.d) || 0));
      a.w = r3(a.w + d); b.w = r3(b.w - d);
      break;
    }
    case 'move': {
      if (!it) return { why: 'No such room' };
      const to = op.to || op.seg;
      if (!C[to] || !p0.segs[to]) return { why: 'No room there' };
      // (from the walls to the open floor or back: a room of a kind both have, at the size it usually is there)
      if (!(open(to) ? OPEN_KINDS : ROOM_KINDS).includes(it.k)) return { why: `${cap(NAME(it.k, false))}s stay along the walls: the open floor takes work, games, break, gym and lounge areas` };
      list.splice(op.i, 1);
      if (to !== op.seg && mins(to) + minOf(it.k, to) > len(to) + 1e-6) return { why: `No room ${open(to) ? 'on the open floor' : 'on that side'} for ${an(NAME(it.k, open(to)))} ${NAME(it.k, open(to))} (${minOf(it.k, to)} m wide at least): make a room there smaller or take one out first` };
      const moved = open(to) === open(op.seg) ? it : { k: it.k, w: prefWidth(it.k, c.office, open(to)) }, at = Math.max(0, Math.min(C[to].length, Number.isInteger(op.at) ? op.at : C[to].length));
      C[to].splice(at, 0, moved);
      sel = { seg: to, i: at };
      break;
    }
    case 'add': {
      const k = op.k, rooms = ['west', 'east', 'front'].filter(sg => p0.segs[sg]);
      const cands = op.seg ? [op.seg] : op.open ? ['open'] : rooms;
      if (op.open && !p0.segs.open) return { why: 'This layout has no open floor: its rooms take the floor' };
      const ok = cands.filter(sg => C[sg] && p0.segs[sg] && (open(sg) ? OPEN_KINDS : ROOM_KINDS).includes(k) && mins(sg) + minOf(k, sg) <= len(sg) + 1e-6);
      if (!ok.length) {
        const sg0 = cands[0] || 'west', need = minOf(k, sg0);
        if (!(open(sg0) ? OPEN_KINDS : ROOM_KINDS).includes(k)) return { why: 'Not a kind of room for there' };
        return { why: `No room for ${an(NAME(k, open(sg0)))} ${NAME(k, open(sg0))} (${need} m wide at least): make a room smaller or take one out first` };
      }
      const sg = ok.reduce((b2, s2) => (len(s2) - mins(s2) > len(b2) - mins(b2) ? s2 : b2));
      const at = Math.max(0, Math.min(C[sg].length, Number.isInteger(op.at) && sg === op.seg ? op.at : sg === 'west' ? 0 : C[sg].length));
      C[sg].splice(at, 0, { k, w: prefWidth(k, c.office, open(sg)) });
      sel = { seg: sg, i: at };
      break;
    }
    case 'remove': {
      if (!it) return { why: 'No such room' };
      list.splice(op.i, 1);
      sel = null;
      break;
    }
    case 'kind': {
      if (!it) return { why: 'No such room' };
      if (!(open(op.seg) ? OPEN_KINDS : ROOM_KINDS).includes(op.k)) return { why: 'Not a kind of room for there' };
      if (mins(op.seg) - minOf(it.k, op.seg) + minOf(op.k, op.seg) > len(op.seg) + 1e-6) return { why: `No room on that side for ${an(NAME(op.k, open(op.seg)))} ${NAME(op.k, open(op.seg))} (${minOf(op.k, op.seg)} m wide at least): make a room beside it smaller first` };
      it.k = op.k; it.w = Math.max(it.w, minOf(op.k, op.seg));
      break;
    }
    case 'split': {
      if (!it) return { why: 'No such room' };
      if (it.w < 2 * minOf(it.k, op.seg) - 1e-6) return { why: `Too narrow to make two (${r2(2 * minOf(it.k, op.seg))} m at least)` };
      list.splice(op.i, 1, { k: it.k, w: r3(it.w / 2) }, { k: it.k, w: r3(it.w - r3(it.w / 2)) });
      break;
    }
    default: return { why: 'No such change' };
  }
  const p = planOffice(B, c);
  if (!p.ok) return { why: p.why };
  return { cfg: p.cfg, p, sel };
}
