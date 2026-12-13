// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Controlled two-boat demo using production geometry, buoyancy, water materials and wake coupling. No world writes.
const fs=require('node:fs'),path=require('node:path'),{launch}=require('./lib/browser.cjs');
(async()=>{const base=process.argv[2]||'http://127.0.0.1:8570',out=process.argv[3];if(!out)throw Error('Output directory required');fs.mkdirSync(out,{recursive:true});
const browser=await launch();try{
 const page=await browser.newPage({viewport:{width:960,height:600}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8'),map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
 await page.route(base+'/water-physics-demo',r=>r.fulfill({contentType:'text/html',body:'<style>body{margin:0}canvas{width:100vw;height:100vh;display:block}</style>'+map+'<canvas></canvas>'}));await page.goto(base+'/water-physics-demo');
 await page.evaluate(async()=>{
  const T=await import('three'),{Stage,GU}=await import('/js/render/scene.js'),{Ocean}=await import('/js/render/water.js');
  const {WaterDisturbances,waterDisturbanceAt}=await import('/js/render/water-disturbances.js');
  const {newBoat,stepBoat,boatQuat}=await import('/shared/boat-model.js'),{boatGeometry,HULL_FORM}=await import('/js/render/boat-models.js');
  const {BoatFx}=await import('/js/render/boat-fx.js'),{hullAt}=await import('/js/render/water-marks.js');
  const {gerstnerHeight,depthLimitedHeight}=await import('/js/render/water-state.js');
  const stage=new Stage(document.querySelector('canvas'),'high'),camera=stage.camera;
  camera.position.set(17,8,17);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  const sea=new Ocean(0,null,{value:1},null,{renderer:null,quality:'high'});sea.u.uWaveH.value=.2;stage.scene.add(sea.mesh);
  const data=new Uint16Array(8);for(let i=0;i<4;i++)data[i*2]=T.DataUtils.toHalfFloat(5);sea.setDepth({id:'depth',x0:-200,z0:-200,size:400,n:2,px:data});
  const floor=new T.Mesh(new T.PlaneGeometry(400,400),new T.MeshStandardMaterial({color:0x837b65,roughness:.95}));floor.rotation.x=-Math.PI/2;floor.position.y=-5;stage.scene.add(floor);
  const dynamics=new WaterDisturbances({quality:'high',levelAt:()=>0}),fx=new BoatFx(stage);
  const states=[newBoat('coastal',-1,0,-12,0),newBoat('skiff',5,0,1,0)];states[0].u=3;
  const meshes=states.map(s=>{const m=new T.Mesh(boatGeometry(s.type),new T.MeshStandardMaterial({vertexColors:true,roughness:.58}));stage.scene.add(m);return m;});
  let t=0,peak=0,maxRoll=0,maxHeave=0;
  function frame(){
    const dt=1/60;t+=dt;GU.uWind.value.set(3,0,.45,3);stage.update(11.5,new T.Vector3(),40,t);GU.uCamP.value.copy(camera.position);
    dynamics.update(camera,t);
    const env={level:0,depth:()=>5,water:points=>points.map(p=>depthLimitedHeight(gerstnerHeight(p.x,p.z,t,.2,3,.45),5)+waterDisturbanceAt(p.x,p.z,0,5))};
    const boats=[];
    states.forEach((s,i)=>{stepBoat(s,i?{}:{leverTo:.12},env,dt);const m=meshes[i],q=boatQuat(s);m.position.set(s.x,s.y,s.z);m.quaternion.set(q.x,q.y,q.z,q.w);m.updateMatrixWorld();hullAt('demo-'+i,HULL_FORM[s.type],{obj:m});boats.push({key:'demo-'+i,x:s.x,z:s.z,y:0,heading:s.heading,u:s.u,vy:s.vy,L:s.S.L,B:s.S.B,planing:s.planing,slam:s.slam});});
    fx.update(dt,t,boats);fx.marks.render();sea.u.uNear.value.set(camera.position.x,camera.position.z);stage.render();
    peak=Math.max(peak,dynamics.field.peak);maxRoll=Math.max(maxRoll,Math.abs(states[1].roll));maxHeave=Math.max(maxHeave,Math.abs(states[1].y+.04));
  }
  window.advance=()=>{for(let i=0;i<5;i++)frame();};window.result=()=>({duration:t,interactionPeak:peak,receiverRoll:maxRoll,receiverHeave:maxHeave,boats:states.map(s=>({x:s.x,y:s.y,z:s.z}))});
 });
 for(let i=0;i<96;i++){await page.evaluate(()=>advance());await page.screenshot({path:path.join(out,String(i).padStart(4,'0')+'.png')});}
 console.log(await page.evaluate(()=>result()));console.log('ERRORS',JSON.stringify(errors));if(errors.length)process.exitCode=1;
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
