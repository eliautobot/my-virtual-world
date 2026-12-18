// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVitals, advanceVitals, canSprint, hurt, fallDamage, landingDamage, recoverHealth } from '../shared/vitals.js';
import { Players } from '../server/world/players.js';
import { initLife, tickLife, acceptStep } from '../server/world/player-vitals.js';
import { vehicleDamage } from '../server/world/vital-contacts.js';
import { PF_OBSERVING } from '../shared/playerproto.js';

function setup() {
  let at=10000;
  const sent=[], other=[], ws={pid:1,readyState:1,send:d=>sent.push(JSON.parse(d))};
  const peer={pid:2,readyState:1,send:d=>other.push(JSON.parse(d))};
  const p=initLife({id:1, x:0,y:0,z:0,ctx:-1,yaw:0,flags:0,clip:0,seq:0,ver:1,lastAt:at,movesAt:[],conns:new Set([ws]),needs:{food:45}},at);
  const a=Object.assign(Object.create(Players.prototype),{
    byId:new Map([[1,p],[2,{id:2,conns:new Set([peer])}]]),now:()=>at, stats:{moves:0,corrections:0}, groundY:()=>0,
    nav:{openGround:(x,z)=>({x,z,ctx:-1}),ok:()=>true},spawnPoint:()=>({x:10,z:10,ctx:-1}),deckAt:()=>null,
    vehicles:{all:new Map(),rig:()=>({halfLength:2,halfWidth:1}),blockedMove:()=>false}
  });
  const tick=ms=>{at+=ms;tickLife(a,p,at);};
  const step=(x,sprint=false)=>a.move(ws,{x,y:0,z:0,ctx:-1,seq:p.seq+1,sprint,clip:2});
  return {a,p,sent,other,tick,step};
}
test('sprint stops after eight seconds and recovers without toggling at zero',()=>{
  for(const fps of [10,30,60,120]){
    const v=createVitals();
    for(let i=0;i<8*fps;i++)advanceVitals(v,1/fps,true);
    assert.equal(v.stamina,0); assert.equal(canSprint(v),false);
    advanceVitals(v,1.5);assert.equal(v.stamina,0);
    advanceVitals(v,1);assert.equal(canSprint(v),false);
    advanceVitals(v,.81);assert.ok(canSprint(v));assert.equal(v.health,100);
  }
});
test('one hit per contact cooldown; death and immunity survive saving',()=>{
  let v=createVitals();assert.equal(hurt(v,22),22);assert.equal(hurt(v,22),0);
  advanceVitals(v,1.21);assert.equal(hurt(v,200),78);assert.equal(v.downMs,3000);
  advanceVitals(v,2);v=createVitals(JSON.parse(JSON.stringify(v)));assert.equal(v.health,0);
  assert.equal(advanceVitals(v,1),true);assert.equal(advanceVitals(v,.001),false);
  assert.equal(v.stamina,100);assert.equal(hurt(v,50),0);
  advanceVitals(v,3);assert.equal(hurt(v,50),50);
});
test('whole HP recovery starts at 30 s, independent of frame rate, then stops at 100',()=>{
  for(const fps of [10,30,60,120]){
    const v=createVitals({health:90}); // legacy save
    for(const bad of [0,-1,NaN,Infinity])assert.equal(recoverHealth(v,bad),0);
    for(let i=1;i<30*fps;i++)recoverHealth(v,1/fps);
    assert.equal(v.health,90);
    assert.equal(recoverHealth(v,1/fps),1);
    assert.equal(recoverHealth(v,2.75),2);
    assert.equal(recoverHealth(v,.25),1);
    assert.equal(recoverHealth(v,300),6);
    assert.equal(v.health,100);assert.equal(recoverHealth(v,60),0);
  }
});
test('stamina prediction cannot grant HP and recovery cannot revive a downed player',()=>{
  const v=createVitals({health:20});
  advanceVitals(v,45);
  assert.equal(v.health,20);
  hurt(v,20);
  assert.equal(recoverHealth(v,60),0);
  assert.equal(v.health,0);assert.equal(v.downMs,3000);
});
test('vehicle impact: an idle character heals privately without movement or countdown traffic',()=>{
  const {a,p,sent,other,tick}=setup();
  a.vehicles.all.set(1,{x:-2,y:0,z:0,yaw:0,v:12});tick(100);a.vehicles.all.clear();
  assert.equal(p.vitals.health,55);
  p.dirty=false;tick(29999);
  assert.equal(p.vitals.health,55);assert.equal(sent.length,1);assert.equal(p.dirty,true);
  tick(1);tick(999);tick(1);
  assert.deepEqual(sent.map(m=>[m.t,m.pid,m.vitals.health]),[['pvitals',1,55],['pvitals',1,56],['pvitals',1,57]]);
  assert.deepEqual(other,[]);
});
test('a new dive hit restarts the wait from contact, not the previous tick',()=>{
  const {a,p,tick}=setup();
  p.y=-3;
  const bite=now=>acceptStep(a,p,{wet:{kind:'sea',level:0},y:-3,g:-5,now,injury:'bite'});
  bite(a.now());tick(30000);assert.equal(p.vitals.health,83);
  bite(a.now()+75);tick(30074);assert.equal(p.vitals.health,65);
  tick(1);assert.equal(p.vitals.health,66);
});
test('observer and disconnected time do not heal; Play continues the saved countdown aboard',()=>{
  const {a,p,tick}=setup(),ws=[...p.conns][0];
  hurt(p.vitals,30);tick(19000);
  a.observe(ws,true);tick(60000);a.observe(ws,false);
  p.conns.clear();tick(4000);p.conns.add(ws);
  p.boatId=1;tick(10999);assert.equal(p.vitals.health,70);
  tick(1);assert.equal(p.vitals.health,71);
});
test('save and reconnect preserve partial recovery without taking healing from player packets',()=>{
  const {a,p,tick}=setup(),ws=[...p.conns][0];
  let row;
  a.q={put:{run(data){row={...data,needs_json:data.needs}}},get:{get(){return row}}};
  hurt(p.vitals,40);tick(12100);
  a.move(ws,{x:0,y:0,z:0,ctx:-1,health:100,vitals:{health:100,recoveryMs:0}});
  a.save(p);tick(60000);
  const q=a.load({id:1,displayName:'Resident'});q.conns.add(ws);q.flags=0;
  assert.equal(q.vitals.health,60);
  tickLife(a,q,a.now()+17899);assert.equal(q.vitals.health,60);
  tickLife(a,q,a.now()+17900);assert.equal(q.vitals.health,61);
});
test('ordinary jumps, steps, swimming and changing floors are harmless; one landing per hard fall',()=>{
  const f={};assert.equal(fallDamage(3.5),0);assert.equal(fallDamage(20),100);
  landingDamage(f,9,-1,true);landingDamage(f,6,-1,false);
  assert.equal(landingDamage(f,1,-1,true),50);assert.equal(landingDamage(f,1,-1,true),0);
  assert.equal(landingDamage(f,-30,3,true),0);assert.equal(landingDamage(f,-50,3,true,true),0);
  for(let i=0;i<80;i++)assert.equal(landingDamage(f,20-i/4,-1,true),0);
});
test('on-foot damage uses the approaching face, not a parked car, passenger, upstairs or bystander',()=>{
  const {a,p}=setup(),c={x:-2.24,y:0,z:0,yaw:0,v:12};a.vehicles.all.set(1,c);
  assert.equal(vehicleDamage(a.vehicles,p),45);
  for(const x of [{ctx:0},{y:4},{x:2},{z:2},{vehicleId:5}])assert.equal(vehicleDamage(a.vehicles,{...p,...x}),0);
  for(const v of [-12,0,3]){c.v=v;assert.equal(vehicleDamage(a.vehicles,p),0)}
});
test('an actual collision counts down, ignores moves, chooses a clear point and preserves account needs',()=>{
  const {a,p,sent,other,tick,step}=setup();a.vehicles.all.set(1,{x:-2,y:0,z:0,yaw:0,v:24});
  a.vehicles.all.set(2,{x:10,y:0,z:10,yaw:0,v:0});tick(100);assert.equal(p.vitals.downMs,3000);
  step(.5);assert.equal(p.x,0);tick(2999);assert.equal(p.vitals.health,0);
  tick(1);assert.equal(p.vitals.health,100);assert.ok(Math.hypot(p.x-10,p.z-10)>1);
  assert.equal(sent.filter(m=>m.t==='pmoved'&&m.respawn).length,1);assert.deepEqual(other,[]);assert.equal(p.needs.food,45);
  assert.equal(sent.at(-1).vitals.immuneMs,3000);
});
test('stamina belongs to accepted movement; idle and observer do not spend it, server rejects sustained extra speed',()=>{
  const {a,p,tick,step}=setup();tick(100);step(0,true);tick(100);assert.equal(p.vitals.stamina,100);
  for(let i=1;i<=80;i++){step(i*.75,true);tick(100)}
  assert.equal(a.stats.corrections,0);assert.equal(p.vitals.stamina,0);
  for(let i=81;i<=96;i++){step(i*.75,true);tick(100)}
  assert.ok(a.stats.corrections>0);p.flags=PF_OBSERVING;tick(6000);assert.equal(p.vitals.stamina,100);
});
test('sea wildlife contact can hurt only the swimming account, only at sea and with a cooldown',()=>{
  const {a,p,tick,other}=setup(),bite=(wet,now)=>acceptStep(a,p,{wet,y:-1,g:-5,now,shark:true});
  bite(null,0);bite({kind:'lake',level:0},0);assert.equal(p.vitals.health,100);
  bite({kind:'sea',level:0},1000);tick(1800);bite({kind:'sea',level:0},2800);assert.equal(p.vitals.health,82);
  assert.deepEqual(other,[]);
});
test('save and load merge vitals without changing look or other needs',()=>{
  const {a,p}=setup();let row;
  a.q={put:{run(data){row={...data,needs_json:data.needs,look_json:data.look}}},get:{get(){return row}}};
  hurt(p.vitals,28);p.vitals.stamina=29;a.save(p);
  const restored=a.load({id:1,displayName:'Resident'});
  assert.equal(restored.vitals.health,72);assert.equal(restored.vitals.stamina,29);assert.equal(restored.needs.food,45);
});

test('accepted steps damage only on landing; a move placed by the server clears the old drop',()=>{
  const {a,p,tick,sent,other}=setup();
  const ws=[...p.conns][0];
  const move=(x,y)=>{tick(100);a.move(ws,{x,y,z:0,ctx:-1,seq:p.seq+1,clip:2})};
  a.groundY=x=>x<.4?7:0;
  move(.2,7);move(.5,5);move(.6,2);
  assert.equal(p.vitals.health,100);
  move(.7,0);move(.9,0);
  assert.equal(p.vitals.health,100-fallDamage(7));
  assert.equal(sent.filter(m=>m.reason==='Hard landing').length,1);
  tick(1500);move(.3,7);a.place(p,1,0,-1);move(1.1,0);
  assert.equal(p.vitals.health,100-fallDamage(7));
  assert.equal(a.stats.corrections,0);assert.deepEqual(other,[]);
});

test('moves held back by a network stall arrive together and are accepted; the held credit cannot sustain extra speed',()=>{
  // (2026-12-18, the product owner: running or sprinting, the character "stutters and then goes back to a previous location")
  for(const [sprint,stepM] of [[false,.53],[true,.75]]){
    const {a,p,tick,step}=setup();let x=0;tick(100);step(x,sprint);
    for(let i=0;i<20;i++){x+=stepM;tick(100);step(x,sprint);}
    for(const stall of [300,600,900,1500,2200]){
      tick(stall);   // nothing arrives for a while: the browser kept walking, its moves queued in the network
      for(let i=0;i<Math.round(stall/100);i++){x+=stepM;step(x,sprint);tick(2);}
      for(let i=0;i<10;i++){x+=stepM;tick(100);step(x,sprint);}
    }
    // a reset (the server placing it, Play mode begun) right before moves that were queued behind it
    a.place(p,x,0,-1,null,null,{tell:false});
    for(let i=0;i<8;i++){x+=stepM;step(x,sprint);tick(2);}
    for(let i=0;i<10;i++){x+=stepM;tick(100);step(x,sprint);}
    assert.equal(a.stats.corrections,0,`stalls with ${sprint?'sprinting':'running'} moves were refused`);
    assert.ok(Math.abs(p.x-x)<1e-9,'and the player is where its browser put it');
  }
  // the held credit lapses: after a stall, moving at 1.6x the running pace is refused within about two seconds
  const {a,tick,step}=setup();let x=0;tick(100);step(x);
  for(let i=0;i<20;i++){x+=.53;tick(100);step(x);}
  tick(600);for(let i=0;i<6;i++){x+=.53;step(x);tick(2);}
  let refusedAt=null;
  for(let i=0;i<40&&refusedAt===null;i++){x+=.85;tick(100);step(x);if(a.stats.corrections)refusedAt=i;}
  assert.ok(refusedAt!==null&&refusedAt<20,`sustained extra speed after a stall is refused (${refusedAt})`);
});
