// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CONTACT } from '../shared/foot-motion.js';
import { crowdBind } from '../shared/crowd-bind.js';
import { halfValues, plantClips } from '../shared/crowd-tuning.js';
import { installMotion } from '../shared/gesture-motion.js';
import { app, dot, len, nrm, sub } from '../shared/motion-math.js';

const half = halfValues();
for (const sex of ['female', 'male']) {
  const asset = suffix => fs.readFileSync(new URL('../client/assets/crowd/' + sex + suffix, import.meta.url));
  const man = JSON.parse(asset('.json')), bin = asset('.bin'), { frames, data } = man.anim;
  const J = crowdBind(man);
  const anim = { frames, bones: man.bones, names: man.names, clips: man.clips, bindPoints: J,
    data: new Uint16Array(bin.buffer.slice(bin.byteOffset + data.off, bin.byteOffset + data.off + data.len)) };
  plantClips(anim);
  const find = name => anim.clips.findLast(c => c.name === name);
  const frame = f => anim.data.subarray(f * 780, (f + 1) * 780);
  const mat = (f, j) => Array.from(frame(f).subarray(j * 12, j * 12 + 12), x => half[x]);
  const pitch = (f, j) => Math.atan2(-mat(f, j)[6], mat(f, j)[10]);
  const before = [3, 8].map((foot, i) => pitch(find('walk').off + i * 14, foot));
  assert.ok(installMotion(anim, man, man.grips));

  for (const [side, lead, trail, hand] of [[1, 1, 6, 44], [-1, 6, 1, 17]]) {
    const name = side > 0 ? 'leapL' : 'leapR';
    test(sex + ' ' + name + ': compact knee drive, balance and return to the same stride', () => {
      const start = find(name).off, run = find('stride').off;
      const at = j => app(mat(start + CONTACT / 2, j), J[j]);
      const bend = j => dot(nrm(sub(at(j + 1), at(j))), nrm(sub(at(j + 2), at(j + 1))));
      assert.ok(bend(lead) > -.38 && bend(lead) < .5, 'bent lead knee, not a straight kick');
      assert.ok(at(lead + 1)[2] > at(lead)[2] + .26, 'knee drives forward');
      assert.ok(Math.abs(at(lead + 2)[2] - at(lead + 1)[2]) < .12, 'foot follows under knee');
      assert.ok(bend(trail) < .1 && at(trail + 2)[2] < at(trail + 1)[2] - .25, 'heel tucked');
      assert.ok(Math.abs(at(trail + 1)[0] - at(trail)[0]) < .08, 'knee stays under hip');
      assert.ok(Math.abs(at(3)[2] - at(8)[2]) < .68, 'no long split');
      const lean = at(38)[2] - (at(1)[2] + at(6)[2]) / 2;
      assert.ok(lean > .06 && lean < .29 && at(hand)[1] > at(lead)[1] + .10, 'balance without folding over the knee');
      assert.deepEqual(frame(start), frame(run + (side > 0 ? 14 : 30)));
      assert.deepEqual(frame(start + CONTACT), frame(run + (side > 0 ? 24 : 8)));
      for (let i = 1; i <= CONTACT; i++) {
        const f = start + i;
        const width = Math.abs(app(mat(f, 2), J[2])[0] - app(mat(f, 7), J[7])[0]);
        assert.ok(width < .34, 'no sideways kick during flight');
        for (const j of [2, 3, 7, 8, 16, 17, 43, 44]) {
          const p = app(mat(f, j), J[j]);
          assert.ok(len(sub(p, app(mat(f, j - 1), J[j]))) < .004, 'connected joint');
          assert.ok(len(sub(p, app(mat(f - 1, j), J[j]))) < .18, 'no limb jump');
        }
      }
    });

    test(sex + ' ' + (side > 0 ? 'left' : 'right') + ': roll off, flex in swing and land level', () => {
      const j = lead + 2, offset = side === 1 ? 0 : 1;
      const toeOff = find('walk').off + offset * 14;
      assert.ok(pitch(toeOff, j) > before[offset] + .06, 'walking heel rises before release');
      for (let i = 0; i < 56; i++) {
        const f = find('walk').off + i;
        for (const b of [lead + 1, j]) {
          const here = app(mat(f, b), J[b]);
          assert.ok(len(sub(here, app(mat(f, b - 1), J[b]))) < .004);
          const next = find('walk').off + (i + 1) % 56;
          assert.ok(len(sub(here, app(mat(next, b), J[b]))) < .17, 'continuous walk');
        }
      }
      for (const name of ['jog', 'stride', 'sprint']) {
        const c = find(name), hit = c.off + (side === 1 ? 24 : 8);
        const angle = t => pitch(hit + t, j);
        assert.ok(Math.abs(angle(0)) < .035);
        assert.ok(angle(6) > .06 && angle(14) > .45, name + ': heel rises, foot follows');
        const shin = sub(app(mat(hit + 16, j - 1), J[j - 1]), app(mat(hit + 16, j), J[j]));
        const extension = angle(16) - Math.atan2(shin[2], shin[1]);
        assert.ok(extension > .06 && extension < .54, name + ': raised shoe follows shin');
        if (name !== 'jog') assert.ok(angle(16) > Math.PI / 2, 'raised toes point down and back');
        assert.ok(angle(27) < -.13 && angle(31) > angle(27), name + ': toes lift then lower');
      }
    });
  }
}
