// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The crowd's retarget pass, once when the animation texture is built or the editor changes posture.
// Never applied to a player's own rig, and never written into a saved slider or layered over the last preview.
import * as THREE from 'three';
import { applyRig, withClipFix, toHalf } from '../../../shared/crowd-tuning.js';

const pitch = degrees => [degrees, 0, 0];
const swing = (raise, counter) => ({ shoulders: pitch(raise), arms: pitch(counter) });

export function poseCrowd(anim, sex, tuning) {
  const rig = tuning?.rig?.[sex], clips = withClipFix(sex, tuning?.clips?.[sex]);
  // The walk comes from a lower shoulder stance than the run. Offset the upper arm in the
  // opposite direction to the collarbone so the arms keep swinging instead of splaying out.
  const raise = (rig?.shoulders?.[0] || 0) +
    ((rig?.bones?.LeftShoulder?.[2] || 0) - (rig?.bones?.RightShoulder?.[2] || 0)) / 2;
  const lift = Math.min(1, Math.max(0, raise / 16));
  const bias = sex === 'f' ? {
    idle: { ...swing(10, -9), neck: pitch(2) },
    wait_02: swing(10, -9),
    walk: { ...swing(11, -10), spine1: pitch(-2), chest: pitch(-2), neck: pitch(5), head: pitch(2) },
    run: { chest: pitch(-2), neck: pitch(2) },
  } : {
    idle: { neck: pitch(3) },
    wait_02: { neck: pitch(7), head: pitch(6) },
    walk: { chest: pitch(-1.5), neck: pitch(4), head: pitch(2) },
    run: swing(-12 * lift, 11 * lift),
    sit_idle: { neck: pitch(8), head: pitch(7) },
    sit_work: { neck: pitch(8), head: pitch(7) },
    sit_talk: { neck: pitch(7), head: pitch(7) },
    car_drive: { neck: pitch(7), head: pitch(5) },
    car_ride: { neck: pitch(7), head: pitch(5) },
  };
  applyRig(anim, rig, withClipFix(sex, clips, bias));
  if (sex === 'm' && lift) relaxSeated(anim, lift);
}

// The standing correction can shrug the shoulders right up on a seat. Lower the outer ends
// of the collarbones; solve the two links back to the original wrists. A prop, wheel or keyboard
// stays put: no change to a hand, finger, pelvis, seat contact or any leg matrix.
function relaxSeated({ clips, data, bones, bindPoints }, lift) {
  const V = THREE.Vector3, M = THREE.Matrix4, Q = THREE.Quaternion;
  const bind = bindPoints.map(p => new V(...p));
  const A = new M(), B = new M(), C = new M(), hand = new M();
  const shoulder = new V(), elbow = new V(), wrist = new V(), root = new V();
  const offset = new V(), dir = new V(), pole = new V(), turn = new Q();
  const next = new V(), joint = new V(), a = new V(), b = new V();
  const rotation = new M();
  const read = (o, m) => {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) m.elements[4 * c + r] = THREE.DataUtils.fromHalfFloat(data[o + 4 * r + c]);
  };
  const aim = (o, m, base, start, end, oldStart, oldEnd) => {
    turn.setFromUnitVectors(a.subVectors(oldEnd, oldStart).normalize(), b.subVectors(end, start).normalize());
    m.premultiply(rotation.makeRotationFromQuaternion(turn)).setPosition(0, 0, 0);
    m.setPosition(offset.copy(base).applyMatrix4(m).negate().add(start));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) data[o + 4 * r + c] = toHalf(m.elements[4 * c + r]);
  };
  const angle = 10 * lift * Math.PI / 180;
  for (const clip of clips) {
    if (!['sit_idle', 'sit_work', 'sit_talk', 'car_drive', 'car_ride'].includes(clip.name)) continue;
    for (let f = clip.off; f < clip.off + Math.abs(clip.len); f++) for (const i of [14, 41]) {
      const o = (f * bones + i) * 12;
      read(o, A); read(o + 12, B); read(o + 24, C); read(o + 36, hand);
      root.copy(bind[i]).applyMatrix4(A);
      shoulder.copy(bind[i + 1]).applyMatrix4(B);
      elbow.copy(bind[i + 2]).applyMatrix4(C);
      wrist.copy(bind[i + 3]).applyMatrix4(hand);
      const upper = shoulder.distanceTo(elbow), lower = elbow.distanceTo(wrist);
      next.subVectors(bind[i + 1], bind[i]).applyAxisAngle(dir.set(0, 0, 1), i === 14 ? -angle : angle)
        .add(bind[i]).applyMatrix4(A);
      dir.subVectors(wrist, next);
      const d = dir.length();
      if (d < Math.abs(upper - lower) + 0.002 || d > upper + lower - 0.002) continue;
      dir.divideScalar(d);
      pole.subVectors(elbow, next); pole.addScaledVector(dir, -pole.dot(dir));
      if (pole.lengthSq() < 1e-7) continue;
      const along = (d * d + upper * upper - lower * lower) / (2 * d);
      joint.copy(next).addScaledVector(dir, along).addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, upper * upper - along * along)));
      aim(o, A, bind[i], root, next, root, shoulder);
      aim(o + 12, B, bind[i + 1], next, joint, shoulder, elbow);
      aim(o + 24, C, bind[i + 2], joint, wrist, elbow, wrist);
    }
  }
}
