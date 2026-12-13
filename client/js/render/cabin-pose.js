// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Pose in the model's own rig space. The original clip supplies finger curl,
// passenger movement and foot angles. Targets are in the actual car's metres.
import * as THREE from 'three';
import { halfValues, pivot } from '../../../shared/crowd-tuning.js';
import { arm, frame, mixFrame, pin } from '../../../shared/gesture-motion.js';
import { add, sub, scale, len, nrm, dot, app, rotv, aim, rotAbout, mul, inv } from '../../../shared/motion-math.js';
import { T } from './charClips.js';
import { seatScale } from './seat-fit.js';

const X = [1, 0, 0], Y = [0, 1, 0], O = [0, 0, 0], PALM = [0, .023, .018];
const STRIDE = 65 * 12, rigs = new WeakMap();
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => add(a, scale(sub(b, a), k));
const rim = w => w.r === .172 ? .168 : w.r - .014;
// All procedural poses use these same measured joints. A working arm
// doesn't require a vehicle clip (some character packs omit the latter).
const skeletons = new WeakMap();
export function poseRig(d) {
  if (skeletons.has(d)) return skeletons.get(d);
  skeletons.set(d, null);
  const { names, bones, anim } = d.man, data = d.tex?.image.data;
  if (bones !== 65 || !data || !anim?.frames || ![d.grips?.L, d.grips?.R].every(g => g?.length === 12) ||
      ![ [1, 'LeftUpLeg'], [8, 'RightFoot'], [17, 'LeftHand'], [39, 'Head'], [44, 'RightHand'] ].every(([i, n]) => names?.[i]?.split(':').pop() === n)) return null;
  // Original packs include rest pivots. Recover only the moving chains
  // for older ready-made characters, once per loaded animation texture.
  const J = d.anim?.bindPoints?.slice() || [];
  for (const j of [1, 2, 3, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 38, 39, 41, 42, 43, 44]) {
    const parent = j === 6 || j === 11 ? 0 : [14, 38, 41].includes(j) ? 13 : j - 1;
    if (!J[j]) J[j] = pivot(data, anim.frames, bones, j, parent);
    if (!Number.isFinite(len(J[j])) || len(J[j]) > 3) return null;
  }
  const span = j => len(sub(J[j], J[j + 1])) + len(sub(J[j + 1], J[j + 2]));
  const r = { J, d, reach: Math.min(span(15), span(42)) };
  skeletons.set(d, r);
  return r;
}

function rig(d) {
  if (rigs.has(d)) return rigs.get(d);
  rigs.set(d, null);
  const base = poseRig(d);
  if (!base || ![T.car_drive, T.car_ride, T.wait_02].every(c => Math.abs(d.len[c]) > 1)) return null;
  const r = { ...base };
  // The baked driver leans toward an imaginary wheel. Measure the actual
  // lumbar-to-neck line once per rig, not at each steering angle.
  const n = Math.abs(d.len[T.car_drive]), mid = sample(r, T.car_drive, Math.floor(n / 2) / n);
  r.low = mid.at(11);
  r.neck = mid.at(38);
  r.head = mid.at(39);
  // Both ends of the steering arc, with the same wrist and collarbone
  // allowance as the hand solver. Only the vehicle dimensions vary later.
  r.locks = [];
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1, j = s === 1 ? 14 : 41;
    const hand = arm(mid, side, d.grips[side]);
    const shoulder = app(rotAbout(Y, -s * .50, mid.at(j)), hand.S);
    for (const a of [.36 - 1.05, .36 + 1.05]) {
      const x = s * Math.cos(a), y = Math.sin(a);
      const offset = rotv(frame([-.13 * s, .16, 1], [-x, -y, .06]), sub(hand.wrist, PALM));
      r.locks.push({ shoulder, x, y, offset, reach: (hand.span - .009) ** 2 });
    }
  }
  rigs.set(d, r);
  return r;
}

// First use the cushion's give and a relaxed lower back. Only the remaining
// hard limits (headliner, door and the seat ahead) may scale the person
// down. The steering wheel and pedals are independent contact targets.
export function cabinFit(seat, driver, f, out = {}) {
  const r = f?.model && rig(f.model);
  if (!r) return null;
  const { H, B, m } = f, roof = seat.lining - .026, available = roof - seat.top;
  const h = (m.top - m.contact) * H;
  // Don't let a broad build extend the rear knees through the front seat.
  const bench = seat.row ? (seat.kneeStop - seat.back - .02) / ((m.knee[1] - m.backLo[1]) * H * B) : 1;
  const limit = Math.min(1, bench, (available + .131) / h, seat.wallIn / (m.half * H * B));
  const k = 1 - (seatScale(limit) >> 3) / 300, sy = H * k, sz = sy * B;
  // In a tall cab the roof alone leaves taller drivers sitting high above
  // the wheel. Lower the adjustable seat rather than leaning over the rim.
  const lower = driver && seat.wheel ? Math.max(0, H - 1) * .4 : 0;
  const sink = clamp(h * k - available, Math.min(.084, .027 + lower), .084);
  let settle = Math.max(0, h * k - available - sink) / sy;
  const y = seat.top - sink - m.contact * sy;
  // Follow the backrest with the spine, not the pelvis. Pin the lower
  // body to the cushion and allow a modest amount of forward head carriage.
  const recline = driver && seat.wheel ? clamp(
    Math.atan2(r.neck[2] - r.low[2], r.neck[1] - r.low[1] - settle * 2 / 3) -
    Math.atan((seat.tilt + .07) / B), .095, .222) : 0;
  const cr = Math.cos(recline), sr = Math.sin(recline);
  if (recline) {
    // Straightening a stooped back can lift the crown. The head itself
    // stays level, so its pivot tells us how much extra space is needed.
    const rise = (r.head[1] - r.low[1] - settle * 2 / 3) * (cr - 1) + (r.head[2] - r.low[2]) * sr;
    const room = (seat.lining - .018 - y) / sy - (m.top - settle);
    settle += Math.max(0, rise - room) * 3 / (1 + 2 * cr);
  }
  let z = -Infinity;
  for (const [height, depth] of [m.backLo, m.backHi]) {
    let h = height, d = depth;
    if (recline && height > r.low[1]) {
      const a = height - r.low[1] - settle * 2 / 3, b = depth - r.low[2];
      h = r.low[1] - settle / 3 + a * cr + b * sr;
      d = r.low[2] - a * sr + b * cr;
    }
    const back = seat.back + (y + h * sy - seat.top - .12) * seat.tilt;
    z = Math.max(z, back + .012 - d * sz);
  }
  // Fore/aft seat adjustment for short arms, relative to the hip, not to
  // the disconnected baked wheel. Keep the pelvis over its own cushion.
  if (driver && seat.wheel) {
    const reach = clamp((r.reach + .02) * sz, .32, .52);
    z = Math.max(z, seat.wheel.z - reach - m.hip[1] * sz);
    // Set the seat once for the full steering arc. A shorter arm must
    // not pull the torso forward and back as the steering wheel turns.
    const w = seat.wheel, radius = rim(w);
    for (const { shoulder: q, x, y: up, offset, reach: span2 } of r.locks) {
      const a = q[1] - r.low[1] - settle * 2 / 3, b = q[2] - r.low[2];
      const h = r.low[1] - settle / 3 + a * cr + b * sr, d = r.low[2] - a * sr + b * cr;
      const dx = (w.x + radius * x - seat.x) / sz + offset[0] - q[0];
      const dy = (w.y + radius * up - y) / sy + offset[1] - h;
      const forward = Math.sqrt(Math.max(0, span2 - dx * dx - dy * dy));
      z = Math.max(z, w.z - (forward + d - offset[2]) * sz);
    }
  }
  return Object.assign(out, { x: seat.x, y, z, k, H, B, m, posture: 'car', r, settle, recline, lift: f.lift || 0, sy, sz });
}

export function sample(r, clip, phase) {
  const { d, J } = r, data = d.tex.image.data, half = halfValues();
  const n = Math.abs(d.len[clip]), f = phase * n, a = Math.floor(f), u = f - a;
  const start = (d.off[clip] + a % n) * STRIDE, next = (d.off[clip] + (a + 1) % n) * STRIDE;
  const M = new Array(65);
  for (let j = 0; j < 65; j++) {
    const m = M[j] = new Array(12);
    for (let i = 0, b = j * 12; i < 12; i++, b++) {
      const v = half[data[start + b]];
      m[i] = u ? v + (half[data[next + b]] - v) * u : v;
    }
  }
  return {
    J, M, read: j => M[j], put: (j, m) => { M[j] = m; }, at: j => app(M[j], J[j]),
    turn(first, last, R) { for (let j = first; j <= last; j++) M[j] = mul(R, M[j]); },
  };
}

// Two rigid links with the bend pole ahead of the thigh. Preserve the shoe
// orientation and toe bones; never stretch the shin to reach a distant pedal.
export function step(p, j, target, pole, shoe) {
  const h = p.at(j), k = p.at(j + 1), foot = p.at(j + 2);
  const a = len(sub(k, h)), b = len(sub(foot, k)), v = sub(target, h);
  const d = clamp(len(v), Math.abs(a - b) + .004, a + b - .006), dir = nrm(v);
  const u = (a * a - b * b + d * d) / (2 * d);
  const bend = nrm(sub(pole, scale(dir, dot(dir, pole))));
  const knee = add(h, add(scale(dir, u), scale(bend, Math.sqrt(Math.max(0, a * a - u * u)))));
  const ankle = add(h, scale(dir, d));
  p.put(j, mul(aim(sub(k, h), sub(knee, h), h), p.read(j)));
  p.put(j + 1, pin(mul(aim(sub(foot, k), sub(ankle, knee), O), p.read(j + 1)), p.J[j + 1], knee));
  p.turn(j + 2, j + 4, mul(pin(shoe, p.J[j + 2], ankle), inv(p.read(j + 2))));
}

function seated(p, seat, fit, turn, driving) {
  const { sy, sz, m, settle, r } = fit;
  // Base calibration is for standing on the ground. It must not lift
  // the pelvis off the seat, the shoes off the floor or hair into the roof.
  if (fit.lift) for (const m of p.M) m[7] -= fit.lift;
  // Distribute the drop below the ribs, not across the shoulders or neck.
  for (let j = 11; j <= 64; j++) p.M[j][7] -= settle * Math.min(1, (j - 10) / 3);
  for (const sign of [1, -1]) {
    const j = sign > 0 ? 1 : 6, foot = p.at(j + 2);
    const stop = (seat.toeStop - fit.z - .025) / sz;
    const z = Math.min(foot[2], stop - (m.toe - foot[2])) - (driving && sign < 0 ? 0 : .038);
    const y = (seat.floor + .008 - fit.y) / sy + foot[1] - m.sole;
    step(p, j, [sign * .13, y, z], [sign * .085, .86, 1], p.read(j + 2).slice());
  }
  if (!driving) return;
  // Recline before solving for the gripping hands. Counter-rotate the head
  // so the driver looks down the road, rather than at the headliner.
  p.turn(11, 64, rotAbout(X, -fit.recline, p.at(11)));
  p.turn(39, 40, rotAbout(X, fit.recline, p.at(39)));
  // Follow the real steering wheel, not the clip's assumed hub. Keep a
  // soft elbow, with the upper hand following the turn across the rim.
  // The flat-bottom wheel's 172 mm dimension is the centreline;
  // other cars specify the outer edge of their leather grip.
  const w = seat.wheel, radius = rim(w), steer = clamp(turn, -1.05, 1.05);
  p.turn(38, 40, rotAbout(Y, -.16 * steer, p.at(38)));
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1, a = .36 + s * steer, j = s === 1 ? 14 : 41;
    const x = s * Math.cos(a), y = Math.sin(a);
    const target = [(w.x + radius * x - fit.x) / sz, (w.y + radius * y - fit.y) / sy, (w.z - fit.z) / sz];
    const g = r.d.grips[side], R = frame([-.13 * s, .16, 1], [-x, -y, .06]);
    let hand = arm(p, side, g);
    // Protract the collarbone on a long reach before straightening the elbow.
    const wrist = add(target, rotv(R, sub(hand.wrist, PALM)));
    const stretch = len(sub(wrist, hand.S)) - hand.span + .028;
    if (stretch > 0) {
      p.turn(j, j + 23, rotAbout(Y, -s * Math.min(.54, stretch * 10), p.at(j)));
      hand = arm(p, side, g);
    }
    hand.reach(target, PALM, R, .65, [s * .3, -1, -.3]);
  }
}

const smooth = t => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const shift = v => [1, 0, 0, v[0], 0, 1, 0, v[1], 0, 0, 1, v[2]];

// Build an articulated transition, not a crossfade between two skinning
// matrices. Interpolate rotations along the short arc; reattach each limb
// at its parent's moving pivot. The two feet have separate world targets.
function board(end, seat, fit, q) {
  const { t, bend, tuck, yaw, open, edge, hinge, at } = q;
  const { r, H, B, sy, sz } = fit, side = seat.side;
  const start = sample(r, T.wait_02, 0), p = sample(r, T.wait_02, 0), J = p.J;
  const ry = rotAbout(Y, yaw, O), undo = inv(ry);
  const h = H * (1 - (seatScale(1 + bend * (fit.k - 1)) >> 3) / 300);
  const toLocal = point => {
    const [x, y, z] = rotv(undo, sub(point, [q.x, q.y, q.z]));
    return [x / (h * B), y / h, z / (h * B)];
  };
  const root = mix(J[1], J[6], .5);
  p.M[0] = pin(mixFrame(start.M[0], end.M[0], bend).slice(), root,
    mix(app(start.M[0], root), app(end.M[0], root), bend));

  function joint(j, parent, u) {
    const delta = pose => sub(pose.at(j), app(pose.M[parent], J[j]));
    const here = add(app(p.M[parent], J[j]), mix(delta(start), delta(end), u));
    p.M[j] = pin(mixFrame(start.M[j], end.M[j], u).slice(), J[j], here);
  }
  for (let j = 11; j <= 13; j++) joint(j, j === 11 ? 0 : j - 1, bend);
  joint(38, 13, bend);
  joint(39, 38, bend);
  p.M[40] = mul(mul(p.M[39], inv(start.M[39])), start.M[40]);
  for (const s of [1, -1]) {
    const outside = s === side, j = s > 0 ? 14 : 41;
    const u = outside ? smooth((t - .43) / .322) : smooth((t - .252) / .284);
    for (let i = j; i <= j + 3; i++) joint(i, i === j ? 13 : i - 1, u);
    // Curl the fingers in the moving wrist's frame.
    const a = inv(start.M[j + 3]), b = inv(end.M[j + 3]);
    for (let i = j + 4; i <= j + 23; i++) {
      const A = mul(a, start.M[i]), B = mul(b, end.M[i]);
      p.M[i] = mul(p.M[j + 3], A.map((v, n) => v + (B[n] - v) * u));
    }

    // Keep the exact standing pose on the door/ground boundary.
    if (t <= .253) continue;
    const hip = s > 0 ? 1 : 6;
    const delta = sub(app(p.M[0], J[hip]), app(start.M[0], J[hip]));
    p.turn(hip, hip + 4, shift(delta));
    const foot = hip + 2, a0 = start.at(foot), a1 = end.at(foot);
    const lift = outside ? smooth((t - .505) / .259) : smooth((t - .315) / .272);
    const plant = add([q.x, q.y, q.z], rotv(ry, [a0[0] * H * B, a0[1] * H, a0[2] * H * B]));
    const ground = [side * (edge + (outside ? .385 : .237)), a0[1] * H, at.z + (outside ? -.069 : .094)];
    const onto = [fit.x + a1[0] * sz, fit.y + a1[1] * sy, fit.z + a1[2] * sz];
    const target = mix(mix(plant, ground, smooth((t - .253) / .145)), onto, lift);
    target[1] += Math.sin(Math.PI * lift) * (.206 + seat.floor * .33);
    // The leading knee turns forward before the pelvis does.
    const pole = mix(rotv(undo, [side * (outside ? .53 : .05), .43, 1]), [s * .085, .86, 1], lift);
    const shoe = mixFrame(start.M[foot], end.M[foot], lift).slice();
    step(p, hip, toLocal(target), pole, shoe);
    // Release the foot constraint into the exact seated orientation;
    // the leg may have twisted around its axis during the turn.
    const engage = smooth((t - .253) / .122);
    if (engage < 1) for (let i = hip; i <= hip + 4; i++) {
      p.M[i] = start.M[i].map((v, k) => v + (p.M[i][k] - v) * engage);
    }
    const settle = smooth((t - .767) / .14);
    if (settle) for (let i = hip; i <= hip + 4; i++) {
      p.M[i] = settle === 1 ? end.M[i] : p.M[i].map((v, n) => v + (end.M[i][n] - v) * settle);
    }
  }

  // Bend at the waist, lower the head under the header, then look up as
  // the second leg comes inside. Counter-rotate the neck to keep eyes level.
  const reach = smooth(t / .115) * (1 - smooth((t - .18) / .122));
  const duck = .58 * tuck + .245 * reach + .32 * q.lean;
  p.turn(11, 64, rotAbout([0, 0, 1], -side * .275 * q.lean, p.at(11)));
  p.turn(11, 64, rotAbout(X, duck, p.at(11)));
  p.turn(38, 40, rotAbout(X, -.51 * duck, p.at(38)));
  p.turn(38, 40, rotAbout(Y, -.42 * yaw * smooth(t / .292), p.at(38)));

  // The outside hand draws the latch, releases as the door swings out,
  // then reaches to the inside pull before joining the wheel or lap.
  const close = smooth((t - .335) / .224) * (1 - smooth((t - .845) / .15));
  const hold = reach + close;
  if (hold > 0) {
    const hand = side > 0 ? 'L' : 'R', g = arm(p, hand, r.d.grips[hand]);
    const angle = 1.18 * open, c = Math.cos(angle), sn = Math.sin(angle);
    const depth = close ? .342 : hinge - (seat.coupe ? -.575 : seat.back - .018);
    const offset = close ? -.15 : .039;
    const goal = toLocal([side * (edge + offset * c + depth * sn), seat.top + (close ? .2 : .414),
      hinge + offset * sn - depth * c]);
    const R = close ? frame([side * .42, -.17, 1], [-side, -.19, .22]) : frame(rotv(undo, [-side * .55, -.52, .62]), rotv(undo, [-side, .15, -.26]));
    const j = side > 0 ? 15 : 42, original = p.M.slice(j, j + 3);
    g.reach(goal, PALM, R, .77, [side * .4, -.8, -.22]);
    // Release the reach in joint space. Blending elbow poles through
    // a straight arm can flip the forearm when it returns to the lap.
    const grip = p.M[j + 2];
    for (let i = j; i <= j + 2; i++) {
      const pivot = i === j ? g.S : app(p.M[i - 1], J[i]);
      p.M[i] = pin(mixFrame(original[i - j], p.M[i], hold).slice(), J[i], pivot);
    }
    p.turn(j + 3, j + 22, mul(p.M[j + 2], inv(grip)));
  }
  return p;
}


// Back away from the door, transferring support from one shoe to the other.
// Interpolate ankle targets on the ground, not the root of a forward walk.
function stepAway(seat, fit, q) {
  const p = sample(fit.r, T.wait_02, 0), sy = fit.H, sz = sy * fit.B;
  const u = q.step, undo = rotAbout(Y, -q.yaw, O);
  for (const j of [1, 6]) {
    const s = j === 1 ? 1 : -1, foot = j + 2;
    const phase = smooth((u - (s === seat.side ? 0 : .4)) / .6);
    const ankle = p.at(foot);
    const planted = (point, angle) => add([point.x, point.y, point.z],
      rotv(rotAbout(Y, angle, O), [ankle[0] * sz, ankle[1] * sy, ankle[2] * sz]));
    const target = mix(planted(q.at, q.facing), planted(q.goal, q.end), phase);
    target[1] += .068 * Math.sin(phase * Math.PI);
    const [x, y, z] = rotv(undo, sub(target, [q.x, q.y, q.z]));
    const shoe = mul(rotAbout(Y, q.facing + (q.end - q.facing) * phase - q.yaw, O), p.M[foot]);
    const stance = p.M.slice(j, j + 5);
    step(p, j, [x / sz, y / sy, z / sz], [s * .15, 0, 1], shoe);
    const weight = smooth(u / .18) * smooth((1 - u) / .2);
    for (let i = j; i < j + 5; i++) p.M[i] = stance[i - j].map((v, k) => v + weight * (p.M[i][k] - v));
  }
  return p;
}

export function cabinPose(seat, fit, phase, turn, access) {
  if (access?.step != null) return stepAway(seat, fit, access);
  const driving = !!seat.wheel;
  const frames = Math.abs(fit.r.d.len[T.car_drive]);
  const p = sample(fit.r, driving ? T.car_drive : T.car_ride, driving ? Math.floor(frames / 2) / frames : phase);
  seated(p, seat, fit, turn, driving);
  if (access?.t != null && access.t < .996) return board(p, seat, fit, access);
  return p;
}

// All cars, interactions, outfits and detail levels share this small palette. One row
// per visible occupant, no extra meshes, skeletons or draw calls per rider.
export function writeCabin(rows, p) {
  let tex = rows.uniform.value;
  const n = rows.count++;
  if (!tex || n === tex.image.height) {
    const height = Math.max(8, n * 2), data = new Float32Array(height * STRIDE);
    if (tex) { data.set(tex.image.data); tex.dispose(); }
    rows.uniform.value = tex = new THREE.DataTexture(data, 65 * 3, height, THREE.RGBAFormat, THREE.FloatType);
  }
  for (let j = 0; j < 65; j++) tex.image.data.set(p.M[j], n * STRIDE + j * 12);
  if (!n || !tex.version) tex.needsUpdate = true;
  return -1 - n;
}
