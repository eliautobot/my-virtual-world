// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { twilightGarden } from '../client/js/render/twilight-garden.js';

test('close garden stays instanced, rooted and in scale with the standard garden', () => {
  const standard = twilightGarden(), close = twilightGarden(false,true);
  const limits = {veil:14000, bell:11000, polyp:6000, spring:5600, kelp:5200, grass:1500};
  const a = new THREE.Vector3(), b = a.clone(), c = a.clone();
  for (const [name, max] of Object.entries(limits)) {
    const g = close[name], base = standard[name];
    const {position, normal, shape} = g.attributes;
    assert.ok(g.index.array instanceof Uint16Array, name);
    assert.ok(g.index.count > base.index.count && g.index.count <= 3*max, name);
    g.computeBoundingBox();
    base.computeBoundingBox();
    assert.ok(Math.abs(g.boundingBox.max.y-base.boundingBox.max.y) < .02, name);
    for (const [key, attr] of Object.entries(base.attributes)) {
      assert.equal(g.attributes[key].itemSize,attr.itemSize);
      assert.equal(g.attributes[key].count,position.count);
      assert.ok(g.attributes[key].array.every(Number.isFinite), name);
    }
    assert.ok(shape.array.every(w => w >= 0 && w <= 1), name);
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) <= 0) assert.equal(shape.getX(i),0,name);
      assert.ok(Math.abs(a.fromBufferAttribute(normal,i).length()-1) < 1e-5, name);
    }
    for (let i = 0; i < g.index.count; i += 3) {
      a.fromBufferAttribute(position,g.index.getX(i));
      b.fromBufferAttribute(position,g.index.getX(i+1));
      c.fromBufferAttribute(position,g.index.getX(i+2));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-12, name);
    }
    g.dispose();
    base.dispose();
  }
});

test('close spring and unoccupied worm tube have recessed throats and solid rims', () => {
  const close = twilightGarden(false,true);
  const mat = new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const ray = new THREE.Raycaster();
  // Sample just below each lip. The fifth worm tube has no feather crown.
  for (const [g,x,y,z,bore,thickness] of [
    [close.spring,0,.69,0,.105,.045],
    [close.bell,.464*Math.cos(9.6),.415,.464*Math.sin(9.6),.02,.01]
  ]) {
    const mesh = new THREE.Mesh(g,mat);
    ray.set(new THREE.Vector3(x,y+.11,z),new THREE.Vector3(0,-1,0));
    const [floor] = ray.intersectObject(mesh);
    assert.ok(floor && floor.point.y < y-.03);
    for (let j = 0; j < 8; j++) {
      const a = (j+.25)*Math.PI/4;
      ray.set(new THREE.Vector3(x,y,z),new THREE.Vector3(Math.cos(a),0,Math.sin(a)));
      const [inner, outer] = ray.intersectObject(mesh);
      assert.ok(inner && inner.distance > bore && inner.distance < 2*bore);
      assert.ok(outer && outer.distance-inner.distance > thickness);
    }
  }
  mat.dispose();
  for (const g of Object.values(close)) g.dispose();
});
