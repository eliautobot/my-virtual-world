// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Real-GPU regression on synthetic water; no world data writes. Usage: node tools/water-simulation-check.cjs <base-url>
const fs=require('node:fs'),{launch}=require('./lib/browser.cjs');
(async()=>{const b=await launch();try{const p=await b.newPage(),base=(process.argv[2]||'http://127.0.0.1:8570'),errors=[];p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
const h=fs.readFileSync(require('node:path').join(__dirname,'../client/index.html'),'utf8'),map='<script type="importmap">'+h.split('<script type="importmap">')[1].split('</script>')[0]+'</script>';
await p.route(base+'/shore-sim',r=>r.fulfill({contentType:'text/html',body:map+'<canvas></canvas>'}));await p.goto(base+'/shore-sim');
const result=await p.evaluate(async()=>{
const T=await import('three'),{Ocean}=await import('/js/render/water.js'),{GU}=await import('/js/render/scene.js');const r=new T.WebGLRenderer({canvas:document.querySelector('canvas')});const sea=new Ocean(0,null,{value:1},null,{renderer:r,quality:'medium'});
for(const id of ['depth','depthN','depthF']){const n=257,size=1024,px=new Uint16Array(n*n*2);for(let j=0;j<n;j++)for(let i=0;i<n;i++)px[(j*n+i)*2]=T.DataUtils.toHalfFloat(Math.max(-4,(-size/2+j*size/(n-1))*.03));sea.setDepth({id,n,size,x0:-size/2,z0:-size/2,px})}
const points=[-8,-4,-2,0,4,12,40,80,120,150].map(z=>({x:0,z,px:1})),rows=[];let maxRest=0;
GU.uWind.value.set(0,0,-5,5);sea.u.uWaveH.value=0;
for(let i=0;i<4800;i++){
 GU.uTime.value=i/60;if(i===120)sea.u.uWaveH.value=.85;
 if(i%30===0)sea.coast.probe(points);
 sea.coast.update({x:0,z:0},1/60);
 if(i%30===0){let n=0;while(sea.coast.probeBusy&&n++<200)await new Promise(r=>setTimeout(r,2));if(sea.coast.probeBusy)throw Error('probe timeout');
 const hs=points.map((q,k)=>sea.coast.probeOut[k*3]),vs=points.map((q,k)=>sea.coast.probeOut[k*3+2]);
 if(i<120)maxRest=Math.max(maxRest,...hs.map((h,k)=>Math.abs(h-Math.max(0,-points[k].z*.03))));rows.push({t:i/60,h:hs,v:vs});}
}
const arrival=points.map((q,k)=>({z:q.z,at:rows.find(v=>v.t>=2&&Math.abs(v.h[k]-Math.max(0,-q.z*.03))>.03)?.t??null,max:Math.max(...rows.map(v=>v.h[k])),min:Math.min(...rows.map(v=>v.h[k])),vmin:Math.min(...rows.map(v=>v.v[k])),vmax:Math.max(...rows.map(v=>v.v[k]))}));
sea.dispose();r.dispose();return{maxRest,arrival,finite:rows.every(v=>[...v.h,...v.v].every(Number.isFinite))};});
console.log(JSON.stringify(result,null,2));
const at=z=>result.arrival.find(p=>p.z===z);
const order=[150,120,80,40,12,4,0,-2].map(z=>at(z).at);
if(!result.finite||result.maxRest>.02||
   !order.every((t,i)=>Number.isFinite(t)&&(!i||order[i-1]<t))||
   at(-2).max<.075||at(0).vmin>-.05||at(0).vmax<.05)
  throw Error('Shallow-water propagation/run-up regression');
// On this 3% slope the first front used to take 14.5 s to finish
// the last 40 m. Allow two seconds of margin for half-float differences.
const travel=at(0).at-at(40).at;
if(travel<8||travel>12.5)throw Error('Unexpected shelf transit: '+travel+'s');
console.log('ERRORS',JSON.stringify(errors));if(errors.length)process.exitCode=1;
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
