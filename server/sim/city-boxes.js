// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One snapshot per physics step. A signal gives permission to enter, not
// permission to stop across the other road. Traffic already inside goes first.
import { lightAt, DRIVE } from '../../shared/car-route.js';
import { HELD_PAST } from '../../shared/constants.js';

/** A left turn on a plain green (no arrow) goes only with no car arriving from straight ahead within this many s, and
 *  the junction empty (2026-12-13, the product owner: left turns waited for the arrow, one a round, even with nothing
 *  coming). */
export const LEFT_GAP = 6;
/** The way a car heads, as one of four: 0 east (+x), 1 west, 2 south (+z), 3 north — the opposite is code ^ 1. */
export const headCode = (hx, hz) => (Math.abs(hx) > Math.abs(hz) ? (hx > 0 ? 0 : 1) : (hz > 0 ? 2 : 3));
/** s until a car `d` m short of a stop line at speed v reaches it (one waiting at the line goes in about 2 s on green). */
const etaOf = (d, v) => (v > 0.5 ? d / v : 2 + Math.max(0, d) / 3);

function junction(traffic, x, z) {
  const g = traffic.g, i = Math.round((x - g.X[0]) / g.px), j = Math.round((z - g.Z[0]) / g.pz);
  if (i < 0 || i > g.nx || j < 0 || j > g.nz) return -1;
  return j * (g.nx + 1) + i;
}

export function cityBoxes(traffic, cars, others) {
  const { g, city } = traffic, boxes = new Map();
  // On a custom island with no grid, only the drawn roads own junctions.
  if (g.empty) return boxes;
  const width = city.offsets.at(-1) + 2;
  function occupy(o, fx, fz) {
    const ix = junction(traffic, o.x, o.z);
    if (ix < 0 || o.approach?.ix === ix) return;
    const x = o.x - g.X[ix % (g.nx + 1)], z = o.z - g.Z[Math.floor(ix / (g.nx + 1))];
    const radius = o.len / 2;
    if (Math.max(Math.abs(x), Math.abs(z)) > city.stop + radius) return;
    const along = x * fx + z * fz;
    if (along + radius < -city.stop || along - radius > width) return;
    // A short first road leg can start between the painted bar and the
    // turn. The queued cars behind it cannot leave until it has turned.
    if (along < -width - 1 && o.v < .3) return;
    const turning = o.turning || Math.min(Math.abs(fx), Math.abs(fz)) > .15;
    if (!turning && Math.abs(x * fz - z * fx) > width) return;
    // Bits are the *blocked* axes. Left and U turns sweep both through lanes.
    const mask = turning ? 3 : Math.abs(fx) > Math.abs(fz) ? 1 : 2;
    boxes.set(ix, (boxes.get(ix) || 0) | mask);
  }
  // Who is arriving at each junction, from which way, and how soon (boxes.eta: ix * 4 + headCode → s): for a left turn on
  // a plain green, the cars coming the other way (a resident's car turning left there too crosses no one: left out).
  const eta = boxes.eta = new Map();
  const arrive = (ix, code, d, v) => { if (!(d >= -0.5 && d <= 60)) return; const k = ix * 4 + code, e = etaOf(d, v); if (!(eta.get(k) <= e)) eta.set(k, e); };
  for (const o of traffic.all.values()) {
    if (o.mode !== 0) continue;
    if (o.x === undefined) traffic.pose(o);
    occupy(o, Math.cos(o.yaw), -Math.sin(o.yaw));
    const l = o.lane;
    if (l && !l.graph && l.stops) {
      const front = o.s + o.len / 2, st = l.stops.find(x => x.s >= front - 0.5);
      if (st) arrive(st.ix, l.axis === 0 ? (l.dir > 0 ? 2 : 3) : (l.dir > 0 ? 0 : 1), st.s - front, o.v || 0);
    }
  }
  for (const o of cars) {
    occupy(o, o.fx, o.fz);
    const A = o.approach;
    if (A && A.stop.turn !== 'left') arrive(A.ix, headCode(o.fx, o.fz), A.stop.s - o.s - o.len / 2, o.v || 0);
  }
  for (const o of others) if (o.len > 1 && o.fx !== undefined) occupy(o, o.fx, o.fz);
  return boxes;
}
/** Whether a left turn at junction ix by car c may go on a plain green: the junction empty and nothing arriving from
 *  straight ahead within LEFT_GAP s (a turn already crossing marks the junction full: gate). */
function leftClear(boxes, ix, c, occupied) {
  if (occupied) return false;
  const opp = boxes.eta?.get(ix * 4 + (headCode(c.fx, c.fz) ^ 1));
  return !(opp < LEFT_GAP);
}

// Both the older grid and the road kit use the city's lights, but only
// the former has stop.city. Ignore signals on unrelated island roads.
export function cityStop(traffic, st, c) {
  if (traffic.g.empty) return;
  const front = c.s + c.len / 2;
  for (const stop of st.route.stops) {
    // (standing with its nose just over the bar it has not gone: the junction still rules it — shared/car-route.js)
    const held = stop.s < front && stop.kind === 'signal' && c.v < 1 && front - stop.s < HELD_PAST;
    if (stop.s < front && !held) {
      if (stop.turn === 'left' && front - stop.s < 2 * traffic.city.stop) c.turning = true;
      continue;
    }
    if (stop.s - front > 40 || stop.kind !== 'signal') return;
    if (stop.city) return { stop, ...stop.city };
    const p = st.route.plans?.get(stop.key);
    if (!p) return;
    const ix = junction(traffic, p.x, p.z), g = traffic.g;
    if (ix < 0 || Math.abs(p.x - g.X[ix % (g.nx + 1)]) > 1 ||
        Math.abs(p.z - g.Z[Math.floor(ix / (g.nx + 1))]) > 1) return;
    return { stop, ix, axis: p.phases[stop.arm] };
  }
}

/** The next stop line on a drive's way after `stop` (its arc length), or Infinity: its last stretch. */
function nextLine(st, stop) { const S = st.route.stops, k = S.indexOf(stop); return k >= 0 && k + 1 < S.length ? S[k + 1].s : Infinity; }
/** Arc length along a drive's path where it is clear of junction ix's crossing lanes (kept on the stop): past the
 *  point of its way nearest the junction's middle (straight on and a left turn go through the crossing lanes; a
 *  right turn only rounds their corner), where it is beyond them. */
function boxExit(traffic, st, stop, ix) {
  if (stop.exitS !== undefined) return stop.exitS;
  const g = traffic.g, { pts, S } = st.route, cx = g.X[ix % (g.nx + 1)], cz = g.Z[Math.floor(ix / (g.nx + 1))];
  const clear = traffic.city.offsets.at(-1) + 2 + 3, far = stop.s + 3 * traffic.city.stop;
  let k = 0, best = Infinity, at = -1;
  while (k < S.length && S[k] < stop.s) k++;
  for (let j = k; j < S.length && S[j] <= far; j++) { const d = Math.hypot(pts[2 * j] - cx, pts[2 * j + 1] - cz); if (d < best) { best = d; at = j; } }
  if (at < 0) return (stop.exitS = stop.s + traffic.city.stop + clear);
  for (k = at; k < S.length - 1 && Math.hypot(pts[2 * k] - cx, pts[2 * k + 1] - cz) < clear; k++);
  return (stop.exitS = S[k]);
}

export function gate(traffic, c, st, front, now, exitRoom = null, through = false) {
  const approach = c.approach;
  if (!approach) return front;
  const { ix, axis, stop } = approach, boxes = traffic.cityBlocks;
  const d = Math.max(0, stop.s - c.s - c.len / 2 - DRIVE.stopShort);
  if (front.room <= d) return front;
  const occupied = boxes.get(ix) || 0, left = stop.turn === 'left';
  // (by: what holds it — its 'light', or other 'cars': held by those too long it goes through them). A left turn goes on
  // its arrow, or on a plain green when nothing is coming the other way (leftClear).
  if (left) { const lt = lightAt(stop, st.route.plans, now); if (lt !== 3 && !(lt === 2 && leftClear(boxes, ix, c, occupied))) return { room: d, v: 0, by: 'light' }; }
  if (through) { if (left && d < 4) { boxes.set(ix, 3); } return front; }
  const blocked = left ? occupied : occupied & (1 << axis);
  const clearance = traffic.city.stop + traffic.city.offsets.at(-1) + 2 + c.len;
  if (blocked || (front.v < 2 && front.room < d + clearance)) return { room: d, v: 0, by: 'cars' };
  // Room beyond the crossing lanes for this car and the moving cars ahead of it (./drive-traffic.js exitRoom); a car
  // too close to the bar to stop in comfort has already committed.
  if (exitRoom && front.room < Infinity && d >= c.v * c.v / (2 * DRIVE.decel) - 1 && !exitRoom(boxExit(traffic, st, stop, ix), nextLine(st, stop))) return { room: d, v: 0, by: 'cars' };
  if (left && d < 4) boxes.set(ix, 3);
  return front;
}
