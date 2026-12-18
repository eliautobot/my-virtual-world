// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { stepRack } from '../client/js/render/tide-handoff.js';
import { TideLine } from '../client/js/player/tide-line.js';

globalThis.localStorage = {getItem:()=>null};
globalThis.matchMedia = ()=>({matches:false});
globalThis.screen = {width:1280,height:720};
const {DiveSound} = await import('../client/js/audio/dive-sound.js');

const folder = new URL('../client/assets/sfx/', import.meta.url);
const bank = JSON.parse(readFileSync(new URL('sfx.json',folder))).sounds;
function setup(fp=1) {
  const ear = {x:0,y:-3,z:0,space:'water'}, shots = [], beds = [], preload = [];
  const sfx = {
    ready:true, listener:ear, preload:key=>preload.push(key),
    play(key,o) {
      assert.ok(bank[key] && !bank[key].loop,key);
      const v = {name:key.slice(4),o,stop(){this.dead=true;}};
      shots.push(v);
      return v;
    },
    loop(key,o) {
      assert.ok(bank[key]?.loop,key);
      const b={name:key.slice(4),o,set(p){this.o=p;},stop(){this.done=true;}};
      beds.push(b);
      return b;
    }
  };
  const app = {sfx,cam:{fpK:fp},player:{x:0,y:-4,z:0,active:true,diving:true,swim:true,airLeft:200},
    dives:{id:'deep',lamp:'auto'},agents:{swimmers:{tracks:new Map()}},stage:{under:{kind:'sea',depth:3}}};
  const sound = new DiveSound(app);
  const d = {local:true,body:{x:0,y:-3,z:0},fx:{hand:{x:0,y:-3,z:-.55}},pose:{}};
  d.line = new TideLine((type,line)=>sound.event(d,type,line));
  return {app,sound,d,ear,shots,beds,preload,names:()=>shots.map(q=>q.name)};
}
test('All 108 dive recordings are playable game assets, grouped into 88 cues',()=>{
  const rows = Object.entries(bank).filter(([k])=>k.startsWith('sub-'));
  const files = rows.flatMap(([,q])=>q.takes);
  assert.equal(rows.length,88);
  assert.equal(new Set(files).size,108);
  for(const name of ['fin','surface','stroke']) assert.equal(bank['sub-'+name].takes.length,4);
  assert.equal(rows.filter(([,q])=>q.loop).length,19);
  for(const id of files) assert.ok(statSync(new URL(id+'.mp3',folder)).size > 1200,id);
});

for(const fp of [0,1])test('Shot tracks flight, rock only on contact, one cue per handoff crossing, FP='+fp,()=>{
  for (const blocked of [false,true]) {
    const {sound,d,names,shots} = setup(fp), l=d.line;
    d.pose.sight=.5;
    sound.grip(d,true,1);
    l.start(d.fx.hand,{x:0,y:0,z:-1},null,1);
    const flight=shots.at(-1).o.pos;
    assert.equal(shots[2].o.pos,fp ? null : d.fx.hand);
    for (let i=1;i<90;i++) {
      const t=1+i/25;
      l.tick(d.fx.hand,d.body,t,.04,()=>!blocked);
      sound.grip(d,true,t);
    }
    assert.ok(flight.z < -1);
    assert.deepEqual(names(),['arm','aim','shot','flight',...(blocked?['rock']:[]),'reel','grab','slide','latch']);
    assert.equal(l.state,'idle');
  }
});

test('The same line pulls at the local grip and the companion, ending promptly on cut',()=>{
  const {sound,d,names,beds,app} = setup();
  app.diveHunt={player:d,buddies:new Map()};
  const friend={...d,local:false,line:{state:'tow',end:{x:2,y:-4,z:0},strain:.71,age:2}};
  app.diveHunt.buddies.set(17,friend);
  Object.assign(d.line,{state:'tow',age:1,strain:.82,end:{x:0,y:-3,z:-6}});
  sound.frame(.1,1);
  const line=beds.filter(b=>b.name==='line');
  assert.equal(line.length,2);
  assert.equal(line[0].o.pos,null); assert.equal(line[1].o.pos,friend.fx.hand);
  assert.ok(beds.some(b=>b.name==='heart'));
  d.line.cut(1); friend.line.state='idle';
  sound.frame(.1,1.1);
  assert.ok(names().includes('cut') && line.every(b=>b.done));
});
test('struggle follows the hook, rises in pitch and level under load and stops on a snap',()=>{
  const {sound,d,beds,names,app}=setup();
  app.diveHunt={player:d,buddies:new Map()};
  const l=d.line,f={span:5};
  Object.assign(l,{state:'tow',age:.4,strain:.1,f,end:{x:0,y:-4,z:7}});
  sound.event(d,'hit',l);sound.frame(.1,1);
  const wash=beds.find(b=>b.name==='thrash'),low=wash.o;
  l.strain=.99;l.end={x:-2,y:-3,z:0};
  sound.frame(.1,1.1);
  assert.equal(wash.o.pos,l.end);
  for(const k of ['gain','tone','rate'])assert.ok(wash.o[k]>low[k]);
  assert.equal(beds.filter(b=>b.name==='thrash').length,1);
  l.cut(1.2,'lost');sound.frame(.1,1.2);
  assert.ok(wash.done && names().includes('jolt') && names().includes('whip') && !names().includes('catch'));
  Object.assign(l,{state:'struggle',age:.1,f:{span:.4},end:{x:0,y:-4,z:3}});
  sound.frame(.1,1.3);assert.ok(sound.mix.beds.has(l));
  l.state='retrieve';sound.frame(.1,1.4);assert.ok(sound.mix.beds.has(l));
  l.end.x=31;sound.frame(.1,1.5);assert.ok(!sound.mix.beds.has(l));
});
test('Regulator follows the particle clock, companion sounds move and freedivers never inhale',()=>{
  const {sound,shots,names} = setup();
  const q={x:1,y:-4,z:0,yaw:0,tilt:0,kit:'deep',diving:true,swim:true,stroke:0};
  for(const [i,age] of [.02,.52,1.56,1.6,2.81,.03].entries()){
    q.breath={age}; q.x=i;
    sound.swimmer('local',q,1+i*.1);
    sound.swimmer('dive3',q,1+i*.1);
    sound.swimmer(9,{...q,kit:'free'},1+i*.1);
  }
  assert.deepEqual(names(),['exhale','exhale','trickle','inhale','inhale','exhale','exhale','trickle']);
  assert.equal(shots[0].o.pos,null); assert.equal(shots[1].o.pos.x,5);
  assert.equal(shots[3].o.pos,null); assert.ok(shots[3].o.tone>12000);
  assert.ok(shots[4].o.tone < 3000 && shots[4].o.follow);
});
test('A single physical entry, rail grip and two distinct stroke beats',()=>{
  const {sound,shots,names,ear} = setup();
  const q={x:0,y:-1,z:1,level:0,kit:'free',yaw:0,tilt:0,stroke:.85,swim:true};
  ear.space='out';
  sound.splash('local',q,1,1);sound.splash('local',q,.52,1.2);
  assert.ok(shots.at(-1).o.crossing);
  for(const [i,phase] of [.1,.12,.25,.65].entries()) sound.swimmer('local',{...q,phase},1.6+.1*i);
  const plan={};
  for(const u of [.1,.21,.32,.45,.65]) sound.rail(plan,{rail:q,u});
  assert.deepEqual(names(),['splash','plunge','surface','surface','board']);
});
test('A full fin or breaststroke sweep, not an impact twice per cycle; water wash follows motion',()=>{
  for(const kit of ['free','scout','deep']) {
    const {sound,app,ear,beds,shots,names}=setup();
    const q={x:0,y:-4,z:1,level:0,kit,yaw:0,tilt:0,stroke:.83,swim:true,diving:true};
    app.agents.swimmers.tracks.set('local',q);
    const beat=(step,phase)=>{
      q.time=step*.1;q.phase=phase;sound.frame(.1,q.time);
    };
    for(let i=0;i<20;i++)beat(i,i%10/10);
    const stroke=kit==='free'?'stroke':'fin';
    assert.deepEqual(names(),[stroke,stroke]);
    assert.ok(shots.every(s=>s.o.gain<.26 && s.o.tone<=2700));
    assert.ok(beds.some(b=>b.name==='wash' && !b.done && b.o.space==='water'));
    q.diving=false; ear.space='out'; beat(20,0);
    assert.ok(beds.some(b=>b.name==='wake' && !b.done && b.o.space==='out'));
    assert.ok(beds.filter(b=>b.name==='wash').every(b=>b.done));
    q.stroke=0; beat(21,.5);
    assert.ok(beds.every(b=>b.done));
    const n=shots.length;
    for(let i=22;i<46;i++)beat(i,i%10/10);
    assert.equal(shots.length,n);
  }
});
test('drawing plays a single pickup, slide and lock; reversing before pickup makes none',()=>{
  const {sound,d,names}=setup();
  const run=(armed,n)=>{
    for(let i=0;i<n;i++){
      const r=d.pose.rack=stepRack(d.pose.rack,armed,1/30);
      d.pose.reload=r.load;
      sound.grip(d,r.draw>=.29,10+i/30);
    }
  };
  run(true,16);run(false,20);
  assert.deepEqual(names(),['arm','arm']);
  run(true,60);run(false,30);
  assert.deepEqual(names().slice(2),['arm','grab','slide','latch','arm']);
});
test('the point and each diagonal have distinct underwater transients',()=>{
  const {sound,d,shots,names}=setup();
  for(const [type,backhand] of [['stab',false],['slash',false],['slash',true]]){
    d.move={backhand};sound.event(d,type,d.line);
  }
  assert.deepEqual(names(),['stroke','cut','stroke','cut','stroke','cut']);
  const cuts=shots.filter(s=>s.name==='cut');
  assert.equal(new Set(cuts.map(c=>c.o.rate)).size,3);
  assert.ok(cuts[0].o.delay<cuts[1].o.delay);
});
test('Reload clicks coincide with grasp, rail travel and press, without replay on disarm',()=>{
  for(const fps of [15,30,60,120]) {
    const {sound,d,shots,names}=setup();
    sound.grip(d,true,2);d.line.ready=3.19;
    const times=[];
    for(let i=0;i<=fps*1.25;i++){
      const n=shots.length;
      sound.grip(d,true,2+i/fps);
      if(shots.length!==n)times.push(i/fps);
    }
    assert.deepEqual(names(),['arm','grab','slide','latch']);
    const target=[.219,.480,.888];
    times.forEach((t,i)=>assert.ok(Math.abs(t-target[i])<1/fps+.002));
    assert.ok(shots[3].o.gain>shots[1].o.gain);
    d.line.ready=5.5;sound.grip(d,true,4.35);sound.grip(d,false,4.47);sound.grip(d,false,5.5);
    assert.deepEqual(names().slice(4),['arm']);
  }
});
test('Wet cue range, travel time, cave returns, rock screening, inside-the-mask exception',()=>{
  const {app,sound,ear} = setup();
  const p = {x:0,y:-3,z:14.8}, mix=sound.mix;
  app.terrain={oceanAtlas:{ground:{height:()=>-8},section:()=>({site:{id:2,cave:true,width:9},ceiling:-1})}};
  mix.begin();
  const direct=mix.shot('blue',p,{gain:.4});
  assert.ok(Math.abs(direct.o.delay-.01)<1e-7 && direct.o.echo===18);
  assert.equal(mix.shot('inhale',null,{internal:true}).o.echo,0);
  assert.equal(mix.shot('fry',p,{max:3}),undefined);
  app.terrain.oceanAtlas.ground.height=(x,z)=>z>6 && z<9 ? -1 : -8;
  const hidden=mix.shot('blue',p,{gain:.4});
  assert.ok(hidden.o.tone<700 && hidden.o.gain<direct.o.gain*.4);
  ear.space='out';
  assert.equal(mix.shot('grunt',p),undefined);
  mix.reset();
  assert.ok(direct.dead && hidden.dead);
});
test('Pressure, low tank, sponge and light are edge triggered; no regulator gear in freediving',()=>{
  const {app,sound,names}=setup(), p=app.player;
  sound.equipment();
  p.pressure=true; app.dives.lamp='on';p.airLeft=7;p.refilling=true;
  for(let i=0;i<30;i++)sound.equipment();
  assert.deepEqual(names(),['lamp','air','pressure','fill']);
  app.dives.id='free';p.airLeft=15; sound.equipment();
  p.airLeft=4;sound.equipment();
  assert.equal(names().at(-1),'wear');
});
test('No propeller when drifting or anchored; the moving boat is heard at its stern',()=>{
  const {app,sound,beds,names} = setup();
  const here={x:0,y:0,z:5,heading:0};
  app.boating={state:()=>here,poseOf:()=>here};
  const row = (throttle,anchor)=>[5,'coastal',1,0,0,5,0,0,0,.5,throttle,'guest',anchor];
  sound.fleet([row(0,0)]);sound.propellers();
  sound.fleet([row(.6,1)]);sound.propellers();
  assert.equal(beds.length,0);
  sound.fleet([row(.6,0)]);sound.propellers();
  assert.equal(beds[0].name,'prop');
  assert.ok(Math.abs(beds[0].o.pos.z-1.228)<1e-6 && beds[0].o.pos.y<0);
  assert.deepEqual(names(),['anchor','winch']);
});
test('No eager load while dry, sound cleanup after teleport and no pile-up of expired voices',()=>{
  const {sound,ear,app,preload,beds,d}=setup();
  ear.space='out';app.player.swim=app.player.diving=false;
  sound.frame(.1,1); assert.equal(preload.length,0);
  ear.space='water'; app.player.swim=app.player.diving=true;
  sound.frame(.1,1.1); assert.ok(preload.length>0 && beds.some(b=>b.name==='sunlit'));
  for(let i=0;i<40;i++) sound.mix.shot('grunt',d.body).finished=true;
  sound.frame(.1,1.2); assert.equal(sound.mix.voices.size,0);
  ear.x=60;ear.space='out';sound.frame(.1,1.3);
  assert.ok(beds.every(b=>b.done));
});
