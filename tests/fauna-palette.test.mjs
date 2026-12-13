// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import './helpers/client-paths.mjs';

globalThis.window = { devicePixelRatio: 2 };
const { skinnedPack, coatsOf } = await import('../client/js/render/fauna-skinned.js');
const { GU } = await import('../client/js/render/scene.js');
delete globalThis.window;

function packFor(id) {
  const read = file => readFileSync(new URL('../' + file, import.meta.url));
  const sp = JSON.parse(read('shared/world-config/species/' + id + '.json'));
  const path = 'client' + sp.asset, man = JSON.parse(read(path));
  const b = read(path.replace(/\.json$/, '.bin'));
  const lods = man.lods.map(l => {
    const g = new T.BufferGeometry();
    for (const [name, key, width, type] of [
      ['position', 'pos', 3, Float32Array], ['normal', 'nrm', 3, Float32Array], ['uv', 'uv', 2, Float32Array],
      ['aSkin', 'skin', 4, Uint8Array], ['aWeight', 'weight', 4, Uint8Array],
    ]) g.setAttribute(name, new T.BufferAttribute(new type(b.buffer, b.byteOffset + l[key], l.verts * width), width, name === 'aWeight'));
    return g;
  });
  const A = { man, lods, conditioned: true, color: new T.Texture() };
  return skinnedPack(A, 4, new T.Scene(), id, coatsOf(sp, A));
}

test('wildlife: leave vertex slots free on 16-input devices, with or without gestures', () => {
  for (const id of ['white-tiger', 'horse', 'swan', 'eagle']) {
    const pack = packFor(id);
    for (const m of pack.meshes) {
      assert.ok(Object.keys(m.geometry.attributes).length + 4 <= 13, id + ' including instanceMatrix');
      assert.equal(m.geometry.attributes.aPrev.itemSize, 4);
    }
    const sh = { ...T.ShaderLib.standard, uniforms: {} };
    pack.meshes[0].material.onBeforeCompile(sh);
    assert.deepEqual(sh.uniforms.uCoats.value, pack.coats.flatMap(c => [c.body, c.hair, c.legs]));
    assert.match(sh.vertexShader, /invariant gl_Position/);
    assert.doesNotMatch(sh.vertexShader, /if\s*\([^)]*aParts/);
  }
});

test('outgoing rows and coat indices stay independent through fades, slot reuse and LOD swaps', () => {
  const pack = packFor('horse'), m = new T.Matrix4();
  GU.uTime.value = 0;
  const put = (coat, d, fade) => pack.put(m, coat, .25, 1, 2, d, fade ? [.5, 1, 1, -.1] : null, true);
  const attrs = pack.meshes.map(mesh => mesh.geometry.attributes.aPrev);
  pack.begin(); put(2, 4, true); put(1, 5, true); put(2, 50, false); pack.end();
  assert.ok(attrs[0].getX(0) > 0);
  assert.deepEqual([...attrs[0].array.slice(0, 3)], [...attrs[0].array.slice(4, 7)]);
  assert.deepEqual([attrs[0].getW(0), attrs[0].getW(1), attrs[1].getW(0)], [2, 1, 2]);
  const versions = attrs.map(a => a.version);
  pack.begin(); put(0, 3, false); put(2, 50, false); put(1, 150, true); pack.end();
  assert.deepEqual(attrs.map(a => a.getW(0)), [0, 2, 1]);
  assert.deepEqual(attrs.map((a, k) => a.version - versions[k]), [1, 0, 1]);
  pack.begin(); put(2, 3, true); put(1, 4, false); pack.end();
  assert.deepEqual([attrs[0].getW(0), attrs[0].getW(1)], [2, 1]);
  assert.equal(attrs[0].updateRanges[0].count, 8);
});
