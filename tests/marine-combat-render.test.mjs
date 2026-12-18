// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import './helpers/client-paths.mjs';
import { FishSchool, swim3D } from '../client/js/render/fish-school.js';
import { swimResident, schoolFrame } from '../client/js/render/ocean-residents.js';
import { follow, SLOPE, STRIDE } from '../client/js/render/slope-fauna.js';
import { patrol } from '../client/js/render/abyss-ecology.js';
import { PODS } from '../client/js/render/whale-routes.js';

globalThis.window={devicePixelRatio:1};
globalThis.localStorage={getItem:k=>k==='mvw.quality'?'low':null};
const { Passage }=await import('../client/js/render/ocean-pods.js');
const { Expedition }=await import('../client/js/render/expedition.js');
const { PelagicModels }=await import('../client/js/render/pelagic-models.js');
const { GU }=await import('../client/js/render/scene.js');
const { swimWild,trackWild }=await import('../client/js/render/fish-wild.js');
const { init }=await import('../client/js/render/ocean-life.js');
const { S }=await import('../client/js/core/state.js');
delete globalThis.window;
delete globalThis.localStorage;

const dt=.05,atlas={section:()=>null,ground:{height:()=>-16,water:()=>({kind:'sea'})}};
const site={id:1,x:0,y:-16,z:0,depth:16,sea:0};
const battle=(dead=false)=>({dead,deathAt:2,mode:dead?'idle':'rush',
  pose:{x:1,y:-5,z:3,yaw:.84,pitch:-.3,roll:1.52,rate:dead?0:2}});
function check(f,t,school){
  const p=f.battle.pose;
  for(const k of ['x','y','z','yaw','pitch'])assert.equal(f[k],p[k]);
  assert.equal(f.bank,p.roll);assert.equal(f.tempo,p.rate);
  assert.equal(f.swam,t);assert.equal(f.fade,1);
  if(school)assert.ok(school.members.has(f));
}

test('a targeted shoal member is neither eaten on an old pursuit nor lost from the registry',()=>{
  const school=new FishSchool(),prey={name:'dart',scale:.3,phase:1},hunter={name:'hunter',scale:1.5,phase:0};
  const step=(f,t,z)=>swim3D(f,{x:0,y:-5,z,yaw:0,action:'Cruising'},t,dt,null,school,
    m=>{m.lo=-15;m.hi=-1;return true;});
  step(prey,1,.6);step(hunter,1,0);school.sense(1);
  assert.equal(hunter.prey,prey);
  prey.battle=battle();hunter.lunge=2;
  step(hunter,1.05,0);assert.equal(hunter.prey,null);
  step(prey,1.05,.6);check(prey,1.05,school);
  prey.battle=battle(true);
  const clock=prey.clock;
  for(const t of [2,2.2,2.4]){
    step(prey,t,0);school.sense(t);check(prey,t,school);
    assert.equal(prey.clock,clock);assert.equal(hunter.prey,null);assert.ok(!prey.taken);
  }
  prey.taken=true;assert.equal(step(prey,2.5,0),false);
  school.sense(3);assert.ok(!school.members.has(prey));
});

test('reef crabs and jellies register under catch IDs and freeze their individual shader clock',()=>{
  const school=new FishSchool(),pod={site,phase:1},frame=schoolFrame(pod,1,1);
  const app={terrain:{oceanAtlas:{}},stage:{scene:new Group(),underOnly:[],q:{name:'low'}}};
  S.world={};init(app);
  const life=app.oceanLife,colors=[];
  const batch={count:0,instanceMatrix:{count:8},geometry:{attributes:{}},setMatrixAt(){},
    setColorAt(i,c){colors.push(c.toArray());}};
  life.batches={crab:batch,jelly:batch};
  for(const name of ['crab','jelly']){
    const m={name,scale:.6,i:0,phase:.3,beat:2,offset:0,flank:0,alert:0};
    assert.ok(swimResident(m,pod,frame,1,dt,null,atlas,school));
    assert.ok(school.members.has(m));assert.equal(m.span,.6);
    assert.equal(m.species,name==='crab'?'reef-crab':'jelly');
    m.battle=battle(true);
    for(const t of [2,3]){
      GU.uTime.value=t;
      assert.ok(swimResident(m,pod,frame,t,dt,null,atlas,school));check(m,t,school);
      life.put(name,m.x,m.y,m.z,1,1,1,m.yaw,m.pitch,m.phase+m.extra,m.beat,1,null,m.bank,m);
    }
    assert.deepEqual(colors.at(-1),colors.at(-2));
    assert.equal(colors.at(-1)[1],0);assert.ok(Number.isFinite(colors.at(-1)[0]));
    m.battle=null;m.taken=true;m.until=6;
    assert.equal(swimResident(m,pod,frame,4,dt,null,atlas,school),false);
    assert.ok(swimResident(m,pod,frame,6,dt,null,atlas,school));assert.ok(!m.taken);
  }
});

test('slope residents bypass display pitch, foot placement and absolute-time beats',()=>{
  const school=new FishSchool();
  for(const id of Object.keys(SLOPE)){
    const m={id,length:.7,phase:.1,clock:.6,battle:battle(true)};
    for(const t of [2,3]){
      assert.ok(follow(m,site,t,dt,1,null,atlas,school));check(m,t,school);
      assert.equal(m.clock,.6);
      if(STRIDE[id])assert.ok(m.lifted);
      else assert.equal(m.beat,.1+2+.31*.6);
    }
  }
});

test('ambient marine wildlife retain their own routes until controlled and convert +X to +Z once',()=>{
  const school=new FishSchool(),app={terrain:{}};
  for(const id of ['sea-turtle','jellyfish','crab','whale','dolphin']){
    const sp={id},m={x:3,y:-4,z:6,yaw:.4,pitch:-.2,roll:.12};
    const f=trackWild(sp,m,1,school,dt,1);
    assert.equal(f.species,({jellyfish:'jelly',crab:'reef-crab'})[id]??id);
    assert.equal(f.yaw,.4+Math.PI/2);assert.equal(f.pitch,.2);assert.equal(m.x,3);
    f.battle=battle(true);
    assert.ok(swimWild(app,{sp,a:{}},m,school,dt,2,null));check(f,2,school);
    assert.equal(m.yaw,f.yaw-Math.PI/2);assert.equal(m.pitch,-f.pitch);
    assert.equal(m.roll,f.bank);assert.equal(m.x,1);
  }
});

test('migrants keep their rendered roll and stop both sides of a clip blend on death',()=>{
  const school=new FishSchool(),models=new PelagicModels(new Group()),frames=[];
  const m={id:'hammerhead',length:5,phase:.3,depth:8,speed:.1,clock:0};
  const clips={swim:{frames:24,fps:36},run:{frames:16,fps:30}};
  models.draws.set(m.id,{count:0,length:1,clips,pack:{put(matrix,c,phase,rate,mode,d,prev){
    frames.push([phase,rate,prev]);
  }}});
  for(const t of [1,1.05,2,3]){
    if(t===1.05)m.battle=battle();
    if(t===2)m.battle=battle(true);
    GU.uTime.value=t;
    assert.ok(patrol(m,site,t,dt,null,atlas,school));
    if(m.battle)check(m,t,school);
    assert.ok(models.put(m.id,m.x,m.y,m.z,m.yaw,m.pitch,m.length,m.clock,m.fast,m));
  }
  assert.deepEqual(frames[3],frames[2]);assert.deepEqual(frames[2].slice(1),[0,null]);
});

function giant(holder,kind,info,p,t,site){
  const f=holder.diveFish??={site,species:kind,span:info.span};
  assert.equal(f.site,site);
  if(f.taken)return false;
  Object.assign(p,f.battle?.pose);
  f.drawn=f.swam=t;return true;
}
test('every pod member has its own stable combat holder independent of recycled skeletons',()=>{
  const app={terrain:{params:{seaLevel:0}},stage:{scene:new Group()},diveHunt:{giant}};
  const life={app,low:true,school:new FishSchool(),patches:new Map()};
  const passage=new Passage(life);
  passage.horizon=()=>{};passage.krill={begin(){},visit(){}};
  life.low=false;
  const eye=new Vector3(),aim=new Vector3(0,0,1);
  for(const [kind,info] of Object.entries(PODS)){
    const s={kind,x:0,z:0,sea:0,sign:1,ratio:.9,phase:0,start:0,angle:0,limit:4};
    passage.lanes=new Map([['0,0',s]]);
    const members=Array.from({length:info.count},()=>({root:new Group(),motion:{ticks:0,update(){this.ticks++;}}}));
    passage.pool.species.set(kind,{scene:true,span:1,members});
    const draw=t=>passage.update(eye,aim,null,dt,t,true);
    draw(1);
    assert.equal(new Set(s.animals.map(a=>a.diveFish.site)).size,info.count);
    const f=s.animals.at(-1).diveFish,rig=members.at(-1);
    assert.equal(f.species,kind);assert.ok(f.span>0);
    for(const a of s.animals)a.diveFish.taken=true;
    f.taken=false;f.battle=battle(true);
    draw(20);
    assert.equal(members[0],rig);assert.equal(rig.motion.ticks,1);
    assert.equal(f.drawn,20);assert.deepEqual(rig.root.position.toArray(),[1,-5,3]);
    assert.equal(passage.spray.visible,false);assert.equal(life.school.visitors.length,0);
  }
});

test('a den bait fish survives the strike window, then follows the retrieval line with no live stroke',()=>{
  const m={name:'dart',scale:.4,phase:.1,clock:2,battle:battle()};
  const data={site:{...site,angle:0,sin:0,cos:1,width:7,length:14},bait:[m]};
  const life={low:true,put:()=>true,atlas:null};
  const p={kind:'moray',age:0,pulse:1};
  const sim={life,targets:[]},root=new Group();
  root.position.set(1,-5+.23,3-7.48);
  for(let j=1;j<4;j++)data.bait[j]={until:99};
  // The fighting bait is exactly at the eel's mouth during its strike.
  Passage.prototype.ambush.call(sim,root,p,1,0,data,dt,null);
  assert.equal(sim.targets[0],m);assert.equal(m.drawn,1);assert.ok(!m.taken);
  m.battle=battle(true);m.battle.pose=null;
  m.tide={state:'retrieve'};m.x=4;
  const clock=m.clock;
  Passage.prototype.ambush.call(sim,null,p,2,0,data,dt,null);
  assert.equal(m.drawn,2);assert.equal(m.x,4);assert.equal(m.clock,clock);
  assert.equal(m.tempo,0);assert.equal(m.bite,0);
});

test('a giant combat pose interrupts a native jet and stops the dead mixer',()=>{
  const o=new Group(),rig=o.userData;
  rig.ready=true;rig.span=15;
  o.diveFish={site:1,battle:battle(true)};
  rig.animate=(t,interest,step,mode,rate)=>{assert.equal(t,2);assert.equal(step,0);assert.equal(rate,0);};
  const sim={giants:{octopus:o},life:{app:{diveHunt:{giant}},atlas},
    eye:new Vector3(),dir:new Vector3(0,0,1),escape:{lane:{},samples:new Map(),react:assert.fail}};
  Expedition.prototype.giant.call(sim,'octopus',site,{x:0,y:-5,z:1,yaw:0},4,dt,3,null);
  assert.equal(sim.escape.lane,null);assert.equal(o.visible,true);
  assert.deepEqual(o.position.toArray(),[1,-5,3]);assert.equal(o.rotation.z,1.52);
});
