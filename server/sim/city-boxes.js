// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One snapshot per physics step. A signal gives permission to enter, not
// permission to stop across the other road. Traffic already inside goes first.
import { lightAt, DRIVE } from '../../shared/car-route.js';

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
  for (const o of traffic.all.values()) {
    if (o.mode !== 0) continue;
    if (o.x === undefined) traffic.pose(o);
    occupy(o, Math.cos(o.yaw), -Math.sin(o.yaw));
  }
  for (const o of cars) occupy(o, o.fx, o.fz);
  for (const o of others) if (o.len > 1 && o.fx !== undefined) occupy(o, o.fx, o.fz);
  return boxes;
}

// Both the older grid and the road kit use the city's lights, but only
// the former has stop.city. Ignore signals on unrelated island roads.
export function cityStop(traffic, st, c) {
  if (traffic.g.empty) return;
  const front = c.s + c.len / 2;
  for (const stop of st.route.stops) {
    if (stop.s < front) {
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

export function gate(traffic, c, st, front, now) {
  const approach = c.approach;
  if (!approach) return front;
  const { ix, axis, stop } = approach, boxes = traffic.cityBlocks;
  const d = Math.max(0, stop.s - c.s - c.len / 2 - DRIVE.stopShort);
  if (front.room <= d) return front;
  const occupied = boxes.get(ix) || 0, left = stop.turn === 'left';
  const blocked = left ? occupied || lightAt(stop, st.route.plans, now) !== 3 : occupied & (1 << axis);
  const clearance = traffic.city.stop + traffic.city.offsets.at(-1) + 2 + c.len;
  if (blocked || (front.v < 2 && front.room < d + clearance)) return { room: d, v: 0 };
  if (left && d < 4) boxes.set(ix, 3);
  return front;
}
