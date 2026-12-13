// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The people in cars, drawn in their seats (2026-11-16, the product owner: "i think driving and companions shouldnt be
// hidden visually. the driver should be visible, and other companions aswell. so they are visible on the seat. This
// should also be the same for agents using cars to go places, they should appear as drivers inside the car, so please
// make it look right"). Who sits where:
//   - a player driving: at the wheel of their car (the vehicle stream's driver) — this page's own player, or another
//     player as the player stream shows them (driving: render/remote.js doesn't draw them walking meanwhile);
//   - companions riding with a player: in the seats the server gave them (server/world/car-seats.js, kept by core/net.js
//     vseats), while their plan has them hidden in the car;
//   - residents and agents driving their own cars: at the wheel of the car render/resident-cars.js draws.
// Their bodies stay hidden for everything else (picking, the cars' physics): this only draws them, and moves their name
// tags and voices (render/agents.js rx/ry/rz) to where they sit.
//
// A car's frame is the one its body is drawn with this frame (render/traffic.js carMatrix, render/resident-cars.js each),
// and this runs after those poses are known and before the people are drawn (render/agents.js update), so a person moves
// with their car exactly, at any speed. The seats are the model's own (render/vehicle-seats.js, through the vehicle
// asset); each body is fitted to its seat from its own measurements (render/seat-fit.js: the posture, on the cushion, the
// head under the roof, the back against the backrest, a driver's hands on the wheel), and a driver's hands turn the wheel
// as the car steers.
import * as THREE from 'three';
import { carModelIndex } from './car-variants.js';
import { accessPath, accessPose, exitPath, requestDoor } from './car-boarding.js';
import { CLIP, CLIP_DUR, CLIP_STRIDE } from './anim.js';
import { PLAYER_APP } from './agents.js';
import { evalDecoded, F_HIDDEN } from '/shared/proto.js';
import { carSteerPhase } from '/shared/car-seat.js';
import { cabinFit, cabinPose, writeCabin } from './cabin-pose.js';
import { taxiAssets } from './taxi-models.js';
import { seatBody, seatScale } from './seat-fit.js';

const WHEEL_TURN = 1.5; // the steering wheel turns this much more than the road wheels (as drawn)
const WHEELBASE = 2.7; // m: a resident's car's turn from how its road bends
const angles = new THREE.Euler(0, 0, 0, 'YXZ'),
  packAngle = (a) => 2048 + Math.round((a * 2047) / Math.PI);
const _m = new THREE.Matrix4(),
  _p = new THREE.Vector3(),
  _e = { k: 0, u: 0, x: 0, y: 0, z: 0 },
  _goal = new THREE.Vector3(),
  _fit = {};

/** Where the name tag of someone drawn in a car goes (render/labels.js): over the top of their head, as a standing
 *  person's is over theirs; null when they are not in a car this frame. */
export function seatedTagY(app, key, over) {
  const q = app.carOccupants?.placed.get(key);
  return q ? q.head + over : null;
}
export class CarOccupants {
  constructor(app) {
    this.app = app;
    this.doors = new Map();
    this.tracks = new Map();
    this.replacing = new Set();
    this.onFoot = new Map();
    this.stats = { cars: 0, people: 0, drivers: 0, riders: 0, ms: 0 };
    this.placed = new Map(); // who was put where this frame: 'r' + resident / 'p' + player id → { x, y, z, yaw, car }
  }
  // Gate local movement only while we are actually drawing a transition.
  // A stale/disconnected renderer can never leave input locked.
  movingThroughDoor() { return performance.now() < this.busyUntil; }
  /** One frame, from render/agents.js update (after the cars' poses are known, before the people are drawn). F: the
   *  frame's { t (sim time), frame, cp (camera), PL (frustum planes), L0, L1, L2 (squared LOD distances), now (s) }. */
  draw(A, F) {
    const t0 = performance.now(),
      app = this.app,
      st = this.stats;
    st.cars = st.people = st.drivers = st.riders = 0;
    this.placed.clear();
    this.replacing.clear();
    this.doors.clear();
    this.busyUntil = 0;
    // players' cars and those they used, and the companions in them (the vehicle stream: player/vehicles.js)
    const V = app.driving,
      T = app.traffic,
      seats = app.net?.vseats;
    if (V?.ready && T?.carMatrix && T.assets) {
      const me = app.player,
        R = app.remote;
      for (const r of V.byId.values()) {
        const c = r.draw || r.latest,
          riders = seats?.get(c.id);
        // the driver's look: this page's own player at the wheel of its car (its draw state, from this page's own physics,
        // carries no driver), or another player the player stream shows driving (render/remote.js: by the same state)
        let who = -1,
          key = null;
        if (c.id === V.id && !V.passenger) {
          if (me?.active && me.state === 'drive') {
            who = PLAYER_APP;
            key = 'me';
          }
        } else {
          const pid = r.latest?.driver || c.driver,
            p = pid ? R?.byPid.get(pid) : null;
          if (p?.driving) {
            who = p.extra.app;
            key = 'p' + pid;
          }
        }
        if (who < 0 && !riders) continue;
        const asset = T.assets[carModelIndex(c)];
        if (!asset) continue;
        T.carMatrix(c, _m);
        st.cars++;
        if (who >= 0 && this.put(A, F, asset.seats, 0, true, who, _m, -(c.steering || 0) * WHEEL_TURN, key, c.id)) st.drivers++;
        if (riders)
          for (const s of riders)
            if (s.kind === 'resident' && this.rider(A, F, s.id, asset.seats, s.seat, _m, c.id)) st.riders++;
            else if (s.kind === 'player') {
              const own = V.id === c.id && V.passenger && s.id === app.net.playerYou?.pid;
              const slot = own ? PLAYER_APP : R?.byPid.get(s.id)?.extra?.app;
              if (slot != null && this.put(A, F, asset.seats, s.seat, false, slot, _m, 0, own ? 'me' : 'p' + s.id, c.id)) st.riders++;
            }
      }
    }
    // residents at the wheel of their own cars (render/resident-cars.js)
    const RC = app.residentCars;
    if (RC?.each) {
      const kinds = RC.kinds();
      RC.each(F.t, (D, k, m, info) => {
        if (!info.wheel) return;
        st.cars++;
        const taxi=D.taxi && taxiAssets.find(a=>a.cockpit.kind===D.taxi.n);
        if (this.put(A, F, taxi?.seats||kinds[k].asset.seats, taxi?1:0, !taxi, D.i, m, Math.atan(info.turn * WHEELBASE) * WHEEL_TURN, 'r' + D.i, 'r' + D.key, D)) {
          if(taxi)st.riders++;else st.drivers++;
          this.mark(A, F, D.i);
        }
      });
    }
    // A confirmed release opens the door, then steps to the server's exit
    // point. Never create an exit for a culled car or a cancelled resident plan.
    for (const [key, r] of this.tracks) {
      if (r.frame === F.frame) continue;
      // Timed residents' first visible segment runs from the middle
      // of the parked car to the kerb. Finish the exit over that segment
      // rather than showing them teleport back inside for one more step.
      const curb = r.curb;
      if (curb && F.t >= curb.drive.tOut - .01 && F.t < curb.end && app.net.plans?.[r.app] === curb.plan) {
        if (this.put(A, F, r.seats, r.n, true, r.app, curb.matrix, 0, key, r.car, curb.drive)) this.mark(A, F, r.app);
        continue;
      }
      const record = V?.byId.get(r.car), car = record?.draw;
      // The ownership stream and the walking controller can switch on
      // different frames. The unused walking slot still contains the old
      // boarding position, potentially a whole trip away. Hold the seat
      // briefly instead of treating that slot as a release destination.
      if (key === 'me' && !r.exit && car && V.ready && app.player?.active && app.player.state === 'drive') {
        r.waitSince ??= F.now;
        if (F.now - r.waitSince < .35) {
          T.carMatrix(car, _m);
          this.put(A, F, r.seats, r.n, r.n === 0, r.app, _m, r.turn || 0, key, r.car);
          continue;
        }
      }
      const p = this.walker(A, F, key, r.app);
      // Switching from driver to observer interpolation can replay a
      // pre-braking speed for a few frames after the stop was confirmed.
      if (!car || !p || Math.hypot(car.x - p.x, car.z - p.z) > 5 ||
          (Math.abs(car.v) > 2 && Math.abs(record.latest?.v ?? car.v) > 2) || !V.ready) {
        this.tracks.delete(key);
        continue;
      }
      T.carMatrix(car, _m);
      if (!r.exit) {
        r.exit = true;
        const remaining = Math.max(0, r.start + r.route.duration - F.now);
        const seat = r.seats[r.n], route = this.route(seat, _m, p, r.length, r.route.hinges);
        const heading = angles.setFromRotationMatrix(_m, 'YXZ').y;
        r.route = exitPath(route, seat, Number.isFinite(p.yaw) ? p.yaw - heading : 0);
        r.start = F.now - Math.min(remaining, r.route.duration);
      }
      const elapsed = r.route.duration - (F.now - r.start);
      if (elapsed <= 0) {
        this.tracks.delete(key);
        continue;
      }
      // Retain steering until the hands let go. The on-foot actor is
      // already ticking in the background; blend to its *current* pose.
      const foot = key === 'me' ? p.extra || p : p;
      this.put(A, F, r.seats, r.n, r.n === 0, r.app, _m, r.turn || 0, key, r.car, null, elapsed, foot);
      if (key[0] === 'r') this.mark(A, F, r.app);
    }
    st.people = st.drivers + st.riders;
    // Retain the last visible foot position: the driving network packet
    // otherwise replaces it with the centre of the car before we see it.
    for (const [slot, p] of this.onFoot) if (p.frame < F.frame - 1) this.onFoot.delete(slot);
    for (const e of A.extra)
      if (!this.replacing.has(e.app)) {
        let p = this.onFoot.get(e.app);
        if (!p) this.onFoot.set(e.app, (p = {}));
        p.x = e.x;
        p.y = e.y;
        p.z = e.z;
        p.frame = F.frame;
      }
    this.started = true;
    st.ms = performance.now() - t0;
  }
  /** A companion in seat `seat` of a car: drawn there while its plan has it hidden in the car (getting in and out are the
   *  plan's: no one is drawn twice, nor at the old place). */
  rider(A, F, i, seats, seat, m, car) {
    const p = this.app.net?.plans?.[i];
    if (!p || !(i < A.n)) return false;
    evalDecoded(p, F.t, _e);
    if (!(p.flags[_e.k] & F_HIDDEN)) return false;
    if (!this.put(A, F, seats, seat, false, i, m, 0, 'r' + i, car)) return false;
    this.mark(A, F, i);
    return true;
  }
  /** A resident drawn in a car this frame: its name tag and voice where it sits (render/agents.js rx/ry/rz), and out of the
   *  car its plan supplies the final walking position. */
  mark(A, F, i) {
    const q = this.placed.get('r' + i);
    if (!q) return;
    A.rx[i] = q.x;
    A.ry[i] = q.y;
    A.rz[i] = q.z;
    A.yaw[i] = q.yaw;
    A.ctx[i] = -1;
    A.last[i] = F.frame;
    A.carF[i] = F.frame;
  }
  // Recover the current on-foot endpoint, not a physics position inside the car.
  walker(A, F, key, app) {
    if (key === 'me') {
      const p = this.app.player;
      if (!p?.active) return null;
      return p.state === 'drive' ? p.extra : p;
    }
    if (key[0] === 'p') return this.app.remote?.byPid.get(Number(key.slice(1)))?.extra;
    const plan = this.app.net.plans?.[app];
    if (!plan) return null;
    evalDecoded(plan, F.t, _e);
    return this.onFootPose(plan, app, F.t, _e);
  }
  onFootPose(plan, app, t, p) {
    const k = p.k;
    p.yaw = plan.yaw[k];
    p.clip = plan.anim[k];
    const stride = CLIP_STRIDE[p.clip];
    p.ph = stride ? (plan.d0[k] + (plan.d0[k + 1] - plan.d0[k]) * p.u) / stride + (app * .618034) % 1
      : t / Math.max(.3, CLIP_DUR[p.clip] || 1) + (app * .381966) % 1;
    p.ph -= Math.floor(p.ph);
    return p;
  }
  residentExit(r, D, seat, m) {
    const plan = this.app.net?.plans?.[D.i];
    if (D.timed && plan?.n) {
      const { k } = evalDecoded(plan, D.tOut + .01, _e);
      const end = plan.base + plan.t0[k + 1];
      const local = new THREE.Vector3(plan.x[k], plan.y[k], plan.z[k]).applyMatrix4(m.clone().invert());
      if (!(plan.flags[k] & F_HIDDEN) && end > D.tOut && end - D.tOut < 3 &&
          Math.abs(local.x) > (seat.carHalfWidth ?? .95) && local.length() < 2.5) {
        const foot = this.onFootPose(plan, D.i, end, evalDecoded(plan, end + .0001));
        r.curb = { plan, end, foot, drive: D, matrix: m.clone() };
        const heading = angles.setFromRotationMatrix(m, 'YXZ').y;
        return exitPath(accessPath(seat, local, r.length, r.route.hinges), seat, foot.yaw - heading);
      }
    }
    return exitPath(r.route, seat, -Math.PI / 2);
  }
  route(seat, m, point, length, hinges) {
    const p = new THREE.Vector3(point.x, point.y, point.z).applyMatrix4(m.clone().invert());
    if (!Number.isFinite(p.lengthSq()) || p.lengthSq() > 25 || (Math.abs(p.x) < (seat.carHalfWidth ?? 0.96) && Math.abs(p.z) < length))
      p.set(seat.side * 1.42, 0, seat.back + 0.14);
    return accessPath(seat, p, length, hinges);
  }
  access(A, F, seats, n, app, m, key, car, D, elapsed, fit) {
    const seat = seats[n];
    if (!seat.carDoor) return null;
    let r = this.tracks.get(key);
    const live = this.app.driving?.byId?.get(car)?.draw;
    if (!r || r.car !== car || r.n !== n || (r.exit && elapsed == null)) {
      const length = seat.carHalfLength ?? (D ? 2.4 : this.app.driving.rigs?.[live?.k]?.halfLength || 2.35);
      const previous = this.onFoot.get(app);
      const p = D ? new THREE.Vector3(-1.4, 0, 0).applyMatrix4(m) : previous || (key[0] === 'r' ? A.pos(app) : this.walker(A, F, key, app));
      const asset = D ? this.app.residentCars?.kinds()[D.k]?.asset : live && this.app.traffic?.assets?.[carModelIndex(live)];
      const route = this.route(seat, m, p || _p.setFromMatrixPosition(m), length, asset?.motion?.hinges);
      const boarded = !D && (Math.abs(live?.v) > 2.5 || (!previous && key[0] === 'p') || (!this.started && key !== 'me'));
      this.tracks.set(key, (r = { seats, n, app, car, route, length, start: F.now - (boarded ? route.duration : 0) }));
    }
    r.frame = F.frame;
    if (elapsed == null) elapsed = F.now - r.start;
    // Build a departure only once the car has stopped at its destination.
    let route = r.route;
    if (D && F.t > ((D.tIn ?? D.t0) + (D.tOut ?? D.t1)) / 2 && (D.tOut ?? D.t1) - F.t <= 5) {
      route = r.departure ??= this.residentExit(r, D, seat, m);
    }
    if (D?.timed) {
      elapsed = Math.min(F.t - D.tIn, (r.curb?.end ?? D.tOut) - F.t);
    } else if (D) {
      // Older drives have a capped parking window rather than tIn/tOut.
      const pause = Math.min(18, (D.t1 - D.t0) * .2);
      const window = Math.min(pause, route.duration);
      elapsed = window > 0 ? Math.min(F.t - D.t0, D.t1 - F.t) * route.duration / window : route.duration;
    } else if (!r.exit && Math.abs(live?.v) > 2.5) {
      r.start = F.now - route.duration;
      return null;
    }
    // A cold shader compile can pause a frame mid-step. Use the actual
    // remaining traversal rather than a frame-sized grace period.
    if (key === 'me' && (r.exit || elapsed < route.duration))
      this.busyUntil = performance.now() + 1000 * (r.exit ? elapsed : route.duration - elapsed);
    if (elapsed >= route.duration) return null;
    const q = accessPose(route, elapsed, seat, fit);
    let doors = this.doors.get(car);
    if (!doors) this.doors.set(car, (doors = [0, 0, 0, 0]));
    requestDoor(doors, seat, n, q.open);
    return q;
  }
  // Draw an appearance slot in the car’s frame, or along its access path.
  put(A, F, seats, n, driver, app, m, turn, key, car, D = null, elapsed = null, foot = null) {
    const seat = seats?.[n];
    if (!seat || (driver && seat.role !== 'driver')) return false;
    const rows = A.chars.cabinRows;
    // Distant cars already use the sealed shell without an interior.
    const near = rows && seat.carDoor && _p.setFromMatrixPosition(m).distanceToSquared(F.cp) < 54 ** 2;
    const fitted = near && cabinFit(seat, driver, A.chars.seatedFit(app, driver ? 'car_drive' : 'car_ride'), _fit);
    const fit = fitted || seatBody(seat, driver, (clip) => A.chars.seatedFit(app, clip), _fit);
    if (!fit) return false;
    this.replacing.add(app);
    const access = this.access(A, F, seats, n, app, m, key, car, D, elapsed, fit);
    const track = this.tracks.get(key);
    if (track && !track.exit) track.turn = turn;
    if (D && track?.curb) foot = track.curb.foot;
    const pose = access || fit;
    _p.set(pose.x, pose.y, seat.reverse ? -pose.z : pose.z).applyMatrix4(m);
    angles.setFromRotationMatrix(m, 'YXZ');
    let yaw = angles.y + (seat.reverse ? Math.PI : 0) + (access?.yaw || 0);
    const follow = access?.follow || 0;
    if (follow && foot) {
      // The parked chassis may settle, or the on-foot player may be
      // nudged by another person. End on their actual world transform.
      _goal.copy(access.goal).applyMatrix4(m);
      _p.x += (foot.x - _goal.x) * follow;
      _p.y += (foot.y - _goal.y) * follow;
      _p.z += (foot.z - _goal.z) * follow;
      if (Number.isFinite(foot.yaw)) {
        const d = foot.yaw - (angles.y + access.end);
        yaw += follow * Math.atan2(Math.sin(d), Math.cos(d));
      }
    }
    const packed = -(1 + packAngle(angles.x * (1 - follow)) + 4096 * packAngle(angles.z * (1 - follow)));
    // (head: the top of the head, for the name tag over it — render/labels.js)
    this.placed.set(key, {
      x: _p.x,
      y: _p.y,
      z: _p.z,
      yaw,
      car,
      head: _p.y + fit.H * (1.84 + ((fit.m.top - (fitted ? fit.settle : 0)) * fit.k - 1.84) * (access?.bend ?? access?.sit ?? 1)) - (access?.tuck || 0) * .11,
    });
    if (key === 'me' && this.app.cam?.cockpit && elapsed == null) return true;
    // drawn when on screen and near enough (as render/agents.js draws people)
    const cp = F.cp,
      dx = _p.x - cp.x,
      dy = _p.y + 0.9 - cp.y,
      dz = _p.z - cp.z,
      d2 = dx * dx + dy * dy + dz * dz;
    const lod = d2 < F.L0 ? 0 : d2 < F.L1 ? 1 : d2 < F.L2 ? 2 : -1;
    if (lod < 0) return true;
    for (const P of F.PL) if (P.normal.x * _p.x + P.normal.y * (_p.y + 0.9) + P.normal.z * _p.z + P.constant < -1.3) return true;
    const clip = fit.posture === 'car' ? (driver ? CLIP.car_drive : CLIP.car_ride) : driver ? CLIP.drive : CLIP.sit_relax;
    let ph;
    if (clip === CLIP.car_drive) ph = carSteerPhase(turn);
    else if (clip === CLIP.drive) {
      const u = Math.max(-0.07, Math.min(0.07, turn / 6.85));
      ph = u - Math.floor(u);
    } // (the racing cabinet's clip: its wheel straight at phase 0)
    else {
      ph = F.now / 8 + ((app * 0.381966) % 1);
      ph -= Math.floor(ph);
    }
    const sit = access?.bend ?? access?.sit ?? 1,
      walking = access?.walk != null;
    if (fitted && (!walking || (access.step != null && access.step < 1))) {
      // A steady wheel needs no new solve. Keep only the last pose on
      // the existing track; removing the occupant releases it as well.
      const last = driver && !access && track?.last;
      let bones;
      if (last && last.r === fit.r && last.H === fit.H && last.B === fit.B && last.lift === fit.lift && last.turn === turn) {
        bones = last.bones;
      } else {
        bones = cabinPose(seat, fit, ph, turn, access);
        if (driver && !access && track) track.last = { r: fit.r, H: fit.H, B: fit.B, lift: fit.lift, turn, bones };
      }
      const row = writeCabin(rows, bones);
      A.chars.push(lod, _p.x, _p.y, _p.z, yaw, clip, ph, clip, row, 0, app, 0, seatScale(1 + (fit.k - 1) * sit), 0, false, packed);
      return true;
    }
    if (walking) {
      const gait = access.step != null ? CLIP.wait : access.jog ? CLIP.run : CLIP.walk;
      const distance = CLIP_STRIDE[gait];
      const phase = distance ? (access.walk / distance) % 1 : 0;
      if (access.finish > 0) {
        A.chars.push(lod, _p.x, _p.y, _p.z, yaw, foot?.clip ?? CLIP.idle, foot?.ph ?? 0, gait, phase,
          1 - access.finish, app, 0, 0, 0, false, packed);
      } else {
        A.chars.push(lod, _p.x, _p.y, _p.z, yaw, gait, phase, CLIP.wait, 0, 1 - access.stride, app, 0, 0, 0, false, packed);
      }
      return true;
    }
    const from = CLIP.wait, phase = 0;
    A.chars.push(lod, _p.x, _p.y, _p.z, yaw, clip, ph, from, phase, 1 - sit, app, 0, seatScale(1 + (fit.k - 1) * sit), 0, false, packed);
    return true;
  }
}

export function init(app) {
  if (!app.agents) return;
  const occ = (app.carOccupants = new CarOccupants(app));
  app.agents.carSeats = occ;
}
