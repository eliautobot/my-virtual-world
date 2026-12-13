// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {OceanWaves} from '../client/js/render/ocean-fft.js';
import {lakeWindSpectrum} from '../client/js/render/inland-domain.js';

const sizes=[72,18,4.5],speeds=[0,1,3,5,10],fetches=[30,100,300,500,1000];
const makeWaves=()=>new OceanWaves({}, {n:64,sizes,lambda:.65});
const peakLength=s=>2*Math.PI*9.81/s.windWp**2;
const close=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,a+' != '+b);
const smoothstep=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const displacementWeight=(c,px)=>1-smoothstep(sizes[c]*(c===0?4:1)/24,sizes[c]*(c===0?4:1)/6,px);
// Expectation before mip filtering; averaging can only remove more energy.
const displacementEnvelope=(sigma,px)=>Math.hypot(...sigma.map((s,c)=>s*displacementWeight(c,px)));

// Parseval on the actual populated h0, not a duplicate JONSWAP implementation.
function populatedRms(w,time=37){
 const d=w.timeMat.uniforms.uH0B.value.image.data,n=w.n,W=n*w.C,out=[];
 for(let c=0;c<w.C;c++){
  let h2=0,s2=0,nonzero=0;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const o=(j*W+c*n+i)*4,kx=2*Math.PI/sizes[c]*(i<n/2?i:i-n),kz=2*Math.PI/sizes[c]*(j<n/2?j:j-n),k=Math.hypot(kx,kz);
   const phase=-Math.floor(Math.sqrt(9.81*k)/(2*Math.PI/240))*(2*Math.PI/240)*time,co=Math.cos(phase),si=Math.sin(phase);
   const re=(d[o]+d[o+2])*co+(d[o+3]-d[o+1])*si,im=(d[o+1]+d[o+3])*co+(d[o]-d[o+2])*si,p=re*re+im*im;
   h2+=p;s2+=k*k*p;if(p>0)nonzero++;
  }
  out.push({height:Math.sqrt(h2),slope:Math.sqrt(s2),nonzero});
 }
 return out;
}

test('finite-fetch FFT population preserves requested height without adding swell',()=>{
 const w=makeWaves();
 try{for(const speed of speeds)for(const fetch of fetches){
  const s=lakeWindSpectrum({speed},fetch);w.setSea(s,0);
  close(w.targetSigma.length(),s.windHs/4,1e-12);
  assert.equal(s.swellHs+s.crossHs,0);
  assert.ok(w.timeMat.uniforms.uH0B.value.image.data.every(Number.isFinite));
  const bands=populatedRms(w),rms=Math.hypot(...bands.map(b=>b.height));
  if(speed===0){assert.equal(rms,0);assert.equal(w.targetSigma.length(),0);}
  else {assert.ok(rms>s.windHs/4*.8&&rms<s.windHs/4*1.2,'actual seeded population at '+speed+' m/s, fetch '+fetch);assert.ok(bands[2].nonzero>500);}
 }}finally{w.dispose();}
});

test('resolved lake bands contain centimetre height and real normal energy; coarse geometry cannot invent it',()=>{
 const w=makeWaves();
 try{for(const speed of [3,5]){
  w.setSea(lakeWindSpectrum({speed},500),0);const sigma=w.targetSigma.toArray(),bands=populatedRms(w);
  assert.ok(Math.hypot(sigma[1],sigma[2])>.016);
  assert.ok(Math.hypot(bands[1].slope,bands[2].slope)>.12);
  assert.ok(displacementEnvelope(sigma,.1)>w.targetSigma.length()*.99,'10 cm footprint retains the populated bands');
  assert.ok(displacementEnvelope(sigma,.25)>w.targetSigma.length()*.9,'25 cm filtering still has a visible resolved contribution');
  assert.equal(displacementWeight(2,2),0,'2 m mesh excludes the shortest tile');
  assert.equal(displacementWeight(1,3),0,'3 m mesh also excludes the middle tile');
  assert.ok(displacementEnvelope(sigma,3)<w.targetSigma.length()*.01,'3–6 m geometry is effectively flat for this short wind sea');
  assert.equal(displacementEnvelope(sigma,3),displacementEnvelope(sigma,6));
 }}finally{w.dispose();}
});

test('small-fetch light wind is a fine-band population, not a missing height normalization',()=>{
 const w=makeWaves();
 try{
  const s=lakeWindSpectrum({speed:1},30);w.setSea(s,0);
  assert.ok(peakLength(s)<2*sizes[2]/64,'the gravity-only peak is below the finest axis Nyquist wavelength');
  close(w.targetSigma.z,s.windHs/4,1e-12);
  assert.equal(w.targetSigma.x+w.targetSigma.y,0);
  assert.equal(displacementEnvelope(w.targetSigma.toArray(),2),0);
  assert.ok(populatedRms(w)[2].slope>0,'representable tail still populates normal detail');
 }finally{w.dispose();}
});

// Isolate update logic from scene.js's DOM setup while executing the production
// InlandWaves class verbatim. OceanWaves population is covered separately above.
function inlandFixture(quality='high'){
 const calls=[],fake={uniforms:{},setSea:(s,fade)=>calls.push({s,fade}),update(){},dispose(){}};
 const source=readFileSync(new URL('../client/js/render/inland-waves.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export class InlandWaves','class InlandWaves');
 const GU={uTime:{value:0},uWind:{value:{}}};
 const InlandWaves=vm.runInNewContext(source+';InlandWaves;', {GU,createOceanWaves:()=>fake,lakeWindSpectrum});
 return {field:new InlandWaves({},quality),calls};
}
const advance=(field,speed,start,end,dir=0)=>{for(let t=start;t<=end+.00001;t+=.1)field.update({wind:{speed,dir}},t);};

test('calm startup has exactly zero analytic height, not a decaying default wave',()=>{
 for(const quality of ['low','high']){
  const {field}=inlandFixture(quality);field.update({wind:{speed:0}},0);
  assert.equal(field.uniforms.uWaveH.value,0);
 }
});

test('small wind changes eventually settle and crossing calm never stays behind a deadband',()=>{
 const {field,calls}=inlandFixture();field.update({wind:{speed:0}},0);
 advance(field,.4,.1,8);close(calls.at(-1).s.windHs,lakeWindSpectrum({speed:.4},500).windHs);
 advance(field,0,8.1,16);assert.equal(calls.at(-1).s.windHs,0);
 advance(field,3,16.1,24);advance(field,3.2,24.1,32);
 close(calls.at(-1).s.windHs,lakeWindSpectrum({speed:3.2},500).windHs);
 const count=calls.length;advance(field,3.2,32.1,48);assert.equal(calls.length,count,'settled weather does not regenerate h0');
});

test('small fetch changes converge and headings wrap without an unnecessary spectrum reset',()=>{
 const {field,calls}=inlandFixture();field.focus={r:250};field.update({wind:{speed:3,dir:0}},0);
 field.focus={r:260};advance(field,3,.1,8);
 close(calls.at(-1).s.windHs,lakeWindSpectrum({speed:3},520).windHs);
 const count=calls.length;advance(field,3,8.1,16,Math.PI*2);
 assert.equal(calls.length,count);
});

test('analytic fallback uses the same finite-fetch peak instead of a fixed 18 m swell',()=>{
 const {field}=inlandFixture('low');field.update({wind:{speed:3}},0);
 close(field.uniforms.uWaveH.value,lakeWindSpectrum({speed:3},500).windHs/1.78);
 close(field.uniforms.uWaveLength.value,peakLength(lakeWindSpectrum({speed:3},500)));
 advance(field,5,.1,60);
 close(field.uniforms.uWaveLength.value,peakLength(lakeWindSpectrum({speed:5},500)),1e-8);
 advance(field,0,60.1,120);assert.ok(field.uniforms.uWaveH.value<1e-9);
});

// Optional, small isolated GPU fixture. No app/world startup or persistent data.
// First-class browser absent in the audit session; this fallback keeps the
// sandbox enabled and explicitly removes Playwright's unsafe SwiftShader default.
// TMPDIR=/tmp LAKE_WAVE_GPU=1 node --test tests/lake-wave-visibility.test.mjs
// Add LAKE_WAVE_REPORT=1 for the measured per-cascade table.
test('GPU: populated height and normals survive settled FFT and small footprints', {skip:process.env.LAKE_WAVE_GPU!=='1',timeout:60000},async()=>{
 const require=createRequire(import.meta.url),{chromium}=require('playwright-core'),{launchOptions,gpuInfo}=require('../tools/lib/browser.cjs');
 const browser=await chromium.launch({...launchOptions(),ignoreDefaultArgs:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.route('http://lake-wave.test/**',route=>{
   const p=new URL(route.request().url()).pathname;
   if(p==='/')return route.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/vendor/three/build/three.module.js"}}</script><canvas></canvas>'});
   const file=p.startsWith('/vendor/three/')?new URL('../node_modules/three/'+p.slice(14),import.meta.url):new URL('../client'+p,import.meta.url);
   return route.fulfill({contentType:'text/javascript',body:readFileSync(file)});
  });
  await page.goto('http://lake-wave.test/');const gpu=await gpuInfo(page);
  const diagnosticNyquist=process.env.LAKE_WAVE_DIAGNOSTIC_NYQUIST==='1';
  const rows=await page.evaluate(async(diagnosticNyquist)=>{
   const T=await import('three'),{OceanWaves,OCEAN_GLSL}=await import('/js/render/ocean-fft.js'),{lakeWindSpectrum}=await import('/js/render/inland-domain.js');
   const r=new T.WebGLRenderer({canvas:document.querySelector('canvas')}),w=new OceanWaves(r,{n:64,sizes:[72,18,4.5],lambda:.65});
   // Diagnostic only: do not alter the production module. This demonstrates
   // whether packed Nyquist parity, rather than the spectrum, changes height.
   if(diagnosticNyquist){
    w.timeMat.fragmentShader=w.timeMat.fragmentShader
     .replace('vec2 u = kl > 1e-6 ? k / kl : vec2(0.0);','vec2 kd=vec2(i==uN/2?0.0:k.x,j==uN/2?0.0:k.y); vec2 u = kl > 1e-6 ? kd / kl : vec2(0.0);')
     .replace('vec2 Dyx = pi * k.x, Dyz = pi * k.y;','vec2 Dyx = pi * kd.x, Dyz = pi * kd.y;')
     .replace('vec2 Dxx = -h * (k.x * k.x * ik), Dzz = -h * (k.y * k.y * ik), Dxz = -h * (k.x * k.y * ik);','vec2 Dxx = -h * (kd.x * kd.x * ik), Dzz = -h * (kd.y * kd.y * ik), Dxz = -h * (kd.x * kd.y * ik);');
   }
   const rt=new T.WebGLRenderTarget(192,64,{type:T.FloatType,depthBuffer:false});
   const mat=new T.ShaderMaterial({uniforms:{...w.uniforms,uPx:{value:0}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:OCEAN_GLSL+    'uniform float uPx;void main(){int c=int(gl_FragCoord.x/64.);vec2 uv=vec2(mod(gl_FragCoord.x,64.),gl_FragCoord.y)/64.;float L=c==0?uOcL.x:c==1?uOcL.y:uOcL.z;float lod=max(0.,log2(max(uPx,1e-5)*uOcN/L));vec4 d=c==0?textureLod(uOcD0,uv,lod):c==1?textureLod(uOcD1,uv,lod):textureLod(uOcD2,uv,lod);vec4 s=c==0?textureLod(uOcN0,uv,lod):c==1?textureLod(uOcN1,uv,lod):textureLod(uOcN2,uv,lod);float dw=ocW(c==0?L*4.:L,uPx),nw=c==0?1.:ocW(L*2.,uPx);gl_FragColor=vec4(d.y*dw,s.xy*nw,1.);}'});
   const scene=new T.Scene(),mesh=new T.Mesh(new T.PlaneGeometry(2,2),mat),buf=new Float32Array(192*64*4),rows=[];scene.add(mesh);
   try{for(const [speed,fetch]of [[0,500],[1,30],[1,100],[1,300],[1,500],[1,1000],[3,30],[3,100],[3,300],[3,500],[3,1000],[5,500],[10,1000],[0,500]]){
    w.setSea(lakeWindSpectrum({speed},fetch),0);w.update(37,1);const samples=[];
    for(const px of [.02,.05,.1,.25,.5,.75,1,2,3,6]){
     mat.uniforms.uPx.value=px;r.setRenderTarget(rt);r.render(scene,new T.Camera());r.readRenderTargetPixels(rt,0,0,192,64,buf);
     const h2=[0,0,0],s2=[0,0,0];for(let j=0;j<64;j++)for(let i=0;i<192;i++){const o=(j*192+i)*4,c=Math.floor(i/64);h2[c]+=buf[o]**2;s2[c]+=buf[o+1]**2+buf[o+2]**2;}
     samples.push({px,heightRms:h2.map(v=>Math.sqrt(v/4096)),slopeRms:s2.map(v=>Math.sqrt(v/4096))});
    }
    const probeParity=[];
    if(speed===3&&fetch===500){
     const points=Array.from({length:64},(_,i)=>({x:5100+i*.061,z:-4400+i*.037,k:1,px:.18})),heightTarget=new T.WebGLRenderTarget(64,1,{type:T.FloatType,depthBuffer:false}),heightPixels=new Float32Array(256);
     const heightMat=new T.ShaderMaterial({uniforms:{...w.uniforms,uPoints:{value:points.map(p=>new T.Vector4(p.x,p.z,1,p.px))}},vertexShader:mat.vertexShader,fragmentShader:OCEAN_GLSL+'uniform vec4 uPoints[64];void main(){vec4 p=uPoints[int(gl_FragCoord.x)];vec2 q=p.xy;for(int i=0;i<3;i++)q=p.xy-ocDisp(q,p.w).xz;gl_FragColor=vec4(ocDisp(q,p.w).y,0.,0.,1.);}'});
     try{for(const px of [.18,.35,1,6]){
      for(let i=0;i<64;i++){points[i].px=px;heightMat.uniforms.uPoints.value[i].w=px;}w.probe(points);w.update(37,0);
      for(let wait=0;w.probeBusy&&wait<200;wait++)await new Promise(resolve=>setTimeout(resolve,1));if(w.probeBusy)throw Error('lake probe did not finish');
      mesh.material=heightMat;r.setRenderTarget(heightTarget);r.render(scene,new T.Camera());r.readRenderTargetPixels(heightTarget,0,0,64,1,heightPixels);let maxError=0,height2=0;
      for(let i=0;i<64;i++){maxError=Math.max(maxError,Math.abs(w.probeOut[i*3]-heightPixels[i*4]));height2+=heightPixels[i*4]**2;}
      probeParity.push({px,maxError,heightRms:Math.sqrt(height2/64)});
     }}finally{mesh.material=mat;heightTarget.dispose();heightMat.dispose();}
    }
    rows.push({speed,fetch,sigma:w.targetSigma.toArray(),samples,probeParity});
   }}finally{w.dispose();rt.dispose();mat.dispose();mesh.geometry.dispose();r.dispose();}
   return rows;
  },diagnosticNyquist);
  if(process.env.LAKE_WAVE_REPORT==='1')console.log(JSON.stringify({gpu,diagnosticNyquist,rows},null,2));
  else if(process.env.LAKE_WAVE_REPORT==='compact'){
   console.log('Lake wave GPU:',gpu,'diagnostic Nyquist mask:',diagnosticNyquist);
   for(const row of rows){const h=px=>row.samples.find(s=>s.px===px).heightRms,s=px=>Math.hypot(...row.samples.find(s=>s.px===px).slopeRms);
    console.log(JSON.stringify({speed:row.speed,fetch:row.fetch,sigma:row.sigma,h05:h(.5),h075:h(.75),slopeRaw:s(.02),slope005:s(.05),slope01:s(.1),slope025:s(.25),slope05:s(.5)}));
   }
  }else console.log('Lake wave GPU:',gpu);
  assert.deepEqual(errors,[]);
  for(const row of rows){
   const raw=row.samples[0];
   if(row.speed===0){assert.deepEqual(raw.heightRms,[0,0,0]);assert.deepEqual(raw.slopeRms,[0,0,0]);continue;}
   const expected=lakeWindSpectrum({speed:row.speed},row.fetch).windHs/4,rms=Math.hypot(...raw.heightRms);
   assert.ok(rms>expected*.75&&rms<expected*1.25,'GPU height agrees with requested population at '+row.speed+'/'+row.fetch);
   assert.ok(Math.hypot(...raw.slopeRms)>.01,'normal population is not rounded to zero');
  }
  const breeze=rows.find(row=>row.speed===3&&row.fetch===500),sample=px=>breeze.samples.find(s=>s.px===px);
  assert.ok(Math.hypot(...sample(.1).heightRms)>.01,'resolved near geometry has centimetre RMS height');
  for(const p of breeze.probeParity)assert.ok(p.maxError<.0003,'lake hull footprint '+p.px+' matches production displacement within byte packing');
  assert.ok(breeze.probeParity[0].heightRms>breeze.probeParity[2].heightRms*5,'fine near lake geometry retains materially more real wave motion than one-metre filtering');
  assert.ok(Math.hypot(...sample(.1).slopeRms)>.08,'resolved pixels retain normal detail');
  assert.ok(Math.hypot(...sample(3).heightRms)<.00001,'metre-scale coarse geometry really suppresses lake displacement');
 }finally{await browser.close();}
});
