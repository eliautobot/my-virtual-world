// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DynamicDrawUsage, Vector3 } from 'three';
import { midnightAnimal } from '../client/js/render/midnight-visitors.js';

const species = ['gulper','hatchet','coelacanth','dragonfish'];

function pose(g) {
  const {position,normal,glow} = g.attributes;
  const p = new Vector3();
  for (let i=0; i<position.count; i++) {
    assert.ok(g.boundingSphere.containsPoint(p.fromBufferAttribute(position,i)), 'in culling sphere');
    assert.ok(Math.abs(p.fromBufferAttribute(normal,i).lengthSq()-1)<1e-5, 'unit normal');
  }
  assert.ok(glow.array.every(v=>v>=0 && v<=1));
}

for (const id of species) for (const lite of [false,true]) {
  const name = id + (lite ? ' lite' : ' hero');

  test(name + ': single indexed skin, unit length, intact faces and tissue channels',()=>{
    const {geometry:g} = midnightAnimal(id,lite);
    const {position,normal,color,glow} = g.attributes;
    assert.ok(g.isBufferGeometry && g.index && !g.groups.length);
    const triangles = g.index.count/3;
    assert.ok(Number.isInteger(triangles));
    assert.ok(lite ? triangles>=2000 && triangles<=4000 : triangles>=8000 && triangles<=13000);
    assert.equal(position.usage,DynamicDrawUsage);
    assert.equal(normal.usage,DynamicDrawUsage);
    for (const attr of [position,normal,color,glow]) {
      assert.equal(attr.itemSize,attr===glow ? 1 : 3);
      assert.equal(attr.count,position.count);
      assert.ok(attr.array instanceof Float32Array);
    }
    assert.ok(color.array.every(v=>v>=0 && v<=1));
    g.computeBoundingBox();
    const {min,max} = g.boundingBox;
    assert.ok(Math.abs(min.z+.5)<.002 && Math.abs(max.z-.5)<.002);
    if (id==='hatchet') assert.ok(max.y>.28 && min.y<-.28);
    if (id==='coelacanth') assert.ok(max.x>.17 && min.x<-.17);
    const lit = glow.array.filter(v=>v>0);
    assert.equal(lit.length===0,id==='coelacanth');
    if (id==='gulper') {
      assert.ok(glow.array.every((v,i)=>!v || position.getZ(i)<-.47),'only the tail organ glows');
    }
    if (id==='dragonfish') {
      assert.ok(glow.array.some((v,i)=>v>.6 && position.getY(i)<-.27),'chin lure');
    }
    pose(g);
    const index = g.index.array;
    assert.ok(index.every(i=>i<position.count));
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    for (let j=0; j<index.length; j+=3) {
      a.fromBufferAttribute(position,index[j]);
      b.fromBufferAttribute(position,index[j+1]);
      c.fromBufferAttribute(position,index[j+2]);
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-16,'non-collapsed face');
    }
    g.dispose();
  });

  test(name + ': seekable in-place pose, local articulation and normal updates',()=>{
    const {geometry:g,animate} = midnightAnimal(id,lite);
    const {position,normal,glow,color} = g.attributes;
    const p = position.array, n = normal.array, l = glow.array, pigment = color.array.slice();
    const rest = p.slice();
    animate(.42,.8,0,0);
    const start = p.slice(), lighting = n.slice(), flash = l.slice();
    animate(1.37,.8,0,0);
    const displacement = filter=>{
      let peak = 0;
      for (let i=0; i<p.length; i+=3) {
        if (filter(Math.abs(rest[i]),rest[i+1],rest[i+2]))
          peak = Math.max(peak,Math.hypot(p[i]-start[i],p[i+1]-start[i+1],p[i+2]-start[i+2]));
      }
      return peak;
    };
    assert.ok(displacement((x,y,z)=>z<-.42)>.008,'tail stroke');
    if (id==='gulper') {
      animate(.42,.8,0,1);
      assert.ok(displacement((x,y,z)=>z>.44 && y<0)>.08,'pouch expansion');
    }
    if (id==='dragonfish') assert.ok(displacement((x,y)=>y<-.24)>.03,'barbel lag');
    if (id==='coelacanth') assert.ok(displacement(x=>x>.17)>.04,'paired paddles');
    if (id==='hatchet') assert.ok(displacement((x,y)=>x>.15 && y<0)>.015,'fanning pectorals');
    assert.notDeepEqual(n,lighting);
    if (id!=='coelacanth') assert.notDeepEqual(l,flash);
    for (let j=0; j<6; j++) {
      animate(299.6+j*.44,1,j%2 ? -1 : 1,j%3 ? 1 : 0);
      pose(g);
    }
    const reference = g.clone();
    reference.computeVertexNormals();
    const expected = reference.attributes.normal.array;
    assert.ok(n.every((v,i)=>Math.abs(v-expected[i])<1e-4));
    reference.dispose();
    animate(.42,.8,0,0);
    assert.equal(p,position.array);
    assert.equal(n,normal.array);
    assert.equal(l,glow.array);
    assert.ok(position.version>=9 && normal.version>=9);
    assert.equal(color.version,0);
    assert.deepEqual(p,start);
    assert.deepEqual(n,lighting);
    assert.deepEqual(l,flash);
    assert.deepEqual(color.array,pigment);
    g.dispose();
  });
}

test('separate encounter slots have independent animation state',()=>{
  const a = midnightAnimal('dragonfish'), b = midnightAnimal('dragonfish');
  const rest = b.geometry.attributes.position.array.slice();
  a.animate(2.2);
  assert.notDeepEqual(a.geometry.attributes.position.array,rest);
  assert.deepEqual(b.geometry.attributes.position.array,rest);
  a.geometry.dispose();
  b.geometry.dispose();
});
