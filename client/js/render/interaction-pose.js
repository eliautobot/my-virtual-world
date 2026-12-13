// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Local to the renderer. A matched operation supplies poses for the *actual*
// user of that pad only. No extra characters, prop meshes or network clocks.
import { arm, frame, mixFrame, pin } from '../../../shared/gesture-motion.js';
import { I, aim, add, sub, len, app, rotv, rotAbout, mul, inv } from '../../../shared/motion-math.js';
import { T } from './charClips.js';
import { poseRig, sample, step, writeCabin } from './cabin-pose.js';
import { seatFix } from './seat-fix.js';
import { actionGesture } from './gesture-actions.js';

const X = [1, 0, 0], Y = [0, 1, 0], O = [0, 0, 0], PALM = [0, .018, .011];
const points = mode => mode === 'indicate' || mode === 'press' || mode === 'point';
const clamp = x => Math.min(1, Math.max(0, x));
function smooth(x) { x = clamp(x); return x * x * (3 - 2 * x); }

// Sit the pelvis backwards and bend both knees, solving back to the
// original ankles. Never sink the feet through the floor to reach a tray.
function crouch(p, amount) {
  if (!(amount > 0)) return;
  const depth = Math.min(.48, amount);
  for (const j of [1, 6]) {
    const ankle = p.at(j + 2), leg = p.M.slice(j, j + 5).map(m => m.slice());
    // Move the whole chain before measuring its two links. Translating
    // only the hip silently shortens the thigh and splits skirt seams.
    for (let i = j; i <= j + 4; i++) {
      p.M[i][7] -= depth; p.M[i][11] -= .34 * depth;
    }
    step(p, j, ankle, [j === 1 ? .18 : -.18, 0, 1], leg[2].slice());
    const k = smooth(depth / .05);
    if (k < 1) for (let i = j; i <= j + 4; i++) {
      p.M[i] = leg[i - j].map((v, n) => v + (p.M[i][n] - v) * k);
    }
  }
  for (let i = 0; i < 65; i++) if (!i || i >= 11) {
    p.M[i][7] -= depth; p.M[i][11] -= .34 * depth;
  }
}

// Calibrate to the character, not the nominal reach of a tall avatar.
// If an outstretched palm falls short, shift weight from the heels to the
// balls of the feet before solving either arm. The ankles stay planted.
function balance(p, q, reach, goal, enter) {
  let forward = 0;
  for (const side of ['L', 'R']) {
    const hand = q[side];
    if (!hand) continue;
    const [x, y, z] = sub(goal(hand), p.at(side === 'L' ? 15 : 42));
    if (z < .23) continue;
    const tip = points(hand[3]) || hand[3] === 'tap';
    const extra = Math.hypot(x, y, z) - reach - (tip ? .19 : .104);
    forward = Math.max(forward, extra * (hand[4] ?? 1));
  }
  if (forward < .001) return;
  const angle = Math.min(.106, forward * .85) * enter;
  const a = p.at(3), b = p.at(8);
  const rot = rotAbout(X, angle, [0, (a[1] + b[1]) * .5, (a[2] + b[2]) * .5]);
  p.turn(0, 0, rot);
  p.turn(11, 64, rot);
  for (const j of [1, 6]) {
    const ankle = p.at(j + 2);
    p.turn(j, j + 1, rot);
    // Allow each hip the small difference between staggered ankles;
    // re-anchor the thigh chain instead of pulling a heel off the ground.
    const delta = sub(ankle, app(p.M[j + 1], p.J[j + 2]));
    for (let k = j; k <= j + 1; k++) {
      p.M[k][3] += delta[0]; p.M[k][7] += delta[1]; p.M[k][11] += delta[2];
    }
  }
}

// Release in joint space, not along a straight line through the chest.
// Preserve the sample's finger curl and the shoulder/elbow/wrist lengths.
function blendArm(p, j, old, w) {
  const hand = p.M[j + 2];
  for (let i = j; i <= j + 2; i++) {
    const anchor = i === j ? p.at(i) : app(p.M[i - 1], p.J[i]);
    p.M[i] = pin(mixFrame(old[i - j], p.M[i], w).slice(), p.J[i], anchor);
  }
  p.turn(j + 3, j + 22, mul(p.M[j + 2], inv(hand)));
}

function place(p, side, grip, target, mode, w) {
  const s = side === 'L' ? 1 : -1, j = s === 1 ? 15 : 42, h = j + 2;
  const hold = mode === 'hold', rinse = mode === 'rinse', offer = mode === 'offer';
  const indicate = mode === 'indicate';
  const press = points(mode), touch = press || mode === 'tap';
  const high = rinse ? smooth((target[1] - p.at(38)[1] + .12) / .2) : 0;
  const along = indicate ? [s * .29, .08, 1] : rinse ? [-s * (1 - .52 * high), .42 + .58 * high, -.14] :
    [-s * (offer ? .36 : .15), press ? -.03 : offer ? .13 : hold ? -.16 : -.38, 1];
  const palm = indicate ? [-s, -.25, 0] : rinse ? [-s, -.3, -.73] : hold ? [-s, .06, .03] : [0, offer ? 1 : -1, .07];
  // Let the clavicle follow a long reach; don't lengthen the arm.
  const reach = len(sub(target, p.at(j)));
  const k = smooth((reach - .34) / .224) * w;
  if (k > 0) p.turn(j - 1, h + 20, rotAbout(Y, -s * .69 * k, p.at(j - 1)));
  const old = w < 1 ? p.M.slice(j, h + 1) : null;
  const a = arm(p, side, grip);
  // Bend the fingers around a handle, or fold the last three back while
  // pointing. Use the measured fingertip (when exported) for small buttons.
  if ((press || hold || mode === 'can') && p.J[h + 13]) {
    const axis = rotv(a.grip, X);
    for (let i = 1; i <= 13; i += 4) {
      const angle = press ? i === 1 ? -.32 : .76 : .375;
      p.turn(h + i, h + i + 3, rotAbout(axis, angle * w, p.at(h + i)));
    }
  }
  const tip = mode === 'tap' ? 8 : 4;
  const at = !touch ? PALM : p.J[h + tip] ? app(inv(a.grip), p.at(h + tip)) :
    [-s * (press ? .024 : .01), .113, press ? .006 : .031];
  const pole = rinse ? [s * 1.1, -.47, .47] : [s * .62, -1, -.4];
  a.reach(target, at, frame(along, palm), .71, pole);
  if (old) blendArm(p, j, old, w);
}

export function interactionPose(d, s, q, H, B, x, y, z, yaw, clip, phase) {
  const seated = s.e.t === 'piano', base = seated ? T.sit_work : q.speech ? clip : T.wait_02;
  if (!d?.man || !(Math.abs(d.len?.[base]) > 1)) return null;
  const rig = poseRig(d);
  if (!rig) return null;
  const { e, t } = s, enter = smooth(t / .265);
  const p = sample(rig, base, seated || q.speech ? ((phase % 1) + 1) % 1 : (t / 6.6667) % 1);
  // A remote presenter can still be settling on the pad. Ease onto the
  // mark as they turn; aiming from the incoming heading can fold the arm
  // back across the body. Only the drawn transform changes.
  if (q.align && s.yaw != null) {
    const k = q.align * enter, delta = s.yaw - yaw;
    x += (s.x - x) * k; z += (s.z - z) * k;
    yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * k;
  }
  const back = (q.back || 0) * enter, angle = yaw + (q.turn || 0) * enter;
  x -= back * Math.sin(yaw); z -= back * Math.cos(yaw);
  const size = H * B, [lift, ahead, seat] = seated ? seatFix(d.man) : [0, 0, 0];
  const co = Math.cos(e.yaw), si = Math.sin(e.yaw), c = Math.cos(angle), a = Math.sin(angle);
  const goal = ([ix, iy, iz]) => {
    const dx = e.x - x + ix * co + iz * si, dz = e.z - z - ix * si + iz * co;
    return [(dx * c - dz * a) / size, (iy + e.y - y - seat) / H + seat - lift, (dx * a + dz * c) / size - ahead];
  };
  const lean = (q.lean || 0) * enter, twist = (q.twist || 0) * enter;
  if (!seated && q.drop) {
    // Tall bodies need a deeper bend than short ones at the same drawer.
    const adjustment = (H - 1) * Math.min(.85, q.drop * 3);
    crouch(p, (q.drop + adjustment) * enter / H);
  }
  if (lean || twist) {
    const waist = p.at(11);
    p.turn(11, 64, mul(rotAbout(Y, twist, waist), rotAbout(X, lean, waist)));
  }
  if (!seated && !q.rinse && !q.turn && s.e.t !== 'vending') balance(p, q, rig.reach, goal, enter);
  const neck = p.at(38);
  if (q.gaze) {
    // Follow the indicated row from the actual head height and resting pitch.
    const face = aim(rotv(p.M[39], [0, 0, 1]), sub(goal(q.gaze), p.at(39)), O);
    p.turn(38, 40, pin(mixFrame(I, face, q.gaze[3] * enter).slice(), neck, neck));
  } else {
    p.turn(38, 40, mul(rotAbout(Y, (q.scan || 0) * enter, neck), rotAbout(X, (q.look || 0) * enter, neck)));
  }
  for (const side of ['L', 'R']) {
    const sign = side === 'L' ? 1 : -1, j = sign === 1 ? 15 : 42;
    const hand = q[side];
    let amount = hand ? (hand[4] ?? 1) * enter : 0, point, mode;
    if (q.rinse) {
      const time = t * 5 + sign, high = smooth(.5 + .65 * Math.sin(t * 1.55 + sign * 1.1));
      const hair = add(p.at(39), [sign * .106, .095 + .031 * Math.sin(time), .044 * Math.cos(time)]);
      const collar = add(p.at(13), [-sign * .046, .032 * Math.sin(time), .169]);
      point = hair.map((v, i) => high * v + (1 - high) * collar[i]);
      amount = enter; mode = 'rinse';
    } else if (amount > 0) {
      point = goal(hand); mode = hand[3];
    }
    // An unused arm hangs down even when its owner leans over a machine.
    if (lean && amount < 1 && !seated && !q.speech) {
      p.turn(j, j + 22, rotAbout(X, -lean * .97, p.at(j)));
    }
    // The torso turns independently of the hips during a presentation.
    // Give each hanging wrist room beside its own hip, including on the
    // way down. Rotate the entire chain, not the wrist through the sleeve.
    if (e.t === 'whiteboard' && amount < 1) {
      const shoulder = p.at(j), wrist = p.at(j + 2), hip = p.at(sign === 1 ? 1 : 6);
      const gap = sign * (wrist[0] - hip[0]);
      // The free hand curls inward as the idle clip shifts weight.
      const room = side === 'L' ? .215 : .185;
      if (gap < room) {
        const spread = Math.min(.43, (room - gap) / Math.max(.25, shoulder[1] - wrist[1]));
        p.turn(j, j + 22, rotAbout([0, 0, sign], spread * (1 - amount), shoulder));
      }
    }
    if (amount > 0) place(p, side, d.grips[side], point, mode, clamp(amount));
  }
  // Move the real can (not a duplicate hand prop) only while the avatar
  // is drawn. Convert its solved grip back to the vending machine's frame.
  if (q.take > 0) {
    const hand = app(mul(p.M[17], d.grips.L), PALM);
    const dx = x - e.x + (hand[0] * c + hand[2] * a) * size, dz = z - e.z + (hand[2] * c - hand[0] * a) * size;
    s.can = [dx * co - dz * si, hand[1] * H + y - e.y - .04, dx * si + dz * co - .016, q.take];
  }
  return { p, x, z, yaw: angle };
}

export class InteractionPoses {
  constructor() {
    this.targets = new Map();
    this.last = new Map();
    this.frame = 0;
  }
  bind(s, ranges, operator = s) {
    // A cashier and a customer follow one belt/scale, not separate clocks.
    const q = actionGesture(operator === s ? s : { ...s, t: operator.t, u: operator.u }, ranges);
    if (q) this.targets.set(s.body, { s, q });
  }
  begin() {
    // Keep just the previous pose for a normal clip cross-fade on exit.
    for (const [id, entry] of this.last) if (entry.frame !== this.frame) this.last.delete(id);
    this.frame++;
  }
  apply(chars, kind, id, x, y, z, yaw, cA, cB, w, prop, clip, phase) {
    const hit = this.targets.get(id), s = hit?.s;
    if (s && s.body === id && s.clip === cA && !prop && !s.e._hid && Math.abs(s.y - y) < .17 &&
        (x - s.x) ** 2 + (z - s.z) ** 2 < .16 ** 2 && Math.cos(yaw - s.yaw) > .83) {
      const d = chars.kinds[kind]?.d;
      const [H, B] = chars.bodyScale(id);
      const pose = interactionPose(d, s, hit.q, H, B, x, y, z, yaw, clip, phase);
      if (pose) {
        pose.frame = this.frame; pose.clip = cA; pose.kind = kind;
        pose.dx = pose.x - x; pose.dz = pose.z - z; pose.turn = pose.yaw - yaw;
        pose.active = true; pose.row = writeCabin(chars.cabinRows, pose.p);
        pose.stationTools = s.e.t.startsWith('ou_');
        this.last.set(id, pose);
        return pose;
      }
    }
    if (w > .003 && cA !== cB) {
      const prev = this.last.get(id);
      if (prev && prev.clip === cB && prev.kind === kind && prev.frame === this.frame - 1) {
        prev.active = prev.stationTools = false;
        prev.x = x + prev.dx * w; prev.z = z + prev.dz * w; prev.yaw = yaw + prev.turn * w;
        prev.frame = this.frame;
        prev.row = writeCabin(chars.cabinRows, prev.p);
        return prev;
      }
    }
  }
}
