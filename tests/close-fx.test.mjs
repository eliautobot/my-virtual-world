// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CloseFX } from '../client/js/render/close-fx.js';
import { closePiece } from '../client/js/render/close-art.js';
import { heldCatch } from '../client/js/render/close-catch.js';
import { DIVE_SPECIES, canHandCatch } from '../shared/dive-catch.js';

function rig(t,aspect=16/9){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(aspect<1?80:63,aspect,.08,100);
  camera.position.set(11,9,-7);camera.rotation.set(1.56,.7,.1,'YXZ');camera.updateMatrixWorld();
  const fx=new CloseFX(scene),app={stage:{camera},agents:{chars:{}}};
  const pose={melee:{weapon:'reefknife',action:'idle',side:'R',ready:1,u:0}};
  const draw=(fp=true,time=2,phase=0)=>fx.draw(app,{index:9,pose,phase},fp,time,.016);
  t.after(()=>fx.dispose());
  return {fx,app,pose,draw,camera};
}

test('gloves and blades share finished buffers, not poses; Reef and Trench have distinct grinds',()=>{
  const lengths=[];
  for(const key of ['glove','reefknife','tideknife']){
    const a=closePiece(key),b=closePiece(key),g=a.geometry;
    assert.notEqual(a,b);
    assert.equal(g,b.geometry);assert.equal(a.material,b.material);
    for(const attr of ['position','normal','color','aCoat']){
      assert.equal(g.attributes[attr].count,g.attributes.position.count);
      assert.ok(g.attributes[attr].array.every(Number.isFinite));
    }
    assert.ok(g.index.count/3<6000);
    if(key==='glove'){
      a.morphTargetInfluences[0]=1;
      assert.equal(b.morphTargetInfluences[0],0);
    }else{
      g.computeBoundingBox();lengths.push(g.boundingBox.max.y);
      assert.ok(g.boundingBox.min.y<-.06);
    }
  }
  assert.ok(lengths[1]>lengths[0] && lengths[0]>.20);
});

test('both punches and the cutting edge cross the eye ray on contact, even looking straight up',t=>{
  for(const aspect of [.52,16/9]){
    const {fx,pose,camera,draw}=rig(t,aspect);
    const m=pose.melee;
    draw();
    assert.ok(fx.knife.localToWorld(new THREE.Vector3(0,.13,0)).project(camera).x>.1);
    m.action='slash';m.u=.4;draw();
    const hit=fx.knife.localToWorld(new THREE.Vector3(0,.138,.018)).project(camera);
    assert.ok(Math.hypot(hit.x,hit.y)<.02);
    m.action='punch';m.weapon='fists';
    for(const side of ['R','L']){
      m.side=side;draw();
      const glove=side==='L'?fx.left:fx.right;
      const pos=glove.getWorldPosition(new THREE.Vector3()).project(camera);
      assert.ok(Math.hypot(pos.x,pos.y)<.04);
      assert.ok(glove.position.z<-.65);
      assert.equal(fx.knife,null);
    }
  }
});

test('both actual tips lead the stab and both cutting arcs descend through the sight',t=>{
  for(const aspect of [.52,.8,1,4/3,16/9]){
    const {fx,pose,draw,camera}=rig(t,aspect);
    const m=pose.melee, v=THREE.Vector3;
    for(const weapon of ['reefknife','tideknife']){
      const trench=weapon==='tideknife';
      Object.assign(m,{action:'stab',weapon,u:.4});
      draw();
      const point=fx.knife.localToWorld(new v(0,trench?.242:.222,trench?-.015:-.005));
      const handle=fx.right.getWorldPosition(new v());
      const forward=camera.getWorldDirection(new v());
      assert.ok(point.clone().sub(handle).dot(forward)>.19);
      const screen=point.project(camera);
      assert.ok(Math.hypot(screen.x,screen.y)<1e-6);
      for(const backhand of [false,true]){
        Object.assign(m,{action:'slash',backhand});
        const edge=u=>{
          m.u=u;draw();
          assert.equal(fx.knife.position.length(),0,'handle remains seated through the roll');
          return fx.knife.localToWorld(new v(0,.138,trench?.020:.018)).project(camera);
        };
        const w=edge(.24),hit=edge(.4),f=edge(.56),s=backhand?-1:1;
        assert.ok(w.x*s>.48 && f.x*s<-.48 && w.y>.4 && f.y<-.4);
        assert.ok(Math.hypot(hit.x,hit.y)<1e-6);
      }
    }
  }
});
test('the backhand rolls the whole arm thumb-left and keeps the tip above and left of the fist',t=>{
  const V=THREE.Vector3;
  for(const aspect of [.45,.52,1,16/9,2.16]){
    const {fx,pose,draw,camera}=rig(t,aspect);
    for(const weapon of ['reefknife','tideknife']){
      const trench=weapon==='tideknife';
      for(const u of [.2,.24,.28,.32,.36,.4]){
        Object.assign(pose.melee,{action:'slash',backhand:true,weapon,u});
        draw(true,2+u,u);
        // A rotated prop alone would leave the glove and watch facing the wrong way.
        const thumb=new V(0,1,0).applyQuaternion(fx.right.quaternion);
        const band=fx.view.getObjectByName('pelagic-band');
        assert.ok(thumb.x<-.12);
        assert.ok(thumb.dot(new V(1,0,0).applyQuaternion(band.quaternion))>.999);
        const grip=fx.right.getWorldPosition(new V()).project(camera);
        const tip=fx.knife.localToWorld(new V(0,trench?.242:.222,trench?-.015:-.005)).project(camera);
        assert.ok((tip.x-grip.x)*aspect<-.05 && tip.y>grip.y+.05);
        assert.ok(tip.x>-1 && tip.y<1,'wind-up stays inside the mask');
      }
    }
  }
});

test('the tip leads the fist and the sharp edge faces the stroke, with the sleeve clear of the lens',t=>{
  for(const aspect of [.52,.8,1,4/3,16/9]){
    const {fx,pose,draw,camera}=rig(t,aspect);
    const m=pose.melee,axis=new THREE.Vector3(),point=axis.clone(),rotation=new THREE.Quaternion();
    for(const weapon of ['reefknife','tideknife'])for(const backhand of [false,true]){
      const trench=weapon==='tideknife';
      Object.assign(m,{action:'slash',backhand,weapon});
      for(let i=0;i<=50;i++){
        m.u=i/50;draw(true,2+m.u,m.u);
        const sleeve=fx.view.children.find(c=>c.name==='pelagic-sleeve' &&
          c.position.equals(fx.view.getObjectByName('pelagic-band').position));
        // The arm now bends. Check actual vertices near the lens, not
        // the endpoint of the old straight 455 mm tube.
        const surface=sleeve.geometry.attributes.position;
        for(let j=0;j<surface.count;j++){
          const p=axis.fromBufferAttribute(surface,j).applyQuaternion(sleeve.quaternion).add(sleeve.position);
          if(p.z<-.105 || p.z>=0)continue;
          assert.ok(p.x>.02,'upper arm stays to the right of the nose');
          p.project(camera);
          assert.ok(p.x>1 || Math.abs(p.y)>1,'upper arm outside frame at near plane');
        }
        if(i===0||i===50)assert.ok(fx.knife.quaternion.w===1,'guard resets the grip');
        if(i<16||i>24)continue;
        rotation.multiplyQuaternions(fx.right.quaternion,fx.knife.quaternion);
        point.set(0,trench?.242:.222,trench?-.015:-.005).applyQuaternion(rotation);
        assert.ok(-point.z>.085,'tip in front through contact');
        axis.set(0,0,1).applyQuaternion(rotation);
        assert.ok(axis.x*(backhand?1:-1)*.86-axis.y*.51>.28,'bevel, not spine, leads');
        if(i===20)assert.ok(axis.x*(backhand?1:-1)>.2);
      }
    }
  }
});

test('close glove +Z stays coaxial with the cuff and sleeve through both attacks',t=>{
  for(const aspect of [.52,16/9]){
    const {fx,pose,draw,camera}=rig(t,aspect);
    const m=pose.melee;
    pose.fins={drive:1,side:-1};
    for(const [weapon,side] of [['reefknife','R'],['tideknife','R'],['fists','R'],['fists','L']]){
      const slash=weapon!=='fists';
      Object.assign(m,{weapon,side,action:slash?'slash':'punch'});
      const arc=[];
      for(let i=0;i<=50;i++){
        m.u=i/50;draw(true,2+m.u,m.u);
        if(slash){
          arc.push(fx.knife.localToWorld(new THREE.Vector3(0,.138,weapon==='tideknife'?.020:.018)).project(camera));
          assert.ok(fx.left.position.distanceTo(fx.right.position)>.15,'off hand clears the sweep');
        }
        for(const sign of [1,-1]){
          const hand=sign>0?fx.right:fx.left;
          const glove=fx.view.getObjectByName(sign>0?'right-close-glove':'left-close-glove');
          const cuff=fx.view.getObjectByName(sign>0?'pelagic-band':'pelagic-cuff');
          const sleeve=fx.view.children.find(c=>c.name==='pelagic-sleeve' && c.position.equals(cuff.position));
          const wrist=new THREE.Vector3(-.018,-.003,-.08);
          assert.ok(glove.localToWorld(wrist).distanceTo(cuff.getWorldPosition(new THREE.Vector3()))<1e-7);
          assert.ok(glove.position.equals(hand.position) && glove.quaternion.equals(hand.quaternion));
          for(const piece of [sleeve,cuff]){
            assert.ok(piece.getWorldDirection(new THREE.Vector3()).dot(glove.getWorldDirection(new THREE.Vector3()))>1-1e-9);
          }
        }
      }
      if(slash){
        assert.ok(arc[10].x>.55 && arc[28].x<-.55,'cuts across both sides of the mask');
        assert.ok(arc[19].x>0 && arc[21].x<0 && Math.hypot(arc[20].x,arc[20].y)<1e-7);
      }
    }
  }
});

test('swim phase drives a full free stroke and a short counterstroke without releasing the knife',t=>{
  const {fx,pose,draw}=rig(t);
  pose.fins={drive:1,side:1};
  draw(true,2,.25);
  const L=fx.left.position.clone(),R=fx.right.position.clone();
  draw(true,2,.75);
  const paddle=R.distanceTo(fx.right.position);
  assert.ok(paddle>.03 && paddle<.09);
  assert.ok(L.distanceTo(fx.left.position)>.16);
  assert.ok(fx.view.getObjectByName('left-close-glove').morphTargetInfluences[0]>.75);
  assert.ok(fx.view.getObjectByName('right-close-glove').morphTargetInfluences[0]<.1);
  assert.ok(fx.knife.parent===fx.right && fx.knife.position.length()===0);
  Object.assign(pose.melee,{action:'grab',weapon:'fists',u:.52,fish:{species:'dart',span:.31}});
  draw(true,2,.25);
  assert.ok(L.distanceTo(fx.left.position)<1e-7);
  const grip=fx.right.position.clone();
  draw(true,2,.75);
  assert.ok(L.distanceTo(fx.left.position)>.16 && grip.distanceTo(fx.right.position)<1e-7);
});

test('the larger catch stays in the right grip with the left palm cupping it from below',t=>{
  for(const aspect of [.52,16/9]){
    const {fx,pose,draw,camera,app}=rig(t,aspect);
    app.agents.chars.suits={meleeMount(id,side,out){
      assert.equal(side,'R');out.makeTranslation(2,3,4);return true;
    }};
    const m=pose.melee={action:'grab',weapon:'fists',side:'R',ready:1,u:.21,twoHand:true};
    draw();
    assert.ok(!fx.catch);
    for(const span of [.36,.50]){
      m.fish={species:'perch',span};
      for(const u of [.24,.38,.52,.71]){
        m.u=u;draw(true,2+u,u);
        const {mesh}=fx.catch;
        assert.ok(mesh.parent===fx.right);
        const under=fx.right.worldToLocal(fx.left.getWorldPosition(new THREE.Vector3()));
        assert.ok(under.y>mesh.position.y && under.x>mesh.position.x);
        assert.ok(fx.left.position.y<fx.right.position.y-.045 && fx.left.position.x<0);
        const centre=mesh.getWorldPosition(new THREE.Vector3()).project(camera);
        assert.ok(Math.hypot(centre.x,centre.y)<.25);
        for(const end of [-.45,.45]){
          const hit=mesh.localToWorld(new THREE.Vector3(0,0,end)).project(camera);
          assert.ok(Math.abs(hit.x)<1 && Math.abs(hit.y)<1);
        }
      }
      draw(false);
      const {mesh}=fx.catch;
      assert.ok(mesh.parent===fx.right && mesh.visible && fx.right.visible);
      assert.ok(mesh.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(2,3,4))<.08);
    }
  }
});

test('prefer the suit grip, fall back to bare hands and clear world transforms on changing view',t=>{
  const {fx,app,pose,draw}=rig(t);
  const chars=app.agents.chars,log=[];
  chars.suits={meleeMount(id,side,out){
    log.push(['suit',id,side]);
    out.makeRotationX(.73).scale(new THREE.Vector3(2,2,2)).setPosition(9,8,7);
    return true;
  }};
  chars.meleeMount=(id,side,out)=>{
    log.push(['bare',id,side]);
    out.makeTranslation(5,4,3);return true;
  };
  draw(false);
  assert.deepEqual(log,[['suit',9,'R']]);
  assert.deepEqual(fx.knife.getWorldPosition(new THREE.Vector3()).toArray(),[9,8,7]);
  draw();
  assert.ok(fx.right.position.length()<.6);
  assert.ok(fx.right.scale.distanceTo(new THREE.Vector3(1,1,1))<1e-6);
  chars.suits.meleeMount=()=>false;
  draw(false);
  assert.deepEqual(log.at(-1),['bare',9,'R']);
  assert.equal(fx.view.visible,false);
  assert.deepEqual(fx.knife.getWorldPosition(new THREE.Vector3()).toArray(),[5,4,3]);
  delete chars.meleeMount;
  draw(false);assert.equal(fx.right.visible,false);
  pose.melee=null;
  draw();assert.equal(fx.root.visible,false);
});

test('only the right palm owns the struggling catch, from contact to stow',t=>{
  const {fx,pose,draw,app}=rig(t);
  const m=pose.melee={action:'grab',side:'R',weapon:'fists',u:.23,ready:1,fish:{species:'perch',span:.31}};
  app.agents.chars.meleeMount=(id,side,out)=>{
    assert.equal(side,'R');out.makeTranslation(2,3,4);return true;
  };
  draw();assert.ok(!fx.catch);
  m.u=.24;draw();
  const {mesh}=fx.catch;
  assert.ok(mesh.parent===fx.right);
  const p=mesh.geometry.attributes.position;
  const before=p.array.slice();
  m.u=.55;draw(false,2.13);
  assert.equal(fx.catch.mesh,mesh);
  assert.ok(mesh.position.length()<.05);
  assert.ok(new THREE.Vector3(0,0,1).applyQuaternion(mesh.quaternion).y>.97);
  let tail=0,fin=0;
  for(let i=0;i<p.count;i++){
    if(before[3*i+2]<-.4)tail=Math.max(tail,Math.abs(p.getX(i)-before[3*i]));
    if(before[3*i+2]>0)fin=Math.max(fin,Math.abs(p.getY(i)-before[3*i+1]));
  }
  assert.ok(tail>.03 && fin>.01);
  let disposed=false;
  mesh.geometry.addEventListener('dispose',()=>disposed=true);
  m.u=.86;draw();
  assert.ok(disposed);assert.equal(mesh.parent,null);
  m.action='idle';m.ready=.8;draw();
  assert.equal(fx.root.visible,false);
  m.action='punch';draw();
  assert.equal(fx.root.visible,true);
});

test('a reef catch borrows paint, never school animation buffers or disposal',()=>{
  const source=heldCatch({},'blue'),geometry=source.mesh.geometry;
  const atlas=new THREE.Texture(),before=geometry.attributes.position.array.slice();
  let disposed=false;
  atlas.addEventListener('dispose',()=>disposed=true);
  const blue={geometry,material:{uniforms:{ink:{value:atlas}}}};
  const held=heldCatch({oceanLife:{batches:{blue}}},'blue');
  assert.equal(held.mesh.material.map,atlas);
  held.animate(2.1,.88);
  assert.notDeepEqual(held.mesh.geometry.attributes.position.array,before);
  assert.deepEqual(geometry.attributes.position.array,before);
  held.dispose();
  assert.equal(disposed,false);
  source.dispose();atlas.dispose();
});

test('all hand-catchable species provide finite posed anatomy',()=>{
  for(const {id,min} of DIVE_SPECIES){
    if(!canHandCatch(id,min))continue;
    const catchArt=heldCatch({},id);
    catchArt.animate(3.2,.9);
    for(const attr of ['position','normal','color']){
      assert.ok(catchArt.mesh.geometry.attributes[attr].array.every(Number.isFinite),id);
    }
    catchArt.dispose();
  }
});
