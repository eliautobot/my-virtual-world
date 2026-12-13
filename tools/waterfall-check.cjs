// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Read-only real-world fixtures. --mobile is host-GPU phone layout, not a physical-phone benchmark.
// node tools/waterfall-check.cjs <url> <output-dir> [--mobile] [--quality high] [--baseline-dir path] [--measure]
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {launch,gpuInfo}=require('./lib/browser.cjs');
const args=process.argv.slice(2),base=(args[0]||'http://127.0.0.1:8570').replace(new RegExp('/$'),''),out=args[1],option=k=>args.includes(k)?args[args.indexOf(k)+1]:null;
(async()=>{const browser=await launch();try{
 const errors=[],all=[];if(out)fs.mkdirSync(out,{recursive:true});
 const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8'),map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
 for(const quality of option('--quality')?[option('--quality')]:['low','medium','high']){
  const page=await browser.newPage(args.includes('--mobile')?require('playwright-core').devices['iPhone 13']:{viewport:{width:1100,height:720}});
  page.on('pageerror',e=>errors.push(e.stack));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const response=await page.request.get(base+'/api/world');assert.equal(response.status(),200,'guest world read must be authorized');const data=await response.json(),world=data.world;
  assert.ok(world?.terrain&&world.grid,'world payload');
  if(option('--baseline-dir'))for(const name of ['rivers','falls','inland-water','water-flow','river-flow-query','sea-probe'])await page.route(base+'/js/render/'+name+'.js',r=>r.fulfill({contentType:'text/javascript',path:path.resolve(option('--baseline-dir'),name+'.js')}));
  await page.route(base+'/waterfall-check',r=>r.fulfill({contentType:'text/html',body:map+'<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas>'}));
  await page.goto(base+'/waterfall-check');console.log('GPU',quality,await gpuInfo(page));
  await page.evaluate(async({world,quality})=>{
   const T=await import('three'),{Stage,GU}=await import('/js/render/scene.js'),{Terrain}=await import('/js/render/terrain.js');
   const stage=new Stage(document.querySelector('canvas'),quality),terrain=new Terrain(stage,world,{quality});stage.bigWorld=true;stage.renderer.debug.checkShaderErrors=true;stage.scene.add(terrain.group);
   const X=window.X={T,stage,terrain,GU,time:0};stage.camera.position.set(0,80,0);stage.camera.lookAt(0,0,-500);
   window.frame=()=>{X.time+=1/60;const wind={speed:3,dir:.2};GU.uWind.value.set(Math.cos(wind.dir)*3,0,Math.sin(wind.dir)*3,3);Object.assign(stage.weather,{cloud:.35,rain:0,storm:0,fog:0,wind});terrain.weather={wind,storm:0};stage.update(12,stage.camera.position,150,X.time);GU.uCamP.value.copy(stage.camera.position);terrain.update(stage.camera);stage.render();};
   const loop=()=>{frame();X.raf=requestAnimationFrame(loop);};loop();
   window.view=name=>{
    const I=terrain.ground.island,drops=I.rivers.flatMap(r=>r.drops||[]),fitted=terrain.rivers.dropFits;
    let d=name.startsWith('cascade')?drops.find(d=>d.kind==='cascade'):name.startsWith('fall')?drops.filter(d=>d.kind==='fall').sort((a,b)=>a.F-b.F)[0]:drops.find(d=>d.style===name);
    if(!d)return false;d=fitted?.find(f=>f.pool===d.pool)||d;
    const close=name.includes('close'),distance=close?Math.max(12,d.w*1.2):Math.max(25,d.F*1.25),targetY=close?d.y-Math.min(d.F,9):d.y-d.F*.45;
    stage.camera.position.set(d.x+d.dx*distance-d.dz*(close?4:d.w),close?targetY+4:d.y-d.F*.2+8,d.z+d.dz*distance+d.dx*(close?4:d.w));stage.camera.lookAt(d.x+d.dx*(d.ov||d.run||2),targetY,d.z+d.dz*(d.ov||d.run||2));stage.camera.updateMatrixWorld();frame();return true;
   };
   window.stats=()=>{
    const r=stage.renderer,gl=r.getContext(),size=r.getDrawingBufferSize(new T.Vector2()),a=new Uint8Array(size.x*size.y*4),b=new Uint8Array(a.length);
    stage.render();gl.readPixels(0,0,size.x,size.y,gl.RGBA,gl.UNSIGNED_BYTE,a);
    const curtain=terrain.rivers.group.children.find(m=>m.geometry?.attributes.aFall),visible=curtain?.visible;if(curtain)curtain.visible=false;
    stage.render();gl.readPixels(0,0,size.x,size.y,gl.RGBA,gl.UNSIGNED_BYTE,b);if(curtain)curtain.visible=visible;
    let changed=0,energy=0;for(let i=0;i<a.length;i+=4){const d=(a[i]-b[i])**2+(a[i+1]-b[i+1])**2+(a[i+2]-b[i+2])**2;energy+=d;if(d>9)changed++;}
    const geom=terrain.rivers.geos,bytes=geom.reduce((s,g)=>s+(g.index?.array.byteLength||0)+[...new Set(Object.values(g.attributes).map(a=>a.array))].reduce((a,b)=>a+b.byteLength,0),0);
    stage.render();const pixel=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);const start=performance.now();for(let i=0;i<24;i++)stage.render();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    return{visibleCurtain:changed/(size.x*size.y),contrast:Math.sqrt(energy/(size.x*size.y*3))/255,bytes,renderMs:(performance.now()-start)/24,rockVertices:terrain.rivers.rockGeo?.attributes.position.count,dropFits:terrain.rivers.dropFits?.map(f=>({pool:f.pool,back:f.lipBack,supported:f.supported,clear:f.clear,v:f.v}))};
   };
   window.roundtrip=()=>{
    const R=terrain.rivers,I=terrain.ground.island,drop=I.rivers.flatMap(r=>r.drops).find(d=>d.kind==='cascade'),lip=R.dropFits[0];
    const brushes=[drop,lip].map(d=>({kind:'lower',x:d.x,z:d.z,r:42}));
    const rockBatch=R.batches.find(b=>b.mesh.geometry===R.rockGeo);
    for(const r of rockBatch.ranges){if(r.drop.kind==='cascade'&&r.near.length)throw Error('Creek bank casing returned');if(r.near.length>960)throw Error('More than one bounded lip cap per fall');}
    if(R.rockGeo.attributes.aRockSkin)throw Error('Unused pool-wall skin buffer returned');
    const tracked=[R.water.geometry.attributes.aBed,R.curtain.attributes.position,R.rockGeo?.attributes.position,R.poolFoam?.attributes.aBed].filter(Boolean),saved=tracked.map(a=>a.array.slice());
    R.refreshBed({height:(x,z)=>I.withoutBridges().height(x,z)-2},brushes);const changed=tracked.map((a,k)=>a.array.reduce((s,v,i)=>s+Number(v!==saved[k][i]),0));
    R.refreshBed(I,brushes);if(tracked.some((a,k)=>a.array.some((v,i)=>v!==saved[k][i])))throw Error('Terrain edit undo mismatch');
    if(!changed[0]||R.rockGeo&&!changed[2])throw Error('Local terrain edit did not update bed/rock');
    let checks=0;for(const d of I.rivers.flatMap(r=>r.drops))for(const distance of [0,250,550,1500,3000]){R.update(new T.Vector3(d.x+distance,d.y,d.z));for(const batch of R.batches){const g=batch.mesh.geometry,count=Math.min(g.index.count,g.drawRange.count);if(!g.attributes.position.array.every(Number.isFinite)||!g.index.array.subarray(0,count).every(i=>i<g.attributes.position.count))throw Error('Invalid LOD geometry');checks++;}}
    return{changed,checks,capOnly:true,rockVertices:R.rockGeo.attributes.position.count};
   };
  },{world:{terrain:world.terrain,grid:world.grid,roads:world.roads,buildings:world.buildings},quality});
  await page.waitForFunction(()=>X.terrain.ground&&X.terrain.rivers&&X.terrain.lakes.length,null,{timeout:60000});
  const rows=[];for(const name of ['fall','fall-close','cascade','cascade-close','twin','tiered','veil','horsetail']){
   if(!await page.evaluate(name=>view(name),name))continue;
   await page.waitForFunction(()=>!X.terrain.pending.size&&!X.terrain.ready.length&&!X.terrain.detailReady.length,null,{timeout:45000});
   const row={name,...await page.evaluate(()=>stats())};rows.push(row);if(out)await page.screenshot({path:path.join(out,quality+'-'+name+'.png')});
  }
  const roundtrip=await page.evaluate(()=>roundtrip());all.push({quality,rows,roundtrip});console.log(JSON.stringify(all.at(-1)));
  if(!args.includes('--measure')){assert.ok(rows.length>=4);assert.ok(rows.filter(r=>r.name==='fall'||r.name==='cascade').every(r=>r.visibleCurtain>.0002),'waterfalls visibly contribute to the actual frame');assert.ok(rows.every(r=>r.dropFits?.every(f=>f.supported&&f.clear)),'all real waterfall outlets supported and central trajectories clear');}
  await page.evaluate(()=>{cancelAnimationFrame(X.raf);X.terrain.workers.forEach(w=>w.terminate());X.terrain.rivers.dispose();X.stage.renderer.dispose();});await page.close();
 }
 console.log('ERRORS',JSON.stringify(errors));assert.equal(errors.length,0);if(out)fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(all,null,2));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
