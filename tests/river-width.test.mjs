// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {RiverFluid} from '../client/js/render/river-fluid.js';
import {riverDetailEnergy,riverMicroHeight} from '../client/js/render/river-surface-detail.js';
import {riverVelocityFactor} from '../client/js/render/water-flow.js';
const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
function edge(level,knownDry){
 const index={sample:(x,z)=>x>0&&!knownDry?null:{x,z,level,width:12,rough:0,join:1,factor:1,current:{x:0,z:1}}};
 const f=new RiverFluid(index,{height:x=>x>0?level+1:level-1},[],{n:32,cell:1});
 f.request(0,0);while(f.pending)f.build();f.uniforms.uRiverFluidOn.value=1;return f;
}
test('slow banks keep fine surface detail without flattening the downstream velocity profile',()=>{
 for(const speed of [.65,1.5,3.65,6]){const bank=riverVelocityFactor(5,10);assert.ok(bank<.2);assert.ok(riverDetailEnergy(speed*bank)/riverDetailEnergy(speed)>.75);}
 assert.ok(riverDetailEnergy(1,.6,.2)>riverDetailEnergy(1,0,0),'local shear and foam still increase activity');
 assert.ok(riverDetailEnergy(100,100,100)<=1.45);
});
test('centimetre-scale wavelets survive shallows and approach zero smoothly at dry land',()=>{
 const rms=depth=>{let sum=0;for(let i=0;i<256;i++){const h=riverMicroHeight(i*.137,i*.071,i*.031,.015,depth);sum+=h*h;}return Math.sqrt(sum/256);};
 assert.ok(rms(.08)/rms(2)>.8,'8cm shallows cannot lose almost all surface structure');
 assert.ok(rms(.02)/rms(2)>.3,'2cm film retains bounded small wavelets');
 assert.equal(rms(0),0);assert.equal(rms(-1),0);assert.ok(rms(.001)<rms(.02));
 for(let i=0;i<100;i++)near(riverMicroHeight(2,3,i*.1,.01,.05625-1e-6),riverMicroHeight(2,3,i*.1,.01,.05625+1e-6),2e-6);
});
test('missing physical-domain neighbours fade coverage without an altitude-dependent reference level',()=>{
 for(const level of [0,20,250,900]){const f=edge(level,false);try{for(const x of [-.4,0,.4])near(f.sample(x,0,level).weight,.5-x,2e-5);}finally{f.dispose();}}
});
test('sampled dry banks remain a valid wettable domain at every altitude, not a permanent dry mask',()=>{
 for(const level of [0,20,250,900]){const f=edge(level,true);try{
  for(const x of [-.4,0,.4,2])near(f.sample(x,0,level).weight,1,2e-5);
  const i=16*32+18;assert.equal(f.solver.core.solid[i],0);assert.equal(f.solver.h[i],0);
  assert.equal(f.meta[i*4+3],1);assert.equal(f.meta[i*4+2],0);
  assert.ok(f.solver.level[i]+f.data[i*4]<=f.solver.core.bed[i],'zero-depth dry terrain has no positive water column; geometry and current depth, not a frozen mask, clip it');
 }finally{f.dispose();}}
});
test('physical-domain interpolation still rejects a different water layer and points outside the window',()=>{
 const f=edge(120,true);try{near(f.sample(0,0,117).weight,0);assert.equal(f.sample(100,0,120),null);}finally{f.dispose();}
});
test('packing bank metadata leaves hydraulic volume, velocities and obstacle masks unchanged',()=>{
 const f=edge(120,true);try{const s=f.solver,before=['h','u','v','depth','porosity'].map(k=>s[k].slice());f.pack();for(const[k,i]of ['h','u','v','depth','porosity'].map((k,i)=>[k,i]))assert.deepEqual(s[k],before[i]);}finally{f.dispose();}
});


test('a bank-side camera keeps both sides of a broad river in the active window',async()=>{
 const {RiverFlowIndex}=await import('../client/js/render/river-flow-query.js');
 for(const options of [{n:64,cell:1},{n:48,cell:1.5}])for(const cameraX of [-29,0,29]){
  const index=new RiverFlowIndex();index.add({x:0,z:-100,y:120,w:22,s:0,travel:0,slope:0},{x:0,z:100,y:120,w:22,s:200,travel:200,slope:0});
  if(cameraX)assert.equal(index.sample(cameraX,0,0),null,'observer location is not wet water');
  const f=new RiverFluid(index,{height:x=>Math.abs(x)<15.5?119.7:121},[],options);
  try{for(let i=0;i<12;i++)f.update({x:cameraX,z:0},i/60);f.uniforms.uRiverFluidOn.value=1;
   for(const x of [-14,0,14])assert.ok(f.sample(x,0,120.04)?.weight>.99,'active bank at '+x+' from camera '+cameraX);
   assert.equal(index.sample(cameraX?cameraX:30,0,0),null,'anchor search cannot enlarge the wet/contact footprint');
  }finally{f.dispose();}
 }
});
