// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { branchCanopy, canopyMap } from '../client/js/render/branch-canopy.js';

const heights = { tree: 6.87, tree2: 9.2, birch: 8.27, conifer: 9.24, bush: 1.13 };

test('one linear cutout atlas: four perforated sprays retain readable coverage at distance', () => {
  const texture = canopyMap();
  assert.equal(canopyMap(), texture);
  assert.equal(texture.generateMipmaps, false);
  assert.equal(texture.mipmaps[0].data, texture.image.data);
  let size = texture.image.width;
  for (const { data, width, height } of texture.mipmaps) {
    assert.equal(width, size); assert.equal(height, size);
    assert.equal(data.length, 4 * size * size);
    if (size >= 12) {
      const hits = [0, 0, 0, 0], half = size / 2;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (data[(y * size + x) * 4 + 3] >= 108) hits[(y >= half ? 2 : 0) + (x >= half ? 1 : 0)]++;
      }
      for (const count of hits) assert.ok(count > half * half * 0.24 && count < half * half * 0.71);
    }
    size >>= 1;
  }
  assert.equal(size, 0);
});

test('layered trees: rooted, deterministic, bounded, and free of collapsed triangles', () => {
  const p = new Vector3(), q = new Vector3(), r = new Vector3();
  for (const [kind, height] of Object.entries(heights)) {
    const close = branchCanopy(kind, 'close'), mid = branchCanopy(kind, 'mid');
    assert.ok(Math.abs(close.boundingBox.max.y - mid.boundingBox.max.y) < 0.2, kind);
    assert.ok(close.index.count / 3 <= 1700 && mid.index.count / 3 <= 350, kind);
    assert.ok(mid.index.count < close.index.count * 0.33, kind);
    for (const [band, g] of Object.entries({ close, mid })) {
      const label = kind + '/' + band;
      assert.ok(Math.abs(g.boundingBox.max.y - height) < 0.23 && g.boundingBox.min.y < 0, label);
      const replay = branchCanopy(kind, band);
      assert.deepEqual(g.index.array, replay.index.array, label);
      for (const [name, a] of Object.entries(g.attributes)) assert.deepEqual(a.array, replay.attributes[name].array, label);
      const { position, normal } = g.attributes;
      for (let i = 0; i < position.count; i++) assert.ok(Math.abs(p.fromBufferAttribute(normal, i).length() - 1) < 0.01, label);
      for (let i = 0; i < g.index.count; i += 3) {
        p.fromBufferAttribute(position, g.index.getX(i));
        q.fromBufferAttribute(position, g.index.getX(i + 1));
        r.fromBufferAttribute(position, g.index.getX(i + 2));
        assert.ok(q.sub(p).cross(r.sub(p)).lengthSq() > 1e-18, label);
      }
    }
  }
});

test('canopy shader masks: wood samples opaque white, leaves span their own UVs, never blend the two', () => {
  const { data, width } = canopyMap().image;
  for (const kind of Object.keys(heights)) for (const band of ['close', 'mid']) {
    const g = branchCanopy(kind, band).clone(), { uv, aTint } = g.attributes;
    let wood = 0, leaves = 0;
    for (let i = 0; i < g.index.count; i += 3) {
      const [a, b, c] = g.index.array.subarray(i, i + 3);
      const u = uv.getX(a), v = uv.getY(a), flag = aTint.getX(a);
      assert.equal(flag, aTint.getX(b)); assert.equal(flag, aTint.getX(c));
      if (flag === 1) {
        const area = (uv.getX(b) - u) * (uv.getY(c) - v) - (uv.getX(c) - u) * (uv.getY(b) - v);
        assert.ok(Math.abs(area) > 0.01);
        leaves++;
      } else {
        assert.equal(flag, 0);
        const k = 4 * (Math.floor(v * width) * width + Math.floor(u * width));
        assert.equal(data[k] + data[k + 1] + data[k + 2] + data[k + 3], 4 * 255);
        wood++;
      }
    }
    assert.ok(wood >= 30 && leaves >= 80, kind);
  }
});
