// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A short lived, bounded trail, not an edit to the map or a player-supplied brush.
// Points follow the leading axle of the authoritative vehicle, including in reverse.
export const CROP_LIFE = 180;
const MAX = 4096,
  BATCH = 48;
export function axle(c, rig) {
  const i = c.v < 0 ? 2 : 0,
    a = rig.wheels[i];
  return { x: c.x + Math.cos(c.yaw) * a.x, z: c.z - Math.sin(c.yaw) * a.x, half: Math.abs(a.z), i };
}
export function connected(a, b, time) {
  if (!a || a.i !== b.i || time - a.t > 0.6 || time < a.t) return false;
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  return d <= Math.min(6, 1 + (time - a.t) * 55);
}

export class FurrowLog {
  constructor(epoch = 0) {
    this.epoch = epoch;
    this.rows = [];
    this.seq = 0;
    this.last = new WeakMap();
    this.views = new WeakMap();
  }
  // c is a server pose. Deliberately ignore wheel.point: its location
  // originates on the driver's machine and need not be under the chassis.
  record(c, rig, surfaces, now) {
    const I = surfaces.island;
    if (!I || c.mode !== 1 || Math.abs(c.v) < 0.3 || !c.wheels?.length) {
      this.last.delete(c);
      return;
    }
    const a = axle(c, rig),
      last = this.last.get(c),
      t = now * 0.001;
    if (!c.wheels[a.i]?.contact || !c.wheels[a.i + 1]?.contact) {
      this.last.delete(c);
      return;
    }
    if (last && last.i === a.i && t - last.t < 0.3 && Math.hypot(last.x - a.x, last.z - a.z) < 0.72) return;
    this.last.delete(c);
    // Reject streets, air, water, yards and uncultivated land.
    if (I.cityDist(a.x, a.z) < 400) return;
    const h = I.height(a.x, a.z);
    if (Math.abs(c.y - h) > 1.4 || surfaces.at(a.x, h, a.z).kind !== 'crop') return;
    this.last.set(c, { ...a, t });
    if (!connected(last, a, t) || Math.hypot(a.x - last.x, a.z - last.z) < 0.09) return;
    const cm = (x) => Math.round(x * 100);
    const id = ++this.seq;
    this.rows[(id - 1) % MAX] = { x: a.x, z: a.z, t, id, cm: [cm(last.x), cm(last.z), cm(a.x), cm(a.z), cm(a.half)] };
  }
  // No additional traffic away from damaged fields. On entering an area
  // replay its still-visible tracks, a few KB at a time, then only deltas.
  packet(ws, view, now) {
    if (!this.seq || !Number.isFinite(view.x + view.z)) return null;
    let s = this.views.get(ws);
    const first = Math.max(1, this.seq - MAX + 1);
    if (!s || Math.abs(view.x - s.x) > 64 || Math.abs(view.z - s.z) > 64) {
      s = { x: view.x, z: view.z, next: first };
      this.views.set(ws, s);
    }
    s.next = Math.max(s.next, first);
    const strokes = [];
    while (s.next <= this.seq && strokes.length < BATCH) {
      const row = this.rows[(s.next++ - 1) % MAX];
      const age = now * 0.001 - row.t;
      if (age >= CROP_LIFE || Math.abs(row.x - s.x) > 180 || Math.abs(row.z - s.z) > 180) continue;
      strokes.push([row.id, ...row.cm, Math.floor(Math.max(0, age))]);
    }
    return strokes.length ? { t: 'vfurrows', epoch: this.epoch, strokes } : null;
  }
}
