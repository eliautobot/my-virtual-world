// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Triangle, Vector3 } from 'three';
import { caveGardens } from '../client/js/render/cave-gardens.js';

const full=caveGardens(), lite=caveGardens(true);
const species=['harp','vase','lily','mussel','primnoa','tunicate'];

test('cave gardens keep their placement and triangle budgets across LODs',()=>{
  for(const set of [full,lite]){
    assert.deepEqual(Object.keys(set).sort(),species.slice().sort());
    for(const [id,g] of Object.entries(set)){
      const count=g.index.count/3;
      assert.ok(g.isBufferGeometry && Number.isInteger(count),id);
      assert.ok(set===lite?count>0 && count<1000:count>=1500 && count<=5000,id+' triangles: '+count);
      const {min,max}=g.boundingBox;
      assert.ok(min.y<0 && min.y>-.12,id+' root');
      assert.ok(id==='mussel'?max.y>.12 && max.y<.4:max.y>.84 && max.y<1.16,id+' height');
      assert.ok(g.boundingSphere.radius>0 && g.boundingSphere.radius<1.2,id);
      for(const corner of ['min','max']){
        assert.ok(full[id].boundingBox[corner].distanceTo(lite[id].boundingBox[corner])<.14,id+' LOD bounds');
      }
    }
  }
});

test('both tiers supply indexed, non-degenerate faces and finite unit normals',()=>{
  const tri=new Triangle(), n=new Vector3();
  for(const set of [full,lite])for(const [id,g] of Object.entries(set)){
    const {position,normal}=g.attributes, ix=g.index.array;
    assert.ok(ix.every(i=>i<position.count),id);
    assert.equal(new Set(ix).size,position.count,id);
    for(let j=0;j<ix.length;j+=3){
      tri.setFromAttributeAndIndices(position,ix[j],ix[j+1],ix[j+2]);
      assert.ok(tri.getArea()>1e-10,id+' face '+j/3);
    }
    for(let i=0;i<normal.count;i++){
      assert.ok(Math.abs(n.fromBufferAttribute(normal,i).length()-1)<1e-5,id+' normal '+i);
    }
  }
});

test('reef attributes anchor roots and shells, but let soft tissue bend and siphons glow',()=>{
  for(const set of [full,lite])for(const [id,g] of Object.entries(set)){
    const {position,color,shape}=g.attributes;
    for(const [name,size] of Object.entries({position:3,normal:3,color:3,shape:2})){
      const attr=g.getAttribute(name);
      assert.equal(attr.count,position.count,id);
      assert.equal(attr.itemSize,size,id);
      assert.ok(attr.array.every(Number.isFinite),id);
    }
    assert.ok(color.array.every(c=>c>=0 && c<=1),id+' pigment');
    assert.ok(shape.array.every(s=>s>=0 && s<=1),id+' shape');
    let flex=0, glow=0;
    for(let i=0;i<position.count;i++){
      if(position.getY(i)<=0)assert.equal(shape.getX(i),0,id);
      flex=Math.max(flex,shape.getX(i));
      glow=Math.max(glow,shape.getY(i));
    }
    assert.ok(id==='mussel'?flex===0:flex>0,id);
    assert.ok(id==='tunicate'?glow>.65:glow>0,id);
  }
});

test('regenerating the gardens preserves topology, markings and bends',()=>{
  const copy=caveGardens();
  for(const id of species){
    assert.deepEqual(copy[id].index.array,full[id].index.array);
    for(const key of ['position','shape','color']){
      assert.deepEqual(copy[id].getAttribute(key).array,full[id].getAttribute(key).array);
    }
  }
});
