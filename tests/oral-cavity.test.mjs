// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BufferAttribute, BufferGeometry } from 'three';
import { TEXTURED } from '../client/assets/chars/index.js';
import { fitMouth } from '../client/js/render/oral-cavity.js';

const asset = file => new URL('../client/assets/' + file, import.meta.url);
const manifest = name => JSON.parse(fs.readFileSync(asset(name + '.json')));
const keys = { position: 'pos', normal: 'nrm', uv: 'uv', aMask: 'mask', aJ: 'j', aW: 'w', aInfo: 'info',
  aCov: 'cov', aLimb: 'limb', aCol: 'col', aDeep: 'deep', index: 'idx' };

// Read only the selected level; the crowd bundles include all clothing and motion.
function mesh(file, level) {
  const fd = fs.openSync(asset(file), 'r'), g = new BufferGeometry();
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
  } finally { fs.closeSync(fd); }
}

function check(label, g, kind = '', man = null) {
  const n = g.attributes.position.count, before = g.index.count;
  const original = g.attributes.position, source = g.attributes.aInfo, keys = Object.keys(g.attributes);
  fitMouth(g, kind, man);
  assert.equal(g.userData.mouth?.start, n, label);
  const { position, aInfo, aMask, aW, aJ, aLimb } = g.attributes;
  assert.deepEqual(Object.keys(g.attributes), keys, label);
  assert.deepEqual(position.array.subarray(0, 3 * n), original.array, label);
  assert.ok(!source.array.some((x, i) => i % 3 === 1 && x < -2), label + ': source buffer changed');
  assert.ok(g.userData.tris === g.index.count / 3 && g.index.count < before + 1500 * 3, label);
  assert.ok(position.count < n + 1500 && !g.index.array.some(i => i >= position.count), label);
  for (const a of Object.values(g.attributes)) {
    assert.equal(a.count, position.count, label);
    assert.ok(a.array.subarray(n * a.itemSize).every(Number.isFinite), label);
  }
  if (!kind) assert.ok(!g.index.array.some(i => i < n && [4, 5].includes(aMask.array[4 * i + 1])), label + ': old filler');
  // Measure the actual surfaces along the centre, not their intended dimensions.
  const front = Array(5).fill(-Infinity), rim = new Set();
  const point = i => [position.getX(i), position.getY(i), position.getZ(i), aInfo.getZ(i)].join(',');
  for (let i = n; i < position.count; i++) {
    const part = -aInfo.getX(i);
    assert.ok(aInfo.getY(i) < -2 && aJ.getX(i) === 39 && aJ.getY(i) === 38, label);
    assert.equal(aW.array[i * 4] + aW.array[i * 4 + 1], 255, label);
    if (!part) rim.add(point(i));
    else assert.equal(aMask.getX(i), 0, label + ': interior must not select an outfit tint');
    if (part === 1 && !aLimb.getX(i)) { rim.delete(point(i)); continue; }
    if (part === 2) assert.equal(aLimb.getY(i), 0, label + ': upper teeth fixed to skull');
    if (part === 3 || part === 4) assert.ok(aLimb.getY(i) > 0, label + ': missing jaw travel');
    if (Math.abs(aInfo.getY(i) + 5) < .125) front[part] = Math.max(front[part], position.getZ(i));
  }
  assert.equal(rim.size, 0, label + ': lip edge not joined to lining');
  const [lip, back, upper, lower, tongue] = front;
  assert.ok(front.every(Number.isFinite) && lip > upper + .003 && upper > lower + .001 &&
    lower > tongue + .0005 && tongue > back + .004 && lip - back > .016, label + ': interior depth');
  const index = g.index;
  assert.equal(fitMouth(g, kind, man).index, index, label + ': second wearer rebuilt geometry');
}

for (const sex of ['female', 'male']) {
  test(sex + ': all modular heads have a joined mouth at near and close detail', () => {
    const man = manifest('crowd/' + sex);
    for (const [i, head] of man.parts.head.entries()) {
      check(sex + i, mesh('crowd/' + sex + '.bin', head.lods[0]));
      check(sex + i + ' close', mesh('crowd/' + man.close.file, head.close));
    }
  });
}

test('painted faces follow their individual seams; leave both opaque visors untouched', () => {
  for (const kind of ['male', 'female', ...TEXTURED]) {
    const file = 'chars/' + kind, man = manifest(file), g = mesh(file + '.bin', man.lods[0]);
    if (kind !== 'm12' && kind !== 'f12') check(kind, g, kind, man);
    else {
      const index = g.index;
      assert.equal(fitMouth(g, kind, man).index, index);
      assert.equal(g.userData.mouth, undefined);
    }
  }
});

test('recognise early untagged custom lips, but never cut a surface without a complete seam', () => {
  const h = manifest('crowd/female').parts.head[0];
  const g = mesh('crowd/female.bin', h.lods[0]);
  const incomplete = g.clone(), index = incomplete.index;
  incomplete.attributes.position.array.fill(0);
  assert.equal(fitMouth(incomplete).index, index);
  assert.equal(incomplete.userData.mouth, undefined);
  g.attributes.aMask.array.fill(0);
  check('old bake', g, '', { custom: {} });
});
