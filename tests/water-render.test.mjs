// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { waveHeight, depthLimitedHeight } from '../client/js/render/water-state.js';
import { WATER_GLSL, WATER_COMPOSITE } from '../client/js/render/water-optics.js';
import { OceanWaves, createOceanWaves, seaState } from '../client/js/render/ocean-fft.js';

test('weather height is finite, bounded and grows from calm to storm', () => {
  assert.ok(waveHeight({wind:{speed:18},storm:1}) > waveHeight({wind:{speed:3},storm:0}) * 2);
  for (const w of [{}, {wind:{speed:NaN},storm:Infinity}, {wind:{speed:-10},storm:-1}, {wind:{speed:1000},storm:100}])
    assert.ok(waveHeight(w) >= .18 && waveHeight(w) <= 4.0);
});
test('fallback wave amplitude has no fixed-depth stop or separate shore oscillator',()=>{
  for(const d of [.01,.05,.2,1,3,5,8,30]){assert.ok(depthLimitedHeight(.5,d)>0);assert.ok(depthLimitedHeight(-.5,d)<0);}
  for(let d=.01;d<12;d+=.01)assert.ok(Math.abs(depthLimitedHeight(.5,d)-depthLimitedHeight(.5,d+.001))<.001);
});
test('the rendered shoreline and craft share one shallow-water state, not a contour clock',()=>{
  const water=fs.readFileSync(new URL('../client/js/render/water.js',import.meta.url),'utf8');
  const solver=fs.readFileSync(new URL('../client/js/render/water-shallows.js',import.meta.url),'utf8');
  const probe=fs.readFileSync(new URL('../client/js/render/sea-probe.js',import.meta.url),'utf8');
  assert.ok(!water.includes('swSurf('));assert.ok(!water.includes('swPhase('));assert.ok(!water.includes('swSwashFoam('));
  assert.ok(water.includes('waterSurfaceHeight'));assert.ok(probe.includes('probeField'));
  // The face acceleration now includes both gravity and the incoming
  // kinetic flux. The timestep applies to the whole acceleration.
  assert.match(solver,/gravity=shelfGravity\(da,db\)/);
  assert.match(solver,/accel\s*=\s*gravity\s*\*\s*\(a-b\)\+ka-kb/);
  assert.ok(solver.includes('ka/gravity') && solver.includes('.5*v*v/shelfGravity(da,db)'));
  assert.match(solver,/v\+uDt\*accel\/dx/);
  assert.ok(solver.includes('fe-fw+fn-fs'));assert.ok(solver.includes('uPrevRect'));
});
test('lake wind waves retain a bounded shared spectrum while river macro-shape is hydraulic',()=>{
  const field=fs.readFileSync(new URL('../client/js/render/inland-waves.js',import.meta.url),'utf8');
  const material=fs.readFileSync(new URL('../client/js/render/inland-water.js',import.meta.url),'utf8');
  assert.ok(field.includes('createOceanWaves'));assert.ok(field.includes('n:64'));
  assert.ok(material.includes('OCEAN_GLSL'));assert.ok(material.includes('ocDisp('));assert.ok(material.includes('ocSurf('));assert.ok(material.includes('hydraulicWeight'));assert.ok(!material.includes('riverWaveHeight'));
});
test('interrupted weather transitions start from the currently blended spectrum',()=>{
  const W=new OceanWaves({}, {n:16,sizes:[420,90,19]});
  try {
    W.setSea(seaState({wind:3}),0);W.setSea(seaState({wind:10,storm:.5}),8);
    const U=W.timeMat.uniforms;U.uMix.value=.37;
    const a=U.uH0A.value.image.data,b=U.uH0B.value.image.data;
    const expected=Float32Array.from(b,(v,i)=>a[i]+(v-a[i])*.37);
    W.setSea(seaState({wind:18,storm:1}),8);
    assert.deepEqual(U.uH0A.value.image.data,expected);assert.equal(U.uMix.value,0);
    assert.notEqual(U.uH0A.value,U.uH0B.value);
  } finally {W.dispose()}
});
test('inland optics share one bounded capture and single-coverage composition while ocean fallback remains intact',()=>{
  const inland=fs.readFileSync(new URL('../client/js/render/inland-water.js',import.meta.url),'utf8');
  const ocean=fs.readFileSync(new URL('../client/js/render/water.js',import.meta.url),'utf8');
  for(const source of [inland,ocean]){assert.ok(source.includes('waterOutput(sh)'));assert.ok(source.includes('WATER_GLSL'));assert.ok(source.replaceAll(' ','').includes('premultipliedAlpha:true'))}
  assert.ok(WATER_GLSL.includes('exp(-extinction * path)'));assert.ok(!WATER_GLSL.includes('for ('));
  assert.ok(WATER_COMPOSITE.includes('wF + (1.0 - wF) * wA'));
  assert.ok(!inland.includes('transmission:'));assert.ok(!ocean.includes('transmission:'));
  const capture=fs.readFileSync(new URL('../client/js/render/inland-capture.js',import.meta.url),'utf8');
  assert.equal((capture.match(/new THREE.WebGLRenderTarget/g)||[]).length,1);
  assert.ok(capture.includes('inlandCaptureSize')&&capture.includes('a.sceneTarget||a.composer?.readBuffer'));
  assert.ok(inland.includes('localReflection*fresnel'));assert.ok(inland.includes('vec4(radiance*wEdge,wEdge)'));
  assert.ok(inland.includes('if(wEdge<.0001||mkDry(vWaterPos))discard;'));
});

test('raw wave passes preserve float texture precision on mobile GPUs',()=>{
  const waves=new OceanWaves({}, {n:16,sizes:[72,18,4.5]});
  try {
    for(const key of ['timeMat','fftMat','asmMat','probeMat']) {
      const material=waves[key];
      assert.equal(material.isRawShaderMaterial,true,key);
      assert.match(material.fragmentShader,/precision highp sampler2D;/,key);
    }
  } finally {waves.dispose();}
});
test('unsupported float wave targets fall back without allocating a broken FFT',()=>{
  const supported=name=>({extensions:{has:key=>key===name}}),options={n:16,sizes:[72,18,4.5]};
  assert.equal(createOceanWaves(supported(null),options),null);
  assert.equal(createOceanWaves(supported('EXT_color_buffer_float'),null),null);
  for(const extension of ['EXT_color_buffer_float','EXT_color_buffer_half_float']) {
    const waves=createOceanWaves(supported(extension),options);
    try {assert.ok(waves instanceof OceanWaves);assert.equal(waves.n,16);} finally {waves.dispose();}
  }
});

test('coast shading replaces resolved waves without deleting sub-grid ripples',()=>{
  const material=fs.readFileSync(new URL('../client/js/render/water.js',import.meta.url),'utf8');
  const spectrum=fs.readFileSync(new URL('../client/js/render/ocean-fft.js',import.meta.url),'utf8');
  const analytic=fs.readFileSync(new URL('../client/js/render/water-wavefield.js',import.meta.url),'utf8');
  assert.ok(material.includes('slope-coarseSlope'));
  assert.ok(material.includes('coastSlope(vOcP)+rippleSlope'));
  assert.ok(!material.includes('slope=mix(slope,coastSlope(vOcP),cw)'));
  assert.ok(spectrum.includes('vec4 ocGradient('));
  assert.ok(spectrum.includes('textureLod(uOcN2'));
  assert.ok(analytic.includes('gerstnerFiltered(p, 0.0, nrm, crest)'));
});
test('sand, bank pebbles and near-ground relief use defined decreasing footprint fades',()=>{
  const ground=fs.readFileSync(new URL('../client/js/render/ground-detail.js',import.meta.url),'utf8');
  for(const old of ['smoothstep(0.5, 0.15, px * f)','smoothstep(c * 0.8, c * 0.25, px)','smoothstep(c * 0.8, c * 0.2, px)','smoothstep(1.2, 0.4, fwidth(ph))','smoothstep(0.3, 0.1, px)','smoothstep(0.4, 0.05, px)'])assert.ok(!ground.includes(old),old);
  assert.ok(ground.includes('1.0 - smoothstep(0.05, 0.4, px)'));
});

test('foam and normals use the same displaced coordinates as the visible wave surface',()=>{
  const water=fs.readFileSync(new URL('../client/js/render/water.js',import.meta.url),'utf8');
  assert.ok(water.includes('waterSurfaceHeight(wp.xz,px,vOcSample)'));
  assert.ok(water.includes('ocSurf(vOcSample,px,slope,stretch,caps)'));
  assert.ok(!water.includes('ocSurf(vOcP,px,slope,stretch,caps)'));
});
test('six-band ocean fallback is shared with CPU probes and bounded against folding',async()=>{
  const {OCEAN_WAVE_BANDS:B,OCEAN_WAVE_LENGTH:L,OCEAN_FALLBACK_HS:factor,gerstnerDisplacement,gerstnerHeight}=await import('../client/js/render/water-state.js');
  assert.equal(B.length,6);assert.ok(L>=45&&L<=65);
  for(const w of [{wind:{speed:0}},{wind:{speed:3}},{wind:{speed:8}},{wind:{speed:18},storm:1}]){const s=seaState({wind:w.wind.speed,storm:w.storm||0});assert.ok(Math.abs(waveHeight(w)*factor-Math.hypot(s.windHs,s.swellHs,s.crossHs))<1e-10);}
  for(let i=1;i<B.length;i++)assert.ok(B[i][0]<B[i-1][0]);
  for(const H of [.4,.575,1.2,2.5,4]){
    const total=B.reduce((sum,b)=>{const k=2*Math.PI/(L*b[0]),A=H*b[1],Q=Math.min(1.15,.45/(k*A*6+1e-4));return sum+Q*k*A;},0);
    assert.ok(total<.5);
  }
  for(const px of [0,1,2,8])for(let x=-8;x<8;x+=.5){
    const d=gerstnerDisplacement(x,5,12,.575,3,.45,L,px);
    const h=gerstnerHeight(x+d.x,5+d.z,12,.575,3,.45,1,L,px);
    assert.ok(Math.abs(h-d.y)<.015);
  }
});

test('camera-local shoreline foam adds detail instead of deleting the existing wave foam',()=>{
  const water=fs.readFileSync(new URL('../client/js/render/water.js',import.meta.url),'utf8');
  assert.ok(water.includes('max(offshoreFoam,churn*cw)'));
  assert.ok(!water.includes('mix(offshoreFoam,churn,cw)'));
  assert.ok(water.includes('foamScale=mix(.85,3.0,shoreDetail)'));
  assert.ok(!water.includes('px*mix(.85,3.0,cw)'));
  assert.ok(!water.includes('cs.gb*uTime*.08'));
});
test('distant foam filters to the resolved mask average, not an exaggerated white sheet',()=>{
  assert.ok(WATER_GLSL.includes('return 0.282;'));
  assert.ok(WATER_GLSL.includes('mix(lace, 0.282,'));
  assert.ok(!WATER_GLSL.includes('return 0.43;'));
});
