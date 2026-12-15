// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {OceanWaves, PROBES} from '../client/js/render/ocean-fft.js';

const makeWaves = (renderer = {}) => new OceanWaves(renderer, {n:16,sizes:[72,18,4.5]});

test('legacy points preserve their exact uniforms, defaults, zero attenuation and fine footprint', () => {
  const w = makeWaves();
  try {
    const points = [{x:12,z:-7}, {x:0,z:0,k:0,px:0}, {x:-13,z:9,k:.65,px:.18}];
    w.probe(points);
    assert.deepEqual(w.probeMat.uniforms.uPts.value.slice(0,3).map(v=>v.toArray()), [[12,-7,1,1],[0,0,0,0],[-13,9,.65,.18]]);
    assert.deepEqual(w.probeMat.uniforms.uMixPts.value.slice(0,3).map(v=>v.toArray()), [[12,-7,1,0],[0,0,1,0],[-13,9,1,0]]);
    assert.equal(w.probeWant,3);
  } finally {w.dispose();}
});

test('second coordinates accept zeros, clamp finite weights and reset on a legacy request', () => {
  const w = makeWaves();
  try {
    const points = [-4,0,.25,1,5].map(blend=>({x:3,z:9,bx:0,bz:0,blend}));
    const before = structuredClone(points);
    w.probe(points);
    assert.deepEqual(points,before,'callers retain ownership of their points');
    assert.deepEqual(w.probeMat.uniforms.uMixPts.value.slice(0,5).map(v=>v.toArray()), [0,0,.25,1,1].map(b=>[0,0,b,0]));
    w.probe([{x:-2,z:4}]);
    assert.deepEqual(w.probeMat.uniforms.uMixPts.value[0].toArray(),[-2,4,1,0]);
  } finally {w.dispose();}
});

test('missing, nonnumeric or nonfinite blend fields safely select A without stale B state', () => {
  const w = makeWaves();
  try {
    for (const key of ['bx','bz','blend']) for (const bad of [undefined,null,NaN,Infinity,-Infinity,'0',false]) {
      w.probe([{x:3,z:-4,bx:7,bz:8,blend:.5}]);
      w.probe([{x:3,z:-4,bx:7,bz:8,blend:.5,[key]:bad}]);
      assert.deepEqual(w.probeMat.uniforms.uMixPts.value[0].toArray(),[3,-4,1,0],key+'='+bad);
    }
  } finally {w.dispose();}
});

test('96 points, six samplers and the original three-channel packed output remain within the WebGL2 budget', () => {
  const w = makeWaves();
  try {
    const U = w.probeMat.uniforms, shader = w.probeMat.fragmentShader;
    assert.equal(PROBES,96);assert.equal(w.probeRT.width,96);assert.equal(w.probeRT.height,1);
    assert.equal(w.probeBuf.length,96*4);assert.equal(w.probeOut.length,96*3);
    assert.equal(U.uPts.value.length,96);assert.equal(U.uMixPts.value.length,96);
    assert.ok(U.uMixPts.value.every(v=>v.z===1));
    w.probe(Array.from({length:100},(_,i)=>({x:i,z:-i,bx:i+1,bz:-i-1,blend:.5})));
    assert.equal(w.probeWant,96);assert.equal(U.uPts.value[95].x,95);assert.equal(U.uMixPts.value[95].x,96);
    let vectors=0,samplers=0;
    for (const [,type,decl] of shader.matchAll(/uniform\s+(\w+)\s+([^;]+);/g)) {
      for (const name of decl.split(',')) {vectors+=Number(name.match(/\[(\d+)\]/)?.[1]??1);if(type==='sampler2D')samplers++;}
    }
    assert.equal(vectors,202);assert.ok(vectors<=224);assert.equal(samplers,6);
    assert.match(shader,/clamp\(h \/ 16\.0 \+ 0\.5, 0\.0, 1\.0\) \* 65535\.0/);
    assert.match(shader,/clamp\(s \* 0\.5 \+ 0\.5, 0\.0, 1\.0\)/);
    w.probe([]);assert.equal(w.probeWant,0);
  } finally {w.dispose();}
});

test('GPU shader independently inverse-chops both coordinates and linearly mixes all three answers', () => {
  const w = makeWaves();
  try {
    const shader=w.probeMat.fragmentShader, sample=shader.slice(shader.indexOf('vec3 sampleProbe'),shader.indexOf('void main'));
    assert.equal((sample.match(/q = p - disp\(/g)||[]).length,3);
    assert.match(sample,/return vec3\(h,s\);/);
    assert.match(shader,/if \(blend >= 1\.0\) wave = sampleProbe\(uPts\[i\]\.xy,k,px\);/);
    assert.match(shader,/else if \(blend <= 0\.0\) wave = sampleProbe\(uMixPts\[i\]\.xy,k,px\);/);
    assert.match(shader,/else wave = mix\(sampleProbe\(uMixPts\[i\]\.xy,k,px\),sampleProbe\(uPts\[i\]\.xy,k,px\),blend\);/);
    assert.doesNotMatch(shader,/\b(?:normalize|inversesqrt|sqrt)\s*\(/);
    assert.match(shader,/max\(0\.00001,uPts\[i\]\.w\)/);
  } finally {w.dispose();}
});

test('asynchronous packed readback stays single-flight with the original count and ordering', async () => {
  let resolveRead,rejectRead,reads=0,passes=0;
  const w = makeWaves({readRenderTargetPixelsAsync(rt,x,y,width,height,buf){
    reads++;assert.equal(rt,w.probeRT);assert.deepEqual([x,y,width,height],[0,0,96,1]);
    buf.set([128,0,255,0]);buf.set([64,0,0,255],95*4);
    return new Promise((resolve,reject)=>{resolveRead=resolve;rejectRead=reject;});
  }});
  w._pass=(mat,rt)=>{assert.equal(mat,w.probeMat);assert.equal(rt,w.probeRT);passes++;};
  try {
    w.probe(Array.from({length:96},()=>({x:0,z:0,bx:1,bz:1,blend:.5})));
    w._probe(0);assert.equal(w.probeBusy,true);assert.equal(w.probeCount,0);
    w.probe([{x:2,z:3}]);w._probe(1);assert.equal(reads,1);assert.equal(passes,1);
    resolveRead();await Promise.resolve();
    assert.equal(w.probeBusy,false);assert.equal(w.probeCount,96);
    assert.equal(w.probeOut[0],Math.fround(((128*256)/65535-.5)*16));
    assert.deepEqual(Array.from(w.probeOut.slice(1,3)),[1,-1]);
    assert.equal(w.probeOut[95*3],Math.fround(((64*256)/65535-.5)*16));
    assert.deepEqual(Array.from(w.probeOut.slice(95*3+1,96*3)),[-1,1]);
    w._probe(1);assert.equal(reads,2);rejectRead(Error('readback unavailable'));await Promise.resolve();
    assert.equal(w.probeBusy,false);assert.equal(w.probeCount,96);
  } finally {w.dispose();}
});

// Opt-in, isolated one-frame GPU check using the existing tools/lib/browser.cjs
// fixture harness. Do not run alongside the live world GPU verification.
// TMPDIR=/tmp OCEAN_PROBE_GPU=1 node --test tests/ocean-probe-blend.test.mjs
// Prefer first-class browser verification; this fixture is its explicit fallback.
test('GPU: 96 packed probes match A, B, linear blends and zero-current amplitude', {skip:process.env.OCEAN_PROBE_GPU!=='1',timeout:30000}, async () => {
  const require=createRequire(import.meta.url),{chromium}=require('playwright-core'),{launchOptions}=require('../tools/lib/browser.cjs');
  const browser=await chromium.launch({...launchOptions(),ignoreDefaultArgs:['--enable-unsafe-swiftshader']});
  try {
    const page=await browser.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.route('http://ocean-probe.test/**',route=>{
      const p=new URL(route.request().url()).pathname;
      if(p==='/')return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js"}}</script><canvas></canvas>'});
      const file=p.startsWith('/vendor/three/')?new URL('../node_modules/three/'+p.slice(14),import.meta.url):new URL('../client'+p,import.meta.url);
      return route.fulfill({contentType:'text/javascript',body:readFileSync(file)});
    });
    await page.goto('http://ocean-probe.test/');
    const result=await page.evaluate(async()=>{
      const T=await import('three'),{OceanWaves,seaState}=await import('/js/render/ocean-fft.js');
      const r=new T.WebGLRenderer({canvas:document.querySelector('canvas')}),w=new OceanWaves(r,{n:16,sizes:[72,18,4.5]});
      try {
        const base=Array.from({length:16},(_,i)=>({x:i*2.7,z:i*.79,bx:i*2.7+11,bz:i*.79-7,k:.7,px:.18}));
        const points=[...base.map(({bx,bz,...p})=>p),...base.map(p=>({...p,x:p.bx,z:p.bz})),
          ...base.map(p=>({...p,blend:0})),...base.map(p=>({...p,blend:1})),
          ...base.map(p=>({...p,blend:.25})),...base.map(p=>({...p,bx:p.x,bz:p.z,blend:.37}))];
        w.setSea(seaState({wind:8}),0);w.probe(points);w.update(37,1);
        for(let i=0;w.probeBusy&&i<100;i++)await new Promise(resolve=>setTimeout(resolve,5));
        if(w.probeBusy||w.probeCount!==96)throw Error('probe readback incomplete');
        return {out:Array.from(w.probeOut),bytes:Array.from(w.probeBuf),glError:r.getContext().getError()};
      } finally {w.dispose();r.dispose();}
    });
    assert.deepEqual(errors,[]);assert.equal(result.glError,0);
    assert.ok(result.out.slice(0,48).some((v,i)=>i%3===0&&Math.abs(v)>.005),'nonzero reference waves');
    for(let i=0;i<16;i++) {
      for(const [group,reference] of [[2,1],[3,0]])
        assert.deepEqual(result.bytes.slice((group*16+i)*4,(group*16+i+1)*4),result.bytes.slice((reference*16+i)*4,(reference*16+i+1)*4));
      for(let c=0;c<3;c++) {
        const a=result.out[i*3+c],b=result.out[(16+i)*3+c],tolerance=c===0?2*16/65535:2*2/255;
        assert.ok(Math.abs(result.out[(64+i)*3+c]-(b*.75+a*.25))<=tolerance,'linear component '+c);
        assert.ok(Math.abs(result.out[(80+i)*3+c]-a)<=tolerance,'coincident component '+c);
      }
    }
  } finally {await browser.close();}
});
