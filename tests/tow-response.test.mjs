// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { brace, towOrbit } from '../client/js/player/tow-response.js';
import { TideLine, contact } from '../client/js/player/tide-line.js';

globalThis.window={devicePixelRatio:1,addEventListener(){}};
globalThis.document={addEventListener(){}};
const { CityCamera }=await import('../client/js/render/camera.js');
const V=THREE.Vector3;
function fight(){
  const line=new TideLine();
  const f={species:'blacktip',span:2.5,x:0,y:-6,z:-7,pitch:.28,yaw:-.56,tide:line};
  Object.assign(line,{state:'tow',f,u:.87,strain:.8});
  return {yaw:Math.PI,body:new V(0,-6,0),line,pose:{}};
}

for(const [w,h,hz] of [[1280,720,60],[430,820,30],[860,426,15]]){
  test('Both views follow the actual line contact around the swimmer, '+w+'x'+h+' at '+hz+' Hz',()=>{
    const d=fight(),{line:{f,u}}=d,dt=1/hz;
    const camera=new THREE.PerspectiveCamera(55,w/h,.08,100);
    const c=new CityCamera(camera,{clientWidth:w,clientHeight:h,addEventListener(){}});
    Object.assign(c,{look:true,swimView:true,yaw:0,goalYaw:0,pitch:0,goalPitch:0,minPitch:-1.3,
      maxPitch:1.35,dist:3.6,goalDist:3.6,fpEye:()=>new V(.13,-5.87,-.42)});
    c.target.copy(d.body);
    c.distCap=()=>d.line.age>3?1.7:3.6;
    let r;
    c.follow=()=>{
      towOrbit(c,r);
      return {x:Math.cos(c.goalYaw)*.91,y:-5.53,z:-Math.sin(c.goalYaw)*.91,focus:r};
    };
    let peak=0;
    for(let i=0;i<=5*hz;i++){
      const t=d.line.age=i*dt,angle=t*1.43;
      f.x=-7*Math.sin(angle);f.z=-7*Math.cos(angle);f.y=-6+5*Math.sin(t*1.57);
      f.yaw=angle+.6;f.pitch=Math.sin(angle)*.66;
      const last=d.yaw;
      r=brace(d,d,d.body,dt,true);
      assert.ok(Math.abs(last-d.yaw)<=5.8*dt+1e-8);
      assert.deepEqual(r.end,contact(f,u));
      if(i===hz||i===3*hz)c.setFP(!c.fp);
      c.goalYaw+=.89;c.goalPitch-=.48; // user input must not wind up behind the lock
      const next=c.nextFP(dt);
      c.update(dt);
      assert.equal(c.fpK,next);
      camera.updateMatrixWorld();
      const ndc=new V().copy(contact(f,u)).project(camera);
      if(t>.27){
        peak=Math.max(peak,Math.abs(ndc.x),Math.abs(ndc.y));
        assert.ok(ndc.z<1 && ndc.z>0);
      }
    }
    assert.ok(peak<1e-5,'projection error '+peak);
    const last=c.yaw;
    d.line.cut(5);r=brace(d,d,d.body,dt,true);
    c.goalYaw=last-.7;c.update(dt);
    assert.equal(c.swimFocus,null);
    assert.ok(c.yaw<last);
    for(let n=0;n<2*hz;n++)c.update(dt);
    assert.equal(c.swimBias,null);
    assert.ok(Math.abs(c.yaw-last+.7)<.0001);
  });
}

test('a late terrain lift, fast crossing or second diver cannot steal or displace the hooked target',()=>{
  const camera=new THREE.PerspectiveCamera(59,1.6,.08,100);
  const c=new CityCamera(camera,{clientWidth:1200,clientHeight:750,addEventListener(){}});
  const focus={lock:true,weight:1};
  c.swimView=true;c.swimFocus=focus;
  camera.position.set(-2,-4,0);
  for(const end of [new V(-5,-6,-5), new V(-2,3,.01), new V(-1,-4,6)]){
    camera.position.y+=.28;
    const last=camera.quaternion.clone();
    c.finishTow({...focus},end);
    assert.ok(last.equals(camera.quaternion));
    c.finishTow(focus,end);
    const p=end.clone().project(camera);
    assert.ok(Math.hypot(p.x,p.y)<1e-7 && p.z<1);
  }
  const last=camera.quaternion.clone();focus.lock=false;
  c.finishTow(focus,new V(9,-2,-8));
  assert.ok(last.equals(camera.quaternion));
});

test('Short arc across the seam, steady at a pole, no influence on a pinned camera',()=>{
  const d=fight(),f=d.line.f;
  d.line.u=0;d.yaw=Math.PI-.03;f.x=-.21;
  const cam={swimView:true,pinOn:true,goalYaw:.5,goalPitch:1};
  const r=brace(d,d,d.body,.05,true);
  assert.ok(d.yaw>Math.PI-.03 && d.yaw<Math.PI+.03);
  const last=r.yaw;
  for(let i=0;i<50;i++){
    Object.assign(f,{x:i%2?.03:-.03,y:3,z:0});
    brace(d,d,d.body,.02,true);towOrbit(cam,r);
    assert.equal(r.yaw,last);
    assert.ok(Number.isFinite(r.tilt));
  }
  assert.equal(cam.goalYaw,.5);assert.equal(cam.goalPitch,1);
});

test('Force responds to the fish; loss frees controls before the arm pose fades',()=>{
  const d=fight(),{f}=d.line;
  let r;
  for(let i=0;i<35;i++){
    d.line.age+=.03;r=brace(d,d,d.body,.03,true);
  }
  assert.ok(r.power>.79);
  f.z-=.32;
  const before=r.rush;
  brace(d,d,d.body,.03,true);
  assert.ok(r.rush>before);
  f.tide=null;
  assert.equal(brace(d,d,d.body,.03,true),null);
  assert.ok(!r.lock && r.weight>0 && r.weight<1);
  for(let i=0;i<10;i++)brace(d,d,d.body,.03,true);
  assert.equal(d.pose.tow,null);
  f.tide=d.line;brace(d,d,d.body,.1,true);
  brace(d,d,d.body,0,false);
  assert.equal(d.pose.tow,null);
  d.line.cut(3);assert.equal(d.line.strain,undefined);
});

test('No auto-framing for a miss, small catch, retrieval or idle line',()=>{
  const d=fight();
  for(const state of ['cast','miss','struggle','retrieve','idle']){
    d.line.state=state;
    assert.equal(brace(d,d,d.body,.08,true),null);
    assert.equal(d.yaw,Math.PI);assert.equal(d.pose.tow,undefined);
  }
});
