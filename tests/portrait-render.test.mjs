// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BufferAttribute, BufferGeometry } from 'three';
import { fitMouth } from '../client/js/render/oral-cavity.js';
import { applySurface, readSurfaces } from '../client/js/render/portrait-skin.js';
import { crowdGroom } from '../client/js/render/crowd-hair.js';
import { portraitCuts } from '../client/js/builder/portrait-cuts.js';

const asset = (file) => new URL('../client/assets/' + file, import.meta.url);
const manifest = (name) => JSON.parse(fs.readFileSync(asset(name + '.json')));
const keys = {
  position: 'pos',
  normal: 'nrm',
  uv: 'uv',
  aMask: 'mask',
  aJ: 'j',
  aW: 'w',
  aInfo: 'info',
  aCov: 'cov',
  aLimb: 'limb',
  aCol: 'col',
  aDeep: 'deep',
  index: 'idx',
};

// Read only the selected level; the crowd bundles include all clothing and motion.
function mesh(file, level) {
  const fd = fs.openSync(asset(file), 'r'),
    g = new BufferGeometry();
  try {
    for (const [name, key] of Object.entries(keys)) {
      const d = level[key];
      if (!d) continue;
      const ArrayType = { float32: Float32Array, uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array }[d.type];
      const data = new ArrayType(d.len / ArrayType.BYTES_PER_ELEMENT);
      assert.equal(fs.readSync(fd, data, 0, d.len, d.off), d.len);
      if (key === 'idx') g.setIndex(new BufferAttribute(data, 1));
      else g.setAttribute(name, new BufferAttribute(data, d.shape[1], d.type === 'uint8' && key !== 'j'));
    }
    return g;
  } finally {
    fs.closeSync(fd);
  }
}

const slots = {
  male: [
    [1, 3, 'Textured side sweep'],
    [5, 12, 'Coil taper'],
    [14, 33, 'Curtain flow'],
    [7, 17, 'Brushed back'],
  ],
  female: [
    [13, 31, 'Curtain waves'],
    [9, 21, 'Soft high bun'],
    [0, 1, 'Side-swept bob'],
    [6, 14, 'Layered curls'],
  ],
};

for (const sex of ['male', 'female']) {
  test(sex + ': studio IDs and the saved crowd picks agree, with fibre detail only up close', async () => {
    const man = manifest('crowd/' + sex);
    for (const [slot, id, label] of slots[sex]) {
      assert.equal(man.made.picks.hair[slot], id);
      assert.equal(portraitCuts[sex][id].name, label);
      const pick = man.kind + '|hair|' + slot;
      const [g] = await crowdGroom(pick + '|c', man);
      const { position, uv, aDeep, aLimb } = g.attributes;
      assert.equal(g.userData.fibres, true);
      assert.equal(g.userData.groom, id);
      assert.equal(position.count, aDeep.count);
      assert.equal(position.count, aLimb.count);
      assert.ok(uv.array.every((u, i) => i % 2 === 0 || (u >= -3.5 && u <= -2.5)));
      assert.ok(aDeep.array.every(Number.isFinite) && aDeep.array.some((v) => v > 0.6));
      assert.ok(aLimb.array.every(Number.isFinite));
      assert.equal(aLimb.getX(0) === -3, sex === 'female');
      assert.ok((await crowdGroom(pick, man)).every((m) => !m.userData.fibres));
    }
  });

  test(sex + ': all head levels match the bake; preserve eyes, brows, mouth interior and rig', () => {
    const man = manifest('crowd/' + sex);
    for (const close of [true, false]) {
      const name = sex + (close ? '-close' : '');
      const bytes = fs.readFileSync(asset('portraits/' + name + '-v1.bin'));
      const pack = readSurfaces(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      let levels = 0;
      for (const part of man.parts.head) {
        const list = close ? [part.close] : part.lods;
        for (const [i, level] of list.entries()) {
          const g = mesh('crowd/' + name + '.bin', level);
          if (i === 0) fitMouth(g);
          const { aCol, aMask, aLimb, position, aJ, aW, aInfo } = g.attributes;
          assert.ok(applySurface(g, pack), name + ' vertex count ' + position.count);
          const a = g.attributes;
          assert.equal(a.position, position);
          assert.equal(a.aJ, aJ);
          assert.equal(a.aW, aW);
          assert.equal(a.aMask, aMask);
          assert.equal(a.aInfo, aInfo);
          let pigment = 0,
            lips = 0;
          for (let j = 0; j < position.count; j++) {
            const skin = aMask.array[j * 4] === 1,
              role = aMask.array[j * 4 + 1];
            for (let c = 0; c < 4; c++)
              if (aCol.array[j * 4 + c] !== a.aCol.array[j * 4 + c]) {
                if (!skin || aInfo.array[3 * j] < 0) assert.fail('non-skin colour changed');
                pigment++;
              }
            if (aLimb.getX(j) !== a.aLimb.getX(j)) assert.fail('changed lid');
            if (aLimb.getY(j) !== a.aLimb.getY(j)) {
              if (!skin || (role !== 2 && role !== 3)) assert.fail('changed non-lip vertex');
              lips++;
            }
          }
          if (!i) assert.ok(pigment > 0 && lips > 0);
          const once = a.aCol;
          assert.ok(applySurface(g, pack));
          assert.equal(g.attributes.aCol, once);
          levels++;
        }
      }
      assert.equal(levels, pack.size);
    }
  });
}

test('invalid portrait data cannot overwrite the original attributes', () => {
  const g = mesh('crowd/female.bin', manifest('crowd/female').parts.head[0].lods[1]);
  const { aCol, aLimb } = g.attributes;
  assert.throws(() => readSurfaces(new ArrayBuffer(5)));
  assert.equal(applySurface(g, new Map()), false);
  assert.equal(g.attributes.aCol, aCol);
  assert.equal(g.attributes.aLimb, aLimb);
});
