// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { oceanRelief } from '../shared/terrain.js';
import { speciesOf } from '../shared/fish-species.js';
import { OceanAtlas, worldPoint, habitat, escapeCourse } from '../client/js/render/ocean-habitat.js';
import { cavernSkin, reefShapes } from '../client/js/render/ocean-shapes.js';
import { migrants, patrol, den, GIANTS, PELAGIC, occupied } from '../client/js/render/abyss-ecology.js';
import { createGiant } from '../client/js/render/abyss-creatures.js';
import { diveLocker,KITS } from '../client/js/player/dive-kit.js';
import { swimHeight, resetSwim, startDive } from '../client/js/player/swim-motion.js';
function sea(d=110){
  return new OceanAtlas({params:{seaLevel:0,seed:'azurite'},ground:{
    water:()=>({kind:'sea'}),height:()=>-d
  }});
}

test('rifts leave the coast and original water column intact; metre-scale relief varies across each district',()=>{
  const span=[];
  for(let x=-175;x<=175;x+=1.4) for(const d of [0,7,17,18,28,54,110]){
    const delta=oceanRelief(x,1679,d,817);
    if(d<=17)assert.equal(delta,0);
    assert.ok(delta>=0 && delta<=Math.max(0,d-15));
    assert.equal(delta,oceanRelief(x,1679,d,817));
    if(d===110)span.push(delta);
  }
  assert.ok(Math.max(...span)-Math.min(...span)>21);
  assert.notEqual(habitat(0,1680,110),habitat(0,1570,110));
});

test('mega caverns span multiple streaming cells without internal walls or invisible colliders',()=>{
  const a=sea(), s=a.deep(0,14);
  assert.ok(s.mega && s.length>=24);
  const g=cavernSkin(s);
  assert.ok(g.attributes.position.array.every(Number.isFinite));
  assert.ok(g.boundingSphere.radius>25);g.dispose();
  for(let u=-s.length;u<=s.length;u+=.25){
    const p=worldPoint(s,u,0), q=a.section(p.x,p.z);
    assert.equal(q.site,s);
    assert.ok(q.ceiling>s.base+8 && q.top>q.ceiling);
    const wall=worldPoint(s,u,14);
    assert.equal(a.section(wall.x,wall.z).ceiling,-Infinity);
  }
  assert.equal(sea(15).deep(0,14),null);
  a.terrain.ground=sea(7).terrain.ground;
  assert.equal(a.deep(0,14),null);
});

test('forced ascent in both directions exits the cavern before rising',()=>{
  const a=sea(), s=a.deep(-1,-1);
  for(const sign of [-1,1]){
    let {x,z}=worldPoint(s,sign*.37,6);
    for(let j=0;j<420;j++){
      const q=a.section(x,z);
      if(!q)break;
      assert.ok(Number.isFinite(q.ceiling));
      const v=escapeCourse(q,s.base+3);
      x+=v.x/20;z+=v.z/20;
    }
    assert.equal(a.section(x,z),null);
  }
});

test('large animals animate their skeletons at rest and in close encounters with finite transforms',()=>{
  const s=sea().deep(0,14);
  for(const id of Object.keys(GIANTS)){
    const o=createGiant(id), m=o.children.find(m=>m.isSkinnedMesh);
    assert.ok(m && m.geometry.index.count/3<22000 && m.geometry.groups.length<=2);
    assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
    const b=m.skeleton.bones.at(-1);
    o.userData.animate(0,0);o.updateMatrixWorld(true);
    const before=b.matrixWorld.clone();
    for(let i=0;i<24;i++){
      o.userData.animate(i/3,i/24);o.updateMatrixWorld(true);
      const q=den(s,id,i/3);
      assert.ok(Number.isFinite(q.x+q.z+q.yaw));
      assert.ok(m.skeleton.bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)));
    }
    assert.ok(!b.matrixWorld.equals(before) || m.skeleton.bones.some(b=>Math.abs(b.rotation.z)>.01));
    o.userData.dispose();
  }
});

test('actual fishing species cover the reef, open blue and abyss; net fish flee and cool down',()=>{
  const names=new Set();
  for(const depth of [8,39,72,125]){
    const a=sea(depth);
    for(let i=-8;i<=8;i++){
      const s=a.site(i,1);
      for(const m of migrants(s)){
        assert.ok(speciesOf(m.id));names.add(m.id);
        if(!patrol(m,s,10,.05,null,a))continue;
        assert.ok(m.y<0 && m.y>-depth);
        if(m.net){
          patrol(m,s,10.1,.1,{x:m.x+.4,y:m.y,z:m.z,speed:2},a);
          assert.ok(m.alert>.1);
          m.until=22;assert.equal(patrol(m,s,12,.1,null,a),false);
        }
      }
    }
  }
  assert.deepEqual([...names].sort(),[...PELAGIC].sort());
  for(const id of ['bluemarlin','hammerhead','bullshark','abyssalsquid','squidreef'])assert.ok(names.has(id));
});

test('Furnace crabs live only on hot deep slopes; the squid needs room above the roof',()=>{
  const s={x:0,z:2525,depth:362,sea:0,base:-351,id:3};
  assert.ok(!occupied({...s,depth:103,base:-91},'crab'));
  assert.ok(!occupied({...s,depth:300,base:-288},'crab'));
  assert.ok(occupied(s,'crab'));
  assert.ok(occupied(s,'squid'));
  assert.ok(!occupied({...s,z:1570},'crab'));
  assert.ok(!occupied({...s,depth:49,base:-40},'crab'));
  assert.ok(!occupied({...s,depth:49,base:-40},'squid'));
});

test('loaner pressure limits work continuously without changing the lake or river',()=>{
  for(const gear of Object.values(KITS)){
    const p={y:-1.2,speed:1,swim:true,wet:{level:0,bed:-300,top:-Infinity,kind:'sea'}};
    resetSwim(p);p.kit=gear;p.airLeft=gear.air;
    startDive(p,0);
    let deepest=0;
    for(let i=0;i<3500 && p.diving;i++){
      swimHeight(p,p.wet,0,1,-2.2*gear.boost,.05,i*.05);
      deepest=Math.max(deepest,p.depth);
    }
    assert.ok(deepest>=gear.limit-.15 && deepest<gear.limit+1.3,deepest);
    assert.equal(p.diving,false);
    p.wet.kind='lake';swimHeight(p,p.wet,0,1,0,.05,200);assert.ok(p.airLeft<=30);
  }
});

test('loaner choice is locked underwater; catch log keeps the longest length, not coins',()=>{
  const l=diveLocker('test');assert.equal(l.record('grunt',.35),undefined);
  assert.ok(!l.select('deep',{diving:true}));assert.ok(l.select('deep',{diving:false}));
  assert.equal(l.record('grunt',.456),46);l.record('grunt',.32);
  assert.deepEqual(l.book.grunt,{n:2,best:46});
});

test('dive light: override the current automatic level, toggle directly, then restore automatic',()=>{
  const l=diveLocker('lamp');
  assert.equal(l.lamp,'auto');
  assert.equal(l.lampPower(1),0);
  assert.ok(!l.setLamp('on'));
  for(const id of ['scout','deep']){
    l.select(id);
    assert.equal(l.lampPower(.79),.79);
    l.toggleLamp();
    assert.equal(l.lamp,'off');
    assert.equal(l.lampPower(1),0);
    l.toggleLamp();
    assert.equal(l.lampPower(0),1);
    l.setLamp('auto');
    assert.equal(l.lampPower(0),0);
    l.toggleLamp();
    assert.equal(l.lamp,'on');
    assert.ok(!l.setLamp('invalid'));
    assert.equal(l.lamp,'on');
    l.select('free');
    assert.equal(l.lampPower(1),0);
    l.select(id);l.setLamp('auto');
  }
});

test('per-world lamp preference preserves prior kit and log records; bad preferences fall back to auto',()=>{
  const desc=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const data=new Map([['mvw.diveKit.A',JSON.stringify({kit:'scout',book:{grunt:{n:2,best:46}},landed:{ray:{n:1}}})]]);
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
      getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)
    }});
    const l=diveLocker('A');
    assert.equal(l.lamp,'auto');l.setLamp('off');
    const restored=diveLocker('A');
    assert.equal(restored.lamp,'off');
    assert.equal(restored.gear,KITS.scout);
    assert.deepEqual(restored.book.grunt,{n:2,best:46});
    assert.equal(restored.landed.ray.n,1);
    assert.equal(diveLocker('B').lamp,'auto');
    data.set('mvw.diveKit.A','{"kit":"deep","lamp":"broken"}');
    assert.equal(diveLocker('A').lamp,'auto');
  }finally{
    if(desc)Object.defineProperty(globalThis,'localStorage',desc);
    else delete globalThis.localStorage;
  }
});

test('all new growths and jellyfish have finite colours and normals',()=>{
  const shapes=reefShapes();
  for(const id of ['veil','smoker','spire','jelly']){
    assert.ok(shapes[id].attributes.color.count>100);
    assert.ok(shapes[id].attributes.normal.array.every(Number.isFinite));
  }
  Object.values(shapes).forEach(g=>g.dispose());
});
