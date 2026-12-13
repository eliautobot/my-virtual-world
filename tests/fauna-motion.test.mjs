// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { animalLod, clipRows, motion, outgoingWeight, pounceTiming } from '../client/js/render/fauna-motion.js';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const species = id => read(`shared/world-config/species/${id}.json`);
const asset = sp => read('client' + sp.asset);
const phase = (offset, rate, now) => { const f = offset + rate * now; return f - Math.floor(f); };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);

test('swimming duck and swan: last half frame blends back to row zero of swim, never past the bone texture', () => {
  for (const id of ['duck', 'swan']) {
    const { anim, clips: { swim } } = asset(species(id));
    const rows = new Float32Array(3);
    clipRows(rows, 0, swim, (swim.frames - 0.5) / swim.frames);
    assert.deepEqual([...rows], [swim.start + swim.frames - 1, swim.start, 0.5]);
    assert.ok(rows[1] < anim.frames);
  }
});

test('all catalogue clips sample only their own texture rows, including long clocks and negative offsets', () => {
  const out = new Float32Array(7).fill(-1);
  for (const id of species('index').species) {
    const sp = species(id); if (!sp.asset) continue;
    for (const [name, clip] of Object.entries(asset(sp).clips)) {
      const { start, frames } = clip, last = start + frames - 1;
      const check = cycles => {
        clipRows(out, 4, clip, cycles);
        const a = out[4], b = out[5], t = out[6];
        assert.ok(a >= start && a <= last && b >= start && b <= last && t >= 0 && t <= 1, `${id} ${name} @ ${cycles}`);
        assert.equal(b, a < last ? a + 1 : clip.loop === false ? last : start);
      };
      for (let i = 0; i < frames; i++) {
        check((i + 0.5) / frames);
        assert.equal(out[4], start + i);
        if (clip.loop !== false || i < frames - 1) close(out[6], 0.5);
      }
      for (const cycles of [-43.75, -Number.MIN_VALUE, 0, 1 - Number.EPSILON, 1, 360000.87]) check(cycles);
    }
  }
  assert.equal(out[3], -1, 'does not overwrite the previous instance');
});

test('fox one-shot acts hold their first and last poses before and after their playing window', () => {
  const { clips } = asset(species('fox')), out = new Float32Array(3);
  for (const name of ['pounce', 'stretch', 'roll', 'liedown', 'getup', 'shake']) {
    const clip = clips[name], last = clip.start + clip.frames - 1;
    clipRows(out, 0, clip, -0.02);
    assert.deepEqual([...out], [clip.start, clip.start + 1, 0]);
    for (const elapsed of [0.999, 1, 1.12]) {
      clipRows(out, 0, clip, elapsed);
      assert.deepEqual([...out], [last, last, 0]);
    }
  }
});

test('a pouncing fox pushes off from its crouch without changing its flight or landing', () => {
  const sp = species('fox'), man = asset(sp), { anim } = man;
  const data = readFileSync(new URL('../client' + sp.asset.replace(/\.json$/, '.bin'), import.meta.url));
  const matrices = new Float32Array(data.buffer, data.byteOffset + anim.offset, anim.frames * anim.bones * 12);
  const clip = pounceTiming(man, matrices), out = new Float32Array(3);
  const y = row => matrices[(row * anim.bones + man.bones.indexOf('hips')) * 12 + 7];
  let last = y(clip.start);
  for (let frame = 1; frame < clip.frames; frame++) {
    clipRows(out, 0, clip, frame / clip.frames);
    const height = y(out[0]) * (1 - out[2]) + y(out[1]) * out[2];
    assert.ok(height - last < man.height / 5, 'no vertical teleport');
    if (frame >= 17) close(height, y(clip.start + frame));
    last = height;
  }
  assert.equal(pounceTiming(man, new Float32Array(matrices.length)), man.clips.pounce, 'no correction for a level rig');
});

test('a flap/glide reversal keeps both clip phases and their exact visible proportions', () => {
  const st = {}, seed = 0.346, t = 800000.125;
  motion(st, 4, 4.29, t, seed);
  motion(st, 5, 0.8, t + 1, seed);
  const now = t + 1.12;
  const glide = phase(st.off, st.rate, now);
  const flap = phase(st.prev[0], st.prev[1], now);
  const weight = outgoingWeight(st.prev, now);
  assert.ok(weight > 0.5 && weight < 1);
  motion(st, 4, 5.1, now, seed);
  assert.equal(st.prev[2], 5);
  close(phase(st.off, st.rate, now), flap);
  close(phase(st.prev[0], st.prev[1], now), glide);
  close(outgoingWeight(st.prev, now), 1 - weight);
  motion(st, 4, 5.1, now + 0.5, seed);
  assert.equal(st.prev, null);
  assert.equal(outgoingWeight(st.prev, now + 0.5), 0);
});

test('individual LOD histories resist bobbing across both boundaries without blocking a camera jump', () => {
  const a = {}, b = {}, levels = [25, 70];
  assert.equal(animalLod(23, levels, a), 0);
  assert.equal(animalLod(27, levels, b), 1);
  for (const d of [25.1, 24.8, 25.2, 25]) {
    assert.equal(animalLod(d, levels, a), 0);
    assert.equal(animalLod(d, levels, b), 1);
  }
  assert.equal(animalLod(80, levels, a), 2);
  assert.equal(animalLod(69.7, levels, a), 2);
  assert.equal(animalLod(70.2, levels, b), 1);
  assert.equal(animalLod(10, levels, a), 0);
  assert.equal(animalLod(69.7, levels), 1, 'legacy callers need not supply a state');
});
