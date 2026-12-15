// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Debate Hall world module (shared/debate-layout.js; the product owner, 2026-12-04: "the building to look unlike any
// other building, not a squared block ... high ceiling ... classy, think harvard and british universities"; then "the
// building has a lot of flaws, and so does things around the exterior, like the hedges, benches ... it feels
// unfinished"): a collegiate Gothic hall drawn in code, inside and out, in the module's own frame (s across, f along: FB's
// x and z). Its surfaces are real materials (render/mats.js SURFACE: brick courses, ashlar, slates, flags, lawn, foliage,
// oak), not flat colour.
// - Outside: red brick over a chamfered ashlar plinth, limestone dressings; buttresses down both long sides in two
//   set-offs, each crowned by a crocketed pinnacle through the pierced parapet that hides the gutter; between them
//   two-light traceried windows under hood moulds (dark glass by day, warm light after dark); a steep slate roof with
//   lucarnes and iron cresting; an octagonal louvred flèche with a verdigris spirelet; the front gable's rose window over a
//   deep porch (its arch in three concentric orders on nook shafts, a crocketed gable with the hall's
//   name carved and gilded, a lantern hung in it); the hall's oak doors shut in their arch as every building's are, sliding
//   apart into the wall when someone comes up (doors: the buildings' entrance state); the back gable's great four-light
//   window between clasping corner piers, a pinnacle on each; the octagonal stair turret, its slit windows on its faces;
//   the clock tower — quoined corners, traceried stages, clocks in stone surrounds, a louvred belfry, a pierced parapet
//   with pinnacles, a banded spire with lucarnes, a gilded vane. No crosses: a hall of debate, not a church. (The product
//   owner, then: no dark bands, nothing floating, nothing drawn a hair off another face — it shimmers.)
// - Inside (the chamber's own building: one floor, its walls and roof ours — interiors.js draws none for a 'custom' shell):
//   oak panelling with its grain under warm plaster, stone wall shafts, the stained glass of every window glowing (pale
//   quarries, a coloured border, a medallion in each light), an open hammerbeam roof, the minstrels' gallery over the
//   door with a traceried front.
// - The grounds: a flagged terrace round the hall and before it; the quad's two lawns, each a garden — mown stripes, low
//   clipped box hedges broken where its walks come in, flower borders, yews at its corners, box balls at its gaps, a tree
//   in each quarter; a gravel round where its walks meet, the parks' own fountain in one (a decoration people sit on) and a
//   bronze armillary sundial in the other; the parks' own benches along the walk to the door (shared/debate-layout.js
//   debateDecor); Victorian lamp posts — a pair by the porch, a pair at the walk's head, round the hall; an oak notice
//   board by the walk in; the car park and drive; a gateway of stone piers with the hall's name on slate, iron gates
//   folded back, a low wall with railings along the road. All of it the hall's (aB: its building): the cutaway cuts it
//   like any building's walls.
import { modulePaving } from './island-roads.js';
import * as THREE from 'three';
import { Plantings } from './urban-plants.js';
import { S, bus } from '../core/state.js';
import { FB } from './furniture.js';
import { makeFurnMat, SURFACE } from './mats.js';
import { GU } from './scene.js';
import { lettering } from './airport.js';
import { setLampHeads } from './lamp-light.js';
import { modulesOf } from '/shared/world-modules.js';
import { toWorldAt } from '/shared/airport-layout.js';
import { lancet, standard } from './debate-carving.js';
import { poly, solid, archCurve, faceNormal } from './geom-kit.js';
import { DEB_HALL, DEB_WALL, DEB_RIDGE, DEB_PORCH, DEB_TOWER, DEB_BAY, DEB_BAYS, DEB_LANTERN, DEB_LAWNS, DEB_PARKING, DEB_DRIVE, DEB_ROAD_END, DEB_BOARD, DEB_SURFACES,
  DEB_HEDGE, DEB_GATE, DEB_LAMPS, DEB_WALK, lawnPlan } from '/shared/debate-layout.js';

const C = {
  brick: '#8e4231', stone: '#d3c3a0', stoneD: '#b4a07c', slate: '#4c5058', slateL: '#656a73', lead: '#7d8590', copper: '#6f9c89',
  iron: '#1d1f22', oak: '#6e4829', oakD: '#432819', oakL: '#8d5f37', plaster: '#cdbb94', glassOut: '#2a3245', glow: '#ffcf8a', dial: '#f3ecd8', gold: '#caa13b',
  gravel: '#cdbf9e', grass: '#5e8f43', hedge: '#2f5c2c', yew: '#22462a', soil: '#4b3726', water: '#4f8497', bronze: '#7a5a2e',
  slateBoard: '#2c3036', green: '#1f3a2c',
};
const FLOWERS = ['#c23b4a', '#8a3fa0', '#f2efe6', '#e8b93a', '#d4648a', '#5d6fc4'];
const STAINED = ['#2a4f9e', '#9e2a2a', '#2f7a4a', '#5a2a8a', '#b8862a'];
const FAR = 2600;
const W = DEB_WALL, R = DEB_RIDGE, OUT = 0.45, IN = 0.15;   // (the walls: their outer face this far out of the hall's footprint, the inner this far in)
let app = null, group = null, gmat = null, hallMat = null, hallGlass = null, groundGlass = null, handMat = null, dirty = true;
const built = new Map();   // key → { mesh, hands: [{ h, m }], b, at }

export function init(a) {
  app = a;
  group = new THREE.Group(); group.name = 'debate-halls'; a.stage.scene.add(group);
  gmat = makeFurnMat({ lit: true }); gmat.polygonOffset = true; gmat.polygonOffsetFactor = -1; gmat.polygonOffsetUnits = -4;
  hallGlass = makeFurnMat({ glass: true, withB: true, lit: true }); groundGlass = makeFurnMat({ glass: true, lit: true });
  handMat = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6 });
  for (const k of ['wmods', 'terrain', 'roads', 'world']) bus.on(k, () => { dirty = true; });
  bus.on('render:prepare', prepare);
  bus.on('frame', update);
}

// ------------------------------------------------------------------ materials
const brick = f => f.col(C.brick, 0, SURFACE.brick);
const stone = f => f.col(C.stone, 0, SURFACE.ashlar), stoneD = f => f.col(C.stoneD, 0, SURFACE.ashlar);
const slate = f => f.col(C.slate, 0, SURFACE.slate), oak = (f, c = C.oak) => f.col(c, 0, SURFACE.oak);

// ------------------------------------------------------------------ the hall's frame of reference
const H = DEB_HALL, fo = H.f1 + OUT, so0 = H.s0 - OUT, so1 = H.s1 + OUT, fi = H.f1 - IN, si0 = H.s0 + IN, si1 = H.s1 - IN;
const PAR = 1.0;                       // the parapet's height over the eaves
const EAVE = fo - 0.42, EY = W + 0.12;  // the slates' foot: behind the parapet, over its gutter
/** The roof's underside height over f (the chamber's open roof: from the eaves at the walls to the ridge). */
const roofUnder = fz => W + (fi - Math.abs(fz)) * (R - 0.5 - W) / fi;
const buttressS = Array.from({ length: DEB_BAYS + 1 }, (_, i) => H.s0 + 2 + i * DEB_BAY);
const windowS = buttressS.slice(0, -1).map(s => s + DEB_BAY / 2);
const T = DEB_TOWER;
const byTower = s => s + 1.2 > T.s0;   // (a window of the east side the tower stands before)
const byTurret = s => s + 0.5 > H.s1 - 2.0;   // (a buttress of the west side where the stair turret stands)

/** A flat polygon facing up (up) or down. */
function flat(f, pts, up) { let n = faceNormal(pts); if ((n[1] > 0) !== up) n = n.map(x => -x); poly(f, pts, n); }
/** An arch (or any line of points) as a moulding: rods from point to point. */
function rodLine(f, pts, r, seg = 5) { for (let i = 0; i + 1 < pts.length; i++) f.rod(pts[i], pts[i + 1], r, seg); }
/** A ring of n points about c in the plane of unit vectors u and v. */
const ring = (c, u, v, r, n = 12, a0 = 0) => Array.from({ length: n + 1 }, (_, k) => { const a = a0 + k / n * Math.PI * 2; return [c[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r, c[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r, c[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r]; });
/** A crocketed pinnacle at (s, y0, fz): a shaft with a gablet on each face, a four-sided spire with crockets, a finial. */
function pinnacle(f, s, y0, fz, w = 0.62, shaft = 1.5, spire = 2.4) {
  const h = w / 2;
  stone(f); f.box(s - h, y0, fz - h, s + h, y0 + shaft, fz + h);
  f.box(s - h - 0.05, y0 + shaft, fz - h - 0.05, s + h + 0.05, y0 + shaft + 0.12, fz + h + 0.05);
  for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {   // (a gablet over each face)
    const cx = s + nx * (h + 0.01), cz = fz + nz * (h + 0.01), ux = nz, uz = nx, t = y0 + shaft - 0.45;
    poly(f, [[cx - ux * h, t, cz - uz * h], [cx + ux * h, t, cz + uz * h], [cx, t + 0.55, cz]], [nx, 0, nz]);
  }
  f.cyl(s, fz, h * 1.05, y0 + shaft + 0.12, y0 + shaft + spire, 4, 0.02);
  for (let k = 1; k <= 3; k++) {   // (crockets up its edges)
    const y = y0 + shaft + 0.12 + spire * k / 4.2, r = h * 1.05 * (1 - k / 4.2);
    for (const [cx, cz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.sph(s + cx * r * 0.72, y, fz + cz * r * 0.72, 0.07, 0.09, 0.07, 5, 3);
  }
  f.sph(s, y0 + shaft + spire + 0.08, fz, 0.1, 0.16, 0.1, 6, 4);
}

// ------------------------------------------------------------------ a traceried window in a wall facing n
/** A Gothic window in the plane of a wall: across along u, its middle at (s, fz), sill y0, springing y1 — `lights`
 *  lancets under one arch, a roundel in its head for each pair, a hood mould over it with carved stops; drawn outside
 *  (dark glass, lit after dark) and inside (stained glass: pale quarries, a coloured border, a medallion in each light). */
function tracery(f, { s, fz, u, n, w, y0, y1, rise = 0.87, outer, inner, lights = 2, hood = true }) {
  const P = (along, y, off) => [s + u[0] * along + n[0] * off, y, fz + u[1] * along + n[1] * off];
  const arch = archCurve(w, rise, 10), lw = (w - 0.1 * (lights + 1)) / lights, sub = archCurve(lw, 0.9, 6);
  const centres = Array.from({ length: lights }, (_, k) => -w / 2 + 0.1 + lw / 2 + k * (lw + 0.1));
  const subTop = y1 + 0.9 * lw, apex = y1 + rise * w;
  // outside: the glass of the whole opening, then the stone tracery over it
  f.col(C.glassOut, 0, 12);
  poly(f, [P(-w / 2, y0, outer), P(w / 2, y0, outer), ...arch.slice().reverse().map(([a, v]) => P(a, y1 + v, outer))], [n[0], 0, n[1]]);
  stone(f);
  const o = outer + 0.05;
  rodLine(f, arch.map(([a, v]) => P(a, y1 + v, o)), 0.1);
  f.rod(P(-w / 2, y0, o), P(-w / 2, y1, o), 0.1, 5); f.rod(P(w / 2, y0, o), P(w / 2, y1, o), 0.1, 5);
  for (let k = 0; k < lights; k++) {
    const c = centres[k];
    rodLine(f, sub.map(([a, v]) => P(c + a, y1 + v, o - 0.01)), 0.05, 4);
    if (k) f.rod(P(c - lw / 2 - 0.05, y0, o - 0.01), P(c - lw / 2 - 0.05, y1 + 0.35, o - 0.01), 0.06, 4);
  }
  // roundels in the head: one over each pair of lights (a quatrefoil's four lobes in it), each inside the window's own
  // arch with room to spare (the product owner, 2026-12-04: on the back's broad four-light window they stood out over
  // its border) — shrunk and settled lower in the head until every point of it, and its moulding, is within
  const archAt = x => { for (let i = 0; i + 1 < arch.length; i++) { const [a0, v0] = arch[i], [a1, v1] = arch[i + 1]; if ((x - a0) * (x - a1) <= 0) return v0 + (v1 - v0) * (a1 !== a0 ? (x - a0) / (a1 - a0) : 0); } return 0; };
  const roundels = [];
  for (let k = 0; k + 1 < lights; k += 2) {
    const mid = (centres[k] + centres[k + 1]) / 2, room = apex - subTop;
    let r = Math.min(room * 0.42, lw * 0.72), cy = subTop + room * 0.46;
    for (let it = 0; it < 40; it++) {
      const inside = Array.from({ length: 32 }, (_, q) => q / 32 * Math.PI * 2).every(a => { const x = mid + Math.cos(a) * (r + 0.06), y = cy + Math.sin(a) * (r + 0.06); return Math.abs(x) < w / 2 - 0.13 && y < y1 + archAt(x) - 0.13; });
      if (inside) break;
      r *= 0.94; cy = Math.max(subTop + r * 0.9, cy - 0.03);
    }
    if (r >= 0.15) roundels.push({ mid, r, cy });
  }
  for (const { mid, r, cy } of roundels) {
    const c = P(mid, cy, o - 0.01), U = [u[0], 0, u[1]], V = [0, 1, 0];
    rodLine(f, ring(c, U, V, r, 14), 0.045, 4);
    for (let q = 0; q < 4; q++) { const a = q / 4 * Math.PI * 2 + Math.PI / 4, cc = [c[0] + U[0] * Math.cos(a) * r * 0.42, c[1] + Math.sin(a) * r * 0.42, c[2] + U[2] * Math.cos(a) * r * 0.42]; rodLine(f, ring(cc, U, V, r * 0.36, 8), 0.025, 3); }
  }
  f.box(...boxAlong(P, -w / 2 - 0.22, w / 2 + 0.22, y0 - 0.2, y0, -0.02, 0.24));   // (its sill, out of the wall)
  if (hood) {   // the hood mould over the arch, half sunk in the wall, its carved stops
    rodLine(f, archCurve(w + 0.5, rise, 10).map(([a, v]) => P(a, y1 - 0.1 + v, 0.06)), 0.1);   // (concentric over the arch)
    for (const side of [-1, 1]) { const q = P(side * (w / 2 + 0.25), y1 - 0.25, 0.1); f.sph(q[0], q[1], q[2], 0.16, 0.2, 0.16, 6, 4); }
  }
  if (inner === null) return;
  // inside: each light pale quarries with a coloured border and a medallion, its head and roundels coloured
  const N = [-n[0], 0, -n[1]], ii = inner;
  for (let k = 0; k < lights; k++) {
    const c = centres[k], a0 = c - lw / 2, a1 = c + lw / 2, col = STAINED[(k + Math.round(s * 7 + fz * 3)) % STAINED.length];
    f.col(col, 0, 1); poly(f, [P(a0, y0, ii), P(a1, y0, ii), P(a1, y1, ii), P(a0, y1, ii)].reverse(), N);   // (the border)
    f.col('#d9b064', 0, 1); poly(f, [P(a0 + 0.07, y0 + 0.07, ii - 0.012), P(a1 - 0.07, y0 + 0.07, ii - 0.012), P(a1 - 0.07, y1, ii - 0.012), P(a0 + 0.07, y1, ii - 0.012)].reverse(), N);
    f.col(STAINED[(k + 3 + Math.round(fz)) % STAINED.length], 0, 1); for (const yb of [y0 + 0.35, y1 - 0.45]) poly(f, [P(a0 + 0.07, yb, ii - 0.022), P(a1 - 0.07, yb, ii - 0.022), P(a1 - 0.07, yb + 0.16, ii - 0.022), P(a0 + 0.07, yb + 0.16, ii - 0.022)].reverse(), N);
    f.col(col, 0, 1); poly(f, sub.map(([a, v]) => P(c + a, y1 + v, ii)), N);
    const my = y0 + (y1 - y0) * 0.55, mr = Math.min(lw * 0.36, 0.42), mc = P(c, my, ii - 0.022);
    f.col(STAINED[(k + 2 + Math.round(s)) % STAINED.length], 0, 1); poly(f, ring(mc, [u[0], 0, u[1]], [0, 1, 0], mr, 12).slice(0, 12).reverse(), N);
    f.col('#e0b84a', 0, 1); poly(f, ring(mc, [u[0], 0, u[1]], [0, 1, 0], mr * 0.42, 8).slice(0, 8).reverse().map(p => [p[0] - n[0] * 0.012, p[1], p[2] - n[1] * 0.012]), N);
    f.col('#2b2a28');
    for (let y = y0 + 0.55; y < y1 - 0.1; y += 0.55) if (Math.abs(y - my) > mr + 0.05) f.rod(P(a0, y, ii - 0.018), P(a1, y, ii - 0.018), 0.012, 3);
  }
  for (const { mid, r, cy } of roundels) { f.col('#c8452f', 0, 1); poly(f, ring(P(mid, cy, ii), [u[0], 0, u[1]], [0, 1, 0], r, 14).slice(0, 14).reverse(), N); }
  f.col(C.stoneD);
  rodLine(f, arch.map(([a, v]) => P(a, y1 + v, ii - 0.03)), 0.08, 4);
  f.rod(P(-w / 2, y0, ii - 0.03), P(-w / 2, y1, ii - 0.03), 0.08, 4); f.rod(P(w / 2, y0, ii - 0.03), P(w / 2, y1, ii - 0.03), 0.08, 4);
  for (let k = 1; k < lights; k++) f.rod(P(centres[k] - lw / 2 - 0.05, y0, ii - 0.03), P(centres[k] - lw / 2 - 0.05, y1 + 0.35, ii - 0.03), 0.05, 4);
}
/** An axis-aligned box from a window's own coordinates (across a0…a1, up y0…y1, out o0…o1) — for walls along s or f. */
function boxAlong(P, a0, a1, y0, y1, o0, o1) {
  const p = P(a0, y0, o0), q = P(a1, y1, o1);
  return [Math.min(p[0], q[0]), y0, Math.min(p[2], q[2]), Math.max(p[0], q[0]), y1, Math.max(p[2], q[2])];
}

// ------------------------------------------------------------------ outside
const DOOR = 1.6, DOOR_TOP = 3.0, DOOR_RISE = 0.62;
/** The name's panel on the porch's gable: its width, and its foot and head over the gable's foot. */
const NAME_PANEL = Object.freeze({ w: 3.6, y0: 0.24, y1: 0.92 });
/** How far a window's glass stands off the brick outside, and its stained glass off the plaster inside (clear of the
 *  wall: nothing drawn a hair from another face, which shimmers from afar). */
const GLASS_OUT = 0.045, GLASS_IN = -(OUT + IN) - 0.035;
function walls(f) {
  // the ashlar plinth with its chamfered top; the brick walls (one red brick all round); the stone sill course and cornice
  stone(f);
  const plinth = (x0, z0, x1, z1, nx, nz) => {
    f.box(x0, 0, z0, x1, 0.95, z1);
    // its chamfer: the outer edge sloped back over 20 cm
    const d = 0.18, ox = nx > 0 ? x1 : nx < 0 ? x0 : null, oz = nz > 0 ? z1 : nz < 0 ? z0 : null, t = [[x0, 0.95, z0], [x1, 0.95, z0], [x1, 0.95, z1], [x0, 0.95, z1]];
    solid(f, t, t.map(([x, , z]) => [x === ox ? x - nx * d : x, 1.15, z === oz ? z - nz * d : z]), 'b');
  };
  plinth(so0 - 0.12, -fo - 0.12, so1 + 0.12, -fo + 0.6, 0, -1); plinth(so0 - 0.12, fo - 0.6, so1 + 0.12, fo + 0.12, 0, 1);
  plinth(so0 - 0.12, -fo, so0 + 0.6, fo, -1, 0);
  plinth(so1 - 0.6, -fo, so1 + 0.12, -DOOR - 0.7, 1, 0); plinth(so1 - 0.6, DOOR + 0.7, so1 + 0.12, fo, 1, 0);
  brick(f);
  f.box(si0, 1.15, -fo, si1, W, -H.f1); f.box(si0, 1.15, H.f1, si1, W, fo);   // (the long walls' brick skins)
  f.box(so0, 1.15, -fo, H.s0, W, fo);                                            // (the back wall)
  f.box(H.s1, 1.15, -fo, so1, W, -DOOR); f.box(H.s1, 1.15, DOOR, so1, W, fo);    // (the front wall, its doorway open)
  f.box(H.s1, 0, -DOOR - 0.7, so1, 1.15, -DOOR); f.box(H.s1, 0, DOOR, so1, 1.15, DOOR + 0.7);
  const arch = archCurve(2 * DOOR, DOOR_RISE, 8);
  for (let i = 0; i + 1 < arch.length; i++) {   // (over the doorway: the wall down to its pointed head — brick outside, the hall's stone within)
    const [a0, v0] = arch[i], [a1, v1] = arch[i + 1];
    brick(f); poly(f, [[so1, DOOR_TOP + v0, a0], [so1, DOOR_TOP + v1, a1], [so1, W, a1], [so1, W, a0]], [1, 0, 0]);
    f.col(C.plaster, 0, SURFACE.ashlar); poly(f, [[si1, DOOR_TOP + v0, a0], [si1, DOOR_TOP + v1, a1], [si1, W, a1], [si1, W, a0]], [-1, 0, 0]);
    stone(f); poly(f, [[si1, DOOR_TOP + v0, a0], [so1, DOOR_TOP + v0, a0], [so1, DOOR_TOP + v1, a1], [si1, DOOR_TOP + v1, a1]], [0, -1, 0]);
  }
  stone(f);
  for (const y of [4.1, W - 0.42]) {   // a sill course under the windows, the cornice at the eaves
    // (the cornice's top 3 cm under the wall's: with the roof off — the full view's cut — the wall's top is the one face
    //  there, never two at one height shimmering)
    const t = y > 5 ? 0.39 : 0.24, d = y > 5 ? 0.3 : 0.14;
    f.box(so0 - d, y, -fo - d, so1 + d, y + t, -fo + 0.3); f.box(so0 - d, y, fo - 0.3, so1 + d, y + t, fo + d);
    f.box(so0 - d, y, -fo, so0 + 0.3, y + t, fo);
    if (y > 5) f.box(so1 - 0.3, y, -fo, so1 + d, y + t, fo); else { f.box(so1 - 0.3, y, -fo, so1 + d, y + t, -DOOR - 3.9); f.box(so1 - 0.3, y, DOOR + 3.9, so1 + d, y + t, fo); }
  }
  // the corbel table under the cornice: small stone brackets down the long walls
  for (let s = so0 + 0.5; s < so1 - 0.3; s += 0.9) for (const side of [-1, 1]) f.box(s - 0.12, W - 0.75, Math.min(side * fo, side * (fo + 0.18)), s + 0.12, W - 0.42, Math.max(side * fo, side * (fo + 0.18)));
}
/** The pierced parapet along the long sides over the cornice: ashlar with a band of sunk quatrefoils, a coping. */
function parapets(f) {
  for (const side of [-1, 1]) {
    const z0 = Math.min(side * (fo - 0.32), side * fo), z1 = Math.max(side * (fo - 0.32), side * fo);   // (flush with the wall's face, standing on the cornice)
    stone(f); f.box(so0, W, z0, so1, W + PAR, z1);
    f.box(so0 - 0.06, W + PAR, z0 - 0.06, so1 + 0.06, W + PAR + 0.14, z1 + 0.06);
    f.col('#3d3833');   // (the sunk quatrefoils, dark in the stone)
    for (let s = so0 + 0.9; s < so1 - 0.6; s += 1.1) {
      const c = [s, W + PAR * 0.52, side * (fo + 0.03)];   // (3 cm off the parapet's face)
      for (let q = 0; q < 4; q++) { const a = q / 4 * Math.PI * 2 + Math.PI / 4, cc = [c[0] + Math.cos(a) * 0.12, c[1] + Math.sin(a) * 0.12, c[2]]; poly(f, ring(cc, [1, 0, 0], [0, 1, 0], 0.11, 8).slice(0, 8), [0, 0, side]); }
    }
  }
}
function buttresses(f) {
  for (const s of buttressS) for (const side of [-1, 1]) {
    if ((side > 0 && byTower(s - 1)) || (side < 0 && byTurret(s))) continue;
    const f0 = side * fo, out = (d, y0, y1, w = 0.48) => f.box(s - w, y0, Math.min(f0, f0 + side * d), s + w, y1, Math.max(f0, f0 + side * d));
    stone(f); out(1.55, 0, 1.15, 0.52);
    brick(f); out(1.35, 1.15, 5.0); out(0.95, 5.5, W - 0.9);
    stone(f);
    for (const [d0, d1, y0, y1] of [[1.35, 0.95, 5.0, 5.5], [0.95, 0.5, W - 0.9, W - 0.2]]) {   // (sloped stone weatherings at its set-offs)
      const a = f0 + side * d0, b = f0 + side * d1, z0 = Math.min(f0, a), z1 = Math.max(f0, a), zb0 = Math.min(f0, b), zb1 = Math.max(f0, b);
      solid(f, [[s - 0.49, y0, z0], [s + 0.49, y0, z0], [s + 0.49, y0, z1], [s - 0.49, y0, z1]], [[s - 0.49, y1, zb0], [s + 0.49, y1, zb0], [s + 0.49, y1, zb1], [s - 0.49, y1, zb1]]);
    }
    f.box(s - 0.52, 4.07, Math.min(f0, f0 + side * 1.45), s + 0.52, 4.38, Math.max(f0, f0 + side * 1.45));   // (the sill course round it: its faces clear of the wall's)
    // its pinnacle, standing on its top set-off and up through the parapet
    pinnacle(f, s, W - 0.2, side * (fo + 0.15), 0.7, 2.2, 2.6);
  }
}
function windows(f) {
  for (const s of windowS) for (const side of [-1, 1]) {
    if (side > 0 && byTower(s)) continue;
    tracery(f, { s, fz: side * fo, u: [1, 0], n: [0, side], w: 2.0, y0: 4.6, y1: 8.7, outer: GLASS_OUT, inner: GLASS_IN });
  }
  // the front: tall windows either side of the porch; the back: its great window of four lights
  for (const fz of [-8.6, 8.6]) tracery(f, { s: so1, fz, u: [0, 1], n: [1, 0], w: 2.4, y0: 4.6, y1: 8.8, outer: GLASS_OUT, inner: GLASS_IN });
  tracery(f, { s: so0, fz: 0, u: [0, -1], n: [-1, 0], w: 7.4, y0: 11.8, y1: 17.2, rise: 0.6, outer: GLASS_OUT, inner: GLASS_IN, lights: 4 });
  // the back wall below it: a blind arcade of five tall arches in stone
  for (let k = 0; k < 5; k++) {
    const fz = -6 + k * 3, P = (a, y, o) => [so0 - o, y, fz - a];
    stoneD(f); rodLine(f, archCurve(2.2, 0.8, 8).map(([a, v]) => P(a, 7.2 + v, 0.06)), 0.08);
    f.rod(P(-1.1, 1.2, 0.06), P(-1.1, 7.2, 0.06), 0.08, 5); f.rod(P(1.1, 1.2, 0.06), P(1.1, 7.2, 0.06), 0.08, 5);
  }
}
function roof(f) {
  const s0 = so0 - 0.15, s1 = so1 + 0.15, t = 0.32;
  for (const side of [-1, 1]) {
    const top = [[s0, EY, side * EAVE], [s1, EY, side * EAVE], [s1, R, 0], [s0, R, 0]];
    const lift = p => [p[0], p[1] + t, p[2]];
    slate(f); flat(f, top.map(lift), true);
    oak(f, C.oakD); flat(f, top, false);
    // lucarnes: three small gabled vents on each slope, louvred
    for (const s of [so0 + 12, (so0 + so1) / 2 - 1, so1 - 12]) {
      const k = 0.42, y = EY + (R - EY) * k + t, z = side * EAVE * (1 - k), d = 1.3;
      const zf = z + side * 0.05;
      slate(f); f.box(s - 0.75, y - 0.2, Math.min(zf, zf - side * d), s + 0.75, y + 1.05, Math.max(zf, zf - side * d));
      poly(f, [[s - 0.75, y + 1.05, zf], [s + 0.75, y + 1.05, zf], [s, y + 1.7, zf]], [0, 0, side]);
      for (const sx of [-1, 1]) solid(f, [[s + sx * 0.05, y + 1.65, zf], [s + sx * 0.85, y + 1.0, zf], [s + sx * 0.85, y + 1.0, zf - side * d], [s + sx * 0.05, y + 1.65, zf - side * d]], [[s + sx * 0.05, y + 1.75, zf], [s + sx * 0.85, y + 1.1, zf], [s + sx * 0.85, y + 1.1, zf - side * d], [s + sx * 0.05, y + 1.75, zf - side * d]]);
      f.col('#1b1d21'); poly(f, [[s - 0.5, y, zf + side * 0.03], [s + 0.5, y, zf + side * 0.03], [s + 0.5, y + 0.95, zf + side * 0.03], [s - 0.5, y + 0.95, zf + side * 0.03]][side > 0 ? 'slice' : 'reverse'](), [0, 0, side]);
      f.col(C.lead); for (let q = 0; q < 4; q++) f.box(s - 0.5, y + 0.1 + q * 0.22, Math.min(zf, zf + side * 0.06), s + 0.5, y + 0.16 + q * 0.22, Math.max(zf, zf + side * 0.06));
    }
    // the gutter behind the parapet, lead
    f.col(C.lead); f.box(s0, W + 0.02, Math.min(side * (fo - 0.32), side * (EAVE - 0.05)), s1, W + 0.14, Math.max(side * (fo - 0.32), side * (EAVE - 0.05)));
  }
  // iron cresting along the ridge
  f.col(C.iron);
  f.box(s0, R + t, -0.06, s1, R + t + 0.08, 0.06);
  for (let s = s0 + 0.3; s < s1; s += 0.75) { f.box(s - 0.025, R + t, -0.025, s + 0.025, R + t + 0.55, 0.025); f.sph(s, R + t + 0.6, 0, 0.05, 0.07, 0.05, 5, 3); }
  f.box(s0, R + t + 0.45, -0.03, s1, R + t + 0.49, 0.03);
}
/** A gable wall over the eaves (its outer face at sx, facing nx), its crocketed coping and a foliate finial. The coping's
 *  feet: on the corner piers at the back (corners); at the front they die into the clock tower and the stair turret. */
function gable(f, sx, nx) {
  const si = sx - nx * (OUT + IN), apex = R + 0.35, front = nx > 0;
  brick(f); poly(f, [[sx, W, -fo], [sx, W, fo], [sx, apex, 0]], [nx, 0, 0]);
  f.col(C.plaster, 0, SURFACE.ashlar); poly(f, [[si, W, fo], [si, W, -fo], [si, apex, 0]], [-nx, 0, 0]);
  stone(f);
  for (const side of [-1, 1]) {   // the coping along each slope, standing proud of the slates; crockets along it
    const x0 = Math.min(sx, si) - 0.14, x1 = Math.max(sx, si) + 0.14;
    // (its foot: at the front's east end against the tower's side, not out past its face; seated on the gable's edge —
    //  its underside 12 cm into the wall, no gap under it — and wide enough to cover the slates' ends)
    const foot = front && side > 0 ? T.f0 : fo + 0.3, yEdge = z => W + (apex - W) * (1 - Math.abs(z) / fo), under = 0.12, th = 0.55;
    const lo = [[x0 - 0.06, yEdge(foot) - under, side * foot], [x1 + 0.06, yEdge(foot) - under, side * foot], [x1 + 0.06, apex - under, 0], [x0 - 0.06, apex - under, 0]], hi = lo.map(p => [p[0], p[1] + th, p[2]]);
    solid(f, lo, hi);
    for (let k = 1; k < 9; k++) { const t = k / 9, z = side * foot * (1 - t); f.sph(sx + nx * 0.02, yEdge(z) - under + th + 0.1, z, 0.14, 0.18, 0.14, 5, 3); }
  }
  // a foliate finial on its apex (a hall, not a church: no cross)
  const cx = (sx + si) / 2;
  const ft = apex + 0.05;   // (rising out of the coping's ridge, not stood on its point)
  f.box(cx - 0.3, ft, -0.3, cx + 0.3, ft + 0.6, 0.3);
  f.cyl(cx, 0, 0.36, ft + 0.6, ft + 2.2, 8, 0.04);
  for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2; f.sph(cx + Math.cos(a) * 0.32, ft + 0.85, Math.sin(a) * 0.32, 0.14, 0.24, 0.14, 6, 4); }
  f.sph(cx, ft + 2.3, 0, 0.16, 0.22, 0.16, 8, 5);
}
function roseWindow(f) {
  const cy = 16.9, r = 3.0, xo = so1 + 0.03, xi = si1 - 0.03, N = 32;
  const at = (x, a, rr) => [x, cy + Math.cos(a) * rr, Math.sin(a) * rr];
  f.col(C.glassOut, 0, 12);
  poly(f, Array.from({ length: N }, (_, k) => at(xo, k / N * Math.PI * 2, r)), [1, 0, 0]);
  stone(f);
  rodLine(f, Array.from({ length: N + 1 }, (_, k) => at(xo + 0.06, k / N * Math.PI * 2, r + 0.16)), 0.22, 5);
  rodLine(f, Array.from({ length: N + 1 }, (_, k) => at(xo + 0.05, k / N * Math.PI * 2, 1.0)), 0.09, 4);
  for (let k = 0; k < 12; k++) {   // twelve spokes, a trefoil between each two at the rim
    const a = k / 12 * Math.PI * 2; f.rod(at(xo + 0.05, a, 1.0), at(xo + 0.05, a, r), 0.07, 4);
    const am = a + Math.PI / 12, c = at(xo + 0.05, am, r * 0.74);
    rodLine(f, ring(c, [0, 0, 1], [0, 1, 0], 0.32, 10), 0.035, 3);
  }
  rodLine(f, Array.from({ length: N + 1 }, (_, k) => at(xo + 0.05, k / N * Math.PI * 2, 0.45)), 0.05, 4);
  // its hood: a stone ring standing proud, carved stops at its foot
  rodLine(f, Array.from({ length: N + 1 }, (_, k) => at(xo + 0.22, k / N * Math.PI * 2, r + 0.5)), 0.12, 4);
  // inside: twelve petals of stained glass round a gold heart, leaded
  for (let k = 0; k < 12; k++) {
    const a0 = k / 12 * Math.PI * 2, a1 = (k + 1) / 12 * Math.PI * 2;
    f.col(STAINED[k % STAINED.length], 0, 1);
    poly(f, [at(xi, a0, 1.0), at(xi, a1, 1.0), at(xi, a1, r), at(xi, a0, r)].reverse(), [-1, 0, 0]);
  }
  f.col('#e0b84a', 0, 1); poly(f, Array.from({ length: N }, (_, k) => at(xi, -k / N * Math.PI * 2, 1.0)), [-1, 0, 0]);
  f.col(C.stoneD);
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; f.rod(at(xi - 0.02, a, 1.0), at(xi - 0.02, a, r), 0.05, 4); }
  rodLine(f, Array.from({ length: N + 1 }, (_, k) => at(xi - 0.03, k / N * Math.PI * 2, r + 0.06)), 0.12, 4);
}
/** The portal: a deep porch of ashlar under a crocketed gable with the hall's name. Its arch in three orders stepped back
 *  towards the door, the widest at the front — each a solid frame of stone, concentric — a nook shaft in each step with
 *  its base and bell capital, its roll carried on round the arch in the same angle; a hood mould over the front order;
 *  buttresses with pinnacles at its corners; an oak ceiling inside it and a lantern hung from it. */
function porch(f, name) {
  const P = DEB_PORCH, x0 = so1, x1 = P.s1, hf = P.f1, side0 = hf - 0.9, wall = 5.6, apex = 9.2, spring = 2.7, rise = 0.55, ceil = 5.15;
  const ORD = 3, STEP = 0.24, wOf = k => DOOR + (ORD - 1 - k) * 0.32, dOf = k => x1 - k * STEP;   // (order k: its face at dOf(k), its opening ±wOf(k); 0 the front)
  const back = dOf(ORD), N = 12;
  /** An opening's outline in (f, y): up its left jamb, round its arch, down its right jamb. */
  const outline = w => [[-w, 0], ...archCurve(2 * w, rise, N).map(([a, v]) => [a, spring + v]), [w, 0]];
  /** A rectangle's outline matched point for point to an opening's (its sides to the jambs, its top to the arch). */
  const box2 = (w, h) => { const n = 2 * N + 1; return [[-w, 0], ...Array.from({ length: n }, (_, i) => [-w + 2 * w * i / (n - 1), h]), [w, 0]]; };
  /** The face between two outlines at depth x, facing nx. */
  const between = (inner, outer, x, nx) => {
    for (let i = 0; i + 1 < inner.length; i++) {
      const q = [[x, inner[i][1], inner[i][0]], [x, inner[i + 1][1], inner[i + 1][0]], [x, outer[i + 1][1], outer[i + 1][0]], [x, outer[i][1], outer[i][0]]];
      if (Math.hypot(q[0][1] - q[3][1], q[0][2] - q[3][2]) + Math.hypot(q[1][1] - q[2][1], q[1][2] - q[2][2]) < 1e-4) continue;
      poly(f, q, [nx, 0, 0]);
    }
  };
  /** An opening's reveal (its jambs' faces and the arch's soffit) from depth a to b, facing in. */
  const reveal = (pts, a, b) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [z0, y0] = pts[i], [z1, y1] = pts[i + 1], tz = z1 - z0, ty = y1 - y0, l = Math.hypot(tz, ty) || 1;
      let nz = ty / l, ny = -tz / l; if (nz * -(z0 + z1) / 2 + ny * (spring + 1 - (y0 + y1) / 2) < 0) { nz = -nz; ny = -ny; }   // (towards the opening's middle)
      if (y0 < 0.001 && y1 < 0.001) continue;
      poly(f, [[a, y0, z0], [b, y0, z0], [b, y1, z1], [a, y1, z1]], [0, ny, nz]);
    }
  };
  stone(f);
  for (const side of [-1, 1]) f.box(x0, 0, side < 0 ? -hf : side0, x1, wall, side < 0 ? -side0 : hf);   // (its side walls)
  for (let k = 0; k < ORD; k++) {
    const w = wOf(k), inner = outline(w), outer = k ? outline(wOf(k - 1)) : box2(side0, wall);
    stone(f);
    between(inner, outer, dOf(k), 1);              // (its face: the front order's up to the gable; each one behind, the step round it)
    reveal(inner, dOf(k + 1), dOf(k));              // (its reveal)
  }
  between(outline(wOf(ORD - 1)), box2(side0, ceil + 0.1), back, -1);   // (the front wall's back, inside the porch)
  // a nook shaft in each step's angle (the front of order k, the reveal of the order before it): base, bell capital and
  // abacus at the springing, its roll carried round the arch in the same angle — each sunk into both faces
  stoneD(f);
  for (let k = 1; k < ORD; k++) {
    const w = wOf(k - 1), x = dOf(k) + 0.06, z = w - 0.06;
    for (const side of [-1, 1]) {
      f.cyl(x, side * z, 0.13, 0, 0.16, 8); f.cyl(x, side * z, 0.11, 0.16, 0.32, 8, 0.085);
      f.cyl(x, side * z, 0.08, 0.32, spring - 0.3, 8);
      f.lathe(x, side * z, [[0.08, spring - 0.3], [0.1, spring - 0.22], [0.15, spring - 0.1]], 8);
      f.cyl(x, side * z, 0.17, spring - 0.1, spring, 8);
    }
    rodLine(f, archCurve(2 * z, rise, N).map(([a, v]) => [x, spring + v, a]), 0.08, 6);   // (concentric with its arch, 6 cm in)
  }
  // the outer roll over the front order, sunk into its face — carried down to the ground on a shaft either side with its
  // base and bell capital, as the orders' own (the product owner, 2026-12-04: it stopped short, on a block, at the
  // springing)
  const wo = wOf(0) + 0.22, xo = x1 + 0.05;
  rodLine(f, archCurve(2 * wo, rise, N).map(([a, v]) => [xo, spring + v, a]), 0.1, 6);
  for (const side of [-1, 1]) {
    const z = side * wo;
    f.cyl(xo, z, 0.15, 0, 0.16, 8); f.cyl(xo, z, 0.13, 0.16, 0.32, 8, 0.1);
    f.cyl(xo, z, 0.095, 0.32, spring - 0.3, 8);
    f.lathe(xo, z, [[0.095, spring - 0.3], [0.11, spring - 0.22], [0.17, spring - 0.1]], 8);
    f.cyl(xo, z, 0.19, spring - 0.1, spring, 8);
  }
  // its gable, over the front: ashlar, a panel with the hall's name, crocketed coping, a finial
  stone(f);
  poly(f, [[x1, wall, -hf], [x1, wall, hf], [x1, apex, 0]], [1, 0, 0]);
  // (the name's panel, dark stone: within the gable and clear of its coping — a long name is set smaller to fit it)
  const pw = NAME_PANEL.w / 2, py0 = wall + NAME_PANEL.y0, py1 = wall + NAME_PANEL.y1;
  f.col('#2f2b28'); f.box(x1 - 0.02, py0, -pw, x1 + 0.04, py1, pw);
  stoneD(f); f.box(x1 - 0.02, py0 - 0.11, -pw - 0.12, x1 + 0.08, py0, pw + 0.12); f.box(x1 - 0.02, py1, -pw - 0.12, x1 + 0.08, py1 + 0.11, pw + 0.12);
  for (const side of [-1, 1]) {
    // (the coping: along the gable's edge only — the porch's roof behind it is slate)
    // (seated on the gable's edge, its underside 10 cm into it: no gap under it)
    const yEdge = z => wall + (apex - wall) * (1 - Math.abs(z) / hf), foot = hf + 0.2;
    const lo = [[x1 - 0.35, yEdge(foot) - 0.1, side * foot], [x1 + 0.2, yEdge(foot) - 0.1, side * foot], [x1 + 0.2, apex - 0.1, 0], [x1 - 0.35, apex - 0.1, 0]], hi = lo.map(p => [p[0], p[1] + 0.4, p[2]]);
    stone(f); solid(f, lo, hi);
    for (let k = 1; k < 6; k++) { const t = k / 6, z = side * foot * (1 - t); f.sph(x1 + 0.22, yEdge(z) + 0.35, z, 0.12, 0.16, 0.12, 5, 3); }
    // its buttresses, a pinnacle on each
    stone(f); f.box(x1 - 0.7, 0, side < 0 ? -hf - 0.5 : hf - 0.2, x1 + 0.45, wall - 0.6, side < 0 ? -hf + 0.2 : hf + 0.5);
    pinnacle(f, x1 - 0.12, wall - 0.6, side * (hf + 0.15), 0.62, 1.8, 2.4);
  }
  pinnacle(f, x1 - 0.07, apex - 0.1, 0, 0.5, 1.0, 1.6);   // (its shaft rising out of the coping's ridge, not stood on its point)
  // its slate roof behind the gable
  for (const side of [-1, 1]) {
    const q = [[x0, wall - 0.05, side * (hf + 0.25)], [x1, wall - 0.05, side * (hf + 0.25)], [x1, apex + 0.1, 0], [x0, apex + 0.1, 0]];
    slate(f); flat(f, q, true);
    oak(f, C.oakD); flat(f, q.map(p => [p[0], p[1] - 0.06, p[2]]), false);
  }
  // inside it: an oak ceiling over the door's arch, a lantern hung from it
  oak(f, C.oakD); f.box(x0, ceil, -side0, back, ceil + 0.1, side0);
  const lx = (x0 + back) / 2;
  f.col(C.iron); f.rod([lx, ceil, 0], [lx, 4.3, 0], 0.02, 4); f.box(lx - 0.2, 4.2, -0.2, lx + 0.2, 4.3, 0.2); f.cyl(lx, 0, 0.26, 3.7, 4.2, 4, 0.04);
  f.glass(C.glow, 2); f.box(lx - 0.18, 3.75, -0.17, lx + 0.18, 4.17, 0.17);
  // the threshold: a stone step flush with the flags, worn smooth
  stone(f); f.box(x0, -0.02, -DOOR - 0.3, x1 + 0.6, 0.03, DOOR + 0.3);
  return { panel: [x1 + 0.06, wall + (NAME_PANEL.y0 + NAME_PANEL.y1) / 2, 0], name };
}
/** The hall's oak doors, shut as every building's entrance is: they slide apart into the wall's thickness when someone
 *  comes up to them (render/buildings.js doorsTick opens the hall's building's entrance; each leaf's vertices carry how
 *  far it slides — aH, the frame's f in the world — scaled by how far it stands open). A stone transom over them, the
 *  carved oak tympanum in the arch's head. fu: the frame's f in the world. */
function doors(f, fu) {
  const a = H.s1 + 0.1, b = H.s1 + 0.24, top = DOOR_TOP - 0.08;
  for (const side of [-1, 1]) {
    f.ext.aH = [side * DOOR * fu[0], side * DOOR * fu[1]];
    const z0 = side < 0 ? -DOOR : 0.004, z1 = side < 0 ? -0.004 : DOOR, zc = (z0 + z1) / 2, hinge = side * (DOOR - 0.06), meet = side * 0.08;
    oak(f, '#5a3a22'); f.box(a, 0.01, z0, b, top, z1);
    oak(f, '#432717');   // (its frame of stiles and rails, standing off its boards both sides)
    for (const [x, d] of [[b, 0.03], [a, -0.03]]) {
      const xa = Math.min(x, x + d), xb = Math.max(x, x + d);
      f.box(xa, 0.01, z0, xb, 0.2, z1); f.box(xa, top - 0.16, z0, xb, top, z1); f.box(xa, 1.38, z0, xb, 1.5, z1);
      f.box(xa, 0.2, z0, xb, top - 0.16, z0 + 0.12); f.box(xa, 0.2, z1 - 0.12, xb, top - 0.16, z1);
    }
    f.col(C.iron);   // (strap hinges across it from its hinge side, a ring handle by the meeting stiles, studs)
    for (const y of [0.45, 2.3]) { f.box(b, y, Math.min(hinge, zc), b + 0.05, y + 0.08, Math.max(hinge, zc)); f.sph(b + 0.03, y + 0.04, zc, 0.05, 0.07, 0.05, 5, 3); }
    f.box(b + 0.03, 0.9, meet - 0.05, b + 0.045, 1.12, meet + 0.05);                                             // (the handle's plate)
    rodLine(f, ring([b + 0.056, 0.86, meet], [0, 0, 1], [0, 1, 0], 0.09, 10), 0.014, 3);                         // (its ring)
    for (const y of [0.75, 1.0, 1.85, 2.1]) for (let k = 1; k < 4; k++) f.sph(b + 0.012, y, z0 + (z1 - z0) * k / 4, 0.022, 0.022, 0.022, 4, 2);
  }
  f.ext.aH = [0, 0];
  stone(f); f.box(H.s1, top, -DOOR, so1, DOOR_TOP + 0.1, DOOR);   // (the transom)
  const arch = archCurve(2 * DOOR, DOOR_RISE, 8), y0 = DOOR_TOP + 0.1;
  oak(f, '#4e301b');
  poly(f, arch.map(([z, v]) => [b, DOOR_TOP + v, z]).reverse(), [1, 0, 0]);
  poly(f, arch.map(([z, v]) => [a, DOOR_TOP + v, z]), [-1, 0, 0]);
  // its carving: a gilded roundel with the scales of debate, a trefoil arch over it
  const cy = y0 + (DOOR_RISE * 2 * DOOR) * 0.42;
  f.col(C.gold);
  rodLine(f, ring([b + 0.02, cy, 0], [0, 0, 1], [0, 1, 0], 0.42, 20), 0.03, 4);
  f.rod([b + 0.03, cy - 0.28, 0], [b + 0.03, cy + 0.26, 0], 0.02, 4); f.rod([b + 0.03, cy + 0.18, -0.26], [b + 0.03, cy + 0.18, 0.26], 0.018, 4);
  for (const z of [-0.24, 0.24]) { f.rod([b + 0.03, cy + 0.18, z], [b + 0.03, cy - 0.04, z], 0.008, 3); f.cyl(b + 0.03, z, 0.09, cy - 0.08, cy - 0.04, 8, 0.04); }   // (its pans)
  oak(f, '#3a2416'); rodLine(f, archCurve(1.6, 0.75, 8).map(([z, v]) => [b + 0.015, y0 + 0.1 + v, z]), 0.03, 4);
}
/** The octagonal stair turret at the front west corner. */
function turret(f) {
  const cs = so1 - 0.75, cf = -fo - 0.85;   // (it stands outside the corner: nothing of it inside the chamber)
  brick(f); f.cyl(cs, cf, 1.45, 1.0, 17.5, 8, 1.45, false);
  stone(f);
  f.cyl(cs, cf, 1.62, 0, 1.0, 8, 1.62, true);
  for (const y of [4.1, W - 0.42, 17.2]) f.cyl(cs, cf, 1.58, y, y + 0.34, 8, 1.58, true);
  // slit windows up its turn, each in the middle of one of its free faces, stone-framed: an octagon's faces lie at the
  // lathe's angles (k + ½)·45° (FB.lathe: x + r·sin θ, z + r·cos θ), r·cos 22.5° out from its middle — a box turned to
  // that angle (its z out of the face) lies flat on it
  const ap = 1.45 * Math.cos(Math.PI / 8);
  for (const [k, y] of [[1, 2.3], [2, 6.0], [3, 9.25], [4, 13.0]]) {
    const th = (k + 0.5) * Math.PI / 4, ox = Math.sin(th), oz = Math.cos(th), at = d => [cs + ox * (ap + d), cf + oz * (ap + d)];
    let [x, z] = at(0.02); f.col(C.glassOut, 0, 12); f.boxC(x, y + 0.7, z, 0.09, 0.62, 0.03, th);          // (the glass, 5 cm proud)
    stone(f);
    [x, z] = at(0.05);
    for (const dx of [-0.15, 0.15]) { f.push(x, 0, z, th); f.box(dx - 0.06, y - 0.02, -0.05, dx + 0.06, y + 1.42, 0.05); f.pop(); }   // (its jambs)
    f.boxC(x, y + 0.02, z, 0.24, 0.08, 0.06, th); f.boxC(x, y + 1.42, z, 0.24, 0.09, 0.06, th);                                  // (its sill and lintel)
  }
  // a parapet of little gables round its top, the slate spirelet, a finial
  stone(f); f.cyl(cs, cf, 1.7, 17.5, 18.3, 8, 1.7, true);
  slate(f); f.cyl(cs, cf, 1.58, 18.3, 24.6, 8, 0.05);
  f.col(C.lead); f.cyl(cs, cf, 1.02, 20.6, 20.8, 8, 0.98);
  f.col(C.gold); f.sph(cs, 24.75, cf, 0.14, 0.18, 0.14, 6, 4); f.col(C.iron); f.rod([cs, 24.6, cf], [cs, 25.9, cf], 0.03, 4);
}
/** The clock tower: quoined corners, angle buttresses, bands, traceried stages, clocks in stone surrounds, a louvred belfry,
 *  a pierced parapet with pinnacles, a banded spire with lucarnes, a gilded vane. Returns where its clocks are. */
function tower(f) {
  const s0 = T.s0, s1 = T.s1, f0 = T.f0, f1 = T.f1, cs = (s0 + s1) / 2, cf = (f0 + f1) / 2, hs = (s1 - s0) / 2, hf = (f1 - f0) / 2;
  stone(f); f.box(s0 - 0.18, 0, f0, s1 + 0.18, 1.15, f1 + 0.18);
  brick(f); f.box(s0, 1.15, f0, s1, T.shaft, f1);
  stone(f);
  for (const y of [8.5, 17.5, 23.6]) f.box(s0 - 0.14, y, f0 - 0.05, s1 + 0.14, y + 0.35, f1 + 0.14);
  f.box(s0 - 0.25, T.shaft - 0.4, f0 - 0.25, s1 + 0.25, T.shaft, f1 + 0.25);
  // quoins: long and short stones up its free corners, alternately
  for (const [s, fz] of [[s1, f1], [s0, f1], [s1, f0]]) for (let y = 1.15, k = 0; y < T.shaft - 0.6; y += 0.55, k++) {
    const ls = k % 2 ? 0.7 : 0.4, lf = k % 2 ? 0.4 : 0.7, ss = Math.sign(s - cs), sf = Math.sign(fz - cf);
    f.box(Math.min(s, s - ss * ls), y, Math.min(fz - sf * 0.02, fz + sf * 0.03), Math.max(s, s - ss * ls), y + 0.5, Math.max(fz - sf * 0.02, fz + sf * 0.03));
    f.box(Math.min(s - ss * 0.02, s + ss * 0.03), y, Math.min(fz, fz - sf * lf), Math.max(s - ss * 0.02, s + ss * 0.03), y + 0.5, Math.max(fz, fz - sf * lf));
  }
  // traceried windows on its free faces, two stages
  for (const [y0, y1, w] of [[10.0, 14.6, 1.4], [18.4, 21.6, 1.2]]) {
    tracery(f, { s: s1, fz: cf, u: [0, 1], n: [1, 0], w, y0, y1, outer: GLASS_OUT, inner: null });
    tracery(f, { s: cs, fz: f1, u: [-1, 0], n: [0, 1], w, y0, y1, outer: GLASS_OUT, inner: null });
  }
  // the belfry: inset, a pair of tall louvred lancets on every face under hood moulds
  const b0 = T.shaft, b1 = T.belfry, ins = 0.35;
  brick(f); f.box(s0 + ins, b0, f0 + ins, s1 - ins, b1, f1 - ins);
  stone(f);
  for (const [sx, dx] of [[s0 + ins, 1], [s1 - ins, -1]]) for (const [fz, dz] of [[f0 + ins, 1], [f1 - ins, -1]]) f.box(Math.min(sx - dx * 0.1, sx + dx * 0.7), b0, Math.min(fz - dz * 0.1, fz + dz * 0.7), Math.max(sx - dx * 0.1, sx + dx * 0.7), b1, Math.max(fz - dz * 0.1, fz + dz * 0.7));
  const faces = [[[1, 0], s1 - ins, cf, [0, 1]], [[-1, 0], s0 + ins, cf, [0, 1]], [[0, 1], cs, f1 - ins, [1, 0]], [[0, -1], cs, f0 + ins, [1, 0]]];
  for (const [n, sx, fz, u] of faces) for (const off of [-0.9, 0.9]) {
    const P = (along, y, o) => [sx + u[0] * (along + off) + n[0] * o, y, fz + u[1] * (along + off) + n[1] * o];
    const arch = archCurve(1.25, 0.9, 6);
    f.col('#1b1d21'); poly(f, [P(-0.62, b0 + 0.9, 0.02), P(0.62, b0 + 0.9, 0.02), ...arch.slice().reverse().map(([a, v]) => P(a, b0 + 4.8 + v, 0.02))], [n[0], 0, n[1]]);
    f.col(C.lead); for (let k = 0; k < 7; k++) { const y = b0 + 1.2 + k * 0.56; const a = P(-0.58, y, 0.05), c = P(0.58, y + 0.1, 0.14); f.box(Math.min(a[0], c[0]), y, Math.min(a[2], c[2]), Math.max(a[0], c[0]), y + 0.1, Math.max(a[2], c[2])); }
    stone(f); rodLine(f, arch.map(([a, v]) => P(a, b0 + 4.8 + v, 0.06)), 0.09, 4);
    f.rod(P(-0.66, b0 + 0.9, 0.06), P(-0.66, b0 + 4.8, 0.06), 0.09, 4); f.rod(P(0.66, b0 + 0.9, 0.06), P(0.66, b0 + 4.8, 0.06), 0.09, 4);
    rodLine(f, archCurve(1.6, 0.8, 6).map(([a, v]) => P(a, b0 + 4.75 + v, 0.16)), 0.08, 4);
  }
  // the corbel table, the pierced parapet and its pinnacles
  stone(f);
  for (let k = 0; k < 9; k++) { const t = (k + 0.5) / 9; f.box(s0 + t * (s1 - s0) - 0.12, b1 - 0.5, f1 - 0.05, s0 + t * (s1 - s0) + 0.12, b1, f1 + 0.2); f.box(s1 - 0.05, b1 - 0.5, f0 + t * (f1 - f0) - 0.12, s1 + 0.2, b1, f0 + t * (f1 - f0) + 0.12); f.box(s0 - 0.2, b1 - 0.5, f0 + t * (f1 - f0) - 0.12, s0 + 0.05, b1, f0 + t * (f1 - f0) + 0.12); f.box(s0 + t * (s1 - s0) - 0.12, b1 - 0.5, f0 - 0.2, s0 + t * (s1 - s0) + 0.12, b1, f0 + 0.05); }
  f.box(s0 - 0.2, b1, f0 - 0.2, s1 + 0.2, b1 + 0.3, f1 + 0.2);
  for (const [a, b] of [[[s0 - 0.2, f1], [s1 + 0.2, f1]], [[s0 - 0.2, f0], [s1 + 0.2, f0]], [[s1, f0 - 0.2], [s1, f1 + 0.2]], [[s0, f0 - 0.2], [s0, f1 + 0.2]]]) {
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
    f.box(x0 - (x0 === x1 ? 0.2 : 0), b1 + 0.3, z0 - (z0 === z1 ? 0.2 : 0), x1 + (x0 === x1 ? 0.05 : 0), b1 + 1.25, z1 + (z0 === z1 ? 0.05 : 0));
  }
  for (const [s, fz] of [[s0, f0], [s0, f1], [s1, f0], [s1, f1]]) pinnacle(f, s, b1 + 0.3, fz, 0.78, 1.9, 3.0);
  for (const [s, fz] of [[cs, f1 + 0.05], [cs, f0 - 0.05], [s1 + 0.05, cf], [s0 - 0.05, cf]]) pinnacle(f, s, b1 + 1.25, fz, 0.4, 0.5, 1.4);
  // the octagonal slate spire, banded, its lucarnes, the vane
  slate(f); f.lathe(cs, cf, [[Math.min(hs, hf) - 0.2, b1 + 0.3], [0.08, T.spire - 2]], 8, Math.PI / 8, Math.PI / 8 + Math.PI * 2);
  f.col(C.slateL); for (const k of [0.25, 0.5, 0.72]) { const y = b1 + 0.3 + (T.spire - 2 - b1 - 0.3) * k, r = (Math.min(hs, hf) - 0.2) * (1 - k) + 0.08 * k; f.lathe(cs, cf, [[r + 0.04, y], [r - 0.08, y + 0.45]], 8, Math.PI / 8, Math.PI / 8 + Math.PI * 2); }
  for (const [n, u] of [[[1, 0], [0, 1]], [[0, 1], [1, 0]], [[-1, 0], [0, 1]], [[0, -1], [1, 0]]]) {
    const r = Math.min(hs, hf) - 0.6, x = cs + n[0] * r, z = cf + n[1] * r;
    stone(f); f.box(x - 0.45 * Math.abs(u[0]) - 0.2 * Math.abs(n[0]), b1 + 1.4, z - 0.45 * Math.abs(u[1]) - 0.2 * Math.abs(n[1]), x + 0.45 * Math.abs(u[0]) + 0.2 * Math.abs(n[0]), b1 + 3.0, z + 0.45 * Math.abs(u[1]) + 0.2 * Math.abs(n[1]));
    f.col('#1b1d21'); f.box(x - 0.25 * Math.abs(u[0]) + 0.21 * n[0], b1 + 1.6, z - 0.25 * Math.abs(u[1]) + 0.21 * n[1], x + 0.25 * Math.abs(u[0]) + 0.22 * n[0], b1 + 2.7, z + 0.25 * Math.abs(u[1]) + 0.22 * n[1]);
    slate(f); f.cyl(x, z, 0.62, b1 + 3.0, b1 + 4.3, 4, 0.02);
  }
  f.col(C.gold); f.rod([cs, T.spire - 2.2, cf], [cs, T.spire + 0.8, cf], 0.05, 5); f.sph(cs, T.spire - 0.6, cf, 0.22, 0.22, 0.22, 8, 5);
  f.box(cs - 0.9, T.spire + 0.4, cf - 0.04, cs + 0.9, T.spire + 0.55, cf + 0.04); f.box(cs + 0.55, T.spire + 0.3, cf - 0.04, cs + 0.95, T.spire + 0.7, cf + 0.04);
  f.rod([cs - 0.6, T.spire - 0.1, cf], [cs + 0.6, T.spire - 0.1, cf], 0.02, 4); f.rod([cs, T.spire - 0.1, cf - 0.6], [cs, T.spire - 0.1, cf + 0.6], 0.02, 4);
  // its clocks: a dial in a square stone surround with a little gable over it (the hands: meshes of their own)
  const clocks = [], cy = 26.4, r = 1.55;
  for (const [n, sx, fz] of [[[1, 0], s1, cf], [[-1, 0], s0, cf], [[0, 1], cs, f1], [[0, -1], cs, f0]]) {
    const at = (a, rr, o) => [sx + n[0] * o + (n[1] ? Math.sin(a) * rr * n[1] : 0), cy + Math.cos(a) * rr, fz + n[1] * o + (n[0] ? -Math.sin(a) * rr * n[0] : 0)];
    const sq = (h, o) => [at(-Math.PI / 4, h * Math.SQRT2, o), at(Math.PI / 4, h * Math.SQRT2, o), at(3 * Math.PI / 4, h * Math.SQRT2, o), at(5 * Math.PI / 4, h * Math.SQRT2, o)];
    stone(f); poly(f, sq(r + 0.45, 0.05).reverse(), [n[0], 0, n[1]]);
    const g0 = at(-Math.PI / 2, r + 0.45, 0.05), g1 = at(Math.PI / 2, r + 0.45, 0.05);   // (a gablet over the surround)
    poly(f, [[g0[0], cy + r + 0.45, g0[2]], [g1[0], cy + r + 0.45, g1[2]], [(g0[0] + g1[0]) / 2, cy + r + 1.35, (g0[2] + g1[2]) / 2]].reverse(), [n[0], 0, n[1]]);
    f.col(C.dial, 0, 2); poly(f, Array.from({ length: 24 }, (_, k) => at(k / 24 * Math.PI * 2, r, 0.09)).reverse(), [n[0], 0, n[1]]);
    f.col(C.iron); for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; f.rod(at(a, r * 0.8, 0.1), at(a, r * 0.95, 0.1), k % 3 ? 0.025 : 0.05, 3); }
    f.col(C.gold); for (let k = 0; k < 24; k++) { const a0 = k / 24 * Math.PI * 2, a1 = (k + 1) / 24 * Math.PI * 2; f.rod(at(a0, r, 0.1), at(a1, r, 0.1), 0.05, 3); }
    clocks.push({ c: at(0, 0, 0.14), n });
  }
  return clocks;
}
/** The flèche on the ridge: a lead base, an open octagonal stage of louvred arches, a verdigris copper spirelet, a vane. */
function lantern(f) {
  const s = DEB_LANTERN.s, rr = DEB_LANTERN.w / 2 + 0.3, y0 = R - 1.0, y1 = R + 1.2, y2 = y1 + DEB_LANTERN.h;
  f.col(C.lead); f.cyl(s, 0, rr + 0.2, y0, y1, 8, rr + 0.2);
  f.cyl(s, 0, rr + 0.35, y1 - 0.1, y1 + 0.12, 8, rr + 0.35);
  for (let k = 0; k < 8; k++) {
    const a0 = k / 8 * Math.PI * 2 + Math.PI / 8, a1 = (k + 1) / 8 * Math.PI * 2 + Math.PI / 8, am = (a0 + a1) / 2;
    const p0 = [s + Math.cos(a0) * rr, 0, Math.sin(a0) * rr], p1 = [s + Math.cos(a1) * rr, 0, Math.sin(a1) * rr], n = [Math.cos(am), 0, Math.sin(am)];
    f.col(C.lead); f.cyl(p0[0], p0[2], 0.12, y1, y2, 6);   // (its posts)
    f.col('#1b1d21'); poly(f, [[p0[0], y1 + 0.2, p0[2]], [p1[0], y1 + 0.2, p1[2]], [p1[0], y2 - 0.9, p1[2]], [(p0[0] + p1[0]) / 2, y2 - 0.35, (p0[2] + p1[2]) / 2], [p0[0], y2 - 0.9, p0[2]]].map(p => [p[0] - n[0] * 0.05, p[1], p[2] - n[2] * 0.05]), n);
    f.col(C.lead); for (let q = 0; q < 6; q++) { const y = y1 + 0.4 + q * 0.45; f.rod([p0[0] + n[0] * 0.02, y, p0[2] + n[2] * 0.02], [p1[0] + n[0] * 0.02, y, p1[2] + n[2] * 0.02], 0.04, 3); }
  }
  f.col(C.lead); f.cyl(s, 0, rr + 0.3, y2, y2 + 0.4, 8, rr + 0.3);
  f.col(C.copper); f.lathe(s, 0, [[rr + 0.2, y2 + 0.4], [0.06, y2 + DEB_LANTERN.spire]], 8, Math.PI / 8, Math.PI / 8 + Math.PI * 2);
  f.col(C.gold); f.sph(s, y2 + DEB_LANTERN.spire + 0.15, 0, 0.18, 0.18, 0.18, 8, 5); f.rod([s, y2 + DEB_LANTERN.spire, 0], [s, y2 + DEB_LANTERN.spire + 1.4, 0], 0.04, 4);
  f.box(s - 0.7, y2 + DEB_LANTERN.spire + 1.0, -0.03, s + 0.7, y2 + DEB_LANTERN.spire + 1.12, 0.03);
}
/** The back corners: a clasping pier round each — ashlar plinth, brick, the sill course and cornice carried round it,
 *  a dressed stone stage rising past the parapet as the gable coping's foot, a capping slab — and one pinnacle standing
 *  on it. */
function corners(f) {
  const top = W + PAR + 0.35;
  for (const side of [-1, 1]) {
    const s0 = so0 - 0.75, s1 = so0 + 0.85, z0 = Math.min(side * (fo - 0.85), side * (fo + 0.75)), z1 = Math.max(side * (fo - 0.85), side * (fo + 0.75));
    const grow = (d, y0, y1) => f.box(s0 - d, y0, z0 - d, s1 + d, y1, z1 + d);
    stone(f); grow(0.08, 0, 1.15);
    brick(f); grow(0, 1.15, W - 0.42);
    stone(f); grow(0.05, 4.07, 4.38); grow(0.08, W - 0.42, W); grow(0, W, top); grow(0.1, top, top + 0.16);
    pinnacle(f, (s0 + s1) / 2, top + 0.16, (z0 + z1) / 2, 1.0, 1.7, 3.2);
  }
}

// ------------------------------------------------------------------ inside
/** Tall carved bays on the end wall. Keep the centre free for the actual hanging screen
 *  (and the aisle behind the dais clear); everything is batched into the hall's oak shell. */
function chamberWall(f) {
  f.push(si0 + .08, 0, 0, Math.PI / 2);
  for (const y of [1.12, 2.422, 7.88, 8.17]) {
    oak(f, C.oakD); f.box(-9.5, y, 0, 9.5, y + .113, .088);
    f.col('#b77f44'); f.box(-9.5, y + .08, .088, 9.5, y + .11, .106);
  }
  for (let i = -8; i < 8; i++) {
    const x = (i + .5) * 1.174;
    oak(f, '#85492c'); f.box(x - .52, .298, 0, x + .52, 1.052, .038);
    oak(f, '#54301e'); f.box(x - .446, .374, .038, x + .446, .979, .059);
    lancet(f, x, 1.287, 0, .932, 1.079);
  }
  // Under the picture: a shallow fan of organ-pipe mouldings rising behind the chair.
  for (let i = -7; i <= 7; i++) {
    const x = .318 * i, h = 4.19 - .124 * Math.abs(i);
    oak(f, '#50291a'); f.box(x - .133, 2.54, 0, x + .133, h, .069);
    oak(f, C.oakL); f.box(x - .065, 2.54, .069, x + .065, h - .032, .102);
    f.col(C.gold).box(x - .134, h - .031, .067, x + .134, h, .109);
  }
  for (const side of [-1, 1]) {
    const x = side * 5.93;
    // A tall textile between slender paired arches and two lanterns.
    for (const u of [3.456, 4.531, 7.324, 8.398]) lancet(f, side * u, 2.664, 0, .957, 5.053, '#603320');
    oak(f, C.oakD); f.box(x - .115, 7.281, 0, x + .115, 7.637, .215);
    standard(f, x, 7.457, .195, 1.586, 4.609);
    for (const offset of [2.77, 9.182]) {
      f.push(side * offset);
      oak(f, C.oakD); f.box(-.177, .18, 0, .177, 8.274, .175);
      oak(f, C.oakL); f.box(-.089, .215, .175, .089, 8.18, .206);
      for (const y of [.323, 2.377, 7.822]) {
        oak(f); f.box(-.239, y, 0, .239, y + .195, .247);
        f.col(C.gold).box(-.243, y + .195, 0, .243, y + .23, .25);
      }
      f.col(C.iron).box(-.046, 3.681, .202, .046, 3.773, .434);
      f.col(C.gold).lathe(0, .438, [[0, 3.496], [.084, 3.628], [.064, 3.734], [.19, 3.889], [.19, 3.95]], 8);
      f.col(C.glow, 0, 2).cyl(0, .438, .153, 3.948, 4.479, 8, .179, false);
      f.col(C.iron);
      for (const s of [-1, 1]) f.box(.12 * s - .018, 3.923, .523, .12 * s + .018, 4.49, .577);
      f.col(C.gold).lathe(0, .438, [[.216, 4.479], [.219, 4.551], [.056, 4.671], [0, 4.802]], 8);
      f.pop();
    }
  }
  f.pop();
}


function interior(f) {
  // dressed limestone over oak panelling with its grain (stiles, rails, a cornice), stone wall shafts
  f.col(C.plaster, 0, SURFACE.ashlar);
  f.box(si0, 0, -H.f1, si1, W, -fi); f.box(si0, 0, fi, si1, W, H.f1);
  f.box(H.s0, 0, -fi, si0, W, fi);
  f.box(si1, 0, -fi, H.s1, W, -DOOR); f.box(si1, 0, DOOR, H.s1, W, fi);
  const panel = (x0, z0, x1, z1, h) => {
    oak(f); f.box(x0, 0, z0, x1, h, z1);
    oak(f, C.oakD); f.box(Math.min(x0, x1) - 0.03, h - 0.12, Math.min(z0, z1) - 0.03, Math.max(x0, x1) + 0.03, h + 0.06, Math.max(z0, z1) + 0.03);
    f.box(Math.min(x0, x1) - 0.02, 0, Math.min(z0, z1) - 0.02, Math.max(x0, x1) + 0.02, 0.18, Math.max(z0, z1) + 0.02);
  };
  panel(si0 + 0.06, -fi + 0.06, si1 - 0.06, -fi, 3.6); panel(si0 + 0.06, fi - 0.06, si1 - 0.06, fi, 3.6);
  panel(si1 - 0.06, -fi, si1, -DOOR - 0.15, 3.6); panel(si1 - 0.06, DOOR + 0.15, si1, fi, 3.6);
  // behind the dais: panelling up to 8.4 m, crested
  panel(si0, -9.5, si0 + 0.08, 9.5, 8.4);
  oak(f, C.oakD); for (let z = -9.3; z <= 9.3; z += 0.62) f.box(si0 + 0.05, 8.46, z - 0.14, si0 + 0.14, 8.85, z + 0.14);
  oak(f, C.oakL);
  // (the panels' stiles and rails, standing on the panelling's face: it is 6 cm off the wall)
  const onPanel = (side, d) => [Math.min(side * (fi - 0.06), side * (fi - 0.06 - d)), Math.max(side * (fi - 0.06), side * (fi - 0.06 - d))];
  for (let s = si0 + 1.0; s < si1 - 0.5; s += 1.05) for (const side of [-1, 1]) { const [z0, z1] = onPanel(side, 0.035); f.box(s - 0.05, 0.25, z0, s + 0.05, 3.45, z1); }
  for (let s = si0 + 1.0; s < si1 - 0.5; s += 1.05) for (const side of [-1, 1]) for (const y of [1.2, 2.4]) { const [z0, z1] = onPanel(side, 0.025); f.box(s, y - 0.03, z0, s + 1.0, y + 0.03, z1); }
  chamberWall(f);
  // stone wall shafts at each truss, a carved corbel at the top; a brass sconce on each
  for (const s of buttressS) for (const side of [-1, 1]) {
    if (s < si0 + 0.3 || s > si1 - 0.3) continue;
    stoneD(f);
    f.cyl(s, side * (fi - 0.12), 0.16, 3.7, 8.2, 8);
    f.box(s - 0.24, 8.2, side * fi - side * 0.4 - 0.18, s + 0.24, 8.55, side * fi - side * 0.4 + 0.18);
    const zs = side * (fi - 0.3), zo = side * (fi - 0.55);
    f.col(C.gold); f.box(s - 0.05, 5.3, Math.min(zs, side * (fi - 0.12)), s + 0.05, 5.4, Math.max(zs, side * (fi - 0.12)));
    for (const ds of [-0.22, 0.22]) { f.col(C.gold); f.rod([s, 5.35, zs], [s + ds, 5.6, zo], 0.02, 4); f.cyl(s + ds, zo, 0.05, 5.6, 5.64, 8); f.col('#efe6cf'); f.cyl(s + ds, zo, 0.022, 5.64, 5.82, 6); f.col(C.glow, 0, 2); f.sph(s + ds, 5.87, zo, 0.03, 0.05, 0.03, 5, 3); }
  }
  trusses(f);
  gallery(f);
  // the doorway's oak frame inside
  oak(f, C.oakD); f.box(si1 - 0.2, 0, -DOOR - 0.15, si1, 3.1, -DOOR); f.box(si1 - 0.2, 0, DOOR, si1, 3.1, DOOR + 0.15);
}
/** The open hammerbeam roof: at each bay a truss either side, purlins between, a ridge beam. */
/** A face seen from both sides (cloth). */
function twoSided(f, pts, n) { poly(f, pts, n); poly(f, [...pts].reverse(), n.map(v => -v)); }
/** A swag of cloth slung along s from sa to sb under a brace at height y, in the plane f = z (side: which side of the
 *  hall): its top sagging between its ends, deepest in the middle, its lower edge drawn in towards the hall a little,
 *  a gold fringe along it. */
function swag(f, sa, sb, y, z, side) {
  const n = 14, top = [], bot = [], fr = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, s = sa + (sb - sa) * u, sag = 0.55 * 4 * u * (1 - u), drop = 0.32 + 0.62 * Math.sin(Math.PI * u), zi = z - side * 0.18 * Math.sin(Math.PI * u);
    top.push([s, y - sag, z]); bot.push([s, y - sag - drop, zi]); fr.push([s, y - sag - drop - 0.09, zi]);
  }
  for (let i = 0; i < n; i++) {
    f.col('#6e1420'); twoSided(f, [top[i], top[i + 1], bot[i + 1], bot[i]], faceNormal([top[i], top[i + 1], bot[i + 1], bot[i]]));
    f.col(C.gold); twoSided(f, [bot[i], bot[i + 1], fr[i + 1], fr[i]], faceNormal([bot[i], bot[i + 1], fr[i + 1], fr[i]]));
  }
}
/** A tail of the drapes hanging at a brace: a narrow fall of cloth, gathered at its top, a gold tassel at its foot. */
function tail(f, s, y, z, side) {
  const L = 1.9, w0 = 0.16, w1 = 0.3, P = [[s - w0, y + 0.05, z], [s + w0, y + 0.05, z], [s + w1, y - L, z - side * 0.05], [s - w1, y - L + 0.25, z - side * 0.05]];
  f.col('#6e1420'); twoSided(f, P, faceNormal(P));
  f.col(C.gold);
  f.box(s - w0 - 0.03, y - 0.06, z - 0.05, s + w0 + 0.03, y + 0.06, z + 0.05);   // (its gathering band)
  f.cyl(s, z - side * 0.05, 0.015, y - L + 0.1, y - L - 0.05, 6); f.lathe(s, z - side * 0.05, [[0.03, y - L - 0.05], [0.07, y - L - 0.14], [0.08, y - L - 0.3], [0.0, y - L - 0.34]], 10);
}
function trusses(f) {
  const hb = 12.4, hbY = W, colY = 19.4, colZ = fi * (R - 0.5 - colY) / (R - 0.5 - W), anchors = [];   // (the hammerbeam's end, the collar's height and half length)
  const rafterAt = z => roofUnder(z) - 0.08;
  for (const s of buttressS) {
    if (s < si0 + 0.3 || s > si1 - 0.3) continue;
    oak(f, '#5c3a21');
    for (const side of [-1, 1]) {
      const z = v => side * v;
      f.box(s - 0.16, 8.55, z(fi - 0.38) - 0.17, s + 0.16, hbY, z(fi - 0.38) + 0.17);                         // the wall post
      f.box(s - 0.16, hbY, Math.min(z(fi), z(hb)), s + 0.16, hbY + 0.42, Math.max(z(fi), z(hb)));              // the hammerbeam
      f.box(s - 0.14, hbY + 0.42, z(hb) - 0.14, s + 0.14, rafterAt(hb), z(hb) + 0.14);                         // the hammer post
      const brace = (p0, p1, c, n = 6) => { let a = p0; for (let i = 1; i <= n; i++) { const t = i / n, q = [s, (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1], (1 - t) * (1 - t) * p0[2] + 2 * (1 - t) * t * c[2] + t * t * p1[2]]; f.rod(a, q, 0.12, 5); a = q; } };
      brace([s, 8.7, z(fi - 0.4)], [s, hbY, z(hb + 0.2)], [s, hbY - 0.2, z(fi - 0.4)]);
      const p0 = [s, rafterAt(hb) - 0.35, z(hb)], p1 = [s, colY, z(colZ)], mid = [s, (p0[1] + p1[1]) / 2 - 1.6, z((hb + colZ) / 2 - 1.2)];
      brace(p0, p1, mid, 8);
      solid(f, [[s - 0.13, rafterAt(fi) - 0.35, z(fi)], [s + 0.13, rafterAt(fi) - 0.35, z(fi)], [s + 0.13, R - 0.9, 0], [s - 0.13, R - 0.9, 0]], [[s - 0.13, rafterAt(fi), z(fi)], [s + 0.13, rafterAt(fi), z(fi)], [s + 0.13, R - 0.5, 0], [s - 0.13, R - 0.5, 0]]);
      f.col(C.gold); f.cyl(s, z(hb), 0.12, hbY - 0.55, hbY, 8, 0.2); f.sph(s, hbY - 0.6, z(hb), 0.09, 0.12, 0.09, 6, 4); oak(f, '#5c3a21');
    }
    f.box(s - 0.15, colY, -colZ, s + 0.15, colY + 0.4, colZ);   // the collar
    // where its curved braces hold the drapes (each side, part way up)
    const t = 0.45, p0y = rafterAt(hb) - 0.35, p0z = hb, p1y = colY, p1z = colZ, cy = (p0y + p1y) / 2 - 1.6, cz = (hb + colZ) / 2 - 1.2;
    anchors.push({ s, y: (1 - t) ** 2 * p0y + 2 * (1 - t) * t * cy + t * t * p1y, z: (1 - t) ** 2 * p0z + 2 * (1 - t) * t * cz + t * t * p1z });
  }
  // the drapes (the product owner, 2026-12-04: "some kind of ceiling drapes to make it look more fancy, hanging from those
  // curved trusses"): down each side of the roof a swag of crimson cloth slung from brace to brace between each two
  // trusses, gold-fringed, a tail hanging at each brace with a gold tassel
  for (const side of [-1, 1]) for (let k = 0; k < anchors.length; k++) {
    const a = anchors[k], b = anchors[k + 1], z = side * a.z;
    if (b) swag(f, a.s + 0.16, b.s - 0.16, a.y, z, side);
    tail(f, a.s, a.y, side * (a.z - 0.22), side);
  }
  // purlins along the slopes, the ridge beam, the boarding between the rafters (oak)
  oak(f, '#5c3a21');
  for (const side of [-1, 1]) for (const k of [0.25, 0.5, 0.75]) {
    const z = side * fi * (1 - k), y = roofUnder(z) - 0.15;
    f.box(si0, y - 0.18, z - 0.13, si1, y + 0.06, z + 0.13);
  }
  f.box(si0, R - 0.95, -0.15, si1, R - 0.55, 0.15);
}
/** The minstrels' gallery over the door: an oak floor on carved brackets, a front of traceried panels, a rail. */
function gallery(f) {
  const s0 = si1 - 2.4, y = 4.3;
  oak(f, C.oakD); f.box(s0, y, -fi, si1, y + 0.35, fi);
  for (let z = -fi + 1.2; z < fi - 0.8; z += 2.6) solid(f, [[si1, y - 1.3, z - 0.12], [si1, y - 1.3, z + 0.12], [si1 - 0.06, y - 1.3, z + 0.12], [si1 - 0.06, y - 1.3, z - 0.12]], [[si1, y, z - 0.12], [si1, y, z + 0.12], [s0 + 0.3, y, z + 0.12], [s0 + 0.3, y, z - 0.12]]);
  oak(f); f.box(s0 - 0.04, y + 0.35, -fi, s0 + 0.08, y + 1.4, fi);
  oak(f, C.oakD); f.box(s0 - 0.08, y + 1.4, -fi, s0 + 0.12, y + 1.52, fi);
  f.col(C.oakD);   // (a traceried panel between each two muntins: a little pointed arch in each)
  for (let z = -fi + 0.5; z < fi - 0.4; z += 0.9) {
    f.box(s0 - 0.07, y + 0.35, z - 0.04, s0 - 0.04, y + 1.4, z + 0.04);
    rodLine(f, archCurve(0.7, 0.8, 5).map(([a, v]) => [s0 - 0.06, y + 0.95 + v, z + 0.45 + a]), 0.018, 3);
  }
}

// ------------------------------------------------------------------ the grounds
const G = -0.05;
/** A Victorian lamp post: a stepped base, a fluted shaft, a ladder bar, a lantern of four panes (lit after dark), its crown. */
function lamp(g, s, fz, h = 3.6) {
  g.col(C.iron);
  g.cyl(s, fz, 0.24, G, G + 0.18, 8); g.cyl(s, fz, 0.18, G + 0.18, G + 0.62, 8, 0.12);
  g.cyl(s, fz, 0.075, G + 0.62, G + h - 0.3, 8);
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.cyl(s + Math.cos(a) * 0.075, fz + Math.sin(a) * 0.075, 0.018, G + 0.8, G + h - 0.5, 4); }
  g.cyl(s, fz, 0.11, G + h - 0.45, G + h - 0.3, 8);
  g.box(s - 0.32, G + h - 0.62, fz - 0.025, s + 0.32, G + h - 0.56, fz + 0.025);   // (the ladder bar)
  g.cyl(s, fz, 0.13, G + h - 0.3, G + h - 0.24, 4, 0.2);
  g.col(C.glow, 0, 2); g.cyl(s, fz, 0.1, G + h - 0.2, G + h + 0.22, 4, 0.12);                   // (its light: lit after dark)
  g.glass(C.glow, 2); g.cyl(s, fz, 0.2, G + h - 0.24, G + h + 0.32, 4, 0.26);
  // its corner bars on the lantern's own corners (FB.lathe: x + r·sin θ, z + r·cos θ, θ every 90°), from the tray to the roof
  g.col(C.iron); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, sn = Math.sin(a), cs = Math.cos(a); g.rod([s + sn * 0.2, G + h - 0.25, fz + cs * 0.2], [s + sn * 0.26, G + h + 0.33, fz + cs * 0.26], 0.016, 4); }
  g.cyl(s, fz, 0.32, G + h + 0.32, G + h + 0.52, 4, 0.06); g.sph(s, G + h + 0.58, fz, 0.05, 0.08, 0.05, 5, 3);
  lampSpots.push([s, fz]);   // (its light on the ground after dark: build, render/lamp-light.js)
}
let lampSpots = [];
// Repeated flower drifts fitted to each strip between the walks.
function flowers(g, plants, s0, f0, s1, f1, seed) {
  g.col(C.soil); g.box(s0, G, f0, s1, G + 0.07, f1, 'b');
  const n = Math.max(1, Math.round((f1 - f0) / 1.8)), step = (f1 - f0) / n;
  for (let i = 0; i < n; i++) {
    const tint = FLOWERS[(Math.floor(Math.abs(seed)) + i) % FLOWERS.length];
    plants.add('border', (s0 + s1) / 2, G + .07, f0 + step * (i + .5), Math.PI / 2, tint, [step / 2, 1, s1 - s0]);
  }
}
/**
 * A lawn's walks and the gravel round where they meet (the product owner, 2026-12-04: the walks' edges ran on across the
 * round and its edge across the walks — "make sure those intersections are trimmed"): the round one surface; each walk
 * out from its rim to the lawn's edge, its end shaped to the rim (one height, no overlap); the stone edging round the
 * round in arcs between the walks, the walks' kerbs from the edging out — each meeting the other, neither crossing.
 */
function walksAndRound(g, L, plan, M1) {
  const ms = plan.ms, mf = plan.mf, R = plan.round.r, E = R + 0.1, Wk = DEB_WALK, K = 0.08, top = M1 + 0.03, kerbTop = M1 + 0.07, n = 10;
  g.col(C.gravel, 0, SURFACE.gravel); g.cyl(ms, mf, R, M1, top, 64);
  // (each walk a hair under the round, its end 4 cm in under the round's rim: no crack where the two meet)
  const arms = [{ d: [1, 0], len: L.s1 - ms }, { d: [-1, 0], len: ms - L.s0 }, { d: [0, 1], len: L.f1 - mf }, { d: [0, -1], len: mf - L.f0 }], wy = top - 0.008, rin = R - 0.04;
  for (const { d, len } of arms) {
    const [ds, df] = d, ps = -df, pf = ds, rim = [], out = [];
    for (let i = 0; i <= n; i++) {
      const w = -Wk + 2 * Wk * i / n, a = Math.sqrt(rin * rin - w * w);
      rim.push([ms + ds * a + ps * w, wy, mf + df * a + pf * w]); out.push([ms + ds * len + ps * w, wy, mf + df * len + pf * w]);
    }
    g.col(C.gravel, 0, SURFACE.gravel);
    for (let i = 0; i < n; i++) flat(g, [rim[i], rim[i + 1], out[i + 1], out[i]], true);
    poly(g, [[out[0][0], M1 - 0.02, out[0][2]], [out[n][0], M1 - 0.02, out[n][2]], out[n], out[0]], [ds, 0, df]);   // (its end at the lawn's edge)
    // its kerbs, from the round's edging out to the lawn's edge
    stone(g);
    for (const side of [-1, 1]) {
      const w0 = side * Wk, w1 = side * (Wk + K), a0 = Math.sqrt(R * R - (Wk + K) * (Wk + K)), p = (a, w) => [ms + ds * a + ps * w, mf + df * a + pf * w];
      const q = [p(a0, w0), p(len, w0), p(len, w1), p(a0, w1)], xs = q.map(v => v[0]), zs = q.map(v => v[1]);
      g.box(Math.min(...xs), G, Math.min(...zs), Math.max(...xs), kerbTop, Math.max(...zs));
    }
  }
  // the round's stone edging: an arc between each two walks, closed at its ends where it meets their kerbs
  stone(g);
  const half = Math.asin((Wk + K) / E), prof = [[E, G], [E, M1 + 0.06], [R, M1 + 0.06], [R, top]];
  for (let k = 0; k < 4; k++) {
    const a0 = k * Math.PI / 2 + half, a1 = (k + 1) * Math.PI / 2 - half;
    g.lathe(ms, mf, prof, 12, a0, a1);
    for (const a of [a0, a1]) { const at = (r, y) => [ms + r * Math.sin(a), y, mf + r * Math.cos(a)]; poly(g, [at(R, top), at(R, M1 + 0.06), at(E, M1 + 0.06), at(E, G)], a === a0 ? [-Math.cos(a), 0, Math.sin(a)] : [Math.cos(a), 0, -Math.sin(a)]); }   // (its ends closed)
  }
}
/** The sundial: an armillary sphere in bronze — its rings smooth and round — on a turned stone pedestal. */
function sundial(g, s, fz) {
  const b = G + 0.03, arc = (cx, cy, r, a0, a1, n = 6) => Array.from({ length: n + 1 }, (_, k) => { const a = a0 + (a1 - a0) * k / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
  // the pedestal, turned: a plinth with a rounded edge, a torus, a shaft swelling a little and narrowing, a moulded capital
  stone(g);
  g.lathe(s, fz, [[0.72, b], ...arc(0.66, b + 0.12, 0.06, 0, Math.PI / 2), [0.58, b + 0.18], ...arc(0.5, b + 0.24, 0.07, -Math.PI / 2, Math.PI / 2, 8),
    [0.4, b + 0.32], [0.32, b + 0.36], [0.3, b + 0.5], [0.305, b + 0.68], [0.28, b + 0.92], [0.3, b + 0.95], ...arc(0.34, b + 1.0, 0.05, -Math.PI / 2, Math.PI / 2, 6),
    [0.38, b + 1.05], [0.46, b + 1.08], ...arc(0.46, b + 1.12, 0.04, -Math.PI / 2, Math.PI / 2, 4), [0.4, b + 1.16], [0, b + 1.16]], 48);
  // the armillary sphere: a turned bronze stem, the equator, the meridian, the ecliptic and both tropics, a ball at its heart,
  // the gnomon along its axis — every ring smooth
  g.col(C.bronze);
  const c = [s, b + 1.68, fz], r = 0.45, tilt = 0.41;
  g.lathe(s, fz, [[0.09, b + 1.16], [0.07, b + 1.18], [0.045, b + 1.2], [0.035, b + 1.23]], 24);
  const smooth = (pts, rr) => rodLine(g, pts, rr, 10);
  smooth(ring(c, [1, 0, 0], [0, 0, 1], r, 72), 0.02);                                                    // (the equator)
  smooth(ring(c, [1, 0, 0], [0, 1, 0], r * 1.04, 72), 0.024);                                            // (the meridian, outermost)
  const u = [Math.cos(tilt), Math.sin(tilt), 0], v = [0, 0, 1];
  smooth(ring(c, u, v, r * 0.98, 72), 0.016);                                                            // (the ecliptic, tilted)
  for (const k of [-1, 1]) { const y = Math.sin(0.41) * r * k, rr = Math.cos(0.41) * r; smooth(ring([c[0], c[1] + y, c[2]], [1, 0, 0], [0, 0, 1], rr, 64), 0.012); }   // (the tropics)
  g.sph(c[0], c[1], c[2], 0.055, 0.055, 0.055, 18, 12);
  const ax = [Math.sin(0.9), Math.cos(0.9), 0];
  g.rod([c[0] - ax[0] * 0.56, c[1] - ax[1] * 0.56, c[2]], [c[0] + ax[0] * 0.56, c[1] + ax[1] * 0.56, c[2]], 0.012, 10);
  g.sph(c[0] + ax[0] * 0.58, c[1] + ax[1] * 0.58, c[2], 0.025, 0.025, 0.025, 12, 8);
  g.sph(c[0], c[1] - r * 1.04, c[2], 0.03, 0.03, 0.03, 12, 8);   // (where the meridian meets its stem)
}
/** The notice board by the walk in: oak posts, a gabled slate roof, a dark board for the hall's name in gold. */
function noticeBoard(g) {
  const NB = DEB_BOARD, s = NB.s, fz = NB.f, hw = NB.w / 2;
  oak(g, C.oakD);
  for (const z of [fz - hw, fz + hw]) g.box(s - 0.1, G, z - 0.1, s + 0.1, G + NB.h, z + 0.1);
  g.box(s - 0.08, G + 0.85, fz - hw, s + 0.08, G + 2.3, fz + hw);
  g.col(C.green); g.box(s + 0.08, G + 0.95, fz - hw + 0.1, s + 0.1, G + 2.2, fz + hw - 0.1);
  oak(g, C.oakL); g.box(s + 0.08, G + 2.2, fz - hw, s + 0.14, G + 2.3, fz + hw); g.box(s + 0.08, G + 0.85, fz - hw, s + 0.14, G + 0.95, fz + hw);
  slate(g);
  for (const side of [-1, 1]) solid(g, [[s, G + NB.h + 0.5, fz - hw - 0.25], [s, G + NB.h + 0.5, fz + hw + 0.25], [s + side * 0.55, G + NB.h - 0.05, fz + hw + 0.25], [s + side * 0.55, G + NB.h - 0.05, fz - hw - 0.25]], [[s, G + NB.h + 0.58, fz - hw - 0.25], [s, G + NB.h + 0.58, fz + hw + 0.25], [s + side * 0.55, G + NB.h + 0.03, fz + hw + 0.25], [s + side * 0.55, G + NB.h + 0.03, fz - hw - 0.25]]);
  return { at: [s + 0.12, G + 1.85, fz], at2: [s + 0.12, G + 1.35, fz], w: NB.w - 0.4 };
}
/** The gateway: stone piers with ball finials either side of the drive (the hall's name on slate on each), iron gates
 *  folded back along the drive, a low ashlar wall with iron railings along the road. */
function gateway(g) {
  const Gt = DEB_GATE, gp = DEB_DRIVE.f1 + 0.4 + Gt.pier / 2, hp = Gt.pier / 2, plates = [];
  for (const side of [-1, 1]) {
    const fz = side * gp;
    stone(g); g.box(Gt.s - hp - 0.1, G, fz - hp - 0.1, Gt.s + hp + 0.1, G + 0.4, fz + hp + 0.1);
    g.box(Gt.s - hp, G + 0.4, fz - hp, Gt.s + hp, G + Gt.h, fz + hp);
    g.box(Gt.s - hp - 0.12, G + Gt.h, fz - hp - 0.12, Gt.s + hp + 0.12, G + Gt.h + 0.22, fz + hp + 0.12);
    g.cyl(Gt.s, fz, 0.22, G + Gt.h + 0.22, G + Gt.h + 0.42, 8, 0.3); g.sph(Gt.s, G + Gt.h + 0.75, fz, 0.38, 0.38, 0.38, 10, 7);
    g.col(C.slateBoard); g.box(Gt.s + hp, G + 1.2, fz - 0.42, Gt.s + hp + 0.03, G + 2.2, fz + 0.42);
    plates.push([Gt.s + hp + 0.04, G + 1.7, fz]);
    // the gate's leaf, swung right back against the wall's inside (clear of the car park's aisle)
    g.col(C.iron);
    const xs = Gt.s - 0.42, a0 = side * (gp + hp + 0.05), a1 = side * (gp + hp + 3.75), la = Math.min(a0, a1), lb = Math.max(a0, a1);
    g.box(xs - 0.03, G + 0.15, la, xs + 0.03, G + 0.22, lb); g.box(xs - 0.03, G + 1.75, la, xs + 0.03, G + 1.82, lb);
    for (let z = la; z <= lb + 0.01; z += 0.16) { const top = G + 2.0 + 0.4 * Math.sin((z - la) / (lb - la) * Math.PI); g.box(xs - 0.015, G + 0.15, z - 0.015, xs + 0.015, top, z + 0.015); g.cyl(xs, z, 0.035, top, top + 0.12, 4, 0.002); }
    // the wall and its railings, outwards to the corner of the grounds
    const a = gp + hp, b = Gt.f1, za = Math.min(side * a, side * b), zb = Math.max(side * a, side * b);
    stone(g); g.box(Gt.s - 0.3, G, za, Gt.s + 0.3, G + Gt.wall, zb); g.box(Gt.s - 0.36, G + Gt.wall, za, Gt.s + 0.36, G + Gt.wall + 0.1, zb);
    g.col(C.iron);
    g.box(Gt.s - 0.02, G + Gt.wall + 0.25, za, Gt.s + 0.02, G + Gt.wall + 0.3, zb); g.box(Gt.s - 0.02, G + Gt.wall + Gt.rail - 0.12, za, Gt.s + 0.02, G + Gt.wall + Gt.rail - 0.07, zb);
    for (let fz2 = za + 0.08; fz2 < zb; fz2 += 0.15) { g.box(Gt.s - 0.012, G + Gt.wall + 0.1, fz2 - 0.012, Gt.s + 0.012, G + Gt.wall + Gt.rail, fz2 + 0.012); g.cyl(Gt.s, fz2, 0.03, G + Gt.wall + Gt.rail, G + Gt.wall + Gt.rail + 0.1, 4, 0.002); }
    for (let fz2 = za + 4; fz2 < zb - 1; fz2 += 8) { stone(g); g.box(Gt.s - 0.38, G, fz2 - 0.38, Gt.s + 0.38, G + Gt.wall + Gt.rail + 0.15, fz2 + 0.38); g.box(Gt.s - 0.45, G + Gt.wall + Gt.rail + 0.15, fz2 - 0.45, Gt.s + 0.45, G + Gt.wall + Gt.rail + 0.27, fz2 + 0.45); g.col(C.iron); }
  }
  return plates;
}
function grounds(g, plants) {
  const hedge = (a, b, c, d) => plants.hedge(a, b, c, d, G, DEB_HEDGE.h, C.hedge);
  const P0 = G - 0.02, P1 = G + 0.015, M1 = G + 0.03;
  for (const [s0, f0, s1, f1, kind] of DEB_SURFACES) if (kind === 'gravel')
    g.col(C.gravel, 0, SURFACE.gravel).box(s0, P0, f0, s1, P1, f1, 'b');
  // the quad's lawns: each a garden (shared/debate-layout.js lawnPlan)
  for (const [k, L] of DEB_LAWNS.entries()) {
    const plan = lawnPlan(L);
    g.col(C.grass, 0, SURFACE.lawn); g.box(L.s0, P1, L.f0, L.s1, M1, L.f1, 'b');
    walksAndRound(g, L, plan, M1);
    for (const h of plan.hedges) hedge(...h);
    // flower borders inside the long hedges, a quarter at a time (the walks cross them)
    const w = DEB_HEDGE.w, b = 0.9;
    for (const [fa, fb] of [[L.f0 + w, plan.mf - 1.0], [plan.mf + 1.0, L.f1 - w]]) {
      const lo = Math.min(fa, fb), hi = Math.max(fa, fb);
      flowers(g, plants, L.s0 + w, lo + 0.2, L.s0 + w + b, hi - 0.2, k * 31 + lo);
      flowers(g, plants, L.s1 - w - b, lo + 0.2, L.s1 - w, hi - 0.2, k * 17 + hi);
    }
    // a clipped yew in each corner, inside: clear of the hedges and of the flower borders along the long sides
    const yr = 0.72, ys = w + b + 0.25 + yr, yf = w + 0.3 + yr;
    for (const [s, fz] of [[L.s0 + ys, L.f0 + yf], [L.s1 - ys, L.f0 + yf], [L.s0 + ys, L.f1 - yf], [L.s1 - ys, L.f1 - yf]]) plants.add('pine', s, M1, fz, s, C.yew, [yr / 1.8, .334, yr / 1.8]);
    for (const [s, fz] of [[plan.ms - 1.65, L.f0 + 0.3], [plan.ms + 1.65, L.f0 + 0.3], [plan.ms - 1.65, L.f1 - 0.3], [plan.ms + 1.65, L.f1 - 0.3], [L.s0 + 0.3, plan.mf - 1.65], [L.s0 + 0.3, plan.mf + 1.65], [L.s1 - 0.3, plan.mf - 1.65], [L.s1 - 0.3, plan.mf + 1.65]]) plants.add('bush', s, M1, fz, fz, C.hedge, [.58, .81, .58]);
    // a tree in each quarter
    for (const [s, fz] of [[(L.s0 + plan.ms) / 2 + 0.4, (L.f0 + plan.mf) / 2], [(plan.ms + L.s1) / 2 - 0.4, (L.f0 + plan.mf) / 2], [(L.s0 + plan.ms) / 2 + 0.4, (plan.mf + L.f1) / 2], [(plan.ms + L.s1) / 2 - 0.4, (plan.mf + L.f1) / 2]]) {
      plants.add('tree', s, M1, fz, k * 7 + fz * 3, '#4f7d3a', [1.15, 1.26, 1.15]);
    }
    // its piece at the round: the sundial ours; the fountain the parks' own, a decoration people sit on (debateDecor)
    if (plan.piece === 'sundial') sundial(g, plan.ms, plan.mf);
    // a lamp at its walk's far end
    const far = Math.abs(L.f0) > Math.abs(L.f1) ? L.f0 - 0.9 : L.f1 + 0.9;
    lamp(g, plan.ms + 1.5 * Math.sign(far), far);
  }
  // the lamps of the walk to the door (a pair by the porch, a pair at the walk's head: shared/debate-layout.js DEB_LAMPS);
  // its benches are the parks' own (debateDecor)
  for (const [s, fz, h] of DEB_LAMPS) lamp(g, s, fz, h);
  // lamps round the hall, along its flagged walks
  for (const s of [H.s0 + 4, H.s0 + 20, H.s1 - 6]) for (const fz of [-fo - 2.4, fo + 2.4]) if (!(fz > 0 && s > T.s0 - 3)) lamp(g, s, fz);
  // the car park's bays, the drive's dashes, the kerbs
  const park = DEB_PARKING; g.col('#eceae4');
  // (one row of bays nose to the hedge, open where the walk comes through; the aisle behind it: shared/module-arrival.js)
  for (let fz = park.f0; fz <= park.f1 + 0.01; fz += park.bay) {
    if (fz > park.gap[0] - 0.01 && fz < park.gap[1] + 0.01) continue;
    g.box(park.row[0] + 0.3, P1, fz - 0.06, park.row[1] - 0.3, M1, fz + 0.06, 'b');
  }
  for (let s = park.s1 + 1; s < DEB_ROAD_END.s - 1; s += 4) g.box(s, P1, DEB_ROAD_END.f - 0.07, s + 2, M1, DEB_ROAD_END.f + 0.07, 'b');
  stone(g);
  g.box(park.s0 - 0.25, P1, park.f0, park.s0, P1 + 0.12, park.gap[0]); g.box(park.s0 - 0.25, P1, park.gap[1], park.s0, P1 + 0.12, park.f1);
  g.box(park.s0, P1, park.f0 - 0.25, park.s1, P1 + 0.12, park.f0); g.box(park.s0, P1, park.f1, park.s1, P1 + 0.12, park.f1 + 0.25);
  // a hedge along the car park's side of the quad, broken for the walks
  const breaks = [[-48, -40.6], ...DEB_LAWNS.map(L => { const p = lawnPlan(L); return [p.mf - 1.6, p.mf + 1.6]; }), [-5.6, 5.6], [40.6, 48]].sort((a, b) => a[0] - b[0]);
  for (let i = 0; i + 1 < breaks.length; i++) { const a = breaks[i][1], b = breaks[i + 1][0]; if (b - a > 1) hedge(park.s0 - 1.1, a, park.s0 - 0.45, b); }
  return { board: noticeBoard(g), plates: gateway(g) };
}

// ------------------------------------------------------------------ built and kept
function build() {
  dirty = false;
  // (its doors open with the buildings' entrances: the facades' door state, render/buildings.js doorsTick)
  const doorTex = app.blds?.doorTex || null;
  if (!hallMat || hallMat.userData.doorTex !== doorTex) {
    const old = hallMat;
    hallMat = makeFurnMat({ lit: true, withB: true, doorTex }); hallMat.userData.doorTex = doorTex;
    if (old) { for (const h of built.values()) h.mesh.material = hallMat; old.dispose(); }
  }
  const list = modulesOf(S.world).filter(m => m.kind === 'debate' && Number.isFinite(m.y)), keep = new Set();
  for (const m of list) {
    const b = Number.isInteger(m.terminal) ? m.terminal : -1;
    const key = `${m.id}:${m.x}:${m.z}:${m.rot}:${m.y}:${m.name}:${b}`; keep.add(key);
    if (built.has(key)) continue;
    const f = new FB(), g = new FB();
    f.ext = { aB: [b], aH: [0, 0] };   // (aB: its building; aH: how far a door leaf slides, open — doors)
    const name = String(m.name || 'Debate Hall').toUpperCase();
    f.push(m.x, m.y, m.z, m.rot);
    walls(f); doors(f, [Math.sin(m.rot), Math.cos(m.rot)]); parapets(f); buttresses(f); corners(f); windows(f); roof(f); gable(f, so1, 1); gable(f, so0, -1); roseWindow(f);
    const door = porch(f, name); turret(f);
    const clocks = tower(f); lantern(f); interior(f);
    f.pop();
    lampSpots = [];
    const plants = new Plantings(null, m);
    g.push(m.x, m.y, m.z, m.rot); const signs = grounds(g, plants); g.pop();
    const lamps = lampSpots.map(([s, fz]) => { const p = toWorldAt(m, s, fz); return { x: p.x, z: p.z, r: 8, k: 0.75 }; });
    const F = f.build(), Gd = g.build();
    const mesh = new THREE.Mesh(F.geo, hallMat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = `debate-${m.id}`;
    mesh.add(modulePaving(DEB_SURFACES, m));
    if (F.glass) mesh.add(new THREE.Mesh(F.glass, hallGlass));
    if (Gd.geo) { const gm = new THREE.Mesh(Gd.geo, gmat); gm.receiveShadow = true; gm.castShadow = true; mesh.add(gm); }
    if (Gd.glass) mesh.add(new THREE.Mesh(Gd.glass, groundGlass));
    // the clocks' hands (at the city's hour)
    const hands = clocks.map(({ c, n }) => {
      const w = toWorldAt(m, c[0], c[2]), yaw = m.rot + Math.atan2(n[0], n[1]);
      const hg = new THREE.Group(); hg.position.set(w.x, m.y + c[1], w.z); hg.rotation.y = yaw;
      const mk = (len, wd) => { const geo = new THREE.BoxGeometry(wd, len, 0.04); geo.translate(0, len / 2 - 0.12, 0); const h = new THREE.Mesh(geo, handMat); hg.add(h); return h; };
      const hh = mk(0.95, 0.12), mm = mk(1.35, 0.08); mm.position.z = 0.03;
      mesh.add(hg);
      return { hh, mm };
    });
    // its name: carved and gilded over the door; on the notice board; on slate on the gate piers
    const put = (text, at, w, h, yaw, color = '#d9b45a') => { const p = toWorldAt(m, at[0], at[2]); const t = lettering(text, w, h, color, { serif: true }); t.position.set(p.x, m.y + at[1], p.z); t.rotation.y = m.rot + yaw; mesh.add(t); };
    put(name, door.panel, NAME_PANEL.w - 0.36, (NAME_PANEL.y1 - NAME_PANEL.y0) * 0.72, Math.PI / 2);
    put(name, signs.board.at, signs.board.w, 0.36, Math.PI / 2);
    put('DEBATES · BOOK AT THE PORTER\'S DESK', signs.board.at2, signs.board.w, 0.2, Math.PI / 2, '#e8dcc0');
    for (const at of signs.plates) put(name, at, 0.78, 0.2, Math.PI / 2);
    built.set(key, { mesh, hands, b, at: { x: m.x, z: m.z }, last: -1, lamps });
    plants.attach(mesh);
    group.add(mesh);
  }
  for (const [key, h] of built) if (!keep.has(key)) {
    h.mesh.plants.dispose();
    group.remove(h.mesh);
    h.mesh.traverse(c => { c.geometry?.dispose(); if (c.material && ![hallMat, hallGlass, groundGlass, gmat, handMat].includes(c.material)) { c.material.map?.dispose(); c.material.dispose(); } });
    built.delete(key);
  }
  setLampHeads('debate-hall', [...built.values()].flatMap(h => h.lamps || []));   // (their lamps' light on the ground after dark)
}
function prepare() {
  if (dirty && (app.terrain?.ground || !modulesOf(S.world).some(m => m.kind === 'debate'))) build();
}
function update() {
  prepare();
  if (dirty || !built.size) return;
  const c = app.stage.camera.position, hour = GU.uHour?.value ?? 12, minute = Math.floor((hour % 1) * 60);
  for (const h of built.values()) {
    h.mesh.visible = Math.hypot(h.at.x - c.x, h.at.z - c.z) < FAR;
    if (h.mesh.visible) h.mesh.plants.update(app.stage);
    if (!h.mesh.visible || h.last === minute) continue;
    h.last = minute;
    const hr = (hour % 12) / 12 * Math.PI * 2, mn = (hour % 1) * Math.PI * 2;
    for (const { hh, mm } of h.hands) { hh.rotation.z = -hr; mm.rotation.z = -mn; }
  }
}
