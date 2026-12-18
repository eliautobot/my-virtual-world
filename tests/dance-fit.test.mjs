// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crowdBind } from '../shared/crowd-bind.js';
import { installMotion } from '../shared/gesture-motion.js';
import { halfValues, plantClips } from '../shared/crowd-tuning.js';
import { app, sub, len, add } from '../shared/motion-math.js';

const stride = 65 * 12;
for (const sex of ['male', 'female']) test(sex + ': fast dances preserve timing, keys and loop across a Studio re-pose', () => {
  const path = new URL('../client/assets/crowd/', import.meta.url);
  const man = JSON.parse(fs.readFileSync(new URL(sex + '.json', path)));
  const bin = fs.readFileSync(new URL(sex + '.bin', path));
  const { data, frames } = man.anim, J = crowdBind(man);
  const anim = { frames, bones: man.bones, names: man.names, bindPoints: J, clips: man.clips,
    data: new Uint16Array(bin.buffer.slice(bin.byteOffset + data.off, bin.byteOffset + data.off + data.len)) };
  plantClips(anim);
  const source = anim.data.slice();
  const bake = () => assert.ok(installMotion(anim, man, man.grips, {}, sex[0]));
  bake();
  const baked = anim.data, table = halfValues();
  const point = (f, j) => {
    const off = f * stride + j * 12;
    return app(Array.from(baked.subarray(off, off + 12), v => table[v]), J[j]);
  };
  for (const name of ['dance_01', 'dance_02', 'dance_03']) {
    const c = anim.clips.find(x => x.name === name), old = man.clips.find(x => x.name === name);
    assert.equal(c.dur, old.dur);
    assert.equal(c.len, old.len * 2);
    for (let i = 0; i < c.len; i++) {
      const f = c.off + i, next = c.off + (i + 1) % c.len;
      if (!(i % 2)) {
        const key = (old.off + i / 2) * stride;
        // The grip softening pass can change the hands, not the shoulders.
        assert.deepEqual(baked.subarray(f * stride, f * stride + 17 * 12), source.subarray(key, key + 17 * 12));
      }
      for (const j of [2, 3, 7, 8, 15, 16, 17, 42, 43, 44]) {
        const axis = frame => sub(point(frame, j), point(frame, j - 1));
        const a = axis(f), b = axis(next), rest = len(sub(J[j], J[j - 1]));
        assert.ok(Math.abs(len(a) - rest) < .005, 'rigid link ' + j);
        assert.ok((len(a) + len(b) - len(add(a, b))) / 2 < .026, 'shortened link ' + j);
      }
    }
  }
  const prior = baked.slice(), clips = anim.clips;
  Object.assign(anim, anim.motionBase);
  anim.motionBase = null;
  anim.data.set(source);
  bake();
  assert.equal(anim.data, baked);
  assert.deepEqual(baked, prior);
  assert.deepEqual(anim.clips, clips);
});
