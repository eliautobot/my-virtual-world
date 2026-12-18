// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Profiles for both simulation hosts. The same deltas drive the preview;
// no horsepower claims or arbitrary scores sent by the browser.
// An option ID is not a level. Profiles are fractions of the original
// tuning units. Keep the old curves, and keep even the wildest combinations
// inside the original acceleration, RPM, steering and mass limits.
const units = {
  engine: [0, 1, 2, 0.72, 1.68, 1.33, 1.93],
  intake: [0, 1, 2, 0.54, 1.39, 1.62, 1.91],
  exhaust: [0, 1, 2, 3, 1.34, 2.45, 2.89],
  gearbox: [0, 1, 2, 0.51, 1.29, 1.76, 1.94],
  motor: [0, 1, 2, 0.69, 1.42, 1.89, 1.22],
  inverter: [0, 1, 2, 0.62, 1.58, 1.17, 1.93],
  battery: [0, 1, 2, 0.79, 1.48, 1.86, 1.21],
  map: [0, 1, 2, 0.58, 1.53, 1.27, 1.91],
  light: [0, 1, 2, 0.53, 1.18, 1.55, 1.86],
  brakes: [0, 1, 2, 0.76, 1.28, 1.56, 1.95],
  handling: [0, 1, 2, 0.58, 1.25, 1.56, 1.86],
  diff: [0, 1, 2, 0.75, 1.1, 1.58, 1.92],
};
export function stages(build) {
  const result = {};
  for (const key in units) result[key] = units[key][build[key] || 0];
  return result;
}
export const finalDrive = [1, 0.94, 1.07, 0.981, 0.958, 1.028, 1.052];
// Small, diminishing pad/rigidity bonus. Never double the whole brake kit
// or exceed the 3.4 m/s² upgrade scale. Existing tunes retain their value.
const clampAssist = [0, .09, .16, .24, .33, .40, .48];
export function changes(build) {
  const b = stages(build);
  const n = build.induction || 0,
    ratio = finalDrive[build.bias || 0];
  const power =
    (b.engine || 0) * 0.057 +
    (b.motor || 0) * 0.084 +
    (b.inverter || 0) * 0.051 +
    (b.intake || 0) * 0.022 +
    (b.exhaust || 0) * 0.016 +
    (b.gearbox || 0) * 0.026 +
    (b.battery || 0) * 0.041 +
    b.map * 0.039 +
    b.light * 0.035 +
    [0, 0.105, 0.19, 0.148, 0.092, 0.169, 0.176][n];
  return {
    force: (1 + power) / ratio,
    speed: (1 + power * 0.22) * ratio,
    brake: b.brakes * 1.43 + b.light * 0.19 + clampAssist[build.caliper || 0] * (1 - b.brakes * .36),
    grip: [0, 0.056, 0.109, 0.018, 0.043, 0.075, 0.097][build.tires || 0] + b.diff * 0.024 +
      [0, 0.016, 0.032, 0, 0.008, 0.021, 0.03][build.suspension || 0],
    rack: 1 + b.handling * 0.132,
    spring: [1, 1.15, 1.34, 0.84, 1.06, 1.21, 1.3][build.suspension || 0],
    weight: 1 - b.light * 0.055,
    ratio,
    induction: n,
  };
}
export function applyBuild(h, b) {
  if (!b) return h;
  const t = changes(b);
  return {
    ...h,
    mass: h.mass * t.weight,
    acceleration: h.acceleration * t.force,
    maxSpeed: h.maxSpeed * t.speed,
    steerRate: h.steerRate * t.rack,
    response: h.response + units.handling[b.handling || 0] * 0.039,
    spring: h.spring * t.spring,
    braking: h.braking + t.brake,
    grip: h.grip + t.grip,
    trail: b.tires === 3,
    induction: t.induction,
  };
}
// Boost follows load, not elapsed trip time. Mechanical boost is immediate.
export function spool(v, dt) {
  if (!v.boost) return;
  const hot = v.controls.throttle > 0.24 && !v.controls.brake;
  v.boost.load += ((hot ? 1 : 0) - v.boost.load) * Math.min(1, dt * (hot ? v.boost.rate : 7));
  v.handling.acceleration = v.boost.peak * (1 - v.boost.lag * (1 - v.boost.load));
}
