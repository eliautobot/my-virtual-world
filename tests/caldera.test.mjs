// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { heatAt,crownDepth,recharge,VOLCANO as V } from '../shared/ocean-basins.js';
import { noise2 } from '../shared/terrain.js';
import { jetHeight,surge,axis,ventHeat,thermalLift } from '../client/js/render/vent-flow.js';
import { ventField,ventUniforms } from '../client/js/render/vent-volume.js';
import { OceanBubbles } from '../client/js/render/ocean-bubbles.js';
import { community,follow,SLOPE,STRIDE } from '../client/js/render/slope-fauna.js';
import { SlopeEncounters } from '../client/js/render/slope-encounters.js';

const q={x:V.x,y:-329,z:V.z,scale:7,sy:.53,phase:1.54,volcano:true,ventDist:5,priority:-.5};
test('erupting crown is physical relief with a bowl and intact shallow terrain',()=>{
  const sample=(r,d=358)=>crownDepth(V.x-r,V.z,d,106,noise2);
  assert.equal(sample(61),358);
  for(let i=0;i<=60;i++){
    assert.equal(sample(i,263),263);
    assert.ok(Math.abs(sample(i+.0001)-sample(i))<.01);
  }
  assert.ok(sample(1)>sample(10)+4 && sample(45)>sample(10)+22);
  assert.equal(heatAt(V.x,V.z,329),1);
  assert.equal(heatAt(V.x,V.z,300),0);
});
test('pulse moves up the jet; heat and entrainment fall off away from the mouth',()=>{
  const base=q.y+q.sy;let peak=0,quiet=2;
  for(let i=0;i<160;i++){
    const t=i/17,v=surge(q,0,t);
    peak=Math.max(peak,v);quiet=Math.min(quiet,v);
    assert.ok(Math.abs(v-surge(q,4.7,t+4.7*.156))<.0001);
    const p=axis(q,.5,t,{});
    const heat=dx=>ventHeat(q,p.x+dx,base+.5,p.z,t);
    assert.ok(heat(0)>heat(3)&&heat(3)>heat(6)&&heat(10)===0);
    assert.ok(thermalLift(q,p.x,base+.5,p.z,t)>1);
    assert.equal(ventHeat(q,p.x,base+43,p.z,t),0);
  }
  assert.ok(quiet<.24&&peak>.91);
});
test('jet budgets on phone and desktop, bubbles and ash stay below a chamber roof',()=>{
  for(const low of [true,false]){
    const stage={scene:new THREE.Scene(),q:{name:low?'low':'high'},camera:new THREE.PerspectiveCamera(),underOnly:[]};
    const b=new OceanBubbles(stage,{value:1});
    const vents=Array.from({length:23},(_,i)=>({...q,clearance:3.4,phase:i,volcano:false,scale:1,priority:i,ventDist:i}));
    ventField(vents,low);
    assert.equal(ventUniforms.uVentCount.value,low?5:8);
    assert.equal(ventUniforms.uDischarge.value[0].x,3.4);
    b.erupt(vents,3,0);
    assert.ok(b.n>b.columns*.64&&b.n<b.columns);
    let ash=0;
    const {sphere,film}=b.mesh.geometry.attributes;
    for(let i=0;i<b.n;i++){
      const h=sphere.getY(i)-q.y-q.sy;
      assert.ok(h>=-.055 && h<jetHeight(vents[0])+.001);
      if(film.getW(i)<0)ash++;
    }
    assert.ok(ash>b.n*.15&&ash<b.n*.72);
    for(let i=0;i<150;i++)b.boil({...q,heat:.94,dist:4},3,0);
    assert.equal(b.n,b.columns);
  }
  ventField([],false);assert.equal(ventUniforms.uVentCount.value,0);
});
test('only chimney colonies host shrimp and yeti crabs, not the open crater',()=>{
  const s={x:0,z:2525,depth:340,seed:8,sea:0,slope:.12};
  const vents=[{x:2,z:2523,sy:5,y:-339,scale:1.3}];
  const ids=new Set(['yeti','chimneyshrimp']);
  for(let id=0;id<60;id++){
    const p={...s,id};
    assert.equal(community(p).some(m=>ids.has(m.id)),false);
    assert.equal(community(p,[q]).some(m=>ids.has(m.id)),false);
    const fauna=community(p,vents).filter(m=>ids.has(m.id));
    assert.ok(fauna.length>=3);
    for(const m of fauna){
      assert.ok(Math.hypot(m.originX-2,m.originZ-2523)<2.65);
      if(m.id==='yeti')assert.ok(recharge(m.originX,m.originZ)>=.79);
    }
  }
});
test('planted walkers advance their gait by measured distance, including a stop',()=>{
  let wall=false;
  const atlas={ground:{height:(x,z)=>-225+x*.085+z*.034},section:()=>null,solids:{distance:()=>wall?0:1}};
  for(const id of Object.keys(STRIDE)){
    wall=false;
    const m={id,length:.63,phase:0,originX:0,originZ:0,radius:1,speed:.07,direction:1,clock:0};
    let odometer=0;
    for(let i=0;i<85;i++){
      const {x=0,y=-225,z=0}=m;
      if(i===59)wall=true;
      assert.ok(follow(m,{},.1+i/32,1/32,1,null,atlas,null));
      odometer+=Math.hypot(m.x-x,m.y-y,m.z-z);
      assert.ok(Math.abs(m.clock-odometer/(m.length*STRIDE[id]))<1e-8);
      if(wall)assert.equal(m.pace,0);
    }
    assert.ok(odometer>.01);
  }
});
test('all 21 journal species are renderable on high and low; slots survive recycling',()=>{
  assert.equal(Object.keys(SLOPE).length,21);
  const sim=new SlopeEncounters({group:new THREE.Group(),high:true});
  for(const id of Object.keys(SLOPE))for(const low of [true,false]){
    const m={x:0,y:-148,z:2,yaw:1,pitch:.01,bank:.2,phase:0,rangeLimit:10,dist:2,
      bend:.1,alert:.02,effort:.32,clock:1.3,fade:1,length:1,id};
    const o=sim.show(m,low,.032,1);
    assert.ok(o.visible && o.geometry.attributes.position.array.every(Number.isFinite),id);
    assert.ok(o.geometry.attributes.glow);
    sim.hide();
    assert.equal(o.visible,false);
    assert.equal(sim.show(m,low,.032,2),o);
    sim.hide();
  }
});
