// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { alignPosture, animalGesture, expressionMask, expressionPivots, supportsExpression } from '../client/js/render/fauna-expression.js';
import { motion } from '../client/js/render/fauna-motion.js';

const data = path => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));
const catalogue = '../shared/world-config/species/';
const species = data(catalogue + 'index.json').species.map(id => data(catalogue + id + '.json'));
const models = species.filter(sp => sp.asset && (sp.tier === 'shared' || ['duck', 'swan', 'flamingo'].includes(sp.id)));

function asset(sp) {
  const path = '../client' + sp.asset;
  const man = data(path), bin = fs.readFileSync(new URL(path.replace(/\.json$/, '.bin'), import.meta.url));
  const view = (T, offset, length) => new T(bin.buffer, bin.byteOffset + offset, length);
  const lods = man.lods.map(l => ({ attributes: {
    position: { array: view(Float32Array, l.pos, l.verts * 3) },
    aSkin: { array: view(Uint8Array, l.skin, l.verts * 4) }, aWeight: { array: view(Uint8Array, l.weight, l.verts * 4) },
  } }));
  return { man, lods, bones: view(Float32Array, man.anim.offset, man.anim.frames * man.bones.length * 12) };
}

test('expressions reach the actual neck, tail and torso or wings on every LOD without pulling planted feet', () => {
  assert.equal(supportsExpression({ rig: 'mvw-swimmer-v1' }), false);
  for (const sp of models) {
    const { man, lods } = asset(sp);
    assert.ok(supportsExpression(man), sp.id);
    const hinge = expressionPivots(man, lods[0]);
    assert.ok(hinge.every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(hinge[9], hinge[10]) - 1) < 1e-6, 'unit tail axis');
    for (const g of lods) {
      const mask = expressionMask(man, g), pos = g.attributes.position.array;
      assert.equal(mask.length, pos.length / 3 * 4);
      const max = [0, 0, 0, 0];
      for (let i = 0; i < mask.length; i++) {
        max[i % 4] = Math.max(max[i % 4], mask[i]);
        if (pos[(i >> 2) * 3 + 1] < man.height * 0.05) assert.equal(mask[i], 0, sp.id);
      }
      assert.equal(max[0], 255, sp.id);
      assert.ok(max[1] > 128, sp.id);
      assert.ok(max[man.rig === 'mvw-bird-v1' ? 3 : 2] > 128, sp.id);
    }
  }
});

test('alert and feeding choose different authored poses on each rig, including the cow that starts head down', () => {
  for (const sp of models) {
    if (sp.id === 'fox') continue;
    const { man, bones } = asset(sp), c = man.clips.rest;
    const poultry = sp.id === 'chicken' || sp.id === 'rooster';
    const angles = act => {
      const st = {}, result = [];
      for (let t = 5; t < 11; t += 0.04) {
        motion(st, 0, c.fps / c.frames, t, 0.42);
        animalGesture(st, sp.id, act, 0, t, 0.42, 10);
        const cycle = t * st.rate + st.off, row = c.start + Math.floor((cycle - Math.floor(cycle)) * c.frames);
        const i = (row * man.bones.length + man.bones.indexOf('head')) * 12;
        result.push(Math.atan2(bones[i + 4], bones[i]));
      }
      return result;
    };
    assert.ok(Math.min(...angles('alert')) > -0.12, sp.id + ' stays upright');
    const feeding = angles(poultry ? 'peck' : 'feed');
    assert.ok(Math.min(...feeding) < -0.6, sp.id + ' reaches down');
    if (poultry) assert.ok(Math.max(...feeding) > -0.12, 'lifts between pecks');
    if (sp.id === 'rooster') assert.ok(Math.max(...angles('call')) > 0.65, 'crows');
  }
});

test('secondary motion is individual, allocation-stable, and fades without changing swim phase', () => {
  const sample = (st, seed, d, t = 8) => {
    motion(st, 6, 1.25, t, seed);
    const before = st.off;
    const pose = animalGesture(st, 'swan', 'feed', 6, t, seed, d);
    assert.equal(st.off, before);
    return pose;
  };
  const st = {}, a = sample(st, 0.2, 6);
  assert.deepEqual(a, sample({}, 0.2, 6));
  assert.notDeepEqual(a, sample({}, 0.8, 6));
  assert.ok(a[1] < -1.1, 'long neck reaches the water');
  assert.equal(a, sample(st, 0.2, 28, 8.1));
  assert.ok(Math.abs(sample({}, 0.2, 64)[1]) < 0.05);
  assert.equal(sample({}, 0.2, 66), null);
});

test('a startled water bird raises its bill over multiple frames, including across a swim loop', () => {
  for (const id of ['duck', 'swan']) {
    const st = {};
    const sample = (act, t) => {
      motion(st, 6, 1, t, 0.25);
      return animalGesture(st, id, act, 6, t, 0.25, 12)[1];
    };
    let pitch = sample('feed', 3.73);
    assert.ok(pitch < -0.6);
    for (let i = 1; i <= 30; i++) {
      const next = sample('alert', 3.73 + i / 30);
      assert.ok(Math.abs(next - pitch) < 0.22, id);
      pitch = next;
    }
    assert.ok(pitch > 0, id);
  }
});

test('an alert during grazing raises the head continuously even across a clip reversal', () => {
  const st = {}, rate = 1 / 18;
  function sample(mode, act, t) {
    motion(st, mode, mode ? 1.2 : rate, t, 0.3);
    animalGesture(st, 'deer', act, mode, t, 0.3, 22);
    const phase = st.off + t * st.rate;
    return (phase - Math.floor(phase)) / rate;
  }
  const down = sample(0, 'graze', 7);
  const mid = sample(0, 'alert', 7.02);
  assert.ok(mid < down && down - mid <= 0.13);
  sample(1, 'flee', 7.04);
  const back = sample(0, 'alert', 7.1);
  assert.ok(Math.abs(back - mid) < 0.1);
  for (let i = 1; i <= 60; i++) sample(0, 'alert', 7.1 + i / 30);
  assert.ok(sample(0, 'alert', 9.2) < 4);
});

test('a fox act is untouched, and unlabelled plans keep the whole baked rest loop', () => {
  const st = motion({}, 7, 0.52, 2, 0.19), before = { ...st };
  assert.equal(animalGesture(st, 'fox', 1, 7, 2, 0.19, 3), null);
  assert.deepEqual(st, before);
  const old = motion({}, 0, 1 / 18, 2, 0.19);
  assert.ok(animalGesture(old, 'deer', undefined, 0, 2, 0.19, 3).every(Number.isFinite));
  assert.equal(old.off, 0.19);
});

test('neutral alignment is applied exactly once and preserves bone lengths, body, feet and fox acts', () => {
  for (const sp of models) {
    const { man, bones } = asset(sp), source = bones.slice();
    const changed = alignPosture(man, bones);
    assert.equal(alignPosture(man, bones), false, sp.id);
    if (!changed || sp.id === 'fox') {
      assert.deepEqual(bones, source, sp.id);
      continue;
    }
    for (let k = 0; k < bones.length; k += 12) {
      const bone = man.bones[(k / 12) % man.bones.length];
      if (!/^(neck|mane|head)/.test(bone)) {
        for (let j = k; j < k + 12; j++) assert.equal(bones[j], source[j], sp.id);
        continue;
      }
      // Check M M^T, not just the determinant: a shear preserves volume but distorts the face.
      const dot = (a, i, j) => a[i] * a[j] + a[i + 1] * a[j + 1] + a[i + 2] * a[j + 2];
      for (let i = k; i < k + 12; i += 4) for (let j = i; j < k + 12; j += 4) {
        assert.ok(Math.abs(dot(bones, i, j) - dot(source, i, j)) < 1e-6, sp.id);
      }
    }
  }
});

// Test the visible muzzle rather than assuming that the head bone points the same way as the face.
// Several meshes have a considerable turn built into their rest shape.
function landmarks(man, geometry, bones) {
  const { position, aSkin, aWeight } = geometry.attributes;
  const p = position.array, s = aSkin.array, w = aWeight.array;
  const head = man.bones.indexOf('head'), count = man.bones.length;
  const pose = (v, row, axis) => {
    const k = 3 * v;
    let sum = 0;
    for (let i = 4 * v; i < 4 * v + 4; i++) {
      if (!w[i]) continue;
      const j = (row * count + s[i]) * 12 + axis * 4;
      sum += w[i] * (bones[j] * p[k] + bones[j + 1] * p[k + 1] + bones[j + 2] * p[k + 2] + bones[j + 3]);
    }
    return sum / 255;
  };
  const first = (man.clips.swim || man.clips.walk).start;
  const skull = [];
  for (let i = 0; i < s.length; i++) if (s[i] === head && w[i] > 0.70 * 255) skull.push(i >> 2);
  const face = skull.slice();
  if (['deer', 'elderdeer', 'moose', 'goat'].includes(man.model)) {
    face.sort((a, b) => pose(a, first, 1) - pose(b, first, 1));
    face.length = Math.ceil(face.length * 0.43);  // omit antlers
  }
  face.sort((a, b) => pose(b, first, 0) - pose(a, first, 0));
  const muzzle = face.slice(0, Math.ceil(face.length * 0.06));
  return {
    mean: (row, axis) => muzzle.reduce((sum, v) => sum + pose(v, row, axis), 0) / muzzle.length,
    underside: row => skull.reduce((y, v) => Math.min(y, pose(v, row, 1)), Infinity),
  };
}

test('every moving muzzle tracks the path over a complete stride; grazers reach the ground without sinking', () => {
  const grazers = ['deer', 'elder-deer', 'cow', 'bull', 'sheep', 'horse', 'goat', 'moose', 'wild-boar'];
  for (const sp of models) {
    const { man, lods, bones } = asset(sp);
    alignPosture(man, bones);
    const mark = landmarks(man, lods[0], bones);
    for (const [name, c] of Object.entries(man.clips)) {
      if (!['walk', 'run', 'swim', 'trot'].includes(name)) continue;
      let z = 0;
      for (let r = c.start; r < c.start + c.frames; r++) z += mark.mean(r, 2);
      assert.ok(Math.abs(z / c.frames) < 0.036 * man.height, sp.id + ' ' + name);
    }
    if (grazers.includes(sp.id)) {
      const c = man.clips.rest;
      let low = Infinity;
      for (let k = 0; k < c.frames; k += 3) low = Math.min(low, mark.underside(c.start + k));
      assert.ok(low > 0 && low < man.height * 0.05, sp.id + ' bottom: ' + low);
    }
    if (sp.tier === 'shared' && sp.id !== 'fox') {
      const c = man.clips.rest;
      const height = act => {
        const st = motion({}, 0, c.fps / c.frames, 0, 0.3);
        animalGesture(st, sp.id, act, 0, 0, 0.3, 1);
        return mark.mean(c.start + Math.round(st.off * c.frames), 1);
      };
      assert.ok(height('sleep') < height('alert') * 0.90, sp.id + ' lowers the neck while dozing');
    }
  }
});

test('glances release instead of holding at full lock, and do not steer moving animals sideways', () => {
  for (const sp of models) {
    const seed = 0.37;
    let centered = 0, largest = 0;
    for (let i = 0; i < 240; i++) {
      const t = i / 12;
      for (const act of ['walk', 'patrol', 'flee', 'follow', 'chase']) {
        const mode = sp.behaviour === 'swim' ? 6 : act === 'flee' ? 2 : 1;
        const yaw = animalGesture({ mode }, sp.id, sp.id === 'fox' ? 0 : act, mode, t, seed)[0];
        assert.ok(Math.abs(yaw) < 0.07, sp.id + ' ' + act);
      }
      const yaw = Math.abs(animalGesture({ mode: 0 }, sp.id, sp.id === 'fox' ? 0 : 'alert', 0, t, seed)[0]);
      if (yaw < 0.005) centered++;
      largest = Math.max(largest, yaw);
    }
    assert.ok(centered > 70 && largest > 0.045 && largest < 0.32, sp.id);
  }
});

test('swan dips bend progressively up the throat on every LOD without flexing the bill', () => {
  const { man, lods } = asset(models.find(sp => sp.id === 'swan'));
  for (const g of lods) {
    const neck = [], mask = expressionMask(man, g), p = g.attributes.position.array;
    let bill = 0;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], amount = mask[i / 3 * 4];
      if (y > 0.8 && y < 1.08 && x < 0.08 && amount) neck.push({ y, amount });
      if (x > 0.30 && y > 0.93) { assert.equal(amount, 255); bill++; }
    }
    assert.ok(neck.length > 8 && bill > 5);
    neck.sort((a, b) => a.y - b.y);
    for (let i = 1; i < neck.length; i++) assert.ok(neck[i].amount >= neck[i - 1].amount);
  }
});
