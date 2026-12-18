// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Residents' cars (WP4.9): a resident who drives (server/sim/plan.js drive) sits hidden at the wheel for the length of
// the drive; the server tells every browser the lanes the drive follows (an 'rcar' message, and the drives under way to
// a browser that connects), and this draws the resident's car along them — the same car models as traffic, wheels
// turning, lights at night — only while that resident's plan says they are in the car (the segment's vehicle byte), so
// a changed plan takes the car away at once. A short wait at each end for getting in and parking.
// 2026-10-28 (the product owner: people leaving the Radio Station "disappear ... their position is moving straight (not
// through roads)"): a drive now comes with its timetable (shared/car-route.js: the quickest way along the roads, the
// lights, the stop signs), the same one the server moves its driver by, so the resident is where its car is. Its car
// waits at the kerb while they walk to it, takes them there, and stays a moment after they get out (while they are near).
// 2026-11-16 (the product owner: "agents using cars to go places, they should appear as drivers inside the car"): the
// driver is drawn at the wheel (render/car-occupants.js), placed by the same pose as its car here (each: one pass over the
// drives, by the frame's time), so the two move as one.
import * as THREE from 'three';
import { ROAD_TOP } from './island-roads.js';
import { S, bus } from '../core/state.js';
import { evalDecoded, F_HIDDEN, VEH_CAR } from '/shared/proto.js';
import { carAt, timedDrive } from '/shared/car-route.js';
import { distantCar } from './car-motion.js';
import { extraModels, residentModelIndex } from './car-variants.js';
import { roadShadows, distantBody } from './vehicle-light.js';
import { createVehicleAsset } from './vehicle-assets.js';
import { GU, uploadUsed } from './scene.js';
import { makeVehicleLampMaterial, makeVehicleBeamMaterial, wheelSpinAngle, composeVehicleWheelMatrix } from './vehicle-effects.js';

import {buildCityCar} from './city-car.js';
import {carSpec} from '/shared/garage.js';
const KINDS = [
  { n: 'sedan', L: 4.5, W: 1.82, H: 1.44 },
  { n: 'compact', L: 3.9, W: 1.74, H: 1.5 },
  { n: 'suv', L: 4.8, W: 1.95, H: 1.78 },
  ...extraModels,
  {n:'taxi',L:4.6,W:1.82,H:1.46},
];
import { studio } from './mvw-studio.js';
import { PrivateFleet } from './garage-car.js';
import { TaxiModels } from './taxi-models.js';
import { SERVICES } from '../../../shared/robotaxi.js';
let taxis;
const PAINT = [0xf2f1ee, 0x1b1d21, 0x9aa0a8, 0xb3202a, 0x1f4e8c, 0x2f6b4f, 0xc7a24a, 0xdedad0, 0x5b6068, 0x7a2e3b, 0x27465e, 0x3b3f45];
const MAX = 64, FAR = 1500, BOARD = 18;   // s getting in at the start and parking at the end
let fitted, app = null, kinds = [], drives = new Map(), group = null;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _w = new THREE.Matrix4(), _e = {}, _c = new THREE.Color(), _a = {};
const TURN_DT = 0.25;   // s ahead the way a driven car turns is looked at (its driver's hands on the wheel)

export function init(a) {
  app = a;
  group = new THREE.Group(); group.name = 'resident-cars'; a.stage.scene.add(group);
  taxis=new TaxiModels(group);
  fitted=new PrivateFleet(group,a.stage.q.shadows,GU.uNight);
  kinds = KINDS.map(K => {
    const asset = K.n==='taxi'?studio(buildCityCar('taxi',true),'regent'):createVehicleAsset(K);
    const parts = asset.parts.map(part => {
      const im = new THREE.InstancedMesh(part.geometry, part.lit ? makeVehicleLampMaterial(part.material, GU.uNight) : part.material.clone(), MAX);
      im.count = 0; im.frustumCulled = false;
      asset.motion?.bind(im);
      roadShadows(im, a.stage.q.shadows, part.lit);
      if (part.tint) im.setColorAt(0, _c.set(0xffffff));
      group.add(im); return { mesh: im, tint: part.tint };
    });
    const wheels = new THREE.InstancedMesh(asset.wheel.geometry, asset.wheel.material.clone(), MAX * 4); wheels.count = 0; wheels.frustumCulled = false; group.add(wheels);
    const beams = new THREE.InstancedMesh(asset.beam, makeVehicleBeamMaterial(GU.uNight), MAX); beams.count = 0; beams.frustumCulled = false; beams.renderOrder = 1; group.add(beams);
    const far = distantCar(asset, MAX, makeVehicleLampMaterial(asset.parts[1].material, GU.uNight));
    group.add(far);
    return { K, asset, parts, wheels, beams, far, studio: asset.precision?.bind(parts.map(p => p.mesh),null,wheels) };
  });
  for (const r of app.net.pendingDrives?.values() || []) add(r);
  app.net.pendingDrives = null;
  bus.on('hello', () => drives.clear());
  bus.on('msg:rcar', add);
  bus.on('msg:rcarRemove', r => drives.delete(keyOf(r)));
  bus.on('msg:rcars', m => { for (const r of m.list || []) add(r); });
  bus.on('frame', update);
  app.residentCars = { get drives() { return drives; }, shown: 0, each, kinds: () => kinds };
}
const keyOf = r => `${r.i}:${r.tIn ?? r.t0}`;   // (one resident may have more than one drive planned: there and back)
function add(r) {
  const chosen=!r.taxi && carSpec(r.model), k=chosen?KINDS.findIndex(x=>x.n===chosen.model):-1;
  const selected=k>=0?{model:chosen.model,k,col:parseInt(chosen.paint.slice(1),16)}:{k:residentModelIndex(r.i),col:PAINT[(r.i*7)%PAINT.length]};
  if (k>=0 && r.build) {
    selected.record={id:keyOf(r),model:chosen.model,build:r.build,key:JSON.stringify([chosen.model,r.build])};
    selected.col=parseInt(r.build.paint.slice(1),16);
  }
  if (!Array.isArray(r.pts) || r.pts.length < 4 || !(r.t1 > r.t0)) return;
  if (Array.isArray(r.ks) && Array.isArray(r.ts) && r.ks.length === r.ts.length && r.ks.length >= 2) {
    drives.set(keyOf(r), { key: keyOf(r), i: r.i, t0: r.t0, t1: r.t1, tIn: r.tIn, tOut: r.tOut, taxi:SERVICES.find(s=>s.n===r.taxi), timed: timedDrive(r), ...selected });
    return;
  }
  const n = r.pts.length / 2, x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n);
  for (let k = 0; k < n; k++) { x[k] = r.pts[2 * k]; z[k] = r.pts[2 * k + 1]; if (k) s[k] = s[k - 1] + Math.hypot(x[k] - x[k - 1], z[k] - z[k - 1]); }
  drives.set(keyOf(r), { key: keyOf(r), i: r.i, t0: r.t0, t1: r.t1, x, z, s, L: s[n - 1], ...selected });
}
/** Position and heading at distance d along a drive. */
function at(D, d, out) {
  const s = D.s, n = s.length;
  let lo = 0, hi = n - 1; while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (s[mid] <= d) lo = mid; else hi = mid; }
  const seg = s[hi] - s[lo] || 1, u = Math.max(0, Math.min(1, (d - s[lo]) / seg));
  out.x = D.x[lo] + (D.x[hi] - D.x[lo]) * u; out.z = D.z[lo] + (D.z[hi] - D.z[lo]) * u;
  out.yaw = Math.atan2(D.x[hi] - D.x[lo], D.z[hi] - D.z[lo]);
  return out;
}
import { driveLevel } from '/shared/flyovers.js';
function groundY(x, z, yaw) {
  const g = app.city?.g;
  if (g && x >= g.minX && x <= g.maxX && z >= g.minZ && z <= g.maxZ) return 0;   // the city's streets
  // on an island road: its drawn surface exactly (the road's own profile), else the ground
  const R = app.terrain?.ground?.island?.roads, near = R?.net.nearest(x, z, 12);
  const level = driveLevel(R, x, z, Math.sin(yaw), Math.cos(yaw));
  if (level !== null) return level + ROAD_TOP - 0.04;
  if (near && near.dist <= R.half.get(near.id)) return R.surface(near.id, x, z) + ROAD_TOP - 0.04;
  return app.terrain ? app.terrain.heightAt(x, z) : 0;
}
/**
 * Each resident's car drawn at sim time t (this frame's: S.simT), with its pose: fn(D, k, matrix, info) — k its kind
 * (index into kinds), matrix the car's (Matrix4, reused: copy it to keep it), info { d (m along its way), turn (how
 * the road bends under it now: radians a metre, + to the left), wheel (true: its resident at the wheel) }. The cars render/car-occupants.js puts
 * drivers in are exactly those drawn, at exactly these poses.
 */
function each(t, fn) {
  const plans = app.net?.plans, cam = app.stage.camera.position;
  if (localStorage.getItem('mvw.traffic') === 'off' || !plans) return;
  const counts = kinds.map(() => 0);
  for (const D of drives.values()) {
    if (t > D.t1 + 5) { drives.delete(D.key); continue; }
    if (t < D.t0) continue;
    const p = plans[D.i]; if (!p) continue;
    evalDecoded(p, t, _e);
    let d, turn = 0, wheel = false;
    if (D.timed) {
      // its timetable: at the wheel from getting in to getting out (else the plan changed: no car); before and after,
      // parked at the kerb while its resident is near it
      if (t > D.t1) continue;
      const px = _e.x, pz = _e.z;
      wheel = !!(p.flags[_e.k] & F_HIDDEN) && p.veh?.[_e.k] === VEH_CAR;
      carAt(D.timed, t, _e);
      if (t >= D.tIn && t <= D.tOut) { if (!wheel) continue; }
      else if (Math.hypot(px - _e.x, pz - _e.z) > 60) continue;   // (its resident on the way to it, or just gone from it)
      d = _e.s;
      if (wheel) { carAt(D.timed, t + TURN_DT, _a); const ds = _a.s - d; if (ds > 0.05) turn = Math.atan2(Math.sin(_a.yaw - _e.yaw), Math.cos(_a.yaw - _e.yaw)) / ds; }
    } else {
      if (!(p.flags[_e.k] & F_HIDDEN) || p.veh?.[_e.k] !== VEH_CAR) continue;   // not (or no longer) at the wheel
      wheel = true;
      const dur = D.t1 - D.t0, board = Math.min(BOARD, dur * 0.2), u = Math.max(0, Math.min(1, (t - D.t0 - board) / Math.max(1, dur - 2 * board)));
      d = (u - Math.sin(2 * Math.PI * u) / (2 * Math.PI)) * D.L;   // pulls away and slows to a stop
      at(D, d, _e);
    }
    if (Math.hypot(_e.x - cam.x, _e.z - cam.z) > FAR) continue;
    if (counts[D.k] >= MAX) continue; counts[D.k]++;
    _q.setFromAxisAngle(_up, _e.yaw);
    _m.compose(_p.set(_e.x, groundY(_e.x, _e.z, _e.yaw), _e.z), _q, _s);
    fn(D, D.k, _m, { d, turn, wheel });
  }
}
function update() {
  fitted.begin(drives);
  taxis.begin();let rides=0;
  const t = S.simT, counts = kinds.map(() => 0);
  for (const kk of kinds) { kk.far.count = 0; kk.nearest = Infinity; }
  each(t, (D, k, m, { d, turn }) => {
    const kk = kinds[k], far = kk.far;
    D.at = { x: m.elements[12], y: m.elements[13], z: m.elements[14], d, t };
    const distant = distantBody(D, _p.distanceToSquared(app.stage.camera.position), 54);
    if(D.taxi){
      const spin = d / D.taxi.wheelRadius;
      const root = taxis.show(D.taxi.n,D.key,m,distant,spin,t<D.tIn || (t>D.tOut && t<D.tOut+8));
      if (root) app.motionBlur?.wheels?.track(D, root, 0, D.taxi.wheelRadius, spin);
      rides++;return;
    }
    if (distant) {
      far.setMatrixAt(far.count, m); far.setColorAt(far.count++, _c.setHex(D.col)); return;
    }
    const open = app.carOccupants?.doors.get('r' + D.key);
    if (D.record) {
      const car=fitted.show(D.record), spin=wheelSpinAngle(d, car.asset.wheel.radius);
      car.precision?.update(_p.distanceToSquared(app.stage.camera.position));
      car.pose(m,open,-Math.atan(turn * 2.7),Math.floor(D.i / 3),null,t);
      for (let w=0; w<4; w++) car.setWheel(w,composeVehicleWheelMatrix(m,car.asset.wheels[w].centre,spin,_w),spin);
      app.motionBlur?.wheels?.track(D, car.wheels, 0, car.asset.wheel.radius, d / car.asset.wheel.radius, car.calipers);
      car.wheels.instanceMatrix.needsUpdate=true;
      app.traffic?.projector?.offer(car.asset,m);
      rides++; return;
    }
    const idx = counts[k]++;
    kk.nearest = Math.min(kk.nearest, _p.distanceToSquared(app.stage.camera.position));
    D.at.nearIndex = idx;
    for (const part of kk.parts) {
      part.mesh.setMatrixAt(idx, m);
      kk.asset.motion.write(part.mesh, idx, open, Math.atan(turn * 2.7) * 1.5, Math.floor(D.i / 3));
      if (part.tint) part.mesh.setColorAt(idx, _c.setHex(D.col));
    }
    const spin = wheelSpinAngle(d, kk.asset.wheel.radius);
    for (let w = 0; w < 4; w++) kk.wheels.setMatrixAt(idx * 4 + w, composeVehicleWheelMatrix(m, kk.asset.wheels[w].centre, spin, _w));
    app.traffic?.projector?.offer(kk.asset, m);
    app.motionBlur?.wheels?.track(D, kk.wheels, idx * 4, kk.asset.wheel.radius, d / kk.asset.wheel.radius);
    kk.beams.setMatrixAt(idx, m);
  });
  let shown = 0;
  kinds.forEach((kk, k) => {
    // A zero instance count still costs material setup and shadow submission in Three.
    const active = counts[k] > 0;
    kk.studio?.update(kk.nearest);
    kk.wheels.visible = active; kk.far.visible = kk.far.count > 0;
    for (const part of kk.parts) { part.mesh.visible = active; part.mesh.count = counts[k]; uploadUsed(part.mesh.instanceMatrix, counts[k]); uploadUsed(part.mesh.instanceColor, counts[k]); }
    kk.wheels.count = counts[k] * 4; uploadUsed(kk.wheels.instanceMatrix, kk.wheels.count);
    kk.beams.count = counts[k]; kk.beams.visible = active && GU.uNight.value > 0.01; if (kk.beams.visible) uploadUsed(kk.beams.instanceMatrix, counts[k]);
    uploadUsed(kk.far.instanceMatrix, kk.far.count); uploadUsed(kk.far.instanceColor, kk.far.count);
    shown += counts[k] + kk.far.count;
  });
  taxis.end();app.residentCars.shown = shown+rides;
}
