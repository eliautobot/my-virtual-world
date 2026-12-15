// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { TideFX } from '../client/js/render/tide-fx.js';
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
