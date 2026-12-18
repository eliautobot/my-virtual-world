// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Group, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { CloseFX } from '../client/js/render/close-fx.js';
import { DiveSuits } from '../client/js/render/char-dive.js';
import { poseRig } from '../client/js/render/cabin-pose.js';
import { T } from '../client/js/render/charClips.js';
import { swimPose, swimRow } from '../client/js/render/swim-poses.js';
import { add, scale, sub, len, dot, rotv } from '../shared/motion-math.js';

function pitch(mode,action='idle',u=0,age=.17){
  const defense={mode,kind:mode==='bump'?'tail':mode,weight:1,age,phase:.22,escape:.4};
  return {fins:{drive:.84,tilt:.63,side:-.52},tilt:.63,
    melee:{action,weapon:action==='punch'?'fists':'reefknife',ready:1,u,side:'R',defense}};
}

test('mask: the jaw stays on the watch sleeve through right counters, not after a camera or hold change',t=>{
  const camera=new PerspectiveCamera(65,16/9,.06,100), app={stage:{camera}};
  camera.position.set(16,-8,29);
  camera.rotation.set(-1.45,.7,.18,'YXZ');
  camera.updateMatrixWorld();
  const fx=new CloseFX(new Group()), out=new Vector3();
  const draw=(pose,fp=true)=>fx.draw(app,{index:17,pose,phase:.34},fp,1,.016);
  t.after(()=>fx.dispose());
  assert.equal(fx.guardPoint(out),null);
  for(const aspect of [16/9,.52]){
    camera.aspect=aspect;camera.fov=aspect<1?80:65;camera.updateProjectionMatrix();
    draw(pitch('bite'));
    const fixed=fx.guardPoint(new Vector3()), screen=fixed.clone().project(camera);
    assert.ok(screen.x<-.1 && screen.x>-.78 && Math.abs(screen.y)<.3);
    const watch=fx.view.getObjectByName('pelagic-cuff');
    const local=watch.worldToLocal(fixed.clone());
    assert.ok(Math.hypot(local.x,local.y)<1e-6 && local.z<-.10 && local.z>-.19);
    for(const action of ['punch','stab']){
      draw(pitch('bite',action));
      const initial=fx.right.position.clone();
      draw(pitch('bite',action,.4));
      assert.equal(fx.guardPoint(out),out);
      assert.ok(out.distanceTo(fixed)<1e-6 && initial.z-fx.right.position.z>.2);
      draw(pitch('wrap',action,.4));
      assert.equal(fx.guardPoint(out),null);
      const end=fx.knife?fx.knife.localToWorld(new Vector3(0,.222,-.005)):fx.right.getWorldPosition(out);
      assert.ok(end.project(camera).y<-.33,'waist strike below the sight');
    }
  }
  draw(pitch('bite'));draw(pitch('bite'),false);
  assert.equal(fx.guardPoint(out),null);
  draw(pitch('bite'));draw({});
  assert.equal(fx.guardPoint(out),null);
  draw(pitch('bump'));
  const recoil=fx.right.position.clone();
  const recovery=pitch('bump');recovery.melee.defense.phase=1;
  draw(recovery);
  assert.ok(recoil.z-fx.right.position.z>.08);
});

function model(kind){
  const asset=f=>fs.readFileSync(new URL('../client/assets/chars/'+f,import.meta.url));
  const man=JSON.parse(asset(kind+'.json')), extra=JSON.parse(asset('extra-clips.json'));
  const base=asset(kind+'.bin'), clips=asset(kind+'.extra.bin'), a=man.anim;
  const data=new Uint16Array(a.frames*65*12+clips.length/2);
  data.set(new Uint16Array(base.buffer,base.byteOffset+a.data.off,a.frames*65*12));
  data.set(new Uint16Array(clips.buffer,clips.byteOffset,clips.length/2),a.frames*65*12);
  const d={man,tex:{image:{data}},off:[],len:[],grips:extra.grips[kind]};
  for(const c of extra.clips){d.off[T[c.name]]=a.frames+c.off;d.len[T[c.name]]=c.len;}
  return d;
}
const middle=(p,a,b)=>scale(add(p.at(a),p.at(b)),.5);
const rigs=['m15','f01'].map(kind=>poseRig(model(kind)));

test('guard arcs up before contact; hands give first, then the body recoils',t=>{
  const camera=new PerspectiveCamera(65,16/9,.06,100);
  const fx=new CloseFX(new Group()), out=new Vector3();
  t.after(()=>fx.dispose());
  const state=pitch('bite'),d=state.melee.defense;
  const frames=[];
  for(let i=-20;i<=16;i++){
    d.age=i*.016;d.weight=Math.min(1,(i+20)/20);d.phase=0;
    fx.draw({stage:{camera}},{pose:state,phase:.37},true,1,.016);
    const p=swimPose(rigs[0],'swim_hover',.37,state);
    assert.equal(p.melee.guard,i>-20);
    assert.equal(fx.guardPoint(out),i>-20?out:null);
    const frame={L:fx.left.position.clone(),R:fx.right.position.clone(),sleeve:middle(p,16,17)};
    const prev=frames.at(-1);
    if(prev){
      assert.ok(frame.L.distanceTo(prev.L)<.04);
      assert.ok(len(sub(frame.sleeve,prev.sleeve))<.035);
    }
    frames.push(frame);
  }
  const ready=frames[20],give=frames[26],recoil=frames[30];
  assert.ok(ready.L.y-frames[0].L.y>.18);
  assert.ok(give.L.z-ready.L.z>.06 && recoil.L.z<give.L.z);
  assert.ok(recoil.R.z-give.R.z>.02 && recoil.R.z-ready.R.z>.04);
});

test('breaking a hold drops jaw targeting immediately but lets the counter finish in both views',t=>{
  const camera=new PerspectiveCamera(80,.52,.06,100),fx=new CloseFX(new Group());
  t.after(()=>fx.dispose());
  for(const mode of ['bite','wrap']){
    const state=pitch(mode,'stab',.4,.63),m=state.melee;
    const draw=()=>{
      fx.draw({stage:{camera}},{pose:state,phase:.37},true,1,.016);
      return swimPose(rigs[1],'swim_hover',.37,state);
    };
    let prev=draw(),hand=fx.left.position.clone();
    m.defense=null;
    for(let i=1;i<=23;i++){
      m.u=Math.min(1,.4+i/29);
      const p=draw();
      assert.equal(fx.guardPoint(new Vector3()),null);
      assert.equal(p.melee.guard,false);
      assert.ok(fx.left.position.distanceTo(hand)<.05);
      for(const j of [17,44])assert.ok(len(sub(p.at(j),prev.at(j)))<.075);
      prev=p;hand.copy(fx.left.position);
    }
    const free={...state,melee:{...m}};
    assert.deepEqual(prev.M,swimPose(rigs[1],'swim_hover',.37,free).M);
  }
});

test('the chambered blade stays in the mask through recoil and repeated pulls',t=>{
  const fx=new CloseFX(new Group());
  t.after(()=>fx.dispose());
  for(const aspect of [.52,16/9])for(const mode of ['bite','wrap']){
    const camera=new PerspectiveCamera(aspect<1?80:65,aspect,.06,100);
    const state=pitch(mode);
    state.melee.weapon='tideknife';
    for(let i=0;i<=150;i++){
      const age=state.melee.defense.age=i/60;
      fx.draw({stage:{camera}},{pose:state,phase:age%1},true,age,1/60);
      const tip=fx.knife.localToWorld(new Vector3(0,.242,-.015)).project(camera);
      assert.ok(Math.abs(tip.x)<1 && Math.abs(tip.y)<1);
    }
  }
});

test('both rigs brace, strike independently, kick when held and recoil when hit',()=>{
  for(const rig of rigs)for(const name of ['swim_idle','swim_dive','swim_hover']){
    const pose=(...args)=>swimPose(rig,name,.37,pitch(...args));
    for(const action of ['punch','stab']){
      const rest=pose('bite',action),hit=pose('bite',action,.4);
      assert.ok(len(sub(middle(hit,16,17),middle(rest,16,17)))<.055);
      assert.ok(len(sub(hit.at(44),rest.at(44)))>.22);
      const up=name==='swim_idle'?[0,1,0]:[0,Math.cos(.63),Math.sin(.63)];
      assert.ok(dot(sub(hit.at(17),hit.at(16)),up)>.04);
      const cut=pose('wrap',action,.4), hip=middle(cut,1,6);
      assert.ok(len(sub(cut.at(44),hip))<.41);
      assert.ok(len(sub(cut.at(44),pose('wrap',action,0).at(44)))>.14);
      assert.ok(len(sub(cut.at(3),pose('wrap',action,.4,.38).at(3)))>.09);
    }
    const free=pitch('bump');delete free.melee.defense;
    assert.ok(len(sub(pose('bump').at(39),swimPose(rig,name,.37,free).at(39)))>.09);
    let prev;
    for(let i=0;i<=24;i++){
      const state=pitch('wrap');state.melee.defense.weight=i/24;
      const p=swimPose(rig,name,.37,state);
      if(prev)for(const j of [16,43]){
        assert.ok(dot(rotv(prev.M[j],[0,0,1]),rotv(p.M[j],[0,0,1]))>.8,'smooth sleeve turn');
      }
      prev=p;
    }
  }
});

test('Guard is the final blended left forearm midpoint for suits and bare rows, per diver',t=>{
  const suits=new DiveSuits(new Group()), matrix=new Matrix4(), rows={count:0,uniform:{}};
  t.after(()=>{
    for(const geometry of suits.patterns.values())geometry.dispose();
    suits.material.dispose();rows.uniform.value?.dispose();
  });
  for(const [app,rig] of rigs.entries()){
    const opts={model:rig.d,app,kit:'deep',female:!!app,size:[1.1,.81],x:app*4,y:-3,z:7,yaw:1.24,
      name:'swim_kick',phase:.21,previous:'swim_hover',prevPhase:.66,weight:.35,pitch:pitch('bite','stab',.4)};
    assert.ok(suits.push(opts));
    const hands={};
    swimRow(rows,rig.d,opts.name,opts.phase,opts.pitch,opts.previous,opts.prevPhase,opts.weight,hands);
    const mesh=suits.pool[app].mesh;
    const exposed=new Vector3(0,-.375,0).applyMatrix4(mesh.skeleton.bones[16].matrixWorld);
    assert.ok(suits.meleeMount(app,'Guard',matrix));
    assert.ok(exposed.distanceTo(new Vector3().setFromMatrixPosition(matrix))<1e-6);
    assert.ok(exposed.distanceTo(new Vector3(...hands.mountGuard.base).applyMatrix4(mesh.matrixWorld))<1e-6);
    assert.ok(Math.abs(matrix.determinant()-1)<1e-6);
  }
  suits.begin();
  assert.equal(suits.meleeMount(1,'Guard',matrix),false);
  assert.ok(suits.push({model:rigs[0].d,app:0,kit:'deep',size:[1,1],x:0,y:0,z:0,yaw:0,
    name:'swim_idle',phase:.21,pitch:pitch('wrap')}));
  assert.equal(suits.meleeMount(0,'Guard',matrix),false);
});
