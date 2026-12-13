// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Modelled animals' clip timing (render/fauna-skinned.js), kept apart so it can be tested without a browser.

const FADE = 0.45; // seconds

/** The fox's pounce holds a crouch, then the hips rise nearly half a body height in a single key. Borrow the
 *  final 100 ms of that hold to push off. Detect the step in the actual rig so a smoother bake is left alone;
 *  don't move the flight, landing, or the server-timed end of the act. */
export function pounceTiming(man, matrices) {
  const clip = man.clips.pounce, hold = Math.max(2, Math.round(clip.fps * 0.1));
  const hips = man.bones.indexOf('hips');
  if (hips < 0) return clip;
  const y = frame => matrices[((clip.start + frame) * man.anim.bones + hips) * 12 + 7];
  for (let to = hold; to < clip.frames; to++) {
    const from = to - hold;
    if (y(to) - y(to - 1) > man.height / 3 && Math.abs(y(from) - y(to - 1)) < man.height * 0.01) {
      return { ...clip, lift: { from, to } };
    }
  }
  return clip;
}

/** Resolve the two bone-texture rows once per animal, in double precision. Do not use a floating point mod()
 *  in the vertex shader: on some GPUs mod(30.,30.) returned 30, blending a swimming bird with the row AFTER
 *  its clip (past the end of the texture). Keep one-shot acts pinned to their last pose, including during a fade. */
export function clipRows(out, i, clip, cycles) {
  const { start, frames } = clip, loop = clip.loop !== false;
  const frame = loop ? (cycles - Math.floor(cycles)) * frames : Math.max(0, Math.min(frames - 1, cycles * frames));
  const lift = clip.lift;
  if (lift && frame > lift.from && frame < lift.to) {
    const u = (frame - lift.from) / (lift.to - lift.from);
    out[i] = start + lift.from; out[i + 1] = start + lift.to;
    out[i + 2] = u * u * (2 - u); // start at rest, meet the rising arc in motion
    return;
  }
  const a = Math.min(frames - 1, Math.floor(frame)); // a tiny negative phase can round up to one full cycle
  const b = a + 1 < frames ? a + 1 : loop ? 0 : a;
  out[i] = start + a; out[i + 1] = start + b; out[i + 2] = frame - a;
}

/** Weight of the outgoing clip; a completed transition costs no second set of skinning samples. */
export function outgoingWeight(prev, now) {
  if (!prev) return 0;
  const u = (now - prev[3]) / (prev[4] ?? FADE);
  return u >= 0 && u < 1 ? 1 - u * u * (3 - 2 * u) : 0;
}

/** A small overlap on both sides of each LOD boundary. Keep the last level on the individual, not its draw slot:
 *  neighbouring animals can trade slots each frame. A camera jump can still skip a level. */
export function animalLod(d, dist, st) {
  const was = st?.lod;
  const near = dist[0] * (was == null ? 1 : was === 0 ? 1.06 : 0.94);
  const mid = dist[1] * (was == null ? 1 : was < 2 ? 1.06 : 0.94);
  const lod = d < near ? 0 : d < mid ? 1 : 2;
  if (st) st.lod = lod;
  return lod;
}

/**
 * Per-animal motion state that keeps an animal's clip continuous (2026-11-11, the owner: "the repetition of the
 * animations isn't smooth"): a new speed changes the rate without jumping to another frame (the cycle offset is moved so
 * the current frame stays), and a new clip cross-fades from the old one. motion(state, mode, rate, now, seed) -> the
 * values for put(): { off, rate, mode, prev }.
 */
export function motion(st, mode, rate, now, seed, fade = FADE) {
  if (!st.init) { Object.assign(st, { init: true, mode, rate, off: seed % 1, prev: null }); return st; }
  if (st.prev && now - st.prev[3] >= (st.prev[4] ?? FADE)) st.prev = null;
  if (mode !== st.mode) {
    // A bird can start gliding, then flap again before it has finished folding its wings. Reverse that blend
    // with both poses intact instead of jumping to a full glide and restarting the wingbeat.
    const leaving = st.prev, reverse = leaving && leaving[2] === mode;
    const start = reverse ? now - fade * (1 - (now - leaving[3]) / (leaving[4] ?? FADE)) : now;
    const phase = reverse ? leaving[0] + now * leaving[1] : seed;
    st.prev = [st.off, st.rate, st.mode, start];
    if (fade !== FADE) st.prev.push(fade);
    st.mode = mode; st.rate = rate; st.off = (phase - now * rate) % 1;
  } else if (Math.abs(rate - st.rate) > 1e-4) {
    st.off = (st.off + now * (st.rate - rate)) % 1; st.rate = rate;
  }
  return st;
}

