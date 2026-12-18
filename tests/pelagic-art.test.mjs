// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { TideFX } from '../client/js/render/tide-fx.js';
import { viewPart } from '../client/js/render/pelagic-art.js';
import { reefModels, gardenCorals } from '../client/js/render/reef-models.js';

function checkMesh(g, channels, maxTriangles) {
  const n=g.attributes.position.count;
  assert.ok((g.index?.count ?? n)/3 <= maxTriangles, g.name);
  for(const name of ['position','normal','color',...channels]){
    const attr=g.attributes[name];
    assert.equal(attr.count,n,name);
    assert.ok(attr.array.every(Number.isFinite),name);
  }
  if (g.index) assert.ok(g.index.array.every(i=>i<n));
}

test('Tideglass: independently posed meshes share their finish and all static vertex buffers',()=>{
  let mat;
  for(const name of ['shell','dart','right','palm','digits','bareRight','barePalm','cuff']){
    const a=viewPart(name), b=viewPart(name);
    mat??=a.material;
    assert.notEqual(a,b);
    assert.equal(a.material,mat);
    assert.equal(a.geometry,b.geometry);
    checkMesh(a.geometry,['aCoat'],9000);
    if(name==='digits'){
      a.morphTargetInfluences[0]=.78;
      assert.equal(b.morphTargetInfluences[0],0);
    }
  }
});

test('the right sleeve continues past the lower or outer edge of a portrait camera',t=>{
  const fx=new TideFX(new THREE.Scene());
  t.after(()=>fx.dispose());
  const camera=new THREE.PerspectiveCamera(80,430/820,.08,80);
  const actor={local:true,pose:{},line:{state:'idle',ready:0},dir:new THREE.Vector3()};
  const game={stage:{camera},cam:{fpK:1}};
  const {sleeve}=fx.trigger;
  const {position}=sleeve.geometry.attributes;
  const v=new THREE.Vector3();
  for(const pitch of [-.5,0,.7]){
    camera.rotation.set(pitch,.6,0,'YXZ');
    camera.getWorldDirection(actor.dir);
    fx.draw(game,actor,true,5,1/60);
    sleeve.updateWorldMatrix(true,false);
    let beyond=0;
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i);
      v.applyMatrix4(sleeve.matrixWorld).project(camera);
      if(v.z < -1 || v.z > 1)continue;
      if(v.y < -1 || v.x>1)beyond++;
    }
    assert.ok(beyond>24);
  }
});

test('reef colonies retain pigmentation and unit normals at both distances',()=>{
  const n=new THREE.Vector3();
  const habitat=reefModels();
  assert.equal(Object.keys(habitat).length,5);
  for(const {near,far} of Object.values(habitat)){
    checkMesh(near,['aTint'],4100);
    checkMesh(far,['aTint'],560);
    assert.ok(new Set(near.attributes.color.array).size>300);
    assert.ok(near.index.count>far.index.count);
    for(const g of [near,far]){
      for(let i=0;i<g.attributes.position.count;i++){
        n.fromBufferAttribute(g.attributes.normal,i);
        assert.ok(Math.abs(n.length()-1)<.001,g.name);
      }
    }
  }
  for(const g of Object.values(gardenCorals()))checkMesh(g,['shape'],1800);
});
