// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Contact effects are short-lived and visible only in the immediate area.
// No pose packet, including its optional cosmetic hint, can nominate an
// object to push. The server measures closing velocity and overlap itself.
import { hitRow, fromHitRow, isProp, shellDistance, streetCode, breakable, setFallen } from '../../shared/vehicle-impacts.js';
const dot = (x, z, n) => x * n.x + z * n.z;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
function axes(c) {
  const x = Math.cos(c.yaw),
    z = -Math.sin(c.yaw);
  return [
    { x, z },
    { x: -z, z: x },
  ];
}
function extent(a, r, n) {
  return Math.abs(dot(a[0].x, a[0].z, n)) * r.halfLength + Math.abs(dot(a[1].x, a[1].z, n)) * r.halfWidth;
}
// SAT normal of the least penetrating face, from driver to target.
function face(a, r, b, s) {
  const A = axes(a),
    B = axes(b);
  let best = -Infinity,
    normal = null;
  for (const n of [...A, ...B]) {
    const d = dot(b.x - a.x, b.z - a.z, n),
      gap = Math.abs(d) - extent(A, r, n) - extent(B, s, n);
    if (gap > best) {
      best = gap;
      normal = { x: n.x * Math.sign(d), z: n.z * Math.sign(d) };
    }
  }
  return best <= 0.22 && best > -0.72 ? normal : null;
}
export class ImpactRelay {
  constructor(manager, R) {
    this.m = manager;
    this.R = R;
    this.events = [];
    this.seen = new WeakMap();
    this.sequence = 0;
    this.moving = new Map();
    this.last = new Map();
    this.bytes = 0;
    this.down = new Map();
    this.streetSeen = new WeakMap();
    this.version = 0;
  }
  newLayout() {
    // Never let an id from a replaced street layout affect another post.
    for (const [code, previous] of this.down) {
      const spot = breakable(this.m.street, code);
      if (!spot || spot.x !== previous.x || spot.z !== previous.z) this.down.delete(code);
      else setFallen(this.m.street, code, true);
    }
    this.events.length = 0;
    this.version++;
  }
  breakAt(h, now, c, s, vx, vz, rigid = false) {
    const code = streetCode(h.kind, h.target);
    if (!code || h.scrape || this.down.size >= 32 || this.down.has(code)) return;
    const place = breakable(this.m.street, code);
    if (!place || h.speed < place.threshold) return;
    // A hint is not permission to remove a collider. Measure the approach
    // against the struck face, from the two server-accepted poses. The
    // rigid-host branch already has an authoritative solver contact.
    let nx = h.nx,
      nz = h.nz;
    if (!rigid) {
      if (now - c.inputAt > 250 || Math.abs(s.y) > 0.95) return;
      const r = this.m.rig(c);
      if (
        Math.min(
          ...[c, s, { x: (c.x + s.x) / 2, z: (c.z + s.z) / 2, yaw: s.yaw }].map((p) => Math.abs(shellDistance(p, r, place)))
        ) > 0.54
      )
        return;
      const dx = place.x - s.x,
        dz = place.z - s.z,
        co = Math.cos(s.yaw),
        si = Math.sin(s.yaw),
        x = co * dx - si * dz,
        z = si * dx + co * dz;
      const front = Math.abs(x) - r.halfLength >= Math.abs(z) - r.halfWidth;
      nx = front ? co * Math.sign(x) : si * Math.sign(z);
      nz = front ? -si * Math.sign(x) : co * Math.sign(z);
      const speed = vx * nx + vz * nz;
      if (speed < place.threshold || (code < 0 && speed - s.vx * nx - s.vz * nz < place.threshold * 0.42)) return;
    }
    setFallen(this.m.street, code, true);
    this.down.set(code, { ...place, age: now, until: now + place.life, angle: Math.round(1000 * Math.atan2(nz, nx)) || 0 });
    this.version++;
  }
  occupied(p) {
    const m = this.m;
    for (const car of m.all.values()) {
      if (Math.abs(car.x - p.x) > 10 || Math.abs(car.z - p.z) > 10 || Math.abs(car.y || 0) > 3.6) continue;
      if (shellDistance(car, m.rig(car), p) < 0.85) return true;
    }
    for (const w of m.players.byId.values()) if (w.ctx === -1 && Math.hypot(w.x - p.x, w.z - p.z) < 1.15) return true;
    // Existing pedestrian proxies cover moving agents close to a driven car.
    return !!m.physics.intersectionWithShape(
      { x: p.x, y: 0.95, z: p.z },
      { x: 0, y: 0, z: 0, w: 1 },
      new this.R.Ball(0.86),
      undefined,
      undefined,
      undefined,
      undefined,
      (col) => col.hitKind === 'player' || col.hitKind === 'person' || col.hitKind === 'car'
    );
  }
  recover(now) {
    for (const [key, p] of this.down) {
      if (now < p.until) continue;
      if (this.occupied(p)) {
        p.until = now + 2000;
        continue;
      }
      setFallen(this.m.street, key, false);
      this.down.delete(key);
      this.version++;
    }
  }
  // Full *nearby* changes, not a log. A late joiner sees stumps without
  // replaying the crash. A stationary observer costs nothing between edits.
  syncStreet(ws, view, now) {
    const prev = this.streetSeen.get(ws);
    if (!this.down.size && !prev?.key) return;
    if (prev && prev.version === this.version && (view.x - prev.x) ** 2 + (view.z - prev.z) ** 2 < 24 ** 2) return;
    const rows = [];
    for (const [code, p] of this.down) {
      if ((p.x - view.x) ** 2 + (p.z - view.z) ** 2 <= 175 ** 2)
        rows.push([code, p.angle, clamp(Math.round(now - p.age), 0, 12000)]);
    }
    const key = rows.map((a) => a[0]).join(',');
    this.streetSeen.set(ws, { x: view.x, z: view.z, key, version: this.version });
    if ((prev?.key || '') === key) return;
    const msg = { t: 'vstreet', rows };
    this.m.players.send(ws, msg);
    this.bytes += JSON.stringify(msg).length;
  }
  // Only called for an accepted browser pose, after ownership checks.
  accept(c, s, rows, now) {
    const vx = c.vx ?? 0,
      vz = c.vz ?? 0;
    const loss = Math.hypot(vx - s.vx, vz - s.vz);
    if (loss > 1.25 && Math.hypot(vx, vz) > 1.75 && now - c.inputAt < 350) this.transfer(c, s, vx, vz, s.vx, s.vz, now);
    if (!Array.isArray(rows) || !rows.length || rows.length > 2) return;
    if (now - (c.hintAt ?? -Infinity) >= 120) {
      c.hintAt = now;
      c.hintCount = 0;
    }
    if ((c.hintCount += rows.length) > 3) return;
    const r = this.m.rig(c);
    for (const row of rows) {
      const h = fromHitRow(c.id, row);
      if (
        !h ||
        Math.abs(h.y - s.y) > r.height + 0.65 ||
        h.y < s.y - 0.4 ||
        Math.min(Math.abs(shellDistance(c, r, h)), Math.abs(shellDistance(s, r, h))) > 1.1
      )
        continue;
      let closing = Math.max(Math.hypot(vx, vz), Math.hypot(s.vx, s.vz));
      const near = (x, z, d) => Math.hypot(x - h.x, z - h.z) <= d;
      if (isProp(h.kind)) {
        const p = this.m.street.items[h.target];
        if (!p || p.kind !== h.kind || !near(p.x, p.z, 0.08) || h.y > p.top + 0.6) continue;
      } else if (h.kind === 'tree') {
        const t = this.m.street.trees[h.target];
        if (!t || !near(t[0], t[1], 0.6)) continue;
      } else if (h.kind === 'car') {
        const b = this.m.all.get(h.target);
        if (!b || b === c || Math.abs(b.y - s.y) > 2.3) continue;
        const speed = Math.abs(b.v || 0);
        if (Math.abs(shellDistance(b, this.m.rig(b), h)) > 1.05 + Math.min(4, speed * 0.23)) continue;
        closing += speed;
      } else if (h.kind === 'person' || h.kind === 'player') {
        let person;
        if (h.kind === 'player') person = this.m.players.byId.get(h.target);
        else {
          if (!this.walkers || now - this.walkerTime > 200) {
            this.walkerTime = now;
            this.walkers = new Map(this.m.actors().map((p) => [p.id, p]));
          }
          person = this.walkers.get('n:' + h.target);
        }
        if (
          !person ||
          person.vehicleId ||
          person.ctx !== -1 ||
          !near(person.x, person.z, 2.2) ||
          Math.abs((person.y || 0) - h.y) > 2.2
        )
          continue;
      } else {
        if (
          !this.m.physics.intersectionWithShape(
            h,
            { x: 0, y: 0, z: 0, w: 1 },
            new this.R.Ball(0.48),
            undefined,
            undefined,
            undefined,
            undefined,
            (col) => this.m.solid.has(col.handle)
          )
        )
          continue;
        h.target = 0;
      }
      if (closing < 0.45) continue;
      h.speed = Math.min(h.speed, closing * 1.24 + 0.5);
      const code = streetCode(h.kind, h.target);
      if (code && this.down.has(code)) continue;
      this.breakAt(h, now, c, s, vx, vz);
      this.publish(h, now, c.owner);
    }
  }
  record = (h) => {
    const c = this.m.all.get(h.id),
      now = this.m.at;
    if (!c?.driver) return;
    if (h.kind === 'car' && !h.scrape) {
      const v = this.m.body(c),
        t = this.m.all.get(h.target);
      if (v && t) {
        const u = v.body.linvel();
        this.push(c, { ...c, ...v.body.translation() }, t, v.approachX, v.approachZ, u.x, u.z, now);
      }
    }
    this.breakAt(h, now, c, null, 0, 0, true);
    this.publish(h, now, null);
  };
  transfer(c, s, vx, vz, ux, uz, now) {
    const m = this.m,
      r = m.rig(c),
      shape = new this.R.Cuboid(r.halfLength + 0.22, r.height * 0.36, r.halfWidth + 0.22);
    let target;
    m.physics.intersectionsWithShape({ x: s.x, y: s.y + 0.18 + r.height * 0.5, z: s.z }, s.rotation, shape, (col) => {
      if (col.hitKind !== 'car' || col.hitId === c.id) return true;
      const b = m.all.get(col.hitId);
      if (b && !b.driver && b.mode !== 1 && face(s, r, b, m.rig(b))) {
        target = b;
        return false;
      }
      return true;
    });
    if (target) this.push(c, s, target, vx, vz, ux, uz, now);
  }
  push(c, s, b, vx, vz, ux, uz, now) {
    const m = this.m;
    if (
      b.stockKey || // on the dealer's wheel stops until purchase
      b.driver ||
      b.mode === 1 ||
      m.body(b) ||
      now - (b.bumpAt ?? -Infinity) < 1200 ||
      this.moving.size >= 8 ||
      this.moving.has(b.id)
    )
      return;
    const r = m.rig(c),
      t = m.rig(b),
      n = face(s, r, b, t);
    if (!n) return;
    const approach = Math.min(dot(vx, vz, n), dot(vx - ux, vz - uz, n));
    if (approach < 1.22) return;
    b.bumpAt = now;
    if (b.mode === 0) {
      b.v = Math.max(0, b.v * 0.36);
      return;
    }
    // An unoccupied, parked body needs no continuing solver island. Move it
    // under dry friction for <1 s with a conservative same-level clearance test.
    const speed = Math.min(3.8, approach * 0.32 * Math.min(1.2, (r.halfLength / t.halfLength) ** 0.85));
    const offset = (s.x - b.x) * n.z - (s.z - b.z) * n.x;
    this.moving.set(b.id, {
      b,
      n,
      speed,
      turn: clamp(-offset * 0.115, -0.27, 0.27),
      source: c.id,
      shape: new this.R.Cuboid(t.halfLength, 0.36 * t.height, t.halfWidth),
    });
  }
  advance(dt) {
    const m = this.m;
    if (this.down.size) this.recover(m.at);
    while (this.events.length && m.at - this.events[0].time > 450) this.events.shift();
    for (const [id, u] of this.moving) {
      const b = u.b;
      if (m.all.get(id) !== b || b.mode !== 2 || b.driver || m.body(b)) {
        this.moving.delete(id);
        continue;
      }
      const r = m.rig(b),
        n = u.n;
      let left = dt;
      while (left > 0 && u.speed > 0.04) {
        const step = Math.min(left, 1 / 60);
        left -= step;
        const dist = u.speed * step,
          x = b.x + dist * n.x,
          z = b.z + dist * n.z,
          yaw = b.yaw + dist * u.turn;
        const gy = m.players.groundY(x, z, -1);
        if (
          !Number.isFinite(gy) ||
          Math.abs(gy - (b.y || 0)) > 0.12 ||
          m.physics.intersectionWithShape(
            { x, y: gy + 0.18 + r.height / 2, z },
            { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
            u.shape,
            undefined,
            undefined,
            undefined,
            undefined,
            (col) => col.hitKind !== 'floor' && !(col.hitKind === 'car' && (col.hitId === id || col.hitId === u.source))
          )
        ) {
          u.speed = 0;
          break;
        }
        Object.assign(b, { x, y: gy, z, yaw, s: (b.s || 0) + dist * (n.x * Math.cos(yaw) - n.z * Math.sin(yaw)) });
        u.speed = Math.max(0, u.speed - step * 4.6);
        m.dirty = true;
      }
      if (u.speed <= 0.04) this.moving.delete(id);
    }
  }
  publish(h, time, skip) {
    const pair = h.kind === 'car' ? [Math.min(h.id, h.target), Math.max(h.id, h.target)] : [h.id, h.target];
    const key = h.kind + ':' + pair.join(':');
    if (time - (this.last.get(key) ?? -Infinity) < (h.scrape ? 550 : 285)) return;
    if (this.last.size >= 192) this.last.delete(this.last.keys().next().value);
    this.last.set(key, time);
    if (this.events.length >= 64) this.events.shift();
    this.events.push({ time, skip, sequence: ++this.sequence, id: h.id, x: h.x, z: h.z, row: hitRow(h) });
  }
  stream(ws, view, time) {
    let last = this.seen.get(ws) || 0;
    if (last === this.sequence) return;
    const rows = [];
    for (const e of this.events) {
      if (e.sequence <= last || ws === e.skip || time - e.time > 450 || (view.x - e.x) ** 2 + (view.z - e.z) ** 2 > 105 ** 2)
        continue;
      rows.push([e.id, ...e.row]);
      if (rows.length === 8) break;
    }
    this.seen.set(ws, this.sequence);
    if (rows.length) {
      const msg = { t: 'vimpact', rows };
      this.m.players.send(ws, msg);
      this.bytes += JSON.stringify(msg).length;
    }
  }
}
