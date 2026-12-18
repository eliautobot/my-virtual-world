// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GroundQuery } from '../shared/terrain.js';
import { FAULT, faultRelief, cathedralAt, faultAt } from '../shared/seafloor.js';
import { volcanoDistance } from '../shared/ocean-basins.js';
import { marine, shadeFrom } from '../client/js/render/reef-light.js';
import { OceanAtlas, habitat, localPoint, branchPoint, worldPoint, vault, rockColumn, roof, soffit, clearSight, escapeCourse }
  from '../client/js/render/ocean-habitat.js';
import { cavernSkin } from '../client/js/render/ocean-shapes.js';

// Real grid interpolation on a tilted shelf. The drainage surface is not
// the seabed; deliberately put it much higher to detect a wrong survey.
function shelf(depth=99,slope=.15,seed=72){
  const island={
    s:seed, waterAt:()=>({kind:'sea'}),
    natural:(x,z,bed)=>bed?-depth+slope*(28*Math.sin(x/28)+17*Math.cos(z/20)):-15,
    height(x,z){
      const h=this.natural(x,z,true);
      return h+faultRelief(x,z,-h,seed);
    }
  };
  return new OceanAtlas({ground:new GroundQuery(island),params:{seaLevel:0,seed:'shelf'}});
}
function choose(a,key,predicate=()=>true){
  for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const s=a[key](i,j);
    if(s && predicate(s))return s;
  }
  assert.fail('no '+key+' fixture');
}

test('cuts miss the shore and the volcano, fade at the shelf break and stop at 399.5 m',()=>{
  let reserved=0;
  for(let i=-4;i<=2;i++)for(let j=20;j<=28;j++){
    for(const [offset,site] of [[0,cathedralAt],[.5,faultAt]]){
      const x=(i+offset)*FAULT,z=(j+offset)*FAULT;
      for(const depth of [12,32,47,150])
        assert.equal(Math.abs(faultRelief(x,z,depth,72)),0);
      if(site(i,j,72))assert.ok(faultRelief(x,z,99,72)<-20);
      if(volcanoDistance(x,z)<78){
        reserved++;
        assert.equal(site(i,j,72,355),null);
        assert.equal(faultRelief(x,z,355,72),0);
      }
      for(const d of [369,376,390,399.5]){
        for(const delta of [-25,0,25])assert.ok(d-faultRelief(x+delta,z,d,72)<=399.5);
      }
    }
  }
  assert.ok(reserved>=2);
});

test('rare silt windows, scattered flats and many real passages in cold and volcanic districts',()=>{
  const counts={};
  for(const depth of [167,210,263,350]){
    const a=shelf(depth,0);
    for(const name of ['deep','fault'])for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
      const s=a[name](i,j);
      if(!s)continue;
      // Identify the province at the rim, not 25 m down the excavation.
      assert.equal(s.rimDepth,depth);
      const region=habitat(s.x,s.z,s.rimDepth);
      counts[region]=(counts[region]||0)+1;
      assert.ok(s.depth>depth+19 && s.depth<=399.5);
      const q=a.section(s.x,s.z);
      assert.ok(q.top<-depth+.7 && q.ceiling>s.y+6 && q.ceiling<-depth-3);
      assert.equal(s.entries.length,2+s.branches.length+Number(!!s.well));
      for(const p of s.entries)assert.equal(a.section(p.x,p.z),null);
    }
  }
  assert.ok(counts['Pale silt plain']>0 && counts['Pale silt plain']<10);
  assert.ok(counts['Manganese flats']>13 && counts['Manganese flats']<40);
  assert.ok(counts['Glass sponge basin']>15);
  assert.ok(counts['Cold basin']>35);
  assert.ok(counts['Caldera fields']>5);
});

test('the west gallery, angler entrance and eastern skylight retain their chart positions',()=>{
  const a=shelf(99,0,-1013356627);
  const west=a.deep(-5,12),angler=a.fault(1,12),east=a.deep(12,14);
  const chart=p=>[Math.round(p.x),Math.round(p.z)];
  assert.deepEqual(chart(west.entries[0]),[-628,1446]);
  assert.deepEqual(chart(angler.entries[0]),[176,1480]);
  assert.deepEqual(chart(east.entries.find(e=>e.shaft)),[1452,1666]);
});

test('both families cut below a sloping seabed, not on top of the drainage surface',()=>{
  const a=shelf();
  for(const key of ['deep','fault']){
    const s=choose(a,key);
    assert.equal(s.incised,key==='deep');
    assert.equal(s.buried,key==='fault');
    for(let u=-s.length+4;u<=s.length-4;u++){
      const rib=vault(s,u),v=rib.centre;
      const {x,z}=worldPoint(s,u,v);
      const q=a.section(x,z), bed=a.ground.height(x,z);
      const datum=a.ground.island.natural(x,z,true);
      assert.equal(q.site,s);
      assert.ok(datum-bed>19);
      assert.ok(Math.abs(datum-roof(rib,v))<.6);
      assert.ok(soffit(rib,v)<datum-5 && q.ceiling>bed+6);
      assert.ok(!clearSight(a,{x,y:bed+3,z},{x,y:datum+4,z}));
    }
  }
});

test('every sounder target is on a clear vertical line above a surveyed entrance',()=>{
  const a=shelf();
  let n=0,shafts=0;
  for(const name of ['deep','fault'])for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const s=a[name](i,j);
    if(!s)continue;
    assert.equal(s.entries.length,2+s.branches.length+Number(!!s.well));
    for(const q of s.entries){
      assert.ok(!a.section(q.x,q.z));
      assert.equal(q.depth,s.sea-a.ground.height(q.x,q.z)-4);
      n++;if(q.shaft)shafts++;
    }
  }
  assert.ok(n>30 && shafts>0);
});

test('lateral chambers have swimmable junctions, real exits, and no wall at a tile seam',()=>{
  const a=shelf();
  for(const key of ['deep','fault']){
    const s=choose(a,key,q=>q.branches.length===2);
    for(const b of s.branches){
      for(let d=0;d<b.length-1;d+=.5){
        const {u,v}=branchPoint(b,d),p=worldPoint(s,u,v);
        const q=a.section(p.x,p.z);
        if(!q){
          assert.ok(s.well && Math.hypot(s.well.u-u,s.well.v-v)<5);
          continue;
        }
        assert.equal(q.site,s);
        assert.ok(q.ceiling>a.ground.height(p.x,p.z)+5);
      }
      for(const offset of [-2,0,2]){
        const {u,v}=branchPoint(b,12,offset);
        const p=worldPoint(s,u,v);
        let k=0;
        for(;k<290;k++){
          const q=a.section(p.x,p.z);
          if(!q)break;
          assert.ok(Number.isFinite(q.ceiling));
          const m=escapeCourse(q,q.ceiling-2.1);
          p.x+=m.x*.05;p.z+=m.z*.05;
        }
        assert.ok(k>0 && k<290);
      }
    }
  }
});

test('a split around a pier rejoins; a split at an arcade has two doors; both lanes auto-exit',()=>{
  const a=shelf(351);
  for(const variant of ['Pillar hall','Arcade']){
    const s=choose(a,variant==='Arcade'?'deep':'fault',q=>q.variant===variant && !q.well);
    const [left,right]=s.branches;
    assert.equal(left.side,right.side);
    const between=d=>{
      const p=branchPoint(left,d),q=branchPoint(right,d);
      const w=worldPoint(s,(p.u+q.u)/2,p.v);
      return a.section(w.x,w.z);
    };
    assert.equal(between(18).ceiling,-Infinity);
    assert.equal(Number.isFinite(between(left.length-1.5).ceiling),variant==='Pillar hall');
    for(const b of s.branches)for(const offset of [-2,0,2]){
      const {u,v}=branchPoint(b,13,offset),p=worldPoint(s,u,v);
      let n=0;
      for(;n<200;n++){
        const q=a.section(p.x,p.z);
        if(!q)break;
        assert.ok(q.ceiling>a.ground.height(p.x,p.z)+5);
        const m=escapeCourse(q,q.ceiling-2.03);
        p.x+=m.x*.05;p.z+=m.z*.05;
      }
      assert.ok(n>0 && n<200);
      assert.ok(Math.abs(localPoint(s,p.x,p.z).v)>b.length-1);
    }
  }
});

test('deep variants share the two-run light model and leave real holes through the indexed mesh',()=>{
  const a=shelf(337),seen=new Set();
  const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),ray=new THREE.Raycaster();
  for(const name of ['deep','fault'])for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
    const s=a[name](i,j);
    if(!s || seen.has(s.variant))continue;
    seen.add(s.variant);
    shadeFrom(s);
    assert.ok(s.branches.length<=marine.uCrossRun.value.length);
    for(const [i,b] of s.branches.entries())assert.equal(marine.uCrossRun.value[i].z,b.side*b.length);
    const g=cavernSkin(s),mesh=new THREE.Mesh(g,mat);
    assert.ok(g.index.count/3<20000);
    for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite));
    const hits=(u,v)=>{
      ray.set(new THREE.Vector3(v,50,u),new THREE.Vector3(0,-1,0));
      return ray.intersectObject(mesh);
    };
    for(const e of s.entries){
      const {u,v}=localPoint(s,e.x,e.z);
      assert.equal(hits(u,v).length,0);
    }
    const q=rockColumn(s,.41,.62),crossings=hits(.41,.62);
    assert.equal(crossings.length,2);
    assert.ok(Math.abs(crossings[0].point.y+s.y-q.top)<.3);
    assert.ok(Math.abs(crossings[1].point.y+s.y-q.ceiling)<.45);
    g.dispose();
  }
  assert.ok(seen.size>=6);
  shadeFrom(null);
  mat.dispose();
});

test('one indexed shell matches contact above and below and leaves the roof fall open',()=>{
  const a=shelf(), s=choose(a,'deep',q=>q.well);
  const g=cavernSkin(s),mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const mesh=new THREE.Mesh(g,mat),ray=new THREE.Raycaster();
  const casts=(u,v)=>{
    ray.set(new THREE.Vector3(v,50,u),new THREE.Vector3(0,-1,0));
    return ray.intersectObject(mesh).map(h=>h.point.y+s.y);
  };
  assert.ok(g.index.count/3<20000);
  assert.ok(g.attributes.normal.array.every(Number.isFinite));
  for(const b of s.branches){
    const {u,v}=branchPoint(b,11.37);
    const q=rockColumn(s,u,v), hits=casts(u,v);
    assert.equal(hits.length,2);
    assert.ok(Math.abs(hits[0]-q.top)<.3 && Math.abs(hits[1]-q.ceiling)<.4);
  }
  const {u,v}=s.well,p=worldPoint(s,u,v);
  assert.equal(a.section(p.x,p.z),null);
  assert.deepEqual(casts(u,v),[]);
  g.dispose();mat.dispose();
});
