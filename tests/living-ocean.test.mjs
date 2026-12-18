// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { clearSight, OceanAtlas, worldPoint, localPoint, escapeCourse, ledgeY, ledgeAt, vault, roof, soffit } from '../client/js/render/ocean-habitat.js';
import { SPECIES, residents, schoolFrame, swimResident } from '../client/js/render/ocean-residents.js';
import { meadow, reefShapes, cavernSkin } from '../client/js/render/ocean-shapes.js';
import { wetDirection, seaVolume } from '../client/js/render/reef-light.js';
import { resetSwim, startDive, swimHeight } from '../client/js/player/swim-motion.js';

function ocean(depth=12,kind='sea') {
  return new OceanAtlas({params:{seed:'tidal-fixture',seaLevel:0},ground:{height:()=>-depth,water:()=>({kind})}});
}
function find(a,match) {
  for(let i=-7;i<=7;i++) for(let j=-7;j<=7;j++){
    const s=a.site(i,j);
    if(s && match(s))return s;
  }
  assert.fail('missing fixture habitat');
}

test('habitats are independent of load order, negative coordinates, and render tier',()=>{
  const a=ocean(), b=ocean();
  const c=find(a,s=>s.cave);
  assert.deepEqual(c,b.at(c.x,c.z));
  for(let j=0;j<235;j++)a.site(-35,j);
  assert.ok(a.cache.size<=144);
  assert.deepEqual(c,a.at(c.x,c.z));
  assert.deepEqual(residents(c),residents(a.at(c.x,c.z)));
  a.terrain.ground=ocean(.5).terrain.ground;
  assert.equal(a.at(c.x,c.z),null);
  assert.equal(a.section(c.x,c.z),null);
});
test('no gardens in fresh water, on shore, under pads or above water',()=>{
  for(const kind of ['river','lake'])assert.equal(ocean(17,kind).at(0,0),null);
  for(const depth of [-4,0,1.99])assert.equal(ocean(depth).at(0,0),null);
  const a=ocean();a.terrain.ground.island={nearPad:()=>true};assert.equal(a.at(0,0),null);
});
test('two open entrances, a solid vault overhead and solid flanks agree with the surface sampler',()=>{
  const a=ocean(), s=find(a,s=>s.cave);
  for(let i=-16;i<=16;i++){
    const u=s.length*i/16, rib=vault(s,u);
    for(const v of [-4.1,-1.33,0,1.33,4.1]){
      const {x,z}=worldPoint(s,u,v), back=localPoint(s,x,z);
      assert.ok(Math.abs(back.u-u)+Math.abs(back.v-v)<1e-10);
      const q=a.section(x,z,.01);
      assert.ok(q.top>roof(rib,v));
      assert.ok(q.top < -1);
      if(Math.abs(v)<2){
        assert.ok(q.ceiling>s.base+2.05 && q.ceiling<soffit(rib,v));
      }else assert.equal(q.ceiling,-Infinity);
    }
  }
  for (const end of [-1,1]){
    const {x,z}=worldPoint(s,end*(s.length+1),0);
    assert.equal(a.section(x,z),null);
  }
});
test('emergency ascent finds an exit from either side and stops steering outside',()=>{
  const a=ocean(),s=find(a,s=>s.cave);
  for(const u of [-4,-.01,0,2]) for(const v of [-1.87,0,1.87]){
    let {x,z}=worldPoint(s,u,v),n=0;
    while(n++<120){
      const q=a.section(x,z);
      if(!q)break;
      assert.ok(Number.isFinite(q.ceiling));
      assert.equal(escapeCourse(q,q.top),null);
      const move=escapeCourse(q,s.base+.2);
      x+=move.x/30; z+=move.z/30;
    }
    assert.ok(n<120 && Math.abs(localPoint(s,x,z).u)>s.length);
  }
});
test('ascent respects the ceiling; the visible bubble column restores breath',()=>{
  const a=ocean(), s=find(a,s=>s.cave), {x,y,z,rise}=s.vent;
  assert.ok(a.aerated(x,y+2,z));
  assert.ok(!a.aerated(x,y+rise+1,z) && !a.aerated(x+1.7,y+1,z));
  const water={kind:'sea',level:0,bed:-12,top:-Infinity};
  const p={swim:true,y:-10,speed:0,wet:water};
  resetSwim(p);assert.ok(startDive(p,0));
  p.airLeft=1;p.refilling=true;
  for(let i=0;i<30;i++)swimHeight(p,water,0,1,0,1/30,i/30+1);
  assert.ok(p.airLeft>7);
  p.refilling=false;p.surfacing=true;water.ceiling=a.section(s.x,s.z).ceiling;
  for(let i=0;i<140;i++) swimHeight(p,water,0,1,1,1/30,i/30+2);
  assert.ok(p.diving && p.y+1.9<water.ceiling);
  delete water.ceiling;
  for(let i=0;i<190;i++)swimHeight(p,water,0,1,0,1/30,i/30+8);
  assert.equal(p.diving,false);
});
test('colonies on limestone follow the collider and never obstruct a surface swimmer',()=>{
  const a=ocean(), s=find(a,s=>s.ledge), l=s.ledge;
  assert.equal(ledgeAt(l,l.x,l.z),ledgeY(l,0));
  assert.equal(ledgeAt(l,l.x+6,l.z),-Infinity);
  const q=a.section(l.x,l.z);
  assert.equal(q.ceiling,-Infinity);
  assert.ok(q.top>l.y && q.top<-1.9);
  assert.equal(escapeCourse(q,l.y),null);
});
test('jack and shoal share a hunting clock; sleep depth, feeding and proximity change routines',()=>{
  const a=ocean(), pod=residents(find(a,s=>residents(s).chase)), fish=pod.members[0];
  const t=(Math.PI*2-pod.phase)/.42, f=schoolFrame(pod,t,1), dark=schoolFrame(pod,t,0);
  assert.equal(dark.rush,0);assert.ok(f.rush>.98 && dark.y<f.y);
  swimResident(fish,pod,f,t,.03,null,a);
  assert.equal(fish.action,'Scattering');
  const jack=pod.members.find(q=>q.name==='hunter');
  swimResident(jack,pod,f,t,.03,null,a);assert.equal(jack.action,'Hunting');
  const diver={x:fish.x+.12,y:fish.y,z:fish.z,speed:1};
  swimResident(fish,pod,f,t+.05,.05,diver,a);
  assert.equal(fish.action,'Fleeing');assert.ok(fish.x<diver.x-.12);
  for(let j=0;j<85;j++)swimResident(fish,pod,dark,t+j*.05,.05,null,a);
  assert.equal(fish.action,'Sheltering');
});
test('all ten residents animate and stay between the bed and surface across a day/night transition',()=>{
  const a=ocean(23), names=new Set(), actions=new Set();
  for(let i=-3;i<=3;i++)for(let j=-2;j<3;j++){
    const pod=residents(a.site(i,j));
    for(let n=0;n<90;n++){
      const t=n*.1,f=schoolFrame(pod,t,n<45?1:0);
      for(const m of pod.members){
        if(!swimResident(m,pod,f,t,.1,null,a))continue;
        names.add(m.name);actions.add(m.action);
        assert.ok(Number.isFinite(m.x+m.y+m.z+m.yaw+m.pitch+m.extra));
        assert.ok(m.y<-.5 && m.y>-23);
      }
    }
  }
  assert.deepEqual([...names].sort(),Object.keys(SPECIES).sort());assert.ok(actions.size>14);
});
test('eelgrass retains each pinned sheath and tip across all three detail levels',()=>{
  const a=new THREE.Vector3(),b=a.clone(),c=a.clone();
  let reference;
  for(const [lite,close,budget] of [[true,false,1300],[false,false,2200],[false,true,6500]]){
    const g=meadow(lite,close);
    const {position:p,shape,normal,aRibbon:r}=g.attributes;
    assert.ok(g.index.array instanceof Uint16Array && g.index.count<=budget*3);
    assert.equal(r.count,p.count);
    assert.ok(r.array.every(Number.isFinite));
    const tips=[],roots=[];
    for(let i=0;i<p.count;i++){
      if(r.getY(i)===0){
        assert.equal(shape.getX(i),0);
        if(r.getX(i)===-1 && p.getY(i)<-.1)roots.push(p.getX(i),p.getZ(i));
      }
      if(r.getY(i)===1){
        assert.ok(shape.getX(i)>0 && r.getX(i)===0);
        tips.push(p.getX(i),p.getY(i),p.getZ(i),r.getZ(i));
      }
      assert.ok(a.fromBufferAttribute(normal,i).lengthSq()>.99);
    }
    assert.equal(roots.length,280);
    assert.equal(tips.length,560);
    if(!reference)reference={roots,tips};
    else assert.deepEqual({roots,tips},reference);
    for(let i=0;i<g.index.count;i+=3){
      a.fromBufferAttribute(p,g.index.getX(i));
      b.fromBufferAttribute(p,g.index.getX(i+1));
      c.fromBufferAttribute(p,g.index.getX(i+2));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-15);
    }
    g.dispose();
  }
});

test('finite indexed original meshes and distinct silhouettes, no external assets',()=>{
  const shapes=reefShapes();
  const c=find(ocean(),s=>s.cave);
  shapes.vault=cavernSkin(c);
  for(const k of Object.keys(SPECIES))assert.ok(shapes[k]);
  for(const [name,g] of Object.entries(shapes)){
    assert.ok(g.index.count>99 && g.index.count<25000,name);
    for(const key of ['position','normal','shape','color']){
      assert.equal(g.attributes[key].count,g.attributes.position.count);
      assert.ok(g.attributes[key].array.every(Number.isFinite),name);
    }
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    g.dispose();
  }
  const a=ocean(),eye={x:c.x,y:c.base+1,z:c.z};
  assert.ok(clearSight(a,eye,{...worldPoint(c,c.length+1,0),y:eye.y}));
  assert.ok(!clearSight(a,eye,{...worldPoint(c,0,7),y:eye.y}));
  assert.ok(!clearSight(a,eye,{...eye,y:-.1}));
});
test('a grazing sun bends into the water, and quality controls the bounded path integration',()=>{
  const d=wetDirection(new THREE.Vector3(1,0,0),.37,new THREE.Vector4());
  assert.ok(d.y>.66 && d.y<.67);assert.equal(d.w,.37);
  assert.ok(Math.abs(Math.hypot(d.x,d.y,d.z)-1)<1e-6);
  for(const steps of [8,12,18]) {
    const src=seaVolume(steps);
    assert.ok(src.includes('i<'+steps+';') && src.includes('min(hit,36.') && src.includes('openWater(p)'));
  }
});
