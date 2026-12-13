// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Real-GPU integration: a splash deforms all three production materials and the actual craft sampler agrees.
// node tools/water-interaction-check.cjs <base-url>
const fs=require('node:fs'),path=require('node:path'),{launch}=require('./lib/browser.cjs');
(async()=>{const browser=await launch();try{
  const page=await browser.newPage(require('playwright-core').devices['iPhone 13']);
  const base=process.argv[2]||'http://127.0.0.1:8570',html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8');
  const map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>',errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.route(base+'/interaction-check',route=>route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1">'+map+'<canvas></canvas>'}));
  await page.goto(base+'/interaction-check');
  const result=await page.evaluate(async()=>{
    const T=await import('three'),{Ocean}=await import('/js/render/water.js'),{inlandWater}=await import('/js/render/inland-water.js');
    const {WaterDisturbances,waterImpulse,RIPPLE_U,waterDisturbanceAt}=await import('/js/render/water-disturbances.js');
    const probe=await import('/js/render/sea-probe.js'),{GU}=await import('/js/render/scene.js');
    const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas')});renderer.debug.checkShaderErrors=true;
    const camera=new T.OrthographicCamera(-8,8,8,-8,.01,100);camera.position.set(0,20,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
    const dynamics=new WaterDisturbances({quality:'high',levelAt:()=>0});dynamics.update(camera,0);
    waterImpulse(0,0,0,{radius:1.2,velocity:2});for(let i=1;i<=30;i++)dynamics.update(camera,i/60);
    const sea=new Ocean(0,null,{value:1},null,{renderer:null,quality:'high'});sea.u.uWaveH.value=0;
    const depth=new Uint16Array(8);for(let i=0;i<4;i++)depth[i*2]=T.DataUtils.toHalfFloat(5);
    sea.setDepth({id:'depth',x0:-100,z0:-100,size:200,n:2,px:depth});
    const field={uniforms:{uTime:GU.uTime,uWind:GU.uWind,uWaveH:{value:0},uWaveLength:{value:18}}};
    const fake={terrain:{sea,inlandWaves:field,heightAt:()=>-5,ground:{water:()=>({level:0,kind:'lake'})}},stage:{camera}};
    probe.init(fake);
    const rt=new T.WebGLRenderTarget(128,128,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false});
    const row=new Float32Array(128*4),results=[];
    const points=Array.from({length:128},(_,i)=>({x:-8+(i+.5)/8,z:-.0625}));
    for(const kind of ['sea','lake','river']){
      const material=kind==='sea'?sea.material:inlandWater(kind,field),original=material.onBeforeCompile;
      material.transparent=false;material.blending=T.NoBlending;
      material.onBeforeCompile=(shader,r)=>{original.call(material,shader,r);const end=shader.fragmentShader.lastIndexOf('}');shader.fragmentShader=shader.fragmentShader.slice(0,end)+'gl_FragColor=vec4('+(kind==='sea'?'vOcH':'vLap')+',0,0,1);'+shader.fragmentShader.slice(end);};
      material.customProgramCacheKey=()=>kind+'-interaction-readback';
      const geo=new T.PlaneGeometry(16,16,256,256);geo.rotateX(-Math.PI/2);const n=geo.attributes.position.count;
      geo.setAttribute('aBed',new T.BufferAttribute(new Float32Array(n).fill(-5),1));
      const river=new Float32Array(n*3),flow=new Float32Array(n*3);
      for(let i=0;i<n;i++){river.set([geo.attributes.position.getX(i)/8,16,0],i*3);flow.set([0,1,0],i*3);}
      geo.setAttribute('aRiver',new T.BufferAttribute(river,3));geo.setAttribute('aFlow',new T.BufferAttribute(flow,3));geo.setAttribute('aRock',new T.BufferAttribute(new Float32Array(n*4),4));
      const scene=new T.Scene();scene.add(new T.Mesh(geo,material));renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,camera);renderer.readRenderTargetPixels(rt,0,64,128,1,row);
      const cpu=probe.heights(kind,points,0,kind!=='sea');let peak=0,error=0;
      for(let i=0;i<128;i++){peak=Math.max(peak,Math.abs(row[i*4]));error=Math.max(error,Math.abs(cpu[i]-row[i*4]));}
      results.push({kind,peak,maxHeightError:error});geo.dispose();if(kind!=='sea')material.dispose();
    }
    const isolated=waterDisturbanceAt(0,0,20),dry=waterDisturbanceAt(0,0,0,0);
    dynamics.field.clear();dynamics.update(camera,1);const idle=RIPPLE_U.uRippleOn.value;
    const budget={grid:dynamics.field.n,bytes:dynamics.data.byteLength,maxSubsteps:8};
    dynamics.dispose();sea.dispose();rt.dispose();renderer.dispose();return {results,isolated,dry,idle,budget};
  });
  console.log(JSON.stringify(result,null,2));console.log('ERRORS',JSON.stringify(errors));
  if(errors.length||result.results.some(x=>x.peak<.005||!Number.isFinite(x.maxHeightError)||x.maxHeightError>.002)||result.isolated!==0||result.dry!==0||result.idle!==0)process.exitCode=1;
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
