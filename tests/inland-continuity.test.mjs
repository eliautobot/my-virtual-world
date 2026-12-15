// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {InlandDomain} from '../client/js/render/inland-domain.js';
import {RiverFluid} from '../client/js/render/river-fluid.js';
import {RiverFluidSolver} from '../client/js/render/river-fluid-solver.js';
import {RiverFlowIndex,stoneVelocity} from '../client/js/render/river-flow-query.js';
import {fitPoolMesh,fitPoolOutlets,outletBlend} from '../client/js/render/pool-outlet.js';
import {bindFallEffects} from '../client/js/render/fall-effects.js';
import {impactFan} from '../client/js/render/fall-spray.js';
import {bankStone} from '../client/js/render/river-boulders.js';
import {createSplashBatch} from '../client/js/render/river-boulder-splash.js';
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b);
const river=(x,z)=>({x,z,level:10,width:14,factor:1,join:1,current:{x:0,z:0},centreX:x,centreZ:z});

test('an elevated camera sees current 52 m away without taking the solver away from a hull',()=>{
 const channel=new InlandDomain({sample:(x,z)=>Math.abs(x)<6?river(x,z):null},{height:()=>9});
 for(const span of [104,108]){
  const focus=channel.viewAnchor({x:52,y:34,z:0},{x:-52,y:-24,z:0},0,span);
  assert.ok(Math.abs(focus.x)<6);
  const hull=channel.viewAnchor({x:0,y:11,z:0},{x:0,y:-.01,z:1},0,span);
  assert.ok(Math.abs(hull.z)<span*.25);
 }
});
test('new camera window takes the latest hydraulic state, not an early scanline',()=>{
 const f=new RiverFluid({sample:river},{height:x=>x>5?90:9},[],{n:32,cell:1});
 try{
  f.request(0,0);while(f.pending)f.build();
  near(f.data[4*(4*32+25)],0); // a 80 m dry bank does not pull up a wave
  f.request(8,0);f.build();
  const i=4*32+16;
  f.solver.core.set(i,{h:1.18,u:.3,v:-.2});f.solver.foam[i]=.35;f.solver.mapAX[i]=-.88;
  f.request(8,0);while(f.pending)f.build();
  near(f.solver.h[i-8],1.18);near(f.solver.u[i-8],.3);near(f.solver.foam[i-8],.35);near(f.solver.mapAX[i-8],-.88);
 }finally{f.dispose()}
});
test('resolved contact generates bubbles only under impact and the mass flux carries them downstream',()=>{
 const run=u=>{
  const s=new RiverFluidSolver({n:24,cell:1,friction:0});
  for(let i=0;i<s.h.length;i++)s.set(i,{depth:2,level:10,u,solid:false});
  const rock=12*24+10;
  s.contact[rock]=.9;
  for(let n=0;n<6;n++)s.step(.04);
  const peak=s.foam[rock];
  s.contact.fill(0);
  for(let n=0;n<20;n++)s.step(.04);
  return [peak,s.foam[rock+2],s.foam[rock-2]];
 };
 assert.deepEqual(run(0),[0,0,0]);
 assert.deepEqual(run(.55),[0,0,0]);
 const [front,back,upstream]=run(3);
 assert.ok(front>.05&&back>.01&&upstream<1e-8);
});
test('sub-grid stone slip redirects probes around both shoulders without changing the inlet',()=>{
 const v={x:2,z:0};
 const left=stoneVelocity(v,-.6,.8,1), right=stoneVelocity(v,-.6,-.8,1);
 near(-.6*left.x+.8*left.z,0);near(left.z,-right.z);assert.ok(left.z>0);
 near(stoneVelocity(v,-1,0,1).x,0);assert.deepEqual(stoneVelocity(v,6,0,1),v);
 assert.deepEqual(v,{x:2,z:0});
});
test('the receiver stage and descending river meet at the surveyed outlet without changing bathymetry',()=>{
 const k={pool:true,x:0,z:0,r:10,level:10,river:'a',id:'pool'};
 const rows=Array.from({length:10},(_,i)=>({x:6+i,z:0,y:10-.024*i,nx:0,nz:1,w:4,s:i,travel:i,join:1,riverId:'a',hide:i<2}));
 const index=new RiverFlowIndex();
 fitPoolOutlets(rows,[k],'a',index);
 for(let j=2;j<rows.length-1;j++)index.add(rows[j],rows[j+1]);
 const exit=index.outlets.get(k.id);
 near(index.sample(exit.x,exit.z,0).level,k.level);
 near(outletBlend(exit,exit.x,exit.z),1);near(outletBlend(exit,exit.x-6,exit.z),0);
 const g=new T.BufferGeometry(),m=new T.Mesh(g);m.userData.lake=k;
 g.setAttribute('position',new T.Float32BufferAttribute([0,0,0,10,0,0,0,0,10],3));
 g.setAttribute('aBed',new T.Float32BufferAttribute([-2,-1,-2],1));
 fitPoolMesh(m,index);fitPoolMesh(m,index);
 const {position:p,aBed:bed,aRiver:seam}=g.attributes;
 near(p.getY(0),0);near(p.getY(1)+bed.getX(1),-1);
 assert.ok(p.getY(1)<index.sample(10,0,0).level-k.level);
 assert.equal(seam.getY(1),1);assert.equal(seam.getY(2),0);
 g.dispose();m.material.dispose();
});
test('an impact responds to delivery rather than the latest discharge at the lip',()=>{
 const meshes=['curtain','mist','drop','foam','spray'].map(key=>{
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(3*(key==='curtain'?21:3)),3));
  return {key,mesh:{geometry}};
 });
 const f={active:true,time:6,duration:5,impactRate:1,sample:t=>({discharge:t<.5?0:1})};
 const roll={offset:Object.fromEntries(meshes.map(q=>[q.key,0])),ages:[0,.5,1],transport:f,sheet:{v:2},drop:{w:2}};
 const update=bindFallEffects([roll],meshes);update();
 const attr=i=>meshes[i].mesh.geometry.attributes.aDelivery;
 near(attr(0).getX(0),0);near(attr(0).getX(7),.5);
 for(let i=1;i<5;i++)near(attr(i).getX(0),.5);
 f.impactRate=0;update();
 for(let i=1;i<5;i++)near(attr(i).getX(0),0);
 f.active=false;update();for(let i=0;i<5;i++){near(attr(i).getX(0),1);meshes[i].mesh.geometry.dispose()}
});
test('impact fans are bounded and their launch energy is below the falling stream',()=>{
 const b={sp:[],sa:[],sv:[],si:[]};
 impactFan(b,1,2,3,1,0,44,160,()=>.72);
 assert.equal(b.sp.length,b.sv.length);assert.equal(b.sa.length*3,b.sp.length*4);
 assert.ok(Math.max(...b.si)<b.sp.length/3&&b.sp.length<=58*15*3);
 for(let i=0;i<b.sp.length/3;i++)assert.ok(b.sa[i*4+2]**2+b.sv[i*3+2]**2<2*9.81*160);
});
test('streamed bank geometry can shed droplets even without a channel rock',()=>{
 const geo=bankStone(0),m=new T.Matrix4().makeTranslation(0,-.48,0);
 const shape={m,geo,bounds:geo.boundingBox.clone().applyMatrix4(m)};
 const f={cell:1,publishedScene:{shapes:[shape]},domain:{sample:()=>({level:0,direction:{x:1,z:0}})},
  sample:()=>({weight:1,u:3,v:0,height:0}),ground:{height:()=>-.48}};
 const batch=createSplashBatch([],f,{value:1},n=>Math.abs(Math.sin(n*961)));
 try{
  let frames=0;
  for(let i=0;i<120;i++){batch.update({x:2,z:1},i/60);if(batch.mesh.visible)frames++}
  assert.ok(frames>0);
  f.publishedScene={shapes:[]};
  batch.update({x:2,z:1},4);assert.equal(batch.mesh.visible,false);
 }finally{batch.dispose();geo.dispose()}
});
