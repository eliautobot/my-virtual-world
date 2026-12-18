// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SeaFight, animalId, attackKind, trapped } from '../client/js/player/sea-fight.js';
import { contact, gap, offset, point } from '../client/js/player/tide-line.js';

const diver=()=>({body:{x:12,y:-6,z:9},pose:{melee:{}},line:{state:'idle'},safeUntil:0});
const guard=d=>offset(d.body,{x:-.38,y:.16,z:.42},1);
const bitePoint=f=>contact(f,.42*f.span);
const beakPoint=f=>contact(f,.1*f.span);
function scene(species='bullshark',span=6,giant=false){
  const d=diver(),injuries=[],breaks=[],locks=[],hits=[];
  const f={species,span,giant,...offset(d.body,{x:0,y:0,z:1},1+.4*span),yaw:Math.PI,drawn:10};
  const hooks={visible:()=>true,roof:()=>Infinity,surface:()=>0,guard,bitePoint,beakPoint,
    lock:(who,b)=>locks.push(b.kind),injury:(who,kind)=>injuries.push(kind),
    breakFree:(who,b,free)=>breaks.push(free),impact:(b,who,at,action,held)=>hits.push({action,held,damage:b.hit})};
  const fight=new SeaFight(hooks);
  const s={f,d,hooks,fight,injuries,locks,hits,breaks,t:10,divers:[d],draw:true};
  s.hit=(action='punch',who=d)=>fight.strike(f,who,action,'reefknife',s.t,point(f));
  s.step=(dt=.05)=>{
    s.t+=dt;
    if(s.draw)f.drawn=s.t;
    fight.tick(s.draw?[f]:[],s.divers,s.t,dt);
    // Echo the transform back as the world renderer would on the next frame.
    if(f.battle?.pose)Object.assign(f,f.battle.pose);
    if(d.drag)d.body=offset(d.body,d.drag,Math.min(.1,dt));
  };
  s.until=mode=>{
    for(let i=0;i<240 && f.battle?.mode!==mode;i++)s.step();
    assert.equal(f.battle?.mode,mode,species+' expected '+mode+' at '+s.t);
    return f.battle;
  };
  return s;
}

test('small animals die on first melee contact, twitch, float belly up and retire once',()=>{
  for(const action of ['punch','slash','stab']){
    const s=scene('dart',.31),{f}=s;
    const start=point(f),b=s.hit(action);
    assert.ok(b.dead && b.hp===0 && b.deathAt===s.t && !f.taken);
    assert.equal(s.hit(action),null);
    assert.equal(s.hits.length,1);
    s.step();
    assert.ok(Math.abs(f.twitch)>.1);
    for(let i=0;i<120;i++)s.step(.1);
    assert.ok(Math.abs(f.twitch)<.001 && Math.abs(Math.abs(f.roll)-Math.PI)<.05);
    assert.ok(f.y>start.y && f.y<0 && f.rate===0);
    assert.equal(f.x,start.x);assert.equal(f.z,start.z);
    b.pending=true;
    s.step(b.expires-s.t+1);
    assert.equal(f.battle,b,'do not retire during a harvest');
    b.pending=false;s.step();
    assert.ok(f.taken && f.until>s.t && !f.battle && !s.fight.active.has(f));
  }
});

test('buoyancy respects cave ceilings and a stalled frame cannot teleport a corpse',()=>{
  const s=scene('reef-fish',.3);
  s.hooks.roof=()=>-5;
  s.hit();s.step(8);
  assert.ok(s.f.y>-6 && s.f.y<-5.9);
  for(let i=0;i<25;i++)s.step(.1);
  assert.equal(s.f.y,-5);
});

test('different divers and weapons deplete one life even across a line release; whales take sustained damage',()=>{
  const s=scene('bluewhale',24),other=diver();
  s.step();
  assert.ok(!s.f.battle,'unprovoked baleen whale');
  const b=s.hit(),jab=b.hit;
  s.f.tide={};s.hit('spear',other);
  const spear=b.hit;
  assert.ok(spear>jab && b.hp===b.max-jab-spear && !b.pose);
  s.f.tide=null;s.step(.3);
  s.hit('stab');
  assert.ok(b.hit>jab && b.hit<spear && b.hp===b.max-jab-spear-b.hit);
  for(let i=0;i<50;i++)s.hit('spear',other);
  assert.ok(!b.dead && b.hp>0);
  for(let i=0;i<200 && !b.dead;i++)s.hit('spear',other);
  assert.ok(b.dead && b.hp===0 && b.max===s.hits.reduce((sum,h)=>sum+h.damage,0));
});

test('left alone, a retreating predator disengages rather than lunging',()=>{
  const s=scene();
  s.until('flee');s.until('release');
  assert.ok(!s.d.pursuer && !s.d.grapple);
  assert.deepEqual(s.injuries,[]);
});

test('a pursued hunter retreats first, winds up, lunges and clamps the moving guard until shaken off',()=>{
  const s=scene(),{d,f,fight}=s,start=gap(d.body,f);
  const b=s.until('flee');
  assert.ok(!d.pursuer && !trapped(d));
  for(let i=0;i<15;i++){d.body.z+=.1;s.step();}
  s.until('wind');
  assert.ok(gap(d.body,f)>start && d.pursuer===b);
  s.until('rush');
  assert.deepEqual(s.injuries,[]);
  s.until('bite');
  assert.ok(trapped(d) && d.grapple===b);
  assert.deepEqual(s.locks,['bite']);
  d.body.x+=.35;
  const wrist=guard(d);
  s.step();
  assert.ok(gap(wrist,bitePoint(f))<1e-6 && d.drag);
  s.step(2);
  assert.deepEqual(s.injuries,['bite','tear']);
  assert.ok(fight.escape(d,s.t) && trapped(d));
  for(let i=0;i<5 && trapped(d);i++)fight.escape(d,s.t);
  assert.ok(!trapped(d) && !d.drag && !d.pursuer && d.safeUntil>s.t);
  assert.equal(s.breaks.at(-1),true);
  assert.equal(fight.escape(d,s.t),false);
  s.until('idle');
  assert.ok(!b.pose && !b.target && b.cool>s.t);
});

test('a knife counter while bitten hits harder than a normal stab and frees the arm',()=>{
  const s=scene(),b=s.hit('stab'),normal=b.hit;
  s.until('bite');
  const hp=b.hp;
  s.hit('stab');
  assert.ok(s.hits.at(-1).held && hp-b.hp>normal && !b.dead);
  assert.ok(!trapped(s.d) && !s.d.pursuer && b.mode==='release');
});

test('a late sideways dodge evades the committed charge',()=>{
  const s=scene(),b=s.hit();
  s.until('rush');
  while(b.mode==='rush' && b.phase<.6)s.step();
  assert.equal(b.mode,'rush');
  s.d.body.x+=3;
  s.until('release');
  assert.deepEqual(s.locks,[]);assert.deepEqual(s.injuries,[]);
});

test('wraps pull at the waist; only the held diver cuts the arms, two cuts break the hold',()=>{
  const s=scene('octopus',15,true),{d,f}=s;
  const b=s.hit();
  s.until('wrap');
  assert.ok(trapped(d) && gap(b.target,d.body)===0);
  const dist=gap(beakPoint(f),d.body);
  s.step();
  assert.ok(dist>2 && gap(beakPoint(f),d.body)<dist);
  s.hit('slash',diver());
  assert.equal(b.severed,0);
  s.hit('slash');
  assert.ok(b.severed===1 && trapped(d));
  s.hit('stab');
  assert.ok(b.severed===2 && !trapped(d) && !d.drag && !b.dead);
  assert.deepEqual(s.breaks,[false,true]);
  s.until('idle');
  assert.deepEqual(s.injuries,[]);
});

test('the giant squid squeezes then delivers a single lethal beak event only on reaching the mouth',()=>{
  for(const resist of [false,true]){
    const s=scene('squid',24,true);
    assert.equal(animalId(s.f),'giant-squid');
    const b=s.hit();
    s.until('wrap');
    const origin=point(s.d.body);
    for(let i=0;i<200 && b.mode==='wrap';i++){
      s.step();
      if(resist)s.d.body=origin;
    }
    assert.equal(b.mode,'release');
    assert.equal(s.injuries[0],'squeeze');
    assert.equal(s.injuries.filter(k=>k==='beak').length,resist?0:1);
    assert.ok(!s.d.drag && !s.d.grapple);
  }
});

test('provoked pods tail-swipe or ram once, push the diver away and never pin the arm',()=>{
  for(const [species,span,kind] of [['humpback',14,'tail'],['bottlenose',3,'ram'],['spinner',2,'ram']]){
    const s=scene(species,span),{d,f}=s;
    s.step();
    assert.ok(!f.battle);
    s.hit();s.until('bump');
    assert.ok(!trapped(d) && !s.fight.escape(d,s.t));
    const start=gap(f,d.body);
    s.step();
    assert.ok(gap(f,d.body)>start);
    s.until('release');
    assert.deepEqual(s.injuries,[kind]);
    assert.ok(!d.drag && !d.grapple);
  }
  const orca={species:'orca',span:7};
  assert.deepEqual([0,1,2].map(i=>attackKind(orca,i)),['bite','ram','tail']);
  assert.equal(animalId({species:'crab',span:.4}),'reef-crab');
});

test('a wall prevents detection and breaks a charge before impact',()=>{
  const s=scene();
  s.hooks.visible=()=>false;s.step();
  assert.ok(!s.f.battle);
  s.hooks.visible=()=>true;s.hit();s.until('rush');
  s.hooks.visible=()=>false;s.step();
  assert.equal(s.f.battle.mode,'release');
  assert.ok(!s.d.pursuer);
  assert.deepEqual(s.injuries,[]);
});

test('a moving forearm cannot pull the shark into solid rock during a bite',()=>{
  const s=scene(),{d,f}=s;
  s.hit();s.until('bite');s.step();
  // The diver can sidestep freely, but the shark has a rock on its left.
  const edge=f.x-.1,front=f.z-.5;
  const solid=p=>p.x<edge && p.z>front;
  s.hooks.visible=(a,b)=>!solid(a) && !solid(b);
  d.body.x-=.32;
  assert.ok(s.hooks.visible(d.body,f) && !solid(guard(d)));
  s.step();
  assert.ok(!solid(f),'bite tracking must check the proposed pose against the wall');
});

test('a fatal tear can remove the diver during the injury callback without restoring drag',()=>{
  const s=scene(),{d}=s;
  s.hit();s.until('bite');s.step();
  s.hooks.injury=(who,kind)=>{
    assert.equal(kind,'tear');
    s.fight.leave(who,s.t);
  };
  s.step(2);
  assert.ok(!d.grapple && !d.pursuer);
  assert.ok(!d.drag,'leaving the encounter must cancel all pull');
});

test('a companion can kill the attacker during a bite and free the victim immediately',()=>{
  const s=scene(),{d}=s,other=diver();
  const b=s.hit();s.until('bite');s.step();
  for(let i=0;i<10 && !b.dead;i++)s.hit('spear',other);
  assert.ok(b.dead && !d.grapple && !d.pursuer && !d.drag);
  s.step(3);
  assert.deepEqual(s.injuries,['bite']);
});

test('stale render, lost diver, explicit leave and tow all release without further injury',()=>{
  for(const lose of [s=>s.draw=false,s=>s.divers=[],s=>s.fight.leave(s.d,s.t),s=>s.f.tide={}]){
    const s=scene(),{d}=s;
    s.hit();s.until('bite');s.step();
    d.pose.melee.defense={mode:'bite'};
    lose(s);s.step(.6);
    assert.ok(!d.grapple && !d.drag && !d.pursuer && !d.pose.melee.defense);
    s.until('idle');
    assert.deepEqual(s.injuries,['bite']);
  }
});
