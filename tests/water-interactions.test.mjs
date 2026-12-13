// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {RippleField} from '../shared/water-ripple.js';
import {newBoat,stepBoat} from '../shared/boat-model.js';
const energy=f=>f.h.reduce((sum,h,i)=>sum+h*h+f.v[i]*f.v[i]/(f.speed*f.speed),0);
test('impact exchanges water without a net volume impulse',()=>{
  const f=new RippleField();assert.equal(f.impulse(0,0,1.2,1),true);
  assert.ok(Math.abs(f.v.reduce((a,b)=>a+b,0))<1e-5);
  assert.ok(f.v.some(x=>x>0));assert.ok(f.v.some(x=>x<0));
});
test('impulse travels outward, then decays rather than following a cosmetic timer',()=>{
  const f=new RippleField();f.impulse(0,0,1,1.5);let near=null,far=null,maxFar=0;
  for(let i=0;i<300;i++){f.step(1/60);const t=(i+1)/60,a=Math.abs(f.sample(3,0)),b=Math.abs(f.sample(7,0));if(near===null&&a>.003)near=t;if(far===null&&b>.003)far=t;maxFar=Math.max(maxFar,b);}
  assert.ok(near!==null&&far!==null&&far>near+.4,{near,far,maxFar});assert.ok(maxFar>.005);
  const before=energy(f);for(let i=0;i<600;i++)f.step(1/60);assert.ok(energy(f)<before*.1);
});
test('frame stalls, impulse caps and all quality budgets remain finite',()=>{
  for(const n of [48,64,96]){const f=new RippleField({n});f.impulse(0,0,.0001,1e6);
    for(let i=0;i<240;i++){f.step(i%8===0?1:.016);assert.ok(f.steps<=8);}
    assert.ok(f.h.every(Number.isFinite));assert.ok(f.v.every(Number.isFinite));assert.ok(f.h.every(x=>Math.abs(x)<=.700001));
    assert.equal(f.impulse(NaN,0,1,1),false);assert.equal(f.impulse(0,0,0,1),false);
  }
});
test('integer-cell camera reprojection keeps the same world-space wave',()=>{
  const f=new RippleField();f.impulse(0,0,1,1);for(let i=0;i<30;i++)f.step(1/60);
  const p=[[0,0],[3,1],[-2,-2]],before=p.map(([x,z])=>f.sample(x,z));f.centre(4,0);
  p.forEach(([x,z],i)=>assert.ok(Math.abs(f.sample(x,z)-before[i])<1e-6));
});
test('current advects the height and velocity fields in the same direction',()=>{
  const f=new RippleField();f.impulse(0,0,1,1);for(let i=0;i<12;i++)f.step(1/60);
  const before=f.sample(1,0);f.advect(2,0,.5);assert.ok(Math.abs(f.sample(2,0)-before)<1e-6);
});
test('a nearby existing skiff heaves and rolls when a propagated disturbance reaches it',()=>{
  const f=new RippleField(),boat=newBoat('skiff',6,0,0,0);
  f.impulse(0,0,1.4,2.5);let heave=0,roll=0;
  const env={level:0,depth:()=>10,water:points=>points.map(p=>f.sample(p.x,p.z))};
  for(let i=0;i<420;i++){f.step(1/60);stepBoat(boat,{},env,1/60);heave=Math.max(heave,Math.abs(boat.y+.04));roll=Math.max(roll,Math.abs(boat.roll));}
  assert.ok(Number.isFinite(boat.y+boat.roll));assert.ok(heave>.005&&heave<.5,{heave,roll});assert.ok(roll>.001,{heave,roll});
});
test('rendering, buoyancy and existing boat/splash events share the interaction field',()=>{
  const source=name=>fs.readFileSync(new URL('../client/js/render/'+name,import.meta.url),'utf8');
  assert.ok(source('water.js').includes('rippleAt(wp.xz,uWaterLevel).r'));
  assert.ok(source('inland-water.js').includes('rippleAt(wp.xz,wp.y).r'));
  assert.ok(source('sea-probe.js').includes('waterDisturbanceAt(x,z,base'));
  assert.ok(source('boat-fx.js').includes('waterBodyMotion(b,dt,t)'));
  assert.ok(source('water-marks.js').includes('waterImpulse(x,y,z'));
});

test('packed depth layers preserve native texels across growth and targeted updates',async()=>{
  const {WaterDepthAtlas}=await import('../client/js/render/water-depth-atlas.js');
  const atlas=new WaterDepthAtlas(),uniform=atlas.uniforms.uDepthAtlas;
  const map=(n,value)=>({n,px:new Uint16Array(n*n*2).fill(value)});
  try {
    atlas.set(0,map(3,11));atlas.set(1,map(5,22));atlas.set(2,map(7,33));
    assert.equal(atlas.size,7);assert.equal(uniform.value,atlas.texture);
    for(let layer=0;layer<3;layer++){const n=[3,5,7][layer],value=[11,22,33][layer];for(let y=0;y<7;y++)for(let x=0;x<7;x++)assert.equal(atlas.data[(layer*49+y*7+x)*2],x<n&&y<n?value:0);}
    atlas.texture.clearLayerUpdates();atlas.set(1,map(5,44));assert.deepEqual([...atlas.texture.layerUpdates],[1]);
    assert.equal(atlas.data[49*2],44);assert.equal(atlas.data[0],11);assert.equal(atlas.data[98*2],33);
    assert.throws(()=>atlas.set(5,map(3,1)));assert.throws(()=>atlas.set(0,{n:4,px:new Uint16Array(1)}));
  }finally{atlas.dispose();}
});
