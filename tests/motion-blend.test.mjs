// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/client-paths.mjs';
import { CONTACT, LEAP_FRAMES } from '../shared/foot-motion.js';
import { JUMP_V, GRAVITY } from '../shared/standable.js';
const { CLIP: C, CLIP_STRIDE, onFoot } = await import('../client/js/render/anim.js');
const { blendMotion, leadFoot, stepPhase } = await import('../client/js/render/motion-blend.js');
const { AIR_T, airPhase, leapPhase, poseLift, hipLift } = await import('../client/js/player/jump-pose.js');
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
const paces = [C.walk, C.jog, C.run, C.sprint];
const weight = (s, c) => (s.clip === c ? 1 - s.w : 0) + (s.pclip === c ? s.w : 0);

for (const hz of [24, 60, 120]) test(hz + ' Hz: release blends immediately and completes a live step into idle', () => {
  for (const pace of paces) {
    const s = {};
    blendMotion(s, pace, .98, 0, 0);
    let last = .98, count = 0;
    for (let i = 1; i <= Math.ceil(hz * .30); i++) {
      const t = i / hz;
      blendMotion(s, C.idle, t / 12, t, 0);
      assert.equal(s.clip, C.idle);
      if (i === 1) close(s.w, 1);
      if (s.w > .003 && s.w < .997) {
        assert.equal(s.pclip, pace);
        const d = (1 + s.pph - last) % 1;
        assert.ok(d > 0 && d < .06);
        last = s.pph; count++;
      }
    }
    assert.ok(count >= 3);
    assert.equal(s.w, 0);
  }
});

test('every pace pair keeps the same moving support phase through the entire weight transfer', () => {
  for (const a of paces) for (const b of paces) if (a !== b) {
    const s = {};
    blendMotion(s, a, .95, 0, 0);
    const x = .05, lo = x / Math.max(CLIP_STRIDE[a], CLIP_STRIDE[b]), hi = x / Math.min(CLIP_STRIDE[a], CLIP_STRIDE[b]);
    let previous = 1;
    for (let i = 1; i <= 20; i++) {
      const ph = stepPhase(s, b, x), d = (1 + ph - s.ph) % 1;
      assert.ok(d >= lo - 1e-6 && d <= hi + 1e-6);
      blendMotion(s, b, ph, i / 60, x);
      if (s.w) close(s.pph, s.ph);
      assert.ok(s.w <= previous && s.w >= 0);
      previous = s.w;
    }
    close(s.w, 0);
  }
});

test('reversal and a third pace never discard a partially visible gait; a warp resets history', () => {
  for (const next of [C.run, C.jog, C.idle]) {
    const s = {};
    blendMotion(s, C.run, .2, 0, 0);
    blendMotion(s, C.sprint, .21, .01, .06);
    blendMotion(s, C.sprint, .31, .11, .6);
    const before = weight(s, C.run);
    blendMotion(s, next, .31, .11, 0);
    close(weight(s, C.run), before);
    close(weight(s, C.sprint), 1 - before);
    for (let i = 1; i < 25; i++) {
      const t = .11 + i / 60;
      blendMotion(s, next, onFoot(next) ? stepPhase(s, next, .04) : t / 12, t, .04);
      assert.ok(Number.isFinite(s.ph) && Number.isFinite(s.pph));
    }
    close(weight(s, next), 1);
    blendMotion(s, C.walk, .5, .54, 18, true);
    assert.equal(s.clip, C.walk); close(s.ph, .5); close(s.w, 0);
  }
});

test('travelling jumps follow gravity, plant either foot and run through the landing without looping', () => {
  close(leapPhase(0, JUMP_V, 0), 0);
  close(leapPhase(.05, 0, JUMP_V ** 2 / (2 * GRAVITY)), .5 * CONTACT / LEAP_FRAMES);
  assert.ok(leapPhase(2, -12, 6) < leapPhase(2, -12, .05));
  close(leapPhase(AIR_T, -JUMP_V, 0), CONTACT / LEAP_FRAMES);
  for (const [phase, leap, strike] of [[.22, C.leapL, .375], [.47, C.leapR, .125]]) {
    for (const c of paces) {
      const s = {};
      blendMotion(s, c, phase, 0, 0);
      assert.equal(leadFoot(s), leap);
      for (let i = 1; i < 60 * AIR_T; i++) {
        const t = i / 60;
        const ph = leapPhase(t, JUMP_V - GRAVITY * t, JUMP_V * t - GRAVITY * t * t / 2);
        close(ph, leapPhase(t));
        blendMotion(s, leap, ph, t, .08);
        close(poseLift(s), 0);
      }
      const hit = stepPhase(s, c, .08);
      close(hit, strike - (c === C.walk ? .06 : 0));
      blendMotion(s, c, hit, AIR_T, .08);
      close(s.pph, CONTACT / LEAP_FRAMES); close(s.w, 1);
      for (let i = 1; i <= 12; i++) {
        const prev = s.pph;
        blendMotion(s, c, stepPhase(s, c, .13), AIR_T + i / 60, .13);
        if (s.w > 0) assert.ok(s.pph > prev && s.pph < 1);
      }
      close(s.w, 0); assert.equal(s.clip, c);
    }
  }
});

test('standing jump subtracts only its visible share of baked hip lift', () => {
  const ph = airPhase(AIR_T / 2);
  assert.ok(hipLift(ph) > .55);
  close(poseLift({ clip: C.jump, ph, pclip: C.idle, w: .4 }), .6 * hipLift(ph));
  close(poseLift({ clip: C.leapL, ph: .33, pclip: C.jump, pph: ph, w: .4 }), .4 * hipLift(ph));
});
