// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { armLook } from '../client/js/render/arm-look.js';
import { CloseFX } from '../client/js/render/close-fx.js';
import { TideFX } from '../client/js/render/tide-fx.js';
import { diveSkin } from '../client/js/render/char-dive-skin.js';
import { gloveJoints } from '../client/js/render/dive-glove.js';

function fixture(t){
  const camera=new T.PerspectiveCamera(65,16/9,.06,60);
  const scene=new T.Scene(),fx=new CloseFX(scene);
  const chars={appData:new Uint8Array(64),kindOf:[0,1],kinds:[]};
  chars.appData.set([96,58,31],32);
  const app={agents:{chars},stage:{scene,camera},cam:{fpK:1},player:{active:true,swim:true,diving:true,extra:{diveKit:'free'}}};
  const melee={weapon:'reefknife',action:'idle',side:'R',ready:1,u:0,defense:{mode:'bite',age:.22,weight:1}};
  const diver={index:1,local:true,phase:.4,pose:{melee},dir:new T.Vector3(0,0,-1),line:{state:'idle',ready:0}};
  const draw=(fp=true)=>fx.draw(app,diver,fp,2,.016);
  t.after(()=>fx.dispose());
  return {fx,diver,melee,app,chars,draw};
}

test('freedive, loaner and watched companion each wear their own hands across camera changes',t=>{
  const {fx,draw,app,diver}=fixture(t);
  draw();
  const watch=fx.view.getObjectByName('pelagic-cuff'),glove=fx.view.getObjectByName('left-close-glove');
  assert.equal(watch.visible,false);
  assert.equal(glove.material.color.getHex(),0x603a1f);
  const bare=glove.geometry;
  app.player.extra.diveKit='deep';
  draw();
  assert.ok(watch.visible);
  assert.notEqual(glove.geometry,bare);
  assert.equal(armLook(app,diver).kit,'deep');
  diver.local=false;diver.q={kit:'scout'};
  assert.equal(armLook(app,diver).kit,'scout');
  draw(false);diver.q.kit='free';draw();
  assert.equal(glove.geometry,bare);
  assert.ok(!watch.visible);
  diver.q={kit:'deep',wade:true};draw();
  assert.ok(!watch.visible);
});

test('Studio: use the outer garment over covered skin, separately on each arm',t=>{
  const {app,chars,diver}=fixture(t);
  const J=Array.from({length:65},()=>[0,0,0]);
  const names=[];
  for(const [i,n] of [[1,'LeftUpLeg'],[8,'RightFoot'],[17,'LeftHand'],[39,'Head'],[44,'RightHand']])names[i]=n;
  const pos=[],col=[],j=[],w=[];
  for(const b of [15,42]){
    J[b]=[0,.5,0];J[b+1]=[0,.25,0];
    const add=(y,bone,color,body)=>{pos.push(0,y,0);j.push(bone,0,0,0);w.push(255,0,0,0);col.push(...color,body);};
    add(-.1,b+2,[196,134,91],1);
    for(let i=0;i<20;i++){
      const y=(i+.5)/40;
      add(y,b+(i<10?1:0),[196,134,91],1);
      if(i>=8)add(y,b+(i<10?1:0),b===15?[40,58,99]:[187,55,23],0);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  for(const [name,a] of [['aCol',col],['aJ',j],['aW',w]])g.setAttribute(name,new T.Uint8BufferAttribute(a,4,name!=='aJ'));
  chars.kinds[1]={d:{lods:[g],man:{bones:65,names,anim:{frames:1}},grips:{L:Array(12),R:Array(12)},anim:{bindPoints:J},tex:{image:{data:[]}}}};
  const look=armLook(app,diver);
  assert.equal(look.left.skin,0xc4865b);
  assert.equal(look.left.dyes[7],look.left.skin);
  assert.equal(look.left.dyes[8],0x283a63);
  assert.equal(look.right.dyes[8],0xbb3717);
  assert.equal(armLook(app,diver),look);
});

test('the guard bends within the frame and the wrap socket follows the wrist, not the camera',t=>{
  const {fx,app,draw,melee}=fixture(t);
  const v=new T.Vector3(),camera=app.stage.camera;
  for(const aspect of [.52,1,16/9]){
    camera.aspect=aspect;camera.fov=aspect<1?80:65;camera.updateProjectionMatrix();
    melee.defense.mode='bite';draw();
    const cuff=fx.view.getObjectByName('pelagic-cuff');
    const arm=fx.view.children.find(c=>c.name==='pelagic-sleeve'&&c.position.equals(cuff.position));
    const {position,normal}=arm.geometry.attributes;
    assert.ok(normal.array.every(Number.isFinite));
    // Section centres run down local -Z and then turn off that line.
    const middle=start=>{
      const p=new T.Vector3();
      for(let i=start;i<start+24;i++)p.add(v.fromBufferAttribute(position,i));
      return p.divideScalar(24);
    };
    assert.ok(Math.abs(middle(position.count-24).z)>.2);
    assert.ok(Math.hypot(middle(position.count-24).x,middle(position.count-24).y)>.2);
    const joint=arm.localToWorld(middle(Math.floor(position.count/48)*24)).project(camera);
    assert.ok(joint.x<0&&joint.x>-.99&&Math.abs(joint.y)<.8);
    assert.equal(fx.wrapPoint(v),null);
    melee.defense.mode='wrap';draw();
    assert.equal(fx.guardPoint(v),null);
    assert.ok(Math.abs(fx.wrapPoint(v).distanceTo(fx.wrapPoint(new T.Vector3(),0))-.1)<1e-6);
    draw(false);assert.equal(fx.wrapPoint(v),null);
  }
});

test('spear trigger, support and both swim strokes also lose the gear in freedive',t=>{
  const {app,diver}=fixture(t);
  const fx=new TideFX(app.stage.scene);t.after(()=>fx.dispose());
  diver.pose={fins:{side:1}};
  for(const id of ['free','deep','free']){
    app.player.extra.diveKit=id;
    for(const armed of [true,false]){
      diver.pose.rack=armed?{present:1,draw:1,reach:0}:null;
      fx.draw(app,diver,armed,2,1/30);
      const group=armed?fx.shell:fx.arms;
      for(const key of ['pelagic-band','pelagic-cuff'])assert.equal(group.getObjectByName(key).visible,id==='deep');
      if(id==='free')assert.equal(group.getObjectByName('left-glove-fingers').material.color.getHex(),0x603a1f);
    }
  }
});

test('both third-person gloves have staggered fingertips and narrower pinkies in the actual mesh',()=>{
  for(const kit of ['deep','scout']){
    const g=diveSkin(kit,false);
    const {position:p,skinIndex:j,skinWeight:w}=g.attributes;
    for(const side of ['L','R']){
      const digits=gloveJoints[side].slice(0,4).map(([, ,tip])=>{
        let y=0,x0=1,x1=-1;
        for(let i=0;i<j.count;i++)if(j.getY(i)===tip&&w.getY(i)>.9){
          y=Math.max(y,p.getY(i));x0=Math.min(x0,p.getX(i));x1=Math.max(x1,p.getX(i));
        }
        return {y,width:x1-x0};
      });
      const [index,middle,ring,little]=digits;
      assert.ok(middle.y>ring.y+.007 && ring.y>index.y+.003 && index.y>little.y+.015);
      assert.ok(little.width<middle.width*.86 && ring.width<middle.width);
    }
    g.dispose();
  }
});
