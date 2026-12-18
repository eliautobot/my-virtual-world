// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Bake on the avatar's measured skeleton, not per visible person or per render frame.
// +Z forward. One texture loop covers two strides, with L/R contacts in the same
// order as walk. Distances below are metres; "stance" is a fraction of one stride.
import { pivot } from './crowd-tuning.js';
import { I, add, sub, scale, nrm, len, dot, cross, app, rotv, aim, rotAbout, mul } from './motion-math.js';

// Pitch is an adjustment in degrees to the avatar’s running posture, not its idle pose.
export const GAITS = {
  jog:    { stride: 4.64, dur: 1.43, stance: .32,  reach: .195, roll: 18, point: 39, extend: 17, flex: 14, heel: .20, tuck: .075, swing: 14, pitch: -12, sink: .055, bounce: .048 },
  stride: { stride: 6.12, dur: 1.15, stance: .242, reach: .175, roll: 21, point: 46, extend: 22, flex: 12, heel: .33, tuck: .165, swing: 46, pitch:  -3, sink: .074, bounce: .060 },
  sprint: { stride: 7.48, dur: 1.00, stance: .204, reach: .165, roll: 24, point: 50, extend: 16, flex: 9, heel: .47, tuck: .295, swing: 62, pitch:   4, sink: .064, bounce: .075 },
};
export const GAIT_FRAMES = 64;
// Render-only travelling jumps. Frames before contact follow gravity; the
// tail runs on distance so the planted shoe travels at ground speed.
export const LEAPS = ['leapL', 'leapR'];
export const CONTACT = 32, LEAP_FRAMES = CONTACT + GAIT_FRAMES / 4;
export function leapFrame(solve, p, lead, i) {
  const contact = lead === 1 ? .375 : .125;
  if (i >= CONTACT) {
    const step = (i - CONTACT) / GAIT_FRAMES;
    // Load the leading knee as the rear heel comes through.
    // Finish compressing before toe-off so long shoes clear the floor.
    const load = step < 7 / GAIT_FRAMES ? Math.sin(Math.PI * (i - CONTACT) / 7) ** 2 : 0;
    solve(p, GAITS.stride, contact + step, 0, load);
    return;
  }
  // Signed time identifies both the phase of the jump and the lead leg.
  // Return to the same running sweep before the leading foot touches down.
  const t = i / CONTACT;
  const phase = contact - (1 - t) * (.15625 + .63 * t ** 12) + (lead < 0 ? .5 : 0);
  solve(p, GAITS.stride, phase, lead * t, 0);
}
const X = [1, 0, 0], Y = [0, 1, 0], O = [0, 0, 0], rad = Math.PI / 180;
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const arc = (t, a, b, m, n) => a + (b - a) * smooth(t) + t * (1 - t) * ((1 - t) * m - t * n);
function place(R, from, to) {
  const m = R.slice(), v = sub(to, app(R, from));
  m[3] += v[0]; m[7] += v[1]; m[11] += v[2];
  return m;
}

// The support shoe travels backwards at ground speed, then pivots on its toe.
// Three recovery beats: kick behind, fold through, reach and sweep back to land.
function shoe(g, u, ankle, toe, size) {
  const span = g.stride * .5, a = Math.min(1, u / g.stance);
  // The heel keeps rising through release. Match its angular velocity on
  // either side of toe-off, rather than stopping the ankle at the seam.
  const rate = .8 * g.roll * rad / g.stance;
  const roll = arc(Math.max(0, (a - .35) / .65), 0, g.roll * rad, 0, .65 * g.stance * rate);
  const end = g.reach - span * g.stance;
  const z = g.reach - a * span * g.stance + ankle * Math.sin(roll) + toe * (1 - Math.cos(roll));
  const y = ankle * Math.cos(roll) + toe * Math.sin(roll);
  if (u <= g.stance) return [z, y, roll];
  const t = (u - g.stance) / (1 - g.stance), v = span * (1 - g.stance);
  const behind = end + .032, up = ankle + g.heel * size, fold = ankle + g.tuck * size;
  // Point behind, pull the toes up as the shin passes under the body,
  // then unwind into a level plant. Don't hold a flat shoe in midair.
  const point = g.point * rad, flex = -g.flex * rad;
  if (t < .28) {
    const k = t / .28;
    const turn = rate * .28 * (1 - g.stance);
    return [arc(k, z, behind, -.28 * v + y * turn, .21),
      arc(k, y, up, (toe * Math.cos(roll) - ankle * Math.sin(roll)) * turn, .04),
      arc(k, roll, point, turn, -.1)];
  }
  if (t < .59) {
    const k = (t - .28) / .31;
    return [arc(k, behind, -.06, .23, .54), arc(k, up, fold, .044, -.17), arc(k, point, .04, -.11, -.61)];
  }
  const k = (t - .59) / .41;
  const pitch = k < .54 ? arc(k / .54, .04, flex, -.44, 0) : arc((k - .54) / .46, flex, 0, 0, 0);
  // Keep heel clearance while the shoe rocks back around the ankle.
  const lift = .085 * Math.max(0, -Math.sin(pitch)) * size;
  return [arc(k, -.06, g.reach, .71, -.41 * v), arc(k, fold, ankle, -.225, 0) + lift, pitch];
}

const steer = (a, b, w) => nrm(add(scale(nrm(a), 1 - w), scale(nrm(b), w)));

// Once the shoe clears the floor it follows the shin, rather than
// staying at a fixed angle to the street. Point a little past the shin
// behind the runner, then flex the ankle to clear the ground on return.
function swingPitch(g, u, knee, ankle, roll) {
  if (u <= g.stance) return roll;
  const t = (u - g.stance) / (1 - g.stance);
  // A jogging heel travels lower, so the toes have to come up sooner.
  const release = g === GAITS.jog ? smooth((.60 - t) / .39)
    : g === GAITS.stride ? smooth((.80 - t) / .34) : smooth((.84 - t) / .22);
  const follow = smooth(t / .24) * release;
  const shin = Math.atan2(knee[2] - ankle[2], knee[1] - ankle[1]);
  const flex = g.extend * smooth((.65 - t) / .34) - 9 * smooth((t - .40) / .36);
  return roll + (shin + flex * rad - roll) * follow;
}

// Running jump: lift one bent knee and bring the other heel under the
// seat. Neither knee swings out to the side. Let the lead shin open a
// little on descent, then recover the exact foot angle of the next step.
function runningJump(hip, knee, ankle, roll, side, flight) {
  const t = Math.abs(flight), thigh = sub(knee, hip), shin = sub(ankle, knee);
  const lead = side * flight > 0;
  const w = lead ? smooth(t / .38) * smooth((1 - t) / .57)
    : smooth(t / .49) * smooth((1 - t) / .44);
  const through = smooth((t - .22) / .51);
  const raise = (lead ? 96 - 24 * through : 16 + 32 * through) * rad;
  const bend = (lead ? -17 + 31 * through : -96 + 6 * through) * rad;
  const upper = steer(thigh, [side * .05, -Math.cos(raise), Math.sin(raise)], w);
  const lower = steer(shin, [-side * .03, -Math.cos(bend), Math.sin(bend)], w);
  knee = add(hip, scale(upper, len(thigh)));
  ankle = add(knee, scale(lower, len(shin)));
  const pitch = lead ? (6 - 22 * through) * rad : Math.atan2(-lower[2], -lower[1]) + 16 * rad;
  return [knee, ankle, roll + (pitch - roll) * w];
}

// Two rigid links with a forward knee. Clamp the target instead of stretching
// the shin on short-legged bodies. All descendants follow the same joint.
function leg(out, rest, j, hip, target, roll, side, flight, g, u) {
  const thigh = sub(rest[j + 1], rest[j]), shin = sub(rest[j + 2], rest[j + 1]);
  const a = len(thigh), b = len(shin), diff = sub(target, hip), dir = nrm(diff);
  // Ease into extension to avoid the knee snapping straight on toe-off.
  const gap = a + b - len(diff);
  const d = Math.max(Math.abs(a - b) + .002, a + b - (gap > .05 ? gap : .05 * Math.exp(gap / .05 - 1)));
  const along = (d * d + a * a - b * b) / (2 * d);
  const pole = [.09 * side, 0, 1], bend = nrm(sub(pole, scale(dir, dot(dir, pole))));
  let ankle = add(hip, scale(dir, d));
  let knee = add(add(hip, scale(dir, along)), scale(bend, Math.sqrt(Math.max(0, a * a - along * along))));
  roll = swingPitch(g, u, knee, ankle, roll);
  if (flight) [knee, ankle, roll] = runningJump(hip, knee, ankle, roll, side, flight);
  out(j, j, place(aim(thigh, sub(knee, hip), O), rest[j], hip));
  out(j + 1, j + 1, place(aim(shin, sub(ankle, knee), O), rest[j + 1], knee));
  const foot = mul(rotAbout(X, roll, O), rotAbout(Y, -.06 * side, O));
  out(j + 2, j + 4, place(foot, rest[j + 2], ankle));
}

// Elbow drives back as the opposite knee rises. At high effort the elbow
// opens behind the hip and closes sharply on the way up, hand towards cheek.
function arm(out, rest, j, shoulder, drive, side, g, flight) {
  const arm = sub(rest[j + 1], rest[j]), fore = sub(rest[j + 2], rest[j + 1]);
  const effort = Math.max(0, (g.swing - 24) / 38);
  const angle = (-19 - 12 * effort + drive * g.swing) * rad;
  const flex = (85 - 10 * effort + drive * g.swing * .40) * rad;
  // Clear broad hips even on a narrow-shouldered avatar. Keep the
  // recovering hand outside until it passes in front of the waist.
  const jog = g === GAITS.jog;
  const spread = jog ? Math.max(.18, (.215 - side * shoulder[0]) / len(arm)) - drive * .05
    : Math.max(.25, (.23 - side * shoulder[0]) / len(arm)) - drive * .12
    + effort * (.06 + .21 * Math.max(0, -drive));
  let dir = nrm([side * spread, -Math.cos(angle), Math.sin(angle)]);
  const inward = jog ? .08 + .08 * drive : .045 + .205 * drive + .09 * effort;
  let target = [-side * inward, -Math.cos(angle + flex), Math.sin(angle + flex)];
  if (flight) {
    // Drive the opposite arm up on launch; open the elbows for balance
    // while descending instead of reaching for the front shoe.
    const t = Math.abs(flight), forward = side * flight < 0;
    const w = smooth(t / .29) * smooth((1 - t) / .45);
    const open = smooth((t - .22) / .49);
    dir = steer(dir, forward ? [side * (.21 + .38 * open), -.78, .63 - .78 * open]
      : [side * .52, -.58, -.72], w);
    target = steer(target, forward ? [-side * .22, .70 - 1.24 * open, .75]
      : [side * .14, -.96, .36], w);
  }
  const elbow = add(shoulder, scale(dir, len(arm)));
  const upper = aim(arm, dir, O);
  out(j, j, place(upper, rest[j], shoulder));
  // Rotate through the elbow first to avoid wrist flips near vertical.
  const curled = rotAbout(X, -flex, O);
  const lower = mul(aim(app(curled, fore), target, O), curled);
  out(j + 1, j + 22, place(lower, rest[j + 1], elbow));
}

// Sample the same 3x4 skin matrices as the character shader. Adjacent
// frames use a common interpolation weight so attached joints stay welded.
const between = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
function runningPosture(run, frameAt, joints) {
  // Keep the original run's pelvic tilt, spinal curve and shoulder roll.
  // Align its leading knee to our late swing, not to a file-specific frame:
  // the repaired loop and the older bakes start on different feet.
  const period = run.len / 2;
  // The mended run already loops. Earlier packs have a discontinuity
  // at the outer seam: fade between matching strides through the middle
  // frame so the arm cannot jump when the support foot changes.
  const samples = Array.from({ length: period }, (_, i) => {
    const a = frameAt(run.off + i), b = run.mended ? null : frameAt(run.off + period + i);
    const bones = [], w = run.mended ? 0 : 1 - smooth(i / period);
    for (const j of [0, 1, 11, 12, 13, 14, 15, 38, 39, 40, 41, 42]) {
      bones[j] = b ? between(a.read(j), b.read(j), w) : a.read(j);
    }
    return bones;
  });
  let peak = -Infinity, offset = 0;
  for (let i = 0; i < period; i++) {
    const f = samples[i], lead = app(f[1], joints[2])[2] - app(f[0], joints[1])[2];
    if (lead > peak) { peak = lead; offset = i; }
  }
  // The procedural shoe passes under the rising knee at 78% of
  // its stride. Match that point on the character's own recording.
  return u => {
    const t = ((u + .22) * period + offset) % period, i = Math.floor(t);
    const first = samples[i], next = samples[(i + 1) % period];
    return j => between(first[j], next[j], t - i);
  };
}

// A jog needs the run's forward pitch but not its full lateral rock.
// Correct the measured lean and turn about the spine, not the world
// vertical: the shoulders can turn without swinging the head sideways.
function steadyJog(sample, joints, mid, pitch) {
  const up = rotv(pitch, sub(app(sample(38), joints[38]), mid));
  const level = rotAbout([0, 0, 1], .67 * Math.atan2(up[0], up[1]), O);
  const body = mul(level, pitch);
  const shoulders = sub(app(sample(15), joints[15]), app(sample(42), joints[42]));
  const across = rotv(body, shoulders);
  const turn = .62 * Math.atan2(across[2], across[0]);
  return mul(rotAbout(nrm(rotv(level, up)), turn, O), body);
}

// Bake a loose fist once in each hand's own frame. A borrowed pose can
// leave fingers splayed on characters with a different bind pose.
function joggingHands(anim, J, source) {
  const pose = source.slice();
  for (const h of [17, 44]) {
    const hand = source[h], side = h === 17 ? 1 : -1;
    // Index, middle, little, ring, thumb. The tip doesn't move relative
    // to the last joint, so a missing tip continues the preceding bone.
    const digits = [h + 1, h + 5, h + 9, h + 13, h + 17];
    for (const j of digits) {
      for (let i = j; i < j + 3; i++)
        J[i] ??= pivot(anim.data, anim.frames, 65, i, i === j ? h : i - 1);
      J[j + 3] ??= add(J[j + 2], sub(J[j + 2], J[j + 1]));
    }
    // A custom rig may have untracked fingers. Leave it at rest rather
    // than rotating a finger about an invalid or distant pivot.
    const valid = v => len(v) > .003 && len(v) < .20;
    if (!digits.every(j => valid(sub(J[j], J[h])) &&
      [j, j + 1, j + 2].every(i => valid(sub(J[i + 1], J[i]))))) continue;
    const along = nrm(rotv(hand, sub(J[h + 5], J[h])));
    const across = nrm(rotv(hand, sub(J[h + 1], J[h + 9])));
    const palm = scale(nrm(cross(along, across)), side);
    if (!(len(palm) > .99)) continue;
    // Wider thumb roots need more opposition to lie over the curled index.
    const width = dot(rotv(hand, sub(J[h + 17], J[h + 1])), across);
    const oppose = clamp(width / .075, 0, .55);
    const thumb = [[.60, .12, .81], [.89, -.15, .32], [.68, -.65, -.16]];
    for (const [d, j] of digits.entries()) {
      let parent = hand;
      for (let i = 0; i < 3; i++) {
        const bone = j + i, axis = sub(J[bone + 1], J[bone]);
        let target;
        if (d === 4) {
          const [forward, radial, inward] = thumb[i];
          target = add(add(scale(along, forward), scale(across, radial - .52 * oppose)), scale(palm, inward + oppose));
        } else {
          const angle = ([69, 151, 198][i] + [0, 4, 9, 7][d]) * rad;
          const curl = add(scale(along, Math.cos(angle)), scale(palm, Math.sin(angle)));
          target = add(curl, scale(across, [-.04, 0, .10, .04][d]));
        }
        const turn = aim(rotv(parent, axis), target, app(parent, J[bone]));
        parent = mul(turn, parent);
        pose[bone] = parent;
      }
      pose[j + 3] = parent;
    }
  }
  return pose;
}

// The repaired walk already has a heel strike and a free ankle in swing.
// Ease its late weight transfer onto the toes, keeping the planted forefoot
// in place. Preserve link lengths and all upper-body motion.
function walkRoll(p, joints, toe, phase) {
  for (const j of [1, 6]) {
    const u = (phase * 2 + (j === 1 ? .5 : 0)) % 1 - .5;
    if (u <= -.22 || u >= .18) continue;
    const roll = 5.5 * rad * smooth((u + .22) / .19) * smooth((.18 - u) / .22);
    const hip = app(p.read(j), joints[j]), knee = app(p.read(j + 1), joints[j + 1]);
    const ankle = app(p.read(j + 2), joints[j + 2]);
    const foot = rotAbout(X, roll, [ankle[0], 0, ankle[2] + toe]);
    // The recorded right step rolls through slightly lower than the left.
    // Keep that asymmetry until release and match their clearance then.
    foot[7] += (j === 1 ? .006 : .014) * smooth((u + .15) / .22) * smooth((.18 - u) / .11);
    const target = app(foot, ankle);
    const thigh = sub(knee, hip), shin = sub(ankle, knee);
    const span = sub(target, hip), d = len(span), a = len(thigh), b = len(shin);
    if (d >= a + b || d <= Math.abs(a - b)) continue;
    const dir = nrm(span), axis = nrm(sub(ankle, hip));
    const pole = sub(thigh, scale(axis, dot(thigh, axis)));
    const along = (d * d + a * a - b * b) / (2 * d);
    const radius = Math.sqrt(Math.max(0, a * a - along * along));
    // The recorded knee passes close to straight at push-off. Keep
    // its lateral offset but add the new flexion forward, not sideways.
    const forward = nrm(sub([0, 0, 1], scale(dir, dir[2])));
    const bend = add(rotv(aim(axis, dir, O), pole), scale(forward, Math.max(0, radius - len(pole))));
    if (len(bend) < 1e-6) continue;
    const upper = add(scale(dir, along), scale(nrm(bend), radius));
    p.turn(j, j, aim(thigh, upper, hip));
    p.turn(j + 1, j + 1, place(aim(shin, sub(span, upper), O), knee, add(hip, upper)));
    p.turn(j + 2, j + 4, foot);
  }
}

export function gaitRig(anim, J, stance, run, frameAt, man) {
  if (!run || run.len < 4 || run.len % 2) return null;
  if (![[1, 'LeftUpLeg'], [6, 'RightUpLeg'], [8, 'RightFoot'], [38, 'Neck']]
    .every(([i, n]) => anim.names[i]?.split(':').pop() === n)) return null;
  const joints = [], rest = [], source = Array.from({ length: 65 }, (_, j) => stance.read(j));
  for (const j of [1, 2, 3, 6, 7, 8, 11, 15, 16, 17, 38, 42, 43, 44]) {
    const parent = j === 6 || j === 11 ? 0 : j === 38 ? 13 : j - 1;
    const joint = J[j] || pivot(anim.data, anim.frames, 65, j, parent);
    joints[j] = joint;
    rest[j] = app(source[j], joint);
    if (!(len(rest[j]) < 3)) return null;
  }
  for (const j of [1, 2, 6, 7, 15, 16, 42, 43])
    if (!(len(sub(rest[j], rest[j + 1])) > .05)) return null;
  const reference = runningPosture(run, frameAt, joints);
  const span = j => len(sub(rest[j], rest[j + 1])) + len(sub(rest[j + 1], rest[j + 2]));
  const length = Math.min(span(1), span(6)), size = length / .81;
  if (!(length > .50 && length < 1.2)) return null;
  const sole = clamp((rest[3][1] + rest[8][1]) / 2, .07, .16);
  // The ankle in the waiting pose may already be pointed or turned out.
  // Keep its pivot but align the shoes with the floor of the bind mesh.
  // Builder shoes wrap the foot and extend slightly below the bind plane.
  const pad = man?.custom ? .010 : .003;
  const ankle = clamp((joints[3][1] + joints[8][1]) * .5 + pad, .07, .16);
  // Allow for the longer toe box around the builder's bind mesh.
  const toe = (man?.custom ? .260 : .234) * size;
  for (const j of [3, 8]) {
    const flat = place(I, joints[j], rest[j]);
    source[j] = source[j + 1] = source[j + 2] = flat;
  }
  const jogPose = joggingHands(anim, J.slice(), source);
  const solve = (p, g, phase, flight = 0, load = 0) => {
    const base = g === GAITS.jog ? jogPose : source;
    const out = (a, b, transform) => {
      for (let j = a; j <= b; j++) p.put(j, mul(transform, base[j]));
    };
    const u = (phase * 2 + .25) % 1, theta = 2 * Math.PI * u;
    const sample = reference(u);
    const root = sample(0);
    const mid = scale(add(app(root, joints[1]), app(root, joints[6])), .5);
    // Strip the old root travel. Settle onto the support leg and rise into
    // flight, without translating the collision body or the player's camera.
    const dip = .5 + .5 * Math.cos(2 * (theta - .67));
    const sway = g === GAITS.jog ? .007 : .019;
    const hips = [sway * Math.cos(theta - .7), sole + length - (g.sink + dip * g.bounce) * size, -.09 * size];
    const t = Math.abs(flight);
    const lift = smooth(t / .37) * smooth((1 - t) / .59);
    hips[1] -= (.046 * load + .022 * lift) * size;
    const lean = (g.pitch - 2 * lift + 4 * load) * rad, pitch = rotAbout(X, lean, O);
    const torso = place(g === GAITS.jog ? steadyJog(sample, joints, mid, pitch) : pitch, mid, hips);
    const pelvis = mul(torso, root);
    p.put(0, pelvis);
    for (const j of [11, 12, 13, 14, 41]) p.put(j, mul(torso, sample(j)));
    const neck = app(sample(38), joints[38]);
    const head = place(rotAbout(X, .4 * lean, O), neck, app(torso, neck));
    for (let j = 38; j <= 40; j++) p.put(j, mul(head, sample(j)));
    for (const side of [1, -1]) {
      const j = side === 1 ? 1 : 6, h = side === 1 ? 15 : 42;
      const step = side === 1 ? u : (u + .5) % 1;
      const [z, y, roll] = shoe(g, step, ankle, toe, size);
      leg(out, rest, j, app(pelvis, joints[j]), [side * (.065 + .035 * (y - ankle)), y, z + hips[2]], roll, side, flight, g, step);
      // The elbow trails the knee. Retain the asymmetry and acceleration
      // of the original backswing while varying its reach with effort.
      const upper = sample(h), shoulder = app(upper, joints[h]);
      const axis = sub(app(upper, joints[h + 1]), shoulder);
      const swing = clamp((Math.atan2(axis[2], -axis[1]) / rad + 31) / 63, -1, 1);
      const pump = .77 * swing - .23 * side * Math.cos(theta + 1.35);
      arm(out, rest, h, app(torso, shoulder), pump, side, g, flight);
    }
  };
  return { solve, walk: (p, phase) => walkRoll(p, joints, toe, phase) };
}
