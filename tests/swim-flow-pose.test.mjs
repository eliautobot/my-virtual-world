// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Group, Matrix4 } from 'three';
import { DiveSuits, hiddenChest } from '../client/js/render/char-dive.js';
import { app, sub, cross, rotv, len, dot, nrm, aim, mul } from '../shared/motion-math.js';
import { rackMotion, stepRack } from '../client/js/render/tide-handoff.js';
import { rackPoints, swimPose, swimRow, blendSwim } from '../client/js/render/swim-poses.js';
import { poseRig } from '../client/js/render/cabin-pose.js';
import { T } from '../client/js/render/charClips.js';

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

const Z=[0,0,1];
const span=(frames,f)=>Math.max(...frames.map(f))-Math.min(...frames.map(f));
const avg=(frames,f)=>frames.reduce((sum,p)=>sum+f(p),0)/frames.length;
const line=(p,j)=>nrm(sub(p.at(j+1),p.at(j)));

function elbow(p,j) {
  const ref=sub(p.J[j+2],p.J[j+1]), n=nrm(cross(ref,Z));
  const u=p.M[j], f=p.M[j+1], swing=aim(rotv(u,ref),rotv(f,ref),[0,0,0]);
  assert.ok(dot(rotv(swing,rotv(u,n)),rotv(f,n))>.45,'elbow spin');
  assert.ok(dot(line(p,j),line(p,j+1))>-.79,'elbow flexion');
  for(const h of [j+1,j+2]) assert.ok(len(sub(app(p.M[h-1],p.J[h]),p.at(h)))<.001);
}

// Both baked bind stances; sample between authored frames as on mobile.
for (const kind of ['f01','m15']) {
  const rig=poseRig(model(kind));
  const cycle=(name,motion)=>Array.from({length:48},(_,i)=>swimPose(rig,name,(i+.37)/48,motion));

  test(kind+' swims into the turn, sculls sideways and pushes water forward in reverse',()=>{
    const right=cycle('swim_kick',{drive:.75,turn:1}), left=cycle('swim_kick',{drive:.75,turn:-1});
    const bank=p=>p.at(15)[1]-p.at(42)[1], look=p=>rotv(p.M[39],Z)[0];
    assert.ok(avg(right,bank)>.04 && avg(left,bank)<-.04);
    assert.ok(avg(right,look)<-.05 && avg(left,look)>.05);
    const port=cycle('swim_under',{side:-1}), starboard=cycle('swim_under',{side:1});
    const wrists=p=>(p.at(17)[0]+p.at(44)[0])*.5;
    assert.ok(avg(port,wrists)-avg(starboard,wrists)>.08);
    const reverse=cycle('swim_kick',{back:1}), forward=cycle('swim_kick',{drive:1});
    const face=p=>rotv(mul(p.M[44],rig.d.grips.R),Z)[2];
    assert.ok(avg(reverse,face)-avg(forward,face)>.23);
    assert.ok(avg(forward,p=>p.at(44)[2])-avg(reverse,p=>p.at(44)[2])>.045);
  });

  test(kind+' flutter drives from the hips, coasts, brakes and alternates reaching up',()=>{
    const fast=cycle('swim_kick',{drive:1}), slow=cycle('swim_kick',{drive:0});
    const glide=cycle('swim_glide',{drive:0}), hover=cycle('swim_hover',{drive:0});
    const amplitude=frames=>span(frames,p=>p.at(3)[1]-p.at(8)[1]);
    assert.ok(amplitude(fast)>amplitude(slow)*1.3 && amplitude(slow)>amplitude(glide)*2);
    for (const p of [...fast,...slow,...glide,...hover]) for (const k of [1,6]) {
      assert.ok(dot(cross(line(p,k),line(p,k+1)),rotv(p.M[0],[1,0,0]))>0,'no backward knee');
    }
    assert.ok(span(hover,p=>p.at(17)[0])>.1);
    const climb=cycle('swim_rise',{drive:1,lift:1,tilt:-1});
    const dive=cycle('swim_dive',{drive:1,lift:-1,tilt:1});
    const reach=p=>p.at(17)[1]-p.at(44)[1];
    assert.ok(span(climb,reach)>2*span(dive,reach));
    assert.ok(climb.every(p=>p.at(39)[1]>p.at(1)[1]+.3));
    assert.ok(dive.every(p=>p.at(39)[1]<p.at(1)[1]-.3));
  });

  test(kind+' full stroke loops and fades keep elbows attached and clear of the face',()=>{
    let last;
    const controls={drive:1,side:1,turn:1,lift:-1,tilt:.66,back:1};
    for(const name of ['swim_idle','swim_float','swim','swim_sprint','swim_hover','swim_glide',
        'swim_under','swim_kick','swim_dive','swim_rise']) {
      const poses=cycle(name,controls);
      if (last) poses.push(blendSwim(swimPose(rig,name,.2,controls),last,.47));
      last=poses[0];
      for (const [i,p] of poses.entries()) {
        for(const m of p.M) assert.ok(m.every(Number.isFinite));
        for(const j of [15,42]) {
          elbow(p,j);
          if (i===48) continue;
          assert.ok(len(sub(p.at(39),p.at(j+1)))>.12,'elbow clears head');
          for (const k of [j,j+1,j+2]) {
            assert.ok(dot(rotv(p.M[k],Z),rotv(poses[(i+1)%48].M[k],Z))>.78,'no sleeve flips');
          }
        }
      }
    }
  });

  test(kind+' moving suit follows the same chest anchor with and without first-person skin',()=>{
    const suits=new DiveSuits(new Group()), hidden=new Matrix4();
    const female=kind==='f01';
    const opts={model:rig.d,kit:female?'scout':'deep',female,size:[1.04,.93],x:3,y:-7,z:1,yaw:.28,
      name:'swim_dive',phase:.62,previous:'swim_hover',prevPhase:.11,weight:.25,
      pitch:{tilt:1.2,drive:.9,turn:.67,side:-.4,lift:-.85}};
    assert.ok(suits.push(opts));
    assert.ok(hiddenChest(opts,hidden));
    const mesh=suits.pool[0].mesh, bones=mesh.skeleton.bones;
    assert.ok(hidden.elements.every((v,i)=>Math.abs(v-bones[13].matrixWorld.elements[i])<1e-6));
    mesh.geometry.dispose();
    mesh.material.dispose();
  });

  test(kind+' free skin writes the moving pose and blended palm to one instance row',()=>{
    const flow={tilt:.65,drive:.82,turn:-.4,side:.25};
    const expected=blendSwim(swimPose(rig,'swim_rise',.18,flow),swimPose(rig,'swim_hover',.31,flow),.3);
    const rows={count:0,uniform:{}}, hands={};
    assert.equal(swimRow(rows,rig.d,'swim_rise',.18,flow,'swim_hover',.31,.3,hands),-1);
    assert.equal(rows.count,1);
    assert.deepEqual(hands.R,app(mul(expected.M[44],rig.d.grips.R),[0,0,0]));
    const buf=rows.uniform.value.image.data;
    for(const j of [13,39,44]) assert.deepEqual(buf.subarray(j*12,j*12+12),Float32Array.from(expected.M[j]));
    rows.uniform.value.dispose();
  });
}

test('shoulder trip is reversible, cannot skip the transfer, and finishes a partial load before stowing',()=>{
  for(const fps of [15,30,60,120]){
    const dt=1/fps;
    let r=stepRack(null,false,dt);
    assert.equal(r.draw,0);
    for(let i=0;i<fps*.55;i++)r=stepRack(r,true,dt);
    assert.ok(r.grip===1 && r.draw<1 && r.load===0 && !r.ready);
    const at=r.draw;
    r=stepRack(r,false,dt);
    assert.ok(r.draw<at && r.grip===1 && r.load===0);
    for(let i=0;i<fps*.81;i++)r=stepRack(r,true,dt);
    assert.ok(r.draw===1 && r.load>0 && r.load<1 && !r.ready);
    const part=r.load;
    r=stepRack(r,false,dt);
    assert.ok(r.load>part && r.draw===1);
    for(let i=0;i<fps;i++)r=stepRack(r,true,dt);
    assert.ok(r.ready);
    for(let i=0;i<fps;i++){
      r=stepRack(r,false,dt);
      assert.equal(r.ready,false);
      assert.equal(r.load,r.draw ? 1 : 0);
    }
    assert.equal(r.draw,0);
    for(let i=1;i<=fps*2;i++){
      r=stepRack(r,true,dt);
      if(i/fps<1.88)assert.equal(r.ready,false);
    }
    assert.equal(r.ready,true);
  }
});

test('all swimmer rigs: two independent side pulls, fixed firing wrist and reachable back latch',()=>{
  const kinds=fs.readdirSync(new URL('../client/assets/chars/',import.meta.url))
    .filter(n=>n.endsWith('.extra.bin')).map(n=>n.split('.')[0]);
  assert.ok(kinds.length);
  for(const kind of kinds){
    const rig=poseRig(model(kind));
    for(const side of [-1,1]){
      const fins={side,drive:1,tilt:.1};
      const grips=p=>[app(mul(p.M[17],rig.d.grips.L),[0,.028,.014]),
        app(mul(p.M[44],rig.d.grips.R),[0,0,0])];
      for(const armed of [false,true]){
        const input=armed?{fins,rack:rackMotion(1,1),reload:1,tilt:.1,paddle:1}:fins;
        const cycle=Array.from({length:20},(_,i)=>grips(swimPose(rig,'swim_kick',i/20,input)));
        assert.ok(cycle.every(([L,R])=>len(sub(L,R))>.12),kind+' wrist clearance');
        assert.ok(span(cycle,q=>q[0][0])>.39,kind+' left hand pushes water');
        const travel=span(cycle,q=>q[1][0]);
        assert.ok(armed ? travel<.025 : travel>.39,kind+' right hand');
      }
      let last;
      for(let i=0;i<=30;i++){
        const rack=rackMotion(i/30,0);
        const p=swimPose(rig,'swim_kick',i/30,{fins,rack,reload:0,paddle:0,tilt:.1});
        const R=grips(p)[1];
        if(i===9)assert.ok(len(sub(R,rackPoints(p).B))<1e-5,kind+' socket');
        if(last)assert.ok(len(sub(last,R))<.165,kind+' no draw teleport');
        last=R;
      }
    }
  }
});
