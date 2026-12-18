// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { spawnSync } from 'node:child_process';
import * as T from 'three';
import { marine } from '../client/js/render/reef-light.js';
import { geology, sediment } from '../client/js/render/seabed.js';

const hooks=registerHooks({resolve(spec,ctx,next){
  if(spec==='./scene.js')return {url:'data:text/javascript,export const GU=new Proxy({},{get:(o,k)=>o[k]??=({value:0})});',shortCircuit:true};
  if(spec==='../core/state.js')return {url:'data:text/javascript,export const bus={on(){},off(){},emit(){}};export const S={};',shortCircuit:true};
  if(spec.startsWith('/shared/'))return next(new URL('../'+spec.slice(1),import.meta.url).href,ctx);
  return next(spec,ctx);
}});
const {reefMaterial}=await import('../client/js/render/reef-material.js');
hooks.deregister();

test('close finishes share lamp depth and flux; only rocks or painted animals have a third sampler',()=>{
  const atlas=new T.Texture(),diver={value:new T.Vector3()};
  const varyings=source=>[...source.matchAll(/varying\s+(\w+)\s+([^;]+);/g)].map(m=>m[0]).sort();
  for(const style of [0,1,2,3,4,5,6,7,8,11,12,13,14,15,16,17]){
    const rock=[0,11,14].includes(style);
    for(const map of style>=3 && style<=8?[null,atlas]:[null]){
      const mat=reefMaterial(0,style,diver,map);
      const {uniforms,vertexShader:v,fragmentShader:f}=mat;
      assert.equal(uniforms.uLampDepth,marine.uLampDepth);
      assert.equal(uniforms.uSunFlux,marine.uSunFlux);
      assert.equal(f.match(/uniform\s+(?:highp\s+)?sampler\w+/g).length,rock||map?3:2);
      assert.deepEqual(varyings(v),varyings(f));
      assert.equal(f.match(/headlamp\(P\)/g).length,1,'do not resample the shadow for highlights');
      if(map){
        assert.equal(uniforms.ink.value,map);
        assert.equal(f.match(/texture2D\(ink,/g).length,1);
        assert.match(v,/inkUV=uv;/);
        assert.match(f,/dot\(coat,/);
      }
      if(style===17){
        assert.match(v,/tissueP=aRibbon/);
        assert.match(f,/bumps=blade\(tissueP\)/);
      }
      if(style===1||style===12||style===17)assert.match(v,/meadowFlow\(anchor.xz,uBreeze,clock/);
      if(style===1||style===12){
        assert.match(v,/tissueP=position\*/);
        assert.match(f,/bumps=blade\(tissueP\)/);
      }
      if(rock){
        assert.match(f,/rock\.polish/);
        assert.doesNotMatch(f.split('void main()')[1],/c\s*\*=.*(?:fine|fleck|grit|noise)/i);
      }
      mat.dispose();
    }
  }
  atlas.dispose();
});

const cpp=spawnSync('cpp',['--version']);
test('lite and no-texture floor paths strip the expensive interpolation and shell ribs where appropriate',
  {skip:cpp.error?.code==='ENOENT'},()=>{
  for(const lite of [false,true])for(const texture of [false,true]){
    const flags=[...(lite?['-DGD_LITE']:[]),...(texture?['-DGD_NTEX']:[])];
    const {status,stdout,stderr}=spawnSync('cpp',['-P','-undef','-nostdinc',...flags,'-'],
      {input:geology+sediment,encoding:'utf8'});
    assert.equal(status,0,stderr);
    assert.equal(stdout.includes('uGNoise'),texture);
    assert.equal(stdout.match(/texelFetch\(/g)?.length??0,texture&&!lite?4:0);
    assert.equal(stdout.includes('ribs=cos('),!lite);
    assert.match(stdout,/floor\(cell\)/);
    assert.doesNotMatch(stdout,/uniform\s+sampler/);
  }
});
