// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { trimSwimmer } from '../client/js/render/fauna-trim.js';

function asset(id) {
  const read = ext => readFileSync(new URL(`../client/assets/fauna/${id}/${id}.${ext}`, import.meta.url));
  const man = JSON.parse(read('json')), bytes = read('bin');
  const at = (T, offset, n) => new T(bytes.buffer, bytes.byteOffset + offset, n);
  const rows = at(Float32Array, man.anim.offset, man.anim.frames * man.bones.length * 12);
  const lods = man.lods.map(l => ({
    attributes: {
      position: { array: at(Float32Array, l.pos, l.verts * 3) },
      aSkin: { array: at(Uint8Array, l.skin, l.verts * 4) },
      aWeight: { array: at(Uint8Array, l.weight, l.verts * 4) },
    },
    index: at(l.indexType === 'u16' ? Uint16Array : Uint32Array, l.index, l.tris * 3),
  }));
  return { man, rows, lods, bytes };
}

// Reproduce exactly what a skin row does to the vertices. Bone axes alone are
// misleading here: the otter's muzzle is already turned in bind space.
function pose({ man, rows, lods }, frame, out) {
  const { position, aSkin, aWeight } = lods[0].attributes;
  const p = position.array, s = aSkin.array, w = aWeight.array;
  out.fill(0);
  for (let i = 0, j = 0; j < p.length; i += 4, j += 3) {
    for (let k = i; k < i + 4; k++) {
      if (!w[k]) continue;
      let a = (frame * man.bones.length + s[k]) * 12;
      for (let d = j; d < j + 3; d++, a += 4) {
        out[d] += w[k] / 255 * (p[j] * rows[a] + p[j + 1] * rows[a + 1] + p[j + 2] * rows[a + 2] + rows[a + 3]);
      }
    }
  }
}

function length(p, a, b) {
  return Math.sqrt((p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2);
}

for (const id of ['otter', 'seaturtle', 'alligator', 'dolphin', 'jellyfish', 'manta', 'eagle', 'hawk', 'parrot']) {
  test(id + ': continuous skin across the fast stroke and all LODs keep four valid weights', () => {
    const a = asset(id), { man, rows, lods } = a;
    assert.ok(trimSwimmer(man, rows, lods));
    const copy = Buffer.from(a.bytes);
    assert.equal(trimSwimmer(man, rows, lods), false);
    assert.ok(copy.equals(a.bytes), 'preparing a second batch must not rotate a model twice');
    for (const { attributes } of lods) {
      const w = attributes.aWeight.array;
      assert.ok(attributes.aSkin.array.every(j => j < man.bones.length));
      for (let k = 0; k < w.length; k += 4) assert.equal(w[k] + w[k + 1] + w[k + 2] + w[k + 3], 255);
    }

    // The old hard cuts stretched adjacent vertices by up to 26% of the
    // animal's entire length. Check the actual short edges, including UV seams.
    const p = lods[0].attributes.position.array, t = lods[0].index;
    const short = [], q = new Float32Array(p.length);
    for (let k = 0; k < t.length; k++) {
      const u = 3 * t[k], v = 3 * t[k % 3 === 2 ? k - 2 : k + 1], len = length(p, u, v);
      if (len < .02) short.push(u, v, len);
    }
    const clip = man.clips.fly || man.clips.run;
    for (let frame = clip.start; frame < clip.start + clip.frames; frame++) {
      pose(a, frame, q);
      let peak = 0;
      for (let k = 0; k < short.length; k += 3) peak = Math.max(peak, length(q, short[k], short[k + 1]) - short[k + 2]);
      assert.ok(peak < .03, `edge stretched by ${peak} at frame ${frame}`);
    }
  });
}

test('the otter and dolphin face forward throughout their loops', () => {
  // LOD0 landmarks: two eye centres and the tip of the nose/bill.
  for (const [id, l, r, n] of [['otter', 221, 1029, 273], ['dolphin', 1953, 1844, 195]]) {
    const a = asset(id), { man, rows, lods } = a, q = new Float32Array(man.lods[0].verts * 3);
    trimSwimmer(man, rows, lods);
    for (let f = 0; f < man.anim.frames; f++) {
      pose(a, f, q);
      const axis = k => q[n * 3 + k] - (q[l * 3 + k] + q[r * 3 + k]) / 2;
      assert.ok(Math.abs(Math.atan2(axis(2), axis(0))) < .035, id + ' eyes to nose within two degrees');
      assert.ok(Math.abs(q[n * 3 + 2]) < .01, id + ' nose over centre line');
    }
  }
});

test('leave other models and unknown rig layouts byte-for-byte alone', () => {
  for (const id of ['shark', 'marlin', 'whale', 'duck', 'hawk']) {
    const { man, rows, lods, bytes } = asset(id), copy = Buffer.from(bytes);
    if (id === 'hawk') man.bones.reverse();
    assert.equal(trimSwimmer(man, rows, lods), false);
    assert.ok(copy.equals(bytes));
  }
});
