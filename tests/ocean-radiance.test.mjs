// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { ReefCanopy } from '../client/js/render/reef-canopy.js';
import { caustics, seaVolume } from '../client/js/render/reef-light.js';
import { emitters, lightField, profile, radiance, tintWater } from '../client/js/render/ocean-radiance.js';
import { gardenCorals } from '../client/js/render/reef-models.js';
import { macroRock } from '../client/js/render/vent-colonies.js';

test('a dive lamp illuminates receivers without a camera-centred fog spot',()=>{
  assert.match(caustics,/float headlamp\(vec3 wp\)/);
  assert.match(caustics,/return uLamp\*beam/);
  for(const steps of [8,12,18]){
    const volume=seaVolume(steps);
    // A real ray can scatter, but never by applying a screen-space glow.
    assert.doesNotMatch(volume,/cameraMatrix\[2\]|mistK\*beam/);
    assert.match(volume,/q=ro-uLampOrigin/);
    assert.match(volume,/dot\(rd,uLampAxis\)/);
    assert.match(volume,/lampVisible\(ro\+rd\*t,along\)/);
    assert.match(volume,/hi=travel/);
    assert.ok(volume.includes('lampShaft(ro,rd,travel,suspended)'));
    assert.match(volume,/glow\+=uEmission\[j\]/);
    assert.match(volume,/dot\(rd,uWetSun.xyz\)/);
  }
});

test('optical transitions are continuous and respect the shelf and thermal masks',()=>{
  const out=new T.Vector4();
  assert.equal(profile(0,0,4,out).length(),0);
  assert.ok(profile(0,0,25,out).x>.95);
  assert.ok(profile(0,100,25,out).x<.65);
  assert.equal(profile(0,0,51,out).y,1);
  assert.equal(profile(0,2525,104,out).w,0);
  assert.equal(profile(0,2525,300,out).w,0);
  assert.equal(profile(0,2525,355,out).w,1);
  assert.equal(profile(0,105,355,out).w,0);
  assert.equal(profile(0,105,104,out).z,1);
  const light=d=>tintWater(new T.Color(0,0,0),1,profile(0,105,d,out),d);
  assert.ok(light(160).g>light(115).g);
  assert.ok(light(160).b>light(246).b && light(246).b>light(353).b);
  for(const x of [-170,0,60]){
    const prev=profile(x,1580,0,new T.Vector4());
    for(let i=0;i<=4050;i++){
      profile(x,1580,i*.1,out);
      assert.ok(out.clone().sub(prev).length()<.022);
      assert.ok(out.x+out.y+out.z+out.w<=1.00001);
      const c=tintWater(new T.Color(.003,.012,.039),.3,out,i*.1);
      assert.ok(c.toArray().every(v=>v>=0 && v<.2));
      prev.copy(out);
    }
  }
});
test('only luminous sites contribute; lights follow upward or hanging faces and clear on exit',()=>{
  const q={x:1,y:-14,z:2,scale:1,sy:3,phase:.25};
  const lights=emitters([{...q,name:'stone'},{...q,name:'smoker'},{...q,name:'bell',sy:-1.5}]);
  assert.equal(lights.length,2);
  assert.ok(lights[0].y>q.y && lights[1].y<q.y);
  lightField([{lights}],new T.Vector3(1,-12,2),1,12);
  const {uSource,uEmission}=radiance;
  assert.ok(uSource.value[0].w>0);
  assert.ok(uEmission.value[0].x>uEmission.value[0].z);
  assert.ok(uEmission.value[1].z>uEmission.value[1].x);
  assert.equal(uEmission.value[2].length(),0);
  lightField(null,null,0,0);
  assert.ok(uEmission.value.every(c=>!c.length()));
  assert.ok(uSource.value.every(p=>!p.length()));
});
test('candidate ranking limits light cost and ignores viewing direction and stream order',()=>{
  const lights=emitters(Array.from({length:10},(_,i)=>({name:'spire',scale:1,phase:1,sy:3,x:2*i,y:-46,z:1})));
  const origin=new T.Vector3(2,-43,1);
  const run=()=>{
    lightField([{lights}],origin,1,0);
    return radiance.uSource.value.map((v,i)=>[v.x,radiance.uEmission.value[i].length()]).sort((a,b)=>a[0]-b[0]);
  };
  const a=run();lights.reverse();
  assert.equal(a.length,4);assert.deepEqual(run(),a);
  origin.x=100;
  assert.ok(run().every(([,e])=>e===0));
  lightField(null,null,0,0);
});
test('the canopy only uses daylight at reachable depths; render target and autoclear are restored',()=>{
  const eye=new T.Vector3(1,-5,13),dir=new T.Vector3(.86,0,.41).normalize();
  const sun=new T.Vector4(.3,Math.sqrt(.87),.2,1),c=new ReefCanopy('medium');
  for(const u of [null,{kind:'lake',depth:2},{kind:'sea',depth:70}]){
    c.begin(eye,dir,sun,u);assert.ok(!c.active);
  }
  c.begin(eye,dir,sun.clone().setW(.05),{kind:'sea',depth:3});assert.ok(!c.active);
  c.begin(eye,dir,sun,{kind:'sea',depth:5});
  assert.ok(c.active && c.frustum.containsPoint(eye));
  const geometry=new T.BoxGeometry(),material=new T.ShaderMaterial();
  const mesh=new T.InstancedMesh(geometry,material,1);
  c.cast(mesh,{x:0,y:0,z:0,scale:1,sy:2,sz:1,yaw:.2,phase:1,rate:.5,tint:.7},1);
  const old={};let target=old;
  const r={getRenderTarget:()=>target,setRenderTarget:t=>{target=t;},clearDepth(){},autoClear:true,
    render(s){assert.equal(s.children[0].material.vertexShader,material.vertexShader);}};
  c.render(r);assert.equal(target,old);assert.ok(r.autoClear);
  assert.ok(c.uniforms.tCanopy.value.isDepthTexture);
  assert.equal(c.uniforms.canopyPixel.value,1/512);
  r.render=()=>{throw Error('test draw');};
  assert.throws(()=>c.render(r),/test draw/);
  assert.equal(target,old);assert.ok(r.autoClear);
  c.begin(eye,dir,sun,null);
  assert.equal(c.uniforms.canopyPixel.value,0);
  c.dispose();mesh.dispose();geometry.dispose();material.dispose();
});
test('near coral and igneous meshes retain indexed, unit-normal surfaces with bounded cost',()=>{
  const standard=gardenCorals();
  for(const [name,g] of Object.entries({...gardenCorals(true),...macroRock()})){
    if(standard[name])assert.ok(g.index.count>standard[name].index.count,name);
    assert.ok(g.index.count/3<=7200,name);
    const a=g.attributes,n=new T.Vector3();
    for(let i=0;i<a.position.count;i++){
      assert.ok(Math.abs(n.fromBufferAttribute(a.normal,i).length()-1)<.00001,name);
    }
    assert.ok(g.index.array.every(i=>i<a.position.count));
    g.dispose();
  }
  Object.values(standard).forEach(g=>g.dispose());
});
