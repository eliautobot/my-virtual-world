// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as T from 'three';
import { marine } from '../client/js/render/reef-light.js';

const hooks=registerHooks({resolve(spec,ctx,next){
  if(spec==='./scene.js')return {url:'data:text/javascript,export const GU=new Proxy({},{get:(o,k)=>o[k]??=({value:0})});',shortCircuit:true};
  if(spec==='../core/state.js')return {url:'data:text/javascript,export const bus={on(){},off(){},emit(){}};export const S={};',shortCircuit:true};
  if(spec.startsWith('/shared/'))return next(new URL('../'+spec.slice(1),import.meta.url).href,ctx);
  return next(spec,ctx);
}});
const {groundDetail,groundNoise}=await import('../client/js/render/ground-detail.js');
const {reefMaterial}=await import('../client/js/render/reef-material.js');
const {underwater,shoreFoam}=await import('../client/js/render/water.js');
hooks.deregister();

test('floor relief uses only terrain textures plus the sunlight and lamp depth maps at every tier',()=>{
  for(const lite of [false,true]) {
    const mat=groundDetail(shoreFoam(new T.MeshStandardMaterial(),0,null,{}),
      {lite,sea:0,...(!lite?{map:{},bake:{}}:{})});
    const compile=()=>{
      const shader={...T.ShaderLib.standard,uniforms:{}};
      mat.onBeforeCompile(shader,{});
      return shader;
    };
    const samplers=s=>s.match(/uniform\s+(?:highp\s+)?sampler\w+\s+[^;]+;/g)??[];
    const before=samplers(compile().fragmentShader);
    underwater(mat,0,{floor:true});
    const {uniforms,fragmentShader:s}=compile();
    assert.deepEqual(samplers(s),['uniform sampler2D uSunFlux;','uniform highp sampler2DShadow uLampDepth;',...before]);
    assert.equal(uniforms.uSunFlux,marine.uSunFlux);
    assert.equal(uniforms.uLampDepth,marine.uLampDepth);
    assert.equal(uniforms.uGNoise.value,groundNoise());
    assert.match(s,/normal=bedNormal\([\s\S]+#include <lights_physical_fragment>[\s\S]+reefSun\(uwP\)[\s\S]+headlamp\(uwP\)/);
    mat.dispose();
  }
});

test('only stone and vent batches bind terrain noise; all share two lighting inputs',()=>{
  for(const style of [0,11,13,3,10]){
    const rock=style===0 || style===11;
    const mat=reefMaterial(0,style,{value:new T.Vector3()});
    assert.equal(mat.fragmentShader.match(/uniform sampler2D /g).length,rock?2:1);
    assert.equal(mat.fragmentShader.match(/uniform highp sampler2DShadow /g).length,1);
    assert.equal(mat.uniforms.uLampDepth,marine.uLampDepth);
    assert.equal(mat.fragmentShader.includes('n=bedNormal('),rock);
    assert.equal(mat.uniforms.uGNoise?.value,rock?groundNoise():undefined);
    assert.equal(mat.uniforms.uSunFlux,marine.uSunFlux);
    mat.dispose();
  }
});
