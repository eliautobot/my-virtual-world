// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Scheduled drivers and live traffic share the same pre-step snapshot. A
// clear road costs no extra messages. Only change the remainder of a ride
// when its existing timetable would catch a queue or the queue pulls away.
import { carAt, driveS, driveTimetable, timedDrive, lightAt, DRIVE } from '../../shared/car-route.js';
import { QUEUE_LOOK, queueRoom } from '../../shared/vehicle-traffic.js';
import { SERVICES, serviceOf } from '../../shared/robotaxi.js';
import { appendDrive, evalPlan, Plan, residentLength } from './plan.js';

const key = r => r.i + ':' + (r.tIn ?? r.t0);

// Project onto the driver's next stretch of road, not an infinite ray from
// its nose. This also sees a queue round a bend and a lane being merged into.
function nearest(c, { path, route }, traffic, others, cars, now) {
  // A left turn from the kerb lane cuts across the parallel through
  // lane. Let that lane start first on green, but not on a left arrow.
  const turn = route.stops.find(s => s.s >= c.s);
  const left = turn?.city && turn.turn === 'left' && turn.s - c.s < 22 &&
    lightAt(turn, route.plans, now + .25) !== 3;
  const { pts, S } = path, end = c.s + QUEUE_LOOK;
  let first = 1;
  while (first < S.length && S[first] <= c.s) first++;
  let best = Infinity, speed = 0;
  function see(o, len) {
    if (o === c || Math.abs(o.x - c.x) > QUEUE_LOOK || Math.abs(o.z - c.z) > QUEUE_LOOK) return;
    if (left && o.mode === 0 && c.fx * Math.cos(o.yaw) - c.fz * Math.sin(o.yaw) > .93) {
      const dx = o.x - c.x, dz = o.z - c.z;
      const side = c.fx * dz - c.fz * dx, along = c.fx * dx + c.fz * dz;
      if (side < -2.25 && side > -4.6 && along > -Math.max(4, o.v * 1.6) && along < 5 + len / 2) {
        const bar = Math.max(0, turn.s - DRIVE.stopShort - c.len / 2 - c.s);
        if (bar < best) { best = bar; speed = 0; }
      }
    }
    for (let j = first; j < S.length && S[j - 1] < end; j++) {
      const k = j * 2 - 2, h = S[j] - S[j - 1];
      if (h < 1e-6) continue;
      const x = o.x - pts[k], z = o.z - pts[k + 1];
      const fx = (pts[k + 2] - pts[k]) / h, fz = (pts[k + 3] - pts[k + 1]) / h;
      const u = x * fx + z * fz;
      if (u < 0 || u > h + (j === S.length - 1 ? len / 2 : 0)) continue;
      const side = fx * z - fz * x;
      if (Math.abs(side) >= 2.25) continue;
      const dot = o.fx !== undefined ? fx * o.fx + fz * o.fz :
        o.yaw !== undefined ? fx * Math.cos(o.yaw) - fz * Math.sin(o.yaw) : 1;
      const room = queueRoom(S[j - 1] + u - c.s, side, c.len, len, dot);
      if (room < best) { best = room; speed = Math.max(0, (o.v || 0) * dot); }
    }
  }
  for (const o of traffic.all.values()) {
    if (o.mode === 1) continue; // already represented by the driver's physical dimensions
    if (o.mode === 0 && o.x === undefined) traffic.pose(o);
    const len = o.len || serviceOf(o)?.L;
    if (len) see(o, len);
  }
  for (const o of others) see(o, o.len);
  for (const o of cars) see(o, o.len);
  return { room: best, v: speed };
}

// A short forecast avoids both sending a plan per physics frame and letting
// a stopped car depart on a stale green. Recheck a closing gap frequently;
// renew a stationary hold only as its predicted release approaches.
function correction(c, st, front, now) {
  const { room, v } = front, old = st.leader, D = st.path;
  const advance = dt => driveS(D, now + dt) - c.s;
  const imminent = advance(.5) > room + .5 * v + .03;
  const closing = Math.max(0, c.v - v);
  const braking = closing * closing / (2 * DRIVE.decel) + .5 * closing;
  const catching = imminent || (braking > room && advance(.5) > .5 * v + .02);
  if (old && now >= old.until) st.leader = null;
  if (st.leader) {
    const error = c.s + room - (old.at + old.v * (now - old.start));
    const opens = error > 1.4 || (v > old.v + 1 && error > .2);
    if (!opens && !imminent && (!catching || (error > -.8 && v >= old.v - 1))) return;
    if (!opens && !catching) return;
  } else if (!catching) return;
  // Releasing a restriction can expose a second, slower leader. The next
  // sample can take it into account once the car actually starts moving.
  return catching ? { start: now, at: c.s + room, v, until: now + (v < .1 ? 9 : 4) } : null;
}

export class DriveTraffic {
  constructor(sim) {
    this.sim = sim;
    this.records = new Map();
    this.state = new WeakMap(); // road maps, plan references and forecasts never go on the wire
  }
  add(r, details) {
    this.records.set(key(r), r);
    if (details) this.state.set(r, { ...details, len: residentLength(r.i, SERVICES.find(x => x.n === r.taxi)) });
    this.sim.emit({ t: 'rcar', ...r });
  }
  remove(r) {
    this.records.delete(key(r));
    this.sim.emit({ t: 'rcarRemove', i: r.i, tIn: r.tIn, t0: r.t0 });
  }
  active(now) {
    const out = [];
    for (const [id, r] of this.records) {
      if (r.t1 < now) { this.records.delete(id); continue; }
      const st = this.state.get(r), a = this.sim.agents[r.i];
      // A new order may have replaced the plan before the ride started.
      // A continuation shares its original exit segment.
      if (st && now < r.tOut && (!a?.plan || a.p.retired || (st.checked !== a.plan && !a.plan.segs.includes(st.exit)))) {
        this.remove(r); continue;
      }
      if (st) st.checked = a?.plan;
      out.push(r);
    }
    return out;
  }
  positions(traffic, others, now) {
    const cars = [], checks = [];
    for (const r of this.active(now)) {
      const st = this.state.get(r);
      if (!st || now < r.t0) continue;
      const D = st.path ??= timedDrive(r), c = carAt(D, now);
      c.len = st.len; c.fx = c.dx; c.fz = c.dz;
      c.v = Math.max(0, (c.s - driveS(D, now - .1)) * 10);
      // A newly requested pickup may already have a car across its
      // footprint. Wait on foot for a slot; never insert into a queue.
      if (traffic && !st.admitted && now < r.tIn && this.blocked(c, traffic, others, cars)) {
        this.defer(r, st, now);
        continue;
      }
      if (traffic) st.admitted = true;
      cars.push(c);
      if (traffic && now >= r.ts[0] && now < r.ts.at(-1) && !(now < st.check)) {
        st.check = now + .09;
        checks.push({ r, st, c });
      }
    }
    for (const { r, st, c } of checks) {
      const leader = correction(c, st, nearest(c, st, traffic, others, cars, now), now);
      if (leader !== undefined || st.refresh) this.retime(r, st, c, leader, now);
      st.refresh = false;
    }
    return cars;
  }
  blocked(c, traffic, others, cars) {
    function overlaps(o) {
      const dx = o.x - c.x, dz = o.z - c.z;
      return Math.abs(dx * c.fz - dz * c.fx) < 2.15 &&
        Math.abs(dx * c.fx + dz * c.fz) < (c.len + (o.len || serviceOf(o)?.L || 4.6)) / 2 + .6;
    }
    for (const o of traffic.all.values()) {
      if (o.mode === 0 && o.x === undefined) traffic.pose(o);
      if (overlaps(o)) return true;
    }
    return others.some(o => o.len > 1 && overlaps(o)) || cars.some(overlaps);
  }
  defer(r, st, now) {
    const a = this.sim.agents[r.i], P = a.plan, t = r.tIn;
    r.t0 = now + 2;
    if (r.t0 >= t) {
      const k = P.segs.indexOf(st.entry);
      if (k < 0) return;
      const prev = P.segs[k - 1];
      if (prev === st.wait && prev) prev.dur += 3;
      else {
        st.wait = { ...st.entry, x: prev?.x ?? P.sx, y: prev?.y ?? P.sy, z: prev?.z ?? P.sz, flags: 0, veh: 0, dur: 3 };
        P.segs.splice(k, 0, st.wait);
      }
      r.t0 -= 3; // shift() moves the whole trip, including its next pickup check
      this.shift(a, t, 3, null);
    } else this.sim.emit({ t: 'rcar', ...r });
  }
  retime(r, st, c, leader, now) {
    const sim = this.sim, a = sim.agents[r.i], P = a.plan;
    const end = P.segs.indexOf(st.exit), e = evalPlan(P, now);
    if (end <= e.k) return;
    const T = driveTimetable(st.route, now, { plans: st.route.plans, carLen: c.len, resume: c, leader });
    // Keep the near past for lagging clients. Don't accumulate a knot per
    // correction forever in a long jam. Keep the original departure time.
    const ks = [], ts = [];
    for (let j = 0; j < r.ts.length && r.ts[j] < now - .001; j++) {
      if (!j || r.ts[j + 1] >= now - sim.margin()) { ks.push(r.ks[j]); ts.push(r.ts[j]); }
    }
    r.ks = ks.concat(T.ks); r.ts = ts.concat(T.ts);
    st.path = timedDrive(r); st.leader = leader;
    // Cut only the untravelled part. Keep the boarding/exit, later walk,
    // occupation and all other segments intact, including their references.
    const rest = new Plan(now, e);
    appendDrive(rest, st.path, st.y);
    if (now > e.t0 + 1e-6)
      rest.segs.unshift({ ...e.s, dur: now - e.t0, x: c.x, y: st.y(c.x, c.z), z: c.z });
    P.segs.splice(e.k, end - e.k, ...rest.segs);
    const was = r.tOut, delta = rest.t + st.exit.dur - was;
    r.tOut += delta; r.t1 += delta;
    sim.dirty.add(a.i);
    sim.emit({ t: 'rcar', ...r });
    if (Math.abs(delta) >= 1e-6) this.shift(a, was, delta, r);
  }
  shift(a, was, delta, current) {
    const sim = this.sim;
    a.plan.t += delta;
    sim.dirty.add(a.i);
    if (a.act) for (const k of ['start', 'travelEnd', 'holdStart', 'holdEnd'])
      if (a.act[k] >= was) a.act[k] += delta;
    if (a.busyUntil >= was) a.busyUntil += delta;
    for (const slot of a.resv || []) for (const row of sim.brain.res.get(slot) || []) {
      if (row[0] !== a.i) continue;
      if (row[1] >= was) row[1] += delta;
      if (row[2] >= was) row[2] += delta;
    }
    // A plan can already include a return trip. Rekey it on both sides.
    for (const other of [...this.records.values()]) {
      if (other === current || other.i !== a.i || !(other.tIn >= was)) continue;
      this.remove(other);
      for (const k of ['t0', 'tIn', 'tOut', 't1']) other[k] += delta;
      other.ts = other.ts.map(t => t + delta);
      const st = this.state.get(other);
      st.path = null; st.refresh = true; // new departure, new signal phases
      this.add(other);
    }
    sim.schedule(a, true);
  }
}
