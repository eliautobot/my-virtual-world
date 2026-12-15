// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { feeding, podPose, PODS } from '../client/js/render/whale-routes.js';
import { mouthPath, crossing, seedSchool, KrillBanks } from '../client/js/render/krill.js';

const site=(kind,bloom=.5)=>({kind,x:128,z:-128,sea:0,phase:.41,start:4,angle:-.67,
  sign:-1,ratio:.89,limit:PODS[kind].dive,bloom});

test('only rorquals lunge; lean routes skip dives but never two in succession',()=>{
  for(const kind of ['orca','spinner','bottlenose']){
    const s=site(kind);
    for(let i=0;i<100;i++){
      assert.equal(feeding(s,i),null);
      assert.equal(podPose(s,0,i).feedTime,undefined);
    }
  }
  for(const kind of ['bluewhale','humpback']){
    for(let i=0;i<10;i++){
      const t=(i+.5)*PODS[kind].period;
      assert.equal(!!feeding(site(kind,0),t),!(i%2));
      assert.ok(feeding(site(kind,1),t));
    }
  }
});
for(const kind of ['bluewhale','humpback']){
  const s=site(kind),f=feeding(s,PODS[kind].period/2);
  const at=t=>podPose(s,0,t+f.center);
  test(kind+': accelerates on approach, banks and brakes without reversing, then filters',()=>{
    const speed=t=>new THREE.Vector3().copy(at(t+.01)).sub(at(t)).length()*100;
    assert.ok(speed(-2.5)>speed(-7)*1.7);
    assert.ok(speed(3)<speed(-7)*.65);
    assert.ok(Math.abs(at(0).roll)>.25);
    for(let t=-8;t<8;t+=.05)assert.ok(speed(t)>.5);
    assert.equal(at(0).action,'Engulfing krill');
    assert.equal(at(0).feedTime,2.5);
    assert.equal(at(3).action,'Filtering');
    assert.equal(at(7).mode,'Travel');
  });
  test(kind+': deterministic swept mouth, central catch and lateral escape on both graphics tiers',()=>{
    const path=mouthPath(s,f),hit=new THREE.Vector3();
    crossing(path,new THREE.Vector3(),hit);
    assert.ok(hit.caught && Math.abs(hit.time)<.01 && hit.z<0);
    crossing(path,new THREE.Vector3(5,0,0),hit);
    assert.ok(!hit.caught && hit.x>0);
    const make=n=>{
      const pos=new Float32Array(n*3),moves=new Float32Array(n*4);
      const caught=seedSchool(path,f.seed,pos,moves);
      assert.ok(caught>n*.15 && caught<n*.85);
      assert.ok(pos.every(Number.isFinite) && moves.every(Number.isFinite));
      return [pos,moves];
    };
    const low=make(6500),high=make(21500);
    for(let i=0;i<2;i++)assert.deepEqual(low[i],high[i].subarray(0,low[i].length));
    const group=new THREE.Group(),banks=new KrillBanks(group,true,{value:1});
    const frame=t=>{
      banks.begin({getDrawingBufferSize:v=>v.set(430,820)});
      banks.visit(s,feeding(s,f.center+t),path.center);
    };
    banks.begin({getDrawingBufferSize:v=>v.set(430,820)});
    banks.visit(s,feeding(s,f.center-20),path.center,false);
    assert.ok(banks.nearest.center.distanceTo(path.center)<.001);
    assert.equal(group.children.length,0);
    frame(-3);frame(0);frame(3);
    assert.equal(banks.nearest,null);
    assert.equal(group.children.length,1);
    const cloud=group.children[0];
    assert.ok(cloud.visible && cloud.position.distanceTo(path.center)<.001);
    assert.equal(cloud.geometry.attributes.position.count,6500);
    frame(17);assert.equal(cloud.visible,false);
  });
}
