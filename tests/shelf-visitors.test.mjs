// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamicDrawUsage, Vector3 } from 'three';
import { shelfAnimal } from '../client/js/render/shelf-visitors.js';

const animals = ['leaffish','cuttle','batfish','nautilus'];

function checkSkin(g) {
  const {position,normal,color}=g.attributes;
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  for (let i=0; i<position.count; i++) {
    assert.ok(g.boundingSphere.containsPoint(a.fromBufferAttribute(position,i)));
    assert.ok(Math.abs(a.fromBufferAttribute(normal,i).lengthSq()-1)<1e-5);
  }
  assert.ok(color.array.every(v=>v>=0 && v<=1));
  const index=g.index.array;
  for (let i=0; i<index.length; i+=3) {
    a.fromBufferAttribute(position,index[i]);
    b.fromBufferAttribute(position,index[i+1]);
    c.fromBufferAttribute(position,index[i+2]);
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,'degenerate face');
  }
}

for (const id of animals) for (const lite of [false,true]) {
  const label=id+(lite ? ' lite' : ' hero');
  test(label+': bounded single draw with linear vertex paint',()=>{
    const {geometry:g}=shelfAnimal(id,lite);
    const {position,normal,color,glow}=g.attributes;
    assert.ok(g.isBufferGeometry && g.index && !g.groups.length);
    assert.equal(g.index.count%3,0);
    assert.ok(g.index.array.every(i=>i<position.count));
    const faces=g.index.count/3;
    assert.ok(lite ? faces>=2000 && faces<=4000 : faces>=8000 && faces<=13000);
    for (const attr of [position,normal,color,glow]) {
      assert.ok(attr.array instanceof Float32Array);
      assert.equal(attr.count,position.count);
      assert.equal(attr.itemSize,attr===glow ? 1 : 3);
    }
    assert.equal(position.usage,DynamicDrawUsage);
    assert.equal(normal.usage,DynamicDrawUsage);
    assert.ok(glow.array.every(x=>x===0));
    g.computeBoundingBox();
    const {min,max}=g.boundingBox;
    assert.ok(Math.abs(max.z-.5)<.002 && Math.abs(min.z+.5)<.002);
    if (id==='leaffish') assert.ok(max.y>.31 && min.y<-.22 && max.x<.15);
    if (id==='batfish') assert.ok(max.y>.62 && min.y<-.52);
    if (id==='cuttle') assert.ok(max.x>.24 && max.y<.19);
    if (id==='nautilus') assert.ok(max.y>.32 && min.y<-.32);
    checkSkin(g);
    g.dispose();
  });

  test(label+': in-place, reversible deformation with independently moving extremities',()=>{
    const {geometry:g,animate}=shelfAnimal(id,lite);
    const {position,normal,color}=g.attributes;
    const p=position.array,n=normal.array,c=color.array, bind=p.slice();
    animate(.31,.92,0,.2);
    const pose=p.slice(),light=n.slice(),paint=c.slice();
    animate(1.44,.92,0,.2);
    let moved=0, glints=0;
    for (let i=0; i<p.length; i+=3) {
      const x=bind[i],y=bind[i+1],z=bind[i+2];
      // Upper fronds, skirt margin, dorsal tip or trailing cirri.
      const edge=id==='leaffish' ? y>.274 : id==='cuttle' ? x>.239 :
        id==='batfish' ? y>.55 : z<-.38;
      if (edge && Math.hypot(p[i]-pose[i],p[i+1]-pose[i+1],p[i+2]-pose[i+2])>.01) moved++;
      // Blue-white corneal catchlights should track the pupils even
      // when their sockets ride on a rigid head.
      if (paint[i+1]>.86 && paint[i+2]>.86 && Math.abs(pose[i+2]-p[i+2])>.0004)
        glints++;
      if (id==='nautilus' && z>0) {
        for (let k=i; k<i+3; k++) assert.equal(p[k],bind[k],'shell must remain rigid');
      }
    }
    assert.ok(moved>4);
    assert.ok(glints>3,'no eye motion');
    assert.notDeepEqual(n,light);
    for (const bend of [-1,1]) {
      animate(903.483,1,bend,1);
      checkSkin(g);
    }
    animate(.31,.92,0,.2);
    assert.equal(position.array,p);
    assert.equal(normal.array,n);
    assert.equal(color.array,c);
    assert.ok(position.version>=5 && normal.version>=5);
    assert.deepEqual(p,pose);
    assert.deepEqual(n,light);
    assert.deepEqual(c,paint);
    g.dispose();
  });
}

test('cuttlefish chromatophores respond to alert without tinting other draws',()=>{
  const a=shelfAnimal('cuttle'),b=shelfAnimal('cuttle');
  const {color}=a.geometry.attributes, other=b.geometry.attributes.color.array.slice();
  assert.equal(color.usage,DynamicDrawUsage);
  a.animate(.77);
  const calm=color.array.slice();
  a.animate(.77,0,0,1);
  assert.ok(color.version>=2);
  assert.ok(color.array.some((x,i)=>x-calm[i]>.2));
  assert.ok(color.array.some((x,i)=>x-calm[i]<-.2));
  assert.deepEqual(b.geometry.attributes.color.array,other);
  a.animate(.77);
  assert.deepEqual(color.array,calm);
  a.geometry.dispose();
  b.geometry.dispose();
});

test('unknown visitor is rejected',()=>{
  assert.throws(()=>shelfAnimal('unknown'),RangeError);
});
