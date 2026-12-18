// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { noise2 } from '../shared/terrain.js';
import { basinDepth, heatAt } from '../shared/ocean-basins.js';
import { habitat } from '../client/js/render/sea-provinces.js';
import { colonies } from '../client/js/render/slope-habitat.js';
import { slopeColonies } from '../client/js/render/slope-colonies.js';
import { community,follow,SLOPE } from '../client/js/render/slope-fauna.js';

test('bathymetry preserves shallows, joins across cells and bounds the offshore plateau',()=>{
  for(let i=-65;i<=65;i++){
    for(const d of [0,32,43,43.00001,58,95,140,190,243,308,390,2100]){
      const depth=x=>basinDepth(x,i*23,d,117,noise2,d+1.6);
      const x=i*448, y=depth(x);
      if(d<=43)assert.equal(y,d+1.6);
      if(d>85)assert.ok(y>41 && y<380);
      assert.ok(Math.abs(depth(x-.001)-depth(x+.001))<.03);
    }
  }
});

test('calderas only occupy pockets beyond 300 m, with temperate and cold alternatives',()=>{
  const names=new Set();
  let hot=0,total=0;
  for(let i=-40;i<=40;i++)for(let j=-40;j<=40;j++){
    const x=i*83,z=j*89;
    assert.equal(heatAt(x,z,300),0);
    for(const d of [23,49,71,104,164,210,266,299,371])names.add(habitat(x,z,d));
    if(habitat(x,z,371)==='Caldera fields')hot++;
    total++;
  }
  assert.ok(hot/total>.025 && hot/total<.19);
  assert.equal(names.size,14);
  assert.equal(heatAt(0,2525,360),1);
  assert.equal(heatAt(0,2525,108),0);
  assert.equal(habitat(0,0,4),null);
});

test('sediment traps leave long clearings, no shallow vents even above a heat source',()=>{
  const plant=(id,depth)=>{
    const list=[],x=0,z=2525,y=-depth;
    colonies({id,seed:7,sea:0,depth,x,z,slope:.07,roots:[{x,y,z}]},{height:()=>y},
      (...a)=>list.push(a));
    return list;
  };
  let empty=0,vents=0;
  for(let i=0;i<150;i++){
    if(!plant(i,165).length)empty++;
    assert.deepEqual(plant(i,373),plant(i,373));
    for(const d of [54,94,236,276,299,301,315,373]){
      for(const [id,,base,,,height] of plant(i,d))if(id==='smoker'){
        assert.ok(base+height<-300);
        vents++;
      }
    }
  }
  assert.ok(empty>75 && vents>45);
});

test('five slope colonies are finite, indexed and cheaper on lite',()=>{
  const high=slopeColonies(),low=slopeColonies(true);
  assert.equal(Object.keys(high).length,5);
  for(const [id,full] of Object.entries(high)){
    assert.ok(low[id].index.count<full.index.count,id);
    for(const g of [full,low[id]]){
      for(const key of ['position','color','normal','shape']){
        const a=g.getAttribute(key);
        assert.equal(a.count,g.attributes.position.count);
        assert.ok(a.array.every(Number.isFinite));
      }
      assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
      assert.ok(g.boundingSphere.radius>.1);
    }
  }
});

test('site-led populations repeat, overlap across depths and animate over solid ground',()=>{
  const seen=new Set(),tags=new Map();
  for(let i=-1150;i<=1150;i++){
    const s={id:i*11717,x:i*23,z:i*51,depth:[19,23,36,42,60,93,112,163,227,269,321,345,370][Math.abs(i)%13],
      seed:117,sea:0,slope:i%2?.4:.08};
    const vents=heatAt(s.x,s.z,s.depth)>.47?[{x:s.x,y:-s.depth,z:s.z,sy:4,scale:1.26}]:[];
    const list=community(s,vents);
    assert.deepEqual(list,community(s,vents));
    for(const m of list){
      if(!tags.has(m.id))tags.set(m.id,new Set());
      tags.get(m.id).add(s.depth);
      if(seen.has(m.id))continue;
      const atlas={ground:{height:()=>-s.depth},section:()=>null};
      for(let frame=0;frame<48;frame++){
        assert.ok(follow(m,s,1+frame/30,1/30,1,null,atlas,null),m.id);
        for(const k of ['x','y','z','pitch','bank','yaw','effort','bend','alert'])assert.ok(Number.isFinite(m[k]),m.id+': '+k);
        assert.ok(m.y>=-s.depth && m.y<0);
        if(m.id==='isopod')assert.equal(m.y,-s.depth);
      }
      seen.add(m.id);
    }
  }
  assert.deepEqual(seen,new Set(Object.keys(SLOPE)));
  for(const [id,depths] of tags)assert.ok(depths.size>1,id);
});
