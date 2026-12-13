// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Sandbox-on WebGL smoke/capture: node tools/water-check.cjs <base-url> <output-dir> [--mobile] [--analytic]
// --mobile emulates phone layout/touch/DPR on the host GPU, NOT a phone GPU. --analytic tests the water fallback.
// Uses synthetic geometry and the real materials; never signs in or writes world state.
const fs = require('node:fs'), path = require('node:path');
const {launch, gpuInfo} = require('./lib/browser.cjs');
let base = process.argv[2] || 'http://127.0.0.1:8570';
if (base.endsWith('/')) base = base.slice(0,-1);
const out = process.argv[3];
const mobile=process.argv.includes('--mobile'),forceAnalytic=process.argv.includes('--analytic');
if (!out) throw new Error('Provide an output directory outside the source tree');
fs.mkdirSync(out, {recursive:true});
(async () => {
 const browser = await launch();
 try {
  const page = await browser.newPage(mobile?require('playwright-core').devices['iPhone 13']:{viewport:{width:1200,height:760}});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8'), map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
  await page.route(base+'/water-check',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'+map+'<style>html,body{margin:0;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><body><canvas></canvas>'}));
  await page.goto(base+'/water-check'); console.log('GPU',await gpuInfo(page));
  for(const quality of (process.argv.includes('--quick')?['high']:['low','medium','high'])) {
   console.log(await page.evaluate(async ({quality,forceAnalytic})=>{
    const THREE=await import('three'),{Stage,GU}=await import('/js/render/scene.js'),{Ocean,shoreFoam,underwater,waveHeight}=await import('/js/render/water.js'),{createOceanWaves}=await import('/js/render/ocean-fft.js');
    if(window.W){ W.sea.dispose(); W.inlandField?.dispose(); W.stage.renderer.dispose(); document.querySelector('canvas').remove(); document.body.appendChild(document.createElement('canvas')); }
    const stage=new Stage(document.querySelector('canvas'),quality),s=stage.scene,r=stage.renderer,c=stage.camera;
    r.debug.checkShaderErrors=true; // phones normally skip the driver log; tests must not
    const simRenderer=forceAnalytic?{extensions:{has:()=>false}}:r;
    const surf={value:1},waves=createOceanWaves(simRenderer,quality==='low'?null:{n:quality==='high'?128:64,sizes:quality==='high'?[503,67,11.3]:[420,90,19]});
    const sea=new Ocean(0,null,surf,waves,{renderer:simRenderer,quality});s.add(sea.mesh);
    const depth=(x,z)=>z*.035+Math.sin(x*.023)*.15+Math.sin(x*.067)*.06;
    for(const [id,n,size] of [['depth',257,2048],['depthN',257,512],['depthF',449,12000]]) {
     const px=new Uint16Array(n*n*2);for(let j=0;j<n;j++)for(let i=0;i<n;i++)px[(j*n+i)*2]=THREE.DataUtils.toHalfFloat(depth(-size/2+i*size/(n-1),-size/2+j*size/(n-1)));
     sea.setDepth({id,x0:-size/2,z0:-size/2,size,n,px});
    }
    const geo=new THREE.PlaneGeometry(2400,2400,200,200);geo.rotateX(-Math.PI/2);const p=geo.attributes.position;
    for(let i=0;i<p.count;i++)p.setY(i,-depth(p.getX(i),p.getZ(i)));geo.computeVertexNormals();
    let mat=new THREE.MeshStandardMaterial({color:0xc4b597,roughness:.96});mat=shoreFoam(mat,0,surf,sea.u);mat=underwater(mat,0);const ground=new THREE.Mesh(geo,mat);ground.receiveShadow=true;s.add(ground);
    // Submerged coloured stones make clarity and opacity regressions visible.
    for(let i=0;i<16;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(.65,12,8),new THREE.MeshStandardMaterial({color:[0x63584a,0x927e60,0x667e68,0xafa48a][i%4]}));m.position.set((i%4-1.5)*3,-.5,17+Math.floor(i/4)*4);s.add(m)}
    const {inlandWater}=await import('/js/render/inland-water.js'),{InlandWaves}=await import('/js/render/inland-waves.js');
    const inlandField=new InlandWaves(simRenderer,quality);
    const inland=[];
    for(const kind of ['lake','river']){
      const geo=new THREE.PlaneGeometry(70,100,48,48);geo.rotateX(-Math.PI/2);const p=geo.attributes.position;
      const bed=new Float32Array(p.count),river=new Float32Array(p.count*3),flow=new Float32Array(p.count*3);
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),z=p.getZ(i);bed[i]=kind==='lake'?Math.hypot(x,z)*.085-2:Math.abs(x)*.18-1.4;
        river.set([x/8,16,.15],i*3);flow.set([0,1,z/1.1],i*3);geo.attributes.uv.setXY(i,(x+8)/6,z/6);
      }
      geo.setAttribute('aRock',new THREE.BufferAttribute(new Float32Array(p.count*4),4));geo.setAttribute('aBed',new THREE.BufferAttribute(bed,1));geo.setAttribute('aRiver',new THREE.BufferAttribute(river,3));geo.setAttribute('aFlow',new THREE.BufferAttribute(flow,3));
      const floorGeo=geo.clone();for(let i=0;i<p.count;i++)floorGeo.attributes.position.setY(i,bed[i]);floorGeo.computeVertexNormals();
      const group=new THREE.Group();group.add(new THREE.Mesh(floorGeo,new THREE.MeshStandardMaterial({color:0xa99a7c,roughness:.95})));
      const water=new THREE.Mesh(geo,inlandWater(kind,inlandField));water.renderOrder=1;group.add(water);group.visible=false;inland.push(group);s.add(group);
    }
    const oceanObjects=s.children.filter(m=>m.isMesh && m!==stage.sky);
    window.selectKind=name=>{const idx=name==='lake'?0:name==='river'?1:-1;for(const m of oceanObjects)m.visible=idx<0;for(let i=0;i<inland.length;i++)inland[i].visible=i===idx;stage.under=name==='underwater'?{kind:'sea',depth:2,level:0}:null;};
    window.W={THREE,stage,sea,surf,GU,depth,inlandField};
    window.frame=(t,storm=0)=>{const wind=3+storm*14;GU.uWind.value.set(wind,0,wind*.15,wind);surf.value=Math.min(2,Math.max(.35,waveHeight({wind:{speed:wind},storm})/.55));stage.update(storm?14:11,new THREE.Vector3(0,0,45),150,t);GU.uCamP.value.copy(c.position);inlandField.update({wind:{speed:wind,dir:.15},storm},t);sea.update(c.position,{wind:{speed:wind,dir:.15},storm});stage.render();};
    window.view=(p,target)=>{c.position.set(...p);c.lookAt(new THREE.Vector3(...target));c.updateMatrixWorld();};
    return {quality,viewport:[innerWidth,innerHeight],coarsePointer:matchMedia('(pointer: coarse)').matches,dpr:devicePixelRatio,pixelRatio:r.getPixelRatio(),ocean:waves?'spectral':'analytic',inland:inlandField.waves?'spectral':'analytic',coast:!!sea.coast,vertices:sea.mesh.geometry.attributes.position.count,triangles:sea.mesh.geometry.index.count/3};
   },{quality,forceAnalytic}));
   for(const [name,pos,target,storm] of [['shore',[48,9,-20],[0,0,62],0],['shore-far',[30,25,-300],[0,0,20],0],['shore-mid',[8,6,-65],[0,0,12],0],['shore-close',[2,1.7,-4],[0,0,8],0],['clear',[7,14,22],[0,-1,25],0],['storm',[30,8,110],[0,0,210],1],['aerial',[120,140,-100],[0,0,100],0],['lake',[16,14,27],[0,0,0],0],['river',[14,8,24],[0,0,0],0],['lake-close',[3,1.7,6],[0,0,10],0],['river-close',[3,1.7,6],[0,0,10],0],['underwater',[0,-1.5,70],[0,2,95],0]]) {
    await page.evaluate(({pos,target,storm,name})=>{selectKind(name.split('-')[0]);view(pos,target);for(let i=0;i<100;i++)frame(20+i/30,storm);}, {pos,target,storm,name});
    await page.screenshot({path:path.join(out,quality+'-'+name+'.png')});
    const stats=await page.evaluate(storm=>{const r=W.stage.renderer,gl=r.getContext(),px=new Uint8Array(4),runs=[];for(let k=0;k<4;k++){gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);let start=performance.now();for(let i=0;i<45;i++)frame(24+(i+k*45)/60,storm);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);runs.push((performance.now()-start)/45)}const types=[gl.SAMPLER_2D,gl.SAMPLER_CUBE,gl.SAMPLER_3D,gl.SAMPLER_2D_ARRAY,gl.SAMPLER_2D_SHADOW];let samplerNames=[];const samplers=Math.max(...r.info.programs.map(p=>{let count=0,names=[];for(let i=0;i<gl.getProgramParameter(p.program,gl.ACTIVE_UNIFORMS);i++){const u=gl.getActiveUniform(p.program,i);if(types.includes(u.type)){count+=u.size;names.push(u.name+':'+u.size);}}if(names.length>samplerNames.length)samplerNames=names;return count;}));return{ms:runs,calls:r.info.render.calls,triangles:r.info.render.triangles,programs:r.info.programs.length,samplers,samplerNames}},storm);
    console.log(quality,name,JSON.stringify(stats));
    if(stats.samplers>16)errors.push(quality+' '+name+' exceeds the conservative mobile texture-unit budget: '+stats.samplers);
    if(process.argv.includes('--quick'))break;
   }
  }
  console.log('ERRORS',JSON.stringify(errors));if(errors.length)process.exitCode=1;
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
