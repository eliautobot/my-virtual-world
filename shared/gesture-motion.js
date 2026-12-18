// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Repair the sampled poses, not each visible instance. This runs once per animation
// texture (and on a Studio re-pose); body parts, props and all LODs share the result.
import { GAITS, GAIT_FRAMES, gaitRig, LEAPS, LEAP_FRAMES, leapFrame } from './foot-motion.js';
import { SPEECH, SPEECH_SECONDS, STANDING_SPEECH, applyRig, pivot, halfValues, toHalf } from './crowd-tuning.js';
import { BITE_TIP, BOTH_CENTER, BOTH_R, BOTH_LIFT, toolTip, TABLE_TOP, DISH_AHEAD, WRIST_MAX } from './eating.js';
import { BOOK_HANDS, PHONE_HAND, thingFrame, pointOf, dirOf } from './held.js';
import { add, sub, scale, len, nrm, dot, cross, app, rotv, aim, rotAbout, mul, inv } from './motion-math.js';

const O = [0, 0, 0], X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const STRIDE = 65 * 12, SAMPLES = 48;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, k) => add(a, scale(sub(b, a), k));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const beat = (t, start, up, hold, end) => smooth((t - start) / (up - start)) * smooth((end - t) / (end - hold));
const frame = (along, palm) => {
  const y = nrm(along), x = nrm(cross(y, palm)), z = cross(x, y);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0];
};
// Interpolate rigid axes by the short arc unless the anatomy requires the other direction; never lerp two opposed palm normals.
function mixFrame(A, B, k, reverse = false) {
  const D = mul(B, inv(A));
  const axis = [D[9] - D[6], D[2] - D[8], D[4] - D[1]];
  const angle = Math.atan2(len(axis), D[0] + D[5] + D[10] - 1);
  if (angle < 1e-5) return A;
  return mul(rotAbout(nrm(axis), k * (reverse ? angle - 2 * Math.PI : angle), O), A);
}
const snackLow = frame([.67, -.19, .73], [.24, .96, .05]);
const snackHigh = frame([.51, .81, -.32], [.48, .02, .93]);
function pin(M, from, to) {
  const v = sub(to, rotv(M, from));
  M[3] = v[0]; M[7] = v[1]; M[11] = v[2];
  return M;
}
function pose(data, J, f) {
  const floats = halfValues(), base = f * STRIDE;
  const read = j => {
    const m = Array(12), p = base + j * 12;
    for (let i = 0; i < 12; i++) m[i] = floats[data[p + i]];
    return m;
  };
  const put = (j, m) => {
    const p = base + j * 12;
    for (let i = 0; i < 12; i++) data[p + i] = toHalf(m[i]);
  };
  const turn = (first, last, M) => { for (let j = first; j <= last; j++) put(j, mul(M, read(j))); };
  const at = j => app(read(j), J[j]);
  return { read, put, turn, at, J };
}
function arm(p, side, G) {
  const l = side === 'L', h = l ? 17 : 44, S = p.at(h - 2), E = p.at(h - 1), W = p.at(h);
  const H = p.read(h), A = p.read(h - 2), sign = l ? 1 : -1;
  const a = len(sub(E, S)), b = len(sub(W, E)), grip = mul(H, G), gi = inv(G);
  const fore = sub(p.J[h], p.J[h - 1]);
  // Recover pronation from the *continuous* hand frame. Halving a signed
  // atan2 roll at the +/-pi branch made two consecutive frames 180° apart.
  // Leave a small share for the wrist, smoothly going to zero at that branch.
  function roll(U, hand, e, w) {
    const axis = nrm(sub(w, e));
    const aligned = m => mul(aim(rotv(m, fore), axis, O), m);
    const F = aligned(hand), base = aligned(U);
    const normal = nrm(cross(fore, rotv(G, Z)));
    const delta = dot(axis, cross(rotv(F, normal), rotv(base, normal)));
    const M = mul(rotAbout(axis, 0.32 * delta, O), F);
    p.put(h - 1, pin(M, p.J[h - 1], e));
  }
  function replace(U, hand, e, w) {
    roll(U, hand, e, w);
    p.put(h - 2, U);
    p.put(h, hand);
    p.turn(h + 1, h + 20, mul(hand, inv(H))); // keep the original finger curl
  }
  // Two rigid links, with a pole outside the ribs. At the bend limit rotate
  // about the CONTACT point and solve again, not about the wrist: the spoon
  // stays at the lips. Clamp unreachable targets instead of stretching bones.
  function reach(target, local, R, limit = WRIST_MAX, pole = [sign * .72, -1, -.35]) {
    const off = sub(app(gi, p.J[h]), local);
    for (let pass = 0; ; pass++) {
      const v = sub(add(target, rotv(R, off)), S), dir = nrm(v);
      const d = clamp(len(v), Math.abs(a - b) + .003, a + b - .004);
      const along = (a * a - b * b + d * d) / (2 * d);
      const bend = nrm(sub(pole, scale(dir, dot(pole, dir))));
      const e = add(S, add(scale(dir, along), scale(bend, Math.sqrt(Math.max(0, a * a - along * along)))));
      const w = add(S, scale(dir, d)), f = nrm(sub(w, e)), y = rotv(R, Y);
      const excess = Math.acos(clamp(dot(f, y), -1, 1)) - limit;
      if (excess <= .002 || pass === 6) {
        const U = mul(aim(sub(E, S), sub(e, S), S), A);
        replace(U, pin(mul(R, gi), p.J[h], w), e, w);
        return;
      }
      R = mul(rotAbout(nrm(cross(y, f)), .83 * excess, O), R);
    }
  }
  function relax(limit) {
    const f = nrm(sub(W, E)), y = rotv(grip, Y);
    const excess = Math.acos(clamp(dot(f, y), -1, 1)) - limit;
    if (excess > 0) replace(A, mul(rotAbout(nrm(cross(y, f)), excess, W), H), E, W);
    else roll(A, H, E, W);
  }
  return { reach, relax, sign, S, span: a + b, grip, wrist: app(gi, p.J[h]) };
}

// A face anchor, not one hard-coded world height. Older textured rigs have
// no eye landmarks; use the same head offset as their original prop clips.
function mouth(man, J, sex) {
  const eyes = man.parts?.head?.[0]?.eyes || man.face?.eyes;
  if (eyes?.length === 2 && eyes.every(e => e?.length === 3)) {
    const middle = mix(eyes[0], eyes[1], .5);
    return add(middle, [0, sex === 'm' ? -.076 : -.071, .037]);
  }
  return add(J[39], [0, -.005, .105]);
}
function face(p, forward) {
  p.turn(39, 40, aim(rotv(p.read(39), Z), forward, p.at(39)));
}
function food(p, name, u, grips, lips) {
  const both = name.endsWith('hands'), cut = name === 'eat_knife', spoon = name === 'eat_spoon';
  const drink = name.startsWith('hold_'), stand = name.includes('stand');
  let k;
  if (drink) k = name === 'hold_drink' ? beat(u, .17, .285, .315, .43) + beat(u, .65, .765, .795, .91) : beat(u, .46, .60, .64, .78);
  else if (both) k = beat(u, .2, .36, .45, .58) * .55 + beat(u, .2, .36, .84, 1) * .45;
  else if (cut) k = beat(u, .34, .47, .53, .66);
  else if (spoon) k = beat(u, .12, .24, .30, .42) + beat(u, .56, .68, .74, .86);
  else k = beat(u, .18, .38, .46, .66);
  const lift = 4 * k * (1 - k);
  face(p, [0, drink ? -.085 + .14 * k : -.48 + .35 * k, 1]);
  const lip = app(p.read(39), lips);
  const path = (low, offset, arc) => add(mix(low, add(lip, offset), k), scale(arc, lift));
  const mid = mix(p.at(15), p.at(42), .5);
  const r = arm(p, 'R', grips.R);
  if (drink) {
    // X runs up the cup, Y runs toward its far side. Raise the elbow into
    // the sip instead of folding the hand back over the wrist.
    const low = name === 'hold_drink' ? add(mid, [-.082, -.145, .313]) : [-.125, TABLE_TOP + .14, .315];
    const R = frame([.36, .12 + .68 * k, 1], [1, .04 - .21 * k, -.31]);
    r.reach(path(low, [0, -.002, .006], [-.014, .023, .046]), [.049, -.026, .043], R, .59, [-.93, -.95, .12]);
  } else if (both) {
    const low = stand ? add(mid, [0, -.17, .34]) : [0, TABLE_TOP + .11, DISH_AHEAD - .12];
    const center = path(low, [0, -.012, BOTH_R + .007], [0, .005, .065]);
    for (const hand of [r, arm(p, 'L', grips.L)]) {
      const s = hand.sign, t = BOTH_LIFT - .08 + .09 * k;
      hand.reach(center, BOTH_CENTER, frame([-.035 * s, Math.sin(t), Math.cos(t)], [-s, 0, -.035]), .68);
    }
  } else if (cut || spoon) {
    const h = cut ? arm(p, 'L', grips.L) : r;
    const low = cut ? [.035, TABLE_TOP + .026, DISH_AHEAD + .005] : [0, TABLE_TOP + .045, DISH_AHEAD - .015];
    h.reach(path(low, [0, -.003, .007], [h.sign * .027, .038, .048]), toolTip(cut), h.grip, .61);
    if (cut) {
      const stroke = u < .32 ? Math.sin(6 * Math.PI * u / .32) * smooth(Math.min(u, .32 - u) / .04) : 0;
      const tip = mix([-.02, TABLE_TOP + .022, DISH_AHEAD - .01], [-.085, TABLE_TOP + .03, DISH_AHEAD - .06], k);
      r.reach(add(tip, scale([.4, -.5, .77], .02 * stroke)), toolTip(), r.grip, .67);
    }
  } else {
    const low = stand ? add(mid, [-.06, -.174, .35]) : name === 'eat_lap' ? add(mid, [-.05, -.30, .34]) : [-.035, TABLE_TOP + .055, DISH_AHEAD - .03];
    // Roll through the neutral, thumb-up position, not the opposite side
    // of the arm. Interpolating the two palm normals directly crosses
    // the finger axis halfway through the lift.
    const R = mixFrame(snackLow, snackHigh, k, true);
    r.reach(path(low, [0, -.004, .008], [-.04, .04, .05]), BITE_TIP, R, .59);
  }
}
// In the original samples the free hand switches between the shaker cap
// and the counter in a single frame. Follow the actual cap as it moves,
// letting go before the pour. Use a sideways pour to keep the wrist straight.
function pour(p, u, grips) {
  const tip = beat(u, .5, .65, .825, .985), release = beat(u, .43, .61, .84, 1);
  const shake = u < .5 ? Math.sin(12 * Math.PI * u / .5) * smooth((.5 - u) / .07) * smooth(u / .06) : 0;
  const mid = mix(p.at(15), p.at(42), .5), axis = nrm(mix([-.12, 1, .08], [.91, -.37, .26], tip));
  const palm = mix(X, [0, -.29, -.96], tip);
  const center = add(mid, [-.024, -.125 - .061 * tip + .04 * shake, .27 + .105 * tip]);
  const R = frame(cross(palm, axis), sub(palm, scale(axis, dot(palm, axis))));
  arm(p, 'R', grips.R).reach(center, [.0041, .012, .045], R, .7, [-.7, -1, -.12]);
  const cap = app(mul(p.read(44), grips.R), [.111, .012, .045]);
  const target = mix(cap, add(mid, [.155, -.355, .355]), release);
  arm(p, 'L', grips.L).reach(target, [0, 0, .004], frame([-.35, -.08, 1], [0, -1, .08]), .68);
}
function decks(p, u, grips) {
  const k = beat(u, .414, .586, .808, .984), h = arm(p, 'L', grips.L);
  const fader = add(h.S, [-.19 + .027 * Math.sin(4 * Math.PI * u), -.34, .31]);
  const ear = app(p.read(39), add(p.J[39], [.111, .054, .04]));
  const target = add(mix(fader, ear, k), scale([.144, .014, .064], 4 * k * (1 - k)));
  const R = frame(mix([-.05, -.34, 1], [.05, .94, -.35], k), mix([-.12, -.95, .1], [-1, 0, 0], k));
  h.reach(target, [0, .045, .004], R, .54, [.75, -1, -.1]);
}
// In the call clip the handset used to point behind the neck. The same
// phone geometry is used when looking at it and when lifting it to the ear.
function call(p, u, grips) {
  const k = beat(u, .18, .34, .81, .98), mid = mix(p.at(15), p.at(42), .5);
  const F = thingFrame(add(mid, [-.09, -.116, .303]), [0, .8, -1]);
  const H = p.read(39), normal = rotv(H, X), up = rotv(H, nrm([0, .68, -.73]));
  const G = { w: cross(up, normal), h: up, n: normal, o: app(H, add(p.J[39], [-.111, .019, .074])) };
  const phone = f => frame(dirOf(f, PHONE_HAND.along), f.n);
  const low = pointOf(F, PHONE_HAND.at), high = pointOf(G, PHONE_HAND.at);
  const target = add(mix(low, high, k), scale([-.073, -.005, .04], 4 * k * (1 - k)));
  arm(p, 'R', grips.R).reach(target, O, mixFrame(phone(F), phone(G), k), .65, [-.73, -1, .79]);
}
function reading(p, name, u, grips) {
  const book = name === 'hold_sit_read', mid = mix(p.at(15), p.at(42), .5);
  const bob = .006 * Math.sin(4 * Math.PI * u);
  const center = add(mid, [book ? 0 : -.058, (book ? -.123 : -.103) + bob, book ? .354 : .319]);
  const look = sub(center, p.at(39));
  face(p, [look[0] * .52, look[1] * .62, look[2]]);
  const F = thingFrame(center, [0, .83, -1]);
  for (const side of book ? ['R', 'L'] : ['R']) {
    const h = arm(p, side, grips[side]), g = book ? BOOK_HANDS[side === 'R' ? 'Right' : 'Left'] : PHONE_HAND;
    h.reach(pointOf(F, g.at), O, frame(dirOf(F, g.along), dirOf(F, g.palm || Z)), book ? .87 : .61, [h.sign * 1.35, -1, -.12]);
  }
}

// Three different phrasings in either stance. Both ends use the same pose,
// including the fingers, so a speaker can change gesture at a loop boundary.
// The head leads the emphasis; hands respond at separate times.
function speak(p, variant, seated, u, grips) {
  const present = variant === 0, explain = variant === 1;
  const emphasis = beat(u, .02, .24, .32, .58);
  const follow = beat(u, .45, .65, .7, .96);
  const nod = beat(u, .14, .25, .28, .4) + .54 * beat(u, .52, .61, .64, .78);
  const sway = (present ? 1 : -1) * (.06 * emphasis - .038 * follow);
  const pitch = .019 * (1 - Math.cos(4 * Math.PI * u)) + .024 * emphasis;
  p.turn(13, 64, mul(rotAbout(Y, sway, p.at(13)), rotAbout(X, pitch, p.at(13))));
  face(p, [sway * 1.7, -.045 - nod * (present ? .082 : explain ? .06 : .17), 1]);
  for (const side of ['L', 'R']) {
    const h = arm(p, side, grips[side]), s = h.sign, left = s > 0;
    const t = u - (left ? .045 : 0);
    const open = beat(t, .04, .3, .36, .69), reply = beat(t, .49, .66, .70, .925);
    const k = present ? (left ? .15 * reply : open + .41 * reply)
      : explain ? ((left ? .91 : .76) * open + (left ? .45 : .72) * reply)
        : (left ? .77 * open + .32 * reply : .08 * open);
    const rest = seated ? [-s * .09, -.50, .61] : [s * .136, -.957, .166];
    const raised = present ? [s * .145, -.32, .735] : explain ? [s * (.042 - .15 * follow), -.265, .615] : [-s * .096, -.30, .64];
    const target = add(h.S, scale(mix(rest, raised, k), h.span));
    const along = mix(seated ? [-s * .27, -.13, 1] : [-s * .07, -.94, .32], [-s * .33, .25, 1], k);
    const palm = mix(seated ? [-s * .83, -.63, -.21] : [-s, -.12, -.28], [-s * (present ? .54 : 1), present ? 1 : explain ? .18 : -.33, -.17], k);
    h.reach(target, h.wrist, frame(along, palm), .43, [s * .35, -1, -.58]);
  }
}

const meals = new Set(['eat_hand', 'eat_stand', 'eat_lap', 'eat_hands', 'eat_stand_hands', 'eat_spoon', 'eat_knife', 'hold_drink', 'hold_sit_drink']);
const readingClips = new Set(['hold_phone', 'hold_sit_phone', 'hold_walk_phone', 'hold_sit_read']);
// Preserve the original targets of the tools, the net, the paddle and swim
// strokes. Only correct the sharing of roll and very deep wrist bends.
const wrists = new Set(['swim', 'swim_under', 'fish_net', 'act_pingpong', 'act_bass', 'act_shake', 'act_dj', 'act_whack',
  'act_foos', 'act_hockey', 'act_pool', 'call_stand', 'wait', 'sit_idle', 'wave_sit', 'wave_stand', 'sit_work', 'fold_arms']);

// Fast mocap steps (especially the third dance) include several isolated
// full finger curls in a single sample. Keep the hand's path and the beat,
// but ease its orientation and carry a consistent, loose finger pose.
// Never apply this pass to actions where the fingers grip an object.
function soften(data, J, c, rest) {
  const poses = Array.from({ length: c.len }, (_, i) => pose(data, J, c.off + i));
  for (const h of [17, 44]) {
    const hands = poses.map(p => p.read(h)), base = inv(rest.read(h));
    const loose = Array.from({ length: 20 }, (_, i) => mul(base, rest.read(h + 1 + i)));
    for (const [i, p] of poses.entries()) {
      const A = hands[i], first = c.name === 'jump' && i === 0, last = c.name === 'jump' && i === c.len - 1;
      const prev = hands[(i + c.len - 1) % c.len], next = hands[(i + 1) % c.len];
      const H = first || last ? A : pin(mixFrame(mixFrame(A, prev, .34), next, .25), J[h], app(A, J[h]));
      p.put(h, H);
      for (let j = 0; j < loose.length; j++) p.put(h + j + 1, mul(H, loose[j]));
    }
  }
}

// Three fast 12 Hz dances swing through nearly 90° in one sample.
// A straight shader blend contracts a rotating link by 1-cos(angle/2).
// Add its rigid halfway pose at load time, keeping the beat and every
// original key. Reuse the first pair of slots; nothing else moves.
function dancePlan(anim, original, J) {
  const clips = ['dance_01', 'dance_02', 'dance_03'].map(n => original.get(n));
  if (!clips.every((c, i) => c?.len === 144 && c.off === clips[0].off + i * c.len)) return null;
  const start = clips[0].off, end = start + 2 * clips[0].len;
  if (anim.clips.some(c => !clips.includes(c) && c.off < end && c.off + c.len > start)) return null;
  const joints = J.slice();
  for (const [j, parent] of danceLinks) {
    if (j === 0) continue;
    joints[j] ??= pivot(anim.data, anim.frames, 65, j, parent);
    if (!(len(joints[j]) < 4 && len(joints[j]) > .01)) return null;
  }
  joints[0] ??= scale(add(joints[1], joints[6]), .5);
  return { clips, joints, extra: 4 * clips[0].len };
}
const danceLinks = [
  [0], [1,0], [2,1], [3,2,5], [6,0], [7,6], [8,7,10],
  [11,0], [12,11], [13,12], [14,13], [15,14], [16,15], [17,16,37],
  [38,13], [39,38,40], [41,13], [42,41], [43,42], [44,43,64],
];
function fillDances(data, plan, tail, clips) {
  const { clips: dances, joints } = plan;
  const mid = [];
  // Copy back to front: the first dance grows into the second one's
  // old space only after that dance's samples have been copied out.
  for (let k = dances.length - 1; k >= 0; k--) {
    const c = dances[k], off = k ? tail + (k - 1) * 2 * c.len : c.off;
    for (let i = c.len - 1; i >= 0; i--) {
      const src = (c.off + i) * STRIDE;
      data.copyWithin((off + 2 * i) * STRIDE, src, src + STRIDE);
    }
    for (let i = 0; i < c.len; i++) {
      const a = pose(data, joints, off + 2 * i), b = pose(data, joints, off + 2 * ((i + 1) % c.len));
      const out = pose(data, joints, off + 2 * i + 1);
      for (const [j, parent, last] of danceLinks) {
        const A = a.read(j), B = b.read(j), point = joints[j];
        const at = j ? app(mid[parent], point) : mix(app(A, point), app(B, point), .5);
        const rotation = mixFrame(A, B, .5);
        const M = mid[j] = pin(rotation === A ? A.slice() : rotation, point, at);
        out.put(j, M);
        // Carry the already softened fingers and terminal joints rigidly.
        if (last) {
          const delta = mul(M, inv(A));
          for (let h = j + 1; h <= last; h++) out.put(h, mul(delta, a.read(h)));
        }
      }
    }
    clips[clips.indexOf(c)] = { ...c, off, len: c.len * 2 };
  }
}

function landmarks(anim) {
  const { names, bones, bindPoints, data, frames } = anim;
  const expected = { 13: 'Spine2', 15: 'LeftArm', 16: 'LeftForeArm', 17: 'LeftHand',
    39: 'Head', 42: 'RightArm', 43: 'RightForeArm', 44: 'RightHand' };
  if (bones !== 65 || !names || Object.entries(expected).some(([i, name]) => names[i]?.split(':').pop() !== name)) return null;
  if (bindPoints) return bindPoints;
  const J = [];
  for (const j of [13, 15, 16, 17, 39, 42, 43, 44]) {
    J[j] = pivot(data, frames, bones, j, j - 1);
    if (!J[j].every(Number.isFinite) || len(J[j]) > 4) return null;
  }
  return J;
}
export function installMotion(anim, man, grips, tuning, sex) {
  if (!anim || anim.motionBase || !man?.anim?.w || ![grips?.L, grips?.R].every(g => g?.length === 12 && g.every(Number.isFinite))) return false;
  const original = new Map(anim.clips.map(c => [c.name, c]));
  const stand = original.get('wait_02'), seat = original.get('sit_idle');
  if (!stand || !seat || anim.data.length < anim.frames * STRIDE ||
      anim.clips.some(c => c.off < 0 || c.len < 1 || c.off + c.len > anim.frames)) return false;
  const J = landmarks(anim);
  if (!J || [16, 17, 43, 44].some(i => !(len(sub(J[i], J[i - 1])) > .05))) return false;
  const lips = mouth(man, J, sex), base = anim.frames, w = man.anim.w;
  const clips = SPEECH.map((name, i) => ({ name, dur: SPEECH_SECONDS, off: i * SAMPLES, len: SAMPLES }));
  const rest = pose(anim.data, J, stand.off);
  const gait = gaitRig(anim, J, rest, original.get('run'), f => pose(anim.data, J, f), man);
  const tracks = gait ? Object.entries(GAITS).map(([name, g], i) => ({
    name, dur: g.dur, stride: g.stride, off: base + clips.length * SAMPLES + i * GAIT_FRAMES, len: GAIT_FRAMES,
  })) : [];
  const plan = dancePlan(anim, original, J);
  const tail = base + clips.length * SAMPLES + tracks.length * GAIT_FRAMES;
  // Keep the old bake on unusual packs near the WebGL 2 minimum height limit.
  const dances = plan && (tail + plan.extra) * 65 * 3 <= w * 2048 ? plan : null;
  const start = tail + (dances?.extra || 0);
  const jumps = gait && (start + LEAPS.length * LEAP_FRAMES) * 65 * 3 <= w * 2048
    ? LEAPS.map((name, i) => ({ name, off: start + i * LEAP_FRAMES, len: LEAP_FRAMES })) : [];
  const frames = start + jumps.length * LEAP_FRAMES, size = Math.ceil(frames * 65 * 3 / w) * w * 4;
  if (anim.data.length !== size) {
    const data = new Uint16Array(size);
    data.set(anim.data.subarray(0, base * STRIDE)); anim.data = data;
  }
  const data = anim.data;
  for (const [name, c] of original) {
    if (!meals.has(name) && !readingClips.has(name) && !wrists.has(name)) continue;
    for (let i = 0; i < c.len; i++) {
      const p = pose(data, J, c.off + i), u = i / c.len;
      if (meals.has(name)) food(p, name, u, grips, lips);
      else if (readingClips.has(name)) reading(p, name, u, grips);
      else if (name === 'call_stand') call(p, u, grips);
      else if (name === 'act_dj') decks(p, u, grips);
      else if (name === 'act_shake') pour(p, u, grips);
      else for (const side of ['L', 'R']) {
        const h = arm(p, side, grips[side]);
        // Keep the tip of a long cue in place, and keyboards and folded
        // arms unchanged where the baked bend is already comfortable.
        if (name === 'act_pool') h.relax(Math.PI);
        else h.relax(.93);
      }
    }
  }
  // Only the repaired four-footfall walks have this contact timing.
  if (gait && original.get('walk')?.mended) {
    for (const name of ['walk', 'hold_walk', 'hold_walk_phone']) {
      const c = original.get(name);
      if (c?.len !== 56) continue;
      for (let i = 0; i < c.len; i++) gait.walk(pose(data, J, c.off + i), i / c.len);
    }
  }
  // The walk and the distance/footstep clocks cover four footfalls.
  // Solve a left/right pair once and repeat it in the same allocation.
  for (const c of tracks) {
    const half = c.len / 2;
    for (let i = 0; i < half; i++) gait.solve(pose(data, J, c.off + i), GAITS[c.name], i / c.len);
    data.copyWithin((c.off + half) * STRIDE, c.off * STRIDE, (c.off + half) * STRIDE);
  }
  for (const [k, c] of jumps.entries()) {
    for (let i = 0; i < c.len; i++) leapFrame(gait.solve, pose(data, J, c.off + i), k ? -1 : 1, i);
  }
  for (const n of ['jump', 'dance_01', 'dance_02', 'dance_03']) {
    const c = original.get(n);
    if (c) soften(data, J, c, rest);
  }
  for (const [index, c] of clips.entries()) {
    const seated = index >= STANDING_SPEECH.length;
    const src = seated ? seat.off + Math.floor(seat.len * .48) : stand.off;
    for (let i = 0; i < SAMPLES; i++) {
      const f = base + c.off + i;
      data.copyWithin(f * STRIDE, src * STRIDE, (src + 1) * STRIDE);
      const p = pose(data, J, f);
      if (seated) for (const h of [17, 44]) {
        const delta = mul(p.read(h), inv(rest.read(h)));
        for (let j = h + 1; j <= h + 20; j++) p.put(j, mul(delta, rest.read(j)));
      }
      speak(p, index % STANDING_SPEECH.length, seated, i / (SAMPLES - 1), grips);
    }
  }
  // The source stance already includes the global turns. Apply only the
  // Studio edits to each newly generated track, never the posture twice.
  const edits = tuning?.clips?.[sex];
  if (edits && SPEECH.some(n => edits[n])) applyRig({ ...anim, data: data.subarray(base * STRIDE), frames: clips.length * SAMPLES, clips }, null, edits);
  anim.motionBase = { frames: base, clips: anim.clips };
  anim.frames = frames;
  anim.clips = [...anim.clips, ...clips.map(c => ({ ...c, off: c.off + base })), ...tracks, ...jumps];
  if (dances) fillDances(data, dances, tail, anim.clips);
  return true;
}

// Shared with the real-time steering and door-contact solver.
export { arm, frame, mixFrame, pin };
