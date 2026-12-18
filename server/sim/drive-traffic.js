// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Scheduled drivers and live traffic share the same pre-step snapshot. A
// clear road costs no extra messages. Only change the remainder of a ride
// when its existing timetable would catch a queue or the queue pulls away.
import { driveLevel } from '../../shared/flyovers.js';
import { carAt, driveS, driveTimetable, timedDrive, DRIVE, roadRoute, routePath, pathAt } from '../../shared/car-route.js';
import { jamKey } from './nav.js';
import { QUEUE_LOOK, queueRoom, leadsMerge } from '../../shared/vehicle-traffic.js';
import { SERVICES, serviceOf } from '../../shared/robotaxi.js';
import { THROUGH } from '../../shared/constants.js';
import { cityBoxes, cityStop, gate } from './city-boxes.js';
import { trimPlan, appendDrive, evalPlan, Plan, residentLength } from './plan.js';
import { onGrounds } from '../../shared/module-arrival.js';

// World modules' car parks (2026-12-13, the product owner: "we need corrections for modules so jams dont happen"):
// a car coming in that hasn't moved for STUCK_IN s on the module's grounds (or at its gate) is left there — its resident
// gets out and walks on, the car goes (the valet's); a car leaving that hasn't moved for STUCK_OUT s on them passes the
// cars in its way there for GHOST s. LEFT_BAY: m a car leaving has gone from its space once out of it (./lots.js).
const STUCK_IN = 60, STUCK_OUT = 90, GHOST = 25, LEFT_BAY = 10, GATE_REACH = 30, OUT_ROOM = 12;   // (OUT_ROOM: m of the way out a leaving car needs clear and moving before it is brought round)
// Beyond the city a car doesn't move up to a junction's stop line on green unless there is room for it beyond the
// junction: its box (m) and its own length (the city's rule, ./city-boxes.js gate, for the roads beyond it).
const ISLAND_BOX = 12;
// s a car stands before it counts as part of a jam (new drives go round it); a car held at a junction by other cars: s
// before it takes another way from there, s before it may again.
const JAM_AFTER = 60, REROUTE = Object.freeze({ on: true, after: 60, again: 90 });
// Two cars each waiting for the other (standoff): s of it before one goes on past, s it has to get by.
const STANDOFF = 6, PASS_S = 8;
function islandClear(c, st, front) {
  if (!(front.room < Infinity) || front.v >= 2) return front;
  const stops = st.route?.stops; if (!stops?.length) return front;
  let stop = null;
  for (const x of stops) { if (x.city || (x.kind !== 'signal' && x.kind !== 'sign')) continue; if (x.s - c.len / 2 - DRIVE.stopShort > c.s - 0.5) { stop = x; break; } }
  if (!stop) return front;
  const d = Math.max(0, stop.s - c.s - c.len / 2 - DRIVE.stopShort);
  if (d > 30 || front.room <= d) return front;
  return front.room < d + ISLAND_BOX + c.len ? { room: d, v: 0 } : front;
}

const key = r => r.i + ':' + (r.tIn ?? r.t0);

// Project onto the driver's next stretch of road, not an infinite ray from
// its nose. This also sees a queue round a bend and a lane being merged into.
function nearest(c, { path }, traffic, others, cars, skip = null) {
  const { pts, S } = path, end = c.s + QUEUE_LOOK;
  let first = 1;
  while (first < S.length && S[first] <= c.s) first++;
  let best = Infinity, speed = 0, who = null, ahead = false;
  function see(o, len) {
    if ((c.onDeck || o.onDeck) && Math.abs(c.y - o.y) > 4) return;
    if (o === c || (skip && (o === skip || o.r === skip)) || Math.abs(o.x - c.x) > QUEUE_LOOK || Math.abs(o.z - c.z) > QUEUE_LOOK) return;
    if (Math.abs(o.x - c.x) <= 6 && Math.abs(o.z - c.z) <= 6 &&
        leadsMerge(c, c.fx, c.fz, o, o.fx ?? Math.cos(o.yaw), o.fz ?? -Math.sin(o.yaw))) return;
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
      if (room < best) { best = room; speed = Math.max(0, (o.v || 0) * dot); who = o; ahead = dot > .55 && !!(o.r || o.lane); }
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
  return { room: best, v: speed, who, ahead };   // (ahead: the car in its way is the one before it in its own queue)
}

// Don't block the box (2026-12-13: cars went in behind a moving queue and stood across the other road when it stopped):
// the room beyond a junction for one more car, by the cars ahead on this car's own way — its lane on through the
// junction, or round its turn — nearest first. (1) Up to the first one standing or crawling: the road between the far
// side of the crossing lanes and that car must hold this car and every moving car between (they close up behind it).
// (2) Up to the next stop line on its way (limitS): the road from the crossing lanes to that line must hold this car
// and every car now on the way to it, moving or not (the light there may stop them all).
const BOX_REACH = 130, QUEUE_GAP = 2.7, CRAWL = 2;
export function exitRoom(c, { path }, traffic, others, cars, exitS, limitS = Infinity) {
  const { pts, S } = path, end = c.s + BOX_REACH, list = [];
  let first = 1;
  while (first < S.length && S[first] <= c.s) first++;
  function see(o, len) {
    if ((c.onDeck || o.onDeck) && Math.abs(c.y - o.y) > 4) return;
    if (o === c || Math.abs(o.x - c.x) > BOX_REACH || Math.abs(o.z - c.z) > BOX_REACH) return;
    const ox = o.fx ?? (o.yaw !== undefined ? Math.cos(o.yaw) : undefined), oz = o.fz ?? (o.yaw !== undefined ? -Math.sin(o.yaw) : undefined);
    for (let j = first; j < S.length && S[j - 1] < end; j++) {
      const k = j * 2 - 2, h = S[j] - S[j - 1];
      if (h < 1e-6) continue;
      const x = o.x - pts[k], z = o.z - pts[k + 1];
      const fx = (pts[k + 2] - pts[k]) / h, fz = (pts[k + 3] - pts[k + 1]) / h;
      const u = x * fx + z * fz;
      if (u < 0 || u > h || Math.abs(fx * z - fz * x) >= 2.25) continue;
      if (ox !== undefined && fx * ox + fz * oz < .55) continue; // crossing or oncoming: not in this queue
      const a = S[j - 1] + u - c.s;
      if (a > .5) list.push({ a, len, v: o.v || 0 });
      return;
    }
  }
  for (const o of traffic.all.values()) {
    if (o.mode === 1) continue;
    if (o.mode === 0 && o.x === undefined) traffic.pose(o);
    const len = o.len || serviceOf(o)?.L;
    if (len) see(o, len);
  }
  for (const o of others) if (o.len > 1) see(o, o.len);
  for (const o of cars) see(o, o.len);
  list.sort((p, q) => p.a - q.a);
  let need = c.len + QUEUE_GAP, queued = false;
  for (const o of list) {
    if (c.s + o.a > limitS) break;
    if (!queued && o.v < CRAWL) { if (c.s + o.a - o.len / 2 - exitS < need) return false; queued = true; }
    need += o.len + QUEUE_GAP;
  }
  return !(limitS < Infinity) || limitS - exitS >= need;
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
  // Keep the discretionary city trips from oversubscribing one kerb.
  // Count both pickups and drop-offs: four reservations at the same stop
  // already need about 30 m of queue. Explicit bookings are not diverted.
  available({ pts }, now) {
    let from = 0, to = 0;
    for (const r of this.records.values()) {
      if (r.t1 < now) continue;
      const p = r.pts;
      if (!p) continue;
      for (const k of [0, p.length - 2]) {
        if (Math.hypot(pts[0] - p[k], pts[1] - p[k + 1]) < 8 && ++from >= 4) return false;
        if (Math.hypot(pts.at(-2) - p[k], pts.at(-1) - p[k + 1]) < 8 && ++to >= 4) return false;
      }
    }
    return true;
  }
  add(r, details) {
    this.records.set(key(r), r);
    if (details) this.state.set(r, { ...details, len: details.ownedLength ?? residentLength(r.i, SERVICES.find(x => x.n === r.taxi)) });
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
        this.remove(r); this.sim.nav?.lots?.release(st.lotIn?.u); this.sim.nav?.lots?.release(st.lotOut?.u); continue;
      }
      if (st) st.checked = a?.plan;
      out.push(r);
    }
    return out;
  }
  positions(traffic, others, now) {
    const cars = [], checks = [];
    // An earlier booking may start later. Test new pickups against all
    // cars already on the road, not just the preceding map entries.
    const active = this.active(now);
    const admitted = r => !!this.state.get(r)?.admitted;
    if (traffic && active.length > 1) active.sort((a, b) => admitted(b) - admitted(a));
    for (const r of active) {
      const st = this.state.get(r);
      if (!st || now < r.t0) continue;
      const D = st.path ??= timedDrive(r), c = carAt(D, now);
      c.len = st.len; c.fx = c.dx; c.fz = c.dz;
      if (traffic?.bridgeRoads) {
        const R = traffic.bridgeRoads, level = driveLevel(R, c.x, c.z, c.fx, c.fz);
        c.onDeck = level !== null;
        c.y = level ?? R.top(c.x, c.z);
      }
      c.v = Math.max(0, (c.s - driveS(D, now - .1)) * 10); c.r = r;
      // A newly requested pickup may already have a car across its
      // footprint. Wait on foot for a slot; never insert into a queue.
      if (traffic && !st.admitted && now < r.tIn && (this.blocked(c, traffic, others, cars) || (st.lotOut && this.queuedOut(c, st, traffic, others, cars)))) {
        this.defer(r, st, now);
        continue;
      }
      if (traffic) st.admitted = true;
      if (traffic?.g) c.approach = cityStop(traffic, st, c);
      cars.push(c);
      if (traffic && (st.lotIn || st.lotOut)) this.watch(r, st, c, now);
      if (traffic && now >= r.ts[0] && now < r.ts.at(-1) && !(now < st.check)) {
        st.check = now + .09;
        checks.push({ r, st, c });
      }
    }
    if (traffic?.g) traffic.cityBlocks = cityBoxes(traffic, cars, others);
    for (const { r, st, c } of checks) {
      const ghost = st.ghostUntil > now && st.lotOut && onGrounds(st.lotOut.A.m, c.x, c.z);
      // Held up too long by other cars (not by its light): it goes on through them for a moment, then is an ordinary
      // car again (the product owner, 2026-12-13: "if blocked for too long they just go past each other (through)").
      if (!st.moved || Math.abs(c.s - st.moved.s) > 1) st.moved = { s: c.s, t: now };
      if (st.through && (now >= st.through.until || c.s - st.through.s > THROUGH.m)) { st.through = null; st.moved = { s: c.s, t: now }; }
      const through = !!st.through;
      const front = ghost || through ? { room: Infinity, v: 0 } : nearest(c, st, traffic, others, cars, st.pass && now < st.pass.until ? st.pass.who : null);
      if (!ghost && !through) this.standoff(r, st, c, front, traffic, others, cars, now);
      const gated = c.approach ? gate(traffic, c, st, front, now, (exitS, limitS) => exitRoom(c, st, traffic, others, cars, exitS, limitS), through) : through ? front : islandClear(c, st, front);
      // (not the car ahead of it in its own queue: that one is held by something itself, and goes through that)
      if (!through && !ghost && now - st.moved.t >= THROUGH.after && ((front.who && front.room < 3 && !front.ahead) || gated.by === 'cars' || (gated !== front && !gated.by && !c.approach))) {
        st.through = { until: now + THROUGH.s, s: c.s }; st.refresh = true; this.throughs = (this.throughs || 0) + 1;
      }
      if (REROUTE.on && !through && !ghost && gated.by === 'cars' && c.approach && !st.lotIn && !st.lotOut && now - st.moved.t >= REROUTE.after && !(now < st.rerouteAt)) {
        st.rerouteAt = now + REROUTE.again;
        if (this.reroute(r, st, c, now)) continue;
      }
      const leader = correction(c, st, gated, now);
      if (leader !== undefined || st.refresh) this.retime(r, st, c, leader, now);
      st.refresh = false;
    }
    // Where cars are standing (more than a light's round): new drives go round those streets (./nav.js roadSlow).
    if (traffic && !(now < this.jamAt)) {
      this.jamAt = now + 1;
      const J = new Map(), add = (x, z, hx, hz) => { const k = jamKey(x, z, hx, hz); J.set(k, (J.get(k) || 0) + 1); };
      for (const c of cars) { const st = this.state.get(c.r); if (st?.moved && now - st.moved.t >= JAM_AFTER && now >= c.r.ts[0] && now < c.r.ts.at(-1)) add(c.x, c.z, c.fx, c.fz); }
      for (const o of traffic.all.values()) if (o.mode === 0 && o.mv !== undefined && now - o.mv >= JAM_AFTER && o.x !== undefined) add(o.x, o.z, Math.cos(o.yaw), -Math.sin(o.yaw));
      this.sim.nav.jam = J;
    }
    return cars;
  }
  /**
   * Two cars each waiting for the other never move again (2026-12-13, seen in the replay of the live city: a left turn
   * met a car coming the other way nose to nose in a junction, each the car ahead in the other's way, and the streets
   * behind both filled). Who waits for whom is followed from the car in this one's way (the city's traffic keeps its
   * own: shared/vehicle-traffic.js waits); back to this car within a few steps is a ring. After STANDOFF s of it, one
   * resident's car of the ring — the lowest-numbered — goes on past the car in its way for PASS_S s, when the road
   * beyond that car is clear for both their lengths (it never stops inside it).
   */
  standoff(r, st, c, front, traffic, others, cars, now) {
    const o = front.who;
    st.waits = o && front.room < 1.5 && c.v < .3 ? (o.r || o) : null;
    if (!st.waits) { st.ring = 0; return; }
    let x = st.waits, first = true;
    for (let hop = 0; hop < 6 && x && x !== r; hop++) {
      if (x.pts && x.i < r.i) first = false;
      x = x.pts ? this.state.get(x)?.waits : x.waits;
    }
    if (x !== r) { st.ring = 0; return; }
    if (!st.ring) { st.ring = now; return; }
    if (now - st.ring < STANDOFF || !first) return;
    const beyond = nearest(c, st, traffic, others, cars, st.waits);
    if (beyond.room < front.room + (o.len || serviceOf(o)?.L || 4.6) + c.len + 5) return;
    st.pass = { who: st.waits, until: now + PASS_S }; st.ring = 0; st.refresh = true;
    this.passes = (this.passes || 0) + 1;
  }
  /**
   * A car held at a junction by other cars (the way it meant to go has no room, the junction stays full) takes another
   * way from where it stands (the product owner, 2026-12-13: "I prefer the blocked vehicle rerouting"): the quickest
   * way to where it was going that does not make that turn there, round the streets where cars are standing. Its
   * record's path changes from here on; its resident rides on in it.
   */
  reroute(r, st, c, now) {
    const sim = this.sim, nav = sim.nav, a = sim.agents[r.i], P = a?.plan;
    if (!P) return false;
    const C = nav.carNetwork(), stop = c.approach.stop, n = r.pts.length;
    let R = null;
    try {
      const legs = roadRoute(C.net, c.x, c.z, r.pts[n - 2], r.pts[n - 1], { grid: nav.g, fixedPickup: true, slow: e => nav.roadSlow(e), avoid: { key: stop.key, turn: stop.turn } });
      R = legs && routePath(C.net, legs, { plans: C.plans, grid: nav.g, kerbA: false, kerbB: true });
    } catch { return false; }
    if (!R || R.len < 5 || R.len > (st.route.len - c.s) * 2.5 + 300 || Math.hypot(R.pts[0] - c.x, R.pts[1] - c.z) > 3) return false;
    const service = SERVICES.find(x => x.n === r.taxi);
    if (service) R.vmax = R.vmax.map(v => Math.min(v, service.speed));
    trimPlan(P, now - sim.margin());
    const end = P.segs.indexOf(st.exit), e = evalPlan(P, now);
    if (end <= e.k) return false;
    const T = driveTimetable(R, now, { plans: C.plans, carLen: c.len, resume: { s: 0, v: 0 } });
    r.pts = R.pts; r.ks = T.ks; r.ts = T.ts;
    st.route = { ...R, plans: C.plans }; st.path = timedDrive(r); st.leader = null; st.moved = { s: 0, t: now }; st.through = null;
    const cE = pathAt(R, R.len), exit = st.exit;
    exit.x = cE.x; exit.z = cE.z; exit.y = st.y(cE.x, cE.z);
    const rest = new Plan(now, e);
    appendDrive(rest, st.path, st.y);
    if (now > e.t0 + 1e-6) rest.segs.unshift({ ...e.s, dur: now - e.t0, x: c.x, y: st.y(c.x, c.z), z: c.z });
    P.segs.splice(e.k, end - e.k, ...rest.segs);
    const was = r.tOut, delta = rest.t + exit.dur - was;
    r.tOut += delta; r.t1 += delta;
    sim.dirty.add(a.i);
    sim.emit({ t: 'rcar', ...r });
    if (Math.abs(delta) >= 1e-6) this.shift(a, was, delta, r);
    this.reroutes = (this.reroutes || 0) + 1;
    return true;
  }
  /** A car about to leave a module's space with the way out ahead of it standing still (a queue for the exit): it isn't
   *  brought round yet — its resident waits on foot (./lots.js: waits are on foot, never in a queue). */
  queuedOut(c, st, traffic, others, cars) {
    const front = nearest(c, st, traffic, others, cars);
    return front.room < OUT_ROOM && front.v < 0.5;
  }
  /** A world module's car park: a car leaving has left its space once out of it; a car stuck there is put right. */
  watch(r, st, c, now) {
    if (st.lotOut && !st.lotOut.u.out && c.s > LEFT_BAY) st.lotOut.u.out = now;
    if (st.lotIn && !st.lotIn.u.parked && now >= r.ts.at(-1) - 0.5) st.lotIn.u.parked = true;
    if (now < r.ts[0] || now >= r.ts.at(-1) || st.dropped) { st.prog = null; return; }
    if (!st.prog || Math.abs(c.s - st.prog.s) > 0.5) { st.prog = { s: c.s, t: now }; return; }
    const still = now - st.prog.t;
    if (st.lotIn && still >= STUCK_IN) {
      const A = st.lotIn.A, g = A.gate;
      if (onGrounds(A.m, c.x, c.z) || Math.hypot(c.x - g.x, c.z - g.z) < GATE_REACH) this.dropHere(r, st, c, now);
    } else if (st.lotOut && still >= STUCK_OUT && !(st.ghostUntil > now) && onGrounds(st.lotOut.A.m, c.x, c.z)) {
      st.ghostUntil = now + GHOST; st.prog = { s: c.s, t: now };
    }
  }
  /**
   * A car coming in to a module that can't get to its space: it stops where it is, its resident gets out there and
   * walks on (the walk it had from its space, from here), the car goes a moment later (taken away by the valet) and its
   * space is given back.
   */
  dropHere(r, st, c, now) {
    const sim = this.sim, a = sim.agents[r.i], P = a?.plan;
    if (!P) return;
    trimPlan(P, now - sim.margin());
    const e = evalPlan(P, now), end = P.segs.indexOf(st.exit);
    if (end < 0 || end <= e.k) return;
    const y = st.y(c.x, c.z), was = r.tOut, exit = st.exit;
    P.segs.splice(e.k, end - e.k, { ...e.s, dur: Math.max(0.05, now - e.t0) + 1, x: c.x, y, z: c.z });   // (in the car, stopping here)
    exit.x = c.x; exit.y = y; exit.z = c.z;   // (getting out beside it)
    const next = P.segs[P.segs.indexOf(exit) + 1];
    let extra = 0;
    if (next && !next.veh) { const old = next.dur; next.dur = Math.max(0.2, Math.hypot(next.x - c.x, next.z - c.z) / Math.max(0.5, st.speed || 1.4)); extra = next.dur - old; }
    const ks = [], ts = [];
    for (let j = 0; j < r.ts.length && r.ts[j] < now - .001; j++) if (!j || r.ts[j + 1] >= now - sim.margin()) { ks.push(r.ks[j]); ts.push(r.ts[j]); }
    ks.push(c.s, c.s); ts.push(now, now + 1);
    r.ks = ks; r.ts = ts; r.tOut = now + 1 + exit.dur; r.t1 = r.tOut + 12;
    st.path = timedDrive(r); st.dropped = true;
    sim.nav?.lots?.release(st.lotIn.u);
    sim.dirty.add(a.i);
    sim.emit({ t: 'rcar', ...r });
    const delta = r.tOut - was + extra;
    if (Math.abs(delta) >= 1e-6) this.shift(a, was, delta, r);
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
    // Every update is encoded for spectators. Retain the lag window, not
    // the entire sequence of past braking and restart segments.
    trimPlan(P, now - sim.margin());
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
