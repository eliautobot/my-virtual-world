// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { gtFleet, gtOf } from './gt-fleet.js';
import {serviceOf} from './robotaxi.js';
// Next traffic dimensions/distribution. Shared by authoritative vehicles and their instanced renderer.
// seats: the places in each model, the driver's included (render/vehicle-seats.js finds them in the model; the server
// seats passengers by this count, server/world/car-seats.js; tests/vehicle-seats.test.mjs keeps the two the same).
export const VEHICLE_KINDS = Object.freeze([
 { n:'sedan',L:4.5,W:1.82,H:1.44,p:34,v:12.5,seats:4 }, { n:'compact',L:3.9,W:1.74,H:1.5,p:22,v:12,seats:4 },
 { n:'suv',L:4.8,W:1.95,H:1.78,p:20,v:12.5,seats:4 }, { n:'van',L:5.4,W:2,H:2.25,p:9,v:11,seats:2 },
 { n:'taxi',L:4.6,W:1.82,H:1.46,p:10,v:12.5,seats:4 }, { n:'bus',L:11.6,W:2.55,H:3.15,p:5,v:9.5,seats:14 },
]);
// The visual model and the physics host must resolve the same coupe even
// when the local solver uses a string for the network vehicle ID.
export function sedanModel(id) {
  const gt=gtOf(id);
  if (gt) return gt.n;
  const slot=id%5;
  return slot===1?'apex':slot===2?'veloce':slot===3?'z32':'sedan';
}
// 1992 300ZX Twin Turbo T-bar. The wider rear track and both axles are shared
// by the viewer, the driver's tire patches and the server chassis.
export const Z32_MODEL = Object.freeze({ n: 'z32', L: 4.31, W: 1.79, H: 1.25, mirrors: 2.06, seats: 2 });
export const Z32_CHASSIS = Object.freeze({
  radius: 0.3157, track: 1.495, rearTrack: 1.535, axles: Object.freeze([1.245, -1.205]),
});
// Road utilities share a wire kind but not a capacity, wheelbase or hull.
export const CYBERTRUCK = Object.freeze({ n: 'cybertruck', L: 5.6829, W: 2.0318, H: 1.8558, mirrors: 2.4133, seats: 5 });
export const CYBER_CHASSIS = Object.freeze({ radius: 0.44, track: 1.772, axles: Object.freeze([1.96315, -1.67185]) });
export const PICKUP_MODEL = Object.freeze({ n: 'pickup', L: 5.7, W: 2.1, H: 1.9, seats: VEHICLE_KINDS[2].seats });
export const PICKUP_CHASSIS = Object.freeze({ radius: 0.46, track: 1.76, axles: Object.freeze([1.94, -1.684]) });
export const RIDGEBACK = Object.freeze({ n: 'ridgeback', L: 4.78, W: 2.056, H: 1.96, seats: 4 });
export const MONARCH = Object.freeze({ n: 'monarch', L: 4.86, W: 2.082, H: 1.975, seats: 4 });
export const TRAIL_CHASSIS = Object.freeze({ radius: 0.445, track: 1.68, axles: Object.freeze([1.628, -1.38]) });
export const GRAND_CHASSIS = Object.freeze({ radius: 0.416, track: 1.668, axles: Object.freeze([1.52, -1.37]) });
// Repeat the old A-B-B-A distribution with a second pair. Even and odd
// streams each see all four vehicles, including the reduced traffic setting.
const utilities = Object.freeze([
  VEHICLE_KINDS[2], PICKUP_MODEL, PICKUP_MODEL, VEHICLE_KINDS[2],
  RIDGEBACK, MONARCH, MONARCH, RIDGEBACK,
]);
export function utilityModel(id) {
  if (id % 16 === 10 || id % 16 === 11) return CYBERTRUCK;
  return utilities[id % 8] || VEHICLE_KINDS[2];
}
export function coupeSize(id) {
  return gtOf(id) || (sedanModel(id) === 'z32' ? Z32_MODEL : VEHICLE_KINDS[0]);
}
export function vehicleSeats(c) {
  if (c.k === 0) return coupeSize(c.id).seats;
  if (c.k === 2) return utilityModel(c.id).seats;
  return VEHICLE_KINDS[c.k]?.seats || 1;
}
export const isPickup = (k, id) => k === 2 && utilityModel(id) === PICKUP_MODEL;
export const VAN_CHASSIS = Object.freeze({ radius: 0.361, track: 1.661, axles: Object.freeze([1.73, -1.56]) });
// Rapier axes: X longitudinal, Y relative to body centre, Z across.
// The rendering, tyre support planes and both authorities use one wheel layout.
function roadRig(model, { radius, track, rearTrack = track, axles }, outline, type = model.n, exitType = type) {
  const rootLift = radius + 0.18, half = x => (x > 0 ? track : rearTrack) / 2;
  return Object.freeze({
    kind: model.n, type, exitType, halfLength: model.L / 2, halfWidth: model.W / 2,
    height: model.H - 0.18, wheelRadius: radius, rootLift,
    wheels: axles.flatMap(x => [half(x), -half(x)].map(z => ({ x, z }))),
    centres: axles.flatMap(z => [-half(z), half(z)].map(x => [x, radius, z])),
    hull: outline.flatMap(([x, y, w]) => [x, y - rootLift, -w, x, y - rootLift, w]),
  });
}
const z32 = roadRig(Z32_MODEL, Z32_CHASSIS, [
  [-2.155, 0.39, 0.71], [-2.02, 0.88, 0.742], [-1.55, 1.012, 0.68],
  [-0.74, 1.223, 0.581], [-0.36, 1.25, 0.557], [-0.12, 1.205, 0.593],
  [0.672, 0.842, 0.72], [1.524, 0.734, 0.785], [2.155, 0.442, 0.637],
  [2.06, 0.181, 0.761], [0.851, 0.151, 0.835], [-0.84, 0.151, 0.835], [-1.96, 0.226, 0.821],
], 'sedan');
// Keep mirrors and spoilers outside of the convex hull. Mounts use the
// same asymmetric overhangs and tracks as the render and local solver.
const coupes = { z32 };
for (const model of gtFleet) {
  const { L, W, H, chassis } = model;
  const l = L / 2, w = W / 2, roof = (chassis.axles[0]+chassis.axles[1]) / 2;
  coupes[model.n] = roadRig(model, chassis, [
    [-l,.34,.77*w], [-l+.13,.68*H,.82*w], [-.68+roof,.94*H,.69*w],
    [-.26+roof,H,.63*w], [.16+roof,.96*H,.64*w], [1.04+roof,.67*H,.79*w],
    [l-.22,.51*H,.81*w], [l,.33,.71*w], [l-.14,.18,.81*w],
    [.82,.145,.95*w], [-.82,.145,.95*w], [-l+.18,.20,.85*w],
  ], 'sedan');
}
const van = roadRig(VEHICLE_KINDS[3], VAN_CHASSIS, [
  [-2.7, 0.33, 0.81], [-2.61, 1.97, 0.83], [-2.33, 2.24, 0.71], [-2.29, 0.22, 0.91],
  [0.84, 2.24, 0.71], [1.15, 2.08, 0.81], [1.98, 1.16, 0.9],
  [2.33, 0.22, 0.87], [2.7, 0.46, 0.84], [2.58, 1.02, 0.8],
]);
const truck = roadRig(PICKUP_MODEL, PICKUP_CHASSIS, [
  [-2.85, 0.5, 0.91], [-2.78, 1.32, 0.9], [-2.37, 0.34, 0.98],
  [-0.7, 1.85, 0.74], [-0.32, 1.9, 0.71], [0.8, 1.88, 0.72],
  [1.45, 1.3, 0.91], [2.51, 0.34, 0.99], [2.85, 0.58, 0.94], [2.77, 1.24, 0.92],
], 'suv', 'truck');
// High approach / departure angles, a raised belly, and the tail-mounted
// spare within the footprint. Do not give the wheels a second contact box.
function allTerrain(model, chassis, ground, nose, roof) {
  const end = model.L / 2,
    w = model.W / 2 - 0.12;
  return roadRig(
    model,
    chassis,
    [
      [-end, 0.68, 0.33],
      [-end, 1.3, 0.32],
      [-end + 0.32, 0.48, w - 0.05],
      [-end + 0.45, roof, w - 0.12],
      [-1.61, ground + 0.08, w - 0.13],
      [-0.92, ground, w - 0.13],
      [0.97, ground, w - 0.13],
      [0.72, roof, w - 0.15],
      [1.1, nose, w - 0.07],
      [end - 0.23, nose - 0.055, w - 0.18],
      [end, 0.6, w - 0.04],
      [end - 0.12, 0.46, w - 0.09],
    ],
    'suv'
  );
}
const utilitiesByKind = {
  pickup: truck,
  cybertruck: roadRig(CYBERTRUCK, CYBER_CHASSIS, [
    [-2.84145, 0.59, 0.862], [-2.77, 1.335, 0.913], [0.52, 1.8558, 0.737],
    [2.84145, 1.044, 0.835], [2.825, 0.65, 0.891], [2.28, 0.3163, 0.91],
    [-2.31, 0.3163, 0.905], [0, 1.2, 1.01], [1.96, 0.95, 1.015], [-1.67, 1, 1.015],
  ], 'suv', 'truck'),
  ridgeback: allTerrain(RIDGEBACK, TRAIL_CHASSIS, 0.328, 1.234, 1.927),
  monarch: allTerrain(MONARCH, GRAND_CHASSIS, 0.276, 1.252, 1.954),
};
export function vehicleRig(rigs, c) {
  const service=serviceOf(c);
  if(service)return service;
  const rig = rigs[c.k];
  if (!rig) return rig;
  if (c.k === 3) return van;
  if (c.k === 0) return coupes[sedanModel(c.id)] || rig;
  return c.k === 2 ? utilitiesByKind[utilityModel(c.id).n] || rig : rig;
}
export const VEHICLE_BODY_COLORS = ['#f2f1ee','#1b1d21','#9aa0a8','#b3202a','#1f4e8c','#2f6b4f','#c7a24a','#dedad0','#5b6068','#7a2e3b','#27465e','#3b3f45','#e8e8e8','#2a2d33'];
export const VEHICLE_BUS_COLORS = ['#e8e8e8','#2a6fb0','#c0392b'];
export const VEHICLE_ENTRY_SPEED = 2.5, VEHICLE_ENTRY_RANGE = 1.6, VEHICLE_EXIT_SPEED = 1;
export const VEHICLE_INPUT_TTL = 350, VEHICLE_DISCONNECT_GRACE = 5000;
export const sourceVehicleType = kind => kind === 'compact' ? 'car' : kind;
export function vehicleEnvelopeDistance(p, v, spec) {
 const dx=p.x-v.x,dz=p.z-v.z,c=Math.cos(v.yaw),s=Math.sin(v.yaw);
 const x=dx*c-dz*s,z=dx*s+dz*c;
 return Math.hypot(Math.max(0,Math.abs(x)-spec.halfLength),Math.max(0,Math.abs(z)-spec.halfWidth));
}
