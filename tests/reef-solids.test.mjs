// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ReefSolids } from '../client/js/render/reef-solids.js';
import { ventColonies } from '../client/js/render/vent-colonies.js';
import { helm, finDrive, swimSlide, bodyGap, diveWaypoint, followDive, limitDive } from '../client/js/player/swim-dynamics.js';
import { coastalGlide } from '../client/js/render/coastal-glide.js';

const unit=new THREE.BoxGeometry(1,1,1);
const piece=(props={})=>({name:'stone',x:0,y:0,z:0,scale:1,sy:1,sz:1,yaw:0,...props});
function tank(props){
  const s=new ReefSolids();
  s.add(0,piece(props),unit);return s;
}

test('oriented reef hull: inverse-scale contact normal, signed clearance, bin edges and unloading',()=>{
  const s=new ReefSolids(),n={};
  const q=piece({x:-5,z:5,scale:2,sy:-5,sz:1,yaw:Math.PI/4});
  s.add(q,q,unit);
  const d=1.25/Math.sqrt(2);
  assert.ok(Math.abs(s.nearest(-5+d,0,5-d,1,n)-.25)<1e-6);
  assert.ok(n.x>.706 && n.z<-.706 && n.object===q);
  assert.equal(s.distance(-5,0,5,1),0);
  assert.ok(Math.abs(s.nearest(-5,-2.75,5,1,n)-.25)<1e-6);
  assert.equal(n.y,-1);
  s.remove(q);assert.equal(s.grid.size,0);
  assert.equal(s.distance(-5,0,5,4),4);
});

test('individual quartz pinnacles fit positive and hanging growth on both detail tiers',()=>{
  for(const lite of [true,false]){
    const s=new ReefSolids(),{spire}=ventColonies(lite);
    const v=new THREE.Vector3();
    for(const sy of [5,-5]){
      const q=piece({name:'spire',x:3.4,z:11.5,scale:1.77,sy,sz:1.3,yaw:.62});
      s.plant({plants:[q,piece({name:'grass'})]},{spire:{geometry:spire}});
      const mat=new THREE.Matrix4().makeRotationY(q.yaw).scale(new THREE.Vector3(q.scale,sy,q.sz)).setPosition(q.x,q.y,q.z);
      const a=spire.attributes.position;
      for(let i=0;i<a.count;i+=5){
        v.fromBufferAttribute(a,i).applyMatrix4(mat);
        assert.ok(s.distance(v.x,v.y,v.z,.4)<.0001);
      }
      assert.ok(s.distance(q.x+.99,sy*.97,q.z,.5)>.25,'gaps near the tops are open');
    }
    assert.equal(s.count,2);
  }
});

test('terrain near pools follow the actual rendered transform and release stale buffers',()=>{
  const s=new ReefSolids(),group=new THREE.Group();
  const im=new THREE.InstancedMesh(unit,new THREE.MeshBasicMaterial(),2);
  const t={params:{seaLevel:0},pools:[{kind:'coralBrain',band:'near',im}]};
  group.add(im);
  im.setMatrixAt(0,new THREE.Matrix4().makeTranslation(5,-5,5));
  im.setMatrixAt(1,new THREE.Matrix4().makeTranslation(5,4,5));
  s.terrain(t);s.terrain(t);
  assert.equal(s.count,1);assert.equal(s.distance(5,-5,5,.5),0);
  im.setMatrixAt(0,new THREE.Matrix4().makeTranslation(7,-5,5));
  im.instanceMatrix.needsUpdate=true;
  s.terrain(t);assert.equal(s.distance(5,-5,5,.5),.5);
  group.remove(im);t.pools=[];s.terrain(t);
  assert.equal(s.grid.size,0);assert.equal(s.count,0);
});

test('the mask and fin sweep stop before a thin face, even on a long frame, while tangential speed survives',()=>{
  const s=tank({scale:8,sy:5,sz:.037});
  for(const dir of [1,-1]){
    const from={x:0,y:0,z:-2*dir},to={x:1.39,y:.25,z:2*dir};
    assert.equal(swimSlide(s,from,to,0,0),true);
    assert.ok(to.z*dir<-.95);
    assert.ok(Math.abs(to.x-1.39)<1e-5 && Math.abs(to.y-.25)<1e-5);
    assert.ok(bodyGap(s,to,0,0)>=-.0001);
    const away={...to,z:to.z-dir*.47};
    assert.equal(swimSlide(s,to,away,0,0),false);
  }
});

test('vertical dives, ascents and a companion making a detour cannot tunnel through a solid',()=>{
  const bed=tank({scale:5,sy:.15,sz:5});
  for(const dir of [1,-1]){
    const from={x:0,y:dir*2,z:0},to={...from,y:-from.y};
    assert.ok(swimSlide(bed,from,to,0,dir*1.35));
    assert.ok(dir*to.y>.95);
  }
  const obstacle=tank({scale:1,sy:4,sz:1});
  let b={x:0,y:0,z:-2};
  for(let i=0;i<150;i++){
    const q={x:b.x+(0-b.x)*.018,y:0,z:b.z+.065};
    swimSlide(obstacle,b,q,0,0,{auto:true});
    assert.ok(bodyGap(obstacle,q,0,0)>=-.001);
    b=q;
  }
  assert.ok(b.z>1.6);
});

test('turns have a speed limit, wrap continuously, and use the same body-relative inputs on a phone',()=>{
  for(const hz of [20,30,60,120]){
    const p={diving:true,yaw:0};
    let turn=0;
    for(let i=0;i<2*hz;i++){
      const old=p.yaw;helm(p,Math.PI,1/hz);
      assert.ok(Math.abs(p.yaw-old)*hz<3.55);
      const f=finDrive(p,1/hz,1,1,0,.4);
      turn=Math.max(turn,Math.abs(f.turn));assert.equal(f.tilt,.4);
    }
    assert.ok(Math.abs(p.yaw-Math.PI)<.005 && turn>.84);
    assert.ok(p.fins.side>.48 && p.fins.lift>.49);
    for(let i=0;i<hz;i++)finDrive(p,1/hz,0,0,2);
    assert.ok(p.fins.back>.97);
    helm(p,-Math.PI+.04,1/hz);
    assert.ok(p.yaw>=Math.PI-.001);
  }
});

test('the legacy coastal turtle clears a ledge and resumes the original route with no pivot',()=>{
  const s=tank({x:3,y:-2,scale:2,sy:1,sz:4});
  const atlas={solids:s,ground:{height:()=>-6},section:()=>null};
  const sp={behaviour:'cruise',speed:1.5,size:1.1},m={z:0,yaw:0};
  for(let j=0;j<210;j++){
    m.x=.05*j;m.y=-2;m.pitch=m.roll=0;
    coastalGlide(m,sp,atlas,0,j/30,1/30);
    if(j>=40 && j<80)assert.ok(m.y>-1.47);
    assert.equal(m.yaw,0);
  }
  assert.ok(Math.abs(m.y+2)<.01);
});

test('a diving companion holds its shoulder around a pillar and picks the route back up',()=>{
  const solids=tank({sy:5}),atlas={solids,ground:{height:()=>-9},section:()=>null};
  const a=new THREE.Vector3(0,0,-3.6),goal=new THREE.Vector3(0,0,3.5),d={yaw:0,diving:true};
  const dt=1/30;
  const first=diveWaypoint(d,atlas,a,goal,4,dt);
  assert.notEqual(first,goal);
  assert.equal(diveWaypoint(d,atlas,a,{...goal,x:.007},4,dt),first);
  let margin=Infinity;
  for(let i=0;i<145;i++){
    const via=diveWaypoint(d,atlas,a,goal,4,dt);
    const prior=a.clone();
    followDive(d,a,via,Math.min(4.7,4.3*a.distanceTo(via)),dt);
    helm(d,Math.atan2(via.x-a.x,via.z-a.z),dt);
    swimSlide(solids,prior,a,d.yaw,0,{auto:true});
    margin=Math.min(margin,bodyGap(solids,a,d.yaw,0));
  }
  assert.ok(margin>-.005,'torso, head and fins clear the hull');
  assert.ok(a.distanceTo(goal)<.05);
  assert.equal(d.detour,null);
});

test('submerged followers coast through a reversal but cannot cross a buried cave wall',()=>{
  const a={x:0,y:-4,z:0},d={};
  for(let i=0;i<20;i++)followDive(d,a,{x:5,y:-4,z:0},4,1/30);
  const prior={...a};
  followDive(d,a,{x:-5,y:-4,z:0},4,1/30);
  assert.ok(a.x>prior.x);
  const rib={ceiling:-Infinity,top:0};
  const atlas={ground:{height:()=>-9},section:()=>rib};
  assert.equal(limitDive(atlas,prior,a,5),false);
  assert.deepEqual(a,prior);
  rib.ceiling=-2.98;
  a.y=-3.8;
  assert.ok(limitDive(atlas,prior,a,5));
  assert.equal(a.y,-3.89);
});
