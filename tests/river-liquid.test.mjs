// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';import assert from 'node:assert/strict';
import {RiverFluidSolver} from '../client/js/render/river-fluid-solver.js';
import {riverMicroHeight,flowDetailWeight,RIVER_RIPPLE_BANDS} from '../client/js/render/river-surface-detail.js';
const near=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
const channel=(speed=()=>1)=>{const f=new RiverFluidSolver({n:24,cell:1,open:true,friction:0});for(let y=0;y<24;y++)for(let x=0;x<24;x++)f.set(y*24+x,{depth:2,level:10,u:speed(y),drag:0,sediment:0});return f;};
test('material coordinates integrate the evolving velocity history rather than age times instantaneous velocity',()=>{
 const f=channel(y=>.25+.75*Math.exp(-(((y-12)/6)**2))),lanes=[4,12,19],initial=lanes.map(y=>f.u[y*24+12]),distance=lanes.map(()=>0);
 for(let i=0;i<60;i++){const used=f.step(1/60,{maxSubsteps:1});lanes.forEach((y,j)=>distance[j]+=f.u[y*24+12]*used);}
 lanes.forEach((y,j)=>{const k=y*24+12;near(f.mapAX[k],-distance[j],3e-6);near(f.mapBX[k],-3*initial[j]-distance[j],3e-6);});
 assert.ok(Math.abs(f.mapAX[4*24+12]+f.u[4*24+12]*f.time)>.005,'the old instantaneous-velocity identity is physically false under changing shear');
 assert.ok(Math.abs(f.mapAX[12*24+12])>Math.abs(f.mapAX[4*24+12])*2);
});

test('material age and displacement use actual CFL time rather than requested frame time',()=>{
 const f=channel(()=>.5),k=12*24+12;let distance=0,requested=0;
 for(let i=0;i<20;i++){const used=f.step(.1,{stressX:.2,maxSubsteps:1});requested+=.1;distance+=f.u[k]*used;assert.ok(f.remaining>0);}
 assert.ok(f.time<requested);near(f.mapAX[k],-distance,5e-6);near(f.mapBX[k],-1.5-distance,5e-6);
 assert.ok(Math.abs(f.mapAX[k]+f.u[k]*f.time)>.02);
});
test('transported detail responds to obstacle-induced cross-current rather than a global scroll',()=>{const f=channel();for(let y=10;y<=13;y++)for(let x=10;x<=12;x++)f.set(y*24+x,{depth:0});for(let i=0;i<180;i++)f.step(1/60);assert.ok(Math.max(...f.mapAZ.map(Math.abs))>.05);assert.ok(f.mapAZ.some(x=>x>.02)&&f.mapAZ.some(x=>x<-.02));});
test('paired transport has no visible reset discontinuity and remains bounded over many renewals',()=>{
 const f=channel(),k=12*24+12,signal=()=>{const t=f.time,w=flowDetailWeight(t),eA=Math.floor(t/6),eB=Math.floor((t+3)/6),a=riverMicroHeight(12+f.mapAX[k]+13.7*eA,12+f.mapAZ[k]+29.3*eA,t),b=riverMicroHeight(12+f.mapBX[k]+13.7*eB,12+f.mapBZ[k]+29.3*eB,t);return(w*a+(1-w)*b)/Math.sqrt(w*w+(1-w)*(1-w));};
 for(const boundary of [3,6,9,12]){while(f.time<boundary-.02)f.step(Math.min(1/60,boundary-.02-f.time));f.step(boundary-1e-5-f.time);const a=signal();f.step(2e-5);const b=signal();assert.ok(Math.abs(b-a)<1e-5);}
 for(const field of ['mapAX','mapAZ','mapBX','mapBZ'])assert.ok(f[field].every(x=>Number.isFinite(x)&&Math.abs(x)<=6.00001),'unit-speed material age cannot exceed its six-second renewal period');
});
test('capillary/gravity detail is sub-centimetre, fast evolving and footprint filtered, not added rubbery swell',()=>{let peak=0,change=0;for(let t=0;t<3;t+=.01){peak=Math.max(peak,Math.abs(riverMicroHeight(3,7,t)));change=Math.max(change,Math.abs(riverMicroHeight(3,7,t+.1)-riverMicroHeight(3,7,t)));}assert.ok(peak<.015&&peak>.005);assert.ok(change>.005);near(riverMicroHeight(3,7,1,10),0);assert.ok(RIVER_RIPPLE_BANDS.every(([L])=>L<=1.25));});
test('a nonbreaking impact injects cell momentum without water or foam and propagates through gravity',()=>{const f=new RiverFluidSolver({n:32,cell:1,open:false});for(let i=0;i<32*32;i++)f.set(i,{depth:2,level:10});const before=f.h.reduce((a,b)=>a+b,0);assert.equal(f.impulse(16,16,1.2,.8),true);near(f.h.reduce((a,b)=>a+b,0),before);assert.ok(f.u.some(x=>Math.abs(x)>.05));let far=0;for(let i=0;i<120;i++){f.step(1/60);far=Math.max(far,Math.abs(f.h[16*32+21]-2));}assert.ok(far>.001);assert.equal(Math.max(...f.foam),0);near(f.h.reduce((a,b)=>a+b,0),before,1e-10);assert.equal(f.impulse(NaN,0,1,1),false);assert.equal(f.impulse(200,200,1,1),false);});
test('window reprojection copies transport coordinates at one shared epoch',async()=>{const{RiverFluid}=await import('../client/js/render/river-fluid.js');const f=new RiverFluid({sample:(x,z)=>({x,z,level:2,width:12,rough:0,join:1,factor:1,current:{x:1,z:0}})},{height:()=>0},[],{n:32});for(let i=0;i<150;i++)f.update({x:0,z:0},i/60);const before=f.sample(0,0,2,true);f.request(16,0);for(let i=0;i<6;i++)f.build();const after=f.sample(0,0,2,true);assert.ok(before.weight>.9&&after.weight>.9);before.transport.forEach((v,i)=>near(v,after.transport[i],1e-6));f.dispose();});

test('small rocks between grid centres still block fluid instead of being skipped',async()=>{const{RiverFluid}=await import('../client/js/render/river-fluid.js');const f=new RiverFluid({sample:(x,z)=>({x,z,level:2,width:12,rough:0,join:1,factor:1,current:{x:1,z:0}})},{height:()=>0},[{x:0,z:0,r:.5}],{n:32,cell:2});for(let i=0;i<6;i++)f.update({x:0,z:0},i/60);assert.equal(f.solver.depth[15*32+15],0);assert.equal(f.solver.depth[16*32+16],0);f.dispose();});
