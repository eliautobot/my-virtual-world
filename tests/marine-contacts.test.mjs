// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, Group, Vector3, BoxGeometry } from 'three';
import { MarineContacts } from '../client/js/render/marine-contacts.js';
import { ReefSolids } from '../client/js/render/reef-solids.js';
import { swimSlide, bodyGap } from '../client/js/player/swim-dynamics.js';
import { SwimmerWater } from '../client/js/render/swimmer-water.js';

function water(){
  const draws=new Map([['blacktip',{}],['bullshark',{}],['abyssalsquid',{}]]);
  return {
    level:'normal',group:new Group(),x:0,z:0,contacts:new MarineContacts(),
    expedition:{giants:{},models:{draws}},passage:{pool:{species:new Map()}},
    school:{members:new Set()},app:{wildlife:{groups:new Map()}}
  };
}
function fish(id,x=0){
  return {id,x,y:0,z:0,yaw:0,pitch:0,bank:0,fade:1,length:4,drawn:1};
}
function hit(marine,from,goal=from,opts={}){
  const to={...goal};
  assert.equal(swimSlide(null,from,to,0,0,{marine,...opts}),true);
  return to;
}

test('octopus has a solid head, oriented mantle and individually tapered world-space arms, not a sphere around the den',()=>{
  const life=water(),marine=life.contacts,o=life.expedition.giants.octopus=new Group();
  o.position.set(20,-20,10);o.rotation.y=Math.PI/2;o.scale.setScalar(1.2);
  o.userData.arms=Array.from({length:8},(_,i)=>Array.from({length:14},(_,j)=>{
    const angle=i*Math.PI/4,r=1+j*.52;
    return new Vector3(20+Math.cos(angle)*r,-20,10+Math.sin(angle)*r);
  }));
  life.contacts.update(life,1);
  assert.ok(marine.count>=105);
  const head=hit(marine,o.position);
  assert.ok(o.position.distanceTo(head)>0 && o.position.distanceTo(head)<.09,'streaming overlap resolves gently');
  hit(marine,{x:18.44,y:-18.08,z:10});
  const from={x:25.4,y:-18,z:10},to=hit(marine,from,{...from,y:-22});
  assert.ok(to.y>-19.6 && to.y<-19.28,'no tunnelling between arm samples');
  const gap={x:25,y:-20,z:12};
  assert.equal(swimSlide(null,gap,{...gap},0,0,{marine}),false);
  o.visible=false;marine.update(life,2);
  assert.equal(marine.count,0);
});

test('pelagic body stops a mask and preserves sliding, but bait, stale draws and disabled wildlife never block',()=>{
  const life=water(),marine=life.contacts;
  const shark=fish('blacktip');
  life.school.members.add(shark).add({...fish('yellowtail'),net:true}).add({...fish('squidreef'),length:.56});
  marine.update(life,1);
  const to=hit(marine,{x:-2,y:0,z:0},{x:2,y:0,z:.52});
  assert.ok(to.x<-.79 && Math.abs(to.z-.52)<.001);
  const head=hit(marine,{x:0,y:0,z:-4},{x:0,y:0,z:0});
  assert.ok(head.z<-2.5);
  marine.update(life,2);assert.equal(marine.count,0);
  shark.drawn=3;life.level='off';marine.update(life,3);
  assert.equal(marine.count,0);
});

test('loaded fish behind the camera stay solid, with the hammer bar and mantle aligned to the new skins',()=>{
  const life=water(),marine=life.contacts;
  const hammer={...fish('hammerhead'),swam:1,drawn:0};
  const squid={...fish('abyssalsquid',12),swam:1,drawn:0};
  life.school.members.add(hammer).add(squid);
  life.expedition.models.draws.clear();
  life.expedition.models.draws.set('hammerhead',null);
  marine.update(life,1);
  assert.equal(marine.count,0);
  life.expedition.models.draws.set('hammerhead',{}).set('abyssalsquid',{});
  marine.update(life,1);
  const sample=(x,y,z)=>{
    const p={x,y,z},sweep=marine.sweep(p,p);
    sweep.at(1);
    return sweep.nearest(x,y,z,1,{});
  };
  assert.ok(Math.abs(sample(.185*4,0,.435*4)+.056*4)<1e-6);
  assert.ok(Math.abs(sample(0,0,0)+.11*4)<1e-6);
  assert.ok(Math.abs(sample(12,0,.31*4)+.107*4)<1e-6);
  assert.ok(Math.abs(sample(12,0,-.32*4)+.08*4)<1e-6);
});

test('relative sweep catches a fast pass between phone frames, even for an idle diver; emergency ascent stays free',()=>{
  const life=water(),marine=life.contacts;
  const shark={...fish('blacktip',-.68),length:2.42};
  life.school.members.add(shark);
  marine.update(life,1);
  shark.x=.65;shark.drawn=2;marine.update(life,2);
  const p={x:0,y:0,z:0};
  const moved=hit(marine,p);
  assert.ok(moved.x>1.24 && moved.x<1.3);
  const exit={x:0,y:.22,z:0};
  assert.equal(swimSlide(null,p,exit,0,0,{marine,surfacing:true,auto:true}),false);
  assert.deepEqual(exit,{x:0,y:.22,z:0});
  shark.x=-9;shark.drawn=3;marine.update(life,3);
  assert.equal(swimSlide(null,p,{...p},0,0,{marine}),false,'slot jumps do not sweep');
});

test('moving contacts stay separate from reefs, which retain final priority even during a squeeze',()=>{
  const life=water(),marine=life.contacts,solids=new ReefSolids();
  const shark=fish('bullshark',-1);
  life.school.members.add(shark);
  solids.add(1,{x:.55,y:0,z:0,yaw:0,scale:.03,sy:5,sz:5},new BoxGeometry());
  marine.update(life,1);shark.x=0;shark.drawn=2;marine.update(life,2);
  const p={x:0,y:0,z:0},to={...p};
  assert.equal(swimSlide(solids,p,to,0,0,{marine}),true);
  assert.ok(to.x>0 && to.x<.21 && bodyGap(solids,to,0,0)>=-.001);
  assert.equal(solids.count,1);
  assert.equal(solids.distance(-1,0,0,.9),.9);
});

test('route followers slide around animals and surface agents keep their buoyancy',()=>{
  const life=water(),marine=life.contacts;
  const root=new Group();
  life.passage.pool.species.set('bottlenose',{used:1,span:3.7,members:[{root}]});
  marine.update(life,1);
  let from={x:0,y:0,z:-4};
  for(let i=0;i<190;i++){
    const to={x:from.x*.982,y:0,z:from.z+.064};
    swimSlide(null,from,to,0,0,{marine,auto:true});
    from=to;
  }
  assert.ok(from.z>2.6);
  const app={oceanLife:life,terrain:{ground:{height:()=>-6,water:()=>({kind:'sea',level:0})}},
    stage:{camera:{position:{x:0,z:0}}}};
  const waterFx=new SwimmerWater(app,()=>({marks:{splash(){}},spray:{drop(){}}}));
  let agent;
  for(let i=0;i<24;i++){
    waterFx.begin(1/30,i/30);
    agent=waterFx.agent(1,.1,-1,0,0,false);
  }
  assert.ok(agent.x>.45 && Math.abs(agent.y+1.405)<.001);
  life.group.visible=false;marine.update(life,2);assert.equal(marine.count,0);
});

test('pooled whales follow the animated tail and cease contact when the slot goes unused',()=>{
  const life=water(),marine=life.contacts;
  const root=new Group(),base=new Bone(),tip=new Bone();
  base.name='Caudal08';tip.name='Caudal09';
  root.add(base);base.add(tip);
  root.position.set(0,-20,0);root.rotation.y=Math.PI/2;
  base.position.z=-12;tip.position.z=-3;
  root.updateMatrixWorld(true);
  const slot={used:1,span:39,members:[{root}]};
  life.passage.pool.species.set('bluewhale',slot);
  marine.update(life,1);
  const swimmer={x:-14,y:-20,z:0};
  hit(marine,swimmer);
  base.position.y=3;
  root.updateMatrixWorld(true);marine.update(life,2);
  assert.equal(swimSlide(null,swimmer,{...swimmer},0,0,{marine}),false);
  hit(marine,{...swimmer,y:-17});
  slot.used=0;marine.update(life,3);assert.equal(marine.count,0);
});

test('coastal +X wildlife, reef rays, large squid and fault residents use their own transforms',()=>{
  const life=water(),marine=life.contacts;
  const manta={...fish('manta'),roll:0};
  life.app.wildlife.groups.set(1,{sp:{id:'manta'},fade:1,members:[manta]});
  life.school.members.add({...fish(null,10),name:'ray',scale:2,swam:1}).add(fish('abyssalsquid',20));
  const squid=life.expedition.giants.squid=new Group();
  squid.position.set(30,0,0);
  const root=new Group();root.position.set(40,0,0);
  life.passage.pool.species.set('moray',{used:1,span:16,members:[{root}]});
  marine.update(life,1);
  for(const [x,z] of [[.36,1.5],[11,-.4],[20,0],[30,5],[40,4]])hit(marine,{x,y:0,z});
  life.passage.pool.species.get('moray').used=0;
  life.app.wildlife.groups.clear();squid.visible=false;
  marine.update(life,2);assert.equal(marine.count,0);
});
