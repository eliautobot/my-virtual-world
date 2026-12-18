// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { armLook } from '../client/js/render/arm-look.js';
import { characterArm } from '../client/js/render/character-arm.js';
import { CloseFX } from '../client/js/render/close-fx.js';
import { TideFX } from '../client/js/render/tide-fx.js';

const asset=name=>fs.readFileSync(new URL('../client/assets/'+name,import.meta.url));
const grips=JSON.parse(asset('chars/extra-clips.json')).grips;
function avatar(id){
  const builder=['male','female'].includes(id);
  const file=(builder?'crowd/':'chars/')+id;
  const man=JSON.parse(asset(file+'.json')),bytes=asset(file+'.bin');
  const level=(builder?man.parts.body[0]:man).lods[0];
  const array=({type,off,len})=>{
    const A={float32:Float32Array,uint16:Uint16Array,uint8:Uint8Array,uint32:Uint32Array}[type];
    return new A(bytes.buffer,bytes.byteOffset+off,len/A.BYTES_PER_ELEMENT);
  };
  const g=new T.BufferGeometry();
  for(const [key,attr,n] of [['position','pos',3],['normal','nrm',3],['aJ','j',4],['aW','w',4],['aCol','col',4],['uv','uv',2]]){
    if(level[attr])g.setAttribute(key,new T.BufferAttribute(array(level[attr]),n,key==='aW'||key==='aCol'));
  }
  g.setIndex(new T.BufferAttribute(array(level.idx),1));
  const d={man,grips:man.grips||grips[id],lods:[g],tex:{image:{data:array(man.anim.data)}},
    colorMap:builder?null:new T.Texture(),normalMap:new T.Texture()};
  if(builder)man.custom={gender:id};
  return {d};
}
function fixture(kinds){
  const chars={kinds,kindOf:[0,1]};
  const camera=new T.PerspectiveCamera(65,16/9,.06,50),scene=new T.Scene();
  const app={stage:{scene,camera},agents:{chars},cam:{fpK:1},player:{active:true,swim:true,diving:true,extra:{diveKit:'free'}}};
  const diver={index:0,local:true,phase:.31,dir:new T.Vector3(0,0,-1),
    line:{state:'idle',ready:0},pose:{fins:{side:1},melee:{weapon:'reefknife',ready:1,u:0,action:'idle'}}};
  return {app,diver,scene,chars};
}

for(const id of ['male','female','m15','f01','f05']){
  test(id+': native geometry, intact UVs and independently moving digits on both sides',()=>{
    const kind=avatar(id),{app,diver}=fixture([kind]),g=kind.d.lods[0];
    const look=armLook(app,diver);
    assert.equal(look.surface,g);
    assert.equal(look.female,id.startsWith('f'));
    const before=g.attributes.position.array.slice();
    for(const sign of [-1,1]){
      const arm=characterArm(look,sign),{mesh}=arm;
      const {position,skinWeight,uv,color}=mesh.geometry.attributes;
      assert.ok(mesh.isSkinnedMesh && mesh.geometry.index.count>900);
      assert.equal(mesh.material.map,kind.d.colorMap);
      assert.equal(mesh.material.normalMap,kind.d.normalMap);
      assert.equal(!!color,id.length>3);
      assert.equal(!!uv,!!g.attributes.uv);
      const upper=new T.Vector3(-.6,-.3,-.74).normalize();
      const v=new T.Vector3(),old=[];
      for(const curl of [0,.5,1]){
        arm.pose(upper,.27,.25,curl);
        let changed=0;
        for(let i=0;i<position.count;i++){
          const w=skinWeight.array;
          assert.ok(Math.abs(w[i*4]+w[i*4+1]+w[i*4+2]+w[i*4+3]-1)<1e-5);
          mesh.getVertexPosition(i,v);
          assert.ok(v.length()<.8);
          if(!curl)old.push(v.clone());
          else if(old[i].distanceTo(v)>.012)changed++;
        }
        if(curl)assert.ok(changed>100);
        if(id==='f05'&&curl===1){
          // The old near mesh pinned some fingertips to the palm. A
          // closed hand stretched those triangles up to 29 mm.
          const idx=mesh.geometry.index.array,a=new T.Vector3(),b=new T.Vector3();
          for(let k=0;k<idx.length;k++){
            const i=idx[k],j=idx[k%3===2?k-2:k+1];
            if(position.getY(i)<.04)continue;
            const rest=a.fromBufferAttribute(position,i).distanceTo(b.fromBufferAttribute(position,j));
            mesh.getVertexPosition(i,a);mesh.getVertexPosition(j,b);
            assert.ok(a.distanceTo(b)<rest+.012);
          }
        }
      }
      arm.dispose();
    }
    assert.deepEqual(g.attributes.position.array,before);
  });
}

test('view change, close-up upgrade, outfits and buddy never draw a second hand',()=>{
  const {app,diver,scene,chars}=fixture([avatar('m15'),avatar('female')]);
  const fx=new CloseFX(scene);
  const draw=(fp=true)=>{
    fx.draw(app,diver,fp,2,1/30);
    const visible=[];
    scene.traverseVisible(o=>{if(o.isMesh&&o.material.visible)visible.push(o)});
    const arms=visible.filter(o=>o.name.startsWith('avatar-arm-'));
    assert.equal(arms.length,fp?2:0);
    assert.ok(!visible.some(o=>o.name.includes('close-glove')||o.name==='pelagic-sleeve'||o.name==='pelagic-cuff'));
    return arms[0];
  };
  const first=draw();
  assert.equal(draw(),first);
  chars.kinds[0].closeMesh=chars.kinds[0].d.lods[0].clone();
  assert.notEqual(draw().geometry,first.geometry);
  draw(false);
  app.player.extra.diveKit='deep';
  const male=draw();
  assert.ok(male.geometry.attributes.aDiveCut);
  diver.index=1;diver.q={kit:'deep'};
  const female=draw();
  assert.notEqual(male.geometry,female.geometry);
  diver.q.kit='scout';
  assert.notEqual(draw().geometry,female.geometry);
  diver.q.wade=true;
  assert.ok(draw().geometry.attributes.skinDetail);
  fx.dispose();
});

test('side strokes and spear grips reuse the avatar mesh with separate skeletons',()=>{
  const {app,diver,scene}=fixture([avatar('male')]);
  const fx=new TideFX(scene);
  delete diver.pose.melee;
  const hands=[];
  for(const armed of [false,true,false]){
    diver.pose.reload=1;
    diver.pose.rack=armed?{present:1,draw:1,reach:1}:null;
    fx.draw(app,diver,armed,2,1/30);
    const found=[];
    scene.traverseVisible(o=>{if(o.isSkinnedMesh)found.push(o)});
    assert.equal(found.length,2);
    hands.push(found.find(o=>o.name==='avatar-arm-R'));
  }
  assert.equal(hands[0].geometry,hands[1].geometry);
  assert.notEqual(hands[0].skeleton,hands[1].skeleton);
  assert.equal(hands[0],hands[2]);
  fx.dispose();
});

test('waist counters: the native right arm stays below the sight through contact and release',t=>{
  for(const [id,kit] of [['male','scout'],['female','deep'],['male','free'],['female','free']]){
    const {app,diver,scene}=fixture([avatar(id)]),camera=app.stage.camera;
    app.player.extra.diveKit=kit;
    const fx=new CloseFX(scene),v=new T.Vector3(),elbow=new T.Vector3(),shoulder=new T.Vector3();
    t.after(()=>fx.dispose());
    for(const aspect of [16/9,2.2,.52]){
      camera.aspect=aspect;
      camera.fov=T.MathUtils.clamp(2*Math.atan(Math.tan(95*Math.PI/360)/aspect)*180/Math.PI,58,80);
      camera.zoom=aspect===16/9?1:1.15;
      camera.updateProjectionMatrix();
      for(const weapon of ['reefknife','tideknife','fists']){
        const bare=weapon==='fists',trench=weapon==='tideknife';
        for(const escape of [false,true]){
          const m=diver.pose.melee={weapon,action:bare?'punch':'stab',side:'R',ready:1};
          for(let i=0;i<=20;i++){
            m.u=i/20;
            const time=m.u*(bare?.445:.485);
            m.defense=escape&&i>=8?null:{mode:'wrap',weight:1,age:(escape?4:2)+time};
            fx.draw(app,diver,true,time, .024);
            scene.updateMatrixWorld(true);
            const arm=fx.view.getObjectByName('avatar-arm-R');
            const msg=[id,kit,aspect,weapon,escape,i].join('/');
            // Measure the actual skin, not just the weapon socket. The
            // original inverted elbow filled the upper half of the mask.
            for(let j=0;j<arm.geometry.attributes.position.count;j+=17){
              arm.getVertexPosition(j,v).applyMatrix4(arm.matrixWorld);
              if(v.z>=-camera.near)continue;
              v.project(camera);
              if(Math.abs(v.x)<=1)assert.ok(v.y<.17,msg+' sleeve across mask');
            }
            if(!m.defense)continue;
            if(kit!=='free'){
              const bones=arm.skeleton.bones;
              elbow.set(0,-.25,0).applyMatrix4(bones[43].matrix).applyMatrix4(arm.matrixWorld);
              shoulder.set(0,0,0).applyMatrix4(bones[42].matrix).applyMatrix4(arm.matrixWorld);
              assert.ok(elbow.y<-.11&&elbow.x>arm.parent.position.x,msg+' elbow');
              assert.ok(elbow.distanceTo(shoulder)<.365,msg+' upper arm stretch');
            }
            const grip=fx.right.getWorldPosition(v).project(camera);
            assert.ok(Math.abs(grip.x)<.92 && Math.abs(grip.y)<.92,msg+' fist outside mask');
            if(!bare&&i>=8&&i<=10){
              const x=grip.x;
              fx.knife.localToWorld(v.set(0,trench?.242:.222,trench?-.015:-.005)).project(camera);
              assert.ok(v.y<-.33 && v.y>-.96 && v.x>-.99 && x-v.x>.23,msg+' hidden tip');
            }
          }
        }
      }
    }
  }
});
