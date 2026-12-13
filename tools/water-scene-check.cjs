// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{launch,gpuInfo}=require('./lib/browser.cjs');
const base=process.argv.find(a=>a.startsWith('http'))||'http://127.0.0.1:8570';
const qi=process.argv.indexOf('--quality'),quality=qi>=0?process.argv[qi+1]:'high',out=process.env.MVW_WATER_SCENE_OUT||'/tmp/mvw-water-scene';fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await launch();try{
 const page=await browser.newPage({viewport:{width:960,height:640}}),errors=[];page.on('pageerror',e=>errors.push({kind:'page',message:e.stack}));page.on('console',m=>{if(m.type()==='error')errors.push({kind:'console',message:m.text(),url:m.location().url});});
 await page.goto(base+'/?q='+quality+'&hour=12',{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__mvw?.ready&&__mvw.terrain?.rivers,null,{timeout:60000});const gpu=await gpuInfo(page);
 await page.evaluate(()=>{const a=__mvw,R=a.terrain.rivers,V=a.cam.target.constructor;
 window.pinWater=(q,dx,dz)=>{a.hold=false;const pos=new V(q.x-dz*7-dx*4,q.y+4.5,q.z+dx*7-dz*4),look=new V(q.x+dx*2,q.y,q.z+dz*2);a.cam.pinTo(pos,look);a.cam.pinK=1;a.cam.update(0);a.terrain.update(a.stage.camera);window.expectedWaterCamera=pos;};
 const anchor=[...R.obstacles].sort((a,b)=>b.speed-a.speed)[0];pinWater(anchor,anchor.dx,anchor.dz);
 });
 const waitReady=()=>page.waitForFunction(()=>__mvw.stage.camera.position.distanceTo(window.expectedWaterCamera)<.001&&!__mvw.terrain.pending.size&&!__mvw.terrain.ready.length&&!__mvw.terrain.detailReady.length&&!__mvw.terrain.poolDirty?.size&&!__mvw.terrain.rivers.fluid.pending&&__mvw.terrain.rivers.fluid.sceneSnapshot?.shapes.some(o=>o.source.startsWith('scatter-')),null,{timeout:60000});await waitReady();
 const discovery=await page.evaluate(()=>{
  const a=__mvw,R=a.terrain.rivers,f=R.fluid,snapshot=f.sceneSnapshot,candidates=[];a.hold=true;
  for(const o of snapshot.shapes){if(!o.source.startsWith('scatter-'))continue;const q=R.flowIndex.sample(o.x,o.z,0,true);if(!q||o.bounds.min.y>q.level||o.bounds.max.y<q.level-2)continue;
   const without=new snapshot.constructor(snapshot.shapes.filter(s=>s!==o));let effect=0,cells=0;
   for(let z=Math.max(0,Math.floor((o.bounds.min.z-f.z)/f.cell));z<Math.min(f.n,Math.ceil((o.bounds.max.z-f.z)/f.cell));z++)for(let x=Math.max(0,Math.floor((o.bounds.min.x-f.x)/f.cell));x<Math.min(f.n,Math.ceil((o.bounds.max.x-f.x)/f.cell));x++){
    const wx=f.x+(x+.5)*f.cell,wz=f.z+(z+.5)*f.cell,flow=R.flowIndex.sample(wx,wz,0,true);if(!flow)continue;const g=f.ground.height(wx,wz);if(flow.level-g<=.02)continue;
    const A=snapshot.sample(wx,wz,flow.level,g,f.cell),B=without.sample(wx,wz,flow.level,g,f.cell),d=Math.abs(A.bed-B.bed)+Math.abs(A.open-B.open)+.1*Math.abs(A.roughness-B.roughness);effect+=d;if(d>.001)cells++;
   }
   if(cells)candidates.push({source:o.source,x:o.x,z:o.z,y:q.level,effect,cells,Q:o.Q,dx:q.current.x/Math.max(.01,Math.hypot(q.current.x,q.current.z)),dz:q.current.z/Math.max(.01,Math.hypot(q.current.x,q.current.z))});
  }
  candidates.sort((a,b)=>b.effect-a.effect);window.naturalWaterTargets=candidates;return{sources:snapshot.sources,contactCells:f.contactCells,candidates:candidates.slice(0,20),n:f.n,cell:f.cell,scanMs:f.sceneObstacles.scanMs};
 });
 console.log('DISCOVERY',JSON.stringify(discovery));fs.writeFileSync(path.join(out,'discovery.json'),JSON.stringify(discovery,null,2));assert.ok(discovery.candidates.length>=2,'multiple ordinary terrain stones must actually affect wet cells');
 const chosen=['scatter-boulder','scatter-rock','scatter-pebbles'].map(kind=>discovery.candidates.find(o=>o.source===kind)).filter(Boolean),rows=[];
 for(let index=0;index<chosen.length;index++){
  const item=chosen[index];await page.evaluate(q=>pinWater(q,q.dx,q.dz),item);await waitReady();
  const proof=await page.evaluate(async q=>{
   const a=__mvw,R=a.terrain.rivers,f=R.fluid;a.hold=true;
   const snap=f.sceneSnapshot,target=snap.shapes.find(o=>o.source===q.source&&Math.hypot(o.x-q.x,o.z-q.z)<.002);if(!target)throw Error('Natural target missing from current snapshot');
   const minus=new snap.constructor(snap.shapes.filter(o=>o!==target));const A=new f.constructor(R.flowIndex,f.ground,[],{n:f.n,cell:f.cell}),B=new f.constructor(R.flowIndex,f.ground,[],{n:f.n,cell:f.cell});A.sceneObstacles={capture:()=>snap};B.sceneObstacles={capture:()=>minus};
   const pos=a.stage.camera.position;for(let i=0;i<240;i++){A.update(pos,i/60);B.update(pos,i/60);}
   let bedDelta=0,areaDelta=0,velocityDelta=0,heightDelta=0,curl=0,wet=0,clipped=0;
   for(let i=0;i<A.solver.h.length;i++){bedDelta+=Math.abs(A.solver.depth[i]-B.solver.depth[i]);areaDelta+=Math.abs(A.solver.porosity[i]-B.solver.porosity[i]);velocityDelta=Math.max(velocityDelta,Math.hypot(A.solver.u[i]-B.solver.u[i],A.solver.v[i]-B.solver.v[i]));heightDelta=Math.max(heightDelta,Math.abs(A.data[i*4]-B.data[i*4]));if(A.solver.depth[i]>.02){wet++;curl+=A.solver.curl[i]**2;if(Math.abs(A.data[i*4])>.649)clipped++;}}
   const proof={bedDelta,areaDelta,velocityDelta,heightDelta,curlRms:Math.sqrt(curl/Math.max(1,wet)),clipped,wet,sources:snap.sources,stepMs:A.stepMs,scanMs:f.sceneObstacles.scanMs};if(q.source==='scatter-boulder'){
    for(let i=240;i<1440;i++)A.update(pos,i/60);let clipped=0,maxSpeed=0,maxHeight=0,wet=0;
    for(let i=0;i<A.solver.h.length;i++)if(A.solver.depth[i]>.02){wet++;const h=Math.abs(A.data[i*4]);maxHeight=Math.max(maxHeight,h);maxSpeed=Math.max(maxSpeed,Math.hypot(A.solver.u[i],A.solver.v[i]));if(h>.649)clipped++;}
    proof.longRun={seconds:A.solver.time,clipped,wet,maxSpeed,maxHeight,finite:A.solver.h.every(Number.isFinite)&&A.solver.u.every(Number.isFinite)&&A.solver.v.every(Number.isFinite)};
   }
   A.dispose();B.dispose();a.hold=false;return proof;
  },item);
  assert.ok(proof.bedDelta+proof.areaDelta>.01,'removing the actual visible stone must change water geometry');assert.ok(proof.velocityDelta>.01,'ordinary scene stone must change the evolving flow');if(proof.longRun){assert.equal(proof.longRun.finite,true);assert.ok(proof.longRun.clipped<proof.longRun.wet*.08,'wake cannot saturate the surface safety clamp');assert.ok(proof.longRun.maxSpeed<6,'wake cannot saturate the velocity safety clamp');}
  const capture=await page.evaluate(async()=>{
   const a=__mvw,R=a.terrain.rivers;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const canvas=a.stage.renderer.domElement,stream=canvas.captureStream(30),chunks=[],mime=MediaRecorder.isTypeSupported('video/webm;codecs=vp9')?'video/webm;codecs=vp9':'video/webm',rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5000000});rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};const end=new Promise(r=>rec.onstop=r),start=performance.now();let frames=0,raf;const tick=()=>{frames++;raf=requestAnimationFrame(tick)};tick();rec.start();await new Promise(r=>setTimeout(r,7000));rec.stop();await end;cancelAnimationFrame(raf);stream.getTracks().forEach(t=>t.stop());const blob=new Blob(chunks,{type:mime}),data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)});a.stage.render();return{data,image:canvas.toDataURL(),seconds:(performance.now()-start)/1000,fps:frames/((performance.now()-start)/1000),stepMs:R.fluid.stepMs,scanMs:R.fluid.sceneObstacles.scanMs,n:R.fluid.n,cell:R.fluid.cell,contactCells:R.fluid.contactCells};
  });
  fs.writeFileSync(path.join(out,'natural-'+index+'.webm'),Buffer.from(capture.data.split(',')[1],'base64'));fs.writeFileSync(path.join(out,'natural-'+index+'.png'),Buffer.from(capture.image.split(',')[1],'base64'));delete capture.data;delete capture.image;rows.push({target:item,proof,capture});console.log('NATURAL',JSON.stringify(rows.at(-1)));
 }
 const unexpected=errors.filter(e=>!(e.kind==='console'&&/401/.test(e.message)&&/\/api\/(companions|economy\/jobs\/me)$/.test(e.url)));const report={quality,gpu,discovery,rows,errors,unexpected};fs.writeFileSync(path.join(out,'scene-rocks.json'),JSON.stringify(report,null,2));assert.equal(unexpected.length,0,'no shader/runtime errors');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
