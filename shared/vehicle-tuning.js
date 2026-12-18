// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Per-model road setup on top of the unmodified, pinned classic solver.
// Both physics hosts call this same factory, including authority hand-offs.
import { VEHICLE_HANDLING, VEHICLE_PHYSICS_STEP } from './driving-classic/vehicle-dynamics.mjs';
import { applyBuild, spool } from './garage-tuning.js';
import { sedanModel } from './vehicle-specs.js';
import { wheelResistance } from './vehicle-surface.js';
import { powerAfter } from './vehicle-power.js';

function tune(base, acceleration, maxSpeed, steerRate, response, spring, braking = 0, grip = 0) {
  const stock = VEHICLE_HANDLING[base];
  return Object.freeze({ ...stock, acceleration, maxSpeed, steerRate, response, spring, braking, grip });
}
// Engine force per kg, start of power fade (m/s), steering slew (rad/s),
// partial-lock response, suspension stiffness, extra service brake (m/s²) and lateral tire reserve.
// The 300ZX is a front-engine GT with more progressive turn-in than the other two coupes.
const setup = Object.freeze({
  sedan: tune('sedan', 5.5, 34, 1.8, 0, 38),
  apex: tune('sedan', 6.25, 52, 2.84, 0.29, 55, 1.85, 0.29),
  veloce: tune('sedan', 6.5, 56, 2.58, 0.21, 51, 1.6, 0.23),
  z32: tune('sedan', 5.91, 42, 2.32, 0.172, 47, 1.28, 0.198),
  nsx: tune('sedan', 6.08, 47, 2.61, 0.215, 50, 1.51, 0.24),
  gtr: tune('sedan', 6.91, 55, 2.47, 0.187, 56, 1.92, 0.33),
  f40: tune('sedan', 6.62, 57, 2.77, 0.235, 54, 1.62, 0.22),
  gt3: tune('sedan', 6.54, 54, 2.96, 0.316, 57, 2.08, 0.35),
  f8: tune('sedan', 7.02, 59, 2.71, 0.254, 55, 1.99, 0.30),
  p930: tune('sedan', 5.94, 44, 2.54, 0.154, 45, 1.18, 0.158),
  rx7: tune('sedan', 5.95, 45, 2.72, 0.228, 48, 1.38, 0.21),
  compact: tune('car', 5.04, 32, 2.2, 0.105, 37),
  suv: tune('suv', 4.8, 30, 1.54, -0.06, 39),
  // The existing power reserve drives the front tires on the 4x4s. A
  // softer expedition spring articulates farther than the touring setup.
  ridgeback: Object.freeze({
    ...tune('suv', 5.17, 27.5, 2.03, 0.058, 29, 0.68, 0.065),
    transfer: Object.freeze({ travel: 0.25, loose: 0.45, bite: 0.62, low: 1.32 }),
  }),
  monarch: Object.freeze({
    ...tune('suv', 5.54, 32.3, 1.78, 0.018, 34, 1.15, 0.117),
    transfer: Object.freeze({ travel: 0.22, loose: 0.61, bite: 0.48, low: 1.13 }),
  }),
  cybertruck: Object.freeze({
    ...tune('suv', 6.4, 32, 1.88, 0.05, 37, 1.25, 0.122),
    transfer: Object.freeze({ travel: 0.23, loose: 0.52, bite: 0.55, low: 1.2 }),
  }),
  pickup: tune('suv', 4.46, 29, 1.38, -0.09, 36),
  van: tune('van', 4.2, 28, 1.34, -0.085, 40),
  taxi: tune('taxi', 5.0, 32, 1.72, -0.025, 37),
  bus: tune('bus', 2.7, 24, 1.06, -0.14, 35),
});
export function roadHandling(rig, id, build) {
  return applyBuild(setup[rig.type === 'sedan' ? sedanModel(id) : rig.kind] || setup.compact, build);
}
// During a rolling update an older host still validates the coupes
// against its 46.5 m/s sedan envelope. Keep the improved rack, traction
// and brakes, but don't send it speeds it would have to roll back.
const transition = Object.freeze({
  apex: Object.freeze({ ...setup.apex, maxSpeed: 42 }),
  veloce: Object.freeze({ ...setup.veloce, maxSpeed: 44 }),
});
// Responsive, large, quick-spool and endurance units. Belt drive and
// electrically assisted twins make immediate boost.
const turbos = { 1: [3.8, 0.092], 2: [1.86, 0.155], 4: [5.3, 0.067], 5: [2.68, 0.133] };
export function addRoadVehicle(dynamics, id, rig, position, rotationY, velocity, legacyHost = false, build) {
  const handling = roadHandling(rig, id, build);
  const v = dynamics.add(String(id), {
    type: rig.type,
    mass: handling.mass,
    position,
    rotationY,
    velocity,
    halfLength: rig.halfLength,
    halfWidth: rig.halfWidth,
    wheelRadius: rig.wheelRadius,
    wheels: rig.wheels,
    hullVertices: new Float32Array(rig.hull),
  });
  v.handling = legacyHost && rig.type === 'sedan' ? transition[sedanModel(id)] || handling : handling;
  const spoolCurve = turbos[handling.induction];
  if (spoolCurve) {
    const [rate, lag] = spoolCurve;
    v.boost = { peak: handling.acceleration, load: 0, rate, lag };
  }
  if (velocity) v.speed = velocity.x * Math.cos(rotationY) - velocity.z * Math.sin(rotationY);
  const c = v.controller,
    front = Math.max(...v.wheels.map((w) => w.x)),
    rear = -Math.min(...v.wheels.map((w) => w.x));
  const spring = handling.spring,
    damping = Math.sqrt(spring / 38);
  // Parked hubs are 18 cm below the body origin; the ray mounts sit 12 cm
  // below it. The *loaded* spring must therefore measure 6 cm, not the
  // reference rig's 18.45 cm. Allow sag in proportion to axle load, plus
  // the damper load. The 60 Hz solver's eight substeps leave a measured
  // 0.07146 m/s downward velocity at the end of a stationary step.
  const endSpeed = 0.07146;
  const loaded = rig.rootLift - rig.wheelRadius - 0.12;
  v.wheelState = v.wheels.map(({ x }, i) => {
    const load = (x > 0 ? rear : front) / (2 * (front + rear));
    const sag = (9.81 * load - endSpeed * 4.8 * damping) / spring;
    if (handling.transfer) c.setWheelMaxSuspensionTravel(i, handling.transfer.travel);
    c.setWheelSuspensionStiffness(i, spring);
    c.setWheelSuspensionCompression(i, 4.8 * damping);
    c.setWheelSuspensionRelaxation(i, 5.6 * damping);
    c.setWheelSuspensionRestLength(i, loaded + sag);
    return { spin: 0, contact: true, suspensionLength: loaded };
  });
  return v;
}

// The reference controller has one 1.8 rad/s rack for every chassis.
// Supply its normalized demand for this fixed step instead. Ease off
// lock progressively above city speeds; preserve full lock for parking.
function rack(v, dt) {
  const { steerRate, response } = v.handling,
    speed = Math.abs(v.speed);
  const x = v.controls.steer;
  const lock = 0.52 / (1 + speed / 13);
  const gain = 1 + response * (1 - x * x);
  const fast = Math.max(0, (speed - 15) / 20);
  const target = (lock * x * gain) / (1 + fast * fast * 1.15);
  const travel = steerRate * dt;
  v.steering += Math.max(-travel, Math.min(travel, target - v.steering));
  v.controls.steer = Math.max(-1, Math.min(1, v.steering / lock));
  v.requestedSteer = x;
}

// Adjust the solver's actual impulse, not yaw. Extra sports grip and
// braking fade out on loose ground. A handbrake or burnout keeps its own slip.
function tireGrip(v, dt) {
  if (v.burnout || v.controls.handbrake) return;
  const c = v.controller,
    speed = Math.abs(v.speed);
  const reserve = v.handling.grip * Math.min(1, speed / 4, Math.max(0.12, (44 - speed) / 22));
  for (let i = 0; i < 4; i++) {
    const grip = v.contacts?.[i]?.grip ?? v.contacts?.[i]?.value.grip ?? 1;
    if ((!v.handling.grip && !v.handling.braking && grip === 1) || !c.wheelIsInContact(i)) continue;
    const n = c.wheelContactNormal(i),
      p = c.wheelContactPoint(i);
    if (!n || !p || n.y < 0.7) continue;
    const angle = v.yaw + (v.wheels[i].x > 0 ? v.steering : 0);
    const side = c.wheelSideImpulse(i) * (grip === 1 ? reserve : grip - 1);
    const stop = speed > 0.5 ? (-Math.sign(v.speed) * v.mass * grip * v.handling.braking * v.braking * dt) / 4 : 0;
    const x = Math.sin(angle) * side + Math.cos(v.yaw) * stop;
    const z = Math.cos(angle) * side - Math.sin(v.yaw) * stop;
    const normal = x * n.x + z * n.z;
    if (x || z) v.body.applyImpulseAtPoint({ x: x - normal * n.x, y: -normal * n.y, z: z - normal * n.z }, p, true);
  }
}

// Keep the yaw, contact impulses, handbrake, reverse and skid solver
// together. The server can reuse one controls object across several steps.
export function beforeRoadStep(dynamics, dt, surfaces) {
  for (const v of dynamics.vehicles.values()) {
    v.lastHeight = v.position.y;
    spool(v, dt);
    rack(v, dt);
  }
  dynamics.beforeStep(dt);
  for (const v of dynamics.vehicles.values()) {
    v.controls.steer = v.requestedSteer;
    // Rapier's ray controller accumulates impulses even when the body
    // sleeps. Don't let a parked car launch on its first throttle input.
    if (v.body.isSleeping()) v.body.sleep();
    else {
      if (
        surfaces &&
        (Math.abs(v.speed) > 0.02 || v.burnout || Math.abs(v.controls.throttle) > 0.01 || Math.abs(v.body.angvel().y) > 0.1)
      )
        wheelResistance(v, surfaces, dt);
      tireGrip(v, dt);
    }
  }
  powerAfter(dynamics, dt);
}

// A loaded spring cancels gravity over the step, not at the last substep.
// At rest its residual velocity would be extrapolated by remote viewers.
// At near-equilibrium report actual travel over the step. Keep the solver's
// instantaneous velocity during jumps, impacts and suspension travel.
export function roadVerticalSpeed(v, vy) {
  const rise = v.position.y - v.lastHeight;
  return Math.abs(vy) < 0.1 && Math.abs(rise) < 0.001 && v.wheelState.every((w) => w.contact) ? rise / VEHICLE_PHYSICS_STEP : vy;
}
