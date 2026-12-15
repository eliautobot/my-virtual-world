// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { IslandRoads, bridgePiers } from '../shared/island-roads.js';
import { buildFoundations } from '../client/js/render/bridge-foundations.js';
import { SceneWaterObstacles, bridgeFaces } from '../client/js/render/water-scene-obstacles.js';
import { RiverFluid } from '../client/js/render/river-fluid.js';
import { createSplashBatch } from '../client/js/render/river-boulder-splash.js';

function bridge(width=8) {
  const roads = new IslandRoads([{ id:'cross', name:'Bridge', profile:'country',
    pts:[{x:-80000000,z:0},{x:80000000,z:0}] }], () => 3,
    { depthAt:x=>Math.abs(x)<width/2 ? 2 : 0 });
  const parts = bridgePiers(roads, () => -2);
  const positions = [];
  const solids = buildFoundations({
    pier(){}, vc(x,y,z,nx,ny,nz){assert.ok(Number.isFinite(x+y+z+nx+ny+nz)); positions.push(x,y,z);}
  },parts,()=>2);
  const mesh = new T.Mesh(new T.BufferGeometry());
  mesh.geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  mesh.geometry.userData.waterSolids=solids;
  const scene = new T.Scene(); scene.add(mesh);
  return {parts,mesh,scene,scan:new SceneWaterObstacles(scene),columns:parts.filter(p=>p.kind==='column')};
}

test('even a crossing between the old 30m stations gets a full bent; long spans repeat it',()=>{
  const {columns,parts,mesh} = bridge();
  assert.equal(columns.length,2);
  assert.equal(parts.filter(p=>p.kind==='abutment').length,2);
  assert.equal(parts.filter(p=>p.kind==='cap').length,1);
  for(const p of columns){
    assert.ok(p.s>60 && p.s<90);
    const foot=parts.find(q=>q.kind==='footing' && q.z===p.z);
    assert.ok(foot.hw>p.hw && foot.bottom < -2 && foot.top===p.bottom);
    assert.equal(parts.find(q=>q.kind==='cap').bottom,p.top);
    const v=mesh.geometry.attributes.position;
    assert.ok(Array.from({length:v.count},(_,i)=>i).some(i=>Math.abs(v.getZ(i)-p.z-p.hw)<1e-5 && Math.abs(v.getY(i))<.1));
  }
  const stations=[...new Set(bridge(120).columns.map(p=>p.s))];
  assert.ok(stations.length>=4);
  for(let i=1;i<stations.length;i++)assert.ok(stations[i]-stations[i-1]<=30);
});

test('shaft blocks its full radius, submerged footing displaces volume; deck and crosshead stay open',()=>{
  const {scan,columns:[p],mesh,parts}=bridge();
  const q=scan.capture(-20,-20,40);
  assert.equal(q.sources['bridge-column'],2);
  const at=(dx,dz,level=0)=>q.sample(p.x+dx,p.z+dz,level,-2,.04);
  assert.equal(at(p.hw-.04,0,p.top-.08).open,0);
  const ring=at(.77*p.hw,.77*p.hw);
  assert.equal(ring.open,1);assert.ok(ring.bed>-2 && ring.bed<-1);
  assert.equal(q.sample(p.x,0,0,-2,1).contacts,0);
  const bank=parts.find(q=>q.kind==='abutment');
  assert.equal(q.sample(bank.x+.8,bank.hw-.1,0,-2,.04).open,0);
  mesh.rotation.y=Math.PI/2;
  const rotated=scan.capture(-20,-20,40,1);
  assert.equal(rotated.sample(p.z,-p.x,0,-2,.2).open,0);
  assert.equal(rotated.sample(p.x,p.z,0,-2,.2).open,1);
});

test('a moving current splits, leaving the gap open, and clears on removal',()=>{
  const {scene,mesh,columns:[p]}=bridge();
  const f=new RiverFluid({sample:(x,z)=>({x,z,level:0,width:24,rough:0,join:1,factor:1,current:{x:0,z:2}})},
    {height:()=>-2},[],{n:48,cell:.5});
  f.attachScene(scene);
  for(let i=0;i<65;i++)f.update({x:0,z:0},i/30);
  assert.ok(f.contactCells>0);
  assert.ok(f.solver.core.solid.some(Boolean));
  assert.ok(f.sample(p.x-1,p.z-1,0).u<-.1);
  assert.ok(f.sample(p.x+1,p.z-1,0).u>.1);
  const wake=f.sample(p.x,0,0).v;
  assert.ok(wake>0 && wake<f.sample(p.x+2,0,0).v);
  assert.ok(f.solver.foam.some(v=>v>.01));
  scene.remove(mesh);
  for(let i=65;i<90;i++)f.update({x:0,z:0},i/30);
  assert.equal(f.contactCells,0);
  assert.ok(f.solver.porosity.every(v=>v===1));
  f.dispose();
});

test('shaft spray is on the incident side, reverses with the current and stops at rest',()=>{
  const {scan,columns:[p]}=bridge();
  for(const speed of [2.5,-2.5,0]){
    const fluid={publishedScene:scan.capture(-20,-20,40),ground:{height:()=>-2},
      domain:{sample:()=>({level:0,direction:{x:1,z:0}})},sample:()=>({u:speed,v:0,height:0,weight:1})};
    const batch=createSplashBatch([],fluid,{value:1},n=>Math.abs(Math.sin(n*251)));
    let drops=0,up=0;
    const g=batch.mesh.geometry,{position:v,aPacket:a}=g.attributes;
    for(let i=0;i<45;i++){
      batch.update({x:0,z:0},i/30);
      for(let k=0;k<g.drawRange.count;k+=6){
        const j=g.index.getX(k);
        // Count freshly launched drops, not falling spray carried beyond the shaft.
        if(a.getW(j)<=0 || v.getY(j)>.045 || g.attributes.aVelocity.getY(j)<=0)continue;
        drops++;
        if((v.getX(j)-p.x)*speed<0)up++;
      }
    }
    if(speed)assert.ok(drops>0 && up>.9*drops);else assert.equal(drops,0);
    batch.dispose();
  }
});

test('sea faces intercept columns even on a coarse grid and clear on hide',()=>{
  const {mesh,scan}=bridge();
  const pixels=new Uint8Array(32*32*2);
  const mask=(t,level)=>bridgeFaces(scan.capture(-32,-32,64,t),level,32,2,-32,-32,pixels);
  assert.ok(mask(0,0));assert.ok(pixels.some(v=>v>0));
  assert.equal(mask(1,7),false);
  assert.ok(mask(2,0));mesh.visible=false;
  assert.equal(mask(3,0),false);assert.ok(pixels.every(v=>v===0));
});
