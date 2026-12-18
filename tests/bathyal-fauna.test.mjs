// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamicDrawUsage, Vector3 } from 'three';
import { bathyalAnimal } from '../client/js/render/bathyal-fauna.js';

function checkPose(g, walker) {
  const { position, normal } = g.attributes;
  const p = new Vector3(), n = new Vector3();
  let low = Infinity;
  for (let j = 0; j < position.count; j++) {
    p.fromBufferAttribute(position, j);
    n.fromBufferAttribute(normal, j);
    assert.ok(g.boundingSphere.containsPoint(p), 'finite pose inside culling bounds');
    assert.ok(Math.abs(n.lengthSq()-1) < 1e-5, 'unit normal');
    low = Math.min(low,p.y);
  }
  if (walker) assert.equal(low, 0, 'at least one foot grounded, none submerged');
}

for (const id of ['chimaera', 'isopod', 'dumbo']) {
  for (const lite of [false, true]) {
    test(`${id} (${lite ? 'lite' : 'near'}): single indexed animal, correct scale and pose budgets`, () => {
      const { geometry:g, animate } = bathyalAnimal(id,lite);
      const { position, normal, color, glow } = g.attributes;
      assert.ok(g.isBufferGeometry && g.groups.length === 0);
      assert.equal(g.index.count%3, 0);
      const tris = g.index.count/3;
      assert.ok(lite ? tris>=2000 && tris<=4000 : tris>=5000 && tris<=11000);
      assert.ok(g.index.array.every(i => i < position.count));
      for (const attr of [position,normal,color,glow]) {
        assert.equal(attr.count, position.count);
        assert.equal(attr.itemSize, attr===glow ? 1 : 3);
        assert.ok(attr.array instanceof Float32Array);
      }
      assert.ok(color.array.every(v => v>=0 && Number.isFinite(v)));
      assert.ok(glow.array.every(v => v===0), 'no invented light organs');
      assert.equal(position.usage, DynamicDrawUsage);
      assert.equal(normal.usage, DynamicDrawUsage);
      const axis = id==='dumbo' ? 'y' : 'z';
      g.computeBoundingBox();
      assert.ok(Math.abs(g.boundingBox.max[axis]-.5) < .01);
      assert.ok(Math.abs(g.boundingBox.min[axis]+.5) < .01);
      checkPose(g,id==='isopod');
      const pos = position.array, norm = normal.array;
      for (let j=0; j<7; j++) {
        animate(j*.31, 1, j%2 ? -1 : 1, j%3 ? 1 : 0);
        checkPose(g,id==='isopod');
      }
      assert.equal(pos, g.attributes.position.array);
      assert.equal(norm, g.attributes.normal.array);
      assert.equal(color.version, 0);
      assert.equal(glow.version, 0);
      assert.ok(position.version >= 7 && normal.version >= 7);
      const reference = g.clone();
      reference.computeVertexNormals();
      const expected = reference.attributes.normal.array;
      assert.ok(norm.every((v,i) => Math.abs(v-expected[i]) < 1e-4));
      reference.dispose();
      g.dispose();
    });
  }

  test(`${id}: independent instances, absolute time and moving anatomical landmarks`, () => {
    const a = bathyalAnimal(id), b = bathyalAnimal(id);
    const rest = b.geometry.attributes.position.array, p = a.geometry.attributes.position.array;
    assert.notEqual(rest,p);
    assert.deepEqual(rest,p);
    a.animate(.44,.8,-.7,.4);
    const snapshot = p.slice();
    a.animate(97,0,1,1);
    assert.notDeepEqual(snapshot, p);
    a.animate(.44,.8,-.7,.4);
    assert.deepEqual(snapshot,p);
    const motion = predicate => {
      let peak = 0;
      for (let i=0; i<p.length; i+=3) {
        const x=rest[i], y=rest[i+1], z=rest[i+2];
        if (predicate(Math.abs(x),y,z)) peak = Math.max(peak,Math.hypot(p[i]-x,p[i+1]-y,p[i+2]-z));
      }
      return peak;
    };
    if (id==='isopod') {
      assert.ok(motion((x,y) => y===0) > .02, 'walking claws');
      assert.ok(motion((x,y,z) => z>.45) > .02, 'probing antennae');
      assert.equal(motion((x,y) => y>.23), 0, 'stable carapace');
    } else if (id==='chimaera') {
      assert.ok(motion(x => x>.24) > .05, 'pectorals');
      assert.ok(motion((x,y,z) => z<-.25) > .03, 'tail');
      assert.equal(motion((x,y,z) => z>.38), 0, 'stable cranium');
    } else {
      assert.ok(motion((x,y) => y>.15 && x>.32) > .05, 'ear fins');
      assert.ok(motion((x,y) => y<-.38) > .04, 'web and arms');
      assert.ok(motion((x,y) => y>.44) > .004, 'mantle breathing');
    }
    a.geometry.dispose();
    b.geometry.dispose();
  });
}
