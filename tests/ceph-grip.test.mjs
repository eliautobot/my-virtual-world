// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import './helpers/client-paths.mjs';
import { cephalopod } from '../client/js/render/cephalopod.js';
import { suitWaist,waistRadius } from '../client/js/render/swim-waist.js';
import { CephGrip,beakPoint,mantleFirst } from '../client/js/render/ceph-grip.js';

const animals={octopus:15,'giant-squid':24,dumbo:.68,abyssalsquid:8,squid:.84,squidreef:.39,cuttle:.53};
function animal(species){
  return {species,x:840,y:-80,z:-251,span:animals[species],pitch:.16,yaw:Math.PI/2,roll:0,
    battle:{mode:'wind',phase:.7,target:{x:844,y:-81,z:-250},axis:{x:0,y:1,z:0},severed:0}};
}
function draw(rig,f,t){
  rig.draw(f,t,1/60);
  rig.end();
  return rig.grips.get(f);
}
const world=(g,v)=>v.clone().add(g.root.position);
for(const species of Object.keys(animals))test(species+': deploy, coil around a moving waist, bite and release',()=>{
  const scene=new T.Scene(),rig=new CephGrip(scene),f=animal(species),b=f.battle;
  const reversed=['squidreef','giant-squid','abyssalsquid'].includes(species);
  assert.equal(mantleFirst(f),reversed);
  const mouth=beakPoint(f);
  assert.equal(Object.getPrototypeOf(mouth),Object.prototype);
  assert.equal(mouth.x<f.x,reversed);
  const g=draw(rig,f,1);
  assert.deepEqual(g.root.position.toArray(),[mouth.x,mouth.y,mouth.z]);
  assert.ok(g.cups.count>0 && g.cups.count<=g.cups.instanceMatrix.count);
  const upper=g.upper.rotation.x;
  b.phase=1;b.mode='rush';
  draw(rig,f,2);
  const open=g.arms.map(a=>world(g,a.line.at(-1)).distanceTo(b.target));
  b.phase=.9;b.mode='wrap';b.target.z-=1.8;
  draw(rig,f,3);
  assert.notEqual(upper,g.upper.rotation.x);
  for(const a of g.arms){
    assert.ok(world(g,a.line.at(-1)).distanceTo(b.target)<open[a.index]);
    const {position,normal}=a.mesh.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite));
    const v=new T.Vector3();
    for(let i=0;i<normal.count;i++)assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<1e-5);
  }
  const cuff=g.arms.flatMap(a=>a.line.slice(-20).map(v=>world(g,v).sub(b.target)));
  assert.ok(cuff.some(v=>v.x>.04) && cuff.some(v=>v.x<-.04));
  assert.ok(cuff.every(v=>Math.hypot(v.x,v.z)<.3));
  b.mode='release';b.phase=1;
  draw(rig,f,4);
  rig.end();
  assert.equal(scene.children.length,0);
  assert.equal(rig.grips.size,0);
});

test('small and fallback octopus coils follow the roll and tank of the actual swimmer, then release in place',()=>{
  for(const kind of ['dumbo','octopus','cuttle','squidreef']){
    const rig=new CephGrip(new T.Scene()),f=animal(kind),b=f.battle;
    const m=new T.Matrix4().makeRotationFromEuler(new T.Euler(.83,.71,.8));
    m.setPosition(844.21,-81.23,-250.31);
    const belt=suitWaist(m,'deep');
    b.diver={yaw:0,waist:()=>belt};
    b.mode='wrap';b.phase=.65;
    const g=draw(rig,f,1);
    for(const arm of g.arms){
      for(const pt of arm.line.slice(-21)){
        const v=world(g,pt).sub(belt.center);
        assert.ok(Math.abs(v.dot(belt.axis))<.14);
        const r=v.projectOnPlane(belt.axis).length();
        assert.ok(r>=waistRadius(belt,v.normalize())-.001,'grip entered the pack');
      }
      const tip=world(g,arm.line.at(-1)).sub(belt.center).projectOnPlane(belt.axis);
      assert.ok(tip.length()-waistRadius(belt,tip.normalize())<.014,'tip floating off the suit');
    }
    const prior=g.arms[0].line.at(-1).clone();
    b.diver=null;b.mode='release';b.phase=0;
    draw(rig,f,1);
    assert.ok(prior.distanceTo(g.arms[0].line.at(-1))<1e-6);
    rig.end();
  }
});

test('sever at the last pose, recoil, drift independently, then freeze the stumps on death',()=>{
  const scene=new T.Scene(),rig=new CephGrip(scene),f=animal('octopus'),b=f.battle;
  b.mode='wrap';
  const g=draw(rig,f,1);
  const arm=g.arms[0],prior=arm.line.at(-1).clone();
  b.severed=1;
  draw(rig,f,1.1);
  const loose=arm.piece.position.clone();
  assert.ok(arm.mesh.visible && arm.cut && !g.arms[1].cut);
  f.x+=4;b.target.x+=4;
  draw(rig,f,1.21);
  assert.ok(loose.distanceTo(arm.piece.position)<1);
  draw(rig,f,2.1);
  assert.ok(!arm.piece && arm.line.at(-1).distanceTo(prior)>.5);
  b.severed=8;b.dead=true;b.deathAt=2.3;b.target=null;
  draw(rig,f,2.3);
  draw(rig,f,3.5);
  const frozen=arm.line.at(-1).clone();
  draw(rig,f,4.5);
  assert.equal(g.arms.filter(a=>a.cut && a.mesh.visible).length,8);
  assert.deepEqual(arm.line.at(-1),frozen);
  assert.equal(scene.children.length,1);
  rig.end();
  assert.equal(scene.children.length,0);
});

for(const kind of ['octopus','squid'])test(kind+': keep the original octopus skin; only squid lend their feeding clubs',async()=>{
  const file=await readFile(new URL('../client/assets/abyss/'+kind+'-compact.glb',import.meta.url));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  loader.register(()=>({name:'headless',loadTexture:()=>Promise.resolve(new T.Texture())}));
  const {scene}=await loader.parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
  const root=new T.Group(),soft=cephalopod(kind,root,scene);
  const f=root.diveFish={...animal(kind==='squid'?'giant-squid':kind),species:kind,giant:true};
  root.add(scene);
  root.position.copy(f);
  root.rotation.set(f.pitch,f.yaw,f.roll,'YXZ');
  const rig=new CephGrip(new T.Scene()),bone=root.getObjectByName(kind==='squid'?'Club0800':'A0101');
  const scale=bone.scale.clone();
  for(let i=0;i<3;i++){
    soft.restore();
    assert.deepEqual(bone.scale,scale);
    soft.move(i,0,1/60,{drive:0,pulse:0});
    const start=bone.getWorldPosition(new T.Vector3()),tip=root.userData.armTips?.[0].clone();
    const g=draw(rig,f,i);
    if(kind==='octopus'){
      assert.equal(g,undefined,'no overlay beak or replacement tentacles');
      assert.equal(rig.scene.children.length,0);
      assert.deepEqual(bone.scale,scale);
      assert.ok(tip.distanceTo(start)>1 && root.userData.armTips[0].equals(tip));
      continue;
    }
    assert.ok(world(g,g.arms[0].line[0]).distanceTo(start)<1e-5);
    assert.ok(bone.scale.x<.02);
    if(tip)assert.ok(root.userData.armTips[0].distanceTo(start)<1e-5);
    if(i===2){
      rig.end();
      assert.deepEqual(bone.scale,scale);
      if(tip)assert.deepEqual(root.userData.armTips[0],tip);
    }
  }
});

for(const kind of ['giant-squid','octopus'])test(kind+': winds around the sleeve, then unwinds when the mask goes away',()=>{
  const rig=new CephGrip(new T.Scene()),f=animal(kind),b=f.battle;
  const wrist=new T.Vector3().copy(b.target).add(new T.Vector3(-.63,.12,.23));
  const elbow=new T.Vector3(.93,-.36,.08).normalize();
  const mask=wrist.clone().add(new T.Vector3(.44,.09,-.25));
  let fp=true;
  b.mode='wrap';
  b.diver={fx:{close:{root:{position:mask},wrapPoint:(out,d)=>fp?out.copy(wrist).addScaledVector(elbow,d):null}}};
  for(let i=0;i<36;i++)draw(rig,f,i/60);
  if(kind==='octopus'){
    wrist.addScaledVector(elbow,.054);
    rig.fitSleeve(f,35/60);
  }
  const g=rig.grips.get(f),arm=g.arms[1],tip=world(g,arm.line.at(-1));
  if(kind==='octopus'){
    const vertices=arm.mesh.geometry.attributes.position;
    const sides=vertices.count/arm.line.length;
    for(let i=vertices.count-20*sides;i<vertices.count;i++){
      const offset=world(g,new T.Vector3().fromBufferAttribute(vertices,i)).sub(wrist);
      const back=offset.dot(elbow);
      assert.ok(back>.06 && back<.22,'fallback coil crossed the watch or elbow');
      assert.ok(offset.projectOnPlane(elbow).length()>.04,'fallback coil entered the sleeve');
    }
  }else assert.ok(tip.distanceTo(wrist)<.07);
  const radial=arm.line.slice(-20).map(p=>world(g,p).sub(wrist).projectOnPlane(elbow));
  assert.ok(radial.slice(1).reduce((a,p,i)=>a+p.angleTo(radial[i]),0)>Math.PI*2);
  assert.ok(arm.mesh.geometry.attributes.normal.array.every(Number.isFinite));
  fp=false;
  draw(rig,f,.61);
  assert.ok(world(g,arm.line.at(-1)).distanceTo(tip)<.05);
  for(let i=0;i<25;i++)draw(rig,f,.62+i/60);
  const returned=world(g,arm.line.at(-1));
  if(kind==='octopus'){
    // The fallback's waist is larger than the squid's; compare against
    // the exact body hold it would have taken without a mask.
    const baseline=new CephGrip(new T.Scene());
    const body=draw(baseline,f,.62+24/60);
    assert.ok(returned.distanceTo(world(body,body.arms[1].line.at(-1)))<1e-6);
    baseline.end();
  }else assert.ok(returned.distanceTo(b.target)<.32);
  rig.end();
});
