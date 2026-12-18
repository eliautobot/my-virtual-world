// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Group, Matrix4, Vector3 } from 'three';
import { DiveSuits } from '../client/js/render/char-dive.js';
import { pivot } from '../shared/crowd-tuning.js';
import { app, sub, rotv, len, dot, mul, nrm } from '../shared/motion-math.js';
import { CloseFX } from '../client/js/render/close-fx.js';
import { meleeFrame } from '../client/js/render/swim-melee.js';
import { swimPose, swimRow } from '../client/js/render/swim-poses.js';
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
for (const kind of ['m15','f01']) {
  const rig=poseRig(model(kind));
  // Measure the actual middle knuckle rather than an arbitrary hand-bone
  // axis (the two bind stances differ by more than sixty degrees).
  const middle=h=>pivot(rig.d.tex.image.data,rig.d.man.anim.frames,65,h+5,h);
  const knuckle={17:middle(17),44:middle(44)};
  const alongHand=(p,h)=>nrm(sub(app(p.M[h],knuckle[h]),p.at(h)));
  const straight=(p,h)=>assert.ok(dot(alongHand(p,h),nrm(sub(p.at(h),p.at(h-1))))>.9999,
    'knuckles in line with forearm');
  test(kind+' punches on alternating shoulders and cuts across the sight line, returning to guard',()=>{
    for(const name of ['swim_idle','swim','swim_under','swim_hover','swim_dive']){
      const tilt=name==='swim_dive'?1.12:0;
      const fins={tilt,drive:.74,turn:.22,side:-.4};
      const forward=[0,-Math.sin(tilt),Math.cos(tilt)];
      const along=(p,j)=>dot(p.at(j),forward);
      for(const [action,side,weapon] of [['punch','L','fists'],['punch','R','fists'],['slash','R','reefknife'],['slash','R','tideknife']]){
        const pose=(u,ready=1)=>swimPose(rig,name,.31,{fins,tilt,melee:{action,side,u,ready,weapon}});
        const hand=side==='R'?44:17, guard=pose(0), wind=pose(.16), contact=pose(.4);
        assert.deepEqual(pose(0,0).M,swimPose(rig,name,.31,fins).M);
        assert.deepEqual(guard.M,pose(1).M);
        assert.ok(along(contact,hand)-along(wind,hand)>.17,'reaches by contact');
        assert.ok(along(contact,hand-2)-along(wind,hand-2)>.06,'shoulder follows through');
        straight(pose(.18,.58),hand);
        if(action==='slash'){
          assert.ok(pose(.58).at(hand)[0]-wind.at(hand)[0]>.48);
          assert.ok(wind.at(hand)[0]<-.24 && pose(.58).at(hand)[0]>.045);
          const edge=u=>{
            const grip=meleeFrame(mul(pose(u).M[44],rig.d.grips.R),false,false);
            return grip.base[0]+grip.thumb[0]*(weapon==='reefknife'?.222:.242);
          };
          assert.ok(edge(.32)<-.06 && Math.abs(edge(.4))<.12 && edge(.48)>.06);
        } else {
          assert.ok(dot(alongHand(contact,hand),forward)>.9);
          assert.ok(contact.melee[side]>1);
        }
        let prev=guard;
        for(let i=1;i<=32;i++){
          const p=pose(i/32);
          straight(p,17);straight(p,44);
          for(const j of [15,16,42,43]){
            assert.ok(len(sub(app(p.M[j],p.J[j+1]),p.at(j+1)))<.001,'links meet');
            assert.ok(dot(rotv(prev.M[j],Z),rotv(p.M[j],Z))>.69,'no sleeve flip');
          }
          prev=p;
        }
      }
    }
  });

  test(kind+' thrusts out and cuts a descending X without folding the wrist',()=>{
    for(const name of ['swim_under','swim_idle','swim_hover','swim_dive']){
      const tilt=name==='swim_dive'?.91:0;
      const up=[0,Math.cos(tilt),Math.sin(tilt)], F=[0,-Math.sin(tilt),Math.cos(tilt)];
      for(const weapon of ['reefknife','tideknife']){
        for(const move of ['stab','slash','backhand']){
          const backhand=move==='backhand', action=backhand?'slash':move;
          const path=u=>{
            const p=swimPose(rig,name,.31,{fins:{drive:.85,side:-.72,tilt},tilt,
              melee:{action,backhand,weapon,side:'R',ready:1,u}});
            straight(p,44);straight(p,17);
            const r=meleeFrame(mul(p.M[44],rig.d.grips.R),false,false);
            assert.ok(len(sub(p.at(44),p.at(17)))>.13);
            return r;
          };
          const a=path(.2),b=path(.6),hit=path(.4);
          assert.deepEqual(path(0),path(1));
          if(action==='stab'){
            assert.ok(dot(sub(hit.base,a.base),F)>.16);
            assert.ok(dot(hit.forward,F)>.82);
          }else{
            // Body +X points to the swimmer's left, unlike the mask.
            const edge=q=>q.base.map((x,i)=>x+q.thumb[i]*.138);
            const delta=sub(edge(b),edge(a));
            assert.ok(delta[0]*(backhand?-1:1)>.42);
            assert.ok(dot(delta,up)<-.18);
            assert.ok(Math.abs(edge(hit)[0])<.17);
          }
        }
      }
    }
  });

  test(kind+' carries the knife ahead of the grip and strikes with the bevel on both diagonals',t=>{
    const fx=new CloseFX(new Group());
    t.after(()=>fx.dispose());
    let socket;
    const chars={meleeMount(id,side,out){
      assert.equal(side,'R');
      const y=new Vector3(...socket.thumb),z=new Vector3(...socket.forward);
      out.makeBasis(new Vector3().crossVectors(y,z),y,z).setPosition(...socket.base);
      return true;
    }};
    for(const name of ['swim_idle','swim_under','swim_hover','swim_dive']){
      const tilt=name==='swim_dive'?1:0;
      const forward=new Vector3(0,-Math.sin(tilt),Math.cos(tilt));
      for(const weapon of ['reefknife','tideknife'])for(const backhand of [false,true]){
        const motion=new Vector3(backhand?-.84:.84,-.54*Math.cos(tilt),-.54*Math.sin(tilt));
        for(const u of [.32,.4,.48]){
          const melee={action:'slash',weapon,backhand,side:'R',ready:1,u};
          const p=swimPose(rig,name,.31,{fins:{drive:.8,side:-.7,tilt},tilt,melee});
          socket=meleeFrame(mul(p.M[44],rig.d.grips.R),false,false);
          fx.draw({agents:{chars}},{index:1,pose:{melee}},false,u,.016);
          const trench=weapon==='tideknife';
          const tip=fx.knife.localToWorld(new Vector3(0,trench?.242:.222,trench?-.015:-.005));
          const offset=tip.sub(new Vector3(...socket.base));
          if(backhand && u===.32){
            // Body +X is screen-left. Check the glove as well as the actual point.
            assert.ok(socket.thumb[0]>0 && offset.x>.06);
            assert.ok(offset.y*Math.cos(tilt)+offset.z*Math.sin(tilt)>.05);
          }
          const lead=offset.dot(forward);
          assert.ok(lead>(u===.4?.095:.045));
          assert.ok(fx.knife.getWorldDirection(new Vector3()).dot(motion)>.4);
        }
      }
    }
  });

  test(kind+' paddles with the free hand, counterstrokes with a blade and settles when still',()=>{
    const travel=(drive,side,grab)=>{
      const melee=grab ? {action:'grab',weapon:'fists',side:'R',u:.58,fish:{span:.31}} :
        {action:'idle',weapon:'reefknife'};
      const poses=Array.from({length:20},(_,i)=>swimPose(rig,'swim_kick',i/20,
        {fins:{drive,side,tilt:.23},tilt:.23,melee}));
      if(!grab)for(const p of poses)straight(p,44);
      if(side||drive)assert.ok(poses.every(p=>p.melee.L<.15));
      const span=j=>Math.max(...poses.flatMap(p=>poses.map(q=>len(sub(p.at(j),q.at(j))))));
      return [span(17),span(44)];
    };
    assert.ok(travel(0,0,false).every(d=>d<.08));
    for(const [drive,side] of [[1,0],[0,1],[0,-1]]){
      const [free,blade]=travel(drive,side,false);
      assert.ok(free>.26 && blade>.1 && blade<free*.68);
      const [stroke,held]=travel(drive,side,true);
      assert.ok(stroke>.26 && held<.07);
    }
  });

  test(kind+' catches in the right hand, with left support only for medium fish',()=>{
    for(const twoHand of [false,true]){
      const pose=u=>({fins:{drive:.85},tilt:0,melee:{action:'grab',side:'R',weapon:'fists',u,twoHand,
        fish:u>=.24&&u<.86 ? {span:twoHand?.46:.31} : null}});
      const at=u=>swimPose(rig,'swim_under',.27,pose(u));
      const open=at(.18),reach=at(.24),hold=at(.58);
      assert.ok(reach.at(44)[2]-at(0).at(44)[2]>.12);
      assert.ok(open.melee.R<.1 && hold.melee.R>.45 && hold.melee.R<.7);
      const rows={count:0,uniform:{}}, hands={};
      swimRow(rows,rig.d,'swim_under',.27,pose(.58),null,0,0,hands);
      const data=rows.uniform.value.image.data;
      const {mountL:L,mountR:R}=hands;
      for(const {thumb,forward} of [L,R]){
        assert.ok(Math.abs(dot(thumb,forward))<1e-6);
        assert.ok(Math.abs(len(thumb)-1)<1e-6 && Math.abs(len(forward)-1)<1e-6);
      }
      assert.ok(R.thumb[0]>.9 && R.forward[2]>.8);
      const palm=h=>rotv(mul(hold.M[h],rig.d.grips[h===44?'R':'L']),Z);
      assert.ok(palm(44)[1]<-.8);
      if(twoHand){
        assert.ok(len(sub(L.base,R.base))<.21 && L.base[1]<R.base[1]);
        assert.ok(palm(17)[1]>.8 && dot(sub(L.base,R.base),R.thumb)>.08);
      }else assert.ok(len(sub(L.base,R.base))>.32);
      assert.deepEqual(data.subarray(44*12,45*12),Float32Array.from(hold.M[44]));
      assert.notDeepEqual(data.subarray(46*12,47*12),Float32Array.from(hold.M[46]));
      assert.deepEqual(at(1).M,at(0).M);
      rows.uniform.value.dispose();
    }
  });
}

test('two divers get distinct rigid world sockets on the final blended gloves; no stale mounts',()=>{
  const suits=new DiveSuits(new Group()),m=new Matrix4(),v=new Vector3();
  for(const [app,kind,kit] of [[8,'m15','deep'],[11,'f01','scout']]){
    const modelData=model(kind);
    const melee=app===8?{weapon:'reefknife',action:'slash',u:.4}:{weapon:'fists',action:'grab',u:.42,fish:{span:.34}};
    const opts={model:modelData,app,kit,female:app===11,size:[1.17,.83],x:app,y:-3,z:7,yaw:1.33,
      name:'swim_kick',phase:.21,previous:'swim_hover',prevPhase:.66,weight:.35,
      pitch:{fins:{drive:1,tilt:.57},tilt:.45,melee:{...melee,ready:1}}};
    assert.ok(suits.push(opts));
    assert.ok(suits.meleeMount(app,'L',m));
    assert.ok(suits.meleeMount(app,'R',m));
    const bones=suits.pool[suits.n-1].mesh.skeleton.bones;
    const palm=bones[44].matrixWorld;
    const local=v.setFromMatrixPosition(m).applyMatrix4(palm.clone().invert());
    assert.ok(local.z>.01 && local.z<.04 && local.length()<.05);
    assert.ok(Math.abs(m.determinant()-1)<1e-6);
    const thumb=v.set(1,0,0).transformDirection(palm);
    assert.ok(thumb.dot(new Vector3().setFromMatrixColumn(m,1))>.94);
    assert.ok(v.set(0,1,0).transformDirection(palm).dot(new Vector3().setFromMatrixColumn(m,2))>.91);
    if(app===8){
      const fore=bones[43].matrixWorld;
      const wrist=new Vector3(0,-.5,0).applyMatrix4(fore);
      const reach=new Vector3(0,-1,0).transformDirection(fore);
      const knuckles=new Vector3(0,.022,-.012).applyMatrix4(palm);
      assert.ok(knuckles.sub(wrist).normalize().dot(reach)>.9998);
      assert.ok(new Vector3().setFromMatrixColumn(m,2).dot(reach)>.9999);
    }
    const digit=bones[32].matrixWorld;
    assert.ok(v.set(0,.097,0).applyMatrix4(digit).distanceTo(new Vector3(0,.097,0).applyMatrix4(palm))>.05);
  }
  suits.begin();
  assert.equal(suits.meleeMount(8,'R',m),false);
  assert.equal(suits.meleeMount(11,'R',m),false);
  for(const g of suits.patterns.values())g.dispose();
  suits.material.dispose();
});
