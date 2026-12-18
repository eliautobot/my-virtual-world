// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { podPose,PODS,feeding } from '../client/js/render/whale-routes.js';
import { den,stalk } from '../client/js/render/abyss-ecology.js';
import { mouthPath } from '../client/js/render/krill.js';
import { marineMotion } from '../client/js/render/marine-motion.js';

const lane=kind=>({kind,x:0,z:0,sea:0,phase:0,start:0,angle:0,
  sign:1,ratio:.84,limit:PODS[kind].dive,bloom:1});
const cave={id:14,x:0,z:0,sin:0,angle:0,cos:1,length:19,width:7.6,
  base:-83,sea:0,buried:true,spine:Array(25).fill(-83)};
function outcrop(center,radius){
  return {ground:{height:()=>-83},
    solids:{distance(x,y,z,r){
      this.calls=(this.calls??0)+1;
      return Math.min(r,Math.max(0,Math.hypot(x-center.x,y-center.y,z-center.z)-radius));
    }}};
}

test('pods anticipate submerged obstacles, glide past without pivoting, then resume their dives',()=>{
  for(const kind of Object.keys(PODS)){
    const s=lane(kind),t=PODS[kind].period*.5;
    const target=podPose(s,0,t),atlas=outcrop(target,1.8);
    const step=1/60;
    let prev,lo=Infinity,hi=0;
    for(let i=-150;i<150;i++){
      const time=t+i*step,p=podPose(s,0,time,atlas),raw=podPose(s,0,time);
      lo=Math.min(lo,p.rate);hi=Math.max(hi,p.rate);
      assert.equal(p.yaw,raw.yaw);
      if(i===-35)assert.ok(p.y>raw.y+.25,kind+' missed approach');
      if(i===0)assert.ok(p.y>target.y+1.8,kind+' clipped');
      if(prev){
        assert.ok(Math.abs(p.y-prev.y)<.15,kind+' jumped');
        assert.ok(Math.abs(p.pitch-prev.pitch)<.035,kind+' pitched abruptly');
      }
      prev=p;
    }
    assert.ok(hi-lo>.05,kind+' has a rigid cadence');
    assert.ok(atlas.solids.calls<420,kind+' repeats terrain scans per frame');
    const later=t+PODS[kind].period*.5;
    assert.equal(podPose(s,0,later,atlas).y,podPose(s,0,later).y);
  }
});

test('feeding path and whale agree on clearance after arbitrary time seeks',()=>{
  const s=lane('bluewhale'),f=feeding(s,32),q=podPose(s,0,f.center);
  s.atlas={ground:{height:()=>-88},section:(x,z)=>Math.hypot(x-q.x,z-q.z)<6?{top:-21}:null};
  const path=mouthPath(s,f);
  for(let i=0;i<40;i++)podPose(s,0,i*91);
  const p=podPose(s,0,f.center);
  assert.ok(p.y>q.y+2);
  const mouth=new THREE.Vector3(0,-.044,.47).multiplyScalar(p.length)
    .applyEuler(new THREE.Euler(p.pitch,p.yaw,p.roll,'YXZ')).add(p);
  assert.ok(mouth.distanceTo(path.center)<1e-8);
  assert.equal(p.feedTime,2.5);
});

test('both hunters, mantle jet and octopus leave space for the den and solid colonies',()=>{
  for(const kind of ['moray','angler','octopus','squid']){
    const sample=kind==='moray'||kind==='angler'?stalk:den;
    const p=sample(cave,kind,0),atlas=outcrop(p,1.35);
    atlas.section=()=>({ceiling:-70,top:-55});
    const q=sample(cave,kind,0,atlas);
    assert.ok(q.y>p.y+1.35,kind+' hit the colony');
    for(let i=-180;i<180;i++){
      const a=sample(cave,kind,i/30,atlas),b=sample(cave,kind,(i+1)/30,atlas);
      assert.ok(kind==='squid'?a.y>-55:a.y<-70 && a.y>-83);
      assert.ok(Math.abs(a.pitch-b.pitch)<.03,kind+' snapped');
      assert.ok(Math.abs(a.yaw-b.yaw)<.03);
    }
  }
});

test('a long body clears a shelf at the snout and stays below a hanging crystal',()=>{
  const kind='moray',p=stalk(cave,kind,0);
  const nose={x:p.x+7.4*Math.sin(p.yaw),z:p.z+7.4*Math.cos(p.yaw)};
  const shelf={ground:{height:(x,z)=>Math.hypot(x-nose.x,z-nose.z)<1.2?p.y-.4:-83}};
  const q=stalk(cave,kind,0,shelf);
  assert.ok(q.y>p.y+.55);
  assert.equal(q.yaw,p.yaw);
  const crystal={ground:{height:()=>-83},section:()=>({top:-55,ceiling:-70}),
    solids:{distance:(x,y,z,r)=>Math.min(r,Math.max(0,p.y+.3-y))}};
  const dipped=stalk(cave,kind,0,crystal);
  assert.ok(dipped.y<p.y-1 && dipped.y>-81.5);
});

test('the crab sidesteps on the bed instead of ascending like a swimmer',()=>{
  const p=den(cave,'crab',0),atlas=outcrop({...p,y:-81.55},1.55);
  const q=den(cave,'crab',0,atlas);
  assert.equal(q.y,-82.88);
  assert.ok(Math.hypot(q.x-p.x,q.z-p.z)>2.9);
});

test('caudal curvature is layered on the stroke, not accumulated across frames',()=>{
  const root=new THREE.Group(),bone=new THREE.Bone();
  bone.name='Caudal00';root.add(bone);
  const clips=['Idle','Travel','Forage','Alert'].map(name=>new THREE.AnimationClip(name,2,[
    new THREE.QuaternionKeyframeTrack('Caudal00.quaternion',[0,2],[0,0,0,1,0,0,0,1])]));
  const motion=marineMotion(root,clips);
  for(let i=0;i<100;i++)motion.update(.04,'Travel',0,1,undefined,.28);
  assert.ok(Math.abs(bone.rotation.z-.28)<1e-5);
  for(let i=0;i<100;i++)motion.update(.04,'Idle',0,.5);
  assert.ok(Math.abs(bone.rotation.z)<1e-4);
  motion.dispose();
});
