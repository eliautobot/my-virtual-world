// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {fitEstuary} from '../client/js/render/river-estuary.js';
import {RiverFlowIndex} from '../client/js/render/river-flow-query.js';
import {RiverFluid} from '../client/js/render/river-fluid.js';

const sea=-2.4;
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} differs from ${b}`);
const reach=()=>Array.from({length:81},(_,i)=>({
 x:i-40,z:0,s:i,y:sea-.04+(40-i)*.055,w:18,travel:i,slope:.055,join:1
}));

test('the free surface meets sea level with a tangent, but the hydraulic reach extends offshore',()=>{
 const rows=reach(),index=new RiverFlowIndex();
 fitEstuary(rows,'sea',sea);
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i];
  assert.ok(b.y<=a.y&&b.y+.04>=sea-1e-10);
  assert.ok(b.seaMix>=a.seaMix&&b.seaMix<=1);
  index.add(a,b);
 }
 near(rows[0].seaMix,0);near(rows[0].y+.04,sea+2.2);
 const middle=index.estuaryAt(-7.5,0);
 assert.ok(middle.seaMix>0&&middle.seaMix<1);
 near(middle.seaMix,(rows[32].seaMix+rows[33].seaMix)/2);
 for(let x=5;x<40;x+=.25){
  const q=index.estuaryAt(x,0);
  near(q.level,sea);near(q.seaMix,1);near(q.slope,0);
  assert.equal(q.join,1,'never use the free-fall sink');
 }
 assert.equal(index.estuaryAt(42,0),null);
 assert.equal(index.estuaryAt(0,22),null);
 assert.equal(index.estuaryAt(800,400),null);
});

test('lake, tributary, pool and fall surfaces do not acquire an ocean boundary',()=>{
 for(const mouth of ['river2','pool3','lake1',undefined]){
  const rows=reach();fitEstuary(rows,mouth,sea);assert.deepEqual(rows,reach());
 }
 for(const flag of ['brk','hide','step','connection']){
  const rows=reach().slice(0,41);rows[32][flag]=true;
  fitEstuary(rows,'sea',sea);
  assert.equal(rows[32].seaLevel,undefined);
  assert.equal(rows[31].seaMix,undefined);
  near(rows.at(-1).seaMix,1);near(rows.at(-1).y+.04,sea);
 }
});

function basin({head=0,coastal=true,ground=()=>sea-2,rocks=[],half=3}={}){
 const index={sample:(x,z)=>Math.abs(x)>half||Math.abs(z)>half?null:{
  level:sea+head,seaLevel:coastal?sea:undefined,seaMix:coastal?1:0,
  width:6,join:1,slope:0,factor:1,current:{x:0,z:0}
 }};
 const f=new RiverFluid(index,{height:ground},rocks,{cell:1,n:16});
 f.request(0,0);while(f.pending)f.build();
 return f;
}

test('an actual submerged outlet drains excess, admits backwash, and accounts for every litre',()=>{
 for(const head of [.55,-.32,0]){
  const f=basin({head,ground:(x,z)=>sea-1.6-.07*x+.04*z}),s=f.solver;
  const before=s.core.volume();
  assert.ok(s.seaPorts.filter(Boolean).length===20);
  for(let i=0;i<90;i++)s.step(.05);
  const delta=s.core.volume()-before;
  near(delta,s.core.boundaryVolume,1e-8);
  assert.ok(s.h.every(h=>Number.isFinite(h)&&h>=0));
  if(head)assert.ok(delta*head<0);
  near(delta,-36*head,.04);
  f.dispose();
 }
});

test('dry banks, stones and non-coastal ribbon ends cannot leak to sea',()=>{
 for(const options of [{coastal:false},{ground:(x,z)=>Math.max(Math.abs(x),Math.abs(z))<3?sea-2:sea+.2}]){
  const f=basin({...options,head:.4}),s=f.solver;
  assert.equal(s.seaPorts,undefined);s.step(.2);near(s.core.boundaryVolume,0);f.dispose();
 }
 const f=basin({rocks:[{x:3.5,z:.5,r:.4},{x:2.5,z:1.5,r:.4}]}),s=f.solver;
 assert.ok(!s.seaPorts[8*16+10]?.east,'rock just outside the ribbon');
 assert.ok(!s.seaPorts[9*16+10]?.east,'rock in the ribbon');
 assert.ok(s.seaPorts[7*16+10]?.east,'adjacent open water');
 f.dispose();
});

test('a moving window can end in the sea without closing the mouth',()=>{
 const f=basin({half:12,head:.3}),s=f.solver;
 assert.equal(s.seaPorts.filter(Boolean).length,60);
 const before=s.core.volume();
 for(let i=0;i<32;i++)s.step(.05);
 assert.ok(s.core.volume()<before);
 near(s.core.volume()-before,s.core.boundaryVolume);
 f.request(8,0);while(f.pending)f.build();
 assert.ok(f.solver.seaPorts.some(p=>p.east));
 f.dispose();
});
