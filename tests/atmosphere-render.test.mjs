// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { compilePostProcessing } from '../client/js/render/warm.js';
import { defaultIsland, Island } from '../shared/terrain.js';
import { atmosphereTerrainRows } from '../shared/atmosphere-terrain.js';
const params=defaultIsland(),x=-2700,z=-1500,plant={id:'at-test-plant',kind:'plant',x,z,r:94,soft:.4};
const rect={x0:x-8,z0:z-8,size:16,n:3};
function sample(island,r=rect){const data=new Float32Array(r.n*r.n*4);return atmosphereTerrainRows(island,r,data,0,r.n);}
test('atmospheric terrain facts follow planted and cleared forests, not a fixed mist zone',()=>{
 const open=new Island(params),forest=new Island({...params,edits:[plant]}),cleared=new Island({...params,edits:[plant,{...plant,id:'at-test-clear',kind:'clear',r:45}]});
 const a=sample(open),b=sample(forest),c=sample(cleared);
 for(let i=0;i<a.length;i+=4){assert.equal(b[i],a[i]);assert.equal(c[i],a[i]);assert.equal(a[i+1],0);assert.equal(b[i+1],1);assert.equal(c[i+1],0);assert.ok(b[i+2]>=a[i+2]);}
 assert.deepEqual(sample(forest),b);
});
test('terrain cache can be built in small worker slices without changing its values',()=>{
 const island=new Island(params),all=sample(island),rows=new Float32Array(all.length);
 for(let row=0;row<rect.n;row++)atmosphereTerrainRows(island,rect,rows,row,1);
 assert.deepEqual(rows,all);assert.ok([...rows].every(Number.isFinite));
 for(let i=0;i<rows.length;i+=4){assert.ok(rows[i]>=params.seaLevel);for(let k=1;k<4;k++)assert.ok(rows[i+k]>=0&&rows[i+k]<=1);}
});
test('atmosphere atlas rejects malformed and unbounded grid requests',()=>{
 const island=new Island(params);
 for(const n of [0,1,129,Infinity,NaN,2.5])assert.throws(()=>sample(island,{...rect,n}));
 for(const size of [0,-1,NaN,Infinity])assert.throws(()=>sample(island,{...rect,size}));
 assert.throws(()=>atmosphereTerrainRows(island,rect,new Float32Array(4)));
});
test('the volume pass is depth clipped and bounded, without adding samplers to scene materials',()=>{
 const a=fs.readFileSync(new URL('../client/js/render/atmosphere.js',import.meta.url),'utf8'),scene=fs.readFileSync(new URL('../client/js/render/scene.js',import.meta.url),'utf8');
 assert.ok(a.includes('sampler3D noiseVolume'));assert.ok(a.includes('rayEnd(vUv,ro)'));assert.ok(a.includes('exp(-density*stepSize)'));assert.ok(a.includes('cloudSteps:32'));assert.ok(a.includes('fogSteps:18'));assert.ok(a.includes('maxWidth:880'));
 assert.ok(a.includes('environmentAt(p.xz,valid)'));assert.ok(a.includes('this.enabled=!stage.under'));assert.ok(a.includes('epoch===terrain.epoch'));assert.ok(a.includes('this.mapPending'));
 assert.ok(!scene.includes('SNOW_LINE'));assert.ok(!scene.includes('L - 130.0'));assert.ok(!scene.includes('uniform sampler3D'));assert.ok(scene.includes('depthTexture:new THREE.DepthTexture'));
 assert.ok(scene.includes('if(this.q.bloom&&this.hdr)'));assert.ok(scene.includes("r.extensions.has('EXT_color_buffer_half_float')"));
 assert.ok(!scene.includes('smoothstep(0.0, -0.15, h)'));assert.ok(!scene.includes('smoothstep(0.24, 0.0, length(f))'));
});

test('effect preparation matches fullscreen geometry, deduplicates materials and restores the target immediately',async()=>{
 const volume=new THREE.ShaderMaterial(),composite=new THREE.ShaderMaterial(),output=new THREE.ShaderMaterial(),sharpen=new THREE.ShaderMaterial(),bloom=new THREE.ShaderMaterial();
 const previous={name:'previous'},calls=[],pending=[];let current=previous,geometryDisposals=0,targetDisposals=0,materialDisposals=0;
 for(const m of [volume,composite,output,sharpen,bloom])m.addEventListener('dispose',()=>materialDisposals++);
 const renderer={toneMapping:THREE.ACESFilmicToneMapping,outputColorSpace:THREE.SRGBColorSpace,getRenderTarget:()=>current,setRenderTarget:t=>{current=t;},compileAsync:(group,camera)=>{
  calls.push({group,camera,target:current});return new Promise(resolve=>pending.push(resolve));
 }};
 const stage={renderer,hdr:true,atmosphere:{volumeMaterial:volume,compositeMaterial:composite},composer:{passes:[{material:composite},{isOutputPass:true,material:output},{material:sharpen}]},sharpen:{material:sharpen},bloom:{materialHighPassFilter:bloom,separableBlurMaterials:[bloom],compositeMaterial:bloom,blendMaterial:bloom}};
 const done=compilePostProcessing(stage);
 assert.equal(current,previous);assert.equal(stage.postCompileStats.status,'compiling');assert.equal(calls.length,2);
 const offscreen=calls[0],screen=calls[1],meshes=[...offscreen.group.children,...screen.group.children];
 assert.equal(offscreen.target.width,1);assert.equal(offscreen.target.height,1);assert.equal(offscreen.target.depthBuffer,false);assert.equal(offscreen.target.texture.type,THREE.HalfFloatType);
 assert.equal(screen.target,null);assert.deepEqual(screen.group.children.map(x=>x.material),[sharpen]);
 assert.equal(meshes.length,5);assert.equal(new Set(meshes.map(x=>x.material)).size,5);
 for(const mesh of meshes){assert.deepEqual(Object.keys(mesh.geometry.attributes).sort(),['position','uv']);assert.equal(mesh.frustumCulled,false);}
 meshes[0].geometry.addEventListener('dispose',()=>geometryDisposals++);offscreen.target.addEventListener('dispose',()=>targetDisposals++);
 assert.deepEqual(output.defines,{SRGB_TRANSFER:'',ACES_FILMIC_TONE_MAPPING:''});
 pending.forEach(resolve=>resolve());await done;
 assert.equal(stage.postCompileStats.status,'ready');assert.ok(stage.postCompileStats.readyMs>=0);
 assert.equal(geometryDisposals,1);assert.equal(targetDisposals,1);assert.equal(materialDisposals,0);assert.equal(current,previous);
});

test('failed effect preparation restores state and releases scratch resources, not live materials',async()=>{
 const material=new THREE.ShaderMaterial(),previous={},failure=new Error('compile failed');let current=previous,disposed=0;
 const renderer={getRenderTarget:()=>current,setRenderTarget:t=>{current=t;},compileAsync:group=>{
  current.addEventListener('dispose',()=>disposed++);group.children[0].geometry.addEventListener('dispose',()=>disposed++);throw failure;
 }};
 const stage={renderer,hdr:false,atmosphere:{volumeMaterial:material,compositeMaterial:material},composer:{passes:[]}};
 await assert.rejects(compilePostProcessing(stage),failure);
 assert.equal(current,previous);assert.equal(disposed,2);assert.equal(stage.postCompileStats.status,'failed');
});

test('startup and AA graph keep expensive world draws and caches off the effect warmup path',()=>{
 const source=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8');
 const scene=source('../client/js/render/scene.js'),atmosphere=source('../client/js/render/atmosphere.js'),main=source('../client/js/main.js');
 assert.ok(scene.includes('depthBuffer:!samples'));assert.ok(scene.includes('this.sceneTarget?new AtmosphereRenderPass'));
 assert.ok(scene.includes('pass.scene=new THREE.Scene()'));assert.ok(scene.includes('finally{pass.scene=scene;'));
 assert.ok(atmosphere.includes('this.target.setSize(w,h);this.stage.atmosphere.setSize(w,h)'));
 assert.ok(atmosphere.includes('this.disposed||this.suspendMaps'));assert.ok(atmosphere.includes('performance.now()-this.mapDeferSince<1500'));
 assert.ok(main.includes('compileStandIns(stage, stand), stage.postCompile'));
 const pause=main.indexOf('stage.atmosphere.suspendMaps=true'),first=main.indexOf('step(performance.now())'),resume=main.indexOf('stage.atmosphere.suspendMaps=false');
 assert.ok(pause>=0&&pause<first&&first<resume&&resume<main.indexOf('app.ready = true'));
});
