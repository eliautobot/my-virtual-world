// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Art Center's layout (a world module: shared/world-modules.js WORLD_KINDS.artcenter; the product owner, 2026-12-03:
// "an art center as a standalone world-module building for public art events ... admin controlled ... unique and
// beautiful"). In the module's frame (shared/airport-layout.js toWorldAt): s across (+s towards the road), f along.
// The museum — a real building of three gallery halls (shared/world-modules.js terminalSpec; server/world/generate.js
// gives each floor the Art Gallery layout) — faces the forecourt and the road: a glass prism to walk in by, rising over its
// roofline; a wing of a roof reaching out over the forecourt; a wave of fins down its west wing; lights along its edges
// after dark; banners naming what is on; a fountain and planted beds on the forecourt, the car park beyond and the drive
// to the road; the dark name block by the drive.
import { FLOOR_H } from './constants.js';

export const ARTC_PAD = Object.freeze({ sc: 0, hs: 50, hf: 46 });                               // 100 × 92 m, levelled
export const ARTC_FLOORS = 3;
export const ARTC_HALL = Object.freeze({ s0: -34, f0: -28, s1: -6, f1: 28, h: ARTC_FLOORS * FLOOR_H });   // 56 × 28 m
export const ARTC_DOOR = Object.freeze({ s: -4, f: 0 });
export const ARTC_ROAD_END = Object.freeze({ s: 52, f: 0 });
/** The glass prism before the doors (the product owner, 2026-12-03: "more flare ... unique architectural exterior
 *  features ... not one giant square building"): a crystal you walk into, square in plan (its glass walls stand where
 *  people meet them), its roof four facets meeting along a crest that climbs from its front to far over the museum's
 *  roofline, its front leaning out; the way in at its front's middle (gap wide, door high). */
export const ARTC_PRISM = Object.freeze({
  s0: ARTC_HALL.s1, f0: -9, f1: 9, base: 2.6, lean: 0.185, gap: 1.7, door: 3.3,
  back: Object.freeze([13.4, 15.2]),     // its roof's height on the museum's face: at f0, at f1
  front: Object.freeze([5.0, 6.2]),      // its front's height: at f0, at f1
  ridge: Object.freeze({ back: Object.freeze([3.0, 19.6]), front: Object.freeze([0.8, 8.8]) }),   // its crest: [f, y] on the museum's face, on its front
});
/** Where the prism's front stands at height y (it leans out as it rises). */
export const prismFrontS = y => ARTC_PRISM.base + ARTC_PRISM.lean * y;
/** The roof cantilevered over the forecourt's east side: a wing tapering to its tip, fixed to the museum's face below its
 *  roofline (nothing of it in the museum), skewed in plan, rising as it reaches out; no column under it. */
export const ARTC_CANTILEVER = Object.freeze({
  root: Object.freeze({ s: ARTC_HALL.s1, f0: 11.5, f1: ARTC_HALL.f1, y0: ARTC_HALL.h - 1.0, y1: ARTC_HALL.h - 0.2 }),
  tip: Object.freeze({ s: 6, f0: 13.5, f1: ARTC_HALL.f1 + 3, y0: ARTC_HALL.h + 0.15, y1: ARTC_HALL.h + 0.4 }),
});
/** The fins down the front's west wing, above its glazed street floor: each turned a little more, then less — a wave
 *  along the museum — over its roofline (its silhouette serrated), a light down each one's edge. */
export const ARTC_FINS = Object.freeze({ f0: -27, f1: -11, n: 17, depth: 1.0, t: 0.16, off: 0.62, y0: FLOOR_H + 0.15, y1: ARTC_HALL.h + 1.7, turn: 0.95 });
/** The banners on the front's east wing, under the cantilever: what is on. */
export const ARTC_BANNERS = Object.freeze([14.5, 19.5, 24.5].map(f => Object.freeze({ f, w: 2.4, y0: FLOOR_H + 0.4, y1: ARTC_HALL.h - 1.45 })));
/** The fountain on the forecourt's west side: a round stone basin, an inner pool raised in it spilling over its lip, a
 *  steel spiral at its heart; arcs leaping from the rim and jets dancing round the spiral in turns; lit from below after
 *  dark (render/art-fountain.js). Radii in metres from its middle. */
export const ARTC_FOUNTAIN = Object.freeze({ s: 9.6, f: -17.5, r: 5.4, rIn: 4.95, rim: 0.5, water: 0.34, tier: 2.6, tierIn: 2.35, tierH: 0.78, spiral: 4.6 });
/** The planted beds on the forecourt, under the cantilever. */
export const ARTC_BEDS = Object.freeze([Object.freeze({ s0: 5, f0: 12, s1: 10, f1: 16 }), Object.freeze({ s0: 5, f0: 19.5, s1: 10, f1: 26.5 })]);
export const ARTC_PARKING = Object.freeze({ s0: 17, f0: -34, s1: 36, f1: 34, aisle: Object.freeze([23, 30]), rows: Object.freeze([Object.freeze([17, 23]), Object.freeze([30, 36])]), bay: 2.6 });
export const ARTC_DRIVE = Object.freeze({ f0: ARTC_ROAD_END.f - 4, f1: ARTC_ROAD_END.f + 4 });
/** The name block by the drive: a dark stone slab, its letters white, a light under it after dark; a red blade at its end. */
export const ARTC_BOARD = Object.freeze({ s: 40, f: ARTC_DRIVE.f0 - 9, w: 9, h: 1.6, d: 1.2 });
/** Flat rectangles on the ground: [s0, f0, s1, f1, surface], drawn in this order (render/art-center.js; underfoot:
 *  shared/world-modules.js groundAt). */
export const ARTC_SURFACES = Object.freeze([
  [ARTC_HALL.s0 - 3, ARTC_HALL.f0 - 3, ARTC_HALL.s1, ARTC_HALL.f1 + 3, 'paving'],     // the walk round the museum
  [ARTC_HALL.s1, ARTC_PARKING.f0, ARTC_PARKING.s0, ARTC_PARKING.f1, 'paving'],         // the forecourt
  [ARTC_PARKING.s0, ARTC_PARKING.f0, ARTC_PARKING.s1, ARTC_PARKING.f1, 'asphalt'],     // the car park
  [ARTC_PARKING.aisle[1], ARTC_DRIVE.f0, ARTC_ROAD_END.s + 0.8, ARTC_DRIVE.f1, 'asphalt'],   // the drive to the road
].map(Object.freeze));
