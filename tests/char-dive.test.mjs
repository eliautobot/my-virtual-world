// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { brace } from '../client/js/player/tow-response.js';
import { rackMotion } from '../client/js/render/tide-handoff.js';
import { TideFX } from '../client/js/render/tide-fx.js';
import { fingers, gloveJoints, bendGlove } from '../client/js/render/dive-glove.js';
import { diveSkin } from '../client/js/render/char-dive-skin.js';
import { poseRig } from '../client/js/render/cabin-pose.js';
import { T } from '../client/js/render/charClips.js';
import { swimPose, blendSwim } from '../client/js/render/swim-poses.js';
import { app } from '../shared/motion-math.js';

// Import the production renderer without a server or a VM copy of its methods.
const hook = registerHooks({resolve(spec, context, next) {
  const path = spec.startsWith('/assets/') ? '../client'+spec : spec.startsWith('/shared/') ? '..'+spec : null;
  return next(path ? new URL(path,import.meta.url).href : spec,context);
}});
const { Characters, kindIndex, bodyToWorld } = await import('../client/js/render/characters.js');
const { CLIP } = await import('../client/js/render/anim.js');
const { DiveLamp } = await import('../client/js/render/dive-lamp.js');
const { marine } = await import('../client/js/render/reef-light.js');
hook.deregister();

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

test('both suit cuts: one indexed skin, normalized joints, solid fins, independent pressure cylinders', () => {
  for (const kit of ['scout','deep']) for (const female of [false,true]) {
    const g=diveSkin(kit,female);
    const {position,skinIndex,skinWeight}=g.attributes;
    assert.ok(g.index.array instanceof Uint16Array && g.index.count<20000*3);
    assert.equal(g.groups.length,0);
    for (const a of Object.values(g.attributes)) {
      assert.equal(a.count,position.count);
      assert.ok(a.array.every(Number.isFinite));
    }
    const bones=new Set(), tanks=new Set();
    let reach=0;
    for (let i=0;i<position.count;i++) {
      assert.ok(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)-1)<1e-6);
      const j=skinIndex.getX(i),x=position.getX(i),y=position.getY(i),z=position.getZ(i);
      if (skinWeight.getX(i)>0) bones.add(j);
      if (skinWeight.getY(i)>0) bones.add(skinIndex.getY(i));
      if (j===3 || j===8) reach=Math.max(reach,-y);
      // Rear face of each tank, away from straps and manifold.
      if (j===13 && z<-.298 && y>.37 && y<.41) tanks.add(Math.round(x/.13));
    }
    for (const j of [0,1,2,3,4,6,7,8,9,13,14,15,16,17,38,39,41,42,43,44]) assert.ok(bones.has(j));
    assert.equal(tanks.size,kit==='deep' ? 2 : 1);
    assert.ok(Math.abs(reach-(kit==='deep' ? .605 : .505))<.001);
  }
});

function fixture(t, first='f01', second='m15') {
  t.mock.method(Characters.prototype,'loadRig',()=>{}); // no fetch
  const c=new Characters({crowd:false,warmAll:false,capacity:128});
  for (const [id,kind] of [[1,first],[2,second]]) {
    const k=kindIndex(kind);
    c.kindOf[id]=k;
    c.kinds[k]={d:model(kind),lods:[]};
    c.appData[32*id+3]=110+id*20;
    c.appData[32*id+27]=80+id*36;
  }
  return c;
}
const push = (c,id,kit,name='swim_kick',phase=.17,fade=.41,ghost=false) =>
  c.push(id-1,18,-32,6,.84,CLIP[name],phase,CLIP.swim_hover,.62,fade,id,0,2,0,ghost,0,.38,kit);

test('right chest clip follows joint 13 through swim blends with or without the first-person skin',t=>{
  const c=fixture(t);
  const hidden=new THREE.Matrix4(),shown=new THREE.Matrix4();
  for(const [id,kit,offset] of [[1,'scout',-.089],[2,'deep',-.101]]){
    for(const name of ['swim_hover','swim_kick','swim_dive','swim_rise','swim_glide']){
      c.begin();
      const e={app:id,diveKit:kit,x:18,y:-32,z:6,yaw:.84,clip:CLIP[name],
        ph:.17,pclip:CLIP.swim_hover,pph:.62,w:.41,swimTilt:.38};
      assert.equal(c.diveChest(e,hidden),offset);
      push(c,id,kit,name);
      assert.equal(c.diveChest(e,shown),offset);
      assert.ok(shown.equals(c.suits.pool[0].mesh.skeleton.bones[13].matrixWorld));
      assert.ok(shown.elements.every((v,i)=>Math.abs(v-hidden.elements[i])<1e-6));
      assert.equal(c.diveChest({...e,diveKit:'free'},shown),null);
      c.end();
    }
  }
});

test('player and companion waists use their own blended lumbar or tank frame, not aim or a previous slot',t=>{
  const c=fixture(t),v=()=>new THREE.Vector3();
  for(const kit of ['deep','scout']){
    c.begin();
    const diver=kit==='deep'?1:2,free=3-diver;
    push(c,diver,kit,'swim_dive');
    push(c,free,'free','swim_rise');
    const belt=c.diveWaist(diver),bare=c.diveWaist(free);
    assert.ok(belt.tank && !bare.tank);
    const m=c.suits.pool[0].mesh.skeleton.bones[13].matrixWorld;
    const buckle=v().set(0,.119,0).applyMatrix4(m);
    assert.ok(belt.axis.dot(v().setFromMatrixColumn(m,1).normalize())>.99999);
    assert.ok(Math.abs(belt.center.clone().sub(buckle).dot(belt.axis))<1e-6);
    const rear=v().set(0,.119,kit==='deep'?-.299:-.325).applyMatrix4(m);
    assert.ok(rear.sub(belt.center).dot(belt.back)<belt.depth);
    const model=c.kinds[c.kindOf[free]].d,rig=poseRig(model);
    const p=blendSwim(swimPose(rig,'swim_rise',.17,.38),swimPose(rig,'swim_hover',.62,.38),.41);
    const world=y=>bodyToWorld(app(p.M[11],[0,y,0]),...c.bodyScale(free),.84,18,-32,6);
    assert.ok(bare.center.distanceTo(world(model.man.land.waist))<1e-6);
    assert.ok(bare.axis.dot(world(1).sub(world(0)).normalize())>.99999);
    assert.ok(Math.abs(bare.back.dot(bare.axis))<1e-6);
    assert.equal(c.diveHand(free),null);
    c.end();
  }
  c.begin();
  assert.equal(c.diveWaist(1),null);
  assert.equal(c.diveWaist(2),null);
  c.end();
});

test('freediver belt follows the actual garment width rather than an arm or a fixed suit size',t=>{
  const c=fixture(t),widths=[];
  c.begin();
  for(const [id,kind] of [[1,'f01'],[2,'m15']]){
    const model=c.kinds[c.kindOf[id]].d;
    const buf=fs.readFileSync(new URL('../client/assets/chars/'+kind+'.bin',import.meta.url));
    const {pos,j}=model.man.lods[0];
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(buf.buffer,buf.byteOffset+pos.off,pos.len/4),3));
    geo.setAttribute('aJ',new THREE.BufferAttribute(new Uint8Array(buf.buffer,buf.byteOffset+j.off,j.len),4));
    model.lods=[geo];
    push(c,id,'free');
    const belt=c.diveWaist(id);
    widths.push(belt.width);
    assert.ok(belt.depth>.09 && belt.depth<.17);
  }
  assert.ok(widths[0]>.12 && widths[0]<.15);
  assert.ok(widths[1]>.17 && widths[1]<.21);
  c.end();
});

test('projected light starts at the lens; occluders, power and camera obey the same transform',t=>{
  const chars=fixture(t);
  const cam={yaw:.84-Math.PI,pitch:.23,fpK:0};
  const extra={app:2,diveKit:'deep',x:18,y:-32,z:6,yaw:.84,clip:CLIP.swim_kick,
    ph:.17,pclip:CLIP.swim_hover,pph:.62,w:.41,swimTilt:.38};
  const player={...extra,active:true,swim:true,wet:{kind:'sea'},extra};
  const terrain={tiles:new Map()},group=new THREE.Group();
  const lamp=new DiveLamp({group,patches:new Map(),app:{
    stage:{q:{name:'low'}},cam,player,agents:{chars},terrain
  }});
  const {mesh,shadows}=lamp;
  const origin=marine.uLampOrigin.value,axis=marine.uLampAxis.value;
  chars.begin();push(chars,2,'deep');chars.end();
  lamp.update(1);
  assert.ok(mesh.visible && shadows.active);
  assert.ok(mesh.localToWorld(new THREE.Vector3(0,0,.088)).distanceTo(origin)<1e-7);
  assert.ok(mesh.getWorldDirection(new THREE.Vector3()).distanceTo(axis)<1e-7);
  const target=origin.clone().addScaledVector(axis,5);
  const q=target.clone().applyMatrix4(marine.uLampVP.value);
  assert.ok(Math.hypot(q.x,q.y)<1e-6 && Math.abs(q.z)<1);
  const rock=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));
  group.add(rock);terrain.tiles.set(1,{mesh:rock});
  rock.position.copy(target);lamp.update(1);assert.equal(shadows.count,1);
  const hinge=mesh.position.clone();
  cam.cam={position:new THREE.Vector3(18.36,-30.9,6.27)};
  cam.fpK=1;chars.begin();chars.end();lamp.update(1);
  assert.ok(!mesh.visible && shadows.active && hinge.distanceTo(mesh.position)<1e-6);
  // The swivel can turn toward the mask but the beam must stay on its lens.
  assert.ok(mesh.localToWorld(new THREE.Vector3(0,0,.088)).distanceTo(origin)<1e-7);
  const sight=new THREE.Vector3(Math.sin(.84)*Math.cos(.23),-Math.sin(.23),Math.cos(.84)*Math.cos(.23));
  const aim=cam.cam.position.clone().addScaledVector(sight,6).applyMatrix4(marine.uLampVP.value);
  assert.ok(Math.hypot(aim.x,aim.y)<1e-6);
  rock.position.copy(origin).addScaledVector(axis,-3);lamp.update(1);
  assert.equal(shadows.count,0);
  cam.fpK=0;lamp.update(0);
  assert.ok(mesh.visible && !shadows.active);
  assert.equal(marine.uLamp.value,0);
  assert.equal(marine.uLampPixel.value,0);
  extra.diveKit='free';lamp.update(1);
  assert.ok(!mesh.visible && !shadows.active);
  assert.equal(marine.uLamp.value,0);
  shadows.dispose();mesh.geometry.dispose();mesh.material.dispose();
  rock.geometry.dispose();rock.material.dispose();
});

test('live A/T pose skins follow crossfaded joints and the exact world-space right palm, including tilt and build',t=>{
  const c=fixture(t);
  for (const name of ['swim','swim_idle','swim_float','swim_under','swim_hover','swim_dive','swim_glide','swim_kick','swim_rise']) {
    for (const phase of [.03,.37,.76]) {
      c.begin();
      for (const id of [1,2]) {
        const rig=poseRig(c.kinds[c.kindOf[id]].d);
        const p=blendSwim(swimPose(rig,name,phase,.38),swimPose(rig,'swim_hover',.62,.38),.41);
        push(c,id,id===1?'scout':'deep',name,phase);
        const mesh=c.suits.pool[id-1].mesh;
        const world=q=>bodyToWorld(q,...c.bodyScale(id),.84,18,-32,6);
        const palm=world(app(p.M[44],app(rig.d.grips.R,[0,0,0])));
        const out=new THREE.Vector3();
        assert.equal(c.diveHand(id,out),out);
        assert.ok(out.distanceTo(palm)<1e-6);
        for (const [bone,y,j] of [[39,.595,39],[14,.1,15],[41,.1,42],[15,-.25,16],[43,-.5,44],[2,-.8,3],[7,-.8,8]]) {
          const v=new THREE.Vector3(0,y,0).applyMatrix4(mesh.skeleton.bones[bone].matrixWorld);
          assert.ok(v.distanceTo(world(p.at(j)))<1e-6);
        }
        const v=new THREE.Vector3();
        for(let i=0;i<mesh.geometry.attributes.position.count;i+=61) {
          mesh.getVertexPosition(i,v);
          assert.ok(mesh.boundingSphere.containsPoint(v));
        }
      }
      c.end();
      assert.deepEqual(c.stats(),[1,1,0]);
      assert.equal(c.cabinRows.count,0);
    }
  }
});

test('wide shoulders reach the sleeve through a stroke, fins flex opposite each other; short neck clears the collar', t=>{
  const c=fixture(t,'m12','f14');
  for (const phase of [0,.5]) {
    c.begin();
    for (const id of [1,2]) {
      const pitch={tilt:.11};
      c.push(0,0,0,0,0,CLIP.swim_kick,phase,CLIP.swim_kick,phase,0,id,0,0,0,false,0,pitch,'deep');
      const rig=poseRig(c.kinds[c.kindOf[id]].d);
      const p=swimPose(rig,'swim_kick',phase,pitch);
      const bones=c.suits.pool[id-1].mesh.skeleton.bones;
      const point=(j,y)=>new THREE.Vector3(0,y,0).applyMatrix4(bones[j].matrix);
      for (const j of [14,41]) assert.ok(point(j,.1).distanceTo(new THREE.Vector3(...p.at(j+1)))<1e-6);
      assert.ok(point(39,.595).distanceTo(point(38,0))>.042);
      const left=point(4,-.6).sub(point(3,-.6)), right=point(9,-.6).sub(point(8,-.6));
      assert.ok(left.length()>.07 && right.length()>.07 && left.dot(right)<0);
    }
    c.end();
  }
});

test('a loaner replaces only that instance, returns the original look, and never leaves an invisible diver holding a tool',t=>{
  const c=fixture(t), k=c.kindOf[1];
  c.kindOf[2]=k;
  const before=c.appData.slice();
  c.begin(); push(c,1,'scout'); push(c,2,'free'); c.end();
  const mesh=c.suits.pool[0].mesh, skin=mesh.geometry;
  assert.equal(mesh.name,'dive-scout-f');
  c.setShadows(false);
  assert.equal(mesh.castShadow,false);
  c.setShadows(true);
  assert.equal(mesh.castShadow,true);
  assert.equal(c.stage[k][0].n,0);
  assert.equal(c.stage[k][1].n,1);
  assert.equal(c.diveHand(2),null);
  c.begin(); push(c,1); push(c,2,'deep'); c.end();
  assert.equal(c.suits.pool.length,1);
  assert.equal(c.suits.pool[0].mesh,mesh);
  assert.notEqual(mesh.geometry,skin);
  assert.equal(c.diveHand(1),null);
  assert.equal(c.stage[k][0].n,1);
  assert.equal(c.stage[k][1].n,0);
  assert.deepEqual(c.appData,before);
  c.begin(); push(c,2,'deep','swim_hover',.41,0,true); c.end();
  assert.equal(mesh.visible,false);
  assert.equal(c.diveHand(2),null);
  c.begin(); push(c,1,'scout'); c.end();
  assert.equal(mesh.geometry,skin);
  let outlined=false;
  c.outlineDraw((mask,selected)=>{
    assert.ok(selected && mask.skeleton===mesh.skeleton && mask.geometry===skin);
    outlined=true;
  });
  assert.ok(outlined);
});

test('the Tideglass handoff stays pinned to both suit cuts and to a free diver; no stale grip',t=>{
  const c=fixture(t),camera=new THREE.PerspectiveCamera(65,1.6,.01,80);
  const game={stage:{camera},agents:{chars:c},cam:{fpK:0}};
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const v=new THREE.Vector3(),q=new THREE.Vector3();
  for(const [id,kit] of [[2,'deep'],[1,'scout'],[1,undefined]]){
    const pose={tilt:.43},yaw=1.1;
    const actor={index:id,local:id===1,pose,yaw,body:new THREE.Vector3(17,-6,-8),
      dir:new THREE.Vector3(0,0,1).applyEuler(new THREE.Euler(.43,yaw,0,'YXZ')),
      line:{state:'idle',ready:2.19}};
    for(const u of [.24,.35,.47,.62,.71,.9,1]){
      c.begin();pose.reload=u;
      c.push(0,17,-7,-8,yaw,CLIP.swim_kick,u,CLIP.swim_hover,.4,0,id,0,0,0,false,0,pose,kit);
      c.end();
      fx.draw(game,actor,true,1+1.19*u,1/60);
      assert.ok(fx.dart.visible && fx.shell.visible);
      assert.ok(fx.shell.position.distanceTo(c.diveHand(id,v))<1e-6);
      if(u<.72){
        const L=c.diveHand(id,v,'L');
        assert.ok(L && L.distanceTo(fx.dart.localToWorld(q.set(0,0,-.68)))<1e-6);
      } else {
        assert.ok(fx.dart.position.distanceTo(fx.shell.localToWorld(q.set(0,.057,.825)))<1e-6);
      }
      if(kit){
        const bones=c.suits.pool[0].mesh.skeleton.bones;
        const finger=q.set(0,.091,0).applyMatrix4(bones[19].matrixWorld);
        const straight=v.set(0,.091,0).applyMatrix4(bones[17].matrixWorld);
        assert.ok(u<.72?finger.distanceTo(straight)>.04:finger.distanceTo(straight)<.001);
      }
    }
    c.begin();
    assert.equal(c.diveHand(id,v,'L'),null);
  }
});

test('loaded prop follows both palms, feeding line from the tip while the support hand slides',t=>{
  const c=fixture(t),camera=new THREE.PerspectiveCamera(70,1.6,.01,80);
  const game={stage:{camera,renderer:{domElement:{height:720}}},agents:{chars:c},cam:{fpK:0}};
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const V=THREE.Vector3,v=new V(),q=new V();
  for(const [id,kit,fp] of [[2,'deep',0],[1,'scout',0],[1,undefined,0],[1,'scout',1]]){
    const f={yaw:0,pitch:0},line=f.tide={state:'tow',ready:0,f,u:0,age:0,strain:.79,end:f};
    const actor={index:id,local:id===1,pose:{tilt:0,reload:1},yaw:0,body:new V(17,-6.02,-8),
      dir:new V(0,0,1),line};
    let lo=Infinity,hi=0;
    game.cam.fpK=fp;
    for(let i=0;i<=90;i++){
      const t=line.age=i/30,yaw=1.36*Math.sin(t*1.25);
      f.x=17+7*Math.sin(yaw);f.y=-6+4*Math.sin(2*t);f.z=-8+7*Math.cos(yaw);
      const r=brace(actor,actor,actor.body,1/30,true);
      actor.dir.copy(f).sub(actor.body).normalize();
      camera.position.copy(actor.body).addScaledVector(actor.dir,fp?.5:-3);
      camera.lookAt(q.copy(f));camera.updateMatrixWorld();
      c.begin();
      if(!fp)c.push(0,17,-7,-8,actor.yaw,CLIP.swim_kick,t%1,CLIP.swim_kick,0,0,id,0,0,0,false,0,actor.pose,kit);
      c.end();
      fx.draw(game,actor,true,1+t,1/30);
      assert.ok(fx.cord.mesh.visible);
      assert.ok(fx.cord.nodes[0].distanceTo(fx.shell.localToWorld(q.set(0,.015,.641)))<1e-6);
      if(r.weight<1)continue;
      if(fp){
        fx.shell.worldToLocal(v.copy(fx.contact));
        const fingers=fx.shell.getObjectByName('left-glove-fingers');
        assert.ok(fingers.morphTargetInfluences[0]>.71);
        assert.ok(Math.hypot(v.x,v.y)<.025);
      }else{
        assert.ok(fx.shell.position.distanceTo(c.diveHand(id,v))<1e-6);
        fx.shell.worldToLocal(c.diveHand(id,v,'L'));
        assert.ok(Math.hypot(v.x,v.y)<1e-5);
      }
      lo=Math.min(lo,v.z);hi=Math.max(hi,v.z);
    }
    assert.ok(lo>.115 && hi<.38 && hi-lo>.035,kit+' grip travel: '+lo+' to '+hi);
  }
});

test('the carrying glove stays in frame in first person, including on a narrow phone',t=>{
  const fx=new TideFX(new THREE.Scene());t.after(()=>fx.dispose());
  for(const aspect of [.47,430/820,1.65,2.1]){
    const camera=new THREE.PerspectiveCamera(70,aspect,.01,80);
    const actor={local:true,pose:{},line:{state:'idle',ready:3.19},dir:new THREE.Vector3()};
    const game={stage:{camera},cam:{fpK:1}};
    for(const u of [.21,.29,.4,.51,.61,.71]){
      camera.position.set(-21,-7+u,31);
      camera.rotation.set(.76-u,1.5*u,0,'YXZ');camera.updateMatrixWorld();
      camera.getWorldDirection(actor.dir);
      fx.draw(game,actor,true,2+u*1.19,1/60);
      const middle=fx.dart.localToWorld(new THREE.Vector3(0,0,-.68));
      assert.ok(middle.distanceTo(fx.contact)<1e-6);
      const {x,y,z}=middle.project(camera);
      assert.ok(Math.abs(x)<1 && Math.abs(y)<1 && Math.abs(z)<1, [aspect,u,x,y,z].join(' '));
    }
  }
});

test('first-person left glove: thumb opposes the index and the four fingertips curl up from below',t=>{
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const camera=new THREE.PerspectiveCamera(70,1.6,.01,80);
  const game={stage:{camera},cam:{fpK:1}};
  const actor={local:true,pose:{},line:{state:'idle',ready:2.19},dir:camera.getWorldDirection(new THREE.Vector3())};
  const glove=fx.shell.getObjectByName('left-glove-fingers');
  const count=glove.geometry.attributes.position.count/5;
  const tip=i=>{
    const p=new THREE.Vector3(),v=new THREE.Vector3();
    for(let j=1;j<=10;j++)p.add(glove.getVertexPosition((i+1)*count-j,v));
    return p.multiplyScalar(.1);
  };
  const pose=u=>{
    fx.draw(game,actor,true,1+1.19*u,1/60);
    return [0,1,2,3,4].map(tip);
  };
  const open=pose(.15),closed=pose(.48),released=pose(.85);
  for(const hand of [open,closed,released]){
    assert.ok(hand[4].y>Math.max(...hand.slice(0,4).map(v=>v.y)),'thumb above the fingers');
    assert.ok(hand[4].distanceTo(hand[0])<hand[4].distanceTo(hand[3]),'thumb on index side');
    for(let i=0;i<3;i++)assert.ok(hand[i].z>hand[i+1].z,'index farthest from the wearer, pinky nearest');
  }
  assert.ok(open[3].x>open[1].x,'shorter pinky');
  for(let i=0;i<4;i++){
    assert.ok(closed[i].y>open[i].y+.02);
    assert.ok(released[i].y<closed[i].y-.02);
  }
});

test('both suit gloves have an opposing thumb and fourteen separately weighted joints per hand',()=>{
  const ids=Object.values(gloveJoints).flat(2);
  assert.equal(new Set(ids).size,28);
  for(const kit of ['deep','scout']){
    const g=diveSkin(kit,kit==='scout');
    const {skinIndex,skinWeight,position,aDiveCut}=g.attributes;
    const used=new Set();
    for(let i=0;i<position.count;i++){
      const a=skinIndex.getX(i),b=skinIndex.getY(i);
      const glove=a===17||a===44||ids.includes(a);
      assert.equal(aDiveCut.getW(i),glove?1:0);
      if(!glove)continue;
      if(skinWeight.getX(i)>0)used.add(a);
      if(skinWeight.getY(i)>0)used.add(b);
      for(const side of ['L','R']){
        if(b===gloveJoints[side][4][1]&&skinWeight.getY(i)>.95)
          assert.ok(position.getX(i)*(side==='L'?-1:1)>.04,'thumb skins over index side');
      }
    }
    for(const j of ids)assert.ok(j>=0 && j<48 && used.has(j));
    g.dispose();
  }
});

test('swimming spreads the fingertips and gripping closes the outer fingers further',()=>{
  for(const side of ['L','R']){
    function tips(grasp,fan){
      const pose=[];
      bendGlove(side,grasp,fan,(j,m)=>pose[j]=m);
      return fingers.map((f,i)=>app(pose[gloveJoints[side][i][2]],
        [f.x*(side==='L'?.001:-.001),f.end*.001,.001]));
    }
    const open=tips(0,0),wide=tips(0,1),grip=tips(.74,0);
    const span=p=>Math.abs(p[0][0]-p[3][0]);
    assert.ok(span(wide)>span(open)+.018);
    for(let i=0;i<4;i++){
      assert.ok(grip[i][2]>open[i][2]+.032,'fingertip wraps toward palm');
      assert.ok(grip[i][1]<open[i][1]-.036,'fingertip folds');
    }
    assert.ok(grip[0][1]-grip[3][1]>open[0][1]-open[3][1]);
  }
});

test('third-person hands seat below the rail without shifting launch pins or separating wrist seals',t=>{
  const c=fixture(t),camera=new THREE.PerspectiveCamera(72,1.7,.02,80);
  const game={stage:{camera},player:{active:true,swim:true,diving:true},agents:{chars:c},cam:{fpK:0}};
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const V=THREE.Vector3;
  for(const [id,kit] of [[1,'deep'],[2,'scout']])for(const sight of [0,.37,1]){
    const yaw=1.7;
    const pose={rack:rackMotion(1,1),fins:{tilt:.16,side:-1},tilt:.16,reload:1,sight};
    const actor={local:true,index:id,yaw,body:new V(10,-4,-7),pose,
      dir:new V(Math.sin(yaw),.16,Math.cos(yaw)).normalize(),line:{state:'idle',ready:0}};
    c.begin();
    c.push(0,10,-5,-7,yaw,CLIP.swim_kick,.33,CLIP.swim_hover,.14,0,id,0,0,0,false,0,pose,kit);
    c.end();
    const pin=c.diveHand(id,new V()),support=c.diveHand(id,new V(),'L');
    fx.draw(game,actor,true,3,1/30);
    assert.ok(pin.distanceTo(fx.shell.position)<1e-6);
    assert.ok(pin.distanceTo(c.diveHand(id,new V()))<1e-6);
    assert.ok(support.distanceTo(c.diveHand(id,new V(),'L'))<1e-6);
    const mesh=c.suits.pool[0].mesh,bones=mesh.skeleton.bones;
    for(const j of sight===1?[17,44]:[44]){
      const point=(offset,...v)=>new V(...v).applyMatrix4(bones[j-offset].matrixWorld);
      const palm=point(0,0,0,0),ref=j===44?pin:support;
      const offset=palm.sub(ref).applyQuaternion(fx.shell.quaternion.clone().invert());
      assert.ok(offset.distanceTo(j===44?new V(-.024,-.073,-.009):new V(.015,-.038,-.007))<1e-5);
      assert.ok(point(0,0,-.067,-.01).distanceTo(point(1,0,-.5,0))<1e-5);
      assert.ok(point(1,0,-.25,0).distanceTo(point(2,0,-.25,0))<1e-5);
    }
    for(const j of Object.values(gloveJoints).flat(2))
      assert.ok(bones[j].matrixWorld.determinant()>.1);
  }
});

test('back receiver and drawing hand survive suit changes and swim cross-fades',t=>{
  const c=fixture(t),camera=new THREE.PerspectiveCamera(72,1.7,.02,80);
  const game={stage:{camera},player:{active:true,swim:true,diving:true},agents:{chars:c},cam:{fpK:0}};
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const v=new THREE.Vector3();
  for (const [id,kit] of [[1,'deep'],[2,'scout'],[1,undefined]]){
    const yaw=.7;
    const actor={local:true,index:id,yaw,body:new THREE.Vector3(10,-4,-7),
      dir:new THREE.Vector3(Math.sin(yaw),0,Math.cos(yaw)),line:{state:'idle',ready:0}};
    for(const draw of [0,.12,.31,.49,.67,.8,1,.83,.52,.3,.1,0]){
      const rack=rackMotion(draw,0);
      const pose=actor.pose={rack,fins:{tilt:0,side:-1},tilt:0,reload:0};
      c.begin();
      c.push(0,10,-5,-7,yaw,CLIP.swim_kick,draw,CLIP.swim_hover,.2,.17,id,0,0,0,false,0,pose,kit);
      c.end();
      fx.draw(game,actor,draw>0,3,1/30);
      assert.equal(fx.shell.visible,true);
      assert.equal(fx.dart.visible,false);
      if(rack.grip===0 || rack.grip===1){
        const anchor=c.diveHand(id,v,rack.grip?'R':'B');
        assert.ok(fx.shell.position.distanceTo(anchor)<1e-5);
      }
      if(draw===0){
        const axis=c.diveHand(id,v,'T').sub(fx.shell.position).normalize();
        assert.ok(axis.dot(fx.shell.getWorldDirection(new THREE.Vector3()))>.9999);
      }
    }
  }
});

test('first person: two gloves in free strafe, one support glove opening off the rail; sight restores grip',t=>{
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  for(const aspect of [430/820,16/9]){
    const camera=new THREE.PerspectiveCamera(75,aspect,.01,80);
    camera.position.set(123,-42,19);camera.rotation.set(-.53,1.7,0,'YXZ');camera.updateMatrixWorld();
    const game={stage:{camera},cam:{fpK:1},player:{active:true,swim:true,diving:true}};
    const pose={fins:{side:-1},rack:null,paddle:0,reload:0};
    const actor={local:true,pose,dir:camera.getWorldDirection(new THREE.Vector3()),line:{state:'idle',ready:0}};
    for(let i=0;i<24;i++){
      actor.phase=i/24;fx.draw(game,actor,false,3,1/30);
      assert.ok(fx.arms.visible && !fx.shell.visible);
      for(const side of ['left','right']){
        const hand=fx.arms.getObjectByName(side+'-glove-fingers');
        const v=hand.getWorldPosition(new THREE.Vector3()).project(camera);
        assert.ok(Math.abs(v.x)<1 && Math.abs(v.y)<1 && v.z<1,side+' '+v.toArray());
        assert.ok(hand.morphTargetInfluences[1]>.6);
      }
    }
    Object.assign(pose,{rack:rackMotion(1,1),reload:1,paddle:1});
    fx.draw(game,actor,true,3,1/30);
    const hand=fx.shell.getObjectByName('left-glove-fingers');
    assert.ok(!fx.arms.visible && fx.right.visible && hand.morphTargetInfluences[1]>.6);
    pose.sight=1;
    fx.draw(game,actor,true,3,1/30);
    assert.equal(hand.morphTargetInfluences[1],0);
    assert.ok(hand.morphTargetInfluences[0]>.5);
  }
});

test('mask view keeps thumbs inward, fingers forward, watch on the back of the wrist through both side strokes',t=>{
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const V=THREE.Vector3;
  for(const aspect of [430/820,16/9]){
    const camera=new THREE.PerspectiveCamera(73,aspect,.01,80);
    const game={stage:{camera},cam:{fpK:1},player:{active:true,swim:true,diving:true}};
    camera.position.set(-29,-8,1027);
    const actor={local:true,dir:new V(),line:{state:'idle',ready:0}};
    for(const sign of [-1,1])for(const armed of [false,true]){
      actor.pose={fins:{side:sign},rack:armed?rackMotion(1,1):null,reload:+armed,paddle:+armed};
      for(let i=0;i<32;i++){
        actor.phase=i/32;
        camera.rotation.set(.95*Math.cos(i*.2),.4*i,.14,'YXZ');
        camera.updateMatrixWorld();camera.getWorldDirection(actor.dir);
        fx.draw(game,actor,armed,3,1/30);
        const root=armed?fx.shell:fx.arms;
        root.updateWorldMatrix(true,true);
        for(const side of armed?[1]:[1,-1]){
          const glove=root.getObjectByName((side===1?'left':'right')+'-glove-fingers');
          const cuff=root.getObjectByName('pelagic-'+(side===1?'cuff':'band'));
          const inEye=o=>new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse,o.matrixWorld);
          const skin=inEye(glove),arm=inEye(cuff);
          const wrist=new V().setFromMatrixPosition(arm);
          const pad=new V(0,1,0).transformDirection(skin);
          const tip=j=>{
            const end=(j+1)*glove.geometry.attributes.position.count/5;
            const p=new V(),v=new V();
            for(let k=1;k<=10;k++)p.add(glove.getVertexPosition(end-k,v));
            return p.multiplyScalar(.1).applyMatrix4(skin);
          };
          const middle=tip(1).sub(wrist).normalize();
          assert.ok(middle.z<-.8,'reach away from mask');
          assert.ok(middle.dot(new V(0,0,1).transformDirection(arm))>.92,'no wrist kink');
          assert.ok(pad.y<-.5 && pad.dot(new V(0,1,0).transformDirection(arm))<-.92,'watch opposite palm');
          assert.ok(side*(tip(4).x-wrist.x)>.035,'thumb toward centre');
          assert.ok(side*(tip(0).x-tip(3).x)>.05,'index inside little finger');
        }
      }
    }
  }
});

test('reversing a strafe feathers through zero rather than spinning onto the rail',t=>{
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const camera=new THREE.PerspectiveCamera(73,16/9,.01,80);
  const game={stage:{camera},cam:{fpK:1},player:{active:true,swim:true,diving:true}};
  const pose={rack:rackMotion(1,1),reload:1,paddle:1,fins:{side:1}};
  const actor={local:true,dir:new THREE.Vector3(0,0,-1),pose,line:{state:'idle',ready:0}};
  const digits=fx.shell.getObjectByName('left-glove-fingers');
  let prev;
  for(const [i,side] of [1,.85,.64,.41,.17,0,-.22,-.46,-.67,-.84,-1].entries()){
    actor.phase=i/28;pose.fins.side=side;
    fx.draw(game,actor,true,4+i/30,1/30);
    const next=digits.parent.getWorldQuaternion(new THREE.Quaternion());
    if(prev)assert.ok(next.angleTo(prev)<.55,'no sudden roll on reversing direction');
    assert.ok(digits.morphTargetInfluences[1]>.6,'stays open during reversal');
    prev=next;
  }
  pose.fins.side=0;
  for(let i=0;i<16;i++)fx.draw(game,actor,true,5+i/30,1/30);
  assert.equal(digits.morphTargetInfluences[1],0);
  assert.equal(digits.parent.morphTargetInfluences[0],0);
  assert.ok(digits.morphTargetInfluences[0]>.5);
});
