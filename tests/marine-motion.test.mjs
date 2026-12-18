// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MarineCalls } from '../client/js/audio/marine-calls.js';
import { OctopusEscape } from '../client/js/render/octopus-escape.js';
import { SLOPE, STRIDE } from '../client/js/render/slope-fauna.js';
import { PODS, podPose } from '../client/js/render/whale-routes.js';

function fixture(kind='sea') {
  const calls = new MarineCalls(), shots = [];
  const life = {school:{members:new Set()}, patches:new Map(), expedition:{giants:{}},
    atlas:{ground:{height:()=>-8}}};
  const app = {oceanLife:life, inlandFish:{members:new Set()}, stage:{under:{kind}}, wildlife:{groups:new Map()}};
  const ear = {x:0,y:-4,z:0,space:'water'};
  const mix = {listener:ear,shot(name,p,o) {
    assert.equal(o.space,'water');
    assert.ok(o.gain > 0 && o.gain < .6 && o.rate > .5 && o.rate < 1.5);
    assert.ok(o.ref < o.max && Math.hypot(ear.x-p.x,ear.y-p.y,ear.z-p.z)<o.max);
    shots.push({name,p,start:{...p},o,t:life.flowTime});
  }};
  function tick(t) {
    life.flowTime=t;
    calls.step(app,mix,.1,t);
  }
  return {life,app,shots,ear,tick};
}

function fish(species,span,x=1) {
  return {species,span,x,y:-4,z:0,phase:0,pace:.6,burst:4,action:'Cruising',fade:1};
}

function cruise(species,span,speed,d=1) {
  const {life,tick,shots} = fixture();
  const m = fish(species,span,d);
  life.school.members.add(m);
  for (let i=0;i<=60;i++) {
    const t = m.swam = i/10;
    m.clock = t;
    m.x=d*Math.cos(t*speed/d);
    m.z=d*Math.sin(t*speed/d);
    tick(t);
  }
  return shots;
}

test('regular strokes follow real displacement, with speed, distance and body-size variation',()=>{
  const near = cruise('pompano',.8,.87);
  const far = cruise('pompano',.8,.87,5);
  const slow = cruise('pompano',.8,.16);
  assert.equal(near[0].name,'sweep');
  assert.ok(near[0].o.follow && near[0].o.gain > far[0].o.gain && near[0].o.tone > far[0].o.tone);
  assert.ok(near[0].o.rate > slow[0].o.rate && near[1].t < slow[1].t);
  assert.notDeepEqual(near[0].p,near[0].start);
  assert.equal(cruise('dart',.3,.6)[0].name,'flutter');
  assert.equal(cruise('hammerhead',5,3)[0].name,'surge');
  assert.equal(cruise('manta',3,1.4)[0].name,'glide');
  assert.deepEqual(cruise('dart',.3,.8,6),[]);
  assert.deepEqual(cruise('hammerhead',5,0),[]);
});

test('no idle, hidden, stale, reeling or above-water displacement, even while the listener moves',()=>{
  const {life,tick,shots,ear} = fixture();
  const still = fish('blacktip',2.4), active = fish('yellowfin',3);
  life.school.members.add(still);
  life.school.members.add(active);
  for (let i=0;i<80;i++) {
    const t=still.swam=i/10;
    ear.x=4*Math.sin(t);
    active.z=t;
    if (i<30 || i>=50) active.swam=t;
    active.tide=i<15;
    active.taken=i>=15 && i<30;
    active.fade=i>=50 && i<65 ? .1 : 1;
    if (i>=65) ear.space='out';
    tick(t);
  }
  assert.deepEqual(shots,[]);
});

test('a moving shoal shares one restrained stroke budget, even in a crowded reef',()=>{
  for (const low of [true,false]) {
    const {life,tick,shots} = fixture();
    life.low=low;
    for (let i=0;i<180;i++) life.school.members.add({...fish('dart',.3,1+i*.007),phase:i*.21});
    for (let i=0;i<120;i++) {
      for (const m of life.school.members) { m.swam=i/10; m.z=Math.sin(i/10); }
      tick(i/10);
    }
    assert.ok(shots.length>=3);
    assert.ok(shots.every((h,i)=>h.name==='shoal' && (!i || h.t-shots[i-1].t >= (low?1.64:1.06))));
  }
});

test('river fish stay in their run; wildlife and waterline paddlers are heard without nav duplicates',()=>{
  const {app,tick,shots} = fixture('river');
  const pike = {...fish('pike',1.1),water:'run:1'}, lake = {...fish('smallmouth',.46),water:'lake:2:3'};
  app.inlandFish.members=new Set([pike,lake]);
  for (let i=0;i<=15;i++) { pike.swam=lake.swam=pike.z=lake.z=i/10; tick(i/10); }
  assert.deepEqual(shots.map(h=>h.name),['sweep']);
  for (const id of ['fish','duck','swan','beaver','otter','alligator','sea-turtle','dolphin','whale','jellyfish']) {
    const f=fixture(['sea-turtle','dolphin','whale','jellyfish'].includes(id)?'sea':'river');
    const m={x:0,y:-4,z:0,surface:id==='duck'||id==='swan'?-4:0,yaw:0};
    const nav={...m,nav:{}};
    f.app.wildlife.groups.set(1,{sp:{id,size:id==='whale'?12:1},members:[m,nav],fade:1});
    for (let i=0;i<=10;i++) { m.seen=nav.seen=m.z=i/10; nav.x=i/10; f.tick(i/10); }
    assert.equal(f.shots.length,1,id);
    assert.equal(f.shots[0].start.x,0,id);
  }
});

test('each slope swimmer displaces water; the dumbo only jets as its bell contracts',()=>{
  for (const id of Object.keys(SLOPE)) {
    if (STRIDE[id]) continue;
    const shots=cruise(id,.62,.28);
    assert.ok(shots.length,id);
    if (id!=='dumbo') continue;
    const bell=t=>Math.cos(2.94*1.31*t+.22*Math.sin(.85*1.31*t));
    for (const {name,t} of shots) {
      assert.equal(name,'jet');
      assert.ok(bell(t-.1)>0 && bell(t)<=0);
    }
  }
});

test('slope feet use distance-clock contacts, not free-running ticks while planted, sinking or contracting',()=>{
  for (const [id,stride] of Object.entries(STRIDE)) {
    const {life,tick,shots}=fixture();
    const m={...fish(id,.35),id,clock:.42,pace:id==='scotoplanes'?.01:.12};
    life.school.members.add(m);
    life.patches.set(1,{fauna:[m]});
    for (let i=0;i<80;i++) {
      if (i===1 || i>50) { m.clock+=.1; m.x+=.1*stride*m.span; }
      if (i>50) m.action=i<69?'Contracting':'Sinking';
      tick(m.swam=i/10);
    }
    assert.deepEqual(shots.map(h=>h.name),[id==='yeti'?'shell':'skitter'],id);
    assert.equal(shots[0].t,.1);
  }
});

test('the real escape controller winds up the mantle once and the wash follows its launch',()=>{
  const {life,tick,shots}=fixture();
  const site={id:1,sea:0,cave:false};
  const escape=life.expedition.escape=new OctopusEscape();
  const o=life.expedition.giants.octopus={visible:true,userData:{site:1}};
  for (let i=0;i<=40;i++) {
    const t=i/10;
    escape.patrolTime(site,t);
    const p=o.position={x:0,y:-4,z:0,yaw:Math.PI,pitch:0,roll:0,drive:0,rate:1};
    escape.react(p,life.atlas,i?{x:0,y:-4,z:-7}:null);
    Object.assign(o.userData,{pose:p.escape??'Idle',seen:t,yaw:p.yaw});
    tick(t);
  }
  const events=shots.filter(h=>h.name!=='glide');
  assert.deepEqual(events.map(h=>h.name),['mantle','jetwash']);
  assert.ok(events[0].t<events[1].t && events[1].p.z>events[1].start.z+3);
});

test('suction releases at the last sealed world point, never in midwater or on a den swap',()=>{
  const {life,tick,shots}=fixture();
  const a={x:-2,y:-7.81,z:1}, b={x:3,y:-7.79,z:1};
  const arms=[a,b].map(q=>Array(11).fill(q));
  const o=life.expedition.giants.octopus={visible:true,position:{x:0,y:-5,z:0},userData:{site:1,pose:'Travel',arms,yaw:0}};
  for (let i=0;i<=25;i++) {
    o.position.z=i*.08;
    if (i===4) { a.x=0; a.y=-7.3; }
    if (i===11) b.y=-7.4;
    if (i===13) a.y=-7.8;
    if (i===21) { o.userData.site=2; a.y=-6; }
    tick(o.userData.seen=i/10);
  }
  const pops=shots.filter(h=>h.name==='sucker');
  assert.deepEqual(pops.map(h=>[h.t,h.p.x,h.p.y,h.o.follow]),[[.4,-2,-7.81,false],[1.1,3,-7.79,false]]);
});

test('each marine mammal pod moves its own displacement source along its real lane',()=>{
  for (const [kind,info] of Object.entries(PODS)) {
    const {life,tick,shots,ear}=fixture();
    const lane={kind,x:0,z:0,sea:0,phase:1,angle:0,ratio:.88,start:1,sign:1,limit:info.dive,bloom:1};
    life.passage={lanes:new Map([[1,lane]])};
    for (let i=0;i<=50;i++) {
      const t=i/10,p=podPose(lane,0,t);
      ear.x=p.x; ear.y=Math.min(-1,p.y); ear.z=p.z;
      tick(t);
    }
    const h=shots.find(h=>h.name==='surge'||h.name==='glide');
    assert.ok(h?.o.follow,kind);
    assert.ok(Array.from({length:info.count},(_,i)=>podPose(lane,i,h.t)).some(p=>p.x===h.start.x && p.z===h.start.z),kind);
  }
});

test('giant squid, furnace crab and cave ambush animals displace water only in motion',()=>{
  for (const kind of ['squid','crab','moray','angler']) {
    const {life,tick,shots}=fixture();
    const p=fish(kind,kind==='angler'?6.1:16);
    const o={position:p,visible:true,userData:{site:1,pose:'Travel'}};
    if (kind==='squid'||kind==='crab') life.expedition.giants[kind]=o;
    else life.patches.set(1,{diveFish:p});
    for (let i=0;i<20;i++) {
      if (i>9) p.z+=(kind==='squid'?.44:.08);
      tick(p.swam=o.userData.seen=i/10);
    }
    assert.deepEqual(shots.map(h=>h.name),[kind==='squid'?'jet':kind==='crab'?'shell':'glide'],kind);
    assert.ok(shots[0].t>=1);
  }
});
