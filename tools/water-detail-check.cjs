// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Real material/GPU regression: a fixed water patch must keep sub-grid ripples as the camera-local coast window arrives.
// node tools/water-detail-check.cjs <base-url> [--mobile]. Mobile is layout emulation on the host GPU, not phone hardware.
const fs = require('node:fs'), path = require('node:path');
const {launch, gpuInfo} = require('./lib/browser.cjs');
(async () => {
  const browser = await launch();
  try {
    const mobile = process.argv.includes('--mobile');
    const page = await browser.newPage(mobile ? require('playwright-core').devices['iPhone 13'] : {viewport:{width:960,height:600}});
    let base = process.argv[2] || 'http://127.0.0.1:8570';
    if(base.endsWith('/')) base=base.slice(0,-1);
    const html = fs.readFileSync(path.join(__dirname, '../client/index.html'), 'utf8');
    const map = '<script type="importmap">' + html.split('<script type="importmap">')[1].split('</script>')[0] + '</script>';
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route(base + '/water-detail-check', route => route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1">' + map + '<canvas></canvas>'}));
    await page.goto(base + '/water-detail-check');
    console.log('GPU', await gpuInfo(page));
    const result = await page.evaluate(async () => {
      const T = await import('three'), {Ocean} = await import('/js/render/water.js');
      const renderer = new T.WebGLRenderer({canvas:document.querySelector('canvas')});
      renderer.debug.checkShaderErrors = true;
      const resources = [];
      function texture(fn, n=128, mip=false) {
        const data = new Uint16Array(n*n*4);
        for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
          const pixel=fn((i+.5)/n,(j+.5)/n);
          for(let k=0;k<4;k++) data[(j*n+i)*4+k]=T.DataUtils.toHalfFloat(pixel[k]||0);
        }
        const t = new T.DataTexture(data,n,n,T.RGBAFormat,T.HalfFloatType);
        t.minFilter=mip?T.LinearMipmapLinearFilter:T.LinearFilter; t.magFilter=T.LinearFilter;
        t.wrapS=t.wrapT=mip?T.RepeatWrapping:T.ClampToEdgeWrapping;
        t.generateMipmaps=mip; t.needsUpdate=true; resources.push(t); return t;
      }
      const zero=texture(()=>[0,0,0,0],128,true);
      // Eight one-metre ripples in an 8m cascade: below the 2m simulation cell, but clearly visible up close.
      const ripple=texture((x,z)=>[.08*Math.sin(x*Math.PI*16),.08*Math.cos(z*Math.PI*16),0,0],128,true);
      const longNormal=texture(()=>[.1,0,0,0],128,true);
      const u={uOcL:{value:new T.Vector3(512,64,8)},uOcN:{value:128},uOcAmp:{value:1}};
      for(let i=0;i<3;i++){u['uOcD'+i]={value:zero};u['uOcN'+i]={value:i===2?ripple:zero};}
      const sea=new Ocean(0,null,{value:1},{n:128,uniforms:u,dispose(){}},{renderer:null,quality:'high'});
      const depth=new Uint16Array(8);for(let i=0;i<4;i++)depth[i*2]=T.DataUtils.toHalfFloat(2);
      sea.setDepth({id:'depth',x0:-10000,z0:-10000,size:20000,n:2,px:depth});
      sea.u.uCoast.value=zero;sea.u.uCoastOn.value=1;
      const mat=sea.material,original=mat.onBeforeCompile;
      mat.transparent=false;mat.blending=T.NoBlending;
      mat.onBeforeCompile=(shader,r)=>{
        original.call(mat,shader,r);
        // Read the ACTUAL production fragment's slope, after all coast/spectral blending, without lighting/exposure.
        const end=shader.fragmentShader.lastIndexOf('}');
        shader.fragmentShader=shader.fragmentShader.slice(0,end)+'gl_FragColor=vec4(slope,cw,1.0);'+shader.fragmentShader.slice(end);
      };
      mat.customProgramCacheKey=()=> 'water-detail-readback';
      const geo=new T.PlaneGeometry(2000,2000,2,2);geo.rotateX(-Math.PI/2);
      const mesh=new T.Mesh(geo,mat),scene=new T.Scene();scene.add(mesh);
      const camera=new T.OrthographicCamera(-4,4,4,-4,.01,100);camera.position.set(0,20,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);
      const rt=new T.WebGLRenderTarget(128,128,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false});
      const buffer=new Float32Array(128*128*4);
      function sample(centre,span=8,windowSize=512) {
        sea.u.uCoastRect.value.set(-windowSize/2,centre-windowSize/2,windowSize,2);
        camera.left=-span/2;camera.right=span/2;camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();
        renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,camera);renderer.readRenderTargetPixels(rt,0,0,128,128,buffer);
        let energy=0,weight=0,meanX=0,finite=true;
        for(let i=0;i<buffer.length;i+=4){energy+=buffer[i]**2+buffer[i+1]**2;meanX+=buffer[i];weight+=buffer[i+2];if(!Number.isFinite(buffer[i]+buffer[i+1]+buffer[i+2]))finite=false;}
        return {centre,span,rms:Math.sqrt(energy/16384),meanX:meanX/16384,coastWeight:weight/16384,finite};
      }
      const approach=[320,248,232,216,200,128,16,0].map(distance=>sample(distance));
      const footprints=[256,64,16,8,2].map(span=>sample(0,span,8192));
      // A long component replaced by an equally sloped simulated surface must not be doubled.
      u.uOcN2.value=zero;u.uOcN0.value=longNormal;
      const ramp=texture(x=>[(x-.5)*512*.03,0,0,0]);sea.u.uCoast.value=ramp;
      const resolved=sample(0);
      const result={mobile:matchMedia('(pointer: coarse)').matches,approach,footprints,resolved,retention:approach.at(-1).rms/approach[0].rms};
      geo.dispose();rt.dispose();sea.dispose();resources.forEach(t=>t.dispose());renderer.dispose();return result;
    });
    console.log(JSON.stringify(result,null,2));console.log('ERRORS',JSON.stringify(errors));
    const all=[...result.approach,...result.footprints,result.resolved];
    if(errors.length || !all.every(x=>x.finite) || result.retention<.9 || result.retention>1.1 || Math.abs(result.resolved.meanX-.03)>.005 || result.footprints.at(-1).rms<.05 || result.footprints[0].rms>.005) process.exitCode=1;
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
