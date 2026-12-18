// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { shelfAnimal } from '../client/js/render/shelf-visitors.js';

test('longfin: close portrait stays one indexed draw through both full turns',()=>{
  const {geometry:g,animate}=shelfAnimal('batfish',false,true);
  const {position,normal,color}=g.attributes, index=g.index.array;
  assert.equal(g.groups.length,0);
  assert.ok(index.length/3>13000 && index.length/3<24000);
  assert.ok(color.array.every(c=>c>=0 && c<=1));
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  for (const bend of [-1,1]) {
    // The caudal blade approaches its lateral extrema at these phases.
    animate(bend===1 ? .71 : 1.39,1,bend,1);
    for (let i=0; i<position.count; i++) {
      assert.ok(g.boundingSphere.containsPoint(a.fromBufferAttribute(position,i)));
      assert.ok(Math.abs(a.fromBufferAttribute(normal,i).lengthSq()-1)<1e-5);
    }
    for (let i=0; i<index.length; i+=3) {
      a.fromBufferAttribute(position,index[i]);
      b.fromBufferAttribute(position,index[i+1]);
      c.fromBufferAttribute(position,index[i+2]);
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,'collapsed face');
    }
  }
  g.dispose();
});

test('longfin: rigid snout, relaxed sails and stronger tail strokes at every detail level',()=>{
  for (const [lite,ultra] of [[true,true],[false,false],[false,true]]) {
    const {geometry:g,animate}=shelfAnimal('batfish',lite,ultra);
    if (lite) assert.ok(g.index.count/3<=4000);
    const p=g.attributes.position.array, rest=p.slice();
    let tail=0, sail=0;
    for (let i=0; i<p.length; i+=3) {
      if (p[i+2]<p[tail+2]) tail=i;
      if (p[i+1]>p[sail+1]) sail=i;
    }
    let cruise=0, burst=0, wave=0;
    for (let step=0; step<=16; step++) {
      const t=step*.1;
      animate(t,0);
      cruise=Math.max(cruise,Math.abs(p[tail]));
      wave=Math.max(wave,Math.abs(p[sail]));
      animate(t,1,0,1);
      burst=Math.max(burst,Math.abs(p[tail]));
      for (let i=0; i<rest.length; i+=3) {
        if (rest[i+2]>.42) {
          assert.equal(p[i],rest[i]);
          assert.equal(p[i+1],rest[i+1]);
          assert.equal(p[i+2],rest[i+2]);
        }
      }
    }
    assert.ok(wave>.01 && wave<.05);
    assert.ok(cruise>.04 && cruise<.1);
    assert.ok(burst>cruise*1.3 && burst<.16);
    animate(.71,1,1,1);
    assert.ok(p[tail]>burst && p[tail]<.28);
    animate(1.39,1,-1,1);
    assert.ok(p[tail]<-burst && p[tail]>-.28);
    g.dispose();
  }
});
