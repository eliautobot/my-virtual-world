// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import './helpers/client-paths.mjs';
import { animalLight, animalMaterial, wetSkin } from '../client/js/render/animal-light.js';
import { marine, shadeFrom } from '../client/js/render/reef-light.js';

globalThis.window={devicePixelRatio:1};
const { faunaMaterial }=await import('../client/js/render/fauna-models.js');
const { reefMaterial }=await import('../client/js/render/reef-material.js');
const { PelagicModels }=await import('../client/js/render/pelagic-models.js');
const { GU }=await import('../client/js/render/scene.js');
delete globalThis.window;

function compile(mat){
  const shader={...T.ShaderLib.standard,uniforms:{}};
  mat.onBeforeCompile(shader);
  return shader;
}
function checkReceiver({uniforms,fragmentShader:f}){
  assert.ok(f.includes(animalLight));
  for(const name of ['uWetSun','uGrotto','uGrottoAxis','uSunFlux','uLampDepth','uSource','uEmission','uLure'])
    assert.equal(uniforms[name],marine[name],name);
  assert.equal(f.match(/headlamp\(P\)/g).length,1);
  assert.equal(f.match(/reefSun\(P\)/g).length,1);
}

test('direct and diffuse transmission lose red first, fading continuously into darkness',()=>{
  const paths=[...animalLight.matchAll(/exp\(-vec3\(([^)]+)\)\*depth\)/g)];
  assert.equal(paths.length,2);
  for(const [,loss] of paths){
    const transmit=d=>loss.split(',').map(k=>Math.exp(-Number(k)*d));
    assert.deepEqual(transmit(0),[1,1,1]);
    const [r,g,b]=transmit(30);
    assert.ok(0<r && r<g && g<b && b<1);
    assert.ok(transmit(100)[2]>.05);
    assert.ok(transmit(250)[2]<.01 && transmit(400)[2]<.001);
  }
  assert.match(animalLight,/exposure=openWater\(P\)/);
  assert.match(animalLight,/roofDistance\(P.xz-uGrotto.xz\)/);
  // The lamp, hot rock and luminous prey illuminate independently of daylight.
  const local=animalLight.slice(animalLight.indexOf('float beam=headlamp'));
  assert.match(local,/dot\(n,L\)/);
  assert.match(local,/colonyLight\(P,n\)/);
  assert.match(local,/uLure.xyz-P/);
  assert.doesNotMatch(local,/depth|uWetSun|opening|exposure/);
});

test('procedural tissue uses its posed world position, fog, and luminous regions without UVs',()=>{
  const mat=animalMaterial();
  checkReceiver(mat);
  assert.ok(mat.fog && mat.vertexColors && mat.side===T.DoubleSide);
  assert.match(mat.vertexShader,/attribute float glow;/);
  assert.match(mat.vertexShader,/P=\(modelMatrix\*vec4\(position,1\.\)\)/);
  assert.doesNotMatch(mat.vertexShader,/\buv\b/);
  assert.match(mat.fragmentShader,/uDiveSurface.x-P.y/);
  assert.match(mat.fragmentShader,/c\+=tissue.rgb\*tissue.a;[\s\S]+animalReturn\(depth,range\)/);
  assert.equal(mat.fragmentShader.match(/uniform\s+(?:highp\s+)?sampler\w+/g).length,2);
  shadeFrom({x:10,z:11,base:-24,mega:true,length:29,sin:1,cos:0});
  assert.deepEqual(mat.uniforms.uGrotto.value.toArray(),[10,-9,11,29]);
  shadeFrom(null);
  assert.equal(mat.uniforms.uGrotto.value.w,0);
  mat.dispose();
});

test('coastal animation and pigment survive; only wet fragments use the new light field',()=>{
  const mat=faunaMaterial('reeffish'),sea={value:-2.4};
  const dry=compile(mat),key=mat.customProgramCacheKey();
  const wet=compile(wetSkin(mat,sea));
  checkReceiver(wet);
  assert.notEqual(mat.customProgramCacheKey(),key);
  assert.equal(wet.vertexShader,dry.vertexShader);
  assert.equal(wet.uniforms.uTime,dry.uniforms.uTime);
  assert.equal(wet.uniforms.uAnimalSea,sea);
  assert.match(wet.fragmentShader,/vTone.a/);
  assert.match(wet.fragmentShader,/cameraPosition-transpose\(mat3\(viewMatrix\)\)\*vViewPosition/);
  assert.match(wet.fragmentShader,/depth=uAnimalSea-P.y;\s*if\(depth>0\.\)/);
  assert.match(wet.fragmentShader,/totalEmissiveRadiance\*vColor.rgb/);
  assert.match(wet.fragmentShader,/#include <fog_fragment>/);
  mat.dispose();
});

test('pelagic batches retain the same albedo as a camera moves between strata',()=>{
  const mat=wetSkin(new T.MeshStandardMaterial()),mesh=new T.InstancedMesh(new T.BoxGeometry(),mat,2);
  const wet=compile(mat);
  checkReceiver(wet);
  assert.match(wet.fragmentShader,/depth=uDiveSurface.x-P.y/);
  const models=new PelagicModels(new T.Group());
  models.draws.set('test',{meshes:[mesh],count:2});
  const original=mat.color.clone(),camera=GU.uCamP.value.clone();
  const plane=marine.uDiveSurface.value.clone();
  try{
    marine.uDiveSurface.value.x=-2.4;
    for(const depth of [1,49,250,400]){
      GU.uCamP.value.y=-2.4-depth;
      models.end();
      assert.ok(mat.color.equals(original));
    }
  }finally{
    GU.uCamP.value.copy(camera);
    marine.uDiveSurface.value.copy(plane);
    mesh.geometry.dispose();
    models.dispose();
  }
});

test('all six moving reef styles share lighting on painted and local meshes, with no camera fill',()=>{
  const tex=new T.Texture();
  for(const atlas of [tex,null])for(let kind=3;kind<=8;kind++){
    const mat=reefMaterial(-2.4,kind,{value:new T.Vector3()},atlas);
    checkReceiver(mat);
    assert.match(mat.fragmentShader,/depth=sea-P.y/);
    assert.match(mat.fragmentShader,/animalSkin\(P,n,eye,depth,d,paint,/);
    assert.doesNotMatch(mat.fragmentShader,/beam=.*smoothstep\([^;]+,d\)/);
    mat.dispose();
  }
  tex.dispose();
});
