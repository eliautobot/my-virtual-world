// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A two-track blend for the existing instanced renderer. Clocks belong to
// the visible person, never to the shared model. Times in seconds.
import { CLIP, CLIP_DUR, CLIP_STRIDE, onFoot } from './anim.js';
import { CONTACT, LEAP_FRAMES, GAIT_FRAMES, GAITS } from '../../../shared/foot-motion.js';

const wrap = x => x - Math.floor(x);
const idle = c => c === CLIP.idle || c === CLIP.wait || c === CLIP.idle_hold || c === CLIP.phone_look;
const walking = c => c === CLIP.walk || c === CLIP.walk_hold || c === CLIP.walk_phone;
const ground = c => idle(c) || onFoot(c);
const leap = c => c === CLIP.leapL || c === CLIP.leapR;
const progress = (s, t) => s.span > 0 ? Math.max(0, Math.min(1, (t - s.fadeT) / s.span)) : 1;

// The generated tracks take off near .22 and .47 respectively. Choose
// the nearer push-off leg, then keep it until the next ground contact.
export function leadFoot(s) {
  const phase = onFoot(s.clip) ? s.ph : s.w && onFoot(s.pclip) ? s.pph : .22;
  return wrap(phase * 2 - .1875) < .5 ? CLIP.leapL : CLIP.leapR;
}

export function stepPhase(s, clip, distance) {
  if (leap(s.clip)) {
    // The first grounded update is the strike, not a step beyond it.
    const contact = s.clip === CLIP.leapL ? .375 : .125;
    return clip === CLIP.walk ? contact - .06 : contact;
  }
  // Match the rate to the visible stride during a change of pace.
  const start = onFoot(s.clip) ? s.ph : s.w && onFoot(s.pclip) ? s.pph : .14;
  const length = CLIP_STRIDE[clip];
  const prior = s.clip !== clip ? s.clip : s.pclip;
  const w = s.clip !== clip ? 1 : s.w;
  const stride = onFoot(prior) && w ? length + (CLIP_STRIDE[prior] - length) * w : length;
  return wrap(start + distance / stride);
}

function duration(a, b, fallback) {
  if (leap(b) || b === CLIP.jump) return .125;
  if (leap(a)) return onFoot(b) ? .155 : .22;
  if (a === CLIP.jump) return .155;
  if (onFoot(a) && onFoot(b)) return .24;
  if (walking(a) && idle(b)) return .19;
  if (onFoot(a) && idle(b)) return .235;
  if (idle(a) && onFoot(b)) return .18;
  return fallback;
}

function reverse(s, now, u) {
  const clip = s.clip, ph = s.ph;
  s.clip = s.pclip; s.ph = s.pph;
  s.pclip = clip; s.pph = ph;
  s.fadeT = now - (1 - u) * s.span;
}

// ph is the requested clip's own clock. Only the render pair may lag a
// request; physics, input, stamina and the network never wait for a fade.
export function blendMotion(s, clip, ph, now, distance, reset = false, fallback = .22) {
  const dt = now - s.stamp;
  s.stamp = now;
  if (reset || !(dt >= 0 && dt <= .35)) {
    s.clip = s.pclip = clip; s.ph = s.pph = ph;
    s.span = s.w = 0; s.fadeT = now;
    return;
  }
  let u = progress(s, now);
  if (s.clip !== clip) {
    if (u < 1 && ground(s.clip) && ground(s.pclip) && clip === s.pclip) {
      // A quick release/re-press reverses the curve exactly in place.
      reverse(s, now, u);
      u = 1 - u;
      if (idle(clip)) ph = s.ph + dt / CLIP_DUR[clip];
    } else if (u > .001 && u < .999 && ground(s.clip) && ground(s.pclip) &&
               (ground(clip) || leap(clip) || clip === CLIP.jump)) {
      // A third request needs a free slot. Finish toward the closer of
      // the two poses within 55 ms rather than dropping a half-visible pose.
      if (u < .5) { reverse(s, now, u); u = 1 - u; }
      s.span = Math.min(s.span, .11);
      s.fadeT = now - u * s.span;
      clip = s.clip;
      ph = onFoot(clip) ? stepPhase(s, clip, distance) : s.ph + dt / CLIP_DUR[clip];
    } else {
      if (u <= .001 && s.span && ground(s.clip) && ground(s.pclip)) {
        s.clip = s.pclip; s.ph = s.pph;
      }
      s.pclip = s.clip; s.pph = s.ph;
      s.clip = clip; s.fadeT = now;
      s.span = duration(s.pclip, clip, fallback);
      u = 0;
    }
  }
  s.ph = wrap(ph);
  s.w = 1 - u * u * (3 - 2 * u);
  if (!s.w) return;
  if (onFoot(s.pclip) || walking(s.pclip)) {
    // Continue the outgoing stride as velocity decays. Even if a plan
    // stops dead, complete the last short weight transfer into the stance.
    const step = distance / CLIP_STRIDE[s.pclip];
    const settle = idle(clip) ? .5 * dt * (1 - u) : 0;
    s.pph = onFoot(clip) ? s.ph : wrap(s.pph + Math.max(step, settle));
  } else if (leap(s.pclip)) {
    // Sample the compression and recovery past touchdown. Never loop a
    // jump back to take-off, including when sprinting on the landing.
    const step = u === 0 ? 0 : Math.max(distance / GAITS.stride.stride, idle(clip) ? dt * .4 : 0);
    const frame = Math.max(CONTACT, s.pph * LEAP_FRAMES) + step * GAIT_FRAMES;
    s.pph = Math.min(LEAP_FRAMES - 1, frame) / LEAP_FRAMES;
  } else if (idle(s.pclip)) s.pph = wrap(s.pph + dt / CLIP_DUR[s.pclip]);
}
