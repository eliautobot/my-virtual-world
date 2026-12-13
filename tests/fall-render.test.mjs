// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { curtainGrid, FallBatch, cascadeBed, refreshRiverBed } from '../client/js/render/falls.js';
import { iceMaterial } from '../client/js/render/tarn-ice.js';

test('coarser waterfall keeps inlet, lip and landing with no cracks across a partial step', () => {
  for (const n of [4,5,7,9,18]) for (const rows of [10,17,30,37]) {
    const first = 55, near = [], far = [];
    curtainGrid(first,n,rows,near);
    curtainGrid(first,n,rows,far,3);
    assert.equal(near.length,n*(rows-1)*6);
    assert.ok(far.length < near.length*.35);
    assert.ok(far.every(i => i>=first && i<first+rows*(n+1)));
    for (const r of [0,1,2,rows-1]) for (const c of [0,n]) assert.ok(far.includes(first+r*(n+1)+c));
    let area = 0;
    for (let i=0; i<far.length; i+=6) {
      const [a,b,c] = far.slice(i,i+3);
      assert.equal((b-a)%(n+1),0);
      area += (c-a)*(b-a)/(n+1);
    }
    assert.equal(area,n*(rows-1));
  }
});

test('one fall batch per effect, no uploads while stationary or rattling at the LOD threshold', () => {
  const mesh = new THREE.Mesh();
  const R = [[{x:0,y:160,z:0,F:160},{curtain:0,far:0},{curtain:6,far:3}],
    [{x:700,y:160,z:0,F:160},{curtain:6,far:3},{curtain:12,far:6}]];
  const geo = mesh.geometry, source = [0,1,2,2,3,0,4,5,6,6,7,4];
  geo.setIndex(source);
  const batch = new FallBatch(mesh,R,'curtain',100,[0,1,2,4,5,6]);
  const visible = () => [...geo.index.array.slice(0,geo.drawRange.count)];
  const at = x => batch.update(new THREE.Vector3(x,0,0));
  at(0); assert.deepEqual(visible(),source.slice(0,9));
  const v = geo.index.version;
  for (const x of [0,1,12,70,105,90,114]) at(x);
  assert.equal(geo.index.version,v);
  at(300); assert.deepEqual(visible(),[0,1,2,4,5,6]);
  at(700); assert.deepEqual(visible(),[0,1,2,4,5,6,6,7,4]);
  at(0); assert.deepEqual(visible(),source.slice(0,9));
  assert.equal(geo.index.version,v+3);
  mesh.material.dispose(); geo.dispose();
});

test('distant spray really leaves the draw list and returns without allocating new buffers', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0],3));
  const p = new THREE.Points(g);
  const b = new FallBatch(p,[[{x:0,y:0,z:0,F:8},{mist:0},{mist:2}]],'mist',500);
  const index = g.index;
  b.update(new THREE.Vector3(0,700,0));
  assert.ok(!p.visible); assert.equal(g.drawRange.count,0);
  b.update(new THREE.Vector3(10,0,0));
  assert.ok(p.visible); assert.equal(g.index,index); assert.equal(g.drawRange.count,2);
  p.material.dispose(); g.dispose();
});

test('cascade foam follows both triangles of the tile, including negative coordinates', () => {
  let visits = 0;
  const h = cascadeBed({ height(x,z) { ++visits; return x*z; } }, 2);
  assert.equal(h(.5,.5),0);
  assert.equal(h(1.5,1.5),2);
  assert.equal(h(1,1),0);
  assert.equal(visits,4);
  assert.equal(h(-1,-1),0);
  assert.equal(h(-.5,1),-1);
});

test('digging and undoing a river bank refreshes only local depth, no work for tree brushes', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([0,4,0,12,4,0,50,4,0],3));
  const a = new THREE.Float32BufferAttribute([1,1,1],1);
  g.setAttribute('aBed',a);
  const brush = {kind:'pond',x:0,z:0,r:10};
  let visits = 0;
  const island = {height(){ ++visits; return 2; }};
  refreshRiverBed(g,island,[{...brush,kind:'plant'}]);
  assert.equal(visits,0);
  refreshRiverBed(g,island,[brush,brush]);
  assert.deepEqual([...a.array],[-2,-2,1]); assert.equal(visits,2);
  refreshRiverBed(g,{height:()=>5},[brush]);
  assert.deepEqual([...a.array],[1,1,1]); assert.equal(a.version,2);
  g.dispose();
});

test('frozen tarn stays solid, has distinct low-detail program and retains normal lighting hooks', () => {
  const wet = { value: .8 };
  const low = iceMaterial('low',wet), high = iceMaterial('high',wet);
  assert.notEqual(low.customProgramCacheKey(),high.customProgramCacheKey());
  for (const m of [low, high]) {
    const sh = {...THREE.ShaderLib.standard, uniforms: {}};
    m.onBeforeCompile(sh);
    assert.equal(sh.uniforms.iceWet,wet);
    assert.equal(m.transparent,false); assert.ok(m.depthWrite);
    assert.ok(sh.vertexShader.includes('vIceEdge = aEdge;'));
    assert.ok(sh.fragmentShader.includes('float fault = iceFault('));
    assert.ok(sh.fragmentShader.includes('#include <lights_fragment_begin>'));
    assert.equal(sh.fragmentShader.includes('#define ICE_SIMPLE'),m===low);
    m.dispose();
  }
});
