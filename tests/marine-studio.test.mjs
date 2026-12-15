// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { marineMotion } from '../client/js/render/marine-motion.js';
import { SPECIES } from '../client/js/render/ocean-residents.js';
import { PODS } from '../client/js/render/whale-routes.js';
import { DEEP_HUNTERS } from '../client/js/render/abyss-ecology.js';
import { den,GIANTS } from '../client/js/render/abyss-ecology.js';

// Parse actual shipping geometry and clips, not test doubles for Blender
// output. Texture pixels are exercised by WebGL, not available in Node.
async function load(name){
  const file=await readFile(new URL('../client/assets/abyss/'+name+'.glb',import.meta.url));
  assert.equal(file.readUInt32LE(8),file.length);
  const meta=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)));
  assert.ok(meta.images.length && meta.images.every(i=>!i.uri && i.bufferView!=null));
  assert.ok(meta.buffers.every(b=>!b.uri));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'headless',loadTexture:()=>Promise.resolve(new THREE.Texture())}));
  return loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
}
function inspect(g){
  for(const a of Object.values(g.attributes)){
    assert.equal(a.count,g.attributes.position.count);
    assert.ok(a.array.every(Number.isFinite));
  }
  assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
  return g.index.count/3;
}

test('reef atlas contains two painted, weighted silhouettes of every resident',async()=>{
  const {scene}=await load('lagoon');
  let atlas;
  for(const name of Object.keys(SPECIES)){
    const a=scene.getObjectByName(name+'_close'),b=scene.getObjectByName(name+'_far');
    assert.ok(a.isMesh && b.isMesh);
    for(const o of [a,b]){
      const attrs=o.geometry.attributes;
      assert.ok(attrs.color && attrs.uv && attrs.uv1 && attrs.normal);
      assert.ok(o.material.map && attrs.uv1.array.some(x=>x>.1));
      atlas??=o.material.map;
      assert.equal(o.material.map,atlas);
    }
    const hi=inspect(a.geometry),lo=inspect(b.geometry);
    assert.ok(hi>2000 && hi<7500 && lo<hi*.5);
  }
});
for(const kind of Object.keys(GIANTS)){
  test(kind+': desktop and phone versions retain the same animated joints, textures and response',async()=>{
    let count,detail;
    for(const compact of [false,true]){
      const {scene,animations}=await load(kind+(compact?'-compact':''));
      assert.deepEqual(animations.map(a=>a.name).sort(),['Alert','Forage','Idle','Travel']);
      for(const clip of animations) {
        assert.ok(clip.duration>=1 && clip.validate() && clip.tracks.length>25);
        for(const track of clip.tracks)assert.ok(track.values.every(Number.isFinite));
      }
      const meshes=[];
      scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)});
      assert.ok(meshes.length>0 && meshes.length<=5 && meshes.some(o=>o.material.map && o.material.normalMap));
      const tris=meshes.reduce((n,m)=>n+inspect(m.geometry),0);
      const boneCount=meshes[0].skeleton.bones.length;
      assert.ok(boneCount>=25);
      if(!compact){count=boneCount;detail=tris;assert.ok(tris>40000 && tris<110000);}
      else {assert.equal(count,boneCount);assert.ok(tris<detail*.64);}
      const ctrl=marineMotion(scene,animations),check=new Set();
      for(const [mode,alarm,index] of [['Idle',0,0],['Forage',0,2],['Travel',0,1],['Idle',1,3]]){
        for(let i=0;i<42;i++){
          ctrl.update(.05,mode,alarm,1.12);
          assert.ok(Math.abs(ctrl.weights.reduce((v,k)=>v+k,0)-1)<.003);
        }
        assert.ok(ctrl.weights[index]>.99);
        scene.updateMatrixWorld(true);
        const skeleton=meshes[0].skeleton;
        skeleton.update();
        assert.ok(skeleton.boneMatrices.every(Number.isFinite));
        check.add(skeleton.boneMatrices.join(','));
        for(const m of meshes){
          const v=new THREE.Vector3();
          for(let n=0;n<m.geometry.attributes.position.count;n+=103){
            m.getVertexPosition(n,v);
            assert.ok(v.length()<GIANTS[kind].span*1.1);
          }
        }
      }
      assert.equal(check.size,4);
      ctrl.dispose();
    }
  });
}
for(const [kind,info] of Object.entries({...PODS,...DEEP_HUNTERS})){
  test(kind+': embedded Blender detail, independent strokes and compact phone rig',async()=>{
    let high;
    for(const suffix of ['','-compact']){
      const {scene,animations}=await load(kind+suffix);
      let count=0,skin;
      const box=new THREE.Box3();
      scene.traverse(o=>{
        if(!o.isSkinnedMesh)return;
        const g=o.geometry;
        g.computeBoundingBox();box.union(g.boundingBox);
        count+=inspect(g);
        if(o.material.normalMap && o.material.map)skin=o;
      });
      assert.ok(skin && skin.skeleton.bones.length>=19);
      assert.ok(count>14500 && count<62000);
      if(high)assert.ok(count<high*.5);
      high=count;
      // The beacon projects .208 body lengths beyond the angler's snout.
      const span=info.length*(kind==='angler'?1.208:1);
      assert.ok(Math.abs((box.max.z-box.min.z)/span-1)<.04);
      if(kind==='angler'){
        assert.ok(scene.getObjectByName('Illicium').isBone);
        assert.ok(scene.getObjectByName('Beacon').isBone);
      }
      if(kind==='bluewhale' || kind==='humpback'){
        const motion=marineMotion(scene,animations);
        const lower=scene.getObjectByName('Gape'), upper=scene.getObjectByName('Rostrum'), pouch=scene.getObjectByName('Pouch');
        // Freshly streamed halfway into a strike, with a diver in alert range.
        motion.update(0,'Forage',1,1,2.5);
        assert.ok(lower.rotation.x>.59 && upper.rotation.x<-.13);
        motion.update(.033,'Forage',1,1,4.7);
        assert.ok(lower.rotation.x<.01 && pouch.scale.x>1.22 && pouch.position.z<-info.length*.059);
        motion.update(.033,'Forage',0,1,7.98);
        assert.ok(pouch.scale.x<1.002 && Math.abs(pouch.position.z)<.01);
        motion.dispose();
      }
      const mixer=marineMotion(scene,animations), poses=new Set();
      for(const [mode,a] of [['Idle',0],['Travel',0],['Forage',0],['Travel',1]]){
        for(let j=0;j<34;j++)mixer.update(.06,mode,a);
        scene.updateMatrixWorld(true);skin.skeleton.update();
        assert.ok(skin.skeleton.boneMatrices.every(Number.isFinite));
        poses.add(skin.skeleton.boneMatrices.join(','));
      }
      assert.equal(poses.size,4);mixer.dispose();
    }
  });
}
test('mantle-first squid heading follows the ellipse and every giant changes routine',()=>{
  const s={x:0,z:0,cos:1,sin:0,angle:0,length:31,id:16,base:-90};
  for(const kind of Object.keys(GIANTS)){
    const modes=new Set();
    for(let t=0;t<120;t+=.25){
      const q=den(s,kind,t),n=den(s,kind,t+.01);
      modes.add(q.mode);
      assert.ok(Number.isFinite(q.x+q.z+q.pitch+q.yaw+q.rate));
      if(kind==='squid')assert.ok((n.x-q.x)*Math.sin(q.yaw)+(n.z-q.z)*Math.cos(q.yaw)>0);
    }
    assert.deepEqual([...modes].sort(),['Forage','Idle','Travel']);
  }
});
