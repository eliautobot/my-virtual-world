// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { workshopGaps } from './workshop.js';
// How people come and go at a world module's building (2026-12-04, the product owner: "make sure agents can drive to the
// access road connecting to the building module, im seeing agents go through the back wall and into the building ... the
// front of the building modules is accessed through the front parking area ... their vehicle should park on the parking
// spots and thats where they get off ... similar for all building modules"). For every kind with a building of its own
// (an airport's terminal, a dock's store, the radio station's studio, the art center's museum, the debate hall), in the
// module's frame (shared/airport-layout.js toWorldAt: s across, f along):
// - gate: where its access road meets its grounds (WORLD_KINDS[kind].roadEnd): every way in and out passes it;
// - drive: from the gate along its drive to its car park's aisle (D, its last point, on the aisle);
// - aisle: the car park's aisle, end to end (a straight line the cars drive along to their bays);
// - bays: the middles of the bays that open on to that aisle (never one across a walkway or the drive);
// - walk: from its building's door out along its paths to the aisle (J, its last point, on the aisle) — the way people
//   walk in and out; crossing the row of bays on a marked walkway where one lies between;
// - walkways: those marked crossings through a row of bays ([s0, f0, s1, f1]), drawn by each module's renderer;
// - grounds: the part of the module its paths serve (a point there is reached along them, not over a wall).
// A car comes in by the gate, along the drive and the aisle, into a free bay (server/sim/nav.js reserves it), and its
// resident gets out there and walks along the aisle to the walk and up it to the door; leaving, the same way back. On foot,
// from the gate up the drive, the aisle and the walk. Pure; the server routes residents by it (server/sim/nav.js,
// server/sim/plan.js), the browsers draw the walkways (render/airport.js, art-center.js, radio-station.js).
import { toWorldAt, toFrame, LANDSIDE, DOOR as AIRPORT_DOOR, ROAD_END as AIRPORT_ROAD_END } from './airport-layout.js';
import { DOCKS } from './dock-layout.js';
import { lotGaps } from './showroom.js';
import { RADIO_DOOR, RADIO_ROAD_END, RADIO_PARKING, RADIO_DRIVE, RADIO_STUDIO } from './radio-layout.js';
import { ARTC_DOOR, ARTC_ROAD_END, ARTC_PARKING, ARTC_DRIVE, ARTC_PRISM } from './artcenter-layout.js';
import { DEB_ROAD_END, DEB_PARKING, DEB_DOOR, DEB_HALL } from './debate-layout.js';

const overlaps = (a0, a1, b0, b1) => a0 < b1 - 1e-6 && b0 < a1 - 1e-6;
/**
 * A row of bays along f, its lines every `bay` m from `from` to `to`: [{ f0, f1 }] each bay between two lines, those
 * overlapping any of `skip` ([f0, f1] ranges) left out.
 */
export function rowBays(from, to, bay, skip = []) {
  const out = [];
  for (let a = from; a + bay <= to + 0.011; a += bay) {
    const b = a + bay;
    if (!skip.some(([s0, s1]) => overlaps(a, b, s0, s1))) out.push({ f0: +a.toFixed(3), f1: +b.toFixed(3) });
  }
  return out;
}
/** The bays of a row (lines from `from` every `bay` m to `to`) that a walkway at f = wf crosses: its [f0, f1]. */
export function walkwayBand(from, to, bay, wf) {
  let lo = Infinity, hi = -Infinity;
  for (const B of rowBays(from, to, bay)) if (overlaps(B.f0, B.f1, wf - 1.2, wf + 1.2)) { lo = Math.min(lo, B.f0); hi = Math.max(hi, B.f1); }
  return Number.isFinite(lo) ? [+lo.toFixed(3), +hi.toFixed(3)] : null;
}
const mid = ([a, b]) => +((a + b) / 2).toFixed(3);

// ------------------------------------------------------------------ each kind's
function artcenter() {
  const P = ARTC_PARKING, near = P.rows[0], far = P.rows[1], a = mid(P.aisle), band = walkwayBand(P.f0, P.f1, P.bay, ARTC_DOOR.f), wf = mid(band);
  return {
    gate: [ARTC_ROAD_END.s, ARTC_ROAD_END.f],
    drive: [[ARTC_ROAD_END.s, ARTC_ROAD_END.f], [a, ARTC_ROAD_END.f]],
    aisle: [[a, P.f0 + 1], [a, P.f1 - 1]],
    bays: [...rowBays(P.f0, P.f1, P.bay, [band]).map(B => [mid(near), mid([B.f0, B.f1])]), ...rowBays(P.f0, P.f1, P.bay, [[ARTC_DRIVE.f0, ARTC_DRIVE.f1]]).map(B => [mid(far), mid([B.f0, B.f1])])],
    // out of the prism's way in, across the forecourt (clear of the fountain and the beds), through the near row
    walk: [[ARTC_DOOR.s, ARTC_DOOR.f], [ARTC_PRISM.base + 1.2, ARTC_DOOR.f], [near[0] - 1.5, wf], [a, wf]],
    walkways: [[near[0], band[0], near[1], band[1]]],
    grounds: [ARTC_DOOR.s - 2, P.f0 - 12, ARTC_ROAD_END.s, P.f1 + 12],
  };
}
function radio(reserved = []) {
  const P = RADIO_PARKING, near = P.rows[0], far = P.rows[1], a = mid(P.aisle), band = walkwayBand(P.f0, P.f1, P.bay, RADIO_DOOR.f), wf = mid(band);
  return {
    gate: [RADIO_ROAD_END.s, RADIO_ROAD_END.f],
    drive: [[RADIO_ROAD_END.s, RADIO_ROAD_END.f], [a, RADIO_ROAD_END.f]],
    aisle: [[a, P.f0 + 1], [a, P.f1 - 1]],
    bays: [...rowBays(P.f0, P.f1, P.bay, [band, ...reserved]).map(B => [mid(near), mid([B.f0, B.f1])]), ...rowBays(P.f0, P.f1, P.bay, [[RADIO_DRIVE.f0, RADIO_DRIVE.f1]]).map(B => [mid(far), mid([B.f0, B.f1])])],
    walk: [[RADIO_DOOR.s, RADIO_DOOR.f], [RADIO_STUDIO.s1 + 2.5, wf], [a, wf]],
    walkways: [[near[0], band[0], near[1], band[1]]],
    grounds: [RADIO_STUDIO.s1 - 1, P.f0 - 6, RADIO_ROAD_END.s, P.f1 + 6],
  };
}
function debate() {
  const P = DEB_PARKING, a = mid(P.aisle);
  return {
    gate: [DEB_ROAD_END.s, DEB_ROAD_END.f],
    drive: [[DEB_ROAD_END.s, DEB_ROAD_END.f], [a, DEB_ROAD_END.f]],
    aisle: [[a, P.f0 + 1], [a, P.f1 - 1]],
    bays: rowBays(P.f0, P.f1, P.bay, [P.gap]).map(B => [mid(P.row), mid([B.f0, B.f1])]),
    // out of its porch and down the walk between the lawns to the car park (the row of bays open for it)
    walk: [[DEB_DOOR.s, DEB_DOOR.f], [P.row[0], 0], [a, 0]],
    walkways: [],
    grounds: [DEB_HALL.s1, -48, DEB_ROAD_END.s, 48],
  };
}
function airport() {
  const L = LANDSIDE, near = L.rows[0], far = L.rows[1], a = (near[1] + far[0]) / 2, [e0, e1] = L.entry;
  const blocks = [[L.f0 + 1, e0 - 1.4], [e1 + 1.4, L.f1 - 1]], cross = L.crossings.reduce((b, c) => (Math.abs(c - AIRPORT_DOOR.f) < Math.abs(b - AIRPORT_DOOR.f) ? c : b));
  const blockOf = f => blocks.find(([p, q]) => f >= p && f <= q), wb = blockOf(cross), band = walkwayBand(wb[0], wb[1], 2.7, cross), wf = mid(band);
  const bays = (row, skip) => blocks.flatMap(([p, q]) => rowBays(p, q, 2.7, skip).map(B => [mid(row), mid([B.f0, B.f1])]));
  return {
    gate: [AIRPORT_ROAD_END.s, AIRPORT_ROAD_END.f],
    drive: [[AIRPORT_ROAD_END.s, AIRPORT_ROAD_END.f], [a, AIRPORT_ROAD_END.f]],
    aisle: [[a, L.f0 + 1], [a, L.f1 - 1]],
    bays: [...bays(near, [band]), ...bays(far, [])],
    // from the terminal's doors across the forecourt, over the drop-off lane on its zebra crossing, through the median's
    // gap there, through the near row on its walkway
    walk: [[AIRPORT_DOOR.s, AIRPORT_DOOR.f], [L.kerb - 1.5, wf], [L.park + 0.01, wf], [a, wf]],
    walkways: [[near[0], band[0], near[1], band[1]]],
    grounds: [L.front, L.f0, L.edge, L.f1],
  };
}
function dock(kind) {
  const K = DOCKS[kind], Pl = K.plan, S = K.store, gate = [K.roadEnd.s, K.roadEnd.f];
  // its bays: the rows opening on to the aisle by the plaza (the one nearest the store)
  const rows = Pl.bays.filter(r => r[5] < 0), s0 = Math.min(...rows.map(r => r[0])), rowsHere = rows.filter(r => r[0] === s0);
  const land = K.land, aisleS = kind === 'marina' ? 37.5 : 27.5;   // (its aisle's middle: s 34–41 / 24–31, shared/dock-layout.js)
  // the drive: in from the entrance to the far aisle, along it to the cross aisle at the store's end, along that to
  // the aisle by the plaza (clear of the lamps at the rows' ends)
  const farS = kind === 'marina' ? 71.5 : 41.5, crossF = kind === 'marina' ? 62.2 : 32;
  const walkF = kind === 'marina' ? 12 : 6.6;   // (between the store and the lawn, on the plaza's pavers)
  return {
    gate,
    drive: [gate, [farS, gate[1]], [farS, crossF], [aisleS, crossF]],
    aisle: [[aisleS, -crossF], [aisleS, crossF]],
    // a one-way loop (2026-12-13): in by the far aisle's one end and down the aisle by the plaza to the bays, out at the
    // aisle's other end and back up the far aisle — the end aisles are a lane wide between their lamps; only the stub
    // from the gate is driven both ways (its lanes: LOT_LANE)
    out: [[aisleS, -crossF], [farS, -crossF], [farS, gate[1]], gate],
    bays: rowsHere.flatMap(([a, b, f0, f1, w]) => rowBays(f0, f1, w).map(B => [(a + b) / 2, mid([B.f0, B.f1])])),
    // out of the store's door on its water side, along it, round its end on the plaza and up to the car park
    walk: [[K.door.s, K.door.f], [K.door.s, walkF], [2 * aisleS - s0, walkF], [aisleS, walkF]],   // (2·aisle − s0: the car park's near edge)
    walkways: [],
    grounds: [land.s0, land.f0, land.s1, land.f1],
    store: S,
  };
}
const SPECS = { dealership:() => radio(lotGaps), bodyshop:() => radio(workshopGaps), mechanic:() => radio(workshopGaps), artcenter, radio, debate, airport, marina: () => dock('marina'), lakedock: () => dock('lakedock') };
const cache = new Map();
/** A kind's arrival plan in its frame (see the header), or null for a kind without one. */
export function arrivalSpec(kind) {
  if (!SPECS[kind]) return null;
  if (!cache.has(kind)) cache.set(kind, Object.freeze(SPECS[kind]()));
  return cache.get(kind);
}
export const ARRIVAL_KINDS = Object.freeze(Object.keys(SPECS));

// ------------------------------------------------------------------ in the world
const len = pts => { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].z - pts[k - 1].z); return L; };
/** The point of the aisle (a straight line a → b) nearest (s, f), in the frame. */
function onAisle(A, s, f) {
  const [[as, af], [bs, bf]] = A, ds = bs - as, df = bf - af, L2 = ds * ds + df * df || 1, u = Math.max(0, Math.min(1, ((s - as) * ds + (f - af) * df) / L2));
  return [as + ds * u, af + df * u];
}
/** Points along the aisle from p to q (both on it): just the two (it is straight). */
const along = (p, q) => (Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05 ? [p] : [p, q]);
/**
 * A module's arrival plan in the world: { m, gate, foot (from the door to the gate, on foot), bays: [{ x, z, ax, az }]
 * (each bay's middle and where it opens on to the aisle) },
 * every point { x, z }; null for a kind without one. bayDrive / bayWalk give the ways to and from a bay.
 */
export function arrivalOf(m) {
  const S = arrivalSpec(m?.kind); if (!S) return null;
  const W = ([s, f]) => toWorldAt(m, s, f);
  const J = S.walk[S.walk.length - 1], D = S.drive[S.drive.length - 1];
  const foot = [...S.walk.slice(0, -1), ...along(J, D), ...S.drive.slice(0, -1).reverse()].map(W);
  const bays = S.bays.map(([s, f]) => { const p = W([s, f]), a = W(onAisle(S.aisle, s, f)); return { x: p.x, z: p.z, ax: a.x, az: a.z, s, f }; });
  return { m, S, gate: W(S.gate), foot, footLen: len(foot), bays };
}
/** Rounds each corner of a path (points { x, z }) on a curve r m before and after it (a car's way in a car park). */
export function rounded(pts, r = 3) {
  if (pts.length < 3) return pts.map(p => ({ x: p.x, z: p.z }));
  const out = [{ x: pts[0].x, z: pts[0].z }];
  for (let k = 1; k < pts.length - 1; k++) {
    const a = pts[k - 1], b = pts[k], c = pts[k + 1], l1 = Math.hypot(b.x - a.x, b.z - a.z), l2 = Math.hypot(c.x - b.x, c.z - b.z);
    const d1 = Math.min(r, l1 * 0.45), d2 = Math.min(r, l2 * 0.45);
    if (d1 < 0.05 || d2 < 0.05) { out.push({ x: b.x, z: b.z }); continue; }
    const p = { x: b.x - (b.x - a.x) / l1 * d1, z: b.z - (b.z - a.z) / l1 * d1 }, q = { x: b.x + (c.x - b.x) / l2 * d2, z: b.z + (c.z - b.z) / l2 * d2 };
    for (let i = 0; i <= 6; i++) { const t = i / 6, u = 1 - t; out.push({ x: u * u * p.x + 2 * u * t * b.x + t * t * q.x, z: u * u * p.z + 2 * u * t * b.z + t * t * q.z }); }
  }
  out.push({ x: pts.at(-1).x, z: pts.at(-1).z });
  return out;
}
/**
 * How far either lane of a module's drive and aisle runs from its middle (m). 2026-12-13 (the product owner, of a
 * jam at the Art Center: "we need corrections for modules so jams dont happen"): cars coming in and cars going out
 * shared one line down the middle, so two meeting nose to nose each took the other for the car ahead and waited for
 * ever. Each way now keeps its own side (the right, as on the roads): 3.5 m between them (a lane's width), wider than a
 * car's own lane (shared/vehicle-traffic.js queueRoom: 2.25 m) even round the corner from the drive into the aisle, so
 * an oncoming car is passed, never queued behind. The drives are 8 m wide and the aisles 6–7 m, so both lanes fit.
 */
export const LOT_LANE = 1.75;
/** A path [{ x, z }] moved `off` m to the right of the way it goes (corners mitred, the mitre held to twice). */
export function offsetRight(pts, off) {
  const n = pts.length, out = [];
  if (n < 2 || !off) return pts.map(p => ({ x: p.x, z: p.z }));
  const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; };
  for (let k = 0; k < n; k++) {
    const b = pts[k], d1 = k > 0 ? unit(b.x - pts[k - 1].x, b.z - pts[k - 1].z) : null, d2 = k < n - 1 ? unit(pts[k + 1].x - b.x, pts[k + 1].z - b.z) : null;
    const d = d1 && d2 ? unit(d1.x + d2.x, d1.z + d2.z) : (d1 || d2);
    // the right of the way it goes: (−dz, dx) (shared/car-route.js: the kerb, as right-hand traffic pulls over)
    let scale = 1;
    if (d1 && d2) scale = 1 / Math.max(0.5, -d.z * -d1.z + d.x * d1.x);
    out.push({ x: b.x - d.z * off * scale, z: b.z + d.x * off * scale });
  }
  return out;
}
/** The middle line from the gate along the drive and the aisle to the point of the aisle in front of bay k, in the frame. */
function toBayLine(A, k) {
  const B = A.bays[k], S = A.S, D = S.drive[S.drive.length - 1];
  return [...S.drive, ...along(D, onAisle(S.aisle, B.s, B.f)).slice(1)];
}
/** The middle line from the point of the aisle in front of bay k out to the gate, in the frame: back the way in, or (a
 *  one-way loop: S.out) on down the aisle and round. */
function fromBayLine(A, k) {
  const B = A.bays[k], S = A.S;
  if (!S.out) return toBayLine(A, k).reverse();
  return [...along(onAisle(S.aisle, B.s, B.f), S.out[0]), ...S.out.slice(1)];
}
/** Points [{ x, z }] with the stretch from point i to point j moved LOT_LANE to the right of the way it goes. */
function lane(pts, i, j) {
  const part = offsetRight(pts.slice(i, j + 1), LOT_LANE);
  return [...pts.slice(0, i), ...part, ...pts.slice(j + 1)];
}
/** A car's way from the gate in to bay k, on the incoming lane (its corners rounded): [{ x, z }]. */
export function bayDrive(A, k) {
  const B = A.bays[k], W = ([s, f]) => toWorldAt(A.m, s, f), P = toBayLine(A, k).map(W);
  return rounded([...(A.S.out ? lane(P, 0, 1) : offsetRight(P, LOT_LANE)), { x: B.x, z: B.z }], 3);
}
/** A car's way out of bay k to the gate, on the outgoing lane (its corners rounded): [{ x, z }]. */
export function bayLeave(A, k) {
  const B = A.bays[k], W = ([s, f]) => toWorldAt(A.m, s, f), P = fromBayLine(A, k).map(W);
  return rounded([{ x: B.x, z: B.z }, ...(A.S.out ? lane(P, P.length - 2, P.length - 1) : offsetRight(P, LOT_LANE))], 3);
}
/** A resident's walk from bay k to the door (out of the car, along the aisle to the walk, up it): [{ x, z }]. */
export function bayWalk(A, k) {
  const B = A.bays[k], S = A.S, J = S.walk[S.walk.length - 1], W = ([s, f]) => toWorldAt(A.m, s, f), a = onAisle(S.aisle, B.s, B.f);
  return [{ x: B.x, z: B.z }, ...along(a, J).map(W), ...S.walk.slice(0, -1).reverse().map(W)];
}
/** Whether world point (x, z) is on module m's grounds its paths serve. */
export function onGrounds(m, x, z) {
  const S = arrivalSpec(m?.kind); if (!S) return false;
  const p = toFrame(m, x, z), [s0, f0, s1, f1] = S.grounds;
  return p.s >= s0 && p.s <= s1 && p.f >= f0 && p.f <= f1;
}
/** Where world point (x, z) meets a module's way on foot (A.foot, from the door to the gate): { t (m along it), q (the
 *  point), k (its stretch) }. */
export function onFoot(A, x, z) {
  const P = A.foot;
  let best = { t: 0, q: P[0], k: 0 }, bd = Infinity, run = 0;
  for (let k = 0; k + 1 < P.length; k++) {
    const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), u = L > 1e-9 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (L * L))) : 0;
    const q = { x: a.x + dx * u, z: a.z + dz * u }, d = Math.hypot(x - q.x, z - q.z);
    if (d < bd - 1e-9) { bd = d; best = { t: run + L * u, q, k }; }
    run += L;
  }
  return best;
}
/** On foot between two world points on one module's grounds (its building's door is one): to its way, along it, off
 *  it — never out to its gate and back. [{ x, z }]. */
export function withinGrounds(A, a, b) {
  const P = A.foot, ea = onFoot(A, a.x, a.z), eb = onFoot(A, b.x, b.z), out = [{ x: a.x, z: a.z }, ea.q];
  if (ea.t <= eb.t) for (let k = ea.k + 1; k <= eb.k; k++) out.push(P[k]);
  else for (let k = ea.k; k > eb.k; k--) out.push(P[k]);
  out.push(eb.q, { x: b.x, z: b.z });
  return out.filter((p, i) => !i || Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z) > 0.05);
}
/** From world point (x, z) on a module's grounds to its gate, along its paths: the nearest point of its way on foot,
 *  then along it — [{ x, z }]. */
export function groundsToGate(A, x, z) {
  const P = A.foot;
  let best = 0, bd = Infinity, bq = P[0];
  for (let k = 0; k + 1 < P.length; k++) {
    const a = P[k], b = P[k + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
    const q = { x: a.x + dx * u, z: a.z + dz * u }, d = Math.hypot(x - q.x, z - q.z);
    if (d < bd) { bd = d; best = k; bq = q; }
  }
  return [{ x, z }, bq, ...P.slice(best + 1)];
}
