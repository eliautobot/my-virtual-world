// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { veilMouth } from '../client/js/render/veil-mouth.js';

for(const name of ['octopus','octopus-compact'])test(name+': the two original horns and pleats open, then settle back on the underside',async()=>{
  const file=await readFile(new URL('../client/assets/abyss/'+name+'.glb',import.meta.url));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'headless',loadTexture:()=>Promise.resolve(new T.Texture())}));
  const {scene}=await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
  const o=new T.Group(),meshes=[],bounds=new T.Box3();
  o.add(scene);
  scene.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    m.geometry.computeBoundingBox();bounds.union(m.geometry.boundingBox);
    const {position:p,normal:n}=m.geometry.attributes;
    meshes.push({m,p,n,rest:p.array.slice(),normals:n.array.slice()});
  });
  o.userData.span=bounds.max.x-bounds.min.x;
  o.rotation.set(-1.151,.48,.1,'YXZ');o.position.set(-20,-93,20);
  o.updateMatrixWorld(true);
  const b={kind:'wrap',mode:'idle',phase:0},f=o.diveFish={battle:b};
  const animate=veilMouth(scene,o),dt=1/30;
  animate(0,dt);
  for(const {p} of meshes)assert.equal(p.version,0);
  b.mode='wrap';
  const childCount=scene.children.length;
  const stats=[];
  for(let k=1;k<100;k++){
    b.phase=k/120;
    animate(k*dt,dt);
    assert.ok(f.oral.y<-.09 && f.oral.y>-.14 && Math.abs(f.oral.z-.05)<.02);
    assert.equal(scene.children.length,childCount);
    let left=0,right=0,rim=0;
    for(const {m,p,rest} of meshes){
      if(!p.version)continue;
      for(let i=0;i<p.count;i++){
        const z=rest[3*i+2]-.7,step=p.getZ(i)-rest[3*i+2];
        if(!step)continue;
        if(m.material.name==='Porcelain suckers'){
          assert.ok(Math.abs(z)<.236 && rest[3*i+1]<-1.42,'a sucker outside the mouth moved');
          if(z<0)left=Math.max(left,-step);
          else right=Math.max(right,step);
        }else{
          assert.ok(Math.hypot(rest[3*i],z)<.771 && rest[3*i+1]<-1.265,'skin outside the rim moved');
          rim=Math.max(rim,Math.abs(step));
        }
      }
    }
    stats.push([left,right,rim]);
  }
  for(let j=0;j<3;j++){
    const series=stats.slice(8).map(q=>q[j]);
    assert.ok(Math.max(...series)-Math.min(...series)>.045,'opening excursion '+j);
    for(let k=1;k<series.length;k++)assert.ok(Math.abs(series[k]-series[k-1])<.05,'snap '+j);
  }
  b.mode='release';
  for(let k=100;k<151;k++)animate(k*dt,dt);
  assert.equal(f.oral,undefined);
  for(const {p,n,rest,normals} of meshes){
    assert.deepEqual(p.array,rest);assert.deepEqual(n.array,normals);
    const prev=p.version;
    animate(6,dt);
    assert.equal(p.version,prev,'no more GPU uploads at rest');
  }
});
