// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { correctDive, resetSwim, startDive, steerDive, swimHeight, swimInput, stroke, AIR_TIME } from '../client/js/player/swim-motion.js';
import { SwimmerWater } from '../client/js/render/swimmer-water.js';
import { drift } from '../client/js/render/swimmer-contact.js';
import { app, sub, cross, rotv, len, dot, nrm, aim } from '../shared/motion-math.js';
import { swimPose, swimRow, blendSwim } from '../client/js/render/swim-poses.js';
import { poseRig } from '../client/js/render/cabin-pose.js';
import { T } from '../client/js/render/charClips.js';

function diver(bed = -10) {
  const p = { swim:true, y:-1.32, speed:0, wet:{kind:'sea',level:0,bed,top:-Infinity} };
  resetSwim(p);
  let t = 0;
  p.step = (seconds, vy=0, level=0) => {
    for (let i=0; i<Math.round(seconds*60); i++) swimHeight(p,p.wet,level,1,vy,1/60,t+=1/60);
  };
  return p;
}

test('surface movement is level, submerged movement follows aim, rise overrides the view', () => {
  const aim = (vertical,dive=true) => swimInput(0,-1,Math.PI/2,1,vertical,dive,false,false);
  assert.equal(aim(0,false).y,0);
  assert.ok(aim(0).y < -1 && aim(0).x < 0);
  assert.ok(aim(1).y > .9);
  const q = swimInput(1,-1,1,0,1,true,true,false);
  assert.ok(Math.abs(Math.hypot(q.x,q.y,q.z)-2.45*.93)<1e-6);
  assert.equal(swimInput(.5,0,0,0,0,false,false,true).x,.76);
});

for (const fp of [false,true]) test((fp?'mask':'chase')+' • steering through the surface without a depth key',()=>{
  const p=diver(-22);
  let t=0;
  function move(seconds,forward,pitch,side=0){
    for(let i=0;i<Math.round(seconds*60);i++){
      steerDive(p,forward,pitch,fp,1/60,t+=1/60);
      const v=swimInput(side,-forward,0,pitch,0,p.diving,false,true);
      p.speed=Math.hypot(v.x,v.z);
      swimHeight(p,p.wet,0,1,v.y,1/60,t);
    }
  }
  move(.6,0,1.18); move(.7,0,1.18,1); move(.5,-1,1);
  move(1,1,fp?.06:.62); move(.08,1,1.14);
  assert.ok(!p.diving && !p.depth);
  move(2,.8,fp?.48:.92); assert.ok(p.diving && p.depth>.8);
  move(1,0,-.8); const y=p.y;
  move(.5,0,1.2); move(.5,1,0);
  assert.ok(Math.abs(p.y-y)<.01 && p.airLeft<AIR_TIME);
  move(4,1,-.9); assert.ok(!p.diving && p.depth===0);
  move(1,1,1); p.airLeft=.01; move(4,1,1);
  assert.ok(!p.diving && p.airLeft>3,'held forward cannot restart after running out of air');
  move(.25,0,1); move(.35,1,1);assert.ok(p.diving);
});
test('directional entry respects shallow banks, bracing, and an immediate reversal',()=>{
  const p=diver(-1.55);
  for(let i=0;i<30;i++)assert.ok(!steerDive(p,1,1,false,.03,i*.03));
  p.wet.bed=-12;p.bracing=true;
  for(let i=0;i<30;i++)assert.ok(!steerDive(p,1,1,false,.03,i*.03));
  p.bracing=false;
  for(let i=0;i<5;i++)steerDive(p,1,1,false,.03,i*.03);
  assert.ok(p.diving);
  p.step(.4,1.8);assert.ok(!p.diving);
});
test('surface drafts put the hips under the skin and keep the mask up while treading',()=>{
  const p=diver();
  p.step(1); assert.ok(p.y< -1.37 && p.y> -1.48);
  p.speed=1.56;p.step(2);
  assert.ok(p.y< -1.12 && p.y> -1.23 && !p.diving && !p.depth);
  p.wet.bed=-1.08;p.step(.2);assert.ok(p.y>=p.wet.bed);
});

test('dive past the old fixed depth, glide, hover at world height under swells, then rise', () => {
  const p = diver();
  assert.ok(startDive(p,0)); p.step(3,-1.52);
  assert.ok(p.depth>4 && stroke(p)==='swim_dive');
  p.step(.2); assert.equal(stroke(p),'swim_glide');
  p.step(1); const y = p.y;
  p.step(2,0,.45); assert.equal(stroke(p),'swim_hover');
  assert.ok(Math.abs(p.y-y)<.01);
  p.step(1,1.52); assert.equal(stroke(p),'swim_rise');
  p.step(5,1.52); assert.ok(!p.diving && p.depth===0);
  p.floating=true; p.step(1);
  assert.equal(stroke(p),'swim_float'); assert.ok(p.y> -1.15 && p.y < -1);
});

test('respect bed, shallow entry, oxygen and automatic ascent even when holding down', () => {
  assert.equal(startDive(diver(-1.4),0),false);
  const p=diver(-4);
  startDive(p,0); p.step(7,-2);
  assert.ok(p.y >= -4 && p.depth > 2 && Math.abs(p.swimTilt) < .01);
  p.step(AIR_TIME-7+.2,-2); assert.equal(stroke(p),'swim_rise');
  assert.equal(p.airLeft,0); p.step(2,-2); assert.ok(!p.diving);
  p.step(7); assert.equal(p.airLeft,AIR_TIME);
});

test('a quick dive tap clears the surface; wading back into shallows exits', () => {
  const p=diver(); startDive(p,0); p.step(1);
  assert.ok(p.diving && p.depth>.5);
  p.wet.bed=-1.25; p.step(.2); assert.equal(p.diving,false);
});

test('an underwater correction takes the accepted position without resetting a dive or emergency ascent',()=>{
  const p=diver(-30);p.ctx=-1;
  startDive(p,0);p.step(4,-2);
  const kit=p.kit={air:210,limit:145,boost:1.5};
  p.airLeft=87.5;
  const msg={t:'pcorr',ctx:-1,why:'too_fast',y:-8.97};
  const w={...p.wet,bed:-32};
  assert.ok(correctDive(p,msg,w,1));
  assert.equal(p.wet,w);
  assert.equal(p.subY,msg.y);
  assert.equal(p.y,msg.y);
  assert.ok(Math.abs(p.depth-7.99)<1e-6);
  assert.equal(p.airLeft,87.5);
  assert.equal(p.kit,kit);
  assert.equal(p.diveT,0);
  p.step(.5);
  assert.ok(p.diving && p.depth>7.9 && p.airLeft<87.5);
  p.airLeft=.005;
  p.step(.1);
  assert.ok(p.surfacing);
  assert.ok(correctDive(p,{...msg,why:'blocked'},w,1));
  assert.ok(p.diving && p.surfacing && !p.airLeft);
  p.step(3,-2);
  assert.ok(!p.diving && !p.surfacing);
});

test('a move to land, a new water body, an explicit relocation or a bad height never retains a dive',()=>{
  const p=diver();p.ctx=-1;
  startDive(p,0);p.step(2,-1.52);
  const msg={t:'pcorr',ctx:-1,why:'blocked',y:p.y};
  const original={...p};
  for(const change of [{t:'pmoved'},{why:'nearest'},{ctx:0},{y:NaN},{y:0},{y:2}])
    assert.equal(correctDive(p,{...msg,...change},p.wet,1),false);
  for(const w of [null,{...p.wet,kind:'lake'},{...p.wet,bed:-1}])
    assert.equal(correctDive(p,msg,w,1),false);
  assert.deepEqual(p,original);
});

test('a position correction cannot cancel a pressure return while down is held',()=>{
  const p=diver(-180);p.ctx=-1;
  p.kit={air:210,limit:145,boost:1.78};
  startDive(p,0);
  p.subY=p.y=-146.2;
  p.step(.1,-2);
  assert.ok(p.pressure && p.surfacing);
  assert.ok(correctDive(p,{t:'pcorr',why:'blocked',ctx:-1,y:-145.7},p.wet,1));
  p.step(.5,-2);
  assert.ok(p.diving && p.surfacing && p.y>-145 && p.airLeft>0);
});

test('a trough passing over a level swimmer does not end the dive or ratchet the target up',()=>{
  const p=diver();p.speed=1.5;
  startDive(p,0);p.step(2);
  const y=p.y;
  // Horizontal swimming, just below the surface, no upward command.
  for(let j=0;j<5;j++){
    p.step(.35,0,y+.98-.06);
    assert.ok(p.diving);
    p.step(.5,0,.31);
    assert.ok(Math.abs(p.y-y)<.01 && p.diving);
  }
  p.step(1.2,1.5);
  assert.ok(!p.diving,'upward input still surfaces');
});

test('backwash reverses drift, with less drag below the surface and on feet', () => {
  let u=2;
  const terrain={sea:{coast:{flowAt:()=>({x:u,z:0})},u:{uWind:{value:{x:0,z:3}}}}};
  const move=(swim=true,dive=false,bed=-2)=>drift(terrain,0,0,{kind:'sea',level:0,bed},0,swim,dive);
  const q=move();
  assert.ok(q.x>.6 && q.x<1 && q.z>0);
  assert.ok(move(false).x<q.x && move(true,true).x<q.x);
  u=-2; assert.equal(move().x,-q.x);
  assert.equal(move(false,false,-.01).x,0);
});

test('wet beach apron, shared probe limits, local priority and no inland reclassification', () => {
  let level=.02, n=0;
  const app={terrain:{params:{seaLevel:0},ground:{height:()=>.08}}};
  const q=new SwimmerWater(app,null,()=>{n++;return level;});
  q.begin(.05,0);
  assert.equal(q.water('local',0,.08,0,null),null);
  level=.23; assert.equal(q.water('local',0,.08,0,null).surface,.23);
  const lake={kind:'lake',level:.1}; assert.equal(q.water(2,0,0,0,lake),lake);
  for(let i=0;i<50;i++) q.water(i,0,.08,0,null);
  assert.equal(n,10); assert.equal(q.water('local',0,.08,0,null).kind,'sea');
});

test('surface body drives surf, hand foam and bubbles; deep dive emits only submerged air', () => {
  const impulses=[],foam=[],air=[];
  const coast={addSwimmer:(...a)=>impulses.push(a)};
  const player={...diver(),active:true,ctx:-1,x:0,z:0,yaw:0,speed:1.4};
  const app={player,terrain:{sea:{coast},ground:{height:()=>-10},
    rivers:{interactions:{userData:{stroke:(...a)=>air.push(a)}}}}};
  const q=new SwimmerWater(app,()=>({marks:{splash:(...a)=>foam.push(a)},spray:{drop(){}}}));
  for(let i=0;i<15;i++) {player.z+=.07;q.begin(.05,i*.05);}
  assert.ok(impulses.length===15 && foam.length>=3 && air.length>=3);
  const n=foam.length;
  player.diving=true; player.y=-5;
  for(let i=15;i<40;i++) q.begin(.05,i*.05);
  assert.equal(impulses.length,15); assert.equal(foam.length,n);
  assert.ok(air.at(-1)[10]<-3);
});

test('agents follow sea troughs while remote players keep their transmitted position', () => {
  const impulses=[];
  const coast={addSwimmer:(...a)=>impulses.push(a),flowAt:()=>({x:.75,z:0})};
  const app={stage:{camera:{position:{x:0,z:0}}},terrain:{params:{seaLevel:0},sea:{coast},
    ground:{water:()=>({kind:'sea',level:0}),height:()=>-4}}};
  const q=new SwimmerWater(app,()=>({marks:{splash(){}},spray:{drop(){}}}),()=>-.32);
  const player={pid:23}, pos={x:1,y:-1.4,z:0,yaw:0};
  let agent;
  for(let i=0;i<12;i++) {
    q.begin(.05,i*.05);
    agent=q.agent(1,0,0,0,0,true);
    q.remote(player,pos,true,true,false);
    q.finish();
  }
  assert.ok(agent.swim && agent.x>.15 && agent.y < -1.22);
  assert.equal(pos.x,1); assert.equal(pos.y,-1.4);
  assert.equal(impulses.length,24);
});

function model(kind) {
  const asset = f => fs.readFileSync(new URL('../client/assets/chars/'+f,import.meta.url));
  const man=JSON.parse(asset(kind+'.json')), ext=JSON.parse(asset('extra-clips.json'));
  const bin=asset(kind+'.bin'), more=asset(kind+'.extra.bin'), a=man.anim;
  const data=new Uint16Array(a.frames*65*12 + more.length/2);
  data.set(new Uint16Array(bin.buffer,bin.byteOffset+a.data.off,a.frames*65*12));
  data.set(new Uint16Array(more.buffer,more.byteOffset,more.length/2),a.frames*65*12);
  const d={man,tex:{image:{data}},off:[],len:[],grips:ext.grips[kind]};
  for(const c of ext.clips) { d.off[T[c.name]]=a.frames+c.off; d.len[T[c.name]]=c.len; }
  return d;
}
for(const kind of ['f01','m15']) test(kind+' swim rig: ten motions, head-first dive, ascent, flat float and fallback',()=>{
  const d=model(kind), rig=poseRig(d);
  assert.ok(rig);
  for(const name of ['swim_idle','swim_float','swim','swim_sprint','swim_hover','swim_glide',
      'swim_under','swim_kick','swim_dive','swim_rise']) {
    const a=swimPose(rig,name,.13), b=swimPose(rig,name,.57);
    assert.ok(a.M.flat().every(Number.isFinite),name);
    assert.notDeepEqual(a.at(17),b.at(17),name);
    const dy=a.at(39)[1]-a.at(1)[1];
    if(name==='swim_dive') assert.ok(dy<-.3);
    if(name==='swim_rise') assert.ok(dy>.3);
    if(name==='swim_float') assert.ok(Math.abs(dy)<.21);
  }
  assert.equal(swimRow({count:96},d,'swim_float',.2),.2);
});

// A straight arm can still have 180 degrees of axial twist. Measure it
// after removing the swing, and check intermediate (non-baked) frames.
function armCheck(p,j) {
  const u=p.M[j], f=p.M[j+1], h=p.M[j+2];
  for (const m of [u,f,h]) {
    const det=dot(rotv(m,[0,0,1]),cross(rotv(m,[1,0,0]),rotv(m,[0,1,0])));
    assert.ok(Math.abs(1-det)<.001,'rigid axes even between keyframes');
  }
  const ref=sub(p.J[j+2],p.J[j+1]), n=nrm(cross(ref,[0,0,1]));
  const swing=aim(rotv(u,ref),rotv(f,ref),[0,0,0]);
  assert.ok(dot(rotv(swing,rotv(u,n)),rotv(f,n))>.45,'no elbow spin beyond 63 degrees');
  for (const k of [j+1,j+2]) assert.ok(len(sub(app(p.M[k-1],p.J[k]),p.at(k)))<.001);
}
for(const kind of ['f01','m15']) test(kind+' elbows keep their volume through rolls, recovery and transitions',()=>{
  const rig=poseRig(model(kind));
  let last=swimPose(rig,'swim_float',.71);
  for (const name of ['swim','swim_under','swim_dive','swim_hover','swim_rise','swim_kick','swim_idle','swim_float']) {
    const pose=swimPose(rig,name,.12);
    for (const j of [15,42]) armCheck(blendSwim(swimPose(rig,name,.12),last,.5),j);
    last=pose;
    for(let i=0;i<144;i++){
      const p=swimPose(rig,name,(i+.35)/144);
      for (const j of [15,42]) armCheck(p,j);
    }
  }
});

test('hand entries and kicks follow crossed stroke phases at phone frame rates',()=>{
  const strokes=[], crowns=[], w={kind:'sea',level:0,bed:-4};
  const player={active:true,ctx:-1,x:0,y:-1,z:0,yaw:0,swim:true,wet:w,speed:1.72};
  const app={player,stage:{q:{name:'low'}},terrain:{ground:{height:()=>-4},sea:{coast:{
    addSwimmer(){},flowAt:()=>({x:.4,z:0})}}}};
  const q=new SwimmerWater(app,()=>({marks:{splash:(x,y,z,m)=>strokes.push({x,lead:z-player.z,m})},
    spray:{drop(){},crown:(...a)=>crowns.push(a)}}));
  for(let i=0;i<=20;i++){player.swimPhase=i%20/20;player.z+=.08;q.begin(.05,i*.05);}
  const hands=strokes.filter(s=>s.lead>.4),heels=strokes.filter(s=>s.lead<-.6);
  assert.equal(hands.length,2);assert.ok(hands[0].x*hands[1].x<0);
  assert.equal(heels.length,6);assert.equal(crowns.length,2);
  for(const {m} of strokes) assert.ok(m.eddy.u>0 && m.eddy.vz<0 && m.r===0 && m.foam===0);
});
