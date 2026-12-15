// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAULT,faultAt,faultRelief } from '../shared/seafloor.js';
import { OceanAtlas,worldPoint,escapeCourse,clearSight } from '../client/js/render/ocean-habitat.js';
import { cavernSkin } from '../client/js/render/ocean-shapes.js';
import { lane,PODS,podPose } from '../client/js/render/whale-routes.js';
import { hunterSite,stalk } from '../client/js/render/abyss-ecology.js';

function atlas(seed=72){
  const water=()=>({kind:'sea'});
  const height=(x,z)=>-80+faultRelief(x,z,80,seed);
  return new OceanAtlas({ground:{height,water,island:{s:seed}},params:{seaLevel:0,seed}});
}

test('sinkholes descend under the surrounding shelf, never alter coast or bridge into adjacent tiles',()=>{
  let mountains=0;
  for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    const f=faultAt(i,j,72);
    assert.equal(faultRelief(i*FAULT,j*FAULT+45,130,72),0);
    if(!f)continue;
    assert.equal(faultRelief(f.x,f.z,32,72),0);
    assert.ok(faultRelief(f.x,f.z,80,72)<-20);
    const p=worldPoint(f,0,23);
    if(faultRelief(p.x,p.z,80,72)>15)mountains++;
  }
  assert.ok(mountains>20);
});

test('both passages exit, shaded habitat follows the fault across tiles, no sight through rock',()=>{
  const a=atlas(), hunters=new Set();
  for(let i=-5;i<5;i++)for(let j=-5;j<5;j++){
    const s=a.fault(i,j);
    if(!s)continue;
    const g=cavernSkin(s);
    assert.ok(g.attributes.position.array.every(Number.isFinite));g.dispose();
    const q=a.section(s.x,s.z);
    assert.ok(q.site.buried && q.ceiling<-85 && q.top>q.ceiling+2);
    assert.equal(clearSight(a,{...s,y:-69},{...s,y:s.y+5}),false);
    for(const sign of [-1,1]){
      let {x,z}=worldPoint(s,.11*sign,3);
      for(let k=0;k<240;k++){
        const here=a.section(x,z);
        if(!here)break;
        assert.ok(here.ceiling-a.ground.height(x,z)>5);
        const v=escapeCourse(here,s.y+3);
        x+=v.x*.05;z+=v.z*.05;
      }
      assert.equal(a.section(x,z),null);
    }
    const kind=hunterSite(s);hunters.add(kind);
    if(!kind)continue;
    for(let t=0;t<65;t+=.5){
      const m=stalk(s,kind,t);
      assert.ok(m.y>a.ground.height(m.x,m.z)+2 && m.y<a.section(m.x,m.z).ceiling-2);
    }
  }
  assert.deepEqual([...hunters].sort(),['angler','moray',null]);
});

test('same-depth feeding areas support distinct migrating pods, stable on reload and excluded from land',()=>{
  const {ground:g}=atlas().terrain,kinds=new Set();
  for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++){
    const s=lane(g,0,42,i,j);
    assert.deepEqual(s,lane(g,0,42,i,j));
    if(!s)continue;
    const k=s.kind;kinds.add(k);
    const info=PODS[k];
    const at=t=>podPose(s,0,t-s.start);
    assert.ok(at(0).y>at(info.period*.45).y);
    for(let t=0;t<120;t+=.33){
      const p=at(t),q=at(t+.01);
      assert.ok((q.x-p.x)*Math.sin(p.yaw)+(q.z-p.z)*Math.cos(p.yaw)>0);
      assert.ok(p.y>g.height(p.x,p.z)+2);
    }
  }
  assert.ok(kinds.has('bluewhale') && kinds.has('humpback') && kinds.has('orca'));
  assert.equal(lane({...g,water:()=>({kind:'lake'})},0,42,3,3),null);
});
