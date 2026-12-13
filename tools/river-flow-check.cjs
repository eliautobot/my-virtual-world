// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Production ribbon/material pixel motion, not a source/sign assertion. No app boot or world writes.
// TMPDIR=/tmp node tools/river-flow-check.cjs http://127.0.0.1:8570 [--baseline] [--quick]
// --baseline serves the saved pre-fix modules, as a negative control; failure is expected.
const fs=require('node:fs'),path=require('node:path'),{launchOptions,gpuInfo}=require('./lib/browser.cjs');
(async()=>{
  // New Playwright versions inject this flag by default; keep the project's safe launch policy.
  const browser=await require('playwright-core').chromium.launch({...launchOptions(),ignoreDefaultArgs:['--enable-unsafe-swiftshader']}),base=process.argv.find(a=>a.startsWith('http'))||'http://127.0.0.1:8570';
  const baseline=process.argv.includes('--baseline'),quick=process.argv.includes('--quick');
  const out=process.env.MVW_RIVER_CHECK_OUT||'/tmp/mvw-river-flow'+(baseline?'-baseline':'');fs.mkdirSync(out,{recursive:true});
  try {
    const page=await browser.newPage({viewport:{width:640,height:640}}),errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,2400));});
    const html=fs.readFileSync(path.join(__dirname,'../client/index.html'),'utf8');
    const map='<script type="importmap">'+html.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
    await page.route(base+'/river-flow-check',r=>r.fulfill({contentType:'text/html',body:map+'<style>body{margin:0;background:#15262c}canvas{display:block}</style><canvas></canvas>'}));
    if(baseline)for(const name of ['inland-water','water-flow','river-flow-query','sea-probe'])await page.route(base+'/js/render/'+name+'.js',r=>r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(__dirname,'../../scratch/river-falls/baseline',name+'.js'),'utf8')}));
    await page.goto(base+'/river-flow-check');
    const gpu=await gpuInfo(page);
    const result=await page.evaluate(async({quick})=>{
      const T=await import('three'),{RiversLayer}=await import('/js/render/rivers.js');
      const {InlandWaves}=await import('/js/render/inland-waves.js'),{GU}=await import('/js/render/scene.js');
      const {inlandWater}=await import('/js/render/inland-water.js'),{RIVER_WAVES_GLSL}=await import('/js/render/river-waves.js');
      const probe=await import('/js/render/sea-probe.js'),{bus}=await import('/js/core/state.js'),flow=await import('/js/render/water-flow.js');
      const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:false,preserveDrawingBuffer:true});
      renderer.setSize(512,512);renderer.debug.checkShaderErrors=true;
      renderer.setClearColor(0x14252b,1);
      const camera=new T.OrthographicCamera(-30,30,30,-30,.01,150);camera.position.set(0,80,0);camera.up.set(0,0,-1);camera.lookAt(0,0,0);camera.updateMatrixWorld();
      const target=new T.WebGLRenderTarget(512,512,{type:T.FloatType,format:T.RGBAFormat,depthBuffer:false});
      const scene=new T.Scene();scene.add(new T.HemisphereLight(0xb5ddff,0x17322b,2));
      const sun=new T.DirectionalLight(0xffffff,4);sun.position.set(-14,30,-20);scene.add(sun);
      GU.uDay.value=1;const dt=.8,start=11.3,rows=[],checks=[];let capture=null;
      function points(shape,angle,rough){
        let s=0;const pts=[];
        for(let i=0;i<=18;i++){
          const a=-1.8+i*.2,x=shape==='bend'?12*Math.cos(a):(i/18-.5)*48*Math.cos(angle),z=shape==='bend'?12*Math.sin(a):(i/18-.5)*48*Math.sin(angle);
          const prev=pts.at(-1),ds=prev?Math.hypot(x-prev.x,z-prev.z):0;s+=ds;
          const grade=shape==='bend'?(i<6?.012:i<12?.08:.2):rough/3;
          pts.push({x,z,y:prev?prev.y-ds*grade:22,w:8,s});
        }return pts;
      }
      const cases=[['east-slow','line',0,0],['north','line',-Math.PI/2,.18],['west-fast','line',Math.PI,.7],['south-fast','line',Math.PI/2,1],['diagonal','line',.73,.3],['reverse-diagonal','line',3.83,.1],['bend-speed-change','bend',0,0]];
      function sampleLocation(g,travel,cross){
        const P=g.attributes.position,U=g.attributes.uv,F=g.attributes.aFlow,R=g.attributes.aRiver,N=7,count=P.count/N;
        let row=0;while(row<count-2&&F.getZ((row+1)*N)<travel)row++;
        const a=row*N,b=(row+1)*N,t=(travel-F.getZ(a))/(F.getZ(b)-F.getZ(a));
        let c=0;while(c<N-2&&U.getX(a+c+1)*6<cross)c++;
        const left=U.getX(a+c)*6,right=U.getX(a+c+1)*6,f=(cross-left)/(right-left),early=t+f<=1;
        const ids=early?[a+c,a+c+1,b+c]:[a+c+1,b+c+1,b+c],weights=early?[1-t-f,f,t]:[1-t,t+f-1,1-f];
        const v=new T.Vector3(),get=i=>new T.Vector3(P.getX(i),P.getY(i),P.getZ(i));
        let rough=0;for(let i=0;i<3;i++){v.addScaledVector(get(ids[i]),weights[i]);rough+=R.getZ(ids[i])*weights[i];}
        const du=(early?get(a+c+1).sub(get(a+c)):get(b+c+1).sub(get(b+c))).multiplyScalar(1/(right-left));
        const dtravel=(early?get(b+c).sub(get(a+c)):get(b+c+1).sub(get(a+c+1))).multiplyScalar(1/(F.getZ(b)-F.getZ(a)));
        const screen=v.clone().project(camera);return {v,du,dtravel,gain:1+rough*.8,px:(screen.x*.5+.5)*512-.5,py:(screen.y*.5+.5)*512-.5};
      }
      function readPixel(frame,p){
        const x=Math.floor(p.px),y=Math.floor(p.py),fx=p.px-x,fy=p.py-y,v=[0,0,0,0];
        if(x<0||y<0||x>=511||y>=511)return v;
        for(let j=0;j<2;j++)for(let i=0;i<2;i++){const k=((y+j)*512+x+i)*4,w=(i?fx:1-fx)*(j?fy:1-fy);for(let c=0;c<4;c++)v[c]+=frame[k+c]*w;}return v;
      }
      function signal(frame,g,travel,cross){
        const p=sampleLocation(g,travel,cross),v=readPixel(frame,p);
        return [(v[0]*p.du.x+v[1]*p.du.z)/p.gain,(v[0]*p.dtravel.x+v[1]*p.dtravel.z)/(1.5*p.gain),v[2],v[3]];
      }
      function measure(a,b,g,kind='normal'){
        function value(frame,travel,cross){
          if(kind==='shade'){
            const luma=(t,c)=>{const v=readPixel(frame,sampleLocation(g,t,c));return v[0]*.2126+v[1]*.7152+v[2]*.0722;};
            return [luma(travel+.12,cross)-luma(travel-.12,cross),luma(travel,cross+.12)-luma(travel,cross-.12)];
          }
          const v=signal(frame,g,travel,cross);return kind==='height'?[v[3]/sampleLocation(g,travel,cross).gain,0]:kind==='foam'?[v[2],0]:v;
        }
        const F=g.attributes.aFlow,lo=F.getZ(0)+3,hi=F.getZ(F.count-1)-3,samples=[];
        for(let i=0;i<65;i++)for(const cross of [0]){const travel=lo+(hi-lo)*(i+.5)/65;samples.push({travel,cross,v:value(a,travel,cross)});}
        function score(shift,side){let error=0,aa=0,bb=0,ab=0,foam=0;for(const s of samples){const v=value(b,s.travel+shift,s.cross+side);for(let c=0;c<2;c++){error+=(v[c]-s.v[c])**2;aa+=s.v[c]**2;bb+=v[c]**2;ab+=v[c]*s.v[c];}foam+=Math.abs(v[2]||0);}return{error,correlation:ab/Math.sqrt(Math.max(1e-20,aa*bb)),signalRms:Math.sqrt(aa/samples.length),foam:foam/samples.length};}
        let best={error:Infinity};
        for(let i=-30;i<=30;i++){const shift=i*.04,q=score(shift,0);if(q.error<best.error)best={...q,travelSeconds:shift,crossMetres:0};}
        const coarse=best.travelSeconds;
        for(let i=-4;i<=4;i++)for(let j=-2;j<=2;j++){const shift=coarse+j*.01,side=i*.1,q=score(shift,side);if(q.error<best.error)best={...q,travelSeconds:shift,crossMetres:side};}
        return {...best,upstreamCorrelation:score(-dt,0).correlation};
      }
      function read(){const data=new Float32Array(512*512*4);renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,camera);renderer.readRenderTargetPixels(target,0,0,512,512,data);return data;}
      for(const quality of quick?['low','high']:['low','medium','high']){
        const field=new InlandWaves(renderer,quality);
        for(const [name,shape,angle,rough] of quick?[cases[0],cases.at(-1)]:cases){
          const pts=points(shape,angle,rough),island={rivers:[{id:'check',pts,drops:[]}],lakes:[],height:()=>-5};
          const layer=new RiversLayer(island,field),mesh=layer.water,material=mesh.material,original=material.onBeforeCompile;
          const mode={value:1};
          material.transparent=false;material.blending=T.NoBlending;
          material.onBeforeCompile=(sh,r)=>{original.call(material,sh,r);sh.uniforms.uFlowCheck=mode;sh.fragmentShader='uniform float uFlowCheck;\n'+sh.fragmentShader;const end=sh.fragmentShader.lastIndexOf('}');sh.fragmentShader=sh.fragmentShader.slice(0,end)+'if(uFlowCheck>.5)gl_FragColor=vec4(slope,wFoam,vLap);if(uFlowCheck>1.5)gl_FragColor=vec4(riverVelocityFactor(vRUv.x*6.,vRiver.y),sediment,baseOpacity,riverH);'+sh.fragmentShader.slice(end);};
          material.customProgramCacheKey=()=>quality+'-river-flow-pixels';scene.add(mesh);
          function advance(time,dir){GU.uTime.value=time;GU.uWind.value.set(Math.cos(dir),0,Math.sin(dir),8);field.update({wind:{speed:8,dir}},time);field.uniforms.uWaveH.value=.065;}
          advance(start,angle+Math.PI);const a=read();advance(start+dt,angle+Math.PI);const b=read();
          const motion=measure(a,b,mesh.geometry);
          let pixelChange=0,heightChange=0;for(let i=0;i<a.length;i+=4){pixelChange=Math.max(pixelChange,Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1]));heightChange=Math.max(heightChange,Math.abs(a[i+3]-b[i+3]));}
          const hMotion=measure(a,b,mesh.geometry,'height'),fMotion=measure(a,b,mesh.geometry,'foam');
          rows.push({quality,name,materialEvolution:motion.error/Math.max(1e-12,65*motion.signalRms**2),...motion,pixelChange,heightChange,heightTravelSeconds:hMotion.travelSeconds,heightCorrelation:hMotion.correlation,foamTravelSeconds:fMotion.travelSeconds,foamCorrelation:fMotion.correlation});
          mode.value=0;advance(start,angle+Math.PI);const shadedA=read();advance(start+dt,angle+Math.PI);const shadedB=read();
          const shade=measure(shadedA,shadedB,mesh.geometry,'shade');
          Object.assign(rows.at(-1),{shadedTravelSeconds:shade.travelSeconds,shadedCorrelation:shade.correlation,shadedSignalRms:shade.signalRms});mode.value=1;
          if(name==='east-slow'){
            advance(start+dt,angle);const c=read();let windDifference=0;for(let i=0;i<b.length;i++)windDifference=Math.max(windDifference,Math.abs(c[i]-b[i]));
            mode.value=2;const state=read(),g=mesh.geometry,F=g.attributes.aFlow,travel=(F.getZ(0)+F.getZ(F.count-1))*.5;
            const profile=[-3.5,0,3.5].map(cross=>{const v=readPixel(state,sampleLocation(g,travel,cross));return{cross,factor:v[0],sediment:v[1],opacity:v[2]};});mode.value=1;
            checks.push({quality,windDifference,fftActive:!!field.waves,profile});
            // A warm asynchronous lake probe must never replace a river sample.
            const fake={terrain:{inlandWaves:field,rivers:layer,heightAt:()=>-5,ground:{water:()=>({kind:'river'})}},stage:{camera}};probe.init(fake);
            const samples=Array.from({length:24},(_,i)=>({x:-18+i*1.5,z:0}));
            const cold=probe.heights('river-check',samples,22.04,true);
            for(let i=0;i<5;i++){bus.emit('frame');probe.heights('river-check',samples,22.04,true);}
            if(field.waves){field.waves.probeOut.fill(91);field.waves.probeCount=96;}
            const warm=probe.heights('river-check',samples,22.04,true);let warmError=0;for(let i=0;i<cold.length;i++)warmError=Math.max(warmError,Math.abs(cold[i]-warm[i]));
            const data=new Float32Array(24*4);samples.forEach((p,i)=>{const f=layer.flowIndex.sample(p.x,p.z,GU.uTime.value);data.set([f.x,f.z,f.level,flow.riverFootprint?.(0)??1.2],i*4);});
            const tex=new T.DataTexture(data,24,1,T.RGBAFormat,T.FloatType);tex.needsUpdate=true;
            const pm=new T.ShaderMaterial({uniforms:{uProbe:{value:tex},uWaveH:field.uniforms.uWaveH,uTime:GU.uTime},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D uProbe;uniform float uWaveH,uTime;'+flow.FLOW_GLSL+RIVER_WAVES_GLSL+'void main(){vec4 p=texture2D(uProbe,vec2(gl_FragCoord.x/24.,.5));vec2 q;float h=riverWaveHeight(p.xy,p.w,uTime,8.,q),cap=max(.008,(p.z+5.)*.7);gl_FragColor=vec4(p.z+cap*tanh(h/cap),0,0,1);}'});
            const ps=new T.Scene(),pg=new T.PlaneGeometry(2,2),pr=new T.WebGLRenderTarget(24,1,{type:T.FloatType,depthBuffer:false});ps.add(new T.Mesh(pg,pm));renderer.setRenderTarget(pr);renderer.render(ps,new T.Camera());
            const output=new Float32Array(96);renderer.readRenderTargetPixels(pr,0,0,24,1,output);let cpuGpuError=0;for(let i=0;i<24;i++)cpuGpuError=Math.max(cpuGpuError,Math.abs(output[i*4]-warm[i]));
            Object.assign(checks.at(-1),{warmError,cpuGpuError});tex.dispose();pm.dispose();pg.dispose();pr.dispose();
          }
          if(quality==='high'&&shape==='bend'){
            mode.value=0;advance(start,angle);renderer.setRenderTarget(null);renderer.render(scene,camera);const before=renderer.domElement.toDataURL();
            advance(start+dt,angle);renderer.render(scene,camera);const after=renderer.domElement.toDataURL();capture={before,after};
          }
          scene.remove(mesh);layer.dispose();
        }
        // Lake waves still evolve in the shared FFT/analytic clock.
        const lake=inlandWater('lake',field),original=lake.onBeforeCompile;lake.transparent=false;lake.blending=T.NoBlending;
        lake.onBeforeCompile=(sh,r)=>{original.call(lake,sh,r);const end=sh.fragmentShader.lastIndexOf('}');sh.fragmentShader=sh.fragmentShader.slice(0,end)+'gl_FragColor=vec4(slope,0.,vLap);'+sh.fragmentShader.slice(end);};lake.customProgramCacheKey=()=>quality+'-lake-control';
        const geo=new T.PlaneGeometry(40,40,40,40);geo.rotateX(-Math.PI/2);geo.setAttribute('aBed',new T.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(-5),1));const lm=new T.Mesh(geo,lake);scene.add(lm);
        GU.uTime.value=start;field.update({wind:{speed:8,dir:1}},start);const a=read();GU.uTime.value=start+dt;field.update({wind:{speed:8,dir:1}},start+dt);const b=read();let lakeMotion=0;for(let i=0;i<a.length;i++)lakeMotion=Math.max(lakeMotion,Math.abs(a[i]-b[i]));checks.push({quality,lakeMotion});scene.remove(lm);geo.dispose();lake.dispose();field.dispose();
      }
      target.dispose();renderer.dispose();return {rows,checks,capture};
    },{quick});
    if(result.capture)for(const key of ['before','after'])fs.writeFileSync(path.join(out,key+'.png'),Buffer.from(result.capture[key].split(',')[1],'base64'));delete result.capture;
    // Evolving modes need not retain normalized height correlation when long modes
    // pass through zero. Check finite geometry, forward phase, non-rigid evolution,
    // visible shading and the exact CPU/GPU height kernel instead of frozen-pattern identity.
    const failures=result.rows.filter(r=>!Number.isFinite(r.correlation+r.heightCorrelation+r.foamCorrelation+r.shadedCorrelation)||r.travelSeconds<.58||r.travelSeconds>1.02||Math.abs(r.crossMetres)>.3||r.correlation<.9||r.signalRms<.001||r.pixelChange<.005||r.heightChange<.0001||r.heightTravelSeconds<.4||r.heightTravelSeconds>1.1||r.foamTravelSeconds<.5||r.foamTravelSeconds>1.1||r.foamCorrelation<.7||r.shadedTravelSeconds<.58||r.shadedTravelSeconds>1.02||r.shadedCorrelation<.8||r.materialEvolution<.002||r.shadedSignalRms<1e-5).map(r=>r.quality+':'+r.name);
    for(const c of result.checks)if(c.profile&&(c.profile[1].factor<.99||c.profile.filter(p=>p.cross).some(p=>p.factor>.4||p.sediment<c.profile[1].sediment))||c.windDifference>1e-6||c.cpuGpuError>1e-5||c.warmError>1e-6||c.lakeMotion!==undefined&&c.lakeMotion<.001)failures.push(c.quality+':control');
    const report={gpu,baseline,...result,errors,failures,artifacts:out};fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
    if(errors.length||failures.length)process.exitCode=1;
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
