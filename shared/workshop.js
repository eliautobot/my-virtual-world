// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// All dimensions in the module's (s,f) frame. The bay is a through road,
// not an enterable floor: real vehicles stay in the outdoor simulation.
import { toFrame } from './airport-layout.js';
export const isWorkshop = (kind) => kind === 'bodyshop' || kind === 'mechanic';
export const BAY = Object.freeze({ s: -8, f: 19.9, front: 0, rear: -16, width: 9.6, height: 4.85 });
export const workshopGaps = [
  [-33.4, 0.4],
  [13.4, 26.4],
];
// A delivery on the approach points INTO the door. Other deliveries are
// along the office, clear of both the crossing and resident parking.
export const collection = [
  { s: 8.25, f: BAY.f, angle: Math.PI },
  ...[-7.4, -19.6, -26.5].map((f) => ({ s: 14.35, f })),
];
// Structural pieces, furniture envelopes and walkable recesses. No full
// footprint collider across the portals or either side of the rolling road.
export function workshopSolids() {
  const out = [];
  function add(id, label, s, f, w, d, h, kind = 'shopWall') {
    out.push({ id, label, s0: s - w / 2, s1: s + w / 2, f0: f - d / 2, f1: f + d / 2, h, kind });
  }
  for (const j of [-1, 1]) {
    const z = BAY.f + 6.4 * j;
    add('bay-wall' + j, 'Bay partition', -8, z, 16, 0.29, 6.9);
    add('bench' + j, 'Tool cabinets', -8, z - 0.59 * j, 10.6, 0.94, 1.42, 'bench');
    for (const s of [-15.75, -0.25]) add('post' + j + s, 'Roller track', s, BAY.f + j * 5.6, 0.5, 1.6, 5.7);
  }
  add('wing-left', 'Wheel studio', -8, 4.34, 16, 0.32, 5.9);
  add('wing-right', 'Service shop', -8, 33.55, 16, 0.32, 5.9);
  add('wing-back-a', 'Wheel studio', -15.84, 8.87, 0.32, 8.9, 5.9);
  add('wing-back-b', 'Service shop', -15.84, 29.96, 0.32, 6.96, 5.9);
  add('glass', 'Show window', -0.19, 8.9, 0.27, 8.91, 4.8, 'glass');
  add('lift', 'Two-post lift', -5.22, 29.96, 6.85, 4.54, 4.38, 'lift');
  add('service-desk', 'Tool store', -13.9, 29.96, 3.54, 6.93, 3.3, 'bench');
  add('wheel-stand', 'Tyre rack', 1.16, 6.41, 1.06, 3.26, 1.98, 'bench');
  add('air-station', 'Air station', 1.32, 12.13, 1.32, 1.7, 1.92, 'bench');
  add('service-cart', 'Service trolley', 0.95, 28, 0.98, 1.81, 1.24, 'bench');
  add('drums', 'Fluids', 0.81, 32.23, 1.01, 1.95, 1.08, 'bench');
  return out;
}
// Identical tests at the HUD and the server; never trust a client's bay,
// heading, venue or speed. Bound the body even on a diagonal.
export function bayPosition(m, c, rig) {
  if (
    !m ||
    !isWorkshop(m.kind) ||
    !c ||
    !rig ||
    ![m.x, m.y, m.z, m.rot, c.x, c.y, c.z, c.v, c.yaw, rig.halfLength, rig.halfWidth].every(Number.isFinite) ||
    Math.abs(m.y - c.y) > 0.88
  )
    return null;
  const { s, f } = toFrame(m, c.x, c.z);
  const along = s - BAY.s,
    across = f - BAY.f;
  if (Math.abs(along) > 33 || Math.abs(across) > 15.8) return null;
  const d = c.yaw - m.rot,
    ca = Math.abs(Math.cos(d)),
    sa = Math.abs(Math.sin(d));
  const X = Math.abs(along) + rig.halfLength * ca + rig.halfWidth * sa;
  const Z = Math.abs(across) + rig.halfLength * sa + rig.halfWidth * ca;
  const centered = Math.abs(across) <= 1.45 && Math.abs(along) <= 2.1 && X < 6.7 && Z < 4 && ca > 0.91;
  const speed = Math.max(Math.abs(c.v), Math.hypot(c.vx ?? 0, c.vy ?? 0, c.vz ?? 0));
  const upright = !c.rotation || c.rotation.x ** 2 + c.rotation.z ** 2 < 0.04;
  return { m, s, f, along, across, centered, ready: centered && speed < 0.48 && upright, inside: X < 8 && Z < 4.8 };
}
export function serviceBay(world, c, rig) {
  for (const m of world?.worldModules || []) {
    if (!isWorkshop(m.kind) || world.buildings?.[m.terminal]?.gone) continue;
    const q = bayPosition(m, c, rig);
    if (q) return q;
  }
}
// Driver assistance only. This never relocates the car or gates payment;
// a real stop on the pad is required even with a slow network.
export function brakeForBay(p, latched = false) {
  const v = p.c.v;
  if (p.ready) return true;
  if (!Number.isFinite(v) || Math.abs(p.across) > 1.45) return false;
  if (p.centered && Math.abs(v) < 3.8) return true;
  if (v < 0 || v > 15 || p.along < 0 || p.along > 13.5 || Math.cos(p.c.yaw - p.m.rot) > -0.94) return false;
  // Include throttle release and one frame of latency in the stopping
  // distance. Release if stopped short so a tap can finish the approach.
  return (latched && v > 0.5) || p.along < (v * v) / 16 + v * 0.16 + 0.35;
}
// Feed back speed against the distance left every frame instead of
// applying full brakes in pulses, particularly on carbon ceramic builds.
export function bayPressure(p) {
  const v = p.c.v;
  if (p.ready || p.along < 0.58 || v < 0 || Math.cos(p.c.yaw - p.m.rot) > -0.94) return 1;
  return Math.min(1, Math.max(0.09, (v * v) / (20.5 * (p.along - 0.45))));
}
// Clip the ordinary driving camera against the lintels and tool walls,
// not a full building box: straight chase views may see through both doors.
export function workshopView(world, focus, desired) {
  let cap = 1;
  for (const m of world?.worldModules || []) {
    if (
      !isWorkshop(m.kind) ||
      Math.abs(m.x - focus.x) > 62 ||
      Math.abs(m.z - focus.z) > 62 ||
      Math.abs(focus.y - m.y) > 4 ||
      world.buildings?.[m.terminal]?.gone
    )
      continue;
    const a = toFrame(m, focus.x, focus.z),
      b = toFrame(m, desired.x, desired.z);
    const side = a.f - BAY.f,
      span = b.s - a.s,
      df = b.f - a.f,
      dy = desired.y - focus.y;
    const limit = BAY.width * 0.5 - 0.22;
    if (Math.abs(side) >= limit) continue;
    let entry = 0,
      exit = 1;
    if (Math.abs(span) > 0.0001) {
      const front = (BAY.front + 0.34 - a.s) / span,
        back = (BAY.rear - 0.34 - a.s) / span;
      entry = Math.max(entry, Math.min(front, back));
      exit = Math.min(exit, Math.max(front, back));
      if (entry > exit) continue;
    } else if (a.s < BAY.rear - 0.34 || a.s > BAY.front + 0.34) continue;
    const wall = Math.abs(df) < 0.0001 ? Infinity : (Math.sign(df) * limit - side) / df;
    const ceiling = dy <= 0 ? Infinity : (m.y + BAY.height - 0.24 - focus.y) / dy;
    const hit = Math.min(wall, ceiling);
    if (hit <= exit) cap = Math.min(cap, Math.max(0, Math.max(entry, hit) - 0.025));
  }
  return cap;
}
export const finishFields = ['paint', 'glow', 'finish', 'nose', 'sill', 'tail', 'hood', 'wing', 'trim'];
