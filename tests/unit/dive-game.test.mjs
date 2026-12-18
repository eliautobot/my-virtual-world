// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TideLine, gap, focusFish, available, heldPose } from '../../client/js/player/tide-line.js';
import { Filament } from '../../client/js/render/tide-fx.js';
import { Vector3, PerspectiveCamera } from 'three';
import { DiveTeam } from '../../server/play/dive-team.js';
import { parseCommand } from '../../server/companions/intent.js';
import { Plan } from '../../server/sim/plan.js';
const pos=(x=0,y=-5,z=0)=>({x,y,z});
const direction=pos(0,0,1),clear=()=>true;
const fish=(span=.52,species='grunt')=>({...pos(0,-5,5),species,fade:1,swam:0,span,yaw:1,pitch:0,bank:0,clock:0});
function fixture(f=fish()){
  const log=[],l=new TideLine(e=>log.push(e)),start=pos(),step=(t,visible=clear)=>{
    f.swam=t;l.tick(start,start,t,.02,visible);
  };
  const target=focusFish([f],start,direction,start,0,clear);
  assert.ok(target);assert.ok(l.start(start,direction,target,0));
  return {f,l,step,log};
}

test('fish only: cover, distance, mammals, rear hemisphere and stale or hidden models excluded',()=>{
  const f=fish(),aim=(q,fn=clear)=>focusFish([q],pos(),direction,pos(),0,fn);
  assert.equal(aim(f).f,f);assert.equal(aim(f,()=>false),null);
  for(const change of [{species:'dolphin'},{z:25},{z:-2},{swam:-1},{until:8},{tide:{}}])
    assert.equal(aim({...f,...change}),null);
  const eel=fish(16,'moray');eel.x=3;eel.yaw=Math.PI/2;
  assert.ok(Math.abs(aim(eel).u+3)<.01);
});
test('cast advances before contact; no instant catch, tracking around rock or auto-hit after turn',()=>{
  for(const miss of ['rock','turn']){
    const {f,l,step,log}=fixture();
    step(.02);assert.ok(l.end.z>0&&l.end.z<5);
    if(miss==='turn')f.x=2;
    for(let n=2;n<80;n++)step(n*.02,()=>miss==='turn');
    assert.deepEqual(log,['cast','miss']);assert.equal(l.state,'idle');assert.ok(!f.tide);
  }
});
test('a single diver gets the fish after retrieval, never on hit; reload blocks another cast',()=>{
  const {f,l,step,log}=fixture();let twitch=false;
  for(let i=1;i<=220;i++){
    const t=i*.02;
    if(heldPose(f,t,.02)&&Math.abs(f.yaw-1)>.1)twitch=true;
    step(t);
    if(log.at(-1)==='landed'){
      assert.ok(f.taken);assert.equal(l.start(pos(),direction,null,t),false);
      assert.ok(l.start(pos(),direction,null,l.ready+.01));break;
    }
    if(f.tide)assert.ok(!available(f,t));
  }
  assert.ok(twitch);assert.deepEqual(log,['cast','hit','reel','landed','cast']);
});
test('a blacktip can be landed only if the diver keeps contact through the fight',()=>{
  for(const end of ['cut','lost','landed']){
    const {f,l,step,log}=fixture(fish(2.42,'blacktip'));
    for(let i=1;i<36;i++)step(i*.02);
    assert.ok(l.pull.z>1);assert.ok(gap(l.end,f)<.05);
    if(end==='cut')l.cut(.76);
    for(let i=36;i<690;i++)step(i*.02,()=>end!=='lost');
    assert.deepEqual(log,['cast','hit',end]);assert.equal(!!f.taken,end==='landed');assert.ok(!l.pull&&!f.tide);
  }
});
test('oversized fish fight, damage the line and flee without a catch even in open water',()=>{
  for(const [size,kind] of [[4.8,'bullshark'],[15,'octopus'],[2.2,'sunfish'],[8.55,'oarfish'],[24,'squid']]){
    const {f,l,step,log}=fixture(fish(size,kind));
    for(let i=1;i<45;i++)step(i*.02);
    assert.ok(l.overload && l.pull.z>1 && l.fatigue>0 && l.fatigue<.5 && f.hitAt>0);
    for(let i=45;i<415 && f.tide;i++)step(i*.02);
    assert.deepEqual(log,['cast','hit','lost']);
    assert.ok(!f.taken && !l.pull && !f.tide && f.flightUntil>5 && f.woundedUntil>f.flightUntil);
  }
});
test('a moving game line stays attached at both ends under changing tension',()=>{
  const cam=new PerspectiveCamera(55,.6,.1,500);
  const cord=new Filament(),a=new Vector3(0,-3,0),b=new Vector3(0,-4,2);
  for(let i=0;i<300;i++){
    b.z+=.05;b.x=3*Math.sin(.03*i);
    cord.move(a,b,1/30,i/30,i>40?.92:.22);
    assert.ok(cord.nodes[0].equals(a)&&cord.nodes.at(-1).distanceTo(b)<1e-6);
    assert.ok(cord.nodes.every(v=>Number.isFinite(v.length())));
    cord.face(cam,420);
    assert.ok(cord.strip.array.every(Number.isFinite));
    assert.ok(new Vector3().fromBufferAttribute(cord.strip,0).distanceTo(a)<.026);
  }
});
test('shore companion follows without boat, uses own gear, reacts to orders, and leaves with swimmer',()=>{
  let t=7000,owns=false;
  const a={i:1,order:{lead:{id:1,kind:'player'}},plan:new Plan(7,{...pos(),ctx:-1})};
  a.plan.hold(100,0,0,0,0,0);
  const rec={id:2,name:'Remy'},ctx={rec,a,leader:{account:1}};
  const p={...pos(),id:1,ctx:-1,yaw:0};
  const crew={players:{byId:new Map([[1,p]])},now:()=>t,crew:new Map(),boatOfLead:()=>null,
    harbour:{waterAt:()=>({level:0,kind:'sea'}),groundAt:()=>-15},
    sim:{agents:[null,a],now:()=>t/1000,brain:{reorder(){}}},
    angler:{holds:id=>({gear:new Set(id===-2&&owns?['tideglass']:[])})},changed(){},toAccount(){}};
  const team=new DiveTeam(crew);
  for(let i=0;i<7;i++){assert.ok(team.watch(a,rec,1));t+=500;}
  assert.equal(team.forOwner(99,2),null);assert.equal(team.forOwner(1,2).mode,'net');
  assert.ok(!team.run(ctx,'hunt').ok);
  owns=true;assert.ok(team.run(ctx,'hunt').ok);
  assert.equal(team.rows()[0][6].mode,'hunt');
  assert.ok(team.run(ctx,'dive_cut').ok);assert.equal(team.forOwner(1,2).cut,1);
  assert.ok(team.run(ctx,'dive_up').ok);assert.equal(team.forOwner(1,2),null);
  p.y=1;assert.ok(!team.watch(a,rec,1));assert.equal(a.ride,null);assert.deepEqual(team.rows(),[]);
});
test('followers wade across a long sandbar before diving, then leave on dry land',()=>{
  let now=8000;
  const p={...pos(0,-.25),id:3,ctx:-1,yaw:0},rec={id:4,name:'Pat'};
  const a={i:2,order:{lead:{id:3,kind:'player'}},plan:new Plan(8,{...pos(),ctx:-1})};
  a.plan.hold(100,0,0,0,0,0);
  const team=new DiveTeam({players:{byId:new Map([[3,p]])},crew:new Map(),boatOfLead:()=>null,now:()=>now,
    harbour:{waterAt:()=>({level:0,kind:'sea'}),groundAt:(x,z)=>z<64?-.25:-7},
    sim:{agents:[null,null,a],now:()=>now/1000,brain:{reorder(){}}},changed(){},toAccount(){}});
  for(let i=0;i<40;i++){p.z=1.5*i;now+=500;assert.ok(team.watch(a,rec,3));}
  assert.ok(team.rows()[0][6].wade);assert.equal(team.forOwner(3,4),null);
  p.y=-4;p.z=66;
  for(let i=0;i<9;i++){now+=500;team.watch(a,rec,3);}
  assert.equal(team.forOwner(3,4).mode,'net');assert.equal(team.rows()[0][6].wade,false);
  p.y=0;assert.ok(!team.watch(a,rec,3));assert.equal(a.ride,null);
});
test('voice and chat can request a dive, net, tether, cut, reboard or shop',()=>{
  for(const [s,a] of [['dive with me','dive'],['use your net','dive_net'],['arm','hunt'],['cut the line','dive_cut'],['surface','dive_up'],['get back on the boat','reboard'],['buy a spear','buy_dive']])
    assert.equal(parseCommand(s)?.action,a,s);
});
