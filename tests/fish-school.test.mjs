// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/client-paths.mjs';
import { FishSchool, swim3D, atMouth, seaLimits } from '../client/js/render/fish-school.js';
import { PELAGIC, stalk } from '../client/js/render/abyss-ecology.js';
import { SPECIES } from '../client/js/render/ocean-residents.js';
const {swimWild}=await import('../client/js/render/fish-wild.js');

const open=m=>{m.lo=-40;m.hi=-.7;return true;};
const pose=(x,y,z)=>({x,y,z,yaw:0,action:'Cruising'});
const fish=(id,length,phase=1)=>({id,length,phase});
const step=(m,g,t,school,diver,dt=1/30)=>swim3D(m,g,t,dt,diver,school,open);
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));

test('free swimmers bank and pitch in three axes without sideways jumps or a rigid tail rate',()=>{
  const ids=new Set([...PELAGIC,...Object.keys(SPECIES).filter(k=>!['crab','jelly'].includes(k)),
    'pike','largemouth','smallmouth','rainbow','brook','perch','bluegill','reef-fish','shark','marlin','manta']);
  for(const id of ids){
    const m=fish(id,.57),dt=1/30;
    step(m,pose(0,-9,0),0);
    let high=0,low=0,turn=0,max=0,min=99;
    for(let i=1;i<440;i++){
      const {yaw,x,y,z}=m;
      const g=i<85?pose(3,-3,3):i<190?pose(-2,-18,-4):i<318?pose(1,-7,2):pose(x,y,z);
      step(m,g,i*dt);
      assert.ok(Math.abs(delta(m.yaw,yaw))<=m.agility*dt+.0001,id);
      assert.ok(Math.hypot(m.x-x,m.y-y,m.z-z)<=m.burst*dt+.001,id);
      assert.ok(Number.isFinite(m.pitch+m.bend+m.yaw+m.effort),id);
      high=Math.max(high,m.pitch);low=Math.min(low,m.pitch);turn=Math.max(turn,Math.abs(m.bank));
      max=Math.max(max,m.tempo);min=Math.min(min,m.tempo);
    }
    assert.ok(high>.45 && low<-.45 && turn>.2 && max>min+.26,id);
  }
});

test('player speed, full 3D distance, flock separation and recovery matter',()=>{
  const a=fish('dart',.3),b=fish('dart',.31),school=new FishSchool();
  step(a,pose(0,-5,0),0,school);
  step(b,pose(.2,-5,0),0,school);
  school.sense(.05);
  assert.ok(a.sx<0 && b.sx>0);
  const q={x:2.7,y:-5,z:0,speed:.06};
  step(a,pose(0,-5,1),.05,school,q);
  assert.equal(a.action,'Cruising');
  step(a,pose(0,-5,1),.1,school,{...q,y:-15,speed:3});
  assert.equal(a.action,'Cruising');
  step(a,pose(0,-5,1),.15,school,{...q,speed:3});
  assert.equal(a.action,'Fleeing');
  for(let i=5;i<131;i++)step(a,pose(0,-5,1),i/30,school);
  assert.equal(a.action,'Cruising');assert.ok(a.alert<.01);
  school.sense(10);assert.equal(school.members.size,0);
});

test('a close strike consumes only at the pitched mouth, not behind, overhead, or in a different body of water',()=>{
  const m={span:5,species:'bullshark',x:3,y:-4,z:1,yaw:Math.PI/2,pitch:-Math.PI/6};
  const prey={span:.5,x:3+2.2*Math.cos(m.pitch),y:-2.9,z:1};
  assert.equal(atMouth(m,prey),true);
  assert.equal(atMouth(m,{...prey,x:1}),false);
  assert.equal(atMouth(m,{...prey,y:-1.3}),false);
  const s=new FishSchool(),a=fish('pike',1),b=fish('perch',.22);
  a.water='pond-A';b.water='pond-B';
  step(a,pose(0,-5,0),0,s);step(b,pose(0,-5,2),0,s);
  s.sense(.01);assert.equal(a.prey,null);
  b.water=a.water;
  s.sense(.15,{ground:{height:()=>-1},section:()=>null});assert.equal(a.prey,null);
  s.sense(.29);assert.equal(a.prey,b);
});

test('a predator commits to a line; both a clean meal and a last-second escape occur, with recovery',()=>{
  const seen=new Set(),outcomes=new Set();
  for(let i=0;i<14;i++){
    const s=new FishSchool(),a=fish('pike',.86,i*.73),b=fish('perch',.2,i*.9);
    for(let j=0;j<150;j++){
      const t=j/30;s.sense(t);
      step(a,pose(1,-6,-3),t,s);
      const visible=step(b,pose(Math.sin(t+i),-5,1),t,s);
      seen.add(a.action);seen.add(b.action);
      if(a.meals){
        outcomes.add('catch');assert.ok(!visible && b.until>t && a.bite>.25);
        assert.ok(a.cool>t && !a.prey);
        assert.ok(!step(b,pose(0,-4,0),b.until-.1,s));
        assert.ok(step(b,pose(0,-4,0),b.until+.1,s) && b.fade===0);
        break;
      }
      if(a.misses){outcomes.add('miss');assert.ok(a.cool>t && !a.prey && visible);break;}
    }
  }
  assert.equal(outcomes.size,2);
  for(const state of ['Stalking','Pursuing','Striking','Feeding','Evading'])assert.ok(seen.has(state),state);
});

test('a mid-level predator breaks off when an orca arrives; threats expire',()=>{
  const s=new FishSchool(),a=fish('blacktip',2.5),b=fish('yellowtail',.5);
  step(a,pose(0,-5,0),1,s);step(b,pose(0,-5,5),1,s);
  s.sense(1);assert.equal(a.prey,b);
  s.visitors.push({x:1,y:-5,z:0,length:8.8,swam:1.14});
  s.sense(1.14);step(a,pose(0,-5,1),1.14,s);
  assert.ok(!a.prey && a.action==='Evading');
  s.clear();assert.equal(s.visitors.length,0);
});

test('local reef slopes, hard cave roofs and decorative colony stones are not open water',()=>{
  const atlas={ground:{height:()=>-12},section:()=>({top:-4,ceiling:-6})};
  const f={span:.6,y:-11,x:0,z:0,pace:1,yaw:0},s={sea:0,roots:[{x:0,y:-12,z:0,size:1.4}]};
  assert.ok(seaLimits(f,0,0,atlas,s,true));
  assert.ok(f.hi<=-6 && f.lo>-11.2);
  assert.ok(seaLimits(f,0,0,atlas,s,false));assert.ok(f.lo>-4);
});

test('wildlife +X orientation and the river current survive the ocean controller',()=>{
  const g={sp:{fish:'brook'},a:{river:true,riverId:8,dx:1,dz:0}};
  const m={length:.38,r:[.2,.5,.6,.7],column:{depth:2}};
  const app={terrain:{rivers:{fluid:{regional:true,waterAt:()=>({kind:'river',depth:2,level:5})}}}};
  const s=new FishSchool();
  for(let i=0;i<150;i++){
    Object.assign(m,{x:.43*Math.cos(.04*i),y:4,z:.14*Math.sin(.05*i),yaw:Math.PI,pace:.77,action:'hold'});
    s.sense(i/30);
    assert.ok(swimWild(app,g,m,s,1/30,i/30,null));
    assert.ok(m.y<5 && m.y>3 && Math.cos(m.yaw)<-.8);
  }
});
