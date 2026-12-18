// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MarineCalls } from '../client/js/audio/marine-calls.js';
import { PODS, podPose, feeding } from '../client/js/render/whale-routes.js';
import { FishSchool } from '../client/js/render/fish-school.js';

function fixture(space='water') {
  const calls = new MarineCalls(), shots = [];
  const life = { level:'normal', group:{visible:true}, school:new FishSchool(), patches:new Map(),
    passage:{ lanes:new Map() }, expedition:{ giants:{} } };
  const app = { oceanLife:life, inlandFish:new FishSchool(), wildlife:{groups:new Map()},
    stage:{under:space === 'water' ? {kind:'sea'} : null}, terrain:{params:{seaLevel:0}} };
  let now;
  const listener = {x:0,y:space === 'water' ? -2 : 1,z:0,space};
  const mix = {listener,shot(name,p,o) {
    assert.deepEqual(Object.keys(p),['x','y','z']);
    assert.equal(o.space,space);
    assert.ok(o.rate > 0 && o.gain > 0 && o.ref < o.max);
    assert.ok(Math.hypot(p.x-listener.x,p.y-listener.y,p.z-listener.z) < o.max);
    shots.push({name,p,o,t:now});
  }};
  function tick(t) {
    life.flowTime = now = t;
    calls.step(app,mix,.1,t);
  }
  function lane(kind) {
    const l = {kind,x:0,z:0,sea:0,phase:1,angle:0,ratio:.88,start:1,sign:1,limit:PODS[kind].dive,bloom:1};
    life.passage.lanes.set('0,0',l);
    return l;
  }
  return {calls,shots,listener,app,life,lane,tick};
}

const fish = (species,x=1,span=.33) => ({species,span,phase:1,x,y:-2,z:1,action:'Schooling',
  swam:0,pace:.6,burst:4,fade:1,effort:.2,bend:0});

test('no inferred animals from water, disabled wildlife, distant lanes or inactive ocean',()=>{
  const {tick,lane,app,life,shots} = fixture();
  for(let i=0;i<100;i++) tick(i/10);
  const l = lane('bluewhale');
  const m = fish('grunt');
  life.school.members.add(m);
  for(let i=100;i<400;i++) {
    life.level = i < 200 ? 'off' : 'normal';
    life.group.visible = i < 200 || i >= 300;
    m.swam = i/10;
    if(i>=300) m.x = l.x = 1000;
    tick(i/10);
  }
  app.stage.under.kind='lake';
  m.x=l.x=0;
  for(let i=400;i<500;i++) tick(i/10);
  assert.deepEqual(shots,[]);
});

test('true lane clock: whale songs and a single engulfment at the rotating mouth each feeding pass',()=>{
  for(const kind of ['bluewhale','humpback']) {
    const {tick,lane,shots} = fixture();
    const l = lane(kind);
    const center = feeding(l,0).center;
    for(let i=0;i<10*(center+3);i++) tick(i/10);
    const gulps = shots.filter(h=>h.name==='gulp');
    assert.equal(gulps.length,1);
    const {t,p} = gulps[0];
    assert.ok(t >= center && t-center < .101);
    const q = podPose(l,0,t);
    assert.ok(Math.abs(Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)-q.length*.47)<1e-6);
    assert.ok(shots.some(h=>h.name===(kind==='bluewhale'?'blue':'humpback')));
  }
});

test('foraging pods click and call underwater, blows and descending leaps only play outside',()=>{
  for(const kind of ['spinner','bottlenose','orca','humpback']) {
    const wet = fixture(), dry = fixture('out');
    const l = wet.lane(kind);
    dry.lane(kind);
    for(let i=0;i<750;i++) {
      wet.tick(i/10);
      dry.tick(i/10);
    }
    assert.ok(wet.shots.some(h=>h.name===(kind==='orca'||kind==='humpback'?kind:'dolphin')));
    if(kind!=='humpback') assert.ok(wet.shots.some(h=>h.name==='sonar'));
    assert.ok(dry.shots.length>0);
    for(const {name,p,t} of dry.shots) {
      if(kind==='orca'||kind==='humpback') {
        assert.equal(name,'blow');
        assert.equal(p.y,.1);
      } else {
        assert.equal(name,'breach');
        assert.ok(Array.from({length:PODS[kind].count},(_,i)=>i).some(i=>{
          const q = podPose(l,i,t);
          return q.x===p.x && q.z===p.z && podPose(l,i,t-.1).y>0 && q.y<=0;
        }));
      }
    }
  }
});

test('an actual school breaks once; the nearby hunter gets a separate feeding snap, not a continuous roar',()=>{
  const {life,tick,shots} = fixture();
  const school = life.school.members;
  for(let i=0;i<180;i++) school.add(fish('dart',1+.01*i));
  const shark = fish('blacktip',3,2.42);
  school.add(shark);
  tick(0);
  for(const f of school) f.action='Evading';
  shark.action='Feeding'; shark.gulp=1.24;
  for(let i=1;i<=12;i++){
    for(const f of school) f.swam=i/10;
    tick(i/10);
  }
  assert.deepEqual(shots.map(h=>h.name).sort(),['shoal','snap']);
  assert.equal(shots.find(h=>h.name==='shoal').p.x,1);
  assert.equal(shots.find(h=>h.name==='snap').p.x,3);
});

test('soniferous free fish only; taken, hooked, stale and silent species cannot join in',()=>{
  for(const [id,name] of [['grunt','grunt'],['triggerfish','drum'],['redgrouper','croak'],
      ['snappingshrimp','shrimp'],['chimneyshrimp',null],['hammerhead',null]]) {
    const {life,tick,shots} = fixture();
    const m = fish(id);
    const held = {...fish('grunt'),tide:{}}, gone = {...fish('grunt'),taken:true};
    life.school.members = new Set([m,held,gone,fish('grunt')]);
    for(let i=0;i<105;i++) {
      m.swam=held.swam=gone.swam=i/10;
      tick(i/10);
    }
    assert.deepEqual(shots.map(h=>h.name),name?[name]:[]);
  }
});

test('inland starts, turns and ambushes are spatial, not duplicated by wildlife nav proxies',()=>{
  const {app,tick,shots,listener} = fixture();
  app.stage.under.kind='lake';
  listener.y=12;
  const pike = {...fish('pike',1,1.1),y:11};
  app.inlandFish.members.add(pike);
  app.wildlife.groups.set(0,{sp:{id:'fresh-pike',fish:'pike'},members:[{nav:pike}]});
  tick(0);
  pike.action='Pursuing'; pike.swam=.1;
  tick(.1);
  pike.action='Feeding'; pike.gulp=1.34; pike.swam=.2;
  tick(.2);
  assert.deepEqual(shots.map(h=>h.name),['turn','snap']);
  assert.deepEqual(shots[0].p,{x:1,y:11,z:1});
});

test('an inland leap uses the lake surface, never sea level; reset cannot create a landing',()=>{
  const {calls,app,tick,listener,shots} = fixture('out');
  listener.y=24;
  const m = {surface:23,x:1,y:23.51,z:1,action:'leap',seen:0};
  app.wildlife.groups.set(0,{sp:{id:'fish',size:.28},fade:1,members:[m]});
  tick(0);
  m.seen=.1; m.y=22.94;
  tick(.1);
  assert.deepEqual(shots.map(h=>h.name),['breach']);
  assert.equal(shots[0].p.y,23);
  m.seen=.2; m.y=23.2; tick(.2);
  calls.reset();
  m.seen=.3; m.y=22.9; tick(.3);
  assert.equal(shots.length,1);
});

test('mobiles cap simultaneous starts; real squid jet, slope crawler and grunt sources compete',()=>{
  for(const low of [false,true]) {
    const {life,tick,shots} = fixture();
    life.low = low;
    const squid = {...fish('abyssalsquid',4,7),effort:.72,pulse:6.15};
    const grunt = fish('grunt',2);
    const crab = {...fish('yeti'),id:'yeti',phase:0};
    life.school.members.add(squid);
    life.school.members.add(grunt);
    life.patches.set('vent',{fauna:[crab]});
    for(let i=0;i<=4;i++) {
      crab.swam=squid.swam=grunt.swam=i/10;
      if(i===4) { squid.pulse=.11; grunt.action='Fleeing'; }
      tick(i/10);
    }
    assert.deepEqual(shots.map(h=>h.name),low ? ['shell','jet'] : ['shell','jet','grunt']);
  }
});

test('surface wildlife uses actual member positions and ignores unready, hidden or stale proxies',()=>{
  const {life,tick,shots,app} = fixture();
  life.passage.pool = {species:new Map()};
  const member = {x:3,y:-4,z:1,seen:0,r:[0,0,.8,.5],action:'roam',yaw:0};
  const hidden = {...member,hide:true};
  const stale = {...member};
  app.wildlife.groups.set(7,{sp:{id:'whale',size:11},members:[member,hidden,stale],fade:1});
  const l = {kind:'spinner',x:0,z:0,sea:0,phase:1,angle:0,ratio:.88,start:1,sign:1,limit:5};
  life.passage.lanes.set('0,0',l);
  for(let i=0;i<130;i++) {
    member.seen=hidden.seen=i/10;
    tick(i/10);
  }
  assert.deepEqual(shots.map(h=>h.name),['humpback']);
  assert.deepEqual(shots[0].p,{x:3,y:-4,z:1});
});

test('giant and den sounds follow escape, carapace travel, and a real bait capture',()=>{
  const {life,tick,shots} = fixture();
  const o = {visible:true,position:{x:3,y:-3,z:2},userData:{pose:'Startled',site:1,seen:0}};
  life.expedition.giants.octopus=o;
  const prey = {...fish('blue'),taken:true,swam:.1};
  life.patches.set(1,{bait:[prey]});
  tick(0);
  o.position.x=3.3; o.userData.pose='Escaping'; o.userData.seen=.1;
  life.patches.get(1).fed=.1;
  tick(.1);
  o.userData.seen=.2;
  tick(.2);
  assert.deepEqual(shots.map(h=>h.name),['jet','snap']);
  o.visible=false;
  const crab = {visible:true,position:{x:2,y:-5,z:1},userData:{pose:'Travel',site:2,seen:2}};
  life.expedition.giants.crab=crab;
  tick(2);
  crab.userData.seen=2.1; crab.position.x+=.06;
  tick(2.1);
  assert.equal(shots.at(-1).name,'shell');
});
