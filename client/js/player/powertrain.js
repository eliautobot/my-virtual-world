// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The automatic driver sits BEFORE either physics host. It can only ease
// the pedal, never exceed the player's input or the car's approved tune.
// Road speed, not audio time, drive the gearbox. Speeds are m/s at full-load
// upshift; fitted to the usable road speeds of the game, not brochure maxima.
import { VEHICLE_KINDS, sedanModel, utilityModel } from '../../../shared/vehicle-specs.js';
import { serviceOf } from '../../../shared/robotaxi.js';
import { changes } from '../../../shared/garage-tuning.js';

function motor(family, idle, redline, inertia, shift, speeds, turbo = 0) {
  return { family, idle, redline, inertia, shift, speeds, turbo, ev: family === 'electric' };
}
export const motors = {
  compact: motor('four', 860, 6800, 0.135, 0.44, [11.7, 18.8, 24.7, 29.3, 33]),
  sedan: motor('six', 730, 6400, 0.16, 0.39, [12.9, 20.1, 25.7, 30.6, 35]),
  taxi: motor('four', 755, 6000, 0.19, 0.46, [11.8, 19.9, 26.6, 33]),
  z32: motor('six', 780, 7000, 0.138, 0.415, [15.7, 24.6, 31.6, 37.8, 43], 1),
  apex: motor('cross', 840, 7600, 0.115, 0.32, [16.4, 25.1, 33.2, 40.1, 45.6, 51]),
  veloce: motor('ten', 900, 8600, 0.09, 0.265, [17.4, 26.2, 33.9, 40.3, 45.3, 49.4, 54]),
  suv: motor('six', 710, 6100, 0.2, 0.45, [11.2, 17.6, 23.2, 27.5, 31.5]),
  pickup: motor('cross', 660, 5700, 0.23, 0.485, [10.7, 17.2, 22.5, 26.6, 30]),
  ridgeback: motor('diesel', 760, 4700, 0.215, 0.47, [10.4, 16.7, 21.4, 25.2, 29], 1),
  monarch: motor('cross', 690, 6250, 0.175, 0.36, [12, 18.3, 23, 26.8, 30, 34], 1),
  van: motor('diesel', 800, 4500, 0.245, 0.5, [10.2, 16.2, 21.3, 25.6, 29], 1),
  bus: motor('heavy', 580, 2600, 0.31, 0.54, [7.6, 12.5, 16.8, 20.4, 24], 1),
  nsx: motor('six', 850, 7800, 0.105, 0.39, [16.6, 25.2, 31.8, 37.5, 42, 46]),
  gtr: motor('six', 810, 7000, 0.12, 0.275, [16.3, 25.7, 34.5, 42.3, 48.1, 54], 1),
  f40: motor('flat8', 1060, 7800, 0.122, 0.43, [18.3, 29.5, 39.3, 48, 55], 2),
  gt3: motor('boxer', 910, 9000, 0.082, 0.25, [18.2, 26.8, 33.7, 39.5, 44.1, 48, 53]),
  f8: motor('flat8', 940, 8000, 0.087, 0.24, [18.5, 27.9, 35.9, 42.1, 47.2, 51.9, 57], 1),
  p930: motor('boxer', 950, 6800, 0.18, 0.495, [17.8, 27.9, 37.6, 45], 2),
  rx7: motor('rotor', 870, 8000, 0.088, 0.385, [15.9, 25.2, 32.6, 40, 45], 1),
  cybertruck: motor('electric', 0, 17000, 0.06, 0, [35]),
  cybercab: motor('electric', 0, 12500, 0.07, 0, [22]),
  robovan: motor('electric', 0, 10500, 0.09, 0, [20]),
};
export function driveModel(c, record) {
  return (
    serviceOf(c)?.n ||
    record?.model ||
    (c.k === 0 ? sedanModel(c.id) : c.k === 2 ? utilityModel(c.id).n : VEHICLE_KINDS[c.k]?.n || 'sedan')
  );
}

const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const chase = (a, b, dt, tau) => a + (b - a) * (1 - Math.exp(-dt / tau));

export function createDrive(model, build = {}) {
  const m = motors[model] || motors.sedan;
  const box = build.gearbox || 0,
    tune = build.map || 0,
    engine = build.engine || 0;
  const final = [1, 0.94, 1.07][build.bias] || 1;
  // Match the longer usable speed range of higher-power builds without
  // erasing final drive. Close ratios narrow the early drops.
  const power =
    changes({ bias: 0, map: 0, light: 0, brakes: 0, diff: 0, tires: 0, handling: 0, suspension: 0, ...build })
      .speed /
      final -
    1;
  const speeds = m.speeds.map((speed, i) => {
    const span = i / (m.speeds.length - 1 || 1);
    return speed * final * (1 + box * 0.032 * (1 - span) + power * (0.38 + 0.72 * span));
  });
  return {
    model,
    build,
    m,
    speeds,
    limit: m.redline * (m.ev ? 1 : 1 + 0.012 * tune + 0.007 * engine),
    response: m.inertia / (1 + 0.16 * tune + 0.09 * engine),
    duration: m.ev ? 0 : Math.max(0.22, m.shift * [1, 0.86, 0.7][box]),
    gear: 1,
    rpm: m.idle,
    load: 0,
    pedal: 0,
    hold: 0,
    shift: 0,
    direction: 0,
    changes: 0,
    cut: 0,
    demand: 1,
    previous: null,
    acceleration: 0,
    phase: 0,
    limiting: false,
  };
}

function rollingGear(speeds, v) {
  let gear = 1;
  while (gear < speeds.length && v > speeds[gear - 1]) gear++;
  return gear;
}

// Fallback for a nearby, unoccupied cockpit. No timer or sound dependency.
export function cruiseRev(model, speed) {
  const m = motors[model] || motors.z32,
    v = Math.abs(speed);
  return Math.max(m.idle / m.redline, Math.min(1, (0.96 * v) / m.speeds[rollingGear(m.speeds, v) - 1]));
}

// No pedal on the wire for a spectator. Estimate sustained load instead of
// treating frame jitter as a series of throttle stabs.
export function advanceDrive(d, speed, input, seconds) {
  const v = Math.abs(speed),
    dt = Math.min(0.15, Math.max(0, seconds));
  const { m, speeds } = d,
    reverse = speed < -0.35;
  const reset = d.previous === null || Math.abs(v - d.previous) > 6 || seconds > 0.55;
  d.acceleration = reset
    ? 0
    : chase(d.acceleration, Math.min(16, Math.max(-16, (v - d.previous) / Math.max(dt, 0.001))), dt, 0.15);
  d.previous = v;
  const brake = (input?.brake || 0) > 0.1;
  const held = v < 2 && (brake || input?.handbrake) && input?.throttle > 0.05;
  const pedal = input
    ? brake && !held
      ? 0
      : clamp((input.throttle || 0) * (reverse ? -1 : 1))
    : clamp(Math.min(0.38, v * 0.08) + 0.19 * d.acceleration);
  d.pedal = pedal;
  d.cut = 0;
  d.demand = 1;
  if (m.ev) {
    d.rpm = clamp(v / speeds[0]) * d.limit;
    d.load = chase(d.load, pedal, dt, d.response);
    return d;
  }
  d.hold = Math.max(0, d.hold - dt);
  if (reset || reverse || v < 0.7 || (d.gear > 1 && v < speeds[0] * 0.31)) {
    d.gear = reverse ? 1 : rollingGear(speeds, v);
    d.shift = d.direction = 0;
    d.hold = reset && v > 3 ? 0.55 : 0;
  } else if (d.hold <= 0 && !d.shift && !held) {
    const top = speeds[d.gear - 1],
      previous = speeds[d.gear - 2];
    // An observer does not know when the driver comes off the pedal.
    // Do not move the shift point down past the car as acceleration tails
    // off, or upshift on the very first frame of a braking manoeuvre.
    const up = input ? top * (0.73 + 0.27 * pedal) : top;
    const pulling = input ? pedal > 0.12 : d.acceleration > 0.18;
    // Hold the gear on lift; allow a passing kickdown only if
    // there is rev headroom in the lower gear. Downshift on braking too.
    const down = previous * (0.51 + 0.205 * pedal + (brake ? 0.1 : 0));
    const higher = d.gear < speeds.length && v >= up && !brake && (pulling || v > top * 1.06);
    const lower = d.gear > 1 && v < down;
    if (higher || lower) {
      d.direction = higher ? 1 : -1;
      d.gear += d.direction;
      d.from = d.rpm;
      d.changes++;
      d.shift = d.duration;
      d.hold = higher ? Math.max(0.84, 2.15 * d.duration) : d.duration + 0.16;
    }
  }
  const wheel = (0.96 * v) / (reverse ? 11 : speeds[d.gear - 1]);
  const slip = d.gear === 1 ? m.idle / d.limit + 0.23 * pedal : 0;
  const target = Math.max(m.idle / d.limit, held ? 0.17 + 0.87 * pedal : Math.max(wheel, slip));
  d.limiting = target >= 1 && pedal > 0.8;
  d.phase = (d.phase + dt * 10) % 1;
  const cap = d.limiting && d.phase < 0.43 ? 0.969 : 1;
  const rpm = Math.min(target, cap) * d.limit;
  let blip = 0;
  if (d.shift > 0) {
    d.shift = Math.max(0, d.shift - dt);
    const t = 1 - d.shift / d.duration;
    d.cut = ease(t / 0.2) * ease((1 - t) / 0.41);
    if (d.direction < 0) blip = Math.sin(t * Math.PI) ** 2;
    d.rpm = d.from + (rpm - d.from) * ease((t - 0.06) / 0.82) + blip * 0.092 * d.limit;
  } else {
    d.rpm = reset && v > 3 ? rpm : chase(d.rpm, rpm, dt, d.response * (rpm > d.rpm ? 0.62 : 1.25));
  }
  d.rpm = Math.min(d.rpm, d.limit);
  const load = d.limiting && cap < 1 ? 0.08 : Math.max(0.68 * blip, pedal * (1 - 0.98 * d.cut));
  d.load = chase(d.load, load, dt, d.cut > 0.1 ? 0.022 : d.response * 0.54);
  // Progressive take-up, torque band, lift and catch. Do not weaken the
  // brakes, reverse, hill hold, wheelspin controls or electric launch.
  if (!held && !reverse && pedal && !input?.handbrake) {
    const takeup = (1 - ease(v / 7)) * (0.17 - 0.025 * (d.build.map || 0));
    const band = 0.065 * (1 - ease((d.rpm / d.limit - 0.25) / 0.36));
    d.demand = (1 - takeup - band) * (1 - d.cut * (d.direction > 0 ? 0.78 : 0.47));
  }
  return d;
}

export function wheelDemand(d, input) {
  if (!d || !input || input.throttle <= 0 || input.brake || input.handbrake || d.demand >= 1) return input;
  // Quantise the reduction for the server-input fallback, not the pedal.
  return { ...input, throttle: (input.throttle * Math.round(64 * d.demand)) / 64 };
}
