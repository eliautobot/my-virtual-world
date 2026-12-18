// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ventColonies } from '../client/js/render/vent-colonies.js';

for (const lite of [false, true]) {
  const level = lite ? 'lite' : 'full';
  test(level + ' mineral colonies fit the instancing shader and triangle budgets', () => {
    for (const [name, g] of Object.entries(ventColonies(lite))) {
      const { position, normal, shape } = g.attributes;
      const triangles = g.index.count / 3;
      assert.ok(triangles > 0 && triangles <= (lite ? 499 : name === 'smoker' ? 1600 : 1400));
      assert.ok(g.boundingBox.min.y < 0 && g.boundingBox.max.y >= .99 && g.boundingBox.max.y < 1.08);
      assert.ok(g.boundingSphere.radius < 1.5);
      for (const [key, size] of Object.entries({position:3, normal:3, color:3, shape:2})) {
        const a = g.attributes[key];
        assert.equal(a.itemSize, size);
        assert.equal(a.count, position.count);
        assert.ok(a.array.every(Number.isFinite));
      }
      const mask = new Set(), n = new THREE.Vector3();
      let peak = 0;
      for (let i = 0; i < position.count; i++) {
        mask.add(shape.getX(i));
        peak = Math.max(peak, shape.getY(i));
        assert.ok(Math.abs(n.fromBufferAttribute(normal,i).length() - 1) < 1e-5);
      }
      assert.deepEqual(mask, new Set(name === 'smoker' ? [0] : [0,1]));
      assert.ok(peak > .2 && peak <= 1);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      const idx = g.index.array;
      assert.ok(idx.every(i => i < position.count));
      for (let i = 0; i < idx.length; i += 3) {
        a.fromBufferAttribute(position, idx[i]);
        b.fromBufferAttribute(position, idx[i+1]);
        c.fromBufferAttribute(position, idx[i+2]);
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-14);
        // No interpolation of the crystal mask across stone.
        assert.equal(shape.getX(idx[i]), shape.getX(idx[i+1]));
        assert.equal(shape.getX(idx[i]), shape.getX(idx[i+2]));
        if (shape.getX(idx[i])) {
          // A shared normal across adjacent facets would round the cut.
          a.fromBufferAttribute(normal, idx[i]);
          b.fromBufferAttribute(normal, idx[i+1]);
          c.fromBufferAttribute(normal, idx[i+2]);
          assert.ok(a.dot(b) > .99999 && a.dot(c) > .99999);
        }
      }
      g.dispose();
    }
  });

  test(level + ' central smoker has an open throat under the plume origin', () => {
    const { smoker, spire } = ventColonies(lite);
    const material = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    const mesh = new THREE.Mesh(smoker, material);
    const down = new THREE.Vector3(0,-1,0);
    function surface(x,z) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x,2,z), down);
      return ray.intersectObject(mesh)[0].point.y;
    }
    assert.ok(surface(0,0) < .82);
    for (let i = 0; i < 8; i++) {
      const a = i*Math.PI/4;
      assert.ok(surface(.044*Math.cos(a), .044*Math.sin(a)) < .9);
      assert.ok(surface(.16*Math.cos(a), .16*Math.sin(a)) > .9);
    }
    smoker.dispose(); spire.dispose(); material.dispose();
  });
}
