// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import './helpers/client-paths.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DiveAim } from '../client/js/player/dive-aim.js';
import { TideFX } from '../client/js/render/tide-fx.js';

globalThis.window={devicePixelRatio:1,addEventListener(){}};
globalThis.document={addEventListener(){}};
const { CityCamera }=await import('../client/js/render/camera.js');

function mouseRig(){
  const win=new EventTarget(),doc=new EventTarget(),cam={enabled:true,locked:true};
  const hunt={app:{cam,stage:{renderer:{domElement:win}}},canAim:()=>true,hud:{hidden:false},
    line:{state:'idle',ready:0},time:1,player:{pose:{}},shots:0,action(k){if(k==='fire')this.shots++;}};
  const aim=new DiveAim(hunt,win,doc);
  const send=(type,button=2,buttons=2,pointerType='mouse')=>{
    win.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{button,buttons,pointerType}));
    aim.step(.3);
  };
  return {hunt,win,doc,cam,aim,send};
}
test('RMB is a hold, not a shot. The second mouse button can fire without a second pointerdown',()=>{
  const {cam,hunt,send}=mouseRig();
  send('pointerdown');assert.equal(cam.sight,1);assert.equal(hunt.shots,0);
  send('mousedown',0,3);assert.equal(hunt.shots,1);
  send('mouseup',0,2);assert.equal(cam.sight,1);
  send('mouseup',2,0);assert.equal(cam.sight,0);
  send('pointerdown',2,2,'touch');assert.equal(cam.sight,0);
  send('pointerdown',0,1);assert.equal(cam.sight,0);
  cam.lookPaused=()=>true;send('pointerdown');assert.equal(cam.sight,0);
});

test('aim cancels on focus loss, tow, leaving the water or loss of capture',()=>{
  for(const lose of [
    r=>r.send('blur'),r=>r.send('pointercancel'),r=>r.doc.dispatchEvent(new Event('visibilitychange')),
    r=>{r.cam.locked=false;r.doc.dispatchEvent(new Event('pointerlockchange'));},
    r=>{r.hunt.line.state='tow';},r=>{r.hunt.canAim=()=>false;},r=>{r.cam.pinOn=true;}
  ]){
    const r=mouseRig();
    r.send('pointerdown');assert.equal(r.cam.sight,1);
    lose(r);r.aim.step(.3);
    assert.equal(r.cam.sight,0);assert.equal(r.hunt.player.pose.sight,0);assert.ok(!r.aim.held);
  }
});

test('stow eases out of the scope before the receiver lifts, even with RMB held',()=>{
  const {hunt,cam,aim,send}=mouseRig();
  hunt.armed=true;
  hunt.canAim=()=>hunt.armed;
  hunt.player.pose.rack={ready:true};
  send('pointerdown');assert.equal(cam.sight,1);
  hunt.armed=false;aim.step(.05);
  assert.ok(cam.sight>0 && cam.sight<1 && !aim.held);
  assert.equal(hunt.player.pose.sight,cam.sight);
  aim.step(.15);assert.equal(cam.sight,0);
});

const V=THREE.Vector3;
function cameraRig(){
  const eye=new V(.05,-5,-.6);
  const camera=new THREE.PerspectiveCamera(52,16/9,.08,200);
  const cam=new CityCamera(camera,{clientWidth:1280,clientHeight:720,addEventListener(){}});
  Object.assign(cam,{look:true,swimView:true,pitch:0,yaw:0,dist:4,goalDist:4,fpEye:()=>eye});
  cam.target.set(.56,-4.75,0);
  return {eye,camera,cam};
}

test('hands and knives use a modest hold zoom and left click still attacks in both views',()=>{
  for(const fp of [false,true]){
    const r=mouseRig(), {camera,cam}=cameraRig();
    r.hunt.canAim=()=>false;r.hunt.canZoom=()=>true;
    cam.setFP(fp,true);cam.apply();
    const before=camera.position.clone(),dist=cam.goalDist;
    r.send('pointerdown');cam.handZoom=r.cam.handZoom;cam.apply();
    assert.equal(camera.zoom,1.15);assert.equal(cam.sight,0);
    assert.ok(camera.position.distanceTo(before)<1e-6 && cam.fp===fp);
    r.send('mousedown',0,3);assert.equal(r.hunt.shots,1);
    r.send('mouseup',2,0);cam.handZoom=r.cam.handZoom;cam.apply();
    assert.equal(camera.zoom,1);assert.equal(cam.goalDist,dist);
    r.hunt.selector={open:true};r.send('pointerdown');assert.equal(r.cam.handZoom,0);
    r.hunt.selector.open=false;r.send('pointerdown');r.hunt.canZoom=()=>false;r.aim.step(.01);
    assert.equal(r.cam.handZoom,0);
  }
});
test('shoulder aim stays in third person, preserves the centre ray at depth and respects clearance',()=>{
  const {camera,cam}=cameraRig();
  camera.zoom=1.05;cam.apply();
  const old=camera.position.clone(),subject=cam.target.clone().add(new V(0,0,-10));
  cam.sightRange=10;cam.sight=1;
  cam.apply();
  assert.ok(!cam.fp && !cam.fpK && camera.position.x>old.x && camera.position.y>old.y);
  assert.ok(camera.position.z<old.z && camera.position.z>2);
  assert.ok(camera.zoom>1.05 && camera.zoom<1.3);
  let cap;
  cam.distCap=(x,y,z)=>{cap=new V(x,y,z);return .8;};
  cam.apply();
  assert.ok(camera.position.distanceTo(cam.target.clone().addScaledVector(cap,.8))<1e-7);
  const p=subject.project(camera);assert.ok(Math.hypot(p.x,p.y)<1e-6);
  cam.distCap=null;cam.sight=0;cam.apply();
  assert.equal(camera.zoom,1.05);assert.equal(cam.goalDist,4);assert.ok(old.distanceTo(camera.position)<1e-7);
});

test('in first person the physical window is clear, the reticle stays centred and zoom never accumulates',t=>{
  const {cam,camera,eye}=cameraRig(),dir=new V();
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const actor={local:true,pose:{sight:1},line:{state:'idle',ready:0},dir};
  const game={stage:{camera},cam};
  cam.setFP(true,true);cam.sight=1;
  for(const pitch of [-1.2,-.3,0,.6,1.27]){
    cam.pitch=pitch;cam.yaw=3*pitch;cam.apply();
    assert.equal(camera.zoom,1.99);assert.ok(camera.position.distanceTo(eye)<1e-6);
    camera.getWorldDirection(dir);
    fx.draw(game,actor,true,5+pitch,1/30);fx.root.updateMatrixWorld();
    const p=fx.lens.getWorldPosition(new V()).project(camera);
    assert.ok(Math.hypot(p.x,p.y)<1e-6 && p.z>0 && p.z<1);
    const ray=new THREE.Raycaster(camera.position,dir);
    assert.ok(ray.intersectObject(fx.lens,false).length);
    assert.equal(ray.intersectObject(fx.shell,false).length,0);
    assert.ok(fx.out.distanceTo(fx.shell.localToWorld(new V(0,.015,.641)))<1e-6);
  }
  cam.swimFocus={lock:false};cam.apply();assert.equal(camera.zoom,1);
  cam.swimFocus=null;cam.sight=0;cam.apply();
  assert.ok(cam.fp);assert.equal(camera.zoom,1);
});
