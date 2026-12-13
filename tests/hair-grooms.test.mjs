// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { hairShape } from '../client/js/builder/groom.js';
import { groomMesh } from '../client/js/builder/groom-shade.js';
import { crowdGroom } from '../client/js/render/crowd-hair.js';

const budget = [180, 650, 1290, 8600];
const fingerprint = g => createHash('sha256').update(g.position).digest('hex');

for (const female of [false, true]) test((female ? 'Women' : 'Men') + ': distinct, fitted cuts at all four distances', () => {
  const seen = new Set();
  for (let style = 0; style <= 34; style++) {
    if (style === 24) continue; // android equipment
    let close;
    for (let q = 3; q >= 0; --q) {
      const raw = hairShape(female, style, q);
      const { position, tone, index, uv, weights, joints } = raw, n = tone.length;
      const msg = [female, style, q].join('/');
      assert.ok(n > 70 && n <= budget[q], msg);
      assert.equal(index.length % 3, 0);
      assert.ok(index.every(v => v < n) && index.length > n * 3, msg);
      assert.equal(position.length, n * 3);
      assert.equal(uv.length, n * 2);
      assert.ok(uv.every((v, i) => i % 2 ? (v >= -3.5 && v <= -2.5) || (v >= -2.25 && v <= -1.25) : Math.abs(v) < 4), msg);
      assert.ok(position.every(Number.isFinite) && tone.every(v => v > 0 && v < 2), msg);
      const g = groomMesh(raw);
      g.computeBoundingBox();
      const { min, max } = g.boundingBox;
      assert.ok(min.y > .70 && min.y < .915 && max.y >= .997 && max.y < 1.08, msg);
      assert.ok(min.x > -.123 && max.x < .123 && min.z > -.14 && max.z < .13, msg);
      assert.ok(g.attributes.normal.array.every(Number.isFinite), msg);
      if (q === 3) {
        close = g.boundingBox;
        seen.add(fingerprint(raw));
      } else if (q === 2) {
        for (const key of ['min', 'max']) for (const axis of ['x', 'y', 'z'])
          assert.ok(Math.abs(close[key][axis] - g.boundingBox[key][axis]) < .02, msg);
      }
      for (let i = 0; i < n; ++i) {
        const k = 4 * i;
        if (joints[k] !== 39 || joints[k + 1] !== 38 || joints[k + 2] !== 13 ||
            !(Math.abs(weights[k] + weights[k + 1] + weights[k + 2] - 1) < 1e-6) ||
            (position[i * 3 + 1] > .866 && weights[k] !== 1)) assert.fail(msg + ' skinning');
      }
    }
  }
  assert.equal(seen.size, 34); // includes two older men's IDs hidden by the picker
  for (const style of [-1, 24, 35, 1.5]) assert.equal(hairShape(female, style), null);
});

test('Crowd pick maps to its actual creator cut, including its worker and fallback paths', async () => {
  const names = [];
  names[13] = 'mixamorig:Spine2'; names[38] = 'mixamorig:Neck'; names[39] = 'mixamorig:Head';
  const man = { kind: 'crowd_f', bones: 65, scale: 1.75, names, keys: ['skin', 'hair'],
    crowd: true, tints: { hair: [.39, .25, .14] }, made: { picks: { hair: [31, 24] } } };
  const calls = [];
  const viaWorker = async ({ op, female, style, levels }) => {
    calls.push([op, female, style, levels]);
    return { shapes: levels.map(q => hairShape(female, style, q)) };
  };
  const [close] = await crowdGroom('crowd_f|hair|0|c', man, viaWorker);
  const lods = await crowdGroom('crowd_f|hair|0', man, viaWorker);
  const fallback = await crowdGroom('crowd_f|hair|0', man);
  assert.deepEqual(calls, [['groom', true, 31, [3]], ['groom', true, 31, [2, 1, 0]]]);
  assert.equal(lods.length, 3);
  assert.deepEqual(lods[0].attributes.position.array, fallback[0].attributes.position.array);
  const raw = hairShape(true, 31);
  assert.deepEqual(raw.uv, close.attributes.uv.array);
  assert.equal(close.attributes.position.getY(0), Math.fround(raw.position[1] * man.scale));
  assert.ok(close.attributes.aW.array.some((w, i) => i % 4 === 2 && w > 0));
  for (const g of [close, ...lods]) {
    const a = g.attributes, w = a.aW.array;
    assert.equal(g.userData.groom, 31);
    assert.equal(a.aMask.array[0], 2);
    assert.equal(a.aCol.array[3] & 3, 0);
    for (const v of Object.values(a)) assert.equal(v.count, a.position.count);
    for (let k = 0; k < w.length; k += 4) assert.equal(w[k] + w[k + 1] + w[k + 2], 255);
  }
  assert.equal(await crowdGroom('crowd_f|hair|1', man), null);
  assert.equal(await crowdGroom('crowd_f|hair|0', { ...man, made: null }), null);
  assert.equal(await crowdGroom('crowd_f|hair|0', { ...man, bones: 32 }), null);
  assert.equal(await crowdGroom('crowd_f|head|0', man), null);
});
