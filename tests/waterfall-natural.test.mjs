// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {erodedSill,fitDropLip,lipOffset,supportedTier,dropPoint} from '../client/js/render/fall-rock.js';
import {refreshRockBed,cascadeBed} from '../client/js/render/falls.js';
import {fallRockMaterial} from '../client/js/render/fall-rock-material.js';
import {Island,defaultIsland,CHUNK_M} from '../shared/terrain.js';
const drop={x:-14,z:11,y:40,dx:1,dz:0,w:7,F:30,v:1.5,ov:2.5,span:2.5};
function valid(m){assert.ok(m.position.every(Number.isFinite));assert.equal(m.wet.length,m.position.length/3);assert.ok(m.index.every(i=>i>=0&&i<m.wet.length));assert.ok(m.far.every(i=>i>=0&&i<m.wet.length));assert.ok(m.far.length<=m.index.length);}
test('worn caprock is narrow, its seams are buried, and its water lip uses the same scallops',()=>{
 const h=(x,z)=>drop.y-1-.05*(z-drop.z),m=erodedSill(drop,h,{thickness:5});valid(m);
 for(const i of m.boundary)assert.ok(m.position[i*3+1]<=h(m.position[i*3],m.position[i*3+2]));
 const sides=m.position.filter((v,i)=>i%3===2).map(z=>Math.abs(z-drop.z));assert.ok(Math.max(...sides)<drop.w*.5+2.2);
 assert.ok(m.anchor.some(x=>x===0)&&m.anchor.some(x=>x===1));
 assert.notEqual(lipOffset(drop,-2),lipOffset(drop,2));assert.ok(Math.abs(lipOffset(drop,1))<.56);
});
test('outlets move back onto supported ground and central jets clear a real drop without mutating world data',()=>{
 const d={...drop,x:0,z:0,F:30,y:40},old=structuredClone(d),h=x=>x< -8?38.8:x< -3?38.8-(x+8)*6:8;
 const f=fitDropLip(d,h);assert.deepEqual(d,old);assert.ok(f.lipBack>7&&f.lipBack<9);assert.ok(f.supported&&f.clear);assert.ok(f.ov<=.55&&f.v<=7);
 for(let i=1;i<=20;i++){const t=Math.sqrt(2*f.F/9.81)*i/20,p=dropPoint(f,f.ov+f.v*t,f.y-4.905*t*t,0);assert.ok(p[1]>h(p[0],p[2]));}
 assert.equal(supportedTier(d,()=>0,4,20,8),false);assert.equal(supportedTier(d,()=>20.2,4,20,8),true);
});
test('real generated lip caps stay local on both terrain grids without surrounding the basin',()=>{
 const island=new Island(defaultIsland({seed:'rivers-test:island'}));let checked=0;
 for(const n of [25,50]){const h=cascadeBed(island,CHUNK_M/n);for(const R of island.rivers)for(const d of R.drops||[]){
  if(d.kind!=='fall')continue;
  const f=fitDropLip(d,h),m=erodedSill(f,h);valid(m);assert.ok(m.wet.length<=205);assert.deepEqual(m.far,m.index);
  for(let i=0;i<m.position.length;i+=3){const x=m.position[i]-f.x,z=m.position[i+2]-f.z,along=x*f.dx+z*f.dz,across=-x*f.dz+z*f.dx;
   assert.ok(along>=-4.6&&along<=1.2,'rock is confined to the departure lip, never the pool perimeter');
   assert.ok(Math.abs(across)<=f.w*.5+2.11);
  }
  checked++;
 }}assert.ok(checked>10);
});
test('terrain edit and undo move rock seams locally without drifting or replacing active LOD indices',()=>{
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([0,10.2,0,1,10.2,0,0,10.2,1,100,10.2,0],3));g.setIndex([0,2,1]);
 const original=g.attributes.position.array.slice(),anchors=Array.from({length:4},(_,i)=>[g.attributes.position.getY(i),10,i===1?0:1]).flat(),active=g.index,full=active.clone();
 assert.equal(refreshRockBed(g,anchors,()=>7,[{kind:'plant',x:0,z:0,r:2}],full),false);
 assert.equal(refreshRockBed(g,anchors,()=>7,[{kind:'lower',x:0,z:0,r:2}],full),true);
 assert.equal(g.index,active);assert.equal(g.attributes.position.getY(1),original[4]);assert.equal(g.attributes.position.getY(3),original[10]);
 refreshRockBed(g,anchors,()=>10,[{kind:'lower',x:0,z:0,r:2}],full);assert.deepEqual(g.attributes.position.array,original);g.dispose();
});
test('weathered rock uses continuous solid-space detail and bounded bump, not flat shaded block faces',()=>{
 for(const lite of [false,true]){const wet={value:.5},m=fallRockMaterial(wet,lite),s={...THREE.ShaderLib.standard,uniforms:{}};m.onBeforeCompile(s);
 assert.equal(m.flatShading,false);assert.equal(s.uniforms.uRockWet,wet);assert.ok(s.fragmentShader.includes('stoneField(p'));assert.ok(s.fragmentShader.includes('dFdx(relief)'));assert.ok(s.fragmentShader.includes('vRockWet'));assert.equal(m.map,null);m.dispose();}
});
