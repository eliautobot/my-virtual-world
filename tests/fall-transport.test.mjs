// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {RiverFluidSolver} from '../client/js/render/river-fluid-solver.js';
import {makeRollover,RIVER_ACROSS} from '../client/js/render/fall-rollover.js';
import {buildInlandJets,applyInlandJets} from '../client/js/render/inland-jets.js';
import {Island,defaultIsland} from '../shared/terrain.js';

const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,a+' != '+b);
const mass=(s,c)=>c.reduce((sum,v,i)=>sum+v*s.h[i]*s.cell*s.cell,0);
const sum=a=>a.reduce((m,v)=>m+v,0);

function fall(x=0,y=20,F=8) {
  const sheet=makeRollover({
    inlet:RIVER_ACROSS.map(t=>[x,y,(t-.5)*4]),
    tangent:RIVER_ACROSS.map(()=>[1,0,0]), dx:1,dz:0,
    v:2,F,length:1,drawdown:.18,spread:.5
  });
  return {sheet,drop:{riverId:'r',w:4,pool:'p'}};
}

function grid(f={},x=-12,z=-12) {
  const n=32,cell=1,s=new RiverFluidSolver({n,cell,open:false});
  const sample=(x,z)=>x<0 ?
    {kind:'river',level:20,join:0,riverId:'r',current:{x:1.4,z:.3}} :
    {kind:'lake',level:12,lake:{id:'p'}};
  Object.assign(f,{solver:s,x,z,n,cell,domain:{sample},ground:{height:x=>x<0?19:11},flow:[]});
  for (let i=0;i<n*n;i++) {
    const q=f.flow[i]=sample(x+i%n+.5), upstream=q.kind==='river';
    s.set(i,{depth:1,level:q.level,u:q.current?.x,v:q.current?.z,
      drag:0,reservoir:upstream,sediment:upstream?.35:.02});
    s.foam[i]=upstream?.2:0;
  }
  return f;
}

const drive=(f,dt)=>applyInlandJets(f.solver,f.solver.jets,dt);
const bind=(f,...r)=>f.solver.jets=buildInlandJets(f,r);
function budget(f) {
  const b=f.fallTransport.ledger;
  near(b.withdrawn+b.externalIn,b.deposited+b.airborne+b.externalOut);
  for (const key of ['volume','px','pz','sediment','foam']) {
    near(b.withdrawnLoad[key]+b.externalInLoad[key]+(key==='foam'?b.foamGenerated:0),
      b.depositedLoad[key]+b.externalOutLoad[key]+b.airborneLoad[key]);
  }
}

test('a finite pulse carries the donor momentum and tracers on the rendered clock, including a fractional final step',()=>{
  const f=grid(),s=f.solver,r=fall(),[link]=bind(f,r);
  const before=s.core.volume(),sediment=mass(s,s.sediment),px=sum(s.core.hu),pz=sum(s.core.hv);
  const T=r.sheet.length/r.sheet.v+r.sheet.time;
  near(link.duration,T);
  assert.ok(!s.reservoir.some(Boolean));
  near(drive(f,.1),0);
  const launched=link.airborne;
  assert.ok(launched>0);
  near(before-s.core.volume(),launched);
  near(px-sum(s.core.hu),launched*1.4);
  near(pz-sum(s.core.hv),launched*.3);
  near(sediment-mass(s,s.sediment),launched*.35);
  near(link.sample(0).aeration,.2);
  assert.equal(link.sample(1),null);
  // Gate the supply for exactly one pulse, without touching in-flight water.
  for (const [i] of link.donors) s.core.set(i,{u:-10});
  const remainingX=sum(s.core.hu);
  near(drive(f,T-.1),0);
  near(link.discharge,0);
  assert.ok(link.sample(.97).aeration>.2);
  near(drive(f,.03),launched*.3);
  near(drive(f,.18),launched*.7);
  near(drive(f,2*T),0);
  near(s.core.volume(),before);
  near(link.airborne,0);
  near(mass(s,s.sediment),sediment);
  near(sum(s.core.hu),remainingX+launched*1.4);
  near(sum(s.core.hv),pz);
  assert.ok(link.targets.some(({i})=>s.foam[i]>0));
  assert.ok(f.fallTransport.ledger.foamGenerated>0);
  budget(f);
});

test('dry, solid, wrong river, wrong level, and unrelated lake lanes cannot create a jet',()=>{
  for (const mode of ['dry','solid','id','level','lake']) {
    const f=grid(),r=fall(),s=f.solver;
    for (const [i,q] of f.flow.entries()) if (q.kind==='river') {
      if (mode==='dry') s.core.set(i,{h:0});
      if (mode==='solid') s.core.set(i,{solid:true});
      if (mode==='id') q.riverId='other';
      if (mode==='level') q.level=26;
      if (mode==='lake') q.kind='lake';
    }
    bind(f,r);
    near(drive(f,20),0);
    near(f.fallTransport.ledger.withdrawn,0);
    near(f.fallTransport.ledger.externalIn,0);
    budget(f);
  }
});

test('a fitted headwater beyond the ribbon uses only the matching tarn outlet; removing a link exports its transit once',()=>{
  const f=grid(),r=fall();
  Object.assign(r.drop,{kind:'fall',lipBack:8,i:1});
  const lake={tarn:true,outlet:{x:8,z:6}};
  for (const q of f.flow) if (q.kind==='river') Object.assign(q,{kind:'lake',lake});
  bind(f,r);drive(f,.1);
  near(r.transport.airborne,0);
  lake.outlet.z=0;
  bind(f,r,r);drive(f,.1);
  const volume=r.transport.airborne;
  assert.ok(volume>0);
  assert.equal(f.solver.jets.length,1);
  bind(f);bind(f);
  near(f.fallTransport.ledger.externalOut,volume);
  budget(f);
});

test('supply cannot exceed stored water and a mismatched impact pool is an explicit unresolved sink',()=>{
  const f=grid(),r=fall(),s=f.solver;
  r.drop.pool='other';
  const [link]=bind(f,r);
  assert.equal(link.targets.length,0);
  const before=s.core.volume();
  drive(f,10);drive(f,10);
  const b=f.fallTransport.ledger;
  near(b.withdrawn,link.donors.length);
  near(b.deposited,0);
  near(b.externalOut,b.withdrawn);
  near(before-s.core.volume(),b.withdrawn);
  assert.ok(s.h.every(h=>h>=0));
  budget(f);
});

test('rebind in flight uses fresh world indices; crop does not amplify impact; offscreen export is not replayed',()=>{
  const f=grid(),r=fall(),[link]=bind(f,r);
  drive(f,.12);
  const pulse=link.airborne;
  grid(f,-10,0);
  assert.equal(bind(f,r)[0],link);
  const initial=f.solver.core.volume();
  for (const [i] of link.donors) f.solver.core.set(i,{u:-9});
  // The missing half of the inlet is a reference boundary, not a second
  // source for the resolved half. Its new water has not arrived yet.
  near(drive(f,link.duration),pulse*.5);
  near(f.solver.core.volume()-initial,pulse*.5);
  const b=f.fallTransport.ledger;
  near(b.externalOut,pulse*.5);
  assert.ok(b.externalIn>0);
  near(b.airborne,b.externalIn);
  budget(f);
  grid(f,100,100);bind(f,r);
  near(link.airborne,0);
  near(b.airborne,0);
  budget(f);
  grid(f);bind(f,r);
  near(drive(f,.1),0);
  budget(f);
});

test('a drained cascade bench must receive water before the next lip can withdraw it',()=>{
  const f=grid(),s=f.solver,a=fall(),b=fall(4,12,5);
  for (const [i,q] of f.flow.entries()) {
    const x=f.x+i%f.n+.5;
    if (x>=0 && x<4) {
      Object.assign(q,{kind:'river',riverId:'r',join:0});
      s.core.set(i,{h:0});
    } else if (x>=4) {
      q.level=7;
      s.set(i,{depth:1,level:7});
    }
  }
  const [A,B]=bind(f,a,b);
  const before=s.core.volume();
  drive(f,A.duration+.25);
  assert.ok(A.impactRate>0);
  near(B.airborne,0);
  drive(f,.02);
  assert.ok(B.airborne>0);
  near(B.impactRate,0);
  drive(f,B.duration);
  assert.ok(B.impactRate>0);
  near(s.core.volume()+A.airborne+B.airborne,before);
  budget(f);
});

test('actual rendered high fall and cascade bind to measured wet sections, solver substeps and landing levels',async()=>{
  const hooks=registerHooks({resolve(spec,ctx,next){
    if(spec==='./scene.js')return {url:'data:text/javascript,export const GU=new Proxy({},{get:(o,k)=>o[k]??=({value:0})});',shortCircuit:true};
    if(spec==='../core/state.js')return {url:'data:text/javascript,export const bus={on(){},off(){},emit(){}};export const S={};',shortCircuit:true};
    return next(spec.startsWith('/shared/')?new URL('..'+spec,import.meta.url).href:spec,ctx);
  }});
  const {RiversLayer}=await import('../client/js/render/rivers.js').finally(()=>hooks.deregister());
  const island=new Island(defaultIsland({seed:'rivers-test:island'})),layer=new RiversLayer(island);
  const f=layer.fluid;
  try {
    assert.equal(f.impacts,layer.rollovers);
    for (const kind of ['fall','cascade']) {
      const r=layer.rollovers.find(q=>q.drop.kind===kind && q.riverRow!==undefined);
      f.request(r.drop.x,r.drop.z);
      while(f.pending)f.build();
      const s=f.solver,links=s.jets;
      assert.ok(links.includes(r.transport));
      if (kind==='cascade') assert.ok(links.length>=2);
      const before=s.core.volume(),advanced=s.step(.2,{maxSubsteps:1});
      assert.ok(advanced>0 && advanced<.2);
      for (const link of links) {
        assert.ok(link.donors.length && link.targets.length);
        near(link.time,advanced);
        assert.ok(link.discharge>0);
        near(link.impactRate,0);
      }
      near(s.core.volume()-before,s.core.boundaryVolume-s.sinkVolume,1e-7);
      const T=layer.curtain.attributes.aFall.getZ(r.start);
      near(r.transport.duration,T,1e-5);
      if (kind==='cascade') {
        for (let step=0; step<150 && !s.sourceVolume; ++step) s.step(.05);
        assert.ok(s.sourceVolume>0);
        near(s.core.volume()-before,s.core.boundaryVolume+s.sourceVolume-s.sinkVolume,1e-7);
      } else {
        // Exercise the full long flight without running a whole island for six seconds.
        assert.ok(drive(f,r.transport.duration)>0);
      }
      budget(f);
    }
  } finally { layer.dispose(); }
});
