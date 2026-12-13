// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Actual world, production material, deterministic whole-width motion samples.
// Local test contexts only; never changes saved terrain, scenery or settings.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{launch,gpuInfo}=require('./lib/browser.cjs');
const base=process.argv.find(a=>a.startsWith('http'))||'http://127.0.0.1:8570';
const arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i<0?fallback:process.argv[i+1];};
const quality=arg('--quality','high'),baseline=arg('--baseline',null),out=process.env.MVW_WIDTH_OUT||'/tmp/mvw-river-width';fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await launch();try{
 const page=await browser.newPage({viewport:{width:960,height:640}}),errors=[],routed=new Set();
 page.on('pageerror',e=>errors.push({kind:'page',message:e.stack}));page.on('console',m=>{if(m.type()==='error')errors.push({kind:'console',message:m.text(),url:m.location().url});});
 if(baseline)await page.route(/\/(?:v\/[a-f0-9]+\/)?js\/render\/(river-fluid|river-flow-query|river-surface-detail|inland-water)\.js(?:\?.*)?$/,r=>{const name=new URL(r.request().url()).pathname.split('/').at(-1);routed.add(name);return r.fulfill({contentType:'text/javascript',path:path.resolve(baseline,name)});});
 await page.goto(base+'/?q='+quality+'&hour=12',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__mvw?.ready&&__mvw.terrain?.rivers,null,{timeout:60000});const gpu=await gpuInfo(page);
 const views=await page.evaluate(()=>{const a=__mvw,R=a.terrain.rivers,V=a.cam.target.constructor,rows=[...new Set([...R.flowIndex.cells.values()].flat())];
 const broad=rows.filter(r=>r.a.y>10&&r.a.y<90&&r.a.w>5&&r.a.slope<.035).sort((a,b)=>b.a.w-a.a.w)[0];
 const rock=[...R.obstacles].sort((a,b)=>b.speed-a.speed)[0];const q=R.flowIndex.sample(rock.x,rock.z,0,true);
 const l=Math.hypot(broad.b.x-broad.a.x,broad.b.z-broad.a.z);
 window.widthPin=v=>{a.hold=false;const d=v.width*.7+5,pos=new V(v.x-v.dz*d-v.dx*4,v.y+v.width*.45+5,v.z+v.dx*d-v.dz*4);a.cam.pinTo(pos,new V(v.x+v.dx*2,v.y,v.z+v.dz*2));a.cam.pinK=1;a.cam.update(0);a.terrain.update(a.stage.camera);window.expectedWaterCamera=pos;};
 return[{name:'broad',x:broad.a.x,y:broad.a.y,z:broad.a.z,dx:(broad.b.x-broad.a.x)/l,dz:(broad.b.z-broad.a.z)/l,width:broad.a.w},{name:'rocky',x:rock.x,y:rock.y,z:rock.z,dx:rock.dx,dz:rock.dz,width:q.width}];
 });
 const results=[];
 for(const view of views){
  await page.evaluate(v=>widthPin(v),view);await page.waitForFunction(()=>__mvw.stage.camera.position.distanceTo(expectedWaterCamera)<.001&&!__mvw.terrain.pending.size&&!__mvw.terrain.ready.length&&!__mvw.terrain.detailReady.length&&!__mvw.terrain.poolDirty?.size&&!__mvw.terrain.rivers.fluid.pending,null,{timeout:60000});
  const measurement=await page.evaluate(async view=>{
   const T=await import('three'),a=__mvw,R=a.terrain.rivers,f=R.fluid,stage=a.stage,renderer=stage.renderer;a.hold=true;
   Object.assign(stage.weather,{cloud:.35,rain:0,storm:0,fog:0,wind:{speed:3,dir:.2}});
   f.solver=null;f.pending=null;f.active=0;f.last=undefined;f.x=f.z=undefined;f.dirty=true;f.uniforms.uRiverFluidOn.value=0;
   let time=40;const advance=frames=>{for(let i=0;i<frames;i++){time+=1/60;stage.update(12,a.cam.target,a.cam.dist,time);R.update(stage.camera.position);}};advance(360);
   const scene=new T.Scene();scene.environment=stage.scene.environment;scene.add(new T.HemisphereLight(0xb5ddff,0x17322b,2));const sun=new T.DirectionalLight(0xffffff,4);sun.position.set(-14,30,-20);scene.add(sun);
   const size=512,extent=view.width*.5+5,camera=new T.OrthographicCamera(-extent,extent,extent,-extent,.1,160);camera.position.set(view.x,view.y+80,view.z);camera.up.set(view.dx,0,view.dz);camera.lookAt(view.x,view.y,view.z);camera.updateMatrixWorld();
   const mode={value:1},mat=R.mat.clone(),compile=R.mat.onBeforeCompile;
   mat.transparent=false;mat.blending=T.NoBlending;mat.onBeforeCompile=(sh,r)=>{compile.call(mat,sh,r);sh.uniforms.uWidthMode=mode;sh.fragmentShader='uniform float uWidthMode;\n'+sh.fragmentShader;const end=sh.fragmentShader.lastIndexOf('}');sh.fragmentShader=sh.fragmentShader.slice(0,end)+'if(uWidthMode>.5)gl_FragColor=vec4(slope,dep,vRiver.x);if(uWidthMode>1.5)gl_FragColor=vec4(fluidWeight,fluidMeta.a,baseOpacity,wEdge);if(uWidthMode>2.5)gl_FragColor=vec4(vWaterPos.xz,vBaseLevel,fluidWeight);'+sh.fragmentShader.slice(end);};mat.customProgramCacheKey=()=>R.mat.customProgramCacheKey()+'-width-check';
   scene.add(new T.Mesh(R.water.geometry,mat));const target=new T.WebGLRenderTarget(size,size,{type:T.FloatType,depthBuffer:false}),oldTarget=renderer.getRenderTarget(),oldColor=renderer.getClearColor(new T.Color()),oldAlpha=renderer.getClearAlpha();renderer.setClearColor(0,0);
   const read=m=>{mode.value=m;renderer.setRenderTarget(target);renderer.render(scene,camera);const p=new Float32Array(size*size*4);renderer.readRenderTargetPixels(target,0,0,size,size,p);return p;};
   const groups=Object.fromEntries(['left','centre','right','shallow'].map(k=>[k,{count:0,normal:0,shade:0,weight:0}]));
   let prev=read(1),shade=read(0),coverage=read(2);const points=read(3),parity={points:0,partialBankPoints:0,maxError:0};
   for(let i=0;i<points.length;i+=28){if(prev[i+2]<=.02)continue;const sample=f.sample(points[i],points[i+1],points[i+2]);parity.points++;if(coverage[i+1]>.05&&coverage[i+1]<.99)parity.partialBankPoints++;parity.maxError=Math.max(parity.maxError,Math.abs((sample?.weight||0)-points[i+3]));}
   for(let frame=0;frame<6;frame++){advance(6);const cur=read(1),lit=read(0);for(let i=0;i<cur.length;i+=4){if(cur[i+2]<=.02||prev[i+2]<=.02)continue;const cross=cur[i+3],bins=[];if(Math.abs(cross)<.25)bins.push('centre');if(cross<-.7)bins.push('left');if(cross>.7)bins.push('right');if(cur[i+2]<.22)bins.push('shallow');for(const key of bins){const q=groups[key];q.count++;q.normal+=(cur[i]-prev[i])**2+(cur[i+1]-prev[i+1])**2;const d=(lit[i]-shade[i])*.2126+(lit[i+1]-shade[i+1])*.7152+(lit[i+2]-shade[i+2])*.0722;q.shade+=d*d;q.weight+=coverage[i];}}prev=cur;shade=lit;}
   for(const q of Object.values(groups)){q.normalRms=Math.sqrt(q.normal/Math.max(1,q.count));q.shadeRms=Math.sqrt(q.shade/Math.max(1,q.count));q.meanWeight=q.weight/Math.max(1,q.count);delete q.normal;delete q.shade;delete q.weight;}
   const profile=[-.9,0,.9].map(t=>{const x=view.x-view.dz*t*view.width*.5,z=view.z+view.dx*t*view.width*.5,q=R.flowIndex.sample(x,z,time);return{cross:t,weight:q?.fluid?.weight,speed:q?Math.hypot(q.current.x,q.current.z):0,factor:q?.factor};});
   renderer.setRenderTarget(oldTarget);renderer.setClearColor(oldColor,oldAlpha);target.dispose();mat.dispose();stage.render();return{groups,profile,parity,n:f.n,cell:f.cell,stepMs:f.stepMs,contactCells:f.contactCells,sources:f.sceneSnapshot?.sources,image:renderer.domElement.toDataURL()};
  },view);
  fs.writeFileSync(path.join(out,view.name+'.png'),Buffer.from(measurement.image.split(',')[1],'base64'));delete measurement.image;
  if(!baseline){
   for(const key of ['left','right','shallow']){const g=measurement.groups[key];assert.ok(g.count>100,'sample both banks and actual wet shallows');assert.ok(g.normalRms>measurement.groups.centre.normalRms*.6,'movement cannot collapse toward the middle: '+key);assert.ok(g.meanWeight>.7,'bank-side view must not lose simulation coverage: '+key);}
   assert.ok(measurement.parity.partialBankPoints>10,'GPU parity must cover partial wet/dry cells');assert.ok(measurement.parity.maxError<.0001,'rendered and CPU bank coverage agree');
   if(view.name==='broad')for(const i of [0,2])assert.ok(measurement.profile[i].speed<measurement.profile[1].speed*.6,'banks retain slower physical current');
  }
  let capture=null;
  if(!baseline&&!process.argv.includes('--no-video'))capture=await page.evaluate(async()=>{const a=__mvw;a.hold=false;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const canvas=a.stage.renderer.domElement,stream=canvas.captureStream(30),chunks=[],rec=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:5000000});rec.ondataavailable=e=>chunks.push(e.data);const end=new Promise(r=>rec.onstop=r),start=performance.now();let frames=0,raf;const tick=()=>{frames++;raf=requestAnimationFrame(tick)};tick();rec.start();await new Promise(r=>setTimeout(r,6000));rec.stop();await end;cancelAnimationFrame(raf);stream.getTracks().forEach(t=>t.stop());const data=await new Promise(r=>{const reader=new FileReader();reader.onload=()=>r(reader.result);reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));});return{data,fps:frames/((performance.now()-start)/1000),stepMs:a.terrain.rivers.fluid.stepMs};});
  if(capture){fs.writeFileSync(path.join(out,view.name+'.webm'),Buffer.from(capture.data.split(',')[1],'base64'));delete capture.data;}
  results.push({view,measurement,capture});console.log(view.name,JSON.stringify(results.at(-1)));
 }
 const unexpected=errors.filter(e=>!(e.kind==='console'&&/401/.test(e.message)&&/\/api\/(companions|economy\/jobs\/me)$/.test(e.url)));
 const report={quality,gpu,baseline,routed:[...routed],results,unexpected,errors};fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2));assert.equal(unexpected.length,0,'no shader or runtime errors');if(baseline)assert.equal(routed.size,4);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
