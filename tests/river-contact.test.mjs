// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {contactSurface,measureRiverGrades,reachDrag} from '../client/js/render/river-hydraulics.js';
import {normalCurrent} from '../client/js/render/inland-domain.js';
import {RiverFluidSolver} from '../client/js/render/river-fluid-solver.js';
import {RiverFluid} from '../client/js/render/river-fluid.js';
import {SceneWaterObstacles} from '../client/js/render/water-scene-obstacles.js';
import {createSplashBatch} from '../client/js/render/river-boulder-splash.js';

const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,`${a} differs from ${b}`);

test('short grade changes resolve at reach scale without borrowing head from the next fall',()=>{
 const q=[10,10,9.8,9.8,3,2.9,2.8,0,0].map((y,i)=>({w:18,y,s:i*2}));
 q[3].brk=true;q[7].step=true;
 measureRiverGrades(q);
 near(q[1].grade,.2/6);
 near(q[3].grade,.2/6);
 near(q[4].grade,.05);
 assert.equal(q[7].grade,undefined);assert.equal(q[8].grade,undefined);
 const speed=grade=>normalCurrent(1.7,18,grade,reachDrag(.038,1.7,18,grade));
 assert.equal(speed(0),0);
 assert.ok(speed(.05)>speed(.01)&&speed(.05)<3);
 assert.ok(normalCurrent(1.7,18,.05,.038)>2*speed(.05));
});

test('a small submerged crown cannot lift an entire cell and overlapping stones displace volume only once',()=>{
 const scene=new T.Scene(),stone=new T.Mesh(new T.SphereGeometry(.21,16,8));
 stone.name='test-rock';stone.position.set(0,-.24,0);scene.add(stone);
 const sample=()=>new SceneWaterObstacles(scene).capture(-5,-5,10).sample(0,0,0,-1,1);
 const one=sample();assert.ok(one.bed>-.99&&one.bed<-.77);assert.equal(one.open,1);
 scene.add(stone.clone());near(sample().bed,one.bed);
 stone.position.y=0;
 const out=sample();assert.ok(out.open>.7&&out.open<1);near(out.crown,.21);
});

test('a localized pressure footprint conserves stage and respects wet edges, different bodies and closed faces',()=>{
 const n=16,s=new RiverFluidSolver({n}),data=new Float32Array(n*n*4);
 const flow=Array.from(s.h,()=>({kind:'river',join:1,riverId:2})),p=8*n+7;
 for(let i=0;i<n*n;i++)s.set(i,{level:0,depth:1});
 for(let y=0;y<n;y++)s.core.barrierX[y*(n+1)+8]=1;
 s.contact[p]=.85;flow[p-1].kind='lake';flow[p+n].riverId=4;
 s.core.set(p-2,{h:0});s.core.set(p-3,{solid:true,h:0});
 const smooth=contactSurface(s,flow,s.core.bed),sum=()=>data.reduce((a,v,i)=>i%4?a:a+v,0);
 data[4*p]=.87;data[4*p+1]=6;data[4*2]=.6;
 const before=sum(),h=s.h.slice();
 smooth(data);
 near(sum(),before);
 assert.ok(data[4*p]<.55&&data[4*(p-n)]>0);
 for(const i of [p+1,p-1,p+n,p-2,p-3])near(data[i*4],0);
 near(data[4*2],.6);near(data[4*p+1],6);assert.deepEqual(s.h,h);
 data.fill(0);data[4*p]=-.999;
 smooth(data);
 for(let i=0;i<n*n;i++)assert.ok(data[4*i]>=-s.depth[i]);
 near(sum(),-.999);
});

test('foam responds to intercepted discharge, not to static roughness, and cannot be produced by a drowned pebble',()=>{
 function peak(speed,fraction,top){
  const s=new RiverFluidSolver({n:16,friction:0}),p=8*16+8;
  for(let i=0;i<s.h.length;i++)s.set(i,{level:2,depth:2,u:speed});
  s.contact[p]=fraction;s.contactTop[p]=top;
  for(let i=0;i<10;i++)s.step(.03);
  return Math.max(...s.foam);
 }
 assert.equal(peak(0,1,3),0);assert.equal(peak(.55,1,3),0);
 assert.equal(peak(2.5,1,1),0);assert.equal(peak(2,0,3),0);
 const fast=peak(2,.36,2.2);
 assert.ok(fast>.15&&fast>2*peak(1.1,.36,2.2)&&fast<peak(2,.84,2.2));
});

test('an energetic sloping reach flows around a real emergent mesh without a one-cell water wall or lost volume',()=>{
 const n=32,grade=.04,level=x=>-x*grade;
 const f=new RiverFluid({sample:x=>({level:level(x),riverId:1,join:1,width:20,slope:grade,grade,factor:1,current:{x:1,z:0}})},
  {height:x=>level(x)-1.8},[],{n,cell:1});
 const scene=new T.Scene(),stone=new T.Mesh(new T.SphereGeometry(1,16,10));
 stone.name='river-rock';stone.scale.set(.81,1.34,.72);stone.position.set(.32,-.79,.37);scene.add(stone);
 f.attachScene(scene);f.request(0,0);while(f.pending)f.build();
 const s=f.solver,initial=s.core.volume();
 for(let i=0;i<120;i++)s.step(1/30);
 f.pack();f.uniforms.uRiverFluidOn.value=1;
 let edge=0;
 for(let y=12;y<20;y++)for(let x=12;x<20;x++){
  const i=y*n+x;
  for(const j of [i+1,i+n])edge=Math.max(edge,Math.abs(f.data[i*4]-f.data[j*4]));
  near(f.sample(x+.5-16,y+.5-16,s.level[i]).height,f.data[i*4]);
 }
 assert.ok(edge<.22,`jump: ${edge}`);assert.ok(Math.max(...s.foam)>.28);
 assert.ok(Math.max(...s.v)>.025&&Math.min(...s.v)<-.025);
 near(s.core.volume()-initial,s.core.boundaryVolume,1e-7);
 f.dispose();
});

test('spray can launch from a wet shoulder under a flooded nose; returning beads drift, then pop',()=>{
 let speed=2.3;
 const o={x:0,z:0,r:.7,ground:-1,dx:1,dz:0,seed:10,speed:1};
 const m=new T.Matrix4(),geo=new T.SphereGeometry(.7,18,12);
 const source={o,geo,m,inverse:m,level:0,slope:0,crest:.7,wet:0,sequence:0};
 const fluid={sample:(x,z)=>({weight:1,u:speed,v:0,height:Math.abs(z)<.08?.82:0})};
 const batch=createSplashBatch([source],fluid,{value:1},()=>.5);
 const {geometry:g}=batch.mesh,{aPacket:a,position:p}=g.attributes;
 let firstDrop,firstBubble,drift=0,prev;
 for(let i=0;i<180;i++){
  batch.update(o,i/120);
  assert.ok(g.drawRange.count<=g.index.count);
  const particles=new Set(g.index.array.subarray(0,g.drawRange.count));
  for(const j of particles){
   if(a.getW(j)>0){firstDrop??=i;speed=0;}
   if(a.getW(j)>=0)continue;
   firstBubble??=i;
   assert.ok(p.getY(j)>0&&p.getY(j)<.03);
   if(prev!==undefined)drift+=Math.hypot(p.getX(j)-prev[0],p.getZ(j)-prev[1]);
   prev=[p.getX(j),p.getZ(j)];break;
  }
 }
 assert.ok(firstBubble>firstDrop&&drift>.025);
 assert.equal(g.drawRange.count,0);
 batch.dispose();geo.dispose();
});
