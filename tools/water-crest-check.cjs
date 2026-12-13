// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Actual ocean material: measure rendered height distribution and visible crest-foam coverage, not a stand-in sine.
// node tools/water-crest-check.cjs <base-url> [--measure]
const fs=require('node:fs'),path=require('node:path'),{launch}=require('./lib/browser.cjs');
(async()=>{const browser=await launch();try{
 const base=process.argv[2]||'http://127.0.0.1:8570',page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8'),map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
 await page.route(base+'/water-crest-check',r=>r.fulfill({contentType:'text/html',body:map+'<canvas></canvas>'}));await page.goto(base+'/water-crest-check');
 const result=await page.evaluate(async analytic=>{
  const T=await import('three'),{GU}=await import('/js/render/scene.js'),{Ocean,waveHeight}=await import('/js/render/water.js'),{OceanWaves}=await import('/js/render/ocean-fft.js');
  const r=new T.WebGLRenderer({canvas:document.querySelector('canvas')}),rt=new T.WebGLRenderTarget(384,384,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false});
  const camera=new T.OrthographicCamera(-96,96,96,-96,.1,300);camera.position.set(0,100,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
  const out=[],buffer=new Float32Array(384*384*4);
  for(const [label,wind,storm]of [['ordinary',3,0],['breezy',8,0],['storm',17,1]]){
    const waves=analytic?null:new OceanWaves(r,{n:128,sizes:[503,67,11.3]}),sea=new Ocean(0,null,{value:1},waves,{renderer:null,quality:'high'}),scene=new T.Scene();scene.add(sea.mesh);
    const depth=new Uint16Array(8);for(let i=0;i<4;i++)depth[i*2]=T.DataUtils.toHalfFloat(50);for(const id of ['depth','depthN','depthF'])sea.setDepth({id,x0:-1000,z0:-1000,size:2000,n:2,px:depth});
    GU.uWind.value.set(wind,0,wind*.15,wind);GU.uTime.value=0;sea.u.uWaveH.value=waveHeight({wind:{speed:wind},storm});sea.update(camera.position,{wind:{speed:wind,dir:.15},storm});
    const original=sea.material.onBeforeCompile;sea.material.transparent=false;sea.material.blending=T.NoBlending;
    sea.material.onBeforeCompile=(shader,renderer)=>{original.call(sea.material,shader,renderer);const end=shader.fragmentShader.lastIndexOf('}');shader.fragmentShader=shader.fragmentShader.slice(0,end)+'gl_FragColor=vec4(vOcH,wFoam,0,1);'+shader.fragmentShader.slice(end);};
    sea.material.customProgramCacheKey=()=> 'main-wave-crest-readback';
    for(let i=0;i<120;i++){GU.uTime.value=30+i/30;if(waves)waves.update(GU.uTime.value,1/30);else sea.update(camera.position,{wind:{speed:wind,dir:.15},storm});}
    r.setRenderTarget(rt);r.clear();r.render(scene,camera);r.readRenderTargetPixels(rt,0,0,384,384,buffer);
    let sum=0,sumSq=0,min=Infinity,max=-Infinity,foam=0,bright=0,crest=0,crossings=0,total=384*384;
    for(let i=0;i<buffer.length;i+=4){const h=buffer[i],f=buffer[i+1];sum+=h;sumSq+=h*h;min=Math.min(min,h);max=Math.max(max,h);foam+=f;if(f>.2){bright++;if(h>0)crest++;}}
    const mean=sum/total,rms=Math.sqrt(Math.max(0,sumSq/total-mean*mean));
    for(let y=1;y<384;y++){const i=(y*384+192)*4,p=((y-1)*384+192)*4;if(buffer[p]<mean&&buffer[i]>=mean)crossings++;}
    out.push({label,mean,rms,Hs:rms*4,min,max,foamMean:foam/total,whiteCoverage:bright/total,whiteOnPositiveCrests:bright?crest/bright:0,transectCrests:crossings});sea.dispose();
  }
  rt.dispose();r.dispose();return out;
 },process.argv.includes('--analytic'));console.log(JSON.stringify(result,null,2));console.log('ERRORS',JSON.stringify(errors));
 if(errors.length||!result.every(s=>Number.isFinite(s.Hs+s.foamMean)))process.exitCode=1;
 if(!process.argv.includes('--measure')){
  const [ordinary,breezy,storm]=result;
  if(ordinary.Hs<1.2||ordinary.Hs>2.3||ordinary.whiteCoverage<.002||ordinary.whiteCoverage>.18||ordinary.whiteOnPositiveCrests<.65||breezy.whiteCoverage<ordinary.whiteCoverage||storm.Hs<ordinary.Hs*1.5||storm.whiteCoverage>.55)process.exitCode=1;
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
