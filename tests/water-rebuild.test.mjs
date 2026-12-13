// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { reefModels } from '../client/js/render/reef-models.js';
import { riverDomain, riverSpeed, FLOW_GLSL } from '../client/js/render/water-flow.js';
import { gerstnerDisplacement, gerstnerHeight, depthLimitedHeight, waveHeight } from '../client/js/render/water-state.js';
import { seaState } from '../client/js/render/ocean-fft.js';

test('replacement reefs have volume, natural colours, finite normals, and cheaper distant geometry',()=>{
  const reefs=reefModels();assert.equal(Object.keys(reefs).length,5);
  for(const [kind,lods]of Object.entries(reefs)){
    assert.ok(lods.far.index.count < lods.near.index.count*.6,kind+' LOD budget');
    for(const g of Object.values(lods)){
      for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
      const b=g.boundingBox;assert.ok(b.max.y-b.min.y>1);assert.ok(b.max.x-b.min.x>.8);assert.ok(b.max.z-b.min.z>.8);
      assert.ok(g.attributes.color.array.every(c=>c>=0&&c<.8),'no overbright reef colours');
      assert.ok(g.index.count/3<=4600);g.dispose();
    }
  }
});
test('river material coordinates advect continuously at their local current speed',()=>{
  for(const rough of [0,.3,.8,1]){
    const v=riverSpeed(rough),startS=17,t=9,dt=.2;
    // Geometric station is stored as integrated travel time. A parcel travels v*dt metres in dt seconds.
    const before=riverDomain(2,startS/v,t,rough),after=riverDomain(2,(startS+v*dt)/v,t+dt,rough);
    assert.ok(Math.abs(before[1]-after[1])<1e-10);
  }
  assert.ok(!FLOW_GLSL.includes('sin('),'no repeated sine-line ripple texture');
});
test('low-quality boat height samples follow the horizontally displaced wave surface',()=>{
  for(const depth of [.3,1,5,30])for(let i=0;i<40;i++){
    const k=depth/(depth+.3),H=waveHeight({wind:{speed:14},storm:.6}),x=i*1.3,z=i*.7,t=i*.13;
    const d=gerstnerDisplacement(x,z,t,H,8,3);
    const worldX=x+d.x*k,worldZ=z+d.z*k,h=gerstnerHeight(worldX,worldZ,t,H,8,3,k);
    assert.ok(Math.abs(h-d.y*k)<.008,'Eulerian probe matches the rendered crest');
  }
});
test('clear water keeps a continuous seabed and shore foam cannot inflate to a screen-sized sheet',()=>{
  const terrain=fs.readFileSync(new URL('../client/js/render/terrain.js',import.meta.url),'utf8');
  const water=fs.readFileSync(new URL('../client/js/render/water.js',import.meta.url),'utf8');
  assert.ok(!terrain.includes('m.allWater && m.maxY <'));
  assert.ok(!water.includes('swSwashFoam('));
  assert.ok(water.includes('No foam is painted onto the terrain'));
  const bathy=fs.readFileSync(new URL('../client/js/render/water-bathymetry.js',import.meta.url),'utf8');assert.ok(bathy.includes('smoothstep(0.02,0.08,edge)'));
});
test('crossing swells add variety while ordinary waves stay below the oversized reference',()=>{
  const calm=seaState(),storm=seaState({wind:18,storm:1}),height=s=>Math.hypot(s.windHs,s.swellHs,s.crossHs);
  assert.ok(calm.swellHs>=1.2);assert.ok(calm.crossHs>.4);
  assert.ok(height(calm)>1.3&&height(calm)<2);assert.ok(height(storm)>height(calm)*2&&height(storm)<4.2);
  assert.ok(storm.windHs<=3);assert.ok(Math.abs(calm.crossDir-calm.swellDir)>.5);assert.ok(calm.crossWp>calm.swellWp*1.2);
  assert.ok(depthLimitedHeight(.5,1)>.25);assert.ok(Math.abs(depthLimitedHeight(.5,30)-.5)<1e-9);
});

test('river craft queries follow the ribbon travel coordinates, level and local rock head',async()=>{
  const {RiverFlowIndex}=await import('../client/js/render/river-flow-query.js');const index=new RiverFlowIndex(),speed=riverSpeed(.06);
  const a={x:0,z:0,y:3,w:8,s:0,travel:0,slope:.02},b={x:0,z:100,y:1,w:8,s:100,travel:100/speed,slope:.02};
  index.add(a,b,[]);const q=index.sample(1,25,4),next=index.sample(1,25+speed*.2,4.2);
  assert.ok(q);assert.ok(Math.abs(q.z-next.z)<1e-9);assert.equal(q.x,-1);assert.ok(Math.abs(q.level-2.54)<1e-9);assert.equal(index.sample(20,25,4),null);
  const rockIndex=new RiverFlowIndex();rockIndex.add(a,b,[{s:50,cross:0,r:1,speed:1.5}]);
  const upstream=rockIndex.sample(0,49.2,4);assert.ok(upstream.head>0);assert.ok(upstream.head<=.16);
});
