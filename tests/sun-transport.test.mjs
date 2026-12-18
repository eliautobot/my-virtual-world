// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { marine, seaVolume, caustics } from '../client/js/render/reef-light.js';
import { lightGrid, SunTransport } from '../client/js/render/sun-transport.js';

test('light stays asleep above the sea, in fresh water, at night and in the abyss',()=>{
  const light=new SunTransport(null,'low',{},'','');
  const p=new THREE.Vector3();
  for(const under of [null,{kind:'river',depth:2},{kind:'lake',depth:5},{kind:'sea',depth:107}]){
    light.update(p,under);
    assert.equal(marine.uSunRegion.value.w,0);
  }
  const saved=marine.uWetSun.value.w;
  try{
    marine.uWetSun.value.w=.055;
    light.update(p,{kind:'sea',depth:5});
    assert.equal(light.atlas,undefined);
  }finally{marine.uWetSun.value.w=saved;light.dispose();}
});

test('the same continuous sun-space density feeds surface receivers and scattering',()=>{
  const shared=caustics.slice(caustics.indexOf('float sunSlice'),caustics.indexOf('uniform float uLamp'));
  assert.match(shared,/textureLod\(uSunFlux/);
  assert.match(shared,/surfacePoint\(p,d\)/);
  for(const steps of [8,12,18]){
    const volume=seaVolume(steps);
    assert.ok(volume.includes(shared));
    assert.match(volume,/float flux=sunDensity\(p,/);
    assert.doesNotMatch(volume.slice(volume.indexOf('float stepM=')),/seaClock|noiseVolume/);
  }
  assert.match(caustics,/float reefSun\(vec3 p\)/);
  assert.ok(lightGrid.low.n**2*8<=135000);
  assert.ok(lightGrid.medium.n**2*8<=410000);
});

// An isolated optical bench, using the real GPU producer. A single known
// wave makes the position of each focus independently predictable.
test('GPU: a still surface transmits uniformly; a crest concentrates light and carries it with the wave',
  {skip:process.env.SUN_GPU!=='1',timeout:60000},async()=>{
    const require=createRequire(import.meta.url);
    const {chromium}=require('playwright-core');
    const {launchOptions}=require('../tools/lib/browser.cjs');
    const browser=await chromium.launch(launchOptions());
    try{
      const page=await browser.newPage(),errors=[];
      page.on('pageerror',err=>errors.push(String(err)));
      page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
      await page.route('http://sun.test/**',route=>{
        const p=new URL(route.request().url()).pathname;
        if(p==='/')return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js","three/addons/":"/vendor/three/examples/jsm/"}}</script><canvas></canvas>'});
        // Reef lighting shares the world's geothermal field with the terrain.
        const file=p.startsWith('/vendor/three/')?new URL('../node_modules/three/'+p.slice(14),import.meta.url):
          new URL((p.startsWith('/shared/')?'..':'../client')+p,import.meta.url);
        return route.fulfill({contentType:'text/javascript',body:readFileSync(file)});
      });
      await page.goto('http://sun.test/');
      const result=await page.evaluate(async()=>{
        const T=await import('three'),{SunTransport}=await import('/js/render/sun-transport.js');
        const {marine}=await import('/js/render/reef-light.js');
        const r=new T.WebGLRenderer({canvas:document.querySelector('canvas')});
        const gl=r.getContext();
        const us={height:{value:0},shift:{value:0},uWaterLevel:{value:0}};
        // Four metre wave, prescribed surface gradient and no foam.
        const field=`
          uniform float height,shift,uWaterLevel;
          float wave(vec2 p){return 1.57079633*(p.x-shift);}
          float waterSurfaceHeight(vec2 p,float px,out vec2 q){q=p;return height*cos(wave(p));}
          float swDepth(vec2 p){return 30.;}
          vec3 rippleAt(vec2 p,float y){return vec3(0.);}
          float coastWeight(vec2 p){return 0.;}
          vec4 coastSurf(vec2 p){return vec4(0.);}
          vec4 coastState(vec2 p){return vec4(0.);}
          bool mkDry(vec3 wp){return false;}
        `;
        const normal=`
          vec3 waterNormal=normalize(vec3(height*1.57079633*sin(wave(vOcP)),1.,0.));
          float mkF=0.,mkA=0.,caps=0.;
        `;
        const camera=new T.Vector3(0,-5,0);
        const light=new SunTransport(r,'low',us,field,normal);
        const state={kind:'sea',depth:5};
        function row(layer,target=light.atlas){
          const {n}=light.grid, prior=r.getRenderTarget(),raw=light.bytes?new Uint8Array(n*4):new Float32Array(n*4);
          r.setRenderTarget(target);
          gl.readPixels(n*(layer%4),n*(layer>>2)+n/2,n,1,gl.RGBA,light.bytes?gl.UNSIGNED_BYTE:gl.FLOAT,raw);
          r.setRenderTarget(prior);
          return Array.from(raw.filter((_,i)=>i%4===0),x=>x*(light.bytes?8/255:1)).slice(n/4,3*n/4);
        }
        try{
          marine.uWetSun.value.set(0,1,0,1);
          light.update(camera,state);
          const flat=row(2);
          us.height.value=.28;
          light.update(camera,state);
          const a=row(2),near=row(0);
          light.update(camera,state);
          const still=row(2);
          us.shift.value=1;
          light.update(camera,state);
          const moved=row(2);
          // Frozen wave, moving diver. Shift the patch right, then
          // compare the overlapping world texels, not screen pixels.
          us.uTime={value:1};
          light.update(camera,state);
          const start=row(0,light.previous);
          camera.x=2;
          us.uTime.value+=1/60;
          light.update(camera,state);
          const shifted=row(0,light.previous);
          // A real change, unlike the patch shift, should settle over
          // time. Leaving the water must discard that history.
          us.shift.value=2;
          us.uTime.value+=1/60;
          light.update(camera,state);
          const glint=row(0,light.previous);
          light.update(camera,null);
          light.update(camera,state);
          const fresh=row(0,light.previous);
          const restarted=marine.uSunColumns.value===light.previous.texture;
          const error=gl.getError();
          return {flat,near,a,still,moved,error,start,shifted,glint,fresh,restarted,auto:r.autoClear,restored:r.getRenderTarget()===null};
        }finally{light.dispose();r.dispose();}
      });
      // A one-pixel silhouette against the far plane: none of its four
      // reduced-resolution neighbours saw the same object. Use a green
      // test volume on black to measure how much water was reconstructed.
      const edge=await page.evaluate(async()=>{
        const T=await import('three');
        const {AtmospherePass}=await import('/js/render/atmosphere.js');
        const r=new T.WebGLRenderer(), pass=new AtmospherePass({q:{name:'low',pr:1},renderer:r});
        const camera=new T.PerspectiveCamera(60,1,.1,1000);
        const target=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
        const textures=[];
        const pixel=(r,g=0)=>{
          const tex=new T.DataTexture(new Float32Array([r,g,0,0]),1,1,T.RGBAFormat,T.FloatType);
          tex.needsUpdate=true;textures.push(tex);return tex;
        };
        try{
          const u=pass.compositeMaterial.uniforms;
          u.tVolume.value=pixel(0,.5);
          u.tVolumeDepth.value=pixel(Math.log2(16001)/16,1);
          u.tDiffuse.value=pixel(0);
          u.volumeSize.value.set(1,1);
          u.invProjection.value.copy(camera.projectionMatrixInverse);
          pass.quad.material=pass.compositeMaterial;
          r.setRenderTarget(target);
          function read(distance,depth=6){
            u.oceanDepth.value=depth;
            u.tDepth.value=pixel(.5+.5*new T.Vector3(0,0,-distance).project(camera).z);
            pass.quad.render(r);
            const rgb=new Uint8Array(4);
            r.readRenderTargetPixels(target,0,0,1,1,rgb);
            return rgb[1];
          }
          return [read(80),read(12),read(.2),read(12,0),r.getContext().getError()];
        }finally{
          for(const t of textures)t.dispose();
          target.dispose();pass.dispose();r.dispose();
        }
      });
      const [far,plant,hand,air,glError]=edge;
      assert.ok(far>=126 && far<=129,'full haze behind a distant silhouette');
      assert.ok(plant>64 && plant<far,'partial light, not a black hole across the kelp');
      assert.ok(hand<6,'no distant haze on a near hand');
      assert.equal(air,0);assert.equal(glError,0);
      assert.deepEqual(errors,[]);
      const {flat,near,a,still,moved,error,auto,restored}=result;
      assert.equal(error,0);assert.ok(auto&&restored);
      const {start,shifted,glint,fresh,restarted}=result;
      assert.ok(restarted);
      for(let i=10;i<start.length-10;i++)
        assert.ok(Math.abs(start[i]-shifted[i-8])<.015,'sun column remains fixed across a patch shift');
      const difference=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
      const jump=difference(fresh,shifted);
      assert.ok(jump>.1,'new wave after re-entry, no stale history');
      assert.ok(difference(glint,shifted)>.015*jump && difference(glint,shifted)<.25*jump,
        'rapid glint is damped but still moves');
      assert.ok(Math.max(...flat)-Math.min(...flat)<.012);
      assert.ok(Math.abs(flat[4]-.98)<.08);
      assert.deepEqual(a,still);
      assert.ok(Math.max(...a)>Math.max(...near)+.15,'stronger focus at depth');
      assert.ok(a[32]>a[40]*1.5,'bright below the crest, dim below the trough');
      // One metre in this grid corresponds to four pixels.
      for(let i=8;i<a.length-8;i++)assert.ok(Math.abs(a[i]-moved[i+4])<.03);
    }finally{await browser.close();}
  });
