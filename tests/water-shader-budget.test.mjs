// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {spawnSync} from 'node:child_process';
import * as T from 'three';
import {applyWaterShaderBudget,WATER_BUDGET_BASE_SAMPLERS} from '../client/js/render/water-shader-budget.js';

const hooks=registerHooks({resolve(spec,ctx,next){
 if(spec==='./scene.js')return{url:'data:text/javascript,export const GU=new Proxy({},{get:(o,k)=>o[k]??=({value:0})});',shortCircuit:true};
 if(spec==='../core/state.js')return{url:'data:text/javascript,export const bus={on(){},off(){},emit(){}};export const S={};',shortCircuit:true};
 if(spec.startsWith('/shared/'))return next(new URL('../'+spec.slice(1),import.meta.url).href,ctx);
 return next(spec,ctx);
}});
const {inlandWater}=await import('../client/js/render/inland-water.js');
const {Ocean}=await import('../client/js/render/water.js');
hooks.deregister();
const field={waves:{},uniforms:{}};
function compile(material,maxTextures){
 const shader={uniforms:{},vertexShader:T.ShaderLib.physical.vertexShader,fragmentShader:T.ShaderLib.physical.fragmentShader};
 material.onBeforeCompile(shader,{capabilities:{maxTextures}});
 return shader;
}

test('16-unit inland variants retain shape/normals/ripples and remove all fragment displacement reads',()=>{
 for(const kind of ['lake','river']){
  const material=inlandWater(kind,field),high=compile(material,32),low=compile(material,16);
  assert.match(high.fragmentShader,/sampleP-=ocDisp/);
  assert.match(high.fragmentShader,/texture2D\(uAbove/);
  assert.doesNotMatch(low.fragmentShader,/\buOcD[012]\b|\buAbove\b|\bocDisp\(/);
  assert.match(low.fragmentShader,/sampleP=vSampleP;/);
  for(const name of ['uOcN0','uOcN1','uOcN2','uRipple','uInlandOptColor','uInlandOptDepth'])assert.ok(low.fragmentShader.includes(name),name);
  assert.match(low.vertexShader,/transformed\.y\+=h;vLap=h;vSampleP=sampleP;/);
  assert.match(low.vertexShader,/textureLod\(uOcD0,sampleP\/uOcL.x,0\.\)\.w/);
  assert.match(low.fragmentShader,/gl_FrontFacing == \(uUnder > 0.5\)/);
  assert.match(low.fragmentShader,/vec3 uwRim = uUnderCol \* 1.6, uwSky = uwRim;/);
  assert.match(low.fragmentShader,/gl_FragColor = vec4\(uwC, 1.0\)/);
  material.dispose();
 }
});

test('budget application is idempotent and high-capability/unknown contexts are unchanged',()=>{
 const material=inlandWater('lake',field),high=compile(material,32),expected={...high};
 applyWaterShaderBudget(high,{capabilities:{maxTextures:32}});assert.deepEqual(high,expected);
 applyWaterShaderBudget(high,{});assert.deepEqual(high,expected);
 applyWaterShaderBudget(high,{capabilities:{maxTextures:16}});const low={...high};
 applyWaterShaderBudget(high,{capabilities:{maxTextures:16}});assert.deepEqual(high,low);
 material.dispose();
});

test('short wind waves use one slope field for the sea and transmitted light, without doubling the FFT',()=>{
 for(const waves of [null,{n:128,dispose(){}}]){
  const ocean=new Ocean(0,null,undefined,waves);
  try{
   const {field,normal}=ocean.light,shader=compile(ocean.material,16);
   assert.ok(shader.fragmentShader.includes(normal));
   assert.equal(normal.includes('windChop(vOcP,px)'),!waves);
   assert.equal(field.includes('vec2 windChop('),!waves);
   if(!waves){
    const packet=field.split('vec2 windChop(')[1].split('return sum*')[0];
    assert.match(packet,/uWind\.xz/);
    assert.match(packet,/omega\*uTime/);
    assert.match(packet,/smoothstep\(.*vec4\(px\)/);
    assert.doesNotMatch(packet,/texture|sampler/);
   }
  }finally{ocean.dispose();}
 }
});

test('non-FFT fallback remains usable without extra capture samplers',()=>{
 for(const kind of ['river','lake']){
  const simple=inlandWater(kind),fallback=compile(simple,16);
  assert.doesNotMatch(fallback.vertexShader,/vWaterBudgetFoam/);
  assert.match(fallback.fragmentShader,/gerstnerFiltered/);
  assert.doesNotMatch(fallback.fragmentShader,/\buOcD[012]\b|\buAbove\b/);
  simple.dispose();
 }
});

const cpp=spawnSync('cpp',['--version'],{encoding:'utf8'});
function preprocess(source,{spots=0,shadows=0,area=0,enabled=true}={}){
 const chunks=source=>source.replace(/#include <([\w]+)>/g,(_,name)=>chunks(T.ShaderChunk[name]));
 const counts={NUM_SPOT_LIGHT_MAPS:spots,NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS:0,NUM_SPOT_LIGHT_SHADOWS:0,NUM_SUN_LIGHT_SHADOWS:0,NUM_DIR_LIGHT_SHADOWS:shadows,NUM_POINT_LIGHT_SHADOWS:0,NUM_SUN_LIGHTS:0,NUM_SPOT_LIGHT_COORDS:spots,NUM_SPOT_LIGHTS:spots,NUM_DIR_LIGHTS:shadows,NUM_RECT_AREA_LIGHTS:area,NUM_POINT_LIGHTS:0,NUM_HEMI_LIGHTS:0};
 source=chunks(source).replace(/\bNUM_\w+\b/g,name=>counts[name]??0);
 const defines=['STANDARD','PHYSICAL','INLAND_FFT','USE_ENVMAP','ENVMAP_TYPE_CUBE_UV','SHADOWMAP_TYPE_PCF',...(enabled?['USE_SHADOWMAP']:[])];
 const result=spawnSync('cpp',['-P','-undef','-nostdinc','-'],{input:defines.map(n=>'#define '+n+' 1').join('\n')+'\n'+source,encoding:'utf8',maxBuffer:4*1024*1024});
 assert.equal(result.status,0,result.stderr);return result.stdout;
}
function samplerCount(source){
 let count=0;
 for(const match of source.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?sampler\w+\s+([^;]+);/g))
  for(const name of match[1].split(','))count+=Number(name.match(/\[\s*(\d+)\s*\]/)?.[1]??1);
 return count;
}

test('ShaderLib preprocessing caps declared fragment samplers including lights and shadows', {skip:cpp.status!==0?'C preprocessor unavailable; run live GL sampler gate':false},()=>{
 assert.equal(WATER_BUDGET_BASE_SAMPLERS,14);
 for(const kind of ['river','lake']){
  const material=inlandWater(kind,field),shader=compile(material,16);
  applyWaterShaderBudget(shader,{capabilities:{maxTextures:16}});
  assert.ok(samplerCount(preprocess(shader.vertexShader))<=16,'vertex sampler budget');
  for(const lighting of [{},{spots:1},{spots:1,shadows:1},{spots:1,shadows:2},{spots:6,shadows:4},{spots:1,shadows:2,enabled:false},{spots:2,shadows:2,area:1},{area:1}]){
   const source=preprocess(shader.fragmentShader,lighting),count=samplerCount(source);
   assert.ok(count<=16,JSON.stringify(lighting)+' declared '+count+' fragment samplers');
   if((lighting.spots||0)+(lighting.enabled===false?0:lighting.shadows||0)+(lighting.area?2:0)>2){
    assert.doesNotMatch(source,/uniform sampler2D spotLightMap/);
    assert.doesNotMatch(source,/uniform sampler2DShadow directionalShadowMap/);
   }
  }
  const supported=preprocess(shader.fragmentShader,{spots:1,shadows:1});
  assert.match(supported,/spotLightMap\[ 1 \]/);
  assert.match(supported,/directionalShadowMap\[ 1 \]/);
  material.dispose();
 }
});
