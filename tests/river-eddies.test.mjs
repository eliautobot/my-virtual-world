// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';import assert from 'node:assert/strict';
import {RiverFluidSolver} from '../client/js/render/river-fluid-solver.js';
import {riverMicroHeight} from '../client/js/render/river-surface-detail.js';
const curlEnergy=f=>{let e=0;for(let y=2;y<f.n-2;y++)for(let x=2;x<f.n-2;x++){const i=y*f.n+x,w=(f.v[i+1]-f.v[i-1]-f.u[i+f.n]+f.u[i-f.n])/(2*f.cell);e+=w*w*f.cell**2;}return e;};

test('a resolved vortex advects with the mean current, dissipates energy, and converges with mesh refinement',t=>{
 const results=[];
 for(const n of [40,80]){
  const cell=40/n,f=new RiverFluidSolver({n,cell,friction:0,open:true});
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){const dx=(x+.5)*cell-16,dz=(z+.5)*cell-20,a=.18*Math.exp(-(dx*dx+dz*dz)/18);f.set(z*n+x,{depth:1,level:10,u:.8-dz*a,v:dx*a,drag:0,sediment:0});}
  const perturbationEnergy=()=>f.h.reduce((e,h,i)=>e+(.5*h*((f.u[i]-.8)**2+f.v[i]**2)+.5*9.81*(h-1)**2)*cell**2,0);
  const initial=perturbationEnergy();for(let i=0;i<120;i++)f.step(1/60);
  let enstrophy=0,cx=0;
  for(let z=4;z<n-4;z++)for(let x=4;x<n-4;x++){const i=z*n+x,w=(f.v[i+1]-f.v[i-1]-f.u[i+n]+f.u[i-n])/(2*cell),weight=w*w*cell**2;enstrophy+=weight;cx+=(x+.5)*cell*weight;}
  const retention=perturbationEnergy()/initial,centre=cx/enstrophy;
  assert.ok(retention>0&&retention<1,'unforced numerical fluid must not manufacture vortex energy');
  assert.ok(Math.abs(centre-(16+.8*2))<.35,'vorticity follows material translation, not a stationary scroll');
  assert.ok(enstrophy>0);assert.ok(f.u.every(Number.isFinite)&&f.v.every(Number.isFinite));
  results.push({n,retention,centre});
 }
 assert.ok(results[1].retention>results[0].retention,'a refined physical mesh reduces first-order numerical dissipation');
 t.diagnostic(JSON.stringify(results));
});

test('the unforced solver does not invent vorticity or foam in resting or uniform water',()=>{
 for(const speed of [0,1]){const f=new RiverFluidSolver({n:24,cell:1,friction:0});for(let i=0;i<576;i++)f.set(i,{depth:2,level:10,u:speed,drag:0});for(let i=0;i<120;i++)f.step(1/60);
  assert.ok(Math.max(...f.v.map(Math.abs))<1e-12);assert.ok(curlEnergy(f)<1e-22);assert.equal(Math.max(...f.foam),0);
 }
});

test('partial rock coverage raises an equivalent-volume bed and conserves h area, never h times porosity twice',()=>{
 const f=new RiverFluidSolver({n:24,cell:1,open:false,friction:0});let expected=0;
 for(let y=0;y<24;y++)for(let x=0;x<24;x++){const open=x>10&&x<14?.3:1;f.set(y*24+x,{depth:2,bed:8,level:10,open});expected+=2*open;}
 assert.ok(Math.abs(f.core.volume()-expected)<1e-10);
 const rockCell=12*24+12;assert.ok(Math.abs(f.core.bed[rockCell]-9.4)<1e-12);assert.ok(Math.abs(f.h[rockCell]-.6)<1e-12);
 for(let i=0;i<30;i++)f.step(1/60);assert.ok(Math.max(...f.u.map(Math.abs))<1e-12,'equivalent-volume bed is still lake-at-rest balanced');
 f.h[12*24+8]+=.05;const volume=f.core.volume();for(let i=0;i<120;i++)f.step(1/60);
 assert.ok(Math.abs(f.core.volume()-volume)<1e-10);assert.equal(f.core.boundaryVolume,0);
});

test('mid-distance packet normals do not collapse into one set of parallel fronts',()=>{let xx=0,zz=0,xz=0;const e=.002;for(let z=-8;z<8;z+=.19)for(let x=-8;x<8;x+=.19){const dx=(riverMicroHeight(x+e,z,3,.13)-riverMicroHeight(x-e,z,3,.13))/(2*e),dz=(riverMicroHeight(x,z+e,3,.13)-riverMicroHeight(x,z-e,3,.13))/(2*e);xx+=dx*dx;zz+=dz*dz;xz+=dx*dz;}const coherence=Math.hypot(xx-zz,2*xz)/(xx+zz);assert.ok(coherence<.35,coherence);});
