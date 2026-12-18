// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SeaFight } from '../client/js/player/sea-fight.js';
import { TideLine, available, focusFish, gap, recoverable } from '../client/js/player/tide-line.js';
import { battlePose } from '../client/js/render/fish-school.js';
import { canRecover, DIVE_SPECIES, WHOLE_LIMIT } from '../shared/dive-catch.js';
import { partsFor } from '../shared/dive-parts.js';

const open=()=>true;
function floating(action='punch',range=5){
  const f={x:0,y:-8,z:range,species:'blue',span:.37,yaw:Math.PI/2,drawn:0,swam:0,fade:1};
  const events=[],eye={x:0,y:f.y,z:0},dir={x:0,y:0,z:1};
  const fight=new SeaFight({surface:()=>0,roof:()=>Infinity});
  const b=fight.strike(f,{body:eye},action,action==='punch'?'fists':'reefknife',0,f);
  const line=new TideLine((event,l)=>{
    events.push(event);
    if(event==='landed'){
      assert.equal(l.recovery,b);
      assert.ok(!recoverable(f,f.drawn));
      fight.clear(f,f.drawn,true);
    }
  });
  let t=0;
  function step(visible=open){
    t+=.02;f.drawn=t;
    if(f.battle)battlePose(f,t,.02);
    fight.tick([],[],t,.02);
    line.tick(eye,eye,t,.02,visible);
  }
  for(let i=0;i<100;i++)step();
  eye.y=f.y;
  const aim=(allow=true,visible=open)=>focusFish([f],eye,dir,eye,t,visible,false,allow);
  const cast=()=>line.start(eye,dir,aim(),t);
  return {f,b,events,eye,step,line,aim,cast,time:()=>t};
}

test('whole pickups stay within catalogue sizes and can never also yield parts',()=>{
  for(const {id,min,max} of DIVE_SPECIES){
    for(const span of [min,max]){
      assert.equal(canRecover(id,span),span<=WHOLE_LIMIT,id);
      if(canRecover(id,span))assert.equal(partsFor(id,span).length,0);
    }
    for(const span of [NaN,Infinity,0,min-.01,max+.01])assert.ok(!canRecover(id,span));
  }
  assert.ok(!canRecover('unknown',.4));
});

for(const action of ['punch','stab','slash'])test(action+': aim at a rising fish, reel once, no fresh struggle',()=>{
  const {f,b,eye,events,step,line,aim,cast,time}=floating(action,14);
  assert.ok(!available(f,time()) && recoverable(f,time()));
  assert.equal(aim(false),null);
  assert.equal(aim(true,()=>false),null);
  assert.equal(aim().f,f);
  assert.ok(cast());
  let last=Infinity,reeling=0;
  for(let i=0;i<180 && line.state!=='idle';i++){
    step();
    if(line.state!=='retrieve')continue;
    assert.equal(f.tide,line);
    assert.equal(line.pull,null);
    assert.ok(!recoverable(f,time()));
    assert.ok(Math.abs(Math.abs(f.bank)-Math.PI)<.18);
    assert.equal(b.hp,0);
    const distance=gap(eye,f);
    assert.ok(distance<=last+.001);
    last=distance;reeling++;
  }
  assert.ok(reeling>40 && last<.45 && f.taken && !f.battle);
  assert.deepEqual(events,['cast','reel','landed']);
});

test('pickup, occlusion, stale body or respawn during flight cannot double-award or retarget',()=>{
  for(const change of ['pending','taken','changed','rock']){
    const {f,b,events,cast,step}=floating();
    cast();
    if(change==='changed')f.battle={...b};
    else if(change!=='rock')b.pending=true;
    if(change==='taken')f.taken=true;
    for(let i=0;i<48;i++)step(()=>change!=='rock');
    assert.deepEqual(events,['cast','miss']);
    assert.ok(!f.tide);
  }
  const {f,b,time}=floating();
  for(const q of [{giant:true},{drawn:-1},{tide:{}},{until:22},{battle:{...b,expires:1}}])
    assert.ok(!recoverable({...f,...q},time()));
});

test('cutting the line or losing sight lets the same inert catch float again at its new position',()=>{
  for(const cut of [false,true]){
    const {f,b,events,cast,step,time,line}=floating();
    cast();
    for(let i=0;i<37;i++)step();
    assert.equal(line.state,'retrieve');
    const z=f.z,y=f.y;
    if(cut)line.cut(time());
    else step(()=>false);
    for(let i=0;i<12;i++)step();
    assert.deepEqual(events,['cast','reel',cut?'cut':'lost']);
    assert.ok(recoverable(f,time()) && f.battle===b && b.dead && !f.taken);
    assert.ok(f.y>y && f.z===z && z<5);
  }
});
