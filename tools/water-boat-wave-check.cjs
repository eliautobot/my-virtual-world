// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Production boat model driven by the actual GPU sea probe; optional motion capture. No world/account writes.
// node tools/water-boat-wave-check.cjs <base-url> [output-dir] [--analytic]
const fs=require('node:fs'),path=require('node:path'),{launch}=require('./lib/browser.cjs');
(async()=>{const browser=await launch();try{
 const base=process.argv[2]||'http://127.0.0.1:8570',out=process.argv[3]?.startsWith('--')?null:process.argv[3],analytic=process.argv.includes('--analytic');
 const page=await browser.newPage({viewport:{width:960,height:600}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8'),map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
 await page.route(base+'/boat-wave-check',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style>'+map+'<canvas></canvas>'}));await page.goto(base+'/boat-wave-check');
 const results=[];
 for(const [label,wind,storm]of [['ordinary',3,0],['breezy',8,0],['storm',17,1]]){
  await page.evaluate(async({wind,storm,analytic})=>{
   const T=await import('three'),{Stage,GU}=await import('/js/render/scene.js'),{Ocean}=await import('/js/render/water.js'),{OceanWaves}=await import('/js/render/ocean-fft.js');
   const {waveHeight,gerstnerHeight,depthLimitedHeight,OCEAN_WAVE_LENGTH}=await import('/js/render/water-state.js');
   const {newBoat,stepBoat,boatPoint,boatQuat,hullOf}=await import('/shared/boat-model.js'),{boatGeometry,HULL_FORM}=await import('/js/render/boat-models.js'),{hullAt,hullGone}=await import('/js/render/water-marks.js');
   if(window.cleanup)cleanup();
   const canvas=document.querySelector('canvas'),stage=new Stage(canvas,analytic?'low':'high'),camera=stage.camera,r=stage.renderer,weather={wind:{speed:wind,dir:.15},storm};
   r.debug.checkShaderErrors=true;
   const waves=analytic?null:new OceanWaves(r,{n:128,sizes:[503,67,11.3]}),sea=new Ocean(0,null,{value:1},waves,{renderer:r,quality:analytic?'low':'high'});stage.scene.add(sea.mesh);sea.u.uWaveH.value=waveHeight(weather);
   const data=new Uint16Array(8);for(let i=0;i<4;i++)data[i*2]=T.DataUtils.toHalfFloat(50);for(const id of ['depth','depthN','depthF'])sea.setDepth({id,x0:-2000,z0:-2000,size:4000,n:2,px:data});
   const states=[newBoat('coastal',0,0,0,0),newBoat('skiff',7,0,5,.25)];states[0].u=3;
   const meshes=states.map(s=>{const m=new T.Mesh(boatGeometry(s.type),new T.MeshStandardMaterial({vertexColors:true,roughness:.58}));m.castShadow=true;stage.scene.add(m);return m;});
   let time=0,maxProbeError=0;const rows=[[],[]];
   async function frame(){
    const dt=1/60;time+=dt;const boat=states[0];camera.position.set(boat.x+12,storm?5:3.8,boat.z-15);camera.lookAt(boat.x,0.2,boat.z+18);camera.updateMatrixWorld();
    stage.update(storm?14:11.5,new T.Vector3(boat.x,0,boat.z),40,time);GU.uCamP.value.copy(camera.position);GU.uWind.value.set(Math.cos(.15)*wind,0,Math.sin(.15)*wind,wind);
    const points=states.flatMap(s=>hullOf(s.S).el.map(e=>{const p=boatPoint(s,e.x,e.y,e.z);return{x:p.x,z:p.z,px:Math.max(1,Math.hypot(p.x-camera.position.x,p.z-camera.position.z)*.05)};}));
    sea.probeField.probe(points);sea.update(camera.position,weather);
    let wait=0;while(sea.probeField.probeBusy&&wait++<100)await new Promise(resolve=>setTimeout(resolve,1));if(sea.probeField.probeBusy)throw Error('GPU wave sample did not finish');
    if(analytic)for(let i=0;i<points.length;i++){const p=points[i],h=depthLimitedHeight(gerstnerHeight(p.x,p.z,time,sea.u.uWaveH.value,GU.uWind.value.x,GU.uWind.value.z,1,OCEAN_WAVE_LENGTH,p.px),50);maxProbeError=Math.max(maxProbeError,Math.abs(h-sea.probeField.probeOut[i*3]));}
    let offset=0;
    states.forEach((s,i)=>{const n=hullOf(s.S).el.length,heights=Float32Array.from({length:n},(_,j)=>sea.probeField.probeOut[(offset+j)*3]);offset+=n;
      stepBoat(s,i?{}:{leverTo:.12},{level:0,depth:()=>50,water:()=>heights},dt);
      const mesh=meshes[i],q=boatQuat(s);mesh.position.set(s.x,s.y,s.z);mesh.quaternion.set(q.x,q.y,q.z,q.w);mesh.updateMatrixWorld();hullAt('wave-check-'+i,HULL_FORM[s.type],{obj:mesh});
      if(time>4)rows[i].push({y:s.y,water:heights.reduce((a,b)=>a+b,0)/n,p:s.pitch,r:s.roll});
    });stage.render();
   }
   window.advance=async n=>{for(let i=0;i<n;i++)await frame();};
   window.measure=()=>({analytic,deepSolverSkipped:sea.coast.enabled===false,maxProbeError,boats:rows.map((values,i)=>{
      const avg=k=>values.reduce((sum,x)=>sum+x[k],0)/values.length,my=avg('y'),mw=avg('water');let yy=0,ww=0,yw=0,p2=0,r2=0,maxError=0;
      for(const x of values){yy+=(x.y-my)**2;ww+=(x.water-mw)**2;yw+=(x.y-my)*(x.water-mw);p2+=x.p*x.p;r2+=x.r*x.r;maxError=Math.max(maxError,Math.abs(x.y+.04-x.water));}
      return {type:states[i].type,heaveRms:Math.sqrt(yy/values.length),pitchRms:Math.sqrt(p2/values.length),rollRms:Math.sqrt(r2/values.length),waterCorrelation:yw/Math.sqrt(yy*ww),waterlineBias:my-mw,maxError};
   })});
   window.cleanup=()=>{states.forEach((s,i)=>hullGone('wave-check-'+i));sea.dispose();meshes.forEach(m=>m.material.dispose());r.dispose();r.forceContextLoss();canvas.remove();document.body.appendChild(document.createElement('canvas'));};
  },{wind,storm,analytic});
  await page.evaluate(()=>advance(240));
  const capture=out&&label!=='storm';if(capture)fs.mkdirSync(path.join(out,label),{recursive:true});
  for(let i=0;i<(capture?240:80);i++){await page.evaluate(n=>advance(n),capture?2:6);if(capture)await page.screenshot({path:path.join(out,label,String(i).padStart(4,'0')+'.png')});}
  const stats=await page.evaluate(()=>measure());results.push({label,...stats});
 }
 await page.evaluate(()=>cleanup());console.log(JSON.stringify(results,null,2));console.log('ERRORS',JSON.stringify(errors));
 if(errors.length||results.some(s=>!s.deepSolverSkipped||s.maxProbeError>.001||s.boats.some(b=>!Number.isFinite(b.heaveRms+b.waterCorrelation)||b.heaveRms<.1||b.pitchRms<.008||b.rollRms<.006||b.waterCorrelation<.65||Math.abs(b.waterlineBias)>.35)))process.exitCode=1;
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
