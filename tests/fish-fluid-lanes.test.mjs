// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import './helpers/client-paths.mjs';
import { swim3D, seaLimits } from '../client/js/render/fish-school.js';
import { swimResident, schoolFrame } from '../client/js/render/ocean-residents.js';

const site={x:0,y:-12,z:0,sea:0,depth:12};
const open={ground:{height:()=>-12},section:()=>null};
const large=[['ray',2],['manta',4],['blacktip',2.45],['hammerhead',6],['streamer',6]];

// A distant waypoint on the original course, from rest facing +Z.
function cross(id,length,atlas,dt,inside=false){
  const m={id,length,phase:1};
  const bounds=(f,x,z)=>seaLimits(f,x,z,atlas,site,inside);
  let rotation=0,bank=0,minGap=Infinity,rise=0,dive=0;
  for(let j=0;j<12/dt;j++){
    const g={x:0,y:-6,z:j?50:0,yaw:0,action:'Cruising'};
    const {yaw=0,pitch=0}=m;
    assert.ok(swim3D(m,g,j*dt,dt,null,null,bounds),id);
    assert.ok(Math.abs(m.yaw-yaw)<=1.71*dt && Math.abs(m.pitch-pitch)<=1.24*dt,id);
    rotation+=Math.abs(m.yaw-yaw);
    bank=Math.max(bank,Math.abs(m.bank));
    if(m.z<7){
      rise=Math.max(rise,-m.pitch);
      dive=Math.max(dive,m.pitch);
    }
    for(const part of [-.46,0,.44]){
      const u=part*length,h=u*Math.cos(m.pitch);
      const x=m.x+h*Math.sin(m.yaw),z=m.z+h*Math.cos(m.yaw),y=m.y-u*Math.sin(m.pitch);
      minGap=Math.min(minGap,y-atlas.ground.height(x,z),(atlas.section(x,z)?.ceiling??Infinity)-y,
        atlas.solids?.distance(x,y,z,5)??Infinity);
    }
  }
  return {m,rotation,bank,minGap,rise,dive};
}

test('broad wings and long bodies bank around a vertical spire, clear it and resume course',()=>{
  const solids={distance:(x,y,z,r)=>Math.min(r,Math.max(0,Math.hypot(x,z-8)-1.8))};
  for(const [id,length] of large)for(const dt of [1/15,1/60]){
    const {m,rotation,bank,minGap}=cross(id,length,{...open,solids},dt);
    assert.ok(bank>.16 && bank<.5 && minGap>.24*length,id);
    assert.ok(m.z>14 && Math.abs(m.yaw)<.4 && rotation<5,id);
  }
});

test('a shelf or low vault changes pitch before contact without parking or hitting the shell',()=>{
  const shelf={...open,ground:{height:(x,z)=>z>=8?-5:-12}};
  const tunnel={...open,section:(x,z)=>({top:-.5,ceiling:z<7?-1.5:-7})};
  for(const [id,length] of large){
    const up=cross(id,length,shelf,1/30),down=cross(id,length,tunnel,1/30,true);
    assert.ok(up.rise>.26 && down.dive>.26,id);
    for(const route of [up,down])assert.ok(route.m.z>14 && route.minGap>.1,id);
  }
});

test('an impassable cliff induces one turn along it, not a continuous spin',()=>{
  const cliff={...open,ground:{height:(x,z)=>z>=8?1:-12}};
  for(const [id,length] of large){
    const {m,rotation,minGap}=cross(id,length,cliff,1/30);
    assert.ok(Math.abs(m.x)>8 && rotation<2.6 && minGap>0,id);
  }
});

test('a rock at the initial waypoint shifts the spawn depth; open water reuses its survey',()=>{
  let probes=0;
  const solids={distance(x,y,z,r){
    probes++;
    return Math.min(r,Math.max(0,Math.hypot(x,y+6,z)-.75));
  }};
  const atlas={...open,solids},m={id:'ray',phase:1,length:2};
  const g={x:0,y:-6,z:0,yaw:0,action:'Gliding'};
  const bounds=(fish,x,z)=>seaLimits(fish,x,z,atlas,site);
  assert.ok(swim3D(m,g,0,1/60,null,null,bounds));
  assert.ok(m.y>-4 && m.y<-.7);
  const dart={id:'dart',length:.3,phase:1};
  probes=0;
  for(let i=0;i<120;i++)swim3D(dart,{...g,x:30,z:i*.01},i/60,1/60,null,null,bounds);
  assert.ok(probes>0 && probes<30);
});

test('a cruising ray follows its orbit through a full wingbeat without offset resets',()=>{
  const m={name:'ray',phase:.13,scale:1.92,beat:2.4},pod={site,phase:1.91};
  let rotation=0;
  for(let i=0;i<1500;i++){
    const t=i/30,{yaw,extra=0}=m;
    assert.ok(swimResident(m,pod,schoolFrame(pod,t,.7),t,1/30,null,open));
    assert.ok(Math.abs(m.extra-extra)<.12 && m.y>site.y+.68);
    if(i)rotation+=Math.abs(m.yaw-yaw);
  }
  assert.ok(rotation>8 && rotation<12);
});

test('the skinned pelagic draw banks around the swim axis and carries cadence across clip and fade',async()=>{
  globalThis.window={devicePixelRatio:1};
  const { PelagicModels }=await import('../client/js/render/pelagic-models.js');
  const { GU }=await import('../client/js/render/scene.js');
  delete globalThis.window;
  const models=new PelagicModels(new THREE.Group()),fish={bank:-.37,span:5,effort:.55,tempo:1.22};
  const clips={swim:{frames:24,fps:36},run:{frames:16,fps:30}};
  const pack={put(matrix){
    const head=new THREE.Vector3(1,0,0).transformDirection(matrix);
    const up=new THREE.Vector3(0,1,0).transformDirection(matrix);
    assert.ok(head.distanceTo(new THREE.Vector3(0,0,1))<1e-6);
    assert.ok(Math.abs(up.x+Math.sin(fish.bank))<1e-6);
  }};
  models.draws.set('hammerhead',{pack,clips,count:0,length:1});
  GU.uTime.value=2;
  models.put('hammerhead',0,-5,0,0,0,1,.33,false,fish);
  const {rate,off}=fish.poseState;
  GU.uTime.value=2.1;
  models.put('hammerhead',0,-5,0,0,0,5,.44,true,fish);
  assert.equal(fish.poseState.rate,rate);
  assert.ok(Math.abs(Math.sin(Math.PI*(fish.poseState.off-off)))<1e-6);
});
