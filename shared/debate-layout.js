// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Debate Hall's layout (a world module: shared/world-modules.js WORLD_KINDS.debate; the product owner, 2026-12-04:
// "the building to look unlike any other building, not a squared block ... high ceiling ... 1 floor ... large, and high
// capacity ... classy, think harvard and british universities"). In the module's frame (shared/airport-layout.js
// toWorldAt): s across (+s towards the road), f along.
// A collegiate Gothic hall: one tall chamber (a real building of one floor whose shell, windows and open timber roof the
// module draws itself — render/debate-hall.js; its seating and floor: server/world/layouts.js debateChamber), long towards
// the road, its gabled front with a rose window over a porch, buttresses down its sides between tall lancet windows, a
// steep slate roof with a lantern on its ridge, a clock tower at its front corner; a lawned quad before it crossed by
// paths, a car park either side of the drive to the road.
import { FLOOR_H } from './constants.js';
import { toWorldAt } from './airport-layout.js';

export const DEB_PAD = Object.freeze({ sc: 0, hs: 50, hf: 48 });                                 // 100 × 96 m, levelled
/** The chamber: 30 m wide, 50 m long (its door in its front gable, facing the road: +s). */
export const DEB_HALL = Object.freeze({ s0: -36, f0: -15, s1: 14, f1: 15 });
export const DEB_WALL = 11.5;            // its walls' height (to the eaves), inside and out
export const DEB_RIDGE = 24;             // its roof's ridge
export const DEB_DOOR = Object.freeze({ s: 17, f: 0 });   // (before its porch)
export const DEB_ROAD_END = Object.freeze({ s: 52, f: 0 });
/** The porch over its door: a Gothic arch in a gabled stone front, open to walk through. */
export const DEB_PORCH = Object.freeze({ s0: DEB_HALL.s1, s1: DEB_HALL.s1 + 3.4, f0: -3.6, f1: 3.6, h: 6.2 });
/** The clock tower at its front east corner: a stone shaft, a belfry, clock faces, a slate spire with pinnacles. */
export const DEB_TOWER = Object.freeze({ s0: DEB_HALL.s1 - 7.5, s1: DEB_HALL.s1 + 0.5, f0: DEB_HALL.f1, f1: DEB_HALL.f1 + 7, shaft: 31, belfry: 38, spire: 56 });
/** Buttresses down its long sides, a lancet window between each two (its bays). */
export const DEB_BAY = 4.2;
/** Its entrance hall: this deep from the front of the floor (server/world/layouts.js debateChamber) — the reception, the
 *  board behind it; past the board's line the chamber. While a debate is on there (or its doors are open) the chamber is
 *  the house's: ropes across the two ways round the board, in only to take a seat (or to a lectern, a debater) —
 *  2026-12-04, the product owner: nobody barging in, running or jumping about during a debate. */
export const DEB_FOYER = 12.6;
/** Whether a point of the hall's floor (its building's own x, z; ib: shared/edit.js interiorBounds) is past the ropes. */
export const pastRopes = (ib, lz) => lz < ib.z1 - DEB_FOYER - 0.3;
/** Where the ropes stand, in the building's own x, z: the two ways round the board ([x0, x1] at z). */
export const ropeLines = (ib, cx = 0) => { const z = ib.z1 - DEB_FOYER - 0.45; return [[cx - 4.6 - 0.95, cx - 4.6 + 0.95, z], [cx + 4.6 - 0.95, cx + 4.6 + 0.95, z]]; };
/** Where someone leaving the house stands in the entrance hall: before the reception, facing the door (the building's own x, z). */
export const foyerSpot = (ib, cx = 0, k = 0) => ({ x: cx + (k % 2 ? 1 : -1) * (2.4 + (k >> 1) % 3 * 0.8), z: ib.z1 - 5.6 });
export const DEB_BAYS = Math.floor((DEB_HALL.s1 - DEB_HALL.s0 - 4) / DEB_BAY);
/** The lantern on its ridge, over the middle of the chamber. */
export const DEB_LANTERN = Object.freeze({ s: (DEB_HALL.s0 + DEB_HALL.s1) / 2 - 3, w: 3.2, h: 4.2, spire: 9 });
/** The lawns of the quad before it, and the paths. */
export const DEB_LAWNS = Object.freeze([Object.freeze({ s0: 20, f0: -40, s1: 33, f1: -5 }), Object.freeze({ s0: 20, f0: 5, s1: 33, f1: 40 })]);
/** The car park: one row of bays nose to the lawns' hedge (open where the walk to the door comes through), an aisle
 *  behind it along the wall to the road, the drive in through the gateway (shared/module-arrival.js: cars come in
 *  along it, park, and their people walk up the walk). */
export const DEB_PARKING = Object.freeze({ s0: 37, f0: -44, s1: 48.4, f1: 44, gap: Object.freeze([-6, 6]), bay: 2.6, row: Object.freeze([37, 42.4]), aisle: Object.freeze([42.4, 48.4]) });
export const DEB_DRIVE = Object.freeze({ f0: DEB_ROAD_END.f - 4, f1: DEB_ROAD_END.f + 4 });
/** Its notice board by the walk to the door: an oak board under a little roof, the hall's name in gold. */
export const DEB_BOARD = Object.freeze({ s: 35.2, f: DEB_DRIVE.f1 + 3.4, w: 3.0, h: 2.9, d: 0.7 });
/** The quad's lawns, each its own little garden: low box hedges round it (broken where its walks come in), a walk along
 *  it and one across, meeting at a gravel round with its piece in the middle (the parks' own fountain in one — a
 *  decoration people sit on, debateDecor — a sundial in the other); flower borders inside the hedges; clipped yews at its
 *  corners. */
export const DEB_HEDGE = Object.freeze({ h: 0.9, w: 0.62, gap: 1.2 });
export const DEB_WALK = 1.0;   // (half a lawn's walk's width)
export const DEB_PIECES = Object.freeze(['fountain', 'sundial']);
/** The radius of a lawn's gravel round: room round the fountain (the catalog's, 3 m) to walk up and sit on its rim. */
export const DEB_ROUNDS = Object.freeze({ fountain: 4.4, sundial: 3.0 });
/** The benches (the parks' own, decorations people sit on): along the walk to the door, backs to the lawns' hedges,
 *  facing the walk — [s, f]. */
export const DEB_BENCHES = Object.freeze([[23.4, -4.3], [29.6, -4.3], [23.4, 4.3], [29.6, 4.3]].map(Object.freeze));
/** The lamp posts: a pair by the porch, a pair at the head of the walk, one at the far end of each lawn's walk, and down
 *  the hall's sides — [s, f, height]. */
export const DEB_LAMPS = Object.freeze([[DEB_PORCH.s1 + 1.6, -5.2, 3.9], [DEB_PORCH.s1 + 1.6, 5.2, 3.9], [35.4, -4.4, 3.6], [35.4, 4.4, 3.6]].map(Object.freeze));
/** A lawn's plan: its middle, its hedges ([s0, f0, s1, f1]), its walks, its round. */
export function lawnPlan(L) {
  const ms = (L.s0 + L.s1) / 2, mf = (L.f0 + L.f1) / 2, w = DEB_HEDGE.w, g = DEB_HEDGE.gap;
  const hedges = [
    [L.s0, L.f0, ms - g, L.f0 + w], [ms + g, L.f0, L.s1, L.f0 + w], [L.s0, L.f1 - w, ms - g, L.f1], [ms + g, L.f1 - w, L.s1, L.f1],
    [L.s0, L.f0, L.s0 + w, mf - g], [L.s0, mf + g, L.s0 + w, L.f1], [L.s1 - w, L.f0, L.s1, mf - g], [L.s1 - w, mf + g, L.s1, L.f1],
  ];
  const walks = [[ms - DEB_WALK, L.f0, ms + DEB_WALK, L.f1], [L.s0, mf - DEB_WALK, L.s1, mf + DEB_WALK]];
  const piece = DEB_PIECES[DEB_LAWNS.indexOf(L) % DEB_PIECES.length] || 'sundial';
  return { ms, mf, hedges, walks, piece, round: { s: ms, f: mf, r: DEB_ROUNDS[piece] } };
}
/**
 * The hall's outdoor things as the world's own decorations (as a dock's: shared/dock-layout.js dockDecor; the product
 * owner, 2026-12-04: "none of the benches work, just use the same bench from the parks ... make the fountain ... the same
 * one from the parks ... and can be sat on"): the benches along the walk to the door and the fountain in its lawn —
 * [{ t, x, z, r }] (r: world yaw; the catalog's bench faces its +z). server/world/edit.js makes them with the hall, moves
 * and removes them with it.
 */
export function debateDecor(m) {
  const c = Math.cos(m.rot), n = Math.sin(m.rot), cm = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const facing = (ds, df) => { const x = ds * c + df * n, z = -ds * n + df * c; return r3((Math.atan2(x, z) + 2 * Math.PI) % (2 * Math.PI)); };   // (a direction in the frame → the world yaw that faces it)
  const out = [];
  for (const [s, f] of DEB_BENCHES) { const p = toWorldAt(m, s, f); out.push({ t: 'bench', x: cm(p.x), z: cm(p.z), r: facing(0, -Math.sign(f)) }); }
  for (const L of DEB_LAWNS) {
    const P = lawnPlan(L); if (P.piece !== 'fountain') continue;
    const p = toWorldAt(m, P.ms, P.mf); out.push({ t: 'fountain', x: cm(p.x), z: cm(p.z), r: facing(1, 0) });
  }
  return out;
}
/** Its gateway to the road: stone piers either side of the drive, iron gates folded back, a low wall with railings along
 *  the road's side of the grounds. */
export const DEB_GATE = Object.freeze({ s: 49.3, pier: 1.1, h: 2.9, wall: 0.7, rail: 1.25, f1: 46 });
/** Flat rectangles on the ground: [s0, f0, s1, f1, surface] (render/debate-hall.js; underfoot: shared/world-modules.js groundAt). */
export const DEB_SURFACES = Object.freeze([
  [DEB_HALL.s0 - 3, DEB_HALL.f0 - 3, DEB_HALL.s1 + 6, DEB_HALL.f1 + 3, 'paving'],    // the flags round the hall and before it
  [DEB_HALL.s1 + 6, -48, DEB_PARKING.s0, 48, 'gravel'],                              // the quad's walks (its lawns over them)
  [DEB_PARKING.s0, DEB_PARKING.f0, DEB_PARKING.s1, DEB_PARKING.f1, 'asphalt'],       // the car park
  [DEB_PARKING.s0, DEB_DRIVE.f0, DEB_ROAD_END.s + 0.8, DEB_DRIVE.f1, 'asphalt'],     // the drive to the road
].map(Object.freeze));
export const DEB_FLOORS = 1;
/** Its height for the world (picking, flight): the ridge (the lantern and the tower stand on their own). */
export const DEB_TOP = DEB_RIDGE;
/** Inside: how tall the chamber's walls are drawn in the full view (the roof off to look in). */
export const DEB_HALL_H = DEB_WALL;
export const DEB_STOREY = FLOOR_H;
