// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {RiverFluidSolver} from '../client/js/render/river-fluid-solver.js';
import {RiverFluid} from '../client/js/render/river-fluid.js';
import {InlandDomain,normalCurrent,windStress,lakeFetch,inlandLakeRadius} from '../client/js/render/inland-domain.js';
import {RiverFlowIndex} from '../client/js/render/river-flow-query.js';
import {ShallowWaterCore} from '../client/js/render/shallow-water-core.js';
const near=(a,b,tolerance=1e-10)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b} (tolerance ${tolerance})`);
const maxAbs=a=>a.reduce((m,x)=>Math.max(m,Math.abs(x)),0);
const tracerMass=(f,a=f.sediment)=>a.reduce((m,c,i)=>m+c*f.h[i]*f.cell*f.cell,0);
const ribbon=(x,z,level=10,current=0)=>({x,z,level,width:20,rough:0,join:1,factor:1,current:{x:current,z:0}});
function built(index={sample:(x,z)=>ribbon(x,z)},ground={height:()=>8},options={n:32,cell:1}){
 const f=new RiverFluid(index,ground,[],options);f.request(0,0);while(f.pending)f.build();f.uniforms.uRiverFluidOn.value=1;return f;
}
const at=(f,x,z)=>Math.round((z-f.z)/f.cell-.5)*f.n+Math.round((x-f.x)/f.cell-.5);

test('inland domain preserves river stage priority, supplies unfrozen lake bathymetry coverage, and does not invent lake current',()=>{
 const lake={x:0,z:0,r:20,level:10},ground={height:()=>8,lakes:[lake,{x:100,z:0,r:20,level:12,frozen:true}]};
 const domain=new InlandDomain({sample:(x,z)=>x<0&&x>-10?ribbon(x,z,9.8,.4):null},ground);
 assert.equal(domain.sample(-2,0).kind,'river');assert.equal(domain.sample(-2,0).level,9.8);
 const q=domain.sample(2,0);assert.equal(q.kind,'lake');assert.equal(q.level,10);assert.deepEqual(q.current,{x:0,z:0});
 assert.equal(domain.sample(100,0),null);assert.equal(domain.sample(200,0),null);
 assert.equal(domain.anchor({x:2,z:0},0,64).lake,lake);
});

test('Manning normal current and wind stress have physical slope, depth, roughness and vector scaling',()=>{
 assert.equal(normalCurrent(0,20,.01,.04),0);assert.equal(normalCurrent(2,20,0,.04),0);
 const base=normalCurrent(1,20,.01,.04);near(base,(20/22)**(2/3)*Math.sqrt(.01)/.04);
 near(normalCurrent(1,20,.04,.04),2*base);near(normalCurrent(1,20,.01,.08),base/2);
 assert.ok(normalCurrent(2,20,.01,.04)>base);assert.ok(normalCurrent(3,30,.2,.02)>6,'no legacy global current cap');
 const stress=windStress({speed:10,dir:Math.PI/2}),expected=1.225/1000*(.75+.067*10)*.001*100;
 near(stress.x,0,1e-18);near(stress.z,expected,1e-15);assert.deepEqual(windStress({speed:0}),{x:0,z:0});
 const lake={x:0,z:0,r:20};near(lakeFetch(lake,0,0,0),20);assert.ok(lakeFetch(lake,19,0,0)>lakeFetch(lake,-19,0,0));
});

test('unforced driver reservoirs do not oscillate a still river or lake with a shader clock',()=>{
 for(const kind of ['river','lake']){
  const f=built({sample:kind==='river'?(x,z)=>ribbon(x,z):()=>null},{height:()=>8,lakes:kind==='lake'?[{x:0,z:0,r:100,level:10}]:[]});
  try{for(let i=0;i<180;i++)f.update({x:0,z:0},i/60);
   assert.ok(maxAbs(f.solver.h.map(h=>h-2))<1e-12);assert.ok(maxAbs(f.solver.u)<1e-12&&maxAbs(f.solver.v)<1e-12);assert.equal(maxAbs(f.solver.foam),0);
  }finally{f.dispose();}
 }
});

test('driver time accounting separates integrated time, retained debt and explicitly skipped stall time',()=>{
 const f=built({sample:(x,z)=>ribbon(x,z,20)},{height:()=>4},{n:32,cell:.1});
 try{f.last=0;const before=f.solver.time;f.update({x:0,z:0},.5);
  assert.ok(f.debt>0);assert.ok(f.skippedTime>0);near(f.solver.time-before+f.debt+f.skippedTime,.5,1e-10);
  const debt=f.debt;f.update({x:0,z:0},.5);assert.ok(f.debt<debt);near(f.solver.time-before+f.debt+f.skippedTime,.5,1e-10);
  f.update({x:0,z:0},.5+1/60);near(f.solver.time-before+f.debt+f.skippedTime,.5+1/60,1e-10);
 }finally{f.dispose();}
});

test('a shared river/lake grid passes an impulse across the body label without a hydraulic seam',()=>{
 const f=built({sample:(x,z)=>x<0?ribbon(x,z):null},{height:()=>8,lakes:[{x:0,z:0,r:100,level:10}]},{n:40,cell:1});
 try{const s=f.solver,left=at(f,-.5,.5),right=at(f,.5,.5),far=at(f,3.5,.5);
  assert.equal(f.flow[left].kind,'river');assert.equal(f.flow[right].kind,'lake');assert.equal(s.connected(left,right),true);
  for(const side of ['west','east','south','north'])s.core.setBoundary(side,'wall');
  const volume=s.core.volume();assert.equal(s.impulse(-2-f.x,.5-f.z,1,.7),true);near(s.core.volume(),volume);
  let reached=0;for(let i=0;i<120;i++){s.step(1/60);reached=Math.max(reached,Math.abs(s.h[far]-2));}
  assert.ok(reached>1e-4,'resolved gravity wave crosses from river into lake');near(s.core.volume(),volume,1e-9);assert.equal(maxAbs(s.foam),0);
 }finally{f.dispose();}
});

test('tracer crosses a river/lake classification seam in conserved water flux, not separate motion zones',()=>{
 const f=built({sample:(x,z)=>x<0?ribbon(x,z,10,.8):null},{height:()=>8,lakes:[{x:0,z:0,r:100,level:10}]},{n:40,cell:1});
 try{const s=f.solver;
  for(let i=0;i<s.h.length;i++){s.core.set(i,{u:.8,v:0,manning:0});s.inU[i]=.8;s.inV[i]=0;s.drag[i]=0;s.sediment[i]=0;}
  for(let y=17;y<23;y++)for(let x=18;x<20;x++)s.sediment[y*40+x]=.4;
  const initial=tracerMass(s);for(let i=0;i<120;i++)s.step(1/60);
  let lakeMass=0;for(let i=0;i<s.h.length;i++)if(f.flow[i].kind==='lake')lakeMass+=s.h[i]*s.sediment[i];
  assert.ok(lakeMass>initial*.3);near(tracerMass(s),initial*Math.exp(-.006/2*2),1e-8);
 }finally{f.dispose();}
});

test('adapter wet/dry land retains its real bed, floods naturally, and closes the volume ledger',()=>{
 const n=40,s=new RiverFluidSolver({n,cell:.25,open:false});
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)s.set(y*n+x,x<12?{depth:1,bed:0,level:1,drag:.025,sediment:0}:{depth:0,bed:(x-12)*.02,level:0,solid:false,drag:.025,sediment:0});
 const initial=s.core.volume(),bed=s.core.bed.slice(),wetBefore=s.h.filter(h=>h>.001).length;
 for(let i=0;i<150;i++)s.step(1/60);
 assert.ok(s.h.filter(h=>h>.001).length>wetBefore+100);assert.deepEqual(s.core.bed,bed);
 assert.ok(s.h.every(h=>Number.isFinite(h)&&h>=0));near(s.core.volume(),initial,1e-10);assert.equal(s.core.boundaryVolume,0);
});

test('open tracer transport matches signed donor boundary flux plus analytic settling',()=>{
 const n=16,s=new RiverFluidSolver({n,cell:1,open:true,friction:0});
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)s.set(y*n+x,{depth:2,level:10,u:1,drag:0,sediment:x>=n-4?.3:0});
 const initial=tracerMass(s);let outgoing=0;
 for(let step=0;step<180;step++){
  const before=tracerMass(s),old=s.sediment,used=s.step(1/60,{maxSubsteps:1});let rate=0;
  for(let y=0;y<n;y++)rate+=s.core.fluxX[y*(n+1)+n]*old[y*n+n-1]-s.core.fluxX[y*(n+1)]*old[y*n];
  for(let x=0;x<n;x++)rate+=s.core.fluxY[n*n+x]*old[(n-1)*n+x]-s.core.fluxY[x]*old[x];
  outgoing+=used*rate;near(tracerMass(s),(before-used*rate)*Math.exp(-used*.006/2),2e-12);
 }
 assert.ok(outgoing>initial*.4);assert.ok(tracerMass(s)<initial*.6);
});

test('perimeter reservoirs exchange measured volume without a separate unaccounted adapter source',()=>{
 const n=24,s=new RiverFluidSolver({n,cell:.7,open:true});
 for(let i=0;i<n*n;i++)s.set(i,{depth:2,level:10,drag:.03});
 s.core.setBoundary('west',{type:'reservoir',eta:10.5,u:.4});s.core.setBoundary('east','outflow');
 s.core.setBoundary('south','wall');s.core.setBoundary('north','wall');
 const initial=s.core.volume();for(let i=0;i<120;i++)s.step(1/60);
 assert.ok(s.core.boundaryVolume>0);near(s.core.volume()-s.core.boundaryVolume,initial,1e-9);
});

test('retained thin-film water does not silently delete all sediment instead of prescribed settling',()=>{
 const n=8,s=new RiverFluidSolver({n,cell:1,open:false,friction:0});
 for(let i=0;i<n*n;i++)s.set(i,{depth:.0005,level:1,drag:0,sediment:.4});
 const volume=s.core.volume(),initial=tracerMass(s),dt=.01;s.step(dt);
 near(s.core.volume(),volume,1e-12);assert.ok(volume>0,'the hydraulic core correctly retains this water');
 near(tracerMass(s),initial*Math.exp(-dt*.006/.05),1e-12);
});

test('newly flooded high banks pack the actual absolute hydraulic surface, not h minus clamped initial depth',()=>{
 const f=built({sample:(x,z)=>ribbon(x,z)},{height:x=>x>0?11:9});
 try{const i=at(f,2.5,.5);assert.equal(f.solver.h[i],0);f.solver.core.set(i,{h:.25});f.pack();
  near(f.solver.level[i]+f.data[i*4],f.solver.core.surface(i),1e-6);
  near(f.meta[i*4+2],.25,1e-6);assert.equal(f.meta[i*4+3],1);
 }finally{f.dispose();}
});

test('restoring a flooded high bank converts absolute stage back to depth over its real bed',()=>{
 const s=new RiverFluidSolver({n:4,cell:1,open:false});s.set(5,{depth:0,bed:11,level:10,solid:false});
 s.restore(5,{height:1.25,u:.3,v:-.2,foam:.1,sediment:.25});
 near(s.core.surface(5),11.25);near(s.h[5],.25);near(s.u[5],.3);near(s.v[5],-.2);
});

test('aligned camera-window reprojection preserves already flooded initially dry banks and their material history',()=>{
 const f=built({sample:(x,z)=>ribbon(x,z)},{height:x=>x>0?11:9});
 try{const x=2.5,z=.5,old=at(f,x,z);f.solver.core.set(old,{h:.25,u:.3,v:-.2});f.solver.sediment[old]=.25;f.solver.mapAX[old]=-.4;f.solver.mapAZ[old]=.2;f.pack();
  f.request(8,0);while(f.pending)f.build();const next=at(f,x,z);
  // Driver reprojection reads Float32 GPU-pack buffers; one Float32 ULP is
  // the precision contract here, not the Float64 core's arithmetic tolerance.
  near(f.solver.h[next],.25);near(f.solver.u[next],.3,2**-23);near(f.solver.v[next],-.2,2**-23);near(f.solver.sediment[next],.25);
  near(f.solver.mapAX[next],-.4,2**-23);near(f.solver.mapAZ[next],.2,2**-23);
 }finally{f.dispose();}
});

test('an emergent rock on initially dry bank terrain remains impermeable when adjacent land floods',()=>{
 const f=new RiverFluid({sample:(x,z)=>ribbon(x,z)},{height:x=>x>0?11:9},[{x:2.5,z:.5,r:.4}],{n:32,cell:1});
 try{f.request(0,0);while(f.pending)f.build();const rock=at(f,2.5,.5),upstream=at(f,1.5,.5);
  assert.equal(f.solver.core.solid[rock],1,'initially dry terrain must not bypass obstacle classification');
  assert.equal(f.solver.core.solid[upstream],0);f.solver.core.set(upstream,{h:.5,u:1});
  f.solver.step(.01);assert.equal(f.solver.h[rock],0);
  const row=Math.floor(rock/f.n),x=rock%f.n;assert.equal(f.solver.core.fluxX[row*(f.n+1)+x],0);
 }finally{f.dispose();}
});

test('the free-overfall vacuum boundary cannot import phantom water or masked-cell tracer during reverse flow',()=>{
 for(const velocity of [-1,-20]){
  const n=5,s=new RiverFluidSolver({n,cell:1,open:true,friction:0});
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)s.set(y*n+x,{depth:x===4?0:1,level:10,u:0,outletX:1,drag:0,sediment:x===4?0:.4,solid:x===4,domain:x!==4,reservoir:x===3});
  for(const side of ['west','east','south','north'])s.core.setBoundary(side,'wall');
  for(let i=0;i<n*n;i++)if(!s.core.solid[i])s.core.set(i,{u:velocity});
  const i=2*n+3,volume=s.core.volume(),dt=.01;s.step(dt);
  assert.ok(s.core.fluxX[2*(n+1)+4]>=0,'vacuum beyond a fall cannot supply incoming water');
  assert.ok(s.core.boundaryVolume<=0);near(s.core.volume()-s.core.boundaryVolume,volume,1e-11);
  near(s.sediment[i],.4*Math.exp(-dt*.006/s.h[i]),1e-12);
 }
});

test('material backtracing inside water does not import a solid walls zero displacement history',()=>{
 const n=8,s=new RiverFluidSolver({n,cell:1,open:true,friction:0});
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=y*n+x;s.set(i,{depth:x?1:0,level:10,u:1,drag:0,sediment:0,solid:x===0});if(x)s.mapAX[i]=-2;}
 s.time=2;const i=4*n+1,used=s.step(.01);
 assert.ok(1.5-s.u[i]*used>1,'departure point remains on the water side of the wall');
 near(s.mapAX[i],-2-s.u[i]*used,1e-12);
});

test('free-slip banks do not manufacture curl or whitewater in an exactly uniform supercritical channel',()=>{
 const n=8,s=new RiverFluidSolver({n,cell:1,open:true,friction:0});
 for(let y=0;y<n;y++)for(let x=0;x<n;x++)s.set(y*n+x,{depth:y===0||y===n-1?0:.2,level:10,u:3,drag:0,sediment:0,solid:y===0||y===n-1});
 s.step(.01);
 for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){const i=y*n+x;near(s.h[i],.2);near(s.u[i],3);near(s.v[i],0);}
 assert.ok(maxAbs(s.curl)<1e-12,'free-slip wall ghost tangential velocity equals the fluid velocity');
 assert.equal(maxAbs(s.foam),0,'uniform flow without a hydraulic jump is not breaking just because Froude > 1');
});

test('sediment entrainment uses the same effective Manning roughness as the hydraulic bed stress',()=>{
 for(const friction of [0,1]){
  const n=8,s=new RiverFluidSolver({n,cell:1,open:true,friction});
  for(let i=0;i<n*n;i++)s.set(i,{depth:1,level:10,u:3,drag:.1,sediment:0});
  s.step(.01);
  if(friction===0){assert.ok(s.core.manning.every(n=>n===0));assert.equal(maxAbs(s.sediment),0,'a frictionless bed has no erosion-producing bed stress');}
  else assert.ok(maxAbs(s.sediment)>0,'the same flow over a rough bed can entrain sediment');
 }
});

test('river water contact ends at the actual ribbon quad while camera placement may still search endpoint caps',()=>{
 for(const tilted of [false,true]){
  const index=new RiverFlowIndex(),a={x:0,z:0,y:170,w:4,s:0,travel:0,slope:0,step:true},b={x:0,z:10,y:170,w:4,s:10,travel:10,slope:0,step:true};
  if(tilted){Object.assign(a,{nx:-.8,nz:.6});Object.assign(b,{nx:-.6,nz:.8});}
  index.add(a,b);
  assert.ok(index.sample(0,5,0,true));assert.equal(index.sample(0,-.01,0,true),null);assert.equal(index.sample(0,10.01,0,true),null);
  assert.equal(index.sample(4,5,0,true),null,'step ribbon lateral extent is not its broad-phase search radius');
  const placement=index.nearCentre(0,11,3);assert.ok(placement);near(placement.centreZ,10);
  assert.equal(index.sample(0,11,0,true),null,'a placement lookup must never enlarge the physical water domain');
 }
});

test('a waterfall end row cannot create a 159m-deep upstream column over the lower plunge pool',()=>{
 const index=new RiverFlowIndex();index.add({x:0,z:-10,y:170,w:4,s:0,travel:0,slope:0,step:true,join:1},{x:0,z:0,y:170,w:4,s:10,travel:10,slope:0,step:true,join:0});
 const f=built(index,{height:(_x,z)=>z<=0?169:11,lakes:[{x:0,z:6,r:2,level:12,pool:true}]});
 try{assert.equal(index.sample(.5,.5,0,true),null);assert.equal(f.solver.domain[at(f,.5,.5)],0);
  assert.equal(f.flow[at(f,.5,6.5)].kind,'lake');near(f.solver.h[at(f,.5,6.5)],1);
  for(let i=0;i<f.flow.length;i++)if(f.flow[i]?.kind==='river'){const z=f.z+(Math.floor(i/f.n)+.5)*f.cell;assert.ok(z<=0);near(f.solver.core.bed[i],169);near(f.solver.h[i],1.04,1e-10);}
  assert.ok(maxAbs(f.solver.h)<1.05,'bound follows this fixture terrain, not a global depth clamp');
 }finally{f.dispose();}
 const deep=built({sample:()=>null},{height:()=>155,lakes:[{x:0,z:0,r:100,level:170}]},{n:8,cell:1});
 try{assert.ok(deep.solver.h.every(h=>h===15),'a genuinely deep basin must remain deeper than the removed 8m cap');}finally{deep.dispose();}
});

test('lake lookup follows the outlet cut and extends bank margins only onto dry terrain',()=>{
 const lake={x:3,z:7,r:20,level:120,tarn:true,outlet:{x:100,z:7}},radius=inlandLakeRadius(lake,0);
 near(radius,20*1.17);
 const wet=new InlandDomain({sample:()=>null},{height:()=>119,lakes:[lake]});
 assert.ok(wet.sample(lake.x+radius-.01,lake.z));
 assert.equal(wet.sample(lake.x+radius+.01,lake.z),null,'low land beyond the clipped outlet cannot become horizontal lake water');
 const dry=new InlandDomain({sample:()=>null},{height:()=>121,lakes:[lake]});
 assert.ok(dry.sample(lake.x+radius+1,lake.z),'initially dry bank cells can remain a wettable margin');
 assert.equal(dry.sample(lake.x+radius+2.1,lake.z),null);
});

test('lake sampling does not fill the crescent outside the actual 72-sided rendered shoreline',()=>{
 // Terrain.addLakes uses NS=72 outer vertices. For a circular pond the
 // midpoint of an edge lies at R*cos(pi/72), not at the analytical radius R.
 const lake={x:0,z:0,r:100,level:170,pond:true},angle=Math.PI/72,R=132,polygonRadius=R*Math.cos(angle),outsidePolygon=(polygonRadius+R)/2;
 const domain=new InlandDomain({sample:()=>null},{height:()=>11,lakes:[lake]});
 assert.ok(domain.sample((polygonRadius-.01)*Math.cos(angle),(polygonRadius-.01)*Math.sin(angle)));
 assert.equal(domain.sample(outsidePolygon*Math.cos(angle),outsidePolygon*Math.sin(angle)),null,'an analytical radius cannot extend high lake stage beyond its drawn polygon over low terrain');
});

test('cached x/y free-fall barriers preserve independently balanced lakes and each closed component volume',()=>{
 for(const axis of [0,1]){
  const nx=12,ny=10,split=axis===0?6:5,s=new ShallowWaterCore({nx,ny,dx:.7,dy:1.1,manning:0});
  const side=(x,y)=>(axis===0?x:y)<split;
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const high=side(x,y),stage=high?170:10,depth=(high?12:2)+.2*Math.sin(x*.3)*Math.cos(y*.4);s.set(y*nx+x,{bed:stage-depth,eta:stage});}
  if(axis===0)for(let y=0;y<ny;y++)s.barrierX[y*(nx+1)+split]=1;else for(let x=0;x<nx;x++)s.barrierY[split*nx+x]=1;
  const initial=s.h.slice();for(let step=0;step<40;step++)s.step(.05);
  assert.ok(maxAbs(s.h.map((h,i)=>h-initial[i]))<2e-11);assert.ok(maxAbs(s.u)<2e-11&&maxAbs(s.v)<2e-11);
  const impulse=axis===0?5*nx+split-1:(split-1)*nx+5;s.h[impulse]+=.1;
  const volumes=()=>{const v=[0,0];for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)v[side(x,y)?0:1]+=s.h[y*nx+x]*s.dx*s.dy;return v;};
  const before=volumes();for(let step=0;step<80;step++)s.step(.02);const after=volumes();near(after[0],before[0],1e-9);near(after[1],before[1],1e-9);assert.equal(s.boundaryVolume,0);
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++)if(!side(x,y))near(s.h[y*nx+x],initial[y*nx+x],2e-11);
  if(axis===0)for(let y=0;y<ny;y++)assert.equal(s.fluxX[y*(nx+1)+split],0);else for(let x=0;x<nx;x++)assert.equal(s.fluxY[split*nx+x],0);
 }
});

test('a barrier face is equivalent to two independent reflective-wall solves, including moving momentum',()=>{
 for(const axis of [0,1]){
  const nx=12,ny=10,split=axis===0?6:5,options={dx:.7,dy:1.1,manning:0};
  const whole=new ShallowWaterCore({nx,ny,...options}),a=new ShallowWaterCore({nx:axis===0?split:nx,ny:axis===0?ny:split,...options}),b=new ShallowWaterCore({nx:axis===0?nx-split:nx,ny:axis===0?ny:ny-split,...options});
  const local=(x,y)=>{const first=(axis===0?x:y)<split,target=first?a:b,X=axis===0&&!first?x-split:x,Y=axis===1&&!first?y-split:y;return[target,Y*target.nx+X];};
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const state={bed:.2*Math.sin(x*.4),h:1+.1*Math.cos(y),u:.7*Math.sin(x),v:.4*Math.cos(y)},[target,i]=local(x,y);whole.set(y*nx+x,state);target.set(i,state);}
  if(axis===0)for(let y=0;y<ny;y++)whole.barrierX[y*(nx+1)+split]=1;else for(let x=0;x<nx;x++)whole.barrierY[split*nx+x]=1;
  whole.step(.002);a.step(.002);b.step(.002);
  for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){const[target,i]=local(x,y);for(const key of ['h','hu','hv'])near(whole[key][y*nx+x],target[key][i],2e-12);}
  assert.equal(whole.boundaryVolume,0);
 }
});

test('driver caches barriers between separate elevation layers without blocking ordinary river grade',()=>{
 const abrupt=built({sample:(x,z)=>ribbon(x,z,x<0?170:10)},{height:x=>(x<0?170:10)-2});
 try{const s=abrupt.solver;for(let y=0;y<abrupt.n;y++)assert.equal(s.core.barrierX[y*(abrupt.n+1)+abrupt.n/2],1);
  assert.ok(s.core.barrierY.every(v=>v===0));const initial=s.h.slice();for(let i=0;i<60;i++)s.step(1/60);assert.ok(maxAbs(s.h.map((h,i)=>h-initial[i]))<1e-11);
 }finally{abrupt.dispose();}
 const gentle=built({sample:(x,z)=>ribbon(x,z,10-.01*x)},{height:x=>8-.01*x});
 try{const s=gentle.solver;assert.ok(s.core.barrierX.every(v=>v===0)&&s.core.barrierY.every(v=>v===0));for(let i=0;i<60;i++)s.step(1/60);assert.ok(s.u[16*32+16]>.05,'real gravity-driven grade still accelerates the water');}finally{gentle.dispose();}
});

test('a real ribbon endpoint retains its outlet direction even when the initial Manning current is zero',()=>{
 const index=new RiverFlowIndex();index.add({x:0,z:-10,y:10,w:4,s:0,travel:0,slope:0,step:true,join:1},{x:0,z:0,y:10,w:4,s:10,travel:10,slope:0,step:true,join:0});
 const f=built(index,{height:()=>9},{n:32,cell:1});
 try{const s=f.solver,i=at(f,.5,-.5);near(s.inV[i],0);assert.ok(s.outletZ[i]>0);assert.equal(s.reservoir[i],1);
  for(const side of ['west','east','south','north'])s.core.setBoundary(side,'wall');const volume=s.core.volume();
  for(let step=0;step<30;step++)s.step(1/60);assert.ok(s.v[i]>.1);assert.ok(s.core.volume()<volume);near(s.core.volume()-s.core.boundaryVolume,volume,1e-9);
 }finally{f.dispose();}
});
