// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { OceanBubbles } from '../client/js/render/ocean-bubbles.js';
import { SwimmerWater } from '../client/js/render/swimmer-water.js';

const water={kind:'sea',level:0,bed:-7};
function scene(name='high'){
  const stage={scene:new THREE.Scene(),q:{name},underOnly:[],camera:new THREE.PerspectiveCamera(55,1,.04,300)};
  stage.under={kind:'sea',depth:2};stage.camera.position.set(0,-2,0);
  const air=stage.bubbles=new OceanBubbles(stage,{value:1});
  const player={active:true,ctx:-1,x:0,y:-3,z:0,yaw:0,speed:0,swim:true,diving:true,wet:water,extra:{app:13,diveKit:'deep'}};
  const terrain={ground:{height:()=>-7},sea:{coast:{surfaceAt:()=>0,addSwimmer(){}}}};
  const app={terrain,stage,agents:{chars:{}},cam:{fpK:0},player};
  const splashes=[];
  const bodies=new SwimmerWater(app,()=>({marks:{splash:(...q)=>splashes.push(q)},spray:{drop(){}}}));
  let t=0;
  const step=(n=1,dt=1/30)=>{for(let j=0;j<n;j++){bodies.begin(dt,t+=dt);bodies.finish();}};
  return {air,stage,app,bodies,step,player,splashes};
}
test('springs render after the ocean without punching through rocks or into the sky capture',()=>{
  const {air,stage}=scene();
  const mesh=air.mesh, g=mesh.geometry;
  assert.equal(mesh.parent,stage.scene);
  assert.ok(stage.underOnly.includes(mesh));
  assert.ok(mesh.renderOrder>1 && mesh.material.transparent && mesh.material.depthTest && !mesh.material.depthWrite);
  assert.equal(mesh.material.blending,THREE.NormalBlending);
  air.spring({x:0,y:-5,z:0,rise:4.5},23,0);air.update(.01);
  assert.ok(mesh.visible && g.instanceCount>80);
  for(let i=0;i<g.instanceCount;i++){
    const y=g.attributes.sphere.getY(i);
    assert.ok(y>=-4.15 && y<=-.5);
  }
  air.update(.05);assert.equal(mesh.visible,false);
});
test('entry entrains a plunging core, separates by size and surfaces or dissipates',()=>{
  const {air}=scene();
  air.plunge(water,0,0,0,0);
  assert.ok(air.count>=400);
  for(let i=0;i<10;i++)air.update(.04);
  const plume=air.pool.slice(0,air.count);
  assert.ok(plume.filter(b=>b.y<-.2).length>120);
  assert.ok(plume.every(b=>b.y<0 && b.y>water.bed));
  for(let i=0;i<19;i++)air.update(.05);
  assert.ok(air.count>0 && air.pool.slice(0,air.count).every(b=>b.vy>0));
  for(let i=0;i<44;i++)air.update(.1);
  assert.equal(air.count,0);
});
test('forearm bubbles follow a bounded sweep at every frame rate and never bridge a camera cut',()=>{
  const emitted=(fps,blade=false,tier='high')=>{
    const {air}=scene(tier), a=new THREE.Vector3(0,-2,0), b=a.clone(), along=new THREE.Vector3(0,0,-1);
    const n=Math.round(fps*(blade?.555:.445));
    for(let i=1;i<=n;i++){
      b.z=-.7*i/n;
      air.armWake(water,a,b,along,(i-1)/n,i/n,blade,false);a.copy(b);
    }
    const total=air.count;
    assert.ok(total>25 && total<=104);
    assert.ok(air.pool.slice(0,total).every(b=>b.r<.014 && b.curl>0 && b.y<-1.8 && b.y>-2.2));
    b.x=4;air.armWake(water,a,b,along,0,1,blade,false);assert.equal(air.count,total);
    for(let i=0;i<14;i++)air.update(.1);
    assert.equal(air.count,0);
    return total;
  };
  for(const blade of [true,false]){
    assert.equal(emitted(20,blade),emitted(120,blade));
    assert.ok(emitted(30,blade,'low')<emitted(30,blade));
  }
});
test('real jumps splash once; warps, standing on deck and the airborne part of a transfer do not',()=>{
  const {step,app,player:p,splashes}=scene();
  Object.assign(p,{diving:false,y:-1.3});step(4);
  assert.equal(splashes.filter(a=>a[3].amp>.01).length,0);
  p.swim=false;p.air=true;step(3);p.air=false;p.swim=true;step(5);
  app.boating={active:true};step(7);
  const count=()=>splashes.filter(a=>a[3].amp>.01).length;
  assert.equal(count(),1);
  app.boating={active:false,transfer:{climb:false}};
  p.extra.y=.43;step(8);assert.equal(count(),1);
  p.extra.y=-.04;step(9);assert.equal(count(),2);
});
test('bubbles start when the feet cross the interface, not a second time at shoulder depth',()=>{
  const {step,player:p,splashes,air}=scene();
  Object.assign(p,{swim:false,air:true,vy:-5,diving:false,y:.2});step();
  assert.equal(air.count,0);p.y=-.06;step();assert.ok(air.count>300);
  p.y=-.83;step(2);
  p.air=false;p.swim=true;p.y=-1.35;step(2);
  assert.equal(splashes.filter(a=>a[3].amp>.01).length,1);
});
test('a posed regulator emits in pulses; the inhalation is quiet and releases stay behind',()=>{
  const {app,step,air,splashes}=scene();
  let n=0;
  app.agents.chars.suits={exhaust(id,side,p,v){
    assert.equal(id,13);n++;p.set(1,-2,1);v.set(side,0,0);return true;
  }};
  step(31);
  assert.ok(n>45 && air.count>45 && air.pool[0].x>.5);
  step(7);const quiet=n;step(40);
  assert.equal(n,quiet);step(55);assert.ok(n>quiet);
  assert.equal(splashes.length,0);
});
test('a companion uses its own posed outlet, while the local first-person outlets clear the eyes',()=>{
  const {app,air,bodies}=scene();
  app.cam.fpK=1;
  const ids=new Set();
  app.agents.chars.suits={exhaust(id,s,p,v){ids.add(id);p.set(5,-2,0);v.set(s,.1,.3);return true;}};
  for(let i=0;i<23;i++){
    bodies.begin(1/30,i/30);
    bodies.touch('dive8',5,-3,0,0,water,true,.2,true,0,.5,false,8,'scout');
    bodies.finish();
  }
  assert.deepEqual([...ids],[8]);
  assert.ok(air.pool.slice(0,air.count).some(b=>b.x<1 && b.z<-.18));
});
test('submerged pockets follow drift and terminate at a cave roof, floor or moving wave',()=>{
  const {air,app}=scene();
  const w={...water,ceiling:-1,flow:{x:.5,z:0}};
  air.bead(w,0,-1.18,0,.02,0,.5,0,2);
  air.update(.1);assert.ok(air.pool[0].x>0);
  for(let i=0;i<6;i++)air.update(.1);assert.equal(air.count,0);
  air.bead(water,0,-6.99,0,.02,0,-2,0,2);
  air.bead(water,0,-.2,0,.01,0,0,0,2);
  app.terrain.sea.coast.surfaceAt=()=>-.3;
  air.update(.04,app.terrain);assert.equal(air.count,0);
});
test('air shed from animated props is transient; crowded mobile views stay bounded to one draw',()=>{
  const {air,stage}=scene('low'),a=new THREE.Vector3(0,-2,0),b=new THREE.Vector3(.5,-2,0);
  air.shed(water,a,b,true);air.shed(water,b,a);air.update(.1);
  assert.ok(air.count>25);
  for(let i=0;i<21;i++)air.update(.1);assert.equal(air.count,0);
  for(let i=0;i<22;i++){air.plunge(water,0,0,0,0);air.spring({x:0,y:-6,z:0,rise:4},2,0);}
  air.update(.1);
  assert.equal(air.count,air.limit);
  assert.equal(stage.scene.children.length,1);
  assert.ok(air.mesh.geometry.instanceCount<=air.mesh.geometry.attributes.sphere.count);
  assert.ok(air.limit+air.columns<1000);
});
