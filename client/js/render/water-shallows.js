// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Local staggered shallow-water simulation, driven by the SAME offshore wave field. State = elevation, east/north
// face velocity, wetting history. Gravity/flux move waves across varying depths and wet/dry beach cells; no second
// shoreline oscillator or travelling painted crest. A snapped/reprojected grid bounds work independently of coastline.
import * as THREE from 'three';
import { OCEAN_GLSL, PROBES } from './ocean-fft.js';
import { BATHY_GLSL } from './water-bathymetry.js';
import { GERSTNER_GLSL } from './water-wavefield.js';

export const COAST_GLSL = /* glsl */`
uniform sampler2D uCoast,uCoastFoam;
uniform vec4 uCoastRect;
uniform float uCoastOn;
float coastWeight(vec2 p) {
  vec2 q=(p-uCoastRect.xy)/uCoastRect.z;
  float e=min(min(q.x,q.y),min(1.0-q.x,1.0-q.y));
  return uCoastOn*smoothstep(0.015,0.13,e)*(1.0-smoothstep(8.0,18.0,swDepth(p)));
}
vec4 coastState(vec2 p) { return texture2D(uCoast,clamp((p-uCoastRect.xy)/uCoastRect.z,vec2(0.001),vec2(0.999))); }
vec2 coastSlope(vec2 p) {
  float e=uCoastRect.w;
  return vec2(coastState(p+vec2(e,0)).r-coastState(p-vec2(e,0)).r,coastState(p+vec2(0,e)).r-coastState(p-vec2(0,e)).r)/(2.0*e);
}
float coastFoam(vec2 p) { return uCoastOn*texture2D(uCoastFoam,clamp((p-uCoastRect.xy)/uCoastRect.z,vec2(.001),vec2(.999))).r; }
`;

/** The offshore surface in world (Eulerian) coordinates. Shared by geometry, solver boundaries and probes. */
export function oceanFieldGLSL(fft) {
  return (fft ? OCEAN_GLSL : GERSTNER_GLSL) + `
vec3 oceanDisplacement(vec2 p,float px) {
  ${fft ? 'return ocDisp(p,px);' : 'vec3 n;float c;return gerstnerFiltered(p,px,n,c);'}
}
vec3 oceanSample(vec2 p,float px) {
  float shelter=mix(1.0,0.35,swCalm(p));
  vec2 q=p-oceanDisplacement(p,px).xz*shelter;
  q=p-oceanDisplacement(q,px).xz*shelter;
  q=p-oceanDisplacement(q,px).xz*shelter;
  float h=oceanDisplacement(q,px).y*shelter;
  // Outside the simulated window, depth-limited wave amplitude approaches zero only at the actual dry edge.
  // There is no fixed-depth stop and no replacement wave train.
  float depth=max(swDepth(p),0.0), cap=max(0.015,depth*0.78);
  return vec3(q.x,mix(cap*tanh(h/cap),h,smoothstep(3.0,8.0,depth)),q.y);
}
float oceanHeight(vec2 p,float px) { return oceanSample(p,px).y; }
float waterSurfaceHeight(vec2 p,float px,out vec2 sampleP) {
  float w=coastWeight(p);sampleP=p;
  if(w>0.999)return coastState(p).r;
  vec3 surface=oceanSample(p,px);sampleP=mix(surface.xz,p,w); // no ripple-coordinate jump at the fully simulated shore
  return mix(surface.y,coastState(p).r,w);
}
float waterSurfaceHeight(vec2 p,float px) { vec2 sampleP;return waterSurfaceHeight(p,px,sampleP); }

`;
}
const VS='void main(){gl_Position=vec4(position.xy,0.0,1.0);}';
const DECL=`uniform float uTime,uWaveH,uSurf;
uniform vec4 uWind;
uniform sampler2D uDepth,uDepthN,uDepthF;
uniform vec4 uDepthRect,uDepthRectN,uDepthRectF;
`;
const STEP=`
uniform sampler2D uPrev;
uniform vec4 uRect,uPrevRect;
uniform float uDt,uN,uReset,uVelocityPass;
float bed(vec2 p){return clamp(swDepth(p),-4.0,24.0);}
vec4 stateAt(vec2 p) {
  vec2 uv=(p-uPrevRect.xy)/uPrevRect.z;
  if(uReset>0.5 || min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y))<0.0) return vec4(max(-bed(p),oceanHeight(p,uRect.w)),0,0,0);
  return texture2D(uPrev,uv);
}
void main(){
  vec2 uv=gl_FragCoord.xy/uN,p=uRect.xy+uv*uRect.z,ex=vec2(uRect.w,0),ez=vec2(0,uRect.w);
  float d=bed(p),de=bed(p+ex),dn=bed(p+ez),dx=uRect.w;
  vec4 s=stateAt(p),e=stateAt(p+ex),n=stateAt(p+ez);
  if(uVelocityPass>0.5){
    float he=max(0.0,max(s.r,e.r)+min(d,de)),hn=max(0.0,max(s.r,n.r)+min(d,dn));
    float u=he>0.005?(s.g-9.81*uDt*(e.r-s.r)/dx)*exp(-uDt*(0.004+0.02/max(he,0.15)+0.2*swCalm(p))):0.0;
    float v=hn>0.005?(s.b-9.81*uDt*(n.r-s.r)/dx)*exp(-uDt*(0.004+0.02/max(hn,0.15)+0.2*swCalm(p))):0.0;
    gl_FragColor=vec4(s.r,clamp(u,-12.0,12.0),clamp(v,-12.0,12.0),s.a);
  }else{
    vec4 w=stateAt(p-ex),s0=stateAt(p-ez);float dw=bed(p-ex),ds=bed(p-ez);
    // Upwind face depth, reconstructed over the higher bed: dry land cannot leak water downhill.
    float fe=s.g*max(0.0,(s.g>=0.0?s.r:e.r)+min(d,de));
    float fw=w.g*max(0.0,(w.g>=0.0?w.r:s.r)+min(d,dw));
    float fn=s.b*max(0.0,(s.b>=0.0?s.r:n.r)+min(d,dn));
    float fs=s0.b*max(0.0,(s0.b>=0.0?s0.r:s.r)+min(d,ds));
    float eta=max(-d,s.r-uDt*(fe-fw+fn-fs)/dx);
    float border=min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y));
    float force=smoothstep(4.0,12.0,d)*4.0+(1.0-smoothstep(0.01,0.06,border))*12.0;
    if(force>0.001)eta=mix(eta,max(-d,oceanHeight(p,dx)),1.0-exp(-uDt*force));
    eta=clamp(eta,max(-d,-8.0),8.0);
    float h=max(0.0,d+eta);
    float wetMax=max(s.a*exp(-uDt/8.0),h>0.015&&d<0.6?max(eta,0.0):0.0);
    gl_FragColor=vec4(eta,s.gb,wetMax);
  }
}
`;

// White water persists and advects with current; no depth-contour stripe or independent shore-wave clock.
const FOAM_STEP=`
uniform sampler2D uFoamPrev;uniform vec4 uFoamPrevRect;uniform float uFoamN,uFoamDt,uFoamReset;
void main(){
  vec2 p=uCoastRect.xy+gl_FragCoord.xy/uFoamN*uCoastRect.z;
  vec4 s=coastState(p);float depth=max(0.0,swDepth(p)+s.r),dx=uCoastRect.w;
  vec2 v=s.gb,back=p-v*uFoamDt,uv=(back-uFoamPrevRect.xy)/uFoamPrevRect.z;
  float prev=0.0;if(uFoamReset<.5&&min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y))>0.0)prev=texture2D(uFoamPrev,uv).r;
  float convergence=max(0.0,-((s.g-coastState(p-vec2(dx,0)).g)+(s.b-coastState(p-vec2(0,dx)).b))/dx);
  float froude=length(v)/sqrt(9.81*max(depth,.06));
  float breaking=clamp((froude-.7)*.35+convergence*.6,0.0,1.0)*smoothstep(.06,.24,length(coastSlope(p)));
  breaking*=smoothstep(.03,.18,depth)*(1.0-smoothstep(4.0,9.0,depth));
  float foam=clamp(prev*exp(-uFoamDt/4.0)+breaking*uFoamDt*1.5,0.0,.85);
  foam*=smoothstep(.005,.035,depth);gl_FragColor=vec4(foam,0,0,1);
}
`;

export class ShallowWater {
  constructor(renderer, uniforms, waves, {n=192,size=512}={}) {
    this.r=renderer;this.n=n;this.size=size;this.cell=size/n;this.waves=waves;this.ready=false;this.front=0;
    const opts={type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,stencilBuffer:false};
    this.states=[new THREE.WebGLRenderTarget(n,n,opts),new THREE.WebGLRenderTarget(n,n,opts)];this.velocity=new THREE.WebGLRenderTarget(n,n,opts);
    this.foamN=Math.max(32,Math.floor(n/2));this.foamFront=0;
    this.foamStates=[new THREE.WebGLRenderTarget(this.foamN,this.foamN,opts),new THREE.WebGLRenderTarget(this.foamN,this.foamN,opts)];
    this.rect=new THREE.Vector4(0,0,size,this.cell);this.previous=this.rect.clone();
    this.uniforms={uCoast:{value:this.states[0].texture},uCoastFoam:{value:this.foamStates[0].texture},uCoastRect:{value:this.rect},uCoastOn:{value:0}};
    const field=DECL+BATHY_GLSL+COAST_GLSL+oceanFieldGLSL(!!waves);
    const shared={...uniforms,...(waves?.uniforms||{}),...this.uniforms};
    this.foamRect=this.rect.clone();
    this.foamMaterial=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:field+FOAM_STEP,uniforms:{...shared,uFoamPrev:{value:this.foamStates[0].texture},uFoamPrevRect:{value:this.foamRect},uFoamN:{value:this.foamN},uFoamDt:{value:0},uFoamReset:{value:1}},depthTest:false,depthWrite:false});
    this.material=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:field+STEP,uniforms:{...shared,uPrev:{value:this.states[0].texture},uRect:{value:this.rect},uPrevRect:{value:this.previous},uDt:{value:1/60},uN:{value:n},uReset:{value:1},uVelocityPass:{value:1}},depthTest:false,depthWrite:false});
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);this.quad.frustumCulled=false;this.scene=new THREE.Scene();this.scene.add(this.quad);this.camera=new THREE.Camera();
    this.probeRT=new THREE.WebGLRenderTarget(PROBES,1,{type:THREE.FloatType,format:THREE.RGBAFormat,depthBuffer:false});
    this.probeMaterial=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:field+`
      uniform vec4 uPoints[96];
      void main(){int i=int(gl_FragCoord.x);vec2 p=uPoints[i].xy;float px=max(1.0,uPoints[i].w);
      float h=waterSurfaceHeight(p,px);vec2 v=coastState(p).gb*coastWeight(p);gl_FragColor=vec4(h,v,1.0);}
      `,uniforms:{...shared,uPoints:{value:Array.from({length:PROBES},()=>new THREE.Vector4())}},depthTest:false,depthWrite:false});
    this.probeBuf=new Float32Array(PROBES*4);this.probeOut=new Float32Array(PROBES*3);this.probeCount=0;this.probeBusy=false;
  }
  pass(material,target){this.quad.material=material;this.r.setRenderTarget(target);this.r.render(this.scene,this.camera);}
  update(cam,dt){
    if(!this.material.uniforms.uDepthRect.value.w)return;
    const r=this.r,rt=r.getRenderTarget(),xr=r.xr.enabled,clear=r.autoClear; r.xr.enabled=false;r.autoClear=false;
    try{
      if(this.enabled===false){this.ready=false;this.uniforms.uCoastOn.value=0;this.sampleProbes();return;}
      const reset=!this.ready,snap=this.size/8;this.previous.copy(this.rect);this.rect.set(Math.round(cam.x/snap)*snap-this.size/2,Math.round(cam.z/snap)*snap-this.size/2,this.size,this.cell);
      const elapsed=Math.min(Math.max(dt,1/120),0.06),maxDt=0.35*this.cell/Math.sqrt(9.81*32),steps=Math.min(3,Math.max(1,Math.ceil(elapsed/maxDt))),u=this.material.uniforms;
      u.uDt.value=Math.min(elapsed/steps,maxDt);u.uReset.value=this.ready?0:1;
      for(let i=0;i<steps;i++){
        u.uPrev.value=this.states[this.front].texture;u.uVelocityPass.value=1;this.pass(this.material,this.velocity);
        u.uPrev.value=this.velocity.texture;u.uVelocityPass.value=0;u.uReset.value=0;this.previous.copy(this.rect);
        this.front=1-this.front;this.pass(this.material,this.states[this.front]);
      }
      this.ready=true;this.uniforms.uCoast.value=this.states[this.front].texture;this.uniforms.uCoastOn.value=1;
      const foam=this.foamMaterial.uniforms;foam.uFoamPrev.value=this.foamStates[this.foamFront].texture;
      foam.uFoamDt.value=u.uDt.value*steps;foam.uFoamReset.value=reset?1:0;
      this.foamFront=1-this.foamFront;this.pass(this.foamMaterial,this.foamStates[this.foamFront]);
      this.uniforms.uCoastFoam.value=this.foamStates[this.foamFront].texture;this.foamRect.copy(this.rect);
      this.sampleProbes();
    } finally {r.setRenderTarget(rt);r.xr.enabled=xr;r.autoClear=clear;}
  }
  probe(points){const p=this.probeMaterial.uniforms.uPoints.value;this.probeWant=Math.min(PROBES,points.length);this.queryPoints=points.slice(0,this.probeWant).map(p=>({x:p.x,z:p.z}));for(let i=0;i<this.probeWant;i++)p[i].set(points[i].x,points[i].z,1,points[i].px||1);}
  sampleProbes(){
    if(!this.probeWant||this.probeBusy)return;
    const n=this.probeWant, sampledPoints=this.queryPoints;this.pass(this.probeMaterial,this.probeRT);this.probeBusy=true;
    this.r.readRenderTargetPixelsAsync(this.probeRT,0,0,PROBES,1,this.probeBuf).then(()=>{
      if(this.disposed)return;
      for(let i=0;i<n;i++){this.probeOut[i*3]=this.probeBuf[i*4];this.probeOut[i*3+1]=this.probeBuf[i*4+1];this.probeOut[i*3+2]=this.probeBuf[i*4+2];}
      this.probeCount=n;this.samplePoints=sampledPoints;this.probeBusy=false;
    },()=>{this.probeBusy=false;});
  }
  flowAt(x,z){let best=64,out=null;for(let i=0;i<(this.samplePoints?.length||0);i++){const p=this.samplePoints[i],d=(p.x-x)**2+(p.z-z)**2;if(d<best){best=d;out={x:this.probeOut[i*3+1],z:this.probeOut[i*3+2]};}}return out;}
  dispose(){this.disposed=true;for(const t of [...this.states,...this.foamStates,this.velocity,this.probeRT])t.dispose();this.material.dispose();this.foamMaterial.dispose();this.probeMaterial.dispose();this.quad.geometry.dispose();}
}
