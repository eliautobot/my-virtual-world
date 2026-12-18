// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { twilightAnimal } from '../client/js/render/twilight-visitors.js';

const visitors = ['lionfish', 'sunfish', 'oarfish'];

function checkPose(g) {
  const { position, normal } = g.attributes;
  const v = new Vector3();
  for (let i=0; i<position.count; i++) {
    assert.ok(g.boundingSphere.containsPoint(v.fromBufferAttribute(position,i)));
    assert.ok(Math.abs(v.fromBufferAttribute(normal,i).lengthSq()-1) < 1e-5);
  }
}

for (const id of visitors) for (const lite of [false,true]) {
  const name = id + (lite ? ' lite' : ' hero');
  test(name + ': single indexed, unit-length skin within budget', () => {
    const { geometry: g } = twilightAnimal(id,lite);
    const { position, color, glow } = g.attributes;
    assert.ok(g.isBufferGeometry && g.index && g.groups.length === 0);
    const triangles = g.index.count / 3;
    assert.ok(lite ? triangles >= 2000 && triangles <= 4000 : triangles >= 5000 && triangles <= 11000);
    for (const attr of [position,g.attributes.normal,color,glow]) {
      assert.ok(attr.array instanceof Float32Array);
      assert.equal(attr.count,position.count);
      assert.equal(attr.itemSize,attr === glow ? 1 : 3);
    }
    assert.ok(color.array.every(c => c >= 0 && c <= 1));
    assert.ok(glow.array.every(c => c === 0));
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.abs(min.z+.5) < .002 && Math.abs(max.z-.5) < .002);
    if (id === 'sunfish') assert.ok(max.y > .7 && min.y < -.7);
    if (id === 'lionfish') assert.ok(max.x > .4 && min.x < -.4);
    if (id === 'oarfish') assert.ok(max.x < .06 && min.y < -.11);
    checkPose(g);
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    const index = g.index.array;
    assert.ok(index.every(v => v < position.count));
    for (let i=0; i<index.length; i+=3) {
      a.fromBufferAttribute(position,index[i]);
      b.fromBufferAttribute(position,index[i+1]);
      c.fromBufferAttribute(position,index[i+2]);
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-16, 'collapsed face');
    }
    g.dispose();
  });

  test(name + ': time-seekable in-place deformation and stable lighting', () => {
    const { geometry: g, animate } = twilightAnimal(id,lite);
    const { position, normal, color } = g.attributes;
    const p = position.array, n = normal.array;
    const pigments = color.array.slice();
    animate(.25,.9,0,.1);
    const pose = p.slice(), lighting = n.slice();
    animate(1.19,.9,0,.1);
    // Sample the independently moving fan, tall foil or crimson crown.
    let flex = 0;
    for (let i=0; i<p.length; i+=3) {
      const fin = id === 'lionfish' ? pose[i] > .31 : pose[i+1] > (id === 'sunfish' ? .52 : .067);
      if (fin) flex = Math.max(flex,Math.abs(pose[i]-p[i]),Math.abs(pose[i+1]-p[i+1]));
    }
    assert.ok(flex > .01);
    assert.notDeepEqual(n,lighting);
    for (const turn of [-1,1]) {
      animate(330.28,1,turn,1);
      checkPose(g);
    }
    animate(.25,.9,0,.1);
    assert.equal(position.array,p);
    assert.equal(normal.array,n);
    assert.ok(position.version >= 5 && normal.version >= 5);
    assert.deepEqual(p,pose);
    assert.deepEqual(n,lighting);
    assert.deepEqual(color.array,pigments);
    g.dispose();
  });
}

test('two visitors can occupy independent phases', () => {
  const a = twilightAnimal('oarfish'), b = twilightAnimal('oarfish');
  const resting = b.geometry.attributes.position.array.slice();
  a.animate(3.2);
  assert.notDeepEqual(a.geometry.attributes.position.array,resting);
  assert.deepEqual(b.geometry.attributes.position.array,resting);
  a.geometry.dispose();
  b.geometry.dispose();
});
