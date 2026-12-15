// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { motion } from './fauna-motion.js';

const clamp = (x, limit) => Math.max(-limit, Math.min(limit, x));

/** Follow the displayed segment, not a stale server yaw. Pivot before setting off, accelerate into the
 *  first step and close small packet gaps without jumping. A resumed tab or new map isn't a long stride.
 *  Timed tricks and orbits keep their exact place on the shared clock. */
export function followPlan(p, x, z, facing, speed, dt, now, exact = false) {
  const dx = x - p.x, dz = z - p.z, gap = Math.hypot(dx, dz);
  const recent = dt > 0 && now - p.seen < .25 && gap < Math.max(4, speed * .8);
  let step = 0, yaw = facing;
  if (recent) {
    const target = !exact && gap > .00001 ? Math.atan2(-dz, dx) : facing;
    const diff = Math.atan2(Math.sin(target - p.yaw), Math.cos(target - p.yaw));
    const turn = dt * (exact ? 18 : speed > 3 ? 12 : 8);
    yaw = p.yaw + clamp(diff, turn);
    if (exact) step = gap;
    else if (gap > .00001) {
      const pace = speed || p.pace || .5;
      // Stay within a fraction of a stride of the server at steady speed. A delayed walk arriving
      // after a snapshot is caught up at a walk, not at a sprint in a frozen standing pose.
      const cap = pace * 1.35;
      const max = Math.min(cap, (p.velocity || 0) + dt * pace * 10);
      step = Math.abs(diff) <= turn
        ? Math.min(gap, dt * max, gap * (1 - Math.exp(-dt * 26))) : 0;
      if (gap < .001 && step > 0) step = gap;
      x = p.x + dx * step / gap; z = p.z + dz * step / gap;
    }
  }
  p.x = x; p.z = z; p.yaw = yaw; p.seen = now;
  p.travel = step; p.velocity = recent ? step / dt : speed;
  p.pace = speed || (step ? p.pace : 0);
}

/** Local +X is forward, +Z is the right flank. Sample the track between hoof pairs, not the neck or
 *  tail. Interpolate the true origin even on rigs whose feet are offset from the centre. */
export function footing(st, x, z, yaw, scale, span, height, dt) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const f = span[0] * scale, h = span[1] * scale, w = span[2] * scale;
  const front = height(x + f * c, z - f * s), rear = height(x + h * c, z - h * s);
  const pitch = clamp(Math.atan2(front - rear, f - h), .54);
  const bank = clamp(Math.atan2(height(x - w * s, z - w * c) - height(x + w * s, z + w * c), 2 * w), .39);
  const mix = 1 - Math.exp(-dt * 23);
  st.pitch = pitch + ((st.pitch ?? pitch) - pitch) * (1 - mix);
  st.bank = bank + ((st.bank ?? bank) - bank) * (1 - mix);
  return (rear * f - front * h) / (f - h);
}

/** Integrate actual travel in model metres. The shader samples a clock, so compensate that clock
 *  instead of letting velocity clamps or a packet changing the plan move the ground under a foot.
 *  Cross-fades occupy a fraction of one stride, not half a second at full gallop. */
export function strideMotion(st, mode, clip, metres, speed, now, seed, restRate) {
  const stride = mode && clip?.stride;
  const rate = stride ? speed / stride : restRate;
  const same = st.init && mode === st.mode;
  const phase = stride && same ? st.off + st.rate * st.strideTime + metres / stride : null;
  const fade = stride ? Math.max(.07, Math.min(.16, .25 / Math.max(rate, 1))) : .14;
  motion(st, mode, rate, now, seed, fade);
  if (Number.isFinite(phase)) st.off = (phase - st.rate * now) % 1;
  st.strideTime = now;
  return st;
}

// Thermal soaring follows the air, not each rock directly below the bird.
// Cache a ridge reference for the entire circle. The eagle's minimum clearance
// leaves headroom between probes, even at the largest (160 m) radius.
export function eagleFlight(m, anchor, radius, height, speed, t, ground, sea) {
  if (m.ridge == null) {
    let ridge = sea;
    for (let k = 0; k < 32; k++) {
      const az = Math.PI * k / 16;
      ridge = Math.max(ridge, ground(anchor.x + radius * Math.cos(az), anchor.z + radius * Math.sin(az)));
    }
    m.ridge = ridge;
  }
  // Long climbs and glides. Derive pitch from the path, independent of frame rate.
  const span = (height[1] - height[0]) * .5, rate = .053, a = t * rate + m.r[3] * 6;
  m.y = m.ridge + height[0] + span * (1 + Math.sin(a));
  m.pitch = Math.atan2(span * rate * Math.cos(a), speed);
}
