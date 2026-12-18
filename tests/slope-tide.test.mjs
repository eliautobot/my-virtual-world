// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { SLOPE, STRIDE, community, follow } from '../client/js/render/slope-fauna.js';
import { SlopeEncounters } from '../client/js/render/slope-encounters.js';
import { FishSchool } from '../client/js/render/fish-school.js';
import { TideLine, available, contact, focusFish, gap, heavy, point } from '../client/js/player/tide-line.js';
import { DIVE_SPECIES } from '../shared/dive-catch.js';

const atlas={ground:{height:()=>-250},section:()=>null};
const clear=()=>true,dt=.05;
function resident(id){
  const spec=DIVE_SPECIES.find(s=>s.id===id);
  assert.equal(spec.name,SLOPE[id]);
  return {id,name:'slope:'+id,length:(spec.min+spec.max)/2,speed:.07,radius:1.3,phase:.5,direction:1,
    depth:STRIDE[id]?250:240,originX:0,originZ:0,clock:.5,until:0};
}

function scene(f){
  const site={id:25,sea:0,x:0,z:0,depth:250,seed:117};
  const patch={site,fauna:[f]},school=new FishSchool(),group=new Group();
  const life={school,atlas,group,patches:new Set([patch]),level:'normal',low:true};
  const sim=new SlopeEncounters(life);
  let t=1;
  assert.ok(follow(f,site,t,dt,1,null,atlas,null));
  const eye=new Vector3(f.x,f.y+1,f.z-4);
  const dir=new Vector3().copy(f).sub(eye).normalize();
  const line=new TideLine();
  const frame=(time=t+dt,frustum)=>{
    t=time;
    line.tick(eye,eye,t,dt,clear);
    school.sense(t,atlas,true);
    sim.update(eye,dir,eye,t,dt,1,true,frustum);
    return t;
  };
  frame();
  function hit(){
    const aim=focusFish(school.members,eye,dir,eye,t,clear);
    assert.equal(aim?.f,f,f.id);
    assert.ok(line.start(eye,dir,aim,t));
    for(let i=0;i<10 && line.state==='cast';i++)frame();
    assert.equal(f.tide,line,f.id);
    frame();
  }
  return {eye,dir,frame,hit,line,school,group,sim,patch,life};
}

test('all 21 slope meshes can be aimed at and react to a real TideLine hit',()=>{
  assert.equal(Object.keys(SLOPE).length,21);
  for(const id of Object.keys(SLOPE)){
    const f=resident(id);
    const {school,group,line,hit,frame}=scene(f);
    assert.equal(f.species,id);
    assert.equal(f.span,f.length);
    assert.ok(school.members.has(f) && available(f,f.drawn),id);
    assert.equal(f.swam,f.drawn);
    assert.ok(Number.isFinite(f.vx+f.vy+f.vz),id);
    if(STRIDE[id])assert.ok(f.y>-250,'target the torso, not the ground');
    const mesh=group.children.find(m=>m.visible);
    const axis=id==='siphon'||id==='comb'?new Vector3(0,1,0):new Vector3(0,0,1);
    axis.applyQuaternion(mesh.quaternion);
    assert.ok(axis.distanceTo(new Vector3().copy(contact(f,1)).sub(f))<1e-8,id);
    const initial=mesh.quaternion.clone();
    hit();
    assert.equal(line.state,heavy(f)?'tow':'struggle',id);
    assert.equal(f.action,heavy(f)?'Surging':'Struggling',id);
    assert.ok(mesh.visible && mesh.quaternion.angleTo(initial)>.001,id);
    assert.ok(!available(f,f.swam));
    const pos=point(f);
    assert.ok(line.cut(f.swam));
    frame();
    assert.ok(!f.tide && !f.taken && f.flightUntil>f.swam && f.alert>.5,id);
    assert.ok(gap(f,pos)<.4,id+' snapped on release');
  }
});

test('oversized swimmers and upright colonies surge under load, then flee a parted line',()=>{
  for(const id of ['siphon','oarfish','sunfish']){
    const f=resident(id),{hit,line,frame}=scene(f);
    hit();
    const start=point(f);
    for(let i=0;i<170 && line.state==='tow';i++)frame();
    assert.equal(line.state,'idle',id);
    assert.ok(!f.taken && !f.tide && f.flightUntil>f.swam,id);
    assert.ok(gap(f,start)>.6,id);
    assert.equal(f.action,'Evading',id);
    const away=point(f);
    frame();
    assert.ok(gap(f,away)<.35,id);
  }
});

test('walker and drifter follow the reel, then stay gone until the return fade',()=>{
  for(const id of ['isopod','yeti','scotoplanes','comb','batfish']){
    const f=resident(id),{line,hit,frame,eye,group}=scene(f);
    hit();
    let moved=false;
    for(let i=0;i<70 && line.state!=='idle';i++){
      frame();
      if(line.state==='retrieve' && gap(f,eye)<2){
        moved=true;
        assert.equal(f.drawn,f.swam);
        assert.ok(group.children.some(m=>m.visible && gap(m.position,eye)<2.2));
      }
    }
    assert.ok(moved && f.taken && !f.tide,id);
    assert.ok(group.children.every(m=>!m.visible));
    frame(f.until-.01);
    assert.ok(!available(f,f.until-.01) && f.drawn==null);
    frame(f.until);
    assert.ok(!f.taken && f.fade===0 && !available(f,f.until));
    frame(f.until+.4);
    assert.ok(available(f,f.drawn),id);
    if(STRIDE[id])assert.ok(f.y<-249.8);
  }
});

test('cutting a lifted sea pig releases it where it is, then plants its feet again',()=>{
  const f=resident('scotoplanes'),{line,hit,frame,eye}=scene(f);
  hit();
  for(let i=0;i<50 && gap(f,eye)>2;i++)frame();
  assert.equal(line.state,'retrieve');
  const pos=point(f);
  line.cut(f.swam);frame();
  assert.equal(f.action,'Sinking');
  assert.ok(f.y<pos.y && gap(f,pos)<.1);
  for(let i=0;i<24;i++)frame();
  assert.ok(!f.lifted && !f.taken && f.bedY===-250);
});

test('culls, draw budget, pool reuse and wildlife-off invalidate previous locks immediately',()=>{
  const f=resident('isopod'),{frame,patch,life,school,group}=scene(f);
  frame(undefined,{intersectsSphere:()=>false});
  assert.ok(f.drawn==null && !available(f,f.swam));
  for(let i=0;i<6;i++)patch.fauna.push({...resident('isopod'),originZ:-1-i*.2});
  const now=frame();
  assert.equal([...school.members].filter(m=>available(m,now)).length,6);
  assert.equal(group.children.filter(m=>m.visible).length,6);
  assert.ok(f.drawn==null && !available(f,now));
  life.level='off';frame();
  assert.ok([...school.members].every(m=>m.drawn==null && !available(m,now)));
  assert.ok(group.children.every(m=>!m.visible));
});

test('scope recoil cannot make a committed crossing shot pass through a lionfish',()=>{
  const f=resident('lionfish'),{frame,line,eye,dir,school}=scene(f);
  const aim=focusFish(school.members,eye,dir,eye,f.drawn,clear);
  assert.ok(line.start(eye,dir,aim,f.drawn));
  const away={intersectsSphere:()=>false};
  for(let i=0;i<8 && line.state==='cast';i++)frame(undefined,away);
  assert.equal(line.state,'struggle');
  assert.equal(f.tide,line);
});

test('a streamed-out site preserves a landed resident’s cooldown without retaining its mesh target',()=>{
  const {patch,sim,frame,school}=scene(resident('isopod'));
  const {site}=patch;
  for(let i=1;i<=100;i++){
    site.id=i;
    patch.fauna=community(site);
    if(patch.fauna.length)break;
  }
  const f=patch.fauna[0];
  f.taken=true;f.until=18;
  school.members.add(f);
  sim.release(patch);
  assert.ok(!school.members.has(f));
  patch.fauna=undefined;
  frame(2);
  assert.notEqual(patch.fauna[0],f);
  assert.equal(patch.fauna[0].until,18);
  assert.equal(patch.fauna[0].drawn,undefined);
});
