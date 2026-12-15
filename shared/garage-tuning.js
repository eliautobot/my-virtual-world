// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Profiles for both simulation hosts. The same deltas drive the preview;
// no horsepower claims or arbitrary scores sent by the browser.
export function changes(b) {
  const n = b.induction || 0,
    ratio = [1, 0.94, 1.07][b.bias];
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
    [0, 0.105, 0.19, 0.148][n];
  return {
    force: (1 + power) / ratio,
    speed: (1 + power * 0.22) * ratio,
    brake: b.brakes * 1.43 + b.light * 0.19,
    grip: [0, 0.056, 0.109, 0.018][b.tires] + b.diff * 0.024 + (b.suspension === 3 ? 0 : b.suspension * 0.016),
    rack: 1 + b.handling * 0.132,
    spring: [1, 1.15, 1.34, 0.84][b.suspension],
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
    response: h.response + b.handling * 0.039,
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
