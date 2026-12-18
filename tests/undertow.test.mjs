// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { OceanBubbles } from '../client/js/render/ocean-bubbles.js';
import { foamMap } from '../client/js/render/foam-map.js';
import { pillowBasalt } from '../client/js/render/vent-colonies.js';
import { axis,jetHeight,thermalLift } from '../client/js/render/vent-flow.js';

const vent={name:'smoker',x:-3,y:-93,z:181,sy:5,scale:1.4,phase:3.23};
const sea={kind:'sea',level:0,bed:-7};
function batch(name='high'){
  const camera=new T.PerspectiveCamera(58,1,.04,500);
  camera.position.set(0,-2,0);
  return new OceanBubbles({scene:new T.Scene(),q:{name},camera,underOnly:[]},{value:1});
}
function seed(t) {
  let s=394183;
  t.mock.method(Math,'random',()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296));
}
test('impact grows with speed, rolls down in mixed sizes and sheds its trailing foam',t=>{
  seed(t);
  const slow=batch(),air=batch();
  slow.plunge(sea,0,0,0,0,.44);
  air.plunge(sea,0,0,2,0,1);
  assert.ok(air.count>1550 && air.count>slow.count*2);
  const cloud=air.pool.slice(0,air.count);
  assert.ok(cloud.filter(b=>b.froth).length>280);
  assert.ok(cloud.some(b=>b.r<.002) && cloud.some(b=>b.r>.027));
  assert.ok(cloud.some(b=>b.tumble<-.5) && cloud.some(b=>b.tumble>.5));
  for(let i=0;i<10;i++){slow.update(.05);air.update(.05);}
  const mean=(b,k)=>b.pool.slice(0,b.count).reduce((s,p)=>s+p[k],0)/b.count;
  assert.ok(mean(air,'y')<mean(slow,'y')-.45);
  assert.ok(mean(air,'x')>.17);
  for(let i=0;i<21;i++)air.update(.09);
  assert.ok(air.count>0 && !air.pool.slice(0,air.count).some(b=>b.froth));
});
test('plume depth is stable when the frame rate changes',t=>{
  seed(t);
  const a=batch(),b=batch();
  a.plunge(sea,0,0,.3,.12);
  b.count=a.count;
  for(let i=0;i<a.count;i++)Object.assign(b.pool[i],a.pool[i]);
  for(let i=0;i<30;i++)a.update(1/60);
  for(let i=0;i<10;i++)b.update(1/20);
  const mean=batch=>batch.pool.slice(0,batch.count).reduce((s,b)=>s+b.y,0)/batch.count;
  assert.ok(Math.abs(mean(a)-mean(b))<.025);
});
test('prop wash combines moving froth and loose air at every quality tier',t=>{
  seed(t);
  for(const tier of ['high','medium','low']){
    const b=batch(tier);
    b.shed(sea,new T.Vector3(0,-2,0),new T.Vector3(0,-2,-.63),true);
    assert.ok(b.count>150);
    const foam=b.pool.slice(0,b.count).filter(p=>p.froth);
    assert.ok(foam.length>20 && foam.length<b.count*.45);
    assert.ok(new Set(foam.map(p=>Math.floor(p.froth)%16)).size>9);
    for(let i=0;i<20;i++)b.update(.1);
    assert.equal(b.count,0);
  }
});
test('a single mipmapped foam field contains sixteen different irregular silhouettes',()=>{
  const map=foamMap();
  assert.equal(map,foamMap());assert.ok(map.generateMipmaps);
  const {width,height,data}=map.image;
  assert.equal(width,512);assert.equal(height,width);
  const coverage=new Set();
  for(let i=0;i<16;i++){
    let sum=0;
    for(let v=0;v<128;v++)for(let u=0;u<128;u++){
      const k=((128*(i>>2)+v)*width+(i%4)*128+u)*4;
      sum+=data[k+1];
    }
    assert.ok(sum>39000);
    coverage.add(sum);
  }
  assert.equal(coverage.size,16);
});
test('vent lift tracks the bending column, weakens with height and vanishes off-axis',()=>{
  const H=jetHeight(vent);
  const at=(h,t,dx=0)=>{
    const {x,z}=axis(vent,h,t,{});
    return thermalLift(vent,x+dx,vent.y+vent.sy+h,z,t);
  };
  assert.ok(at(.3,0)>.4 && at(.3,0)<=.72);
  assert.ok(at(2,15)>at(4,15) && at(2,15)<at(.3,15));
  assert.equal(at(1,3,2),0);
  assert.equal(at(H+.1,3),0);assert.equal(at(-.1,3),0);
  assert.equal(jetHeight({...vent,clearance:.8}),.8);
  assert.equal(thermalLift({...vent,clearance:.8},vent.x,vent.y+vent.sy+1,vent.z,3),0);
  assert.notDeepEqual(axis(vent,3,0,{}),axis(vent,3,4,{}));
});
test('hot vent precipitates rise from the actual mouth and leave room for an impact',()=>{
  const b=batch('low');
  for(let i=0;i<80;i++)b.smoker(vent,13+i,0,4);
  const {film,sphere}=b.mesh.geometry.attributes;
  assert.ok(b.n>95 && b.n<b.columns);
  let dark=0;
  for(let i=0;i<b.n;i++){
    const y=sphere.getY(i),h=y-vent.y-vent.sy;
    assert.ok(h>=0 && h<=jetHeight(vent));
    assert.ok(sphere.getW(i)>0);
    if(film.getW(i)<0)dark++;
  }
  assert.ok(dark>.7*b.n);
  b.plunge(sea,0,0,0,0,1);
  assert.ok(b.count>600);
  b.update(.1);
  assert.ok(b.mesh.geometry.instanceCount<1000);
});
test('basalt has buried roots, a low relief silhouette and no collapsed faces',()=>{
  for(const lite of [true,false]){
    const g=pillowBasalt(lite),p=g.attributes.position;
    assert.ok(g.boundingBox.min.y<0 && g.boundingBox.max.y<.61);
    assert.ok(g.index.count/3<=(lite?190:950));
    const a=new T.Vector3(),b=a.clone(),c=a.clone();
    for(let i=0;i<g.index.count;i+=3){
      a.fromBufferAttribute(p,g.index.getX(i));
      b.fromBufferAttribute(p,g.index.getX(i+1));
      c.fromBufferAttribute(p,g.index.getX(i+2));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>1e-14);
    }
    g.dispose();
  }
});
