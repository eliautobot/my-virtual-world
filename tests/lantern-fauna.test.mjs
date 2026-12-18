// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamicDrawUsage, Vector3 } from 'three';
import { lanternAnimal } from '../client/js/render/lantern-fauna.js';

function verifyPose(g) {
  const { position,normal,glow } = g.attributes;
  const point=new Vector3();
  for (let i=0;i<position.count;i++) {
    point.fromBufferAttribute(position,i);
    assert.ok(g.boundingSphere.containsPoint(point), 'finite, inside culling bounds');
    point.fromBufferAttribute(normal,i);
    assert.ok(Math.abs(point.lengthSq()-1)<1e-5, 'normal remains unit length');
    const l=glow.getX(i);
    assert.ok(l===0 || (l>=.1 && l<=1), 'light restricted to luminous tissue');
  }
}

for (const id of ['viperfish','comb','siphon']) {
  for (const lite of [false,true]) {
    test(`${id}, ${lite?'lite':'near'}: single indexed mesh, bounded deformation and emission`,()=>{
      const { geometry:g,animate }=lanternAnimal(id,lite);
      const { position,normal,color,glow }=g.attributes;
      assert.ok(g.isBufferGeometry && !g.groups.length);
      const tris=g.index.count/3;
      assert.ok(Number.isInteger(tris));
      assert.ok(lite ? tris>=2000 && tris<=4000 : tris>=5000 && tris<=11000);
      assert.ok(g.index.array.every(i=>i<position.count));
      const attributes=[position,normal,color,glow];
      const buffers=attributes.map(a=>a.array), versions=attributes.map(a=>a.version);
      for (const a of attributes) {
        assert.ok(a.array instanceof Float32Array);
        assert.equal(a.count,position.count);
        assert.equal(a.itemSize,a===glow ? 1 : 3);
        if (a!==color) assert.equal(a.usage,DynamicDrawUsage);
      }
      assert.ok(color.array.every(c=>Number.isFinite(c) && c>=0));
      const lit=glow.array.filter(l=>l>0).length;
      assert.ok(lit>0 && lit<glow.count/2);
      const axis=id==='viperfish'?'z':'y';
      g.computeBoundingBox();
      assert.ok(Math.abs(g.boundingBox.min[axis]+.5)<.01);
      assert.ok(Math.abs(g.boundingBox.max[axis]-.5)<.01);
      verifyPose(g);
      for (let i=0;i<7;i++) {
        animate(i*.69,1,i%2?1:-1,i%3?1:0);
        verifyPose(g);
      }
      attributes.forEach((a,i)=>{
        assert.equal(a.array,buffers[i]);
        assert.equal(a.version-versions[i],a===color ? 0 : 7);
      });
      const reference=g.clone();
      reference.computeVertexNormals();
      const expected=reference.attributes.normal.array;
      assert.ok(normal.array.every((v,i)=>Math.abs(v-expected[i])<1e-4));
      reference.dispose();
      g.dispose();
    });
  }

  test(`${id}: instance-local, absolute-time articulation and pulse`,()=>{
    const a=lanternAnimal(id), b=lanternAnimal(id);
    const { position,glow }=a.geometry.attributes;
    const rest=b.geometry.attributes.position.array, base=b.geometry.attributes.glow.array;
    assert.deepEqual(position.array,rest);
    assert.notEqual(position.array,rest);
    assert.notEqual(glow.array,base);
    a.animate(.55,.81,-.7,.6);
    const p=position.array.slice(), l=glow.array.slice();
    a.animate(.92,.81,-.7,.6);
    assert.notDeepEqual(p,position.array);
    assert.notDeepEqual(l,glow.array);
    assert.ok(l.some((v,i)=>v>glow.array[i]) && l.some((v,i)=>v<glow.array[i]), 'asynchronous pulses');
    a.animate(300,0,1,1);
    a.animate(.55,.81,-.7,.6);
    assert.deepEqual(p,position.array);
    assert.deepEqual(l,glow.array);
    assert.ok(l.every((v,i)=>(v>0)===(base[i]>0)));
    function travel(where) {
      let peak=0;
      for (let i=0;i<p.length;i+=3) {
        const x=rest[i], y=rest[i+1], z=rest[i+2];
        if (where(x,y,z,l[i/3])) peak=Math.max(peak,Math.hypot(p[i]-x,p[i+1]-y,p[i+2]-z));
      }
      return peak;
    }
    if (id==='viperfish') {
      assert.ok(travel((x,y,z)=>z<-.4)>.04,'caudal thrust');
      assert.ok(travel((x,y,z,g)=>y>.16 && g>0)>.01,'luminous dorsal ray');
      assert.ok(travel((x,y,z)=>z>.45 && y<-.07)>.002,'jaw hinge');
      assert.equal(travel((x,y,z)=>Math.abs(x)>.068 && z>.36 && y>.01),0,'fixed cornea');
    } else if (id==='comb') {
      assert.ok(travel((x,y,z,g)=>y>.2 && g>0)>.005,'combs');
      assert.ok(travel((x,y)=>y<-.4)>.02,'oral lobes');
    } else {
      assert.ok(travel((x,y,z,g)=>y>.2 && g>0)>.005,'bell rims');
      assert.ok(travel((x,y)=>y<-.4)>.025,'fishing threads');
    }
    a.geometry.dispose();
    b.geometry.dispose();
  });
}

test('unknown lantern species are rejected',()=>{
  assert.throws(()=>lanternAnimal('unknown'),RangeError);
});
