// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire,registerHooks} from 'node:module';
import * as T from 'three';
import {createSplashBatch} from '../client/js/render/river-boulder-splash.js';
import {INLAND_DETAIL_GLSL} from '../client/js/render/inland-surface-detail.js';

function record(hz,dx=1,dz=0) {
 const geo=new T.SphereGeometry(.7,20,10),m=new T.Matrix4();
 const o={x:0,z:0,ground:-1,dx:1,dz:0,r:.7,speed:2.5,seed:109};
 const source={o,geo,m,inverse:m,level:0,crest:.7,wet:0,slope:0,sequence:0};
 const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
 let reads=0;
 const batch=createSplashBatch([source],{sample:()=>{reads++;return {weight:1,height:0,u:2.5*dx,v:2.5*dz};}},{value:1},hash);
 const {geometry:g}=batch.mesh,{aPacket:a,position:p}=g.attributes;
 const result=[];
 for(let i=0;i<hz*3;i++){
  reads=0;
  batch.update(o,i/hz);
  if(i<hz||i%(hz/30))continue;
  let spray=0,bubbles=0,left=0,right=0,count=0,diameter=0,face=0,offAxis=0,peak=0;
  assert.ok(g.drawRange.count<=g.index.count&&p.count<=65535);
  for(let j=0;j<g.drawRange.count;j+=6){
   const k=g.index.getX(j);
   if(a.getW(k)<0){
    bubbles+=a.getZ(k);count++;diameter-=2*a.getW(k);
   }
   if(a.getW(k)>0){
    spray+=a.getZ(k);
    if(p.getZ(k)<0)left++;else right++;
    const x=p.getX(k),z=p.getZ(k);
    if(a.getZ(k)<.04||p.getY(k)<.1)continue;
    if(-(x*dx+z*dz)>Math.hypot(x,z)*Math.cos(Math.PI/6)){
     face++;peak=Math.max(peak,p.getY(k));
    }else offAxis++;
   }
  }
  result.push({spray,bubbles,left,right,count,diameter,reads,face,offAxis,peak});
 }
 batch.dispose();geo.dispose();
 return result;
}

test('strong impacts overlap on both wet shoulders at 30 and 60 Hz without changing launch phase',()=>{
 const slow=record(30),fast=record(60);
 assert.equal(slow.length,60);
 for(const a of [slow,fast]){
  assert.ok(a.filter(r=>r.spray>2&&r.bubbles>4).length>=55);
  assert.ok(a.filter(r=>r.left&&r.right).length>40);
 }
 for(let i=0;i<slow.length;i++)assert.ok(Math.abs(slow[i].spray-fast[i].spray)<.001);
});

test('strong water throws spray up the incident face as well as the sides, even in a reversed or diagonal current',()=>{
 for(const [dx,dz] of [[1,0],[-1,0],[0,1],[-.6,.8]]){
  const rows=record(60,dx,dz);
  assert.ok(rows.filter(r=>r.face>=2&&r.offAxis>0).length>=54,'both splash fans should persist');
  const peak=Math.max(...rows.map(r=>r.peak));
  assert.ok(peak>.2&&peak<=2.5**2/(2*9.81)+.01,'impact height stays within the incident head');
 }
});

test('re-entry produces dense, fine bubbles without a current query for each one',()=>{
 for(const hz of [30,60]){
  const rows=record(hz);
  const sum=key=>rows.reduce((s,r)=>s+r[key],0);
  const count=sum('count'),diameter=sum('diameter')/count;
  // Fixed strong-current stone: the former single large bubble per
  // landing averaged about 140 concurrent quads at 56 mm diameter.
  assert.ok(count/rows.length>750,'visible density should rise several fold');
  assert.ok(diameter>.014&&diameter<.024,'mean diameter near 20 mm');
  assert.ok(sum('reads')*5<count,'share motion within a landing cloud');
 }
});

async function atlas(){
 const hooks=registerHooks({resolve(spec,ctx,next){
  const stub={'./scene.js':'export const GU={uTime:{value:0}}',
   '../core/state.js':'export const bus={on(){}}',
   './water-disturbances.js':'export function waterImpulse(){}'}[spec];
  return stub?{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}:next(spec,ctx);
 }});
 try{
  const {waterMarks,MARKS_U}=await import('../client/js/render/water-marks.js');
  waterMarks({});
  return Buffer.from(MARKS_U.uFoamTex.value.image.data).toString('base64');
 }finally{hooks.deregister();}
}

test('GPU: moving foam retains downstream contrast without a repeating half-second flash',
 {skip:process.env.MVW_INLAND_OPTICS_GPU!=='1',timeout:60000},async t=>{
 const {launch}=createRequire(import.meta.url)('../tools/lib/browser.cjs');
 const browser=await launch();
 try{
  const page=await browser.newPage();
  const metrics=await page.evaluate(({detail,texture})=>{
   const canvas=document.createElement('canvas'),w=canvas.width=160,h=canvas.height=112;
   const gl=canvas.getContext('webgl2',{antialias:false}),program=gl.createProgram();
   function add(type,code){
    const shader=gl.createShader(type);gl.shaderSource(shader,'#version 300 es\n'+code);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
   }
   add(gl.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}');
   add(gl.FRAGMENT_SHADER,`precision highp float;
    uniform sampler2D uFoamTex; uniform float age,glint; out vec4 color;
    ${detail.slice(0,detail.indexOf('vec2 inlandWindChop'))}
    void main(){
     if(glint>0.){
      color=vec4(inlandSunHighlight(vec3(1.,.5,.25)*glint)*.25,1.);
      return;
     }
     vec2 p=gl_FragCoord.xy/60.+vec2(11.,23.);
     color=vec4(vec3(inlandFroth(p,vec2(2,0),age,1./60.,.22)),1.);
    }`);
   gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
   gl.useProgram(program);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,Uint8Array.from(atob(texture),a=>a.charCodeAt(0)));
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   gl.generateMipmap(gl.TEXTURE_2D);
   const time=gl.getUniformLocation(program,'age');
   function render(age){
    gl.uniform1f(time,age);gl.drawArrays(gl.TRIANGLES,0,3);
    const a=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);return a;
   }
   const first=render(0),repeat=render(.54);
   let last=first,travel=0,stationary=0,large=0,count=0,pattern=0,contrast=0;
   for(let j=0;j<first.length;j+=4)pattern+=Math.abs(first[j]-repeat[j]);
   for(let frame=1;frame<=144;frame++){
    const a=render(frame/60);
    for(let i=0;i<w*h;i++)if(i%w>=6){
     const k=i*4,d=Math.abs(a[k]-last[k]);
     stationary+=d;travel+=Math.abs(a[k]-last[k-8]);contrast+=Math.abs(a[k]-a[k-24]);
     if(d>100)large++;count++;
    }
    last=a;
   }
   const sun=gl.getUniformLocation(program,'glint');
   const peaks=[1,1.5,2,8,1024,60000].map(v=>{
    gl.uniform1f(sun,v);return Array.from(render(0).subarray(0,3));
   });
   return {peaks,error:gl.getError(),travel:travel/count,stationary:stationary/count,contrast:contrast/count,
    repeats:pattern/(w*h),large:large/count};
  },{detail:INLAND_DETAIL_GLSL,texture:await atlas()});
  t.diagnostic(JSON.stringify(metrics));
  assert.equal(metrics.error,0);
  const red=metrics.peaks.map(v=>v[0]);
  assert.ok(Math.abs(red[0]-64)<=1&&Math.abs(red[1]-96)<=1);
  assert.ok(red.every((x,i)=>i===0||red[i-1]<=x));
  for(const [r,g,b] of metrics.peaks){
   assert.ok(Math.abs(g-r/2)<2&&Math.abs(b-r/4)<2,'even extreme glints keep hue and stay within the HDR shoulder');
  }
  assert.ok(metrics.repeats>10&&metrics.contrast>10,'not frozen, erased or a repeating clip');
  assert.ok(metrics.travel<metrics.stationary*.45,'foam should move two pixels per frame with this current');
  assert.ok(metrics.large<.02,'fewer than 2% of pixels jump over 100/255 in coverage');
 }finally{await browser.close();}
});
