// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Production coastal-foam GPU regression: drift, decay, reset and dry-cell rejection.
const fs=require('node:fs'),path=require('node:path'),{launch}=require('./lib/browser.cjs');
(async()=>{const browser=await launch();try{
 const page=await browser.newPage(),base=process.argv[2]||'http://127.0.0.1:8570',html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8');
 const map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>',errors=[];
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});page.on('pageerror',e=>errors.push(e.message));
 await page.route(base+'/foam-check',r=>r.fulfill({contentType:'text/html',body:map+'<canvas></canvas>'}));await page.goto(base+'/foam-check');
 const result=await page.evaluate(async()=>{
  const T=await import('three'),{Ocean}=await import('/js/render/water.js'),r=new T.WebGLRenderer({canvas:document.querySelector('canvas')}),sea=new Ocean(0,null,{value:1},null,{renderer:r,quality:'low'}),c=sea.coast;
  const n=c.foamN,size=32,resources=[];
  function texture(fn){const data=new Float32Array(n*n*4);for(let j=0;j<n;j++)for(let i=0;i<n;i++)data.set(fn(-16+(i+.5)*size/n,-16+(j+.5)*size/n),4*(j*n+i));const t=new T.DataTexture(data,n,n,T.RGBAFormat,T.FloatType);t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;resources.push(t);return t;}
  const state=texture(()=>[0,2,0,0]),history=texture((x,z)=>[.5*Math.exp(-((x+3)**2+z*z)/2),0,0,1]);
  const depth=new Uint16Array(8);for(let i=0;i<4;i++)depth[i*2]=T.DataUtils.toHalfFloat(1);sea.setDepth({id:'depth',x0:-100,z0:-100,size:200,n:2,px:depth});
  c.rect.set(-16,-16,size,size/n);c.foamRect.copy(c.rect);c.uniforms.uCoast.value=state;c.uniforms.uCoastOn.value=1;
  const u=c.foamMaterial.uniforms;u.uFoamPrev.value=history;u.uFoamDt.value=.5;u.uFoamReset.value=0;
  const readRT=new T.WebGLRenderTarget(n,n,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false}),readMat=new T.ShaderMaterial({uniforms:{map:{value:history},N:{value:n}},vertexShader:'void main(){gl_Position=vec4(position.xy,0,1);}',fragmentShader:'uniform sampler2D map;uniform float N;void main(){gl_FragColor=texture2D(map,gl_FragCoord.xy/N);}',depthTest:false});
  const buffer=new Float32Array(n*n*4);
  function measure(tex,channel=0){readMat.uniforms.map.value=tex;c.pass(readMat,readRT);r.readRenderTargetPixels(readRT,0,0,n,n,buffer);let mass=0,xsum=0,peak=0;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const f=buffer[(j*n+i)*4+channel];mass+=f;xsum+=f*(-16+(i+.5)*size/n);peak=Math.max(peak,f);}return {mass,x:mass?xsum/mass:0,peak};}
  const before=measure(history);c.pass(c.foamMaterial,c.foamStates[1]);const after=measure(c.foamStates[1].texture);
  u.uFoamReset.value=1;c.pass(c.foamMaterial,c.foamStates[1]);const reset=measure(c.foamStates[1].texture);
  u.uFoamReset.value=0;for(let i=0;i<4;i++)depth[i*2]=T.DataUtils.toHalfFloat(-1);sea.setDepth({id:'depth',x0:-100,z0:-100,size:200,n:2,px:depth});c.pass(c.foamMaterial,c.foamStates[1]);const dry=measure(c.foamStates[1].texture);
  for(let i=0;i<4;i++)depth[i*2]=T.DataUtils.toHalfFloat(1);sea.setDepth({id:'depth',x0:-100,z0:-100,size:200,n:2,px:depth});c.uniforms.uCoast.value=texture((x,z)=>[x*.15,4,0,0]);u.uFoamReset.value=1;c.pass(c.foamMaterial,c.foamStates[1]);const breaking=measure(c.foamStates[1].texture);
  const suspended=measure(c.foamStates[1].texture,1),roller=measure(c.foamStates[1].texture,3);
  // An undisturbed shallow film wets the sand but is neither a breaking
  // wave nor a source of suspended fines. After draining, only moisture stays.
  c.uniforms.uCoast.value=texture(()=>[-.9,0,0,.1]);
  c.pass(c.foamMaterial,c.foamStates[0]);
  const calm=measure(c.foamStates[0].texture),settled=measure(c.foamStates[0].texture,1);
  u.uFoamPrev.value=c.foamStates[0].texture;u.uFoamReset.value=0;
  c.uniforms.uCoast.value=texture(()=>[-1,0,0,0]);c.pass(c.foamMaterial,c.foamStates[1]);
  const moisture=measure(c.foamStates[1].texture,2);
  const result={before,after,travel:after.x-before.x,retention:after.mass/before.mass,reset,dry,breaking,suspended,roller,calm,settled,moisture};resources.forEach(x=>x.dispose());readMat.dispose();readRT.dispose();sea.dispose();r.dispose();return result;
 });console.log(JSON.stringify(result,null,2));console.log('ERRORS',JSON.stringify(errors));
 if(errors.length||Math.abs(result.travel-1)>.04||Math.abs(result.retention-Math.exp(-.5/4))>.01||result.reset.peak>.001||result.dry.peak>.001||result.breaking.peak<.01||
    !(result.roller.peak>.2&&result.suspended.peak>.1&&result.calm.peak===0&&result.settled.peak===0)||
    Math.abs(result.moisture.peak-Math.exp(-.5/10))>.002)process.exitCode=1;
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
