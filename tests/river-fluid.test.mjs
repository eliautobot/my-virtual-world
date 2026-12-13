// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {RiverFluidSolver} from '../client/js/render/river-fluid-solver.js';
const make=(options={},sample=()=>({depth:2,level:10}))=>{const f=new RiverFluidSolver({n:24,cell:1,open:false,...options});for(let y=0;y<f.n;y++)for(let x=0;x<f.n;x++)f.set(y*f.n+x,sample(x,y));return f;};
const mass=f=>f.core.volume();
const maximum=a=>a.reduce((max,x)=>Math.max(max,Math.abs(x)),0);
const near=(a,b,tolerance=1e-11)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b} (tolerance ${tolerance})`);

test('uneven-bed lake remains at rest to floating-point accuracy and makes no quiet-water foam',()=>{
 const f=make({},(x,y)=>({depth:1+Math.sin(x*.3)*.3+Math.cos(y*.2)*.2,level:110})),m=mass(f),h=f.h.slice();
 for(let i=0;i<180;i++)f.step(1/60);
 near(mass(f),m,1e-10);
 assert.ok(maximum(f.h.map((value,i)=>value-h[i]))<2e-12);
 assert.ok(maximum(f.u)<2e-12&&maximum(f.v)<2e-12);
 assert.equal(maximum(f.foam),0);
 assert.equal(f.core.boundaryVolume,0);
});

test('gravity propagates an initial stage perturbation through conservative closed-domain flux',()=>{
 const f=make({friction:0}),i=12*f.n+12;f.h[i]+=.12;const m=mass(f);let far=0;
 for(let k=0;k<180;k++){f.step(1/60);far=Math.max(far,Math.abs(f.h[i+5]-f.depth[i+5]));}
 assert.ok(far>.0005,'wave must reach neighbours through flux, not a shader clock');
 near(mass(f),m,1e-10);assert.ok(maximum(f.u)>.0001);
 assert.equal(f.core.roundoffVolume,0);
});

test('solid obstacles have zero through-flux and deflect a subcritical current without compulsory foam',()=>{
 const f=make({open:true},(x,y)=>({depth:x<3||x>20||x>=11&&x<=13&&y>=10&&y<=12?0:1.4,level:10,v:1,drag:.04}));
 const initial=mass(f);for(let i=0;i<240;i++)f.step(1/60);
 for(let y=10;y<=12;y++)for(let x=11;x<=13;x++){
  const i=y*f.n+x;assert.equal(f.h[i],0);assert.equal(f.u[i],0);assert.equal(f.v[i],0);
  for(const q of [f.core.fluxX[y*(f.n+1)+x],f.core.fluxX[y*(f.n+1)+x+1],f.core.fluxY[y*f.n+x],f.core.fluxY[(y+1)*f.n+x]])assert.equal(q,0);
 }
 assert.ok(maximum(f.u)>.03,'pressure and advection deflect the current');
 assert.equal(maximum(f.foam),0,'nonbreaking obstacle flow is not automatically whitewater');
 near(mass(f)-f.core.boundaryVolume,initial,1e-9);
});

test('Manning braking responds independently to water depth and bed roughness',()=>{
 const results=[];
 for(const depth of [.2,3])for(const drag of [.025,.1]){
  const f=make({},()=>({depth,level:10,u:1.2,drag}));for(let i=0;i<30;i++)f.step(1/60);
  const expected=1.2/(1+.5*9.81*drag*drag*1.2/depth**(4/3)),actual=f.u[12*24+12];
  near(actual,expected,2e-5);results.push(actual);
 }
 assert.ok(results[1]<results[0]&&results[3]<results[2],'roughness slows both depths');
 assert.ok(results[0]<results[2]&&results[1]<results[3],'shallower water brakes more strongly');
});

test('sediment mass is depth-weighted, advects downstream, and loses only the prescribed settling in uniform flow',()=>{
 const f=make({open:true,friction:0},()=>({depth:2,level:10,v:1,drag:0,sediment:0}));
 for(let y=7;y<=9;y++)for(let x=9;x<=14;x++)f.sediment[y*f.n+x]=.5;
 const moment=()=>{let z=0,m=0;for(let i=0;i<f.sediment.length;i++){const amount=f.h[i]*f.sediment[i]*f.cell**2;z+=(Math.floor(i/f.n)+.5)*f.cell*amount;m+=amount;}return[z/m,m];};
 const a=moment();for(let i=0;i<120;i++)f.step(1/60);const b=moment();
 near(b[0]-a[0],2,1e-5);near(b[1],a[1]*Math.exp(-.006/2*2),2e-6);
 assert.equal(maximum(f.foam),0);
});

test('CFL obeys a work budget and reports actual advanced time and debt, not fixed frame/speed/depth caps',()=>{
 for(const n of [32,48,64]){
  const f=make({n,cell:2,open:true},(x,y)=>({depth:(x+y)%5?.1:8,level:10,u:6,v:-6,drag:.08}));
  for(let i=0;i<20;i++){const before=f.time,elapsed=f.step(10,{maxSubsteps:3});
   assert.ok(f.steps>0&&f.steps<=3);assert.ok(elapsed>0&&elapsed<10);near(f.remaining,10-elapsed);near(f.time-before,elapsed,1e-10);
  }
  for(const key of ['h','u','v','foam','sediment'])assert.ok(f[key].every(Number.isFinite));
  assert.ok(f.h.every(h=>h>=0));assert.ok(f.sediment.every(c=>c>=0&&c<=1));
 }
 const slow=make({cell:2,friction:0},()=>({depth:.1,level:10,drag:0}));
 near(slow.step(.5),.5);assert.equal(slow.remaining,0);
});

test('an internal waterfall outlet drains accounted flux instead of pinning an interior reservoir row',()=>{
 const f=make({open:true,friction:0},(_x,y)=>({depth:y>18?0:1,level:10,v:1,drag:0,reservoir:y===18,domain:y<=18,solid:y>18}));
 for(const side of ['west','east','south','north'])f.core.setBoundary(side,'wall');
 const i=18*f.n+12;f.h[i]+=.2;const initial=mass(f);
 f.step(.005);
 assert.ok(f.h[i]>1.1,'outlet depth is evolved, not replaced with the reference depth');
 assert.ok(f.core.fluxY[19*f.n+12]>0,'the downstream internal face is open');
 assert.ok(f.core.boundaryVolume<0);near(mass(f)-f.core.boundaryVolume,initial,1e-10);
 for(let step=0;step<180;step++)f.step(1/60);
 assert.ok(mass(f)<initial-1);near(mass(f)-f.core.boundaryVolume,initial,1e-9);
 for(let y=19;y<f.n;y++)for(let x=0;x<f.n;x++)assert.equal(f.h[y*f.n+x],0);
});

test('empty camera windows sleep without advancing or uploading a fluid simulation',async()=>{
 const{RiverFluid}=await import('../client/js/render/river-fluid.js');const f=new RiverFluid({sample:()=>null},{height:()=>0},[],{n:32});
 try{for(let i=0;i<30;i++)f.update({x:0,z:0},i/60);assert.equal(f.active,0);assert.equal(f.solver.time,0);assert.equal(f.uniforms.uRiverFluidOn.value,0);assert.equal(f.stepMs,0);}finally{f.dispose();}
});
