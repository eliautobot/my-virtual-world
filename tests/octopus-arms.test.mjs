// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import './helpers/client-paths.mjs';
import { cephalopod,nativeOctopus,takeArm,clearMask,fitOctopusSleeve } from '../client/js/render/cephalopod.js';
import { suitWaist,waistRadius } from '../client/js/render/swim-waist.js';
import { marineMotion } from '../client/js/render/marine-motion.js';

const vec=()=>new T.Vector3();
const length=points=>points.slice(1)
  .reduce((total,p,i)=>total+p.distanceTo(points[i]),0);
const waist=(points,target)=>Math.min(...points.slice(-3).map((p,i)=>
  new T.Line3(points[11+i],p).closestPointToPoint(target,true,vec()).distanceTo(target)));

for(const name of ['octopus','octopus-compact'])test(name+': original web, contact links and opposing tips follow the waist',async()=>{
  const file=await readFile(new URL('../client/assets/abyss/'+name+'.glb',import.meta.url));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'headless',loadTexture:()=>Promise.resolve(new T.Texture())}));
  const {scene,animations}=await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
  const box=new T.Box3(),materials=[],surfaces=[];
  scene.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox);
    materials.push(m.material.name);
    if(['Papillary skin','Porcelain suckers'].includes(m.material.name)){
      surfaces.push({m,weight:m.geometry.attributes.skinWeight.array.slice()});
    }
  });
  assert.ok(materials.includes('Porcelain suckers') && materials.includes('Papillary skin'));
  const nativeCount=surfaces[0].m.skeleton.bones.length;
  const o=new T.Group(),motion=marineMotion(scene,animations),soft=cephalopod('octopus',o,scene);
  o.add(scene);
  o.scale.setScalar(15/box.getSize(vec()).x);
  o.position.set(137,-91,280);
  const yaw=.83,forward=vec().set(Math.sin(yaw),0,Math.cos(yaw)),right=vec().set(forward.z,0,-forward.x);
  const b={mode:'idle',phase:0,severed:0,target:vec(),diver:{dir:forward.clone().negate()}};
  const f=o.diveFish={giant:true,span:15,species:'octopus',battle:b};
  const arm=k=>o.userData.arms[k].concat(o.userData.armTips[k]);
  const bones=o.userData.arms.map((row,k)=>row.map((_,j)=>o.getObjectByName('A0'+(k+1)+String(j+1).padStart(2,'0'))));
  const base=bones.map(row=>row.map(j=>j.scale.clone()));
  const dt=name==='octopus'?1/60:1/24;
  let t=0;
  function tick(mode,u,pitch,dist){
    b.mode=mode;b.phase=u;
    o.rotation.set(pitch,yaw,.08*Math.sin(t*2.6),'YXZ');
    if(b.target)b.target.copy(o.position).addScaledVector(forward,1.73*o.scale.x+dist)
      .addScaledVector(right,.17*Math.sin(t)).y+=.11*Math.sin(t*1.2);
    soft.restore();
    motion.update(b.dead?0:dt,'Alert',1);
    soft.move(b.dead?b.deathAt:t,1,b.dead?0:dt,{drive:.15,pulse:b.dead?0:t*2.4},null,t>0&&!b.dead);
    o.updateMatrixWorld(true);
    t+=dt;
  }
  function checkLinks(){
    for(const [k,row] of bones.entries())for(const [j,bone] of row.entries()){
      assert.ok(bone.getWorldPosition(vec()).distanceTo(arm(k)[j])<.001,'contact drift');
      if(k!==0||!b.severed||j<6)assert.deepEqual(bone.scale,base[k][j]);
    }
  }
  tick('idle',0,0,8);
  assert.ok(nativeOctopus(f));
  assert.equal(takeArm(f,0),undefined);
  const lengths=bones.map((_,k)=>length(arm(k)));
  for(let s=0;s<1.38;s+=dt)tick('wind',s/1.38,0,8);
  for(let s=0;s<.9;s+=dt){
    const r=T.MathUtils.smoothstep(s,0,.9);
    tick('rush',s/.9,-1.146*r,8-4.85*r);
  }
  const prior=o.userData.armTips.map(p=>p.clone());
  for(let s=0;s<8;s+=dt){
    tick('wrap',s/8.2,-1.146,3.15-2.51*s/8.2);
    for(const k of [0,7]){
      const points=arm(k),tip=points.at(-1);
      assert.ok(prior[k].distanceTo(tip)<dt*9,'tip snapped');
      prior[k].copy(tip);
      if(s>1.35){
        const gap=waist(points,b.target);
        assert.ok(gap>.2 && gap<.45,'waist missed: '+gap);
        assert.ok(tip.clone().sub(b.target).dot(right)*(k?-1:1)<-.1,'tip did not cross waist');
      }
    }
  }
  checkLinks();
  for(let k=0;k<8;k++)assert.ok(Math.abs(length(arm(k))-lengths[k])<1e-5);
  // A grip must flex the actual skin and sucker rows. Test the guide
  // stations in world space on a moving wrist, not just IK endpoints.
  const hand=vec(),axis=right.clone().multiplyScalar(.43).add(forward).normalize();
  b.diver.fx={close:{wrapPoint:(out,back)=>out.copy(hand).addScaledVector(axis,back)}};
  b.mask=b.target.clone().addScaledVector(forward,-.54);
  const stations=(k)=>{
    const {m}=surfaces[0],j=m.geometry.attributes.skinIndex;
    const bone=m.skeleton.bones.indexOf(bones[k][11]);
    let i=0;
    while(i<j.count && j.getX(i)!==bone)i++;
    assert.ok(i<j.count);
    const base=nativeCount+k*17;
    assert.ok(j.getZ(i)>=base && j.getZ(i)<base+17);
    return m.skeleton.bones.slice(base+4,base+17).map(b=>vec().setFromMatrixPosition(b.matrixWorld));
  };
  for(let s=0;s<1;s+=dt){
    hand.copy(b.mask).addScaledVector(forward,-.45).addScaledVector(right,.19+.03*Math.sin(s*9));
    tick('wrap',.96,-1.146,1);
  }
  // The final camera pose arrives after the animal's animation step.
  // Simulate a tug and a change of heading without another mixer tick.
  hand.addScaledVector(right,.053).addScaledVector(axis,.027);
  axis.applyAxisAngle(vec().set(0,1,0),.14);
  const bodyTip=arm(6).at(-1).clone();
  fitOctopusSleeve(f,t);
  assert.deepEqual(arm(6).at(-1),bodyTip);
  const cuff=stations(6),radial=cuff.map(v=>v.clone().sub(hand).projectOnPlane(axis));
  const back=cuff.map(v=>v.clone().sub(hand).dot(axis));
  assert.ok(back.every((d,i)=>d>.08 && d<.18 && (!i || d<back[i-1])));
  assert.ok(radial.every(p=>p.length()>.04 && p.length()<.11));
  assert.ok(cuff.every(p=>p.distanceTo(b.mask)>.22));
  assert.ok(radial.slice(1).reduce((a,p,i)=>a+p.angleTo(radial[i]),0)>2*Math.PI);
  for(const k of [0,7]){
    const track=stations(k).map(v=>v.sub(b.target).projectOnPlane(forward));
    assert.ok(track.every(p=>p.length()>.13 && p.length()<.42));
    assert.ok(track.slice(1).reduce((a,p,i)=>a+p.angleTo(track[i]),0)>Math.PI);
  }
  for(const {m} of surfaces){
    const {skinWeight:w}=m.geometry.attributes;
    const index=m.geometry.attributes.skinIndex;
    let count=0;
    for(let i=0;i<w.count;i++){
      // Probe actual skinned vertices on the flexed wrist, not just the
      // guide transforms. Both the skin and cups must go around the hand.
      if(index.getZ(i)<nativeCount+6*17 || index.getZ(i)>=nativeCount+7*17 || w.getZ(i)+w.getW(i)<.999)continue;
      const world=m.getVertexPosition(i,vec()).applyMatrix4(m.matrixWorld);
      const offset=world.sub(hand),depth=offset.dot(axis);
      assert.ok(depth>.06 && depth<.235,'grip crossed the watch or elbow: '+depth);
      const radius=offset.projectOnPlane(axis).length();
      assert.ok(radius>.04 && radius<.125,'grip missed the sleeve: '+radius);
      count++;
    }
    assert.ok(count>20);
    for(let i=0;i<w.count;i++)assert.ok(Math.abs(w.getX(i)+w.getY(i)+w.getZ(i)+w.getW(i)-1)<.0001);
  }
  b.mask=null;
  b.diver.fx=null;
  // Turning off first person must peel the grip away rather than
  // sending the tip immediately back to its free-swim animation.
  tick('wrap',.96,-1.146,1);
  for(const {m} of surfaces){
    const {skinWeight:w,skinIndex:j}=m.geometry.attributes;
    assert.ok(w.array.some((x,i)=>i%4===2 && j.array[i]>=nativeCount+6*17 &&
      j.array[i]<nativeCount+7*17 && x>.5));
  }
  // The camera stays horizontal while the visible diver pitches, rolls
  // and moves away from the simulated drag point during the hold.
  let belt;
  b.diver.waist=()=>belt;
  for(let i=0;i<36;i++){
    const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(.42+i*.025,yaw,i*.03,'YXZ'));
    m.setPosition(b.target.clone().addScaledVector(right,.21).addScaledVector(forward,-.15));
    belt=suitWaist(m,i<18?'scout':'deep');
    tick('wrap',.96,-1.146,1);
    for(const k of [0,7]){
      for(const p of stations(k)){
        p.sub(belt.center);
        assert.ok(Math.abs(p.dot(belt.axis))<.112,'coil above or below the belt');
        const radius=p.projectOnPlane(belt.axis).length();
        const gap=radius-waistRadius(belt,p.normalize());
        assert.ok(gap>.01 && gap<.11,'detached or buried tank coil: '+gap);
      }
    }
  }
  delete b.diver.waist;
  b.severed=1;
  for(let s=0;s<1.8;s+=dt)tick('wrap',.96,-1.146,1);
  checkLinks();
  assert.ok(length(arm(0))<lengths[0]*.7 && length(arm(0))>lengths[0]*.4);
  assert.ok(waist(arm(1),b.target)<.46 && waist(arm(7),b.target)<.46);
  b.diver=null;
  for(let s=0;s<1.15;s+=dt)tick('release',s/1.15,-1.146*(1-s/1.15),1+s*2.8);
  checkLinks();
  assert.ok(length(arm(0))<lengths[0]*.7);
  for(const {m,weight} of surfaces)assert.deepEqual(m.geometry.attributes.skinWeight.array,weight);
  b.dead=true;b.deathAt=t;b.target=null;
  tick('dead',0,0,0);
  const frozen=o.userData.armTips.map(p=>o.worldToLocal(p.clone()));
  tick('dead',0,0,0);
  for(let k=0;k<8;k++)assert.ok(o.worldToLocal(arm(k).at(-1).clone()).distanceTo(frozen[k])<.001);
  o.diveFish={};
  assert.ok(!nativeOctopus(f));
  tick('idle',0,0,8);
  assert.ok(Math.abs(length(arm(0))-lengths[0])<1e-5,'pooled rig retained stump');
  motion.dispose();
});

test('the full link clears the mask, even with neither joint inside it',()=>{
  const eye=new T.Vector3(.1,0,0),p=new T.Vector3(.1,0,.31);
  const prior=new T.Vector3(.14,.15,-1).normalize();
  for(const x of [0,.01,-.15,.2]){
    const dir=new T.Vector3(x,0,-1).normalize();
    clearMask(p,dir,eye,.62,.23,prior);
    const end=p.clone().addScaledVector(dir,.62);
    assert.ok(Math.abs(end.distanceTo(p)-.62)<1e-6);
    assert.ok(new T.Line3(p,end).closestPointToPoint(eye,true,vec()).distanceTo(eye)>.2299);
  }
  const away=new T.Vector3(.5,.7,.1).normalize(),original=away.clone();
  clearMask(p,away,eye,.62,.23,prior);
  assert.deepEqual(away,original);
});
