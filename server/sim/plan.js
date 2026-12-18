// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { liftStops, levelKey, deckRise } from '../../shared/roof-access.js';
import { ROOF, floorNumber } from '../../shared/constants.js';
// Motion plan builder: turns routes (indoor A* paths, street polylines, crosswalks with signal waits, elevator rides,
// subway rides, furniture use) into absolute-time piecewise-linear segments in WORLD coordinates.
import { GROUND_Y, floorAt, CROSS_SPEED, PED_WIN, ELEVATOR_BASE, ELEVATOR_PER_FLOOR, ctxOf, ctxB, ctxF, pedStart } from '../../shared/constants.js';
import { A, SEATED } from '../../shared/anims.js';
import { instantTransfer, F_HIDDEN, F_FACE, CTX_OUT, CTX_UNDER, VEH_CAR, VEH_BOAT } from '../../shared/proto.js';
import { toWorld, toLocal, bRot } from '../../shared/geom.js';
import { USE_ID } from '../../shared/catalog.js';
import { SUBWAY_SPEED } from './nav.js';
import { stationInside, stationY } from '../../shared/stations.js';
import { nextSailing } from '../../shared/ferries.js';
import { walkStart } from '../../shared/road-kit.js';
import { arcLengths, driveTimetable, pathAt, carAt, timedDrive } from '../../shared/car-route.js';
import { utilityModel, Z32_MODEL, VEHICLE_KINDS } from '../../shared/vehicle-specs.js';
import { bayWalk } from '../../shared/module-arrival.js';

export const U_WALK = USE_ID.walk, U_WAIT = USE_ID.wait, U_COMMUTE = USE_ID.commute;
import { rideChoice, SERVICES } from '../../shared/robotaxi.js';
const DRIVE_AFTER = 300;   // s: beyond the city, residents drive rather than walk further than this
const BOARD = 5, LINGER = 12, WAITING = 25, DOOR = 1.4, LOT_LINGER = 90, SPACE_WAIT = 600;   // (SPACE_WAIT: s at most a resident waits on foot for a module's space or gate before walking there instead)
const BOARD_S = BOARD;   // (LOT_LINGER: s a car stays in a car park's bay after its resident got out)   // s getting in / out at the kerb; s its car stays after; s at least it waits at the kerb before (already there as its resident comes out); m from the car's middle to where it gets in
const hyp = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// Keep the bumper length in step with residentModelIndex, including the
// two short coupes and the longer utility/service vehicles.
export function residentLength(i, service) {
  if (service) return service.L;
  if (i % 10 === 5) return Z32_MODEL.L;
  if (i % 5 === 2) return utilityModel(i).L;
  return VEHICLE_KINDS[i % 5 === 1 ? 1 : 0].L;
}

export function appendDrive(P, D, y) {
  // the moments it passes each corner of its path, and each change of speed: its body there then
  const times = new Set(D.ts.map(t => Math.round(t * 20) / 20));
  for (let k = 1, j = 0; k < D.S.length; k++) {
    const sk = D.S[k];
    while (j < D.ks.length - 2 && D.ks[j + 1] < sk) j++;
    const ds = D.ks[j + 1] - D.ks[j];
    if (ds > 1e-6) times.add(Math.round((D.ts[j] + (sk - D.ks[j]) / ds * (D.ts[j + 1] - D.ts[j])) * 20) / 20);
  }
  const at = {};
  for (const t of [...times].sort((a, b) => a - b)) {
    if (t <= P.t + 0.01) continue;
    carAt(D, t, at);
    P.seg(t - P.t, at.x, y(at.x, at.z), at.z, P.yaw, A.idle, U_COMMUTE, 0, F_HIDDEN, CTX_OUT, { veh: VEH_CAR });
  }
}

export class Plan {
  constructor(t, loc) {
    this.base = t; this.sx = loc.x; this.sy = loc.y; this.sz = loc.z;
    this.segs = [];
    this.t = t; this.x = loc.x; this.y = loc.y; this.z = loc.z; this.yaw = loc.yaw || 0; this.ctx = loc.ctx;
    this.meta = {};
  }
  get end() { return this.t; }
  /** Teleport the (still empty) plan to a location. */
  place(x, y, z, ctx, yaw = this.yaw) {
    if (this.segs.length) return false;
    this.seat = null;
    this.sx = this.x = x; this.sy = this.y = y; this.sz = this.z = z; this.ctx = ctx; this.yaw = yaw; this.base = this.t;
    return true;
  }
  /** Make sure the plan reaches time t (sim lagging): stretch a final hold, else idle in place. */
  extendTo(t) {
    if (this.t >= t) return;
    const last = this.segs[this.segs.length - 1];
    if (last && (last.h || last.up)) { last.dur += t - this.t; this.t = t; return; }
    this.hold(t - this.t + 0.05, 0, 0);
  }
  /** Instant jump (used after edits remove the floor an agent stood on). */
  jump(x, y, z, ctx, yaw = this.yaw) { this.seat = null; return this.seg(0.05, x, y, z, yaw, 0, 0, 0, 8, ctx); }
  seg(dur, x, y, z, yaw, anim, use = 0, prop = 0, flags = 0, ctx = this.ctx, extra = null) {
    if (!(dur > 0.001)) dur = 0.001;
    this.tele = false;
    const s = { dur, x, y, z, yaw, ctx, anim, prop, flags, use };
    if (extra) Object.assign(s, extra);
    this.segs.push(s);
    this.t += dur; this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.ctx = ctx;
    return s;
  }
  /** If the plan currently ends seated / lying, append the stand-up transition. */
  standUp() {
    const st = this.seat; if (!st) return;
    this.seat = null;
    this.seg(0.75, st.up.x, st.up.y, st.up.z, this.yaw, 0, 0, 0, F_FACE, this.ctx, { nocut: 1 });
  }
  hold(dur, anim, use, prop = 0, yaw = this.yaw, flags = 0, extra = null) {
    if (dur <= 0.02) return null;
    if (this.seat && !SEATED.has(anim)) this.standUp();
    return this.seg(dur, this.x, this.y, this.z, yaw, anim, use, prop, flags, this.ctx, extra ? Object.assign({ h: 1 }, extra) : { h: 1 });
  }
  move(x, y, z, speed, anim, use, o = null) {
    if (this.seat) this.standUp();
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz), dy = Math.abs(y - this.y);
    if (d < 0.02 && dy < 0.02) { if (o && o.ctx !== undefined) this.ctx = o.ctx; return null; }
    const yaw = o && o.yaw !== undefined ? o.yaw : (d > 0.02 ? Math.atan2(dx, dz) : this.yaw);
    return this.seg(Math.max(d, dy * 0.6) / speed, x, y, z, yaw, anim, use, o?.prop || 0, o?.flags || 0, o && o.ctx !== undefined ? o.ctx : this.ctx, o?.extra || null);
  }
}

/** Evaluate a plan at time t -> { x, y, z, yaw, ctx, k (segment index), s (segment) }. */
export function evalPlan(P, t) {
  let tt = P.base, px = P.sx, py = P.sy, pz = P.sz;
  const n = P.segs.length;
  for (let k = 0; k < n; k++) {
    const s = P.segs[k];
    if (t < tt + s.dur) {
      const u = t >= tt && instantTransfer(s.flags,s.dur) ? 1 : Math.max(0, (t - tt) / s.dur);
      return { x: px + (s.x - px) * u, y: py + (s.y - py) * u, z: pz + (s.z - pz) * u, yaw: s.yaw, ctx: s.ctx, k, s, t0: tt };
    }
    tt += s.dur; px = s.x; py = s.y; pz = s.z;
  }
  const s = n ? P.segs[n - 1] : null;
  return { x: px, y: py, z: pz, yaw: s ? s.yaw : 0, ctx: s ? s.ctx : P.ctx, k: n - 1, s, t0: tt };
}
/** New plan cursor that keeps every segment of `old` still running at/after `now` (seamless client hand-over). */
export function continuePlan(old, now) {
  const P = new Plan(old.t, { x: old.x, y: old.y, z: old.z, ctx: old.ctx, yaw: old.yaw });
  let tt = old.base, px = old.sx, py = old.sy, pz = old.sz, started = false;
  for (const s of old.segs) {
    const e = tt + s.dur;
    if (!started && e > now) { started = true; P.base = tt; P.sx = px; P.sy = py; P.sz = pz; }
    if (started) P.segs.push(s);
    tt = e; px = s.x; py = s.y; pz = s.z;
  }
  if (!started) { P.base = old.t; P.sx = old.x; P.sy = old.y; P.sz = old.z; }
  const last = old.segs[old.segs.length - 1];
  if (last && last.up) P.seat = { key: last.sk, up: last.up };
  return P;
}
/** Drop leading segments that ended before tMin (keeps the last one). */
export function trimPlan(P, tMin) {
  let tt = P.base, k = 0;
  const n = P.segs.length;
  while (k < n - 1 && tt + P.segs[k].dur < tMin) { tt += P.segs[k].dur; k++; }
  if (k > 0) {
    const last = P.segs[k - 1];
    P.base = tt; P.sx = last.x; P.sy = last.y; P.sz = last.z;
    P.segs.splice(0, k);
  }
}
/** Cut the plan at time tc. Returns the segment that was cut if the agent was seated in it (caller stands up). */
export function truncatePlan(P, tc) {
  let tt = P.base, px = P.sx, py = P.sy, pz = P.sz;
  for (let k = 0; k < P.segs.length; k++) {
    const s = P.segs[k];
    if (tc < tt + s.dur) {
      const u = Math.max(0, (tc - tt) / s.dur);
      const cut = { ...s, dur: Math.max(0.02, tc - tt), x: px + (s.x - px) * u, y: py + (s.y - py) * u, z: pz + (s.z - pz) * u };
      P.segs.length = k;
      P.segs.push(cut);
      P.t = tt + cut.dur;
      P.x = cut.x; P.y = cut.y; P.z = cut.z; P.yaw = s.yaw; P.ctx = s.ctx;
      return s.up ? s : null;
    }
    tt += s.dur; px = s.x; py = s.y; pz = s.z;
  }
  return null;
}

/** Earliest time >= t at which the plan can be safely interrupted (not mid-crossing / hidden / sitting down). */
export function safeCutTime(P, t) {
  let tt = P.base;
  for (const s of P.segs) {
    const e = tt + s.dur;
    if (t < e) {
      if (!(s.cross || s.nocut || (s.flags & (F_HIDDEN | F_FACE)))) return t;
      // skip the whole non-interruptible run (crossings are several segments)
      let tt2 = e, k = P.segs.indexOf(s) + 1;
      while (k < P.segs.length && (P.segs[k].cross || P.segs[k].nocut || (P.segs[k].flags & (F_HIDDEN | F_FACE)))) { tt2 += P.segs[k].dur; k++; }
      return tt2;
    }
    tt = e;
  }
  return Math.max(t, tt);
}

/** Right-hand ("keep right") lateral offset of a polyline's interior vertices. */
function offsetPolyline(pts, off) {
  const n = pts.length, out = pts.map(p => ({ x: p.x, z: p.z, y: p.y }));
  if (!off || n < 3) return out;
  for (let k = 1; k < n - 1; k++) {
    const a = pts[k - 1], b = pts[k], c = pts[k + 1];
    let d1x = b.x - a.x, d1z = b.z - a.z; const l1 = Math.hypot(d1x, d1z);
    let d2x = c.x - b.x, d2z = c.z - b.z; const l2 = Math.hypot(d2x, d2z);
    if (l1 < 1e-3 || l2 < 1e-3) continue;
    d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2;
    const n1x = -d1z, n1z = d1x, n2x = -d2z, n2z = d2x;
    let mx = n1x + n2x, mz = n1z + n2z; const ml = Math.hypot(mx, mz);
    if (ml < 1e-3) { mx = n1x; mz = n1z; } else { mx /= ml; mz /= ml; }
    const s = off / Math.max(mx * n1x + mz * n1z, 0.55);
    out[k].x = b.x + mx * s; out[k].z = b.z + mz * s;
  }
  return out;
}
function exitT(x0, z0, dx, dz, r) {
  let t = 1;
  if (dx > 1e-6) t = Math.min(t, (r.x1 - x0) / dx); else if (dx < -1e-6) t = Math.min(t, (r.x0 - x0) / dx);
  if (dz > 1e-6) t = Math.min(t, (r.z1 - z0) / dz); else if (dz < -1e-6) t = Math.min(t, (r.z0 - z0) / dz);
  return Math.max(0, t);
}
function enterT(x0, z0, dx, dz, r) {
  let t = 0;
  if (dx > 1e-6) t = Math.max(t, (r.x0 - x0) / dx); else if (dx < -1e-6) t = Math.max(t, (r.x1 - x0) / dx);
  if (dz > 1e-6) t = Math.max(t, (r.z0 - z0) / dz); else if (dz < -1e-6) t = Math.max(t, (r.z1 - z0) / dz);
  return Math.min(1, t);
}

export class Router {
  constructor(world, nav) { this.world = world; this.nav = nav; }

  walkIndoor(P, b, f, lx, lz, o) {
    const cur = toLocal(b, P.x, P.z);
    const lv = levelKey(b, f), pts = this.nav.path(lv, cur.x, cur.z, lx, lz);
    const y = floorAt(b, f), ctx = ctxOf(b.idx, f);
    for (let k = 1; k < pts.length; k++) {
      const w = toWorld(b, pts[k][0], pts[k][1]);
      const rise = lv?.roof ? deckRise(lv, pts[k][0], pts[k][1]) : 0;
      P.move(w.x, y + rise, w.z, o.speed, o.anim, o.use, { ctx, prop: o.prop });
    }
    P.ctx = ctx;
  }
  elevator(P, b, fromF, toF, o) {
    const stops = liftStops(b, fromF), targets = liftStops(b, toF);
    if (!stops.length || !targets.length || fromF === toF) return;
    const st = stops[(o.stop || 0) % stops.length];
    const dest = targets[(o.stop || 0) % targets.length];
    const c = b.core, cr = Math.cos(c?.r || 0), sr = Math.sin(c?.r || 0);
    const spread = c && fromF !== ROOF && o.rng;
    const lat = spread ? (o.rng() - 0.5) * 1.5 : 0, back = spread ? o.rng() * 0.7 : 0;
    this.walkIndoor(P, b, fromF, st.x + lat * cr + back * sr, st.z - lat * sr + back * cr, o);
    const yawW = st.yaw + bRot(b);
    P.hold(o.rng ? 1.5 + o.rng() * 5 : 3, A.wait, U_WAIT, o.prop || 0, yawW);
    const inW = toWorld(b, st.ix, st.iz);
    P.move(inW.x, floorAt(b, fromF), inW.z, 1.1, A.walk, U_WAIT, { prop: o.prop });
    const ride = ELEVATOR_BASE + Math.abs(floorNumber(b, toF) - floorNumber(b, fromF)) * ELEVATOR_PER_FLOOR;
    // A billboard may have displaced the upper housing. Change shaft position only while hidden.
    const cabin = toWorld(b, dest.ix, dest.iz);
    P.seg(ride, cabin.x, floorAt(b, toF), cabin.z, dest.yaw + bRot(b) + Math.PI, A.idle, U_COMMUTE, 0, F_HIDDEN, ctxOf(b.idx, toF));
    const outW = toWorld(b, dest.x, dest.z);
    P.move(outW.x, floorAt(b, toF), outW.z, 1.1, A.walk, o.use, { ctx: ctxOf(b.idx, toF), prop: o.prop });
  }
  exitBuilding(P, b, acc, o) {
    this.walkIndoor(P, b, 0, acc.lx, acc.lz, o);
    const y = floorAt(b, 0);
    if (b.type === 'park') { P.move(acc.x, y, acc.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop }); return; }
    P.move(acc.sx, y, acc.sz, o.speed, o.anim, o.use, { ctx: ctxOf(b.idx, 0), prop: o.prop });
    P.move(acc.x, y, acc.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
  }
  enterBuilding(P, b, acc, o) {
    const ctx = ctxOf(b.idx, 0), y = floorAt(b, 0);
    if (b.type === 'park') { P.move(acc.wx, y, acc.wz, o.speed, o.anim, o.use, { ctx, prop: o.prop }); return; }
    P.move(acc.sx, y, acc.sz, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
    P.move(acc.wx, y, acc.wz, o.speed, o.anim, o.use, { ctx, prop: o.prop });
  }
  walkStreet(P, A0, B0, o) {
    const nav = this.nav;
    const poly = nav.streetPolyline(A0, B0);
    const pts = offsetPolyline(poly, o.off || 0);
    for (let k = 1; k < pts.length; k++) {
      const p = pts[k];
      if (poly[k].c) this.crossing(P, poly[k], p, o);
      else if (poly[k].ferry) this.ferry(P, poly[k], p, o);
      else if (poly[k].jx) { this.signalWait(P, poly[k], poly[k + 1] || p, o); P.move(p.x, p.y ?? GROUND_Y, p.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop }); }
      else P.move(p.x, p.y ?? GROUND_Y, p.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
    }
  }
  crossing(P, info, p, o) {
    const x0 = P.x, z0 = P.z, dx = p.x - x0, dz = p.z - z0, L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    // A long diagonal on a wide avenue can exceed the walk window even
    // at CROSS_SPEED. Keep the same allowance as pedStart, including both
    // curb transitions. Never spill a crossing into the next green.
    const speed = Math.max(o.speed, CROSS_SPEED, L / (PED_WIN[1] - PED_WIN[0] - 1.4)), dur = L / speed;
    const t0 = pedStart(info.ix, P.t, dur + 0.4);
    if (t0 > P.t + 0.05) P.hold(t0 - P.t, A.wait, U_WAIT, o.prop || 0, Math.atan2(dx, dz));
    const ra = !info.edge && this.nav.blockRectOf(info.ba), rb = !info.edge && this.nav.blockRectOf(info.bb);
    let te,ti;
    if (info.edge) {
      const g=this.nav.g;
      const delta = Math.abs(dx)>Math.abs(dz) ? x0-g.X[info.ix%(g.nx+1)] : z0-g.Z[Math.floor(info.ix/(g.nx+1))];
      te = Math.max(0,(Math.abs(delta)-g.hr)/L);
      ti = Math.min(1,te+g.road/L);
    } else {
      te=exitT(x0,z0,dx,dz,ra); ti=enterT(x0,z0,dx,dz,rb);
    }
    const step = 0.28 / L;
    const X = []; // [t, y]
    if (te > 0.001 && te < ti) {
      X.push([te, GROUND_Y], [Math.min(te + step, ti), 0]);
      X.push([Math.max(ti - step, te + step), 0], [ti, GROUND_Y]);
    }
    X.push([1, GROUND_Y]);
    const ex = { cross: 1 };
    for (const [t, y] of X) P.move(x0 + dx * t, y, z0 + dz * t, speed, o.anim, o.use, { ctx: CTX_OUT, extra: ex, prop: o.prop });
  }
  /** At a signalled junction beyond the city (shared/road-kit.js): wait at the curb for the walk light, long enough to
   *  get across (to `far`) before it ends. */
  signalWait(P, info, far, o) {
    const plan = this.nav.walk()?.plans?.get(info.jx); if (!plan) return;
    const dur = Math.hypot(far.x - P.x, far.z - P.z) / Math.max(o.speed, CROSS_SPEED) + 1;
    const t0 = walkStart(plan, P.t, dur);
    if (t0 > P.t + 0.05) P.hold(t0 - P.t, A.wait, U_WAIT, o.prop || 0, Math.atan2(far.x - P.x, far.z - P.z));
  }
  /** A ferry crossing (shared/ferries.js): wait on the dock for the next sailing, cross hidden on board (the boat is drawn
   *  on the same timetable), step off at the dock across. */
  ferry(P, info, p, o) {
    const f = (this.world.ferries || []).find(x => x.id === info.ferry);
    if (!f) { P.move(p.x, p.y ?? GROUND_Y, p.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop }); return; }
    const s = nextSailing(f, info.from, P.t + 2);
    if (s.depart > P.t + 0.05) P.hold(s.depart - P.t, A.wait, U_WAIT, o.prop || 0, P.yaw);
    P.seg(s.arrive - s.depart, p.x, p.y ?? GROUND_Y, p.z, P.yaw, A.idle, U_COMMUTE, 0, F_HIDDEN, CTX_OUT, { veh: VEH_BOAT });
  }
  subway(P, sa, sb, o) {
    // walk into the kiosk, ride hidden underground, emerge from the destination kiosk
    const ia = stationInside(sa.st), ib = stationInside(sb.st);
    P.move(ia.x, stationY(sa.st), ia.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
    const d = hyp(sa.x, sa.z, sb.x, sb.z);
    const ride = (o.rng ? 4 + o.rng() * 14 : 10) + d / SUBWAY_SPEED + 6;
    P.seg(ride, ib.x, stationY(sb.st), ib.z, P.yaw, A.idle, U_COMMUTE, 0, F_HIDDEN, CTX_UNDER);
    P.move(sb.x, stationY(sb.st), sb.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
  }
  /**
   * Beyond the city: walk to the road, drive, walk on. 2026-10-28 (the product owner: leaving the Radio Station people
   * "disappear ... their position is moving straight (not through roads)"; then a real route, the lights, traffic): its
   * car waits at the kerb where its route starts (nav.carRoute: the quickest way along the roads, in the kerbside lane);
   * it walks to it and gets in, and rides in it — its body where its car is, through each of its path's corners and each
   * change of speed — as shared/car-route.js drives it: the roads' speed limits, slower round turns, stopping at the lights
   * (on the city traffic's own timetable) and the stop signs; at the end it gets out at the kerb and walks on, its car
   * there a moment more. The browsers draw the car by the same timetable (the 'rcar' message: render/resident-cars.js).
   * Fall back to the older network's lane polyline when no road route exists.
   */
  drive(P, A0, B0, r, o) {
    const nav = this.nav, cars = this.onDrive && o.i !== undefined;
    const walk = pts => { for (const q of pts) P.move(q.x, q.y ?? nav.groundY(q.x, q.z), q.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop }); };
    // The ride first (2026-12-13, the product owner: "taxis never actually park, and then when someone needs to leave a
    // new taxi appears in the pickup spot"): a taxi or a car of one's own decides where it stops at a world module.
    const owned = cars && !o.taxi && this.ownedCar?.(o.i);
    const service = cars && !owned ? (o.taxi ?? rideChoice(o.i, B0, P.t)) : null;
    // A world module's car park at either end (shared/module-arrival.js, ./lots.js): its spaces and its gate are booked
    // before anyone moves — a bay for a car of one's own, a pick-up/drop-off stand for a taxi or (no bay free) for the
    // valet — and any wait for them is spent on foot, here, never in a queue on the road. Nothing free for a long while:
    // they walk instead.
    let bookA = null, bookB = null;
    if (cars && (A0.lot || B0.lot)) {
      const got = this.moduleSpaces(P, A0, B0, r, o, service);
      if (!got) { this.walkStreet(P, A0, B0, o); return; }
      ({ bookA, bookB } = got);
      if (got.delay > 0.05) P.hold(got.delay, A.wait, U_WAIT, o.prop || 0, P.yaw);
    }
    const tShow = P.t, bayA = bookA ? bookA.k : -1, bayB = bookB ? bookB.k : -1;
    // From a world module's building its car is in its car park: the walk out to its space along the module's paths; at
    // one, it drives in to its space and its resident walks up from there.
    const atDoor = (E, pts, end) => { const w = [...pts]; w[end ? w.length - 1 : 0] = { x: E.x, z: E.z }; return w; };   // (its walk from the access's own point)
    if (bayA >= 0) walk(atDoor(A0, bayWalk(A0.lot, bayA).reverse(), false).slice(1));
    else if (A0.walk) walk(nav.accessPts(A0).slice(1));
    else P.move(A0.bx, GROUND_Y, A0.bz, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
    let R = cars ? (r.taxiPath && bayA<0 && bayB<0 ? r.taxiPath : nav.carRoute(A0, B0, { bayA, bayB })) : null;
    // Older/disconnected networks can still provide a lane polyline.
    // Give it a real timetable too, instead of a traffic-blind visual ride.
    if (cars && !R) {
      const pts = nav.carPath(A0, B0);
      if (pts?.length >= 4) {
        const S = arcLengths(pts), len = S.at(-1);
        if (len > .1) R = { pts, S, len, vmax: S.map(() => 10), stops: [] };
      }
    }
    if (R) {
      const y = (x, z) => (nav.beyond(x, z) ? nav.groundY(x, z) : GROUND_Y);
      const door = p => ({ x: p.x - p.dz * DOOR, z: p.z + p.dx * DOOR });   // (beside it, on the kerb's side)
      const c0 = pathAt(R, 0), d0 = door(c0);
      P.move(d0.x, y(d0.x, d0.z), d0.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
      const tIn = P.t;
      const entry = P.seg(BOARD, c0.x, y(c0.x, c0.z), c0.z, P.yaw, A.idle, U_COMMUTE, 0, F_HIDDEN, CTX_OUT, { veh: VEH_CAR });   // getting in
      // The activity picked its destination before boarding. A hired ride
      // follows that same legal road route, with a passenger, not a driver.
      if (service) R.vmax = R.vmax.map(v => Math.min(v, service.speed));
      const T = driveTimetable(R, P.t, { plans: R.plans, carLen: owned?.L ?? residentLength(o.i, service) });
      const D = service ? timedDrive({ pts: R.pts, ks: T.ks, ts: T.ts, taxi: service.n }) : { pts: R.pts, S: R.S, ks: T.ks, ts: T.ts };
      appendDrive(P, D, y);
      const cE = pathAt(R, R.len), dE = door(cE);
      const exit = P.seg(BOARD, cE.x, y(cE.x, cE.z), cE.z, P.yaw, A.idle, U_COMMUTE, 0, F_HIDDEN, CTX_OUT, { veh: VEH_CAR });   // parking, getting out
      const tOut = P.t;
      P.move(dE.x, y(dE.x, dE.z), dE.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
      // (a car left in a bay stays a while; at a stand — a taxi, the valet's — it goes as soon as its passenger is out)
      const rec = { i: o.i, ...(owned && {model:owned.model,...(owned.build && {build:owned.build})}), ...(service && { taxi: service.n }), t0: Math.min(tShow, tIn - WAITING), tIn, tOut, t1: tOut + (bayB >= 0 && !bookB.stand ? LOT_LINGER : LINGER), pts: R.pts, ks: T.ks, ts: T.ts };
      this.onDrive(rec, { ownedLength:owned?.L, route: R, entry, exit, y, speed: o.speed, lotIn: bookB ? { A: B0.lot, u: bookB } : null, lotOut: bookA ? { A: A0.lot, u: bookA } : null });
      nav.lots.attach(bookA, rec); nav.lots.attach(bookB, rec);
      if (bayB >= 0) walk(atDoor(B0, bayWalk(B0.lot, bayB), true).slice(1));   // (from its space, along the aisle and up the walk to the door)
      else if (B0.walk) walk(nav.accessPts(B0, true).slice(1));
      else P.move(B0.x, GROUND_Y, B0.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
      return;
    }
    // No drivable geometry: preserve the old unrendered transfer (and give back any space booked for it).
    nav.lots.release(bookA); nav.lots.release(bookB);
    P.seg(r.time, r.to.x, r.to.y, r.to.z, P.yaw, A.idle, U_COMMUTE, 0, F_HIDDEN, CTX_OUT, { veh: VEH_CAR });
    if (B0.lot) walk([...B0.via].reverse().slice(1));   // (from its gate up its paths to the door)
    else if (B0.walk) walk(nav.accessPts(B0, true).slice(1));
    else P.move(B0.x, GROUND_Y, B0.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
  }
  /**
   * The spaces a drive needs at world modules' car parks, and its turns through their gates (./lots.js), from the
   * soonest moment they can all be had: { delay (s to wait first, on foot), bookA, bookB } — or null when nothing frees
   * within SPACE_WAIT. Leaving one: a car of one's own waits in a bay (none free: the valet brings it to a stand); a taxi
   * comes to a stand. Coming to one: a car of one's own takes a bay (none free: it is left at a stand for the valet); a
   * taxi stops at a stand. Each car's turn through a gate is kept apart from the others' (GATE_GAP).
   */
  moduleSpaces(P, A0, B0, r, o, service) {
    const lots = this.nav.lots, speed = Math.max(0.5, o.speed || 1.4), seed = o.i | 0;
    const toCar = A0.lot ? A0.lot.walkAvg / speed : 0;
    for (let d = 0; d <= SPACE_WAIT; d += 5) {
      const t = P.t + d, tIn = t + toCar + 2, eta = tIn + BOARD_S + (r.time || 0);
      let standA = false, standB = false;
      if (A0.lot) {
        standA = !!service || !lots.can(A0.lot, t, tIn + WAITING + 40);
        if (!lots.can(A0.lot, t, tIn + WAITING + 40, { stand: standA }) || !lots.gateFree(A0.lot.m, 'out', tIn + 15)) continue;
      }
      if (B0.lot) {
        standB = !!service || !lots.can(B0.lot, eta - 90, eta + 90 + LOT_LINGER);
        if ((standB && !lots.can(B0.lot, eta - 60, eta + 60, { stand: true })) || !lots.gateFree(B0.lot.m, 'in', eta - 12)) continue;
      }
      const bookA = A0.lot ? lots.pick(A0.lot, t, tIn + WAITING + 40, { stand: standA, seed }) : null;
      const bookB = B0.lot ? (standB ? lots.pick(B0.lot, eta - 60, eta + 60, { stand: true }) : lots.pick(B0.lot, eta - 90, eta + 90 + LOT_LINGER, { seed })) : null;
      if (bookA) { bookA.leave = true; lots.gateBook(A0.lot.m, 'out', tIn + 15); }
      if (bookB) lots.gateBook(B0.lot.m, 'in', eta - 12);
      return { delay: d, bookA, bookB };
    }
    return null;
  }
  /** Street trip between two access records; takes the subway for long walks when it is clearly faster, and beyond
   *  the city drives when walking would take long. */
  streetTrip(P, A0, B0, o) {
    const nav = this.nav;
    const direct = nav.streetCost(A0, B0);
    let sub = null, drive = null;
    // Agent owners can pick a service for a particular destination. A
    // short walk or unreachable street keeps the existing travel options.
    const preferred = o.preferredTaxi && SERVICES.find(s=>s.n===o.preferredTaxi);
    if (preferred && this.onDrive && direct > 16 && Number.isFinite(direct)) {
      const taxiPath = nav.carRoute(A0,B0);
      if (taxiPath && taxiPath.len > 12) {
        this.drive(P,A0,B0,{time:taxiPath.len/preferred.speed,taxiPath},{...o,taxi:preferred});
        return 'drive';
      }
    }
    if (!o.noSubway && direct > 240 && this.world.stations.length >= 2) {
      const a = nav.nearestStation(A0), b = nav.nearestStation(B0);
      if (a && b && a.s !== b.s) {
        const cost = a.cost + 11 + hyp(a.s.x, a.s.z, b.s.x, b.s.z) / SUBWAY_SPEED + 6 + b.cost;
        if (cost < direct * 0.78) sub = { a, b, cost };
      }
    }
    if ((A0.walk || B0.walk) && direct > DRIVE_AFTER) {
      const r = nav.rideCost(A0, B0);
      if (r && r.cost < direct * 0.8 && (!sub || r.cost < sub.cost * 0.85)) drive = r;   // the subway when it's about as quick
    }
    // Also serve long city trips that would otherwise be entirely on
    // foot. Do not displace a good subway trip, or fake a cross-country ride.
    if (!drive && !sub && !A0.walk && !B0.walk && this.onDrive && direct > DRIVE_AFTER && Number.isFinite(direct)) {
      const taxi = rideChoice(o.i, B0, P.t);
      const taxiPath = taxi && this.nav.carRoute?.(A0,B0);
      if (taxiPath && (!this.taxiAvailable || this.taxiAvailable(taxiPath))) {
        drive = { time: taxiPath.len/taxi.speed, taxiPath };
        o = { ...o, taxi };
      }
    }
    if (drive) { this.drive(P, A0, B0, drive, o); return 'drive'; }
    if (sub) {
      this.walkStreet(P, A0, sub.a.s, o);
      this.subway(P, sub.a.s, sub.b.s, o);
      this.walkStreet(P, sub.b.s, B0, o);
      return 'subway';
    }
    this.walkStreet(P, A0, B0, o);
    return 'walk';
  }
  /** Rough travel-time estimate (s) between two places, for scheduling. */
  estimate(fromCtx, fx, fz, dest) {
    const W = this.world, nav = this.nav;
    const fb = fromCtx >= 0 ? ctxB(fromCtx) : -1, db = dest.ctx >= 0 ? ctxB(dest.ctx) : -1;
    const ff = floorNumber(W.buildings[fb], ctxF(fromCtx)), df = floorNumber(W.buildings[db], ctxF(dest.ctx));
    const lift = f => (f > 0 ? ELEVATOR_BASE * 2 + f * ELEVATOR_PER_FLOOR + 6 : 0);
    if (fb >= 0 && fb === db) return (ff !== df ? lift(Math.abs(ff - df)) + 12 : 0) + hyp(fx, fz, dest.x, dest.z) / 1.3 + 4;
    const A0 = fb >= 0 ? nav.pickAccess(fb, dest.x, dest.z) : nav.accessAt(fx, fz);
    const B0 = db >= 0 ? nav.pickAccess(db, fx, fz) : nav.accessAt(dest.x, dest.z);
    let c = Math.min(nav.streetCost(A0, B0), 1e6);
    if ((A0.walk || B0.walk) && c > DRIVE_AFTER) { const r = nav.rideCost(A0, B0); if (r) c = Math.min(c, r.cost); }
    if (c > 240 && W.stations.length >= 2) {
      const a = nav.nearestStation(A0), b = nav.nearestStation(B0);
      if (a && b && a.s !== b.s) c = Math.min(c, a.cost + 17 + hyp(a.s.x, a.s.z, b.s.x, b.s.z) / SUBWAY_SPEED + b.cost);
    }
    return c + lift(ff) + lift(df) + 20;
  }
  /**
   * Travel from the plan cursor to dest = { ctx, x, z (world), lx, lz (building-local, indoor) }.
   * o = { speed, anim, use, off, rng, stop }
   */
  travel(P, dest, o) {
    const W = this.world, nav = this.nav;
    if (P.tele) {
      P.tele = false;
      P.place(dest.x, dest.ctx >= 0 ? floorAt(W.buildings[ctxB(dest.ctx)], ctxF(dest.ctx)) : nav.beyond(dest.x, dest.z) ? nav.groundY(dest.x, dest.z) : GROUND_Y, dest.z, dest.ctx);
      return 'tele';
    }
    const cb = P.ctx >= 0 ? ctxB(P.ctx) : -1, cf = ctxF(P.ctx);
    const db = dest.ctx >= 0 ? ctxB(dest.ctx) : -1, df = ctxF(dest.ctx);
    if (P.ctx === CTX_UNDER) P.ctx = CTX_OUT;
    if (cb >= 0 && cb === db) {
      const b = W.buildings[cb];
      if (cf !== df) this.elevator(P, b, cf, df, o);
      this.walkIndoor(P, b, df, dest.lx, dest.lz, o);
      return 'indoor';
    }
    let from, mode = 'walk';
    if (cb >= 0) {
      const b = W.buildings[cb];
      if (cf > 0) this.elevator(P, b, cf, 0, o);
      from = this.bestAccess(cb, db >= 0 ? W.buildings[db] : null, dest, P);
      this.exitBuilding(P, b, from, o);
    } else from = nav.accessAt(P.x, P.z);
    let to;
    if (db >= 0) to = this.bestAccess(db, null, { x: P.x, z: P.z }, null, dest);
    else to = nav.accessAt(dest.x, dest.z);
    mode = this.streetTrip(P, from, to, o);
    if (db >= 0) {
      const b = W.buildings[db];
      this.enterBuilding(P, b, to, o);
      if (df > 0) this.elevator(P, b, 0, df, o);
      this.walkIndoor(P, b, df, dest.lx, dest.lz, o);
    } else P.move(dest.x, nav.beyond(dest.x, dest.z) ? nav.groundY(dest.x, dest.z) : GROUND_Y, dest.z, o.speed, o.anim, o.use, { ctx: CTX_OUT, prop: o.prop });
    return mode;
  }
  /** Pick the access (door/gate) of building bi that best connects to a target point. */
  bestAccess(bi, otherB, target, P, inner) {
    const list = this.nav.acc[bi];
    if (list.length === 1) return list[0];
    const b = this.world.buildings[bi];
    const tgt = otherB ? this.nav.pickAccess(otherB.idx, b.x, b.z) : this.nav.accessAt(target.x, target.z);
    let best = list[0], bc = Infinity;
    for (const a of list) {
      let c = this.nav.streetCost(a, tgt);
      if (P) { const l = toLocal(b, P.x, P.z); c += hyp(l.x, l.z, a.lx, a.lz) / 1.3; }
      if (inner) c += hyp(inner.lx, inner.lz, a.lx, a.lz) / 1.3;
      if (c < bc) { bc = c; best = a; }
    }
    return best;
  }
}
