// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Production depth-aware atmosphere: rules, opacity, occlusion, wind, day/night and bounded quality budgets.
// node tools/atmosphere-check.cjs <base-url> <output-dir> [--mobile] [--measure]
const fs=require('node:fs'),path=require('node:path'),{launch,gpuInfo}=require('./lib/browser.cjs');
(async()=>{const browser=await launch();try{
 const base=process.argv[2]||'http://127.0.0.1:8570',out=process.argv[3]&&!process.argv[3].startsWith('--')?process.argv[3]:null,mobile=process.argv.includes('--mobile'),forceByte=process.argv.includes('--byte-targets'),all=[],errors=[];if(out)fs.mkdirSync(out,{recursive:true});
 const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8'),map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
 for(const quality of ['low','medium','high']){
  const p=await browser.newPage(mobile?require('playwright-core').devices['iPhone 13']:{viewport:{width:960,height:640}});p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.route(base+'/atmosphere-check',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;overflow:hidden}canvas{width:100vw;height:100vh;display:block}</style>'+map+'<canvas></canvas>'}));await p.goto(base+'/atmosphere-check');console.log('GPU',quality,await gpuInfo(p));
  await p.evaluate(async ({quality,forceByte})=>{
   const T=await import('three'),{Stage}=await import('/js/render/scene.js'),{FullScreenQuad}=await import('three/addons/postprocessing/Pass.js'),{AtmospherePass}=await import('/js/render/atmosphere.js'),{compilePostProcessing}=await import('/js/render/warm.js');
   const stage=new Stage(document.querySelector('canvas'),quality),r=stage.renderer;let a=stage.atmosphere;
   if(forceByte){await stage.postCompile;stage.composer.passes.forEach(p=>p.dispose?.());stage.composer.dispose();stage.bloom=null;stage.hdr=false;stage.atmosphere=a=new AtmospherePass(stage);stage.initComposer();stage.postCompile=compilePostProcessing(stage);}
   stage.bigWorld=true;r.debug.checkShaderErrors=true;
   const ground=new T.Mesh(new T.PlaneGeometry(30000,30000),new T.MeshStandardMaterial({color:0x385c2a,roughness:1}));ground.rotation.x=-Math.PI/2;stage.scene.add(ground);
   const blocker=new T.Mesh(new T.PlaneGeometry(400,400),new T.MeshBasicMaterial({color:0x665544}));blocker.visible=false;stage.scene.add(blocker);
   const copy=new T.ShaderMaterial({uniforms:{map:{value:a.target.textures[0]}},vertexShader:'varying vec2 uv0;void main(){uv0=uv;gl_Position=vec4(position.xy,0,1);}',fragmentShader:'varying vec2 uv0;uniform sampler2D map;void main(){gl_FragColor=texture2D(map,uv0);}',depthTest:false,depthWrite:false}),quad=new FullScreenQuad(copy),rt=new T.WebGLRenderTarget(128,128,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false}),pixels=new Float32Array(128*128*4);
   const weather={cloud:.45,rain:0,fog:0,storm:0,flash:0,wind:{dir:.3,speed:4}};let t=0,previous=null;
   function environment(height,forest,moisture){const px=new Float32Array(4*4*4);for(let i=0;i<16;i++)px.set([height,forest,moisture,1],i*4);for(let i=0;i<2;i++)a.setMap(i,{x0:-16000,z0:-16000,size:32000,n:4,px});a.u.terrainReady.value.set(1,1);ground.position.y=height;}
   function render(hour,frames=1){for(let i=0;i<frames;i++){t+=1/30;stage.update(hour,new T.Vector3(),80,t);stage.render();}}
   function measure(){r.setRenderTarget(rt);quad.render(r);r.readRenderTargetPixels(rt,0,0,128,128,pixels);r.setRenderTarget(null);let alpha=0,variance=0,luma=0,covered=0,diff=0,finite=true;for(let i=0;i<pixels.length;i+=4){const p=pixels[i+3];alpha+=p;variance+=p*p;luma+=pixels[i]*.2126+pixels[i+1]*.7152+pixels[i+2]*.0722;if(p>.08)covered++;if(previous)diff+=Math.abs(p-previous[i+3]);finite&&=Number.isFinite(p+pixels[i]+pixels[i+1]+pixels[i+2]);}const result={alpha:alpha/16384,variation:Math.sqrt(Math.max(0,variance/16384-(alpha/16384)**2)),radiance:luma/16384,covered:covered/16384,difference:previous?diff/16384:null,finite};previous=Float32Array.from(pixels);return result;}
   await stage.postCompile;let worldWarmDraws=0;ground.onBeforeRender=()=>worldWarmDraws++;const programsBeforeWarm=r.info.programs.length;stage.warmPasses();const warmup={worldDraws:worldWarmDraws,addedPrograms:r.info.programs.length-programsBeforeWarm,compile:stage.postCompileStats};ground.onBeforeRender=()=>{};
   window.runCase=name=>{
    if((stage.resScale??1)!==1)stage.setResScale(1);
    Object.assign(stage.weather,weather);blocker.visible=false;ground.visible=true;stage.under=null;environment(0,0,.2);stage.camera.position.set(0,20,0);stage.camera.lookAt(0,1200,-1800);
    let hour=12;
    if(name==='clear')stage.weather.cloud=.12;
    if(name==='rescaled')stage.setResScale(.65);
    if(name==='storm')Object.assign(stage.weather,{cloud:1,rain:1,fog:.4,storm:1,wind:{dir:.3,speed:15}});
    if(name==='night')hour=0;
    if(name==='inside-cloud'){stage.update(12,new T.Vector3(),80,t);stage.camera.position.set(0,(a.state.cloudBase+a.state.cloudTop)*.5,0);stage.camera.lookAt(0,stage.camera.position.y,-1200);}
    if(name==='above-cloud'){stage.update(12,new T.Vector3(),80,t);stage.camera.position.set(0,a.state.cloudTop+300,0);stage.camera.lookAt(300,0,-1600);}
    if(name.startsWith('forest')||name==='meadow-dawn'||name==='dry-forest'){
      hour=name==='forest-noon'?12:name==='forest-morning'?7:5.5;Object.assign(stage.weather,{cloud:.25,wind:{speed:1,dir:.3}});environment(100,name==='meadow-dawn'?0:1,name==='dry-forest'?.05:.95);stage.camera.position.set(0,112,0);stage.camera.lookAt(0,112,-400);
    }
    if(name==='mountain-dawn'||name==='mountain-noon'){
      hour=name==='mountain-dawn'?5.5:12;Object.assign(stage.weather,{cloud:.35,wind:{speed:2,dir:.3}});environment(560,0,.6);stage.camera.position.set(0,590,0);stage.camera.lookAt(0,590,-800);
    }
    if(name==='occluded'){stage.camera.position.set(0,20,0);stage.camera.lookAt(0,1200,-1800);blocker.position.copy(stage.camera.position).add(stage.camera.getWorldDirection(new T.Vector3()).multiplyScalar(20));blocker.quaternion.copy(stage.camera.quaternion);blocker.visible=true;}
    if(name==='underwater'){stage.under={kind:'sea',depth:2};stage.camera.position.set(0,-2,0);stage.camera.lookAt(0,0,-20);}
    render(hour,3);const data={name,hour,...measure(),state:a.state,volumeSize:[a.target.width,a.target.height],sourceSize:[stage.composer.renderTarget1.width,stage.composer.renderTarget1.height],qualityBudget:a.q,effectiveDensity:a.u.cloud.value.z,enabled:a.enabled,bufferType:a.target.texture.type,hdr:stage.hdr,warmup,sceneSamples:stage.sceneTarget?.samples??0,postSamples:[stage.composer.renderTarget1.samples,stage.composer.renderTarget2.samples],postDepth:[stage.composer.renderTarget1.depthBuffer,stage.composer.renderTarget2.depthBuffer],calls:r.info.render.calls};
    if(name==='wind'){const before=Float32Array.from(pixels);for(let i=0;i<600;i++){t+=.1;a.update(hour,t);}render(hour);const after=measure();data.windDifference=after.difference;}
    render(hour);return data;
   };
   window.timing=()=>{const gl=r.getContext(),p=new Uint8Array(4);stage.render();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);const start=performance.now();for(let i=0;i<30;i++)render(12);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);return (performance.now()-start)/30;};
   window.cleanup=()=>{quad.dispose();copy.dispose();rt.dispose();ground.geometry.dispose();ground.material.dispose();blocker.geometry.dispose();blocker.material.dispose();stage.composer.passes.forEach(p=>p.dispose?.());stage.composer.dispose();stage.envRT?.dispose();stage.pmrem.dispose();r.dispose();r.forceContextLoss();};
  },{quality,forceByte});
  const rows=[];for(const name of ['clear','day','wind','storm','night','inside-cloud','above-cloud','rescaled','forest-dawn','forest-morning','forest-noon','meadow-dawn','dry-forest','mountain-dawn','mountain-noon','occluded','underwater']){const row=await p.evaluate(name=>runCase(name),name);rows.push(row);if(out)await p.screenshot({path:path.join(out,quality+'-'+name+'.png')});}
  await p.evaluate(()=>runCase('day'));const ms=await p.evaluate(()=>timing());all.push({quality,rows,ms});console.log(quality,JSON.stringify({ms,rows}));await p.evaluate(()=>cleanup());await p.close();
 }
 console.log('ERRORS',JSON.stringify(errors));if(errors.length||all.some(x=>x.rows.some(r=>!r.finite)))process.exitCode=1;
 if(!process.argv.includes('--measure'))for(const x of all){const first=x.rows[0];if(first.warmup.worldDraws!==0||first.warmup.addedPrograms!==0||first.postSamples.some(x=>x!==0)||(x.quality!=='low'&&(first.sceneSamples<1||first.postDepth.some(Boolean))))process.exitCode=1;for(const row of x.rows){const q=row.qualityBudget,[w,h]=row.sourceSize,s=Math.min(q.scale,q.maxWidth/w,q.maxHeight/h);if(row.volumeSize[0]!==Math.max(2,Math.ceil(w*s))||row.volumeSize[1]!==Math.max(2,Math.ceil(h*s)))process.exitCode=1;}const at=n=>x.rows.find(r=>r.name===n);if(Math.abs(at('day').effectiveDensity/at('day').state.cloudDensity-1.28)>.00001||Math.abs(at('storm').effectiveDensity/at('storm').state.cloudDensity-1.05)>.00001)process.exitCode=1;if(at('day').covered<.025||at('day').variation<.015||at('storm').alpha<at('day').alpha*1.3||at('night').radiance>=at('day').radiance||at('forest-dawn').alpha<at('forest-noon').alpha*2||at('forest-dawn').alpha<at('meadow-dawn').alpha*1.2||at('forest-dawn').alpha<at('dry-forest').alpha*2||at('mountain-dawn').alpha<at('mountain-noon').alpha*1.5||at('occluded').alpha>.015||at('underwater').enabled||at('wind').windDifference<.002||Math.abs(at('rescaled').alpha/at('day').alpha-1)>.25||at('rescaled').volumeSize[0]>at('day').volumeSize[0])process.exitCode=1;}
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
