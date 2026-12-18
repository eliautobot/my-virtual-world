// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CONTACT, LEAP_FRAMES } from '../shared/foot-motion.js';
import { JUMP_PEAK } from '../shared/standable.js';
import { crowdBind } from '../shared/crowd-bind.js';
import { halfValues, pivot, plantClips } from '../shared/crowd-tuning.js';
import { installMotion } from '../shared/gesture-motion.js';

const asset = file => fs.readFileSync(new URL('../client/assets/' + file, import.meta.url));
const extra = JSON.parse(asset('chars/extra-clips.json'));
const half = halfValues();

// Probe actual shoe vertices, not the direction to a toe joint inside the shoe.
function sole(bin, mesh, foot) {
  const bytes = a => bin.subarray(a.off, a.off + a.len);
  const j = bytes(mesh.j), w = bytes(mesh.w), pos = bytes(mesh.pos);
  const vertices = [];
  for (let i = 0; i < mesh.verts; i++) {
    const terms = [];
    let influence = 0;
    for (let k = i * 4; k < i * 4 + 4; k++) {
      if (w[k] < 2) continue;
      if (j[k] >= foot && j[k] <= foot + 2) influence += w[k];
      terms.push([j[k], w[k] / 255]);
    }
    if (influence > .76 * 255) vertices.push({
      x: pos.readFloatLE(12 * i), y: pos.readFloatLE(12 * i + 4), z: pos.readFloatLE(12 * i + 8), terms,
    });
  }
  const depth = vertices.map(v => v.z).sort((a, b) => a - b);
  const lo = depth[Math.floor(.05 * depth.length)], hi = depth[Math.floor(.95 * depth.length)];
  assert.ok(hi - lo > .1);
  return (data, f) => {
    let bottom = Infinity, heel = Infinity, toe = Infinity;
    for (const v of vertices) {
      let y = 0;
      for (const [bone, weight] of v.terms) {
        const i = (f * 65 + bone) * 12 + 4;
        y += weight * (half[data[i]] * v.x + half[data[i + 1]] * v.y + half[data[i + 2]] * v.z + half[data[i + 3]]);
      }
      bottom = Math.min(bottom, y);
      if (v.z < lo + (hi - lo) * .26) heel = Math.min(heel, y);
      if (v.z > hi - (hi - lo) * .26) toe = Math.min(toe, y);
    }
    return { bottom, heel, toe };
  };
}

for (const file of ['crowd/female', 'crowd/male', 'chars/f01', 'chars/m01', 'chars/f15', 'chars/m16']) {
  test(file + ': contact sits flat, toe rolls late and the recovering ankle relaxes', () => {
    const man = JSON.parse(asset(file + '.json')), bin = asset(file + '.bin'), { frames, data } = man.anim;
    const anim = { frames, bones: man.bones, names: man.names, clips: man.clips, bindPoints: crowdBind(man),
      data: new Uint16Array(bin.buffer.slice(bin.byteOffset + data.off, bin.byteOffset + data.off + data.len)) };
    const joint = j => anim.bindPoints?.[j] || pivot(anim.data, frames, 65, j, 0);
    const left = joint(1), right = joint(6), center = left.map((v, i) => (v + right[i]) / 2);
    const hipsY = frame => {
      const i = frame * 780 + 4, m = anim.data;
      return half[m[i]] * center[0] + half[m[i + 1]] * center[1] + half[m[i + 2]] * center[2] + half[m[i + 3]];
    };
    plantClips(anim);
    assert.ok(installMotion(anim, man, man.grips || extra.grips[man.kind]));
    for (const [foot, phase] of [[3, .375], [8, .125]]) {
      const measure = sole(bin, man.lods?.[0] || man.parts.shoes[0].lods[1], foot);
      const stride = anim.clips.findLast(c => c.name === 'stride');
      for (const name of ['leapL', 'leapR']) {
        const c = anim.clips.findLast(x => x.name === name), hit = c.off + CONTACT;
        const lead = (name === 'leapL') === (foot === 3);
        assert.equal(c.len, LEAP_FRAMES);
        const { bottom } = measure(anim.data, hit);
        assert.ok(lead ? bottom > -.003 && bottom < .019 : bottom > .13, name + ': just one support shoe');
        assert.ok(measure(anim.data, c.off + CONTACT / 2).bottom > .15, 'airborne tuck');
        for (let i = 0; i <= CONTACT; i++) {
          const t = i / CONTACT, height = 4 * JUMP_PEAK * t * (1 - t);
          const floor = measure(anim.data, c.off + i).bottom + height;
          assert.ok(floor > -.003 && floor < 1.26, 'shoe clearance within a chest-high jump');
        }
        const pose = frame => anim.data.subarray(frame * 780, (frame + 1) * 780);
        const landing = stride.off + (name === 'leapL' ? .375 : .125) * stride.len;
        assert.deepEqual(pose(hit), pose(landing), 'landing matches that exact running stride');
        assert.ok(hipsY(hit + 4) < hipsY(landing + 4) - .025, 'landing knee absorbs weight');
      }
      for (const name of ['jog', 'stride', 'sprint']) {
        const c = anim.clips.findLast(x => x.name === name);
        let peak = 0, previous = 0;
        for (let i = 0; i < c.len / 2; i++) {
          const f = c.off + (c.len * phase + i) % c.len;
          const { bottom, heel, toe } = measure(anim.data, f);
          const offset = (f * 65 + foot) * 12;
          const pitch = Math.atan2(-half[anim.data[offset + 6]], half[anim.data[offset + 10]]);
          assert.ok(bottom > -.003, name + ': no sinking at ' + i);
          if (i < 3) {
            assert.ok(bottom < .019 && Math.abs(heel - toe) < .023, name + ': heel and toe meet the floor');
            assert.ok(Math.abs(pitch) < .035, name + ': level before push-off');
          }
          assert.ok(Math.abs(pitch - previous) < .46, name + ': ankle turns smoothly');
          previous = pitch;
          peak = Math.max(peak, pitch);
        }
        assert.ok(peak > (name === 'jog' ? 1.17 : 1.65) && peak < 2.32, name + ': toes trail only in recovery');
      }
    }
  });
}
