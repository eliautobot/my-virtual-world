// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { crowdBind } from '../shared/crowd-bind.js';
import { installMotion } from '../shared/gesture-motion.js';
import { halfValues, pivot, plantClips } from '../shared/crowd-tuning.js';
import { app, dot, rotv, sub } from '../shared/motion-math.js';
import { shoulderFit } from '../client/js/render/shoulder-fit.js';
import { TRIPO_CLIPS, T } from '../client/js/render/charClips.js';

const asset = file => fs.readFileSync(new URL('../client/assets/' + file, import.meta.url));
const extra = JSON.parse(asset('chars/extra-clips.json'));
const gaits = ['jog', 'stride', 'sprint'];
for (const file of ['crowd/male', 'crowd/female', 'chars/m01', 'chars/f02', 'chars/m16', 'chars/f15']) {
  test(file + ': standing and walking use the character’s own moving shoulders without changing the gait', () => {
    const man = JSON.parse(asset(file + '.json')), bin = asset(file + '.bin'), { frames, data } = man.anim;
    const anim = { frames, bones: man.bones, names: man.names, clips: man.clips, bindPoints: crowdBind(man),
      data: new Uint16Array(bin.buffer.slice(bin.byteOffset + data.off, bin.byteOffset + data.off + data.len)) };
    const joint = i => anim.bindPoints?.[i] || pivot(anim.data, frames, man.bones, i, i - 1);
    const left = joint(15), right = joint(42);
    plantClips(anim);
    assert.ok(installMotion(anim, man, man.grips || extra.grips[file.split('/')[1]], {}, file.split('/')[1][0]));
    const original = anim.data.slice(), fit = shoulderFit(anim);
    assert.ok(fit && fit.widths.length === Math.ceil(TRIPO_CLIPS.length / 4) * 4);
    assert.ok(fit.widths.every(x => Math.abs(x) <= .025001));
    // Independent measurement using the original pivots and the complete matrices.
    const half = halfValues();
    function mean(name) {
      const { off, len } = anim.clips.findLast(c => c.name === name);
      let sum = 0;
      for (let f = off; f < off + len; f++) {
        function bone(j) {
          const p = (f * man.bones + j) * 12;
          return Array.from(anim.data.subarray(p, p + 12), x => half[x]);
        }
        sum += dot(rotv(bone(13), [1, 0, 0]), sub(app(bone(15), left), app(bone(42), right)));
      }
      return sum / len;
    }
    const reference = gaits.reduce((sum, n) => sum + mean(n), 0) / gaits.length;
    for (const n of gaits) assert.equal(fit.widths[T[n]], 0);
    for (const n of ['idle', 'idle_male', 'wait_02', 'stand_work', 'walk']) {
      if (anim.clips.some(c => c.name === n)) assert.ok(Math.abs(mean(n) + 2 * fit.widths[T[n]] - reference) < .0005, n);
    }
    const widths = fit.widths.slice();
    assert.equal(shoulderFit(anim, fit).widths, fit.widths);
    assert.deepEqual(fit.widths, widths);
    assert.deepEqual(anim.data, original);
    assert.equal(shoulderFit({ ...anim, clips: anim.clips.filter(c => c.name !== 'sprint') }), null);
    assert.equal(shoulderFit({ ...anim, names: [] }), null);
  });
}

test('body and held props use the same blended width, but the fixed-grip adjustment is body-only', () => {
  const read = name => fs.readFileSync(new URL('../client/js/render/' + name + '.js', import.meta.url), 'utf8');
  assert.match(read('characters'), /vec4 fit = chFit\(iAnim, iMisc.x, uRig\)/);
  assert.match(read('char-props'), /vec3 fit = chFit\(iAnim, iMisc.x, uRig\).xyz/);
  assert.match(read('char-glsl'), /chClip\(c\).y < 0.0\) return vec4\(0., 0., 0., width\)/);
});
