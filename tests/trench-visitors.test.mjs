// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamicDrawUsage, Vector3 } from 'three';
import { trenchAnimal } from '../client/js/render/trench-visitors.js';

const ids = ['yeti','scotoplanes','grenadier','chimneyshrimp'];
const stride = { yeti:.18, scotoplanes:.14 };

function checkPose(g,walker) {
  const { position,normal } = g.attributes;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let low = Infinity;
  for (let j=0;j<position.count;j++) {
    a.fromBufferAttribute(position,j);
    b.fromBufferAttribute(normal,j);
    assert.ok(g.boundingSphere.containsPoint(a),'finite vertex within culling sphere');
    assert.ok(Math.abs(b.lengthSq()-1)<1e-5,'unit normal');
    low = Math.min(low,a.y);
  }
  if (walker) assert.equal(low,0,'stance foot on the floor, none below it');
  const index = g.index.array;
  for (let i=0;i<index.length;i+=3) {
    a.fromBufferAttribute(position,index[i]);
    b.fromBufferAttribute(position,index[i+1]);
    c.fromBufferAttribute(position,index[i+2]);
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,'nondegenerate triangle');
  }
}

for (const id of ids) for (const lite of [false,true]) {
  const name = id+(lite ? ' lite' : ' hero');
  test(name+': indexed one-draw geometry and seekable deformation',()=>{
    const { geometry:g, animate } = trenchAnimal(id,lite);
    const { position,normal,color,glow } = g.attributes;
    const p = position.array, n = normal.array;
    assert.ok(g.isBufferGeometry && g.index && !g.groups.length);
    assert.equal(g.index.count%3,0);
    assert.ok(g.index.array.every(i=>i<position.count));
    const count = g.index.count/3;
    assert.ok(lite ? count>=2000 && count<=4000 : count>=8000 && count<=13000);
    for (const attribute of [position,normal,color,glow]) {
      assert.equal(attribute.count,position.count);
      assert.equal(attribute.itemSize,attribute===glow ? 1 : 3);
      assert.ok(attribute.array instanceof Float32Array);
    }
    assert.ok(color.array.every(c=>c>=0 && c<=1));
    assert.ok(glow.array.every(v=>v===0));
    assert.equal(position.usage,DynamicDrawUsage);
    assert.equal(normal.usage,DynamicDrawUsage);
    g.computeBoundingBox();
    assert.ok(Math.abs(g.boundingBox.min.z+.5)<.001 && Math.abs(g.boundingBox.max.z-.5)<.001);
    checkPose(g,stride[id]);
    animate(.33,.81,-.5,.3);
    const pose = p.slice(), lighting = n.slice();
    for (let j=0;j<8;j++) {
      animate(72+.137*j,1,j%2 ? 1 : -1,1);
      checkPose(g,stride[id]);
    }
    assert.notDeepEqual(n,lighting);
    assert.notDeepEqual(p,pose);
    animate(.33,.81,-.5,.3);
    assert.equal(position.array,p);
    assert.equal(normal.array,n);
    assert.deepEqual(p,pose);
    assert.deepEqual(n,lighting);
    assert.ok(position.version>=10 && normal.version>=10);
    assert.equal(color.version,0);
    assert.equal(glow.version,0);
    const reference = g.clone();
    reference.computeVertexNormals();
    const expected = reference.attributes.normal.array;
    assert.ok(n.every((value,i)=>Math.abs(value-expected[i])<1e-4),'pose normals match Three');
    reference.dispose();
    g.dispose();
  });
}

for (const id of ids) test(id+': instance isolation and anatomical motion',()=>{
  const a = trenchAnimal(id), b = trenchAnimal(id);
  const p = a.geometry.attributes.position.array, rest = b.geometry.attributes.position.array;
  const original = rest.slice();
  assert.notEqual(p,rest);
  assert.deepEqual(p,rest);
  a.animate(.82,.8,.7,.5);
  assert.deepEqual(rest,original);
  function travel(select) {
    let peak = 0;
    for (let i=0;i<p.length;i+=3) {
      const x = rest[i], y = rest[i+1], z = rest[i+2];
      if (select(Math.abs(x),y,z)) peak = Math.max(peak,Math.hypot(x-p[i],y-p[i+1],z-p[i+2]));
    }
    return peak;
  }
  if (stride[id]) {
    assert.ok(travel((x,y)=>y===0)>.022,'leg recovery');
    // First left toe is in stance until phase .6.
    const toe = rest.findIndex((x,i)=>i%3===0 && x<0 && rest[i+1]===0);
    a.animate(.15);
    const z = p[toe+2];
    a.animate(.35);
    assert.equal(p[toe+1],0);
    assert.ok(Math.abs(z-p[toe+2]-.2*stride[id])<1e-6,'no skating during stance');
    if (id==='yeti') assert.ok(travel((x,y,z)=>z>.46)>.02,'chela sweep');
    else {
      assert.ok(travel((x,y)=>y>.58)>.03,'dorsal podia');
      assert.ok(travel((x,y,z)=>z>.36 && y<.04 && x<.15)>.04,'feeding rosette');
    }
  } else if (id==='grenadier') {
    assert.ok(travel((x,y,z)=>z<-.37)>.06,'filament');
    assert.ok(travel(x=>x>.13)>.01,'pectoral');
    assert.ok(travel((x,y,z)=>z>.41 && y<-.07)>.005,'chin barbel');
    assert.equal(travel((x,y,z)=>z>.48),0,'stable rostrum');
  } else {
    assert.ok(travel((x,y,z)=>z>.42)>.02,'antennae');
    assert.ok(travel((x,y,z)=>z<-.41)>.03,'tail fan');
    assert.ok(travel((x,y,z)=>z<-.15 && y<-.14)>.035,'swimmerets');
  }
  a.geometry.dispose();
  b.geometry.dispose();
});

test('unregistered trench visitor fails explicitly',()=>{
  assert.throws(()=>trenchAnimal('unknown'),RangeError);
});
