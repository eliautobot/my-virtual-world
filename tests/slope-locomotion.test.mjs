// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { follow } from '../client/js/render/slope-fauna.js';
import { bedSample,deepRelief,settle } from '../client/js/render/sea-pig-contact.js';
import { BedPatch } from '../client/js/render/bed-tessellation.js';
import { trenchAnimal } from '../client/js/render/trench-visitors.js';

const atlas={ground:{height:()=>-267},section:()=>null};
function resident(id,phase=0){
  const [length,speed,radius]={
    batfish:[.42,.114,4.2],hatchet:[.158,.153,3.42],
    coelacanth:[1.72,.076,5],lionfish:[.46,.116,2.44],scotoplanes:[.216,.03,.89]
  }[id];
  return {id,length,speed,radius,phase,direction:1,depth:id==='scotoplanes'?267:118,
    originX:0,originZ:0,clock:0,until:0};
}
for(const id of ['batfish','hatchet','coelacanth','lionfish']){
  test(id+': level cruising, smooth stroke clock and no sideways escape snaps',()=>{
    for(const hz of [15,60]){
      const m=resident(id,.75);
      let diver,escape=0,dist=0;
      for(let n=0;n<13*hz;n++){
        const prev={...m};
        if(n===hz*6)diver={x:m.x+.25*Math.sin(m.yaw),z:m.z+.25*Math.cos(m.yaw),y:m.y,speed:1};
        if(n===hz*8)diver=null;
        assert.ok(follow(m,{sea:0},18+n/hz,1/hz,1,diver,atlas,null));
        if(!n)continue;
        const yawChange=Math.abs(m.yaw-prev.yaw)*hz;
        assert.ok(yawChange<(id==='hatchet'?3.55:2.1),id+' angular speed');
        assert.ok(Math.abs(m.bank)<.17);
        if(n<6*hz)assert.ok(Math.abs(m.pitch)<.43);
        const dx=m.x-prev.x,dz=m.z-prev.z;
        assert.ok(Math.abs(dx*Math.cos(m.yaw)-dz*Math.sin(m.yaw))<1e-7);
        dist+=Math.hypot(dx,dz);
        const beat=(m.beat-prev.beat)*hz;
        assert.ok(beat>=.57 && beat<1.46);
        if(m.action==='Fleeing')escape++;
      }
      assert.ok(escape>0 && dist>1);
    }
  });
}
test('sea pig folds at a diver without rotating its planted feet, then resumes grazing',()=>{
  const m=resident('scotoplanes',1.12),dt=1/30;
  let freeze=0,travel=0;
  for(let n=0;n<650;n++){
    const p={...m},d=n>=120&&n<270?{x:m.x+.12,y:m.y+.07,z:m.z}:null;
    assert.ok(follow(m,{},31+n*dt,dt,1,d,atlas,null));
    if(!n)continue;
    const step=Math.hypot(m.x-p.x,m.z-p.z);
    assert.ok(Math.abs(m.yaw-p.yaw)<=1.12*step/m.length+1e-8);
    assert.ok(Math.abs(m.clock-p.clock-step/m.length/.14)<1e-8);
    if(n>210 && d && step===0 && m.alert>.96)freeze++;
    if(n>300)travel+=step;
  }
  assert.ok(freeze>40 && travel>.04);
});

// Exercise both sides of the worker diagonal and several levels of
// adaptive refinement. Compare directly with a raycast on the displaced
// triangles, not the underlying procedural height at the query point.
for(const high of [true,false])test('tube feet follow displaced '+(high?'high':'lite')+' triangles',()=>{
  const g=new T.BufferGeometry(),mat=new T.MeshBasicMaterial({side:T.DoubleSide});
  g.setAttribute('position',new T.Float32BufferAttribute([0,-267,0,1,-267,0,0,-267,1,1,-267,1],3));
  g.setAttribute('normal',new T.Float32BufferAttribute(Array(4).fill([0,1,0]).flat(),3));
  g.setIndex([0,2,1,1,2,3]);g.computeBoundingBox();mat.userData.bedReach={value:0};
  const mesh=new T.Mesh(g,mat),tile={mesh,n:1,S:1,x0:49,z0:2410};
  const eye=new T.Vector3(49.5,-266.87,2410.5);
  const b=tile.bed=new BedPatch(tile,high);
  b.focus(50,2410);
  const actual=mesh.geometry.clone(),p=actual.attributes.position;
  for(let i=0;i<b.vertices;i++)p.setY(i,-267+deepRelief(p.getX(i)+49,-267,p.getZ(i)+2410,1,267));
  const shown=new T.Mesh(actual,mat);
  const ray=new T.Raycaster(),cache=new Map();
  for(let j=1;j<=39;j++){
    const x=(j*.17431)%1,z=(j*.0713)%1;
    ray.set(new T.Vector3(x,-260,z),new T.Vector3(0,-1,0));
    const hit=ray.intersectObject(shown)[0].point.y;
    assert.ok(Math.abs(bedSample(tile,x+49,z+2410,eye,0,cache)-hit)<.00004);
  }
  const m={...resident('scotoplanes'),x:49.5,y:-267,z:2410.5,yaw:.74,dist:.32};
  const pig=trenchAnimal(m.id,!high,high),obj=new T.Mesh(pig.geometry,mat);
  obj.position.copy(m);obj.scale.setScalar(m.length);
  const terrain={bedTiles:new Set([tile]),params:{seaLevel:0}};
  let planted=0,worst=0;
  const vertex=new T.Vector3();
  for(let j=0;j<9;j++){
    pig.animate(j/9,.48,.07,0,j/9);
    const p=pig.geometry.attributes.position;
    const feet=[];
    for(let k=0;k<p.count;k++)if(Math.abs(p.getY(k))<.0001)feet.push(k);
    assert.equal(obj.geometry.userData.soles.length,14);
    const marks=[];
    settle(m,obj,terrain,eye,{put(...args){marks.push(args);}});obj.updateMatrixWorld();
    assert.ok(marks.length>=7 && marks.length<=14);
    for(const [type,x,y,z,r] of marks){
      assert.equal(type,'shade');
      assert.ok(r>0 && r<=.073*m.length);
      assert.ok(Math.abs(y-bedSample(tile,x,z,eye,0,cache))<.001);
    }
    for(const k of feet){
      vertex.fromBufferAttribute(p,k).applyMatrix4(obj.matrixWorld);
      const y=bedSample(tile,vertex.x,vertex.z,eye,0,cache);
      planted++;
      worst=Math.max(worst,Math.abs(vertex.y-y));
    }
  }
  assert.ok(planted>30);
  assert.ok(worst<.002,'largest sole discrepancy: '+worst);
  b.dispose();g.dispose();mat.dispose();actual.dispose();pig.geometry.dispose();
});
