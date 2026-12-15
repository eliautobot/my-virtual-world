// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fixed foam/ripple inputs isolate camera-window replacement from changing waves. Uses production water material
// and each quality's real final-display path (including High's HDR composer). No account/world writes.
// node tools/water-shore-detail-check.cjs <base-url> [--mobile] [--measure]
const fs=require('node:fs'),path=require('node:path'),{launch,gpuInfo}=require('./lib/browser.cjs');
(async()=>{const browser=await launch();try{
 const mobile=process.argv.includes('--mobile'),base=process.argv[2]||'http://127.0.0.1:8570',errors=[];
 const page=await browser.newPage(mobile?require('playwright-core').devices['iPhone 13']:{viewport:{width:640,height:480}});
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8'),map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
 await page.route(base+'/shore-detail-check',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style>'+map+'<canvas></canvas>'}));await page.goto(base+'/shore-detail-check');console.log('GPU',await gpuInfo(page));
 const results=[];
 for(const quality of ['low','medium','high'])results.push(await page.evaluate(async quality=>{
  const T=await import('three'),{Stage,GU}=await import('/js/render/scene.js'),{Ocean,shoreFoam}=await import('/js/render/water.js'),{WATER_GLSL}=await import('/js/render/water-optics.js');
  const stage=new Stage(document.querySelector('canvas'),quality),r=stage.renderer,resources=[],uniforms={uOcL:{value:new T.Vector3(512,64,8)},uOcN:{value:128},uOcAmp:{value:1},uOcRms:{value:.35}};
  function tex(fn,n=128,mip=true){const a=new Uint16Array(n*n*4);for(let j=0;j<n;j++)for(let i=0;i<n;i++){const p=fn((i+.5)/n,(j+.5)/n);for(let k=0;k<4;k++)a[(j*n+i)*4+k]=T.DataUtils.toHalfFloat(p[k]||0);}const t=new T.DataTexture(a,n,n,T.RGBAFormat,T.HalfFloatType);t.wrapS=t.wrapT=T.RepeatWrapping;t.minFilter=mip?T.LinearMipmapLinearFilter:T.LinearFilter;t.magFilter=T.LinearFilter;t.generateMipmaps=mip;t.needsUpdate=true;resources.push(t);return t;}
  const zero=tex(()=>[0,0,0,0]),caps=tex(()=>[0,0,0,.6]),ripple=tex((x,z)=>[.08*Math.sin(x*Math.PI*16),.08*Math.cos(z*Math.PI*16),0,0]);
  for(let i=0;i<3;i++){uniforms['uOcD'+i]={value:i===0?caps:zero};uniforms['uOcN'+i]={value:i===2?ripple:zero};}
  const sea=new Ocean(0,null,{value:1},{n:128,uniforms,dispose(){}},{renderer:null,quality});stage.scene.add(sea.mesh);
  const d=new Uint16Array(8);for(let i=0;i<4;i++)d[i*2]=T.DataUtils.toHalfFloat(1);sea.setDepth({id:'depth',x0:-10000,z0:-10000,size:20000,n:2,px:d});
  // Coast state alpha is the actual water column (not crest height).
  // A resting metre of water has zero displacement, not zero thickness.
  sea.u.uCoast.value=tex(()=>[0,0,0,1]);sea.u.uCoastFoam.value=zero;sea.u.uCoastOn.value=1;
  const raw={value:0},foamOn={value:1},original=sea.material.onBeforeCompile;
  sea.material.onBeforeCompile=(s,renderer)=>{original.call(sea.material,s,renderer);Object.assign(s.uniforms,{testRaw:raw,testFoam:foamOn});s.fragmentShader='uniform float testRaw,testFoam;'+s.fragmentShader;s.fragmentShader=s.fragmentShader.replace('float wBody=max(', 'wFoam*=testFoam;float wBody=max(');const end=s.fragmentShader.lastIndexOf('}');s.fragmentShader=s.fragmentShader.slice(0,end)+'if(testRaw>.5)gl_FragColor=vec4(slope,wFoam,1);'+s.fragmentShader.slice(end);};sea.material.customProgramCacheKey=()=> 'shore-detail-final-'+quality;
  const camera=stage.camera=new T.OrthographicCamera(-8,8,8,-8,.1,200);camera.position.set(0,20,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld();if(stage.composer)stage.composer.passes[0].camera=camera;
  stage.update(11.5,new T.Vector3(),30,24);GU.uCamP.value.copy(camera.position);
  const rt=new T.WebGLRenderTarget(128,128,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false}),data=new Float32Array(128*128*4);
  function sample(centre,span=16){const size=quality==='high'?512:384;sea.u.uCoastRect.value.set(-size/2,centre-size/2,size,quality==='low'?4:2);camera.left=-span/2;camera.right=span/2;camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();raw.value=1;foamOn.value=1;r.setRenderTarget(rt);r.clear();r.render(stage.scene,camera);r.readRenderTargetPixels(rt,0,0,128,128,data);let sum=0,sum2=0,normal=0,bright=0,finite=true;for(let i=0;i<data.length;i+=4){const f=data[i+2];sum+=f;sum2+=f*f;normal+=data[i]**2+data[i+1]**2;if(f>.1)bright++;finite&&=Number.isFinite(data[i]+data[i+1]+f);}const mean=sum/16384;return {centre,span,foamMean:mean,foamStd:Math.sqrt(Math.max(0,sum2/16384-mean*mean)),normalRms:Math.sqrt(normal/16384),coverage:bright/16384,finite};}
  function display(){raw.value=0;r.setRenderTarget(null);const gl=r.getContext(),size=r.getDrawingBufferSize(new T.Vector2()),a=new Uint8Array(size.x*size.y*4),b=new Uint8Array(a.length);foamOn.value=1;stage.render();gl.readPixels(0,0,size.x,size.y,gl.RGBA,gl.UNSIGNED_BYTE,a);foamOn.value=0;stage.render();gl.readPixels(0,0,size.x,size.y,gl.RGBA,gl.UNSIGNED_BYTE,b);foamOn.value=1;let energy=0,changed=0;for(let i=0;i<a.length;i+=4){let d=0;for(let k=0;k<3;k++)d+=(a[i+k]-b[i+k])**2;energy+=d;if(d>9)changed++;}return {contrastRms:Math.sqrt(energy/(size.x*size.y*3))/255,changed:changed/(size.x*size.y),pixels:[size.x,size.y],hdr:!!stage.composer};}
  const approach=[];for(const distance of [400,248,232,216,200,168,144,128,16,0]){const row=sample(distance);if(distance===400||distance===0)row.display=display();approach.push(row);}
  const footprints=[128,32,8,2].map(span=>sample(0,span));
  // Local breaking foam is additional detail, and all water still vanishes on a dry patch.
  const local=tex(()=>[.6,0,0,0]);sea.u.uCoastFoam.value=local;const additive=sample(0);
  for(let i=0;i<4;i++)d[i*2]=T.DataUtils.toHalfFloat(-1);sea.setDepth({id:'depth',x0:-10000,z0:-10000,size:20000,n:2,px:d});raw.value=0;r.setRenderTarget(rt);r.setClearColor(0,0);const sky=stage.sky.visible;stage.sky.visible=false;r.clear();r.render(stage.scene,camera);r.readRenderTargetPixels(rt,0,0,128,128,data);stage.sky.visible=sky;const dryMax=Math.max(...data.filter((v,i)=>i%4===3));
  // At a curved dry bank a radial triangle can interpolate several cm
  // ABOVE the sampled bed even though there is no water there. The same
  // surface must be visible when an actual bore brings a shallow column.
  function bank(column){
    sea.u.uCoast.value=tex(()=>[1.035,0,0,column]);
    stage.sky.visible=false;r.clear();r.render(stage.scene,camera);
    r.readRenderTargetPixels(rt,0,0,128,128,data);stage.sky.visible=sky;
    return Math.max(...data.filter((v,i)=>i%4===3));
  }
  const dryOvershoot=bank(0),wetFront=bank(.035);
  // Measure the actual noise shader over many cells: minification must preserve mean foam coverage.
  const maskPx={value:0},maskMaterial=new T.ShaderMaterial({uniforms:{maskPx},vertexShader:'void main(){gl_Position=vec4(position.xy,0,1);}',fragmentShader:WATER_GLSL+'uniform float maskPx;void main(){float f=waterFoam(gl_FragCoord.xy*vec2(.371,.413)+.2,maskPx);gl_FragColor=vec4(f,0,0,1);}',depthTest:false,depthWrite:false});
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),maskMaterial),maskScene=new T.Scene();maskScene.add(quad);
  const filterMeans=[0,1.2].map(px=>{maskPx.value=px;r.setRenderTarget(rt);r.render(maskScene,new T.Camera());r.readRenderTargetPixels(rt,0,0,128,128,data);let sum=0;for(let i=0;i<data.length;i+=4)sum+=data[i];return sum/16384;});quad.geometry.dispose();maskMaterial.dispose();
  // Isolate the terrain below the transparent water. A horizontal strip
  // of dark wet paint used to disappear between 1 and 2 metres of depth.
  const sand=shoreFoam(new T.MeshBasicMaterial(),0,null,sea.u);
  const bed=new T.Mesh(new T.PlaneGeometry(4,4).rotateX(-Math.PI/2),sand);
  const shelfScene=new T.Scene();shelfScene.add(bed);
  sea.u.uCoastOn.value=0;
  const rgb=new Float32Array(4);
  function bedColour(depth){
    bed.position.y=-depth;r.setRenderTarget(rt);r.clear();r.render(shelfScene,camera);
    r.readRenderTargetPixels(rt,64,64,1,1,rgb);
    return Array.from(rgb.slice(0,3));
  }
  const shallow=bedColour(1),deeper=bedColour(2);
  if(!(shallow[1]>.8 && shallow[2]>shallow[0] &&
       shallow.every((v,k)=>Math.abs(v-deeper[k])<.10)))
    throw Error('Discontinuous shelf colour: '+JSON.stringify({shallow,deeper}));
  sand.dispose();bed.geometry.dispose();
  const result={quality,shallow,deeper,approach,footprints,additive,dryMax,dryOvershoot,wetFront,filterMeans,foamRetention:approach.at(-1).foamMean/approach[0].foamMean,displayRetention:approach.at(-1).display.contrastRms/approach[0].display.contrastRms};
  sea.dispose();resources.forEach(t=>t.dispose());rt.dispose();stage.composer?.passes.forEach(p=>p.dispose?.());stage.composer?.dispose();stage.envRT?.dispose();stage.pmrem.dispose();r.dispose();r.forceContextLoss();document.querySelector('canvas').remove();document.body.appendChild(document.createElement('canvas'));return result;
 },quality));
 console.log(JSON.stringify(results,null,2));console.log('ERRORS',JSON.stringify(errors));
 if(errors.length||results.some(s=>!s.approach.every(x=>x.finite)||!s.filterMeans.every(Number.isFinite)))process.exitCode=1;
 if(!process.argv.includes('--measure'))for(const s of results){if(s.foamRetention<.95||s.foamRetention>1.05||s.displayRetention<.9||s.approach.at(-1).normalRms<.05||s.approach.at(-1).display.contrastRms<.02||s.footprints.at(-1).foamStd<.04||s.footprints[0].foamStd>.005||s.footprints.at(-1).foamStd<s.footprints[0].foamStd*1.5||s.additive.foamMean<s.approach.at(-1).foamMean||s.dryMax>.001||s.dryOvershoot>.001||!(s.wetFront>.04)||Math.abs(s.filterMeans[1]/s.filterMeans[0]-1)>.1)process.exitCode=1;}
 const high=results[2],low=results[0],medium=results[1];
 if(!process.argv.includes('--measure')&&(high.approach.at(-1).foamStd<low.approach.at(-1).foamStd*.98||high.approach.at(-1).foamStd<medium.approach.at(-1).foamStd*.98||high.approach.at(-1).display.contrastRms<medium.approach.at(-1).display.contrastRms*.8))process.exitCode=1;
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
