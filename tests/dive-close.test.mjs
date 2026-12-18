// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { beginMove, closeTarget, cycle, loadout, stepClose, nextStrike } from '../client/js/player/dive-close.js';

const diver=()=>({body:{x:0,y:0,z:0},dir:{x:0,y:0,z:1},pose:{},line:{state:'idle'}});
const sprat={species:'dart',span:.33,x:0,y:.02,z:1,fade:1,swam:10};
const record=b=>({contact(d,a){b.push('contact');a.caught=a.target;},finish(){b.push('finish');},cancel(){b.push('cancel');}});
test('the scroll ring is stable, reversible and never invents an unowned option',()=>{
  assert.deepEqual(loadout(),['fists']);
  const slots=loadout({knives:['tideknife','unknown','tideknife'],spear:true});
  assert.deepEqual(slots,['fists','tideknife','tideglass']);
  assert.equal(cycle(slots,'fists',-1),'tideglass');
  assert.equal(cycle(slots,'tideglass',1),'fists');
  assert.deepEqual(loadout({knives:['tideknife','reefknife']}),['fists','reefknife','tideknife']);
});
test('hand catches require visible, fresh, unclaimed small fish within actual reach, not near-camera decor',()=>{
  const d=diver(),pick=(p,visible=()=>true)=>closeTarget([{...sprat,...p}],d,'grab',10,visible);
  assert.equal(pick({}).f.species,'dart');
  for (const p of [{species:'scout',span:.51},{species:'comb'},{species:'lionfish'},{species:'dolphin'},
    {taken:true},{tide:{}},{giant:true},{swam:9},{z:-.8},{x:1,z:.2},{fade:.01},{z:1.42}])assert.equal(pick(p),null);
  assert.equal(pick({},()=>false),null);
  assert.ok(pick({span:.5,species:'scout'}));
});
test('a knife extends reach over a jab and long flanks can be hit, not grabbed',()=>{
  const d=diver(),pick=(action,p)=>closeTarget([{...sprat,...p}],d,action,10,()=>true);
  assert.equal(pick('punch',{z:1.62}),null);
  assert.ok(pick('slash',{z:1.62}));
  const large={species:'hammerhead',span:5,z:2.72};
  assert.ok(pick('slash',large));assert.equal(pick('grab',large),null);
  assert.equal(pick('slash',{species:'orca'}),null);
});
test('contact is one-shot at low frame rate; guard relaxes and punches alternate',()=>{
  const d=diver(),b=[],e=record(b);
  for(const side of ['R','L']){
    assert.ok(beginMove(d,'fists'));assert.equal(d.move.side,side);
    assert.ok(!beginMove(d,'fists'));
    for(let i=0;i<7;i++)stepClose(d,'fists',.1,e);
    assert.equal(d.pose.melee.action,'idle');
  }
  assert.deepEqual(b,['contact','contact']);
  for(let i=0;i<16;i++)stepClose(d,'fists',.1,e);
  assert.equal(d.pose.melee,null);
});
test('switching to the spear fades the guard without raising a second pair of fists',()=>{
  const d=diver(),e=record([]);
  beginMove(d,'fists');for(let i=0;i<7;i++)stepClose(d,'fists',.1,e);
  assert.ok(d.guard>0);
  for(let i=0;i<6;i++) {
    stepClose(d,'stow',.1,e);
    if(i>=1)assert.equal(d.pose.melee,null);
  }
});
test('grab has a visible struggle window, stows once and cannot be switched into an attack',()=>{
  for (const dt of [.1,1/25,1/60]) {
    const d=diver(),b=[],e=record(b);let held=0;
    assert.ok(beginMove(d,'fists',sprat));
    for(let i=0;i<Math.ceil(2/dt);i++){
      stepClose(d,'fists',dt,e);
      if(d.pose.melee?.fish){
        held+=dt;assert.equal(d.pose.melee.side,'R');assert.equal(d.pose.melee.twoHand,false);
        assert.ok(d.pose.melee.u>=.24 && d.pose.melee.u<.86);
        assert.ok(!beginMove(d,'reefknife'));
      }
    }
    assert.ok(held>1 && held<1.27);assert.deepEqual(b,['contact','finish']);
  }
});
test('the right wrist always owns the catch; the left paddle supports medium fish from reach to stow',()=>{
  for(const span of [.21,.359,.36,.5]){
    const d=diver(),events=record([]),f={...sprat,span};
    beginMove(d,'fists',f);
    for(let i=0;i<15;i++){
      stepClose(d,'fists',.1,events);
      assert.equal(d.pose.melee.side,'R');
      assert.equal(d.pose.melee.twoHand,span>=.36);
    }
  }
});
test('jab and opening thrust connect at their contact marker, once per strike',()=>{
  for(const [id,duration] of [['fists',.445],['tideknife',.485]]){
    const d=diver(), hits=[],e=record(hits);
    for(let i=0;i<6;i++)stepClose(d,id,.1,e);
    assert.ok(beginMove(d,id));
    for(let i=1;i<=65;i++){
      stepClose(d,id,.01,e);
      assert.equal(hits.length,i*.01>=duration*.4?1:0);
      assert.equal(!!d.move,i*.01<duration);
    }
  }
});
test('both cuts finish in 445 ms with one contact at 178 ms; thrust tempo is independent',()=>{
  for(const id of ['reefknife','tideknife']){
    const d=diver(), hits=[], e=record(hits);
    stepClose(d,id,.3,e);
    for(const [move,ms] of [['stab',485],['slash',445],['backhand',445]]){
      assert.ok(beginMove(d,id));
      assert.equal(d.move.backhand?'backhand':d.move.action,move);
      hits.length=0;
      for(let i=1;i<=ms;i++){
        stepClose(d,id,.001,e);
        assert.equal(hits.length,i<ms*.4?0:1);
        assert.equal(!!d.move,i<ms);
      }
    }
  }
});
test('the tip has more reach but a narrower path than either diagonal',()=>{
  const d=diver(), side={...sprat,x:.43,z:1.3}, long={...sprat,z:1.76};
  const pick=(f,action,see=true)=>closeTarget([f],d,action,10,()=>see);
  assert.ok(pick(long,'stab'));
  assert.equal(pick(long,'slash'),null);
  assert.ok(pick(side,'slash'));
  assert.equal(pick(side,'stab'),null);
  assert.equal(pick(long,'stab',false),null);
  assert.equal(pick({...long,species:'orca'},'stab'),null);
});
test('every diver advances only completed attacks, resets after a pause, new weapon or interruption',()=>{
  for(const hz of [15,25,60,144]){
    const d=diver(), buddy=diver(), hits=[], e=record(hits);
    const run=(id,s)=>{for(let i=0;i<Math.ceil(hz*s);i++)stepClose(d,id,1/hz,e);};
    const w='reefknife';
    run(w,.5);
    for(const kind of ['stab','slash','backhand','stab']){
      const action=kind==='backhand'?'slash':kind;
      assert.equal(nextStrike(d,w),action);
      assert.ok(beginMove(d,w));assert.equal(d.move.action,action);
      assert.ok(!beginMove(d,w));
      run(w,.3);
      assert.equal(d.pose.melee.backhand,kind==='backhand');
      assert.equal(d.pose.melee.action,action);
      assert.equal(nextStrike(buddy,w),'stab');
      run(w,1.4); // Includes a normal companion decision interval.
      assert.ok(!d.move);
    }
    assert.deepEqual(hits,['contact','contact','contact','contact']);
    assert.equal(nextStrike(d,w),'slash');
    run(w,1.3);assert.equal(nextStrike(d,w),'stab');
    beginMove(d,w);run(w,.66);assert.equal(nextStrike(d,w),'slash');
    run('tideknife',.64);assert.equal(nextStrike(d,'tideknife'),'stab');
    beginMove(d,'tideknife');run('tideknife',.61);beginMove(d,'tideknife');
    stepClose(d,null,0,e);assert.equal(hits.at(-1),'cancel');
    run('tideknife',.65);assert.equal(nextStrike(d,'tideknife'),'stab');
  }
});
test('abandoned encounters are cancelled; guard, sheath, draw and line actions never overlap',()=>{
  const d=diver(),b=[],e=record(b);
  beginMove(d,'fists',sprat);
  for(let i=0;i<5;i++)stepClose(d,'fists',.1,e);
  stepClose(d,null,.05,e);
  assert.deepEqual(b,['contact','cancel']);assert.equal(d.pose.melee,null);
  assert.ok(!beginMove(d,'reefknife'));
  for(let i=0;i<4;i++)stepClose(d,'reefknife',.1,e);
  stepClose(d,'tideknife',.1,e);
  assert.equal(d.pose.melee.weapon,'reefknife');assert.ok(!beginMove(d,'tideknife'));
  for(let i=0;i<7;i++)stepClose(d,'tideknife',.1,e);
  assert.equal(d.pose.melee.weapon,'tideknife');
  d.line.state='tow';assert.ok(!beginMove(d,'tideknife'));
  d.line.state='idle';assert.ok(beginMove(d,'tideknife'));assert.equal(d.move.action,'stab');
});
