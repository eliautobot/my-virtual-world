// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Actual Stage capture lifecycle plus production-material depth/CPU height checks.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{launch,gpuInfo}=require('./lib/browser.cjs');
const base=process.argv.find(a=>a.startsWith('http'))||'http://127.0.0.1:8570',out=process.env.MVW_INLAND_INTEGRATION_OUT||'/tmp/mvw-inland-integration';fs.mkdirSync(out,{recursive:true});
(async()=>{const b=await launch();try{const p=await b.newPage({viewport:{width:960,height:640}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));
 await p.goto(base+'/?q=high&hour=12');await p.waitForFunction(()=>window.__mvw?.ready&&__mvw.terrain.rivers,null,{timeout:60000});
 await p.evaluate(()=>{const a=__mvw,R=a.terrain.rivers,q=[...R.obstacles].sort((a,b)=>b.speed-a.speed)[0],V=a.cam.target.constructor;a.cam.pinTo(new V(q.x-q.dz*9,q.y+5,q.z+q.dx*9),new V(q.x,q.y,q.z));a.cam.pinK=1;a.cam.update(0);a.terrain.update(a.stage.camera);});
 await p.waitForFunction(()=>!__mvw.terrain.pending.size&&!__mvw.terrain.ready.length&&!__mvw.terrain.detailReady.length&&!__mvw.terrain.poolDirty?.size&&!__mvw.terrain.rivers.fluid.pending,null,{timeout:60000});
 const gpu=await gpuInfo(p),result=await p.evaluate(async()=>{
  const T=await import('three'),{inlandWater}=await import('/js/render/inland-water.js'),{GU}=await import('/js/render/scene.js'),probe=await import('/js/render/sea-probe.js');
  const a=__mvw,s=a.stage,r=s.renderer,f=a.terrain.rivers.fluid,cap=s.inlandOptics;a.hold=true;s.render();
  const before=r.info.memory.textures,targets=new Set();for(let i=0;i<20;i++){r.setSize(800+i%3*16,600+i%3*12,false);s.composer?.setSize(800+i%3*16,600+i%3*12);cap.capture();targets.add(cap.target);}const after=r.info.memory.textures;
  r.setSize(960,640,false);s.composer?.setSize(960,640);cap.capture();const capture={before,after,targets:targets.size,valid:cap.uniforms.uInlandOptValid.value,stats:cap.stats,unaliased:r.getRenderTarget()!==cap.target};
  const render=r.render,shadow=r.shadowMap.autoUpdate,clear=r.autoClear,previous=r.getRenderTarget();let caught=false;
  r.render=()=>{throw new Error('controlled capture failure');};try{cap.capture();}catch(e){caught=e.message==='controlled capture failure';}finally{r.render=render;}
  capture.failure={caught,valid:cap.uniforms.uInlandOptValid.value,shadowRestored:r.shadowMap.autoUpdate===shadow,clearRestored:r.autoClear===clear,targetRestored:r.getRenderTarget()===previous};
  cap.capture();capture.recovered=cap.uniforms.uInlandOptValid.value===1;cap.uniforms.uInlandOptValid.value=0;
  const camera=new T.OrthographicCamera(-2,2,2,-2,1,20);camera.position.set(0,10,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const scene=new T.Scene(),geo=new T.PlaneGeometry(4,4,4,4);geo.rotateX(-Math.PI/2);geo.setAttribute('aBed',new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(.2),1));
  const field={uniforms:{uTime:GU.uTime,uWind:GU.uWind,uWaveH:{value:0},uWaveLength:{value:18},uRiverSediment:{value:0}}},mat=inlandWater('lake',field),water=new T.Mesh(geo,mat);water.renderOrder=1;scene.add(water);
  const bed=new T.Mesh(new T.PlaneGeometry(4,4).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0xff0000}));bed.position.y=-2;scene.add(bed);
  const target=new T.WebGLRenderTarget(16,16,{depthTexture:new T.DepthTexture(16,16,T.UnsignedIntType)}),readTarget=new T.WebGLRenderTarget(1,1,{type:T.FloatType,depthBuffer:false});
  const screen=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:{tDepth:{value:target.depthTexture}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D tDepth;void main(){gl_FragColor=vec4(texture2D(tDepth,vec2(.5)).rrr,1.);}'}));screen.add(quad);
  const depth=()=>{r.setRenderTarget(target);r.clear();r.render(scene,camera);r.setRenderTarget(readTarget);r.render(screen,new T.Camera());const pixels=new Float32Array(4);r.readRenderTargetPixels(readTarget,0,0,1,1,pixels);return pixels[0];};
  water.visible=false;const bare=depth();water.visible=true;const dry=depth();geo.attributes.aBed.array.fill(-2);geo.attributes.aBed.needsUpdate=true;const wet=depth();
  target.dispose();readTarget.dispose();quad.geometry.dispose();quad.material.dispose();geo.dispose();mat.dispose();bed.geometry.dispose();bed.material.dispose();
  // Production vertex path, rendered one pixel per real river query; compare the
  // exact physical surface used by boat contact, not just raw texture channels.
  const index=a.terrain.rivers.flowIndex,points=[];for(let i=0;i<f.n*f.n&&points.length<40;i++){const q=f.flow[i];if(q?.kind!=='river'||f.solver.h[i]<.08||q.join<1)continue;const x=Math.fround(f.x+(i%f.n+.5)*f.cell),z=Math.fround(f.z+(Math.floor(i/f.n)+.5)*f.cell),state=f.sample(x,z,q.level);if(state?.weight>.9)points.push({x,z,q:index.sample(x,z,GU.uTime.value,true)});}
  const g=new T.BufferGeometry(),attributes={position:[],normal:[],aBed:[],aJoin:[],aRiver:[],aFlow:[],uv:[],aSlot:[]};
  points.forEach((p,i)=>{attributes.position.push(p.x,p.q.level,p.z);attributes.normal.push(0,1,0);attributes.aBed.push(f.ground.height(p.x,p.z)-p.q.level);attributes.aJoin.push(p.q.join);attributes.aRiver.push(p.q.cross/(p.q.width*.5),p.q.width,p.q.rough);attributes.aFlow.push(p.q.direction.x,p.q.direction.z,p.q.travel);attributes.uv.push(p.q.cross/6,p.q.along/6);attributes.aSlot.push(i);});
  for(const[k,v]of Object.entries(attributes))g.setAttribute(k,new T.Float32BufferAttribute(v,['position','normal','aRiver','aFlow'].includes(k)?3:k==='uv'?2:1));
  const m=inlandWater('river',null,f),compile=m.onBeforeCompile;m.onBeforeCompile=(sh,renderer)=>{compile(sh,renderer);sh.vertexShader='attribute float aSlot;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\ngl_Position=vec4((aSlot+.5)/'+points.length+'.*2.-1.,0.,0.,1.);gl_PointSize=1.;');sh.fragmentShader='varying vec3 vWaterPos;void main(){gl_FragColor=vec4(vWaterPos.y,0.,0.,1.);}';};m.customProgramCacheKey=()=> 'inland-production-height-proof';m.depthTest=false;m.depthWrite=false;m.transparent=false;
  const heightScene=new T.Scene(),heightPoints=new T.Points(g,m);heightPoints.frustumCulled=false;heightScene.add(heightPoints);const heightTarget=new T.WebGLRenderTarget(points.length,1,{type:T.FloatType,depthBuffer:false});r.setRenderTarget(heightTarget);r.render(heightScene,new T.Camera());const pixel=new Float32Array(points.length*4);r.readRenderTargetPixels(heightTarget,0,0,points.length,1,pixel);
  probe.init(a);let error=0,worst=null;for(let i=0;i<points.length;i++){const p=points[i],cpu=probe.heights('rebuild-test-'+i,[p],p.q.level,true)[0],delta=Math.abs(cpu-pixel[i*4]);if(delta>error){error=delta;worst={x:p.x,z:p.z,cpu,gpu:pixel[i*4],declaredWater:a.terrain.ground.water(p.x,p.z)?.kind,visibleWater:f.domain.sample(p.x,p.z)?.kind};}}
  heightTarget.dispose();g.dispose();m.dispose();r.setRenderTarget(previous);cap.capture();s.render();return{capture,depth:{bare,dry,wet},surface:{points:points.length,maxError:error,worst},glError:r.getContext().getError()};
 });
 const report={gpu,result,errors};fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 assert.ok(result.capture.after<=result.capture.before+2);assert.equal(result.capture.targets,1);assert.equal(result.capture.valid,1);assert.equal(result.capture.unaliased,true);assert.equal(result.capture.failure.valid,0);assert.ok(Object.entries(result.capture.failure).every(([k,v])=>k==='valid'||v===true));assert.equal(result.capture.recovered,true);
 assert.ok(Math.abs(result.depth.bare-result.depth.dry)<1e-7,'fully dry water must not write depth');assert.ok(result.depth.wet<result.depth.bare-.01,'wet surface owns atmosphere/occlusion depth');assert.ok(result.surface.points>=20&&result.surface.maxError<.0002);assert.equal(result.glError,0);assert.deepEqual(errors,[]);
 }finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});
