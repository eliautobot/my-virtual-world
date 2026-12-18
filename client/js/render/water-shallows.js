// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Local staggered shallow-water simulation, driven by the SAME offshore wave field. State = elevation, east/north
// face velocity, water column. Gravity/flux move waves across varying depths and wet/dry beach cells; no second
// shoreline oscillator or travelling painted crest. A snapped/reprojected grid bounds work independently of coastline.
import * as THREE from 'three';
import { OCEAN_GLSL, PROBES } from './ocean-fft.js';
import { SceneWaterObstacles, bridgeFaces } from './water-scene-obstacles.js';
import { BATHY_GLSL } from './water-bathymetry.js';
import { GERSTNER_GLSL } from './water-wavefield.js';

export const COAST_GLSL = /* glsl */`
uniform sampler2D uCoast,uCoastFoam;
uniform vec4 uCoastRect;
uniform float uCoastOn;
// Give bores more drive on long shallow shelves (at most 1.39x
// propagation speed). Scale both pressure and kinetic head consistently.
// Use the still bed on both passes. A gain that changes with the
// crest itself makes run-up and backwash asymmetric and pumps the shelf.
float shelfGravity(float da,float db){
  return 9.81*(1.+.94*(1.-smoothstep(.42,2.5,max(da,db))));
}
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
vec4 coastSurf(vec2 p) { return texture2D(uCoastFoam,clamp((p-uCoastRect.xy)/uCoastRect.z,vec2(.001),vec2(.999))); }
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
// Body drag is evaluated at the staggered faces, not by replacing a
// cell with a solid. The continuity pass still owns all water volume.
const SWIMMERS=`
uniform int uSwimmerCount;
uniform vec4 uSwimmers[8]; // x, z, velocity x, z
uniform vec2 uStroke[8];   // immersion and effort
`;
const STEP=`
uniform sampler2D uPrev,uBridgeFaces;
uniform bool uHasBridges;
uniform vec4 uRect,uPrevRect;
uniform float uDt,uN,uReset,uVelocityPass;
float bed(vec2 p){return clamp(swDepth(p),-4.0,24.0);}
vec4 stateAt(vec2 p) {
  vec2 uv=(p-uPrevRect.xy)/uPrevRect.z;
  if(uReset>0.5 || swBorder(uv)<0.0){
    float d=bed(p),eta=d>0.?max(-d,oceanHeight(p,uRect.w)):-d;
    return vec4(eta,0.,0.,max(0.,eta+d));
  }
  vec4 old=texture2D(uPrev,uv);
  // A dry cell's elevation is its bed, NOT water to release when the
  // streaming depth atlas changes resolution or camera origin.
  if(old.a==0.&&old.r>0.)old.r=max(0.,-bed(p));
  return old;
}
// Upwind kinetic head (split Burgers flux) carries incident momentum
// through a shoaling crest. A face above BOTH free surfaces can open
// only when the incoming flow has enough head to climb the step.
float faceSpeed(float prev,float v,float next,float a,float b,float da,float db,float dx,float drag){
  float left=max(prev,0.),right=min(next,0.);
  float ha=a+da,hb=b+db;
  float ka=ha>.001?left*left*.5:0.,kb=hb>.001?right*right*.5:0.;
  float top=min(da,db);
  float gravity=shelfGravity(da,db);
  float over=max(a+ka/gravity,b+kb/gravity)+top;
  if(over<.001)return 0.;
  float accel=gravity*(a-b)+ka-kb-.5*v*abs(v);
  float speed=(v+uDt*accel/dx)*exp(-uDt*(drag+.012/max(over,.1)));
  return clamp(speed,-12.,12.);
}
float discharge(float v,float a,float b,float da,float db){
  float eta=v>=0.?a:b,donor=v>=0.?da:db;
  float filled=min(eta+donor,eta+min(da,db)+.5*v*v/shelfGravity(da,db));
  return v*max(0.,filled);
}
void main(){
  vec2 uv=gl_FragCoord.xy/uN,p=uRect.xy+uv*uRect.z,ex=vec2(uRect.w,0),ez=vec2(0,uRect.w);
  float d=bed(p),de=bed(p+ex),dn=bed(p+ez),dx=uRect.w;
  vec4 s=stateAt(p),e=stateAt(p+ex),n=stateAt(p+ez);
  if(uVelocityPass>0.5){
    float drag=.004+.2*swCalm(p);
    float u=faceSpeed(stateAt(p-ex).g,s.g,e.g,s.r,e.r,d,de,dx,drag);
    float v=faceSpeed(stateAt(p-ez).b,s.b,n.b,s.r,n.r,d,dn,dx,drag);
    // The same face velocity is used by both adjacent volumes and the
    // breaker pass. A bridge cannot add water or manufacture stationary foam.
    vec2 velocity=vec2(u,v);
    if(uSwimmerCount>0 && s.r+d>.025){
      for(int i=0;i<8;i++){
        if(i>=uSwimmerCount)break;
        vec4 body=uSwimmers[i];
        vec2 r=p-body.xy;
        if(dot(r,r)>9.*dx*dx)continue;
        vec2 xx=r+.5*ex,zz=r+.5*ez;
        vec2 weight=exp(-vec2(dot(xx,xx),dot(zz,zz))/(.55*dx*dx));
        vec2 open=step(vec2(.025),vec2(e.r+de,n.r+dn));
        float wake=min(1.,length(body.zw-velocity)*.62+.36*uStroke[i].y);
        vec2 target=body.zw+.7*wake*vec2(xx.x,zz.y)/dx;
        velocity+=open*(target-velocity)*weight*(1.-exp(-uDt*2.5*uStroke[i].x));
      }
    }
    if(uHasBridges)velocity*=1.-texture2D(uBridgeFaces,uv).rg;
    gl_FragColor=vec4(s.r,velocity,s.a);
  }else{
    vec4 w=stateAt(p-ex),s0=stateAt(p-ez);float dw=bed(p-ex),ds=bed(p-ez);
    // Upwind face depth, reconstructed over the higher bed: dry land cannot leak water downhill.
    float fe=discharge(s.g,s.r,e.r,d,de),fw=discharge(w.g,w.r,s.r,dw,d);
    float fn=discharge(s.b,s.r,n.r,d,dn),fs=discharge(s0.b,s0.r,s.r,ds,d);
    float eta=max(-d,s.r-uDt*(fe-fw+fn-fs)/dx);
    float border=min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y));
    float force=smoothstep(4.0,12.0,d)*4.0+(1.0-smoothstep(0.01,0.06,border))*12.0;
    if(d>0.&&force>0.001)eta=mix(eta,max(-d,oceanHeight(p,dx)),1.0-exp(-uDt*force));
    eta=clamp(eta,max(-d,-8.0),8.0);
    float h=max(0.0,d+eta);
    gl_FragColor=vec4(eta,s.gb,h);
  }
}
`;

// RGBA: advected air, suspended sediment, stationary beach moisture, active breaker.
// All sources use the staggered faces of the wet/dry solve, not a depth stripe.
const FOAM_STEP=`
uniform sampler2D uFoamPrev;uniform vec4 uFoamPrevRect;uniform float uFoamN,uFoamDt,uFoamReset;
vec4 history(vec2 p){
  vec2 uv=(p-uFoamPrevRect.xy)/uFoamPrevRect.z;
  if(uFoamReset>.5||swBorder(uv)<=0.)return vec4(0.);
  return texture2D(uFoamPrev,uv);
}
void main(){
  vec2 p=uCoastRect.xy+gl_FragCoord.xy/uFoamN*uCoastRect.z;
  float dx=uCoastRect.w,dt=uFoamDt,d=swDepth(p);
  vec4 s=coastState(p);
  float h=max(0.,d+s.r);
  // Wet sand stays on the ground when the front falls back.
  float damp=max(history(p).b*exp(-dt/10.),smoothstep(.001,.018,h));
  if(h<.003||d>10.){gl_FragColor=vec4(0.,0.,damp,0.);return;}
  vec2 ex=vec2(dx,0.),ez=ex.yx;
  vec4 w=coastState(p-ex),b=coastState(p-ez);
  vec2 v=.5*(s.gb+vec2(w.g,b.b));
  vec4 prev=history(p-v*dt);
  float speed=length(v),convergence=max(0.,(w.g-s.g+b.b-s.b)/dx);
  vec2 grad=vec2(coastState(p+ex).r-w.r,coastState(p+ez).r-b.r)/(2.*dx);
  float slope=length(grad),fr=speed/sqrt(shelfGravity(d,d)*max(h,.035));
  // A shallow bore brakes and compresses on its leading face. Require
  // actual motion; a static slope, a flat current or dry edge is not surf.
  // Use both compression rate and velocity jump across a bore. The
  // latter still resolves an impact spread over a coarse phone cell.
  float jump=dx*convergence;
  float compression=sqrt(convergence*jump/1.6);
  float front=smoothstep(.13,.73,compression)*smoothstep(.12,.52,speed+jump*.36);
  float steep=smoothstep(.022,.13,slope)*smoothstep(.33,.93,fr);
  float shallow=1.-smoothstep(2.,8.,d),wet=smoothstep(.003,.032,h);
  float roller=max(front,steep)*shallow*wet;
  float white=mix(prev.r*exp(-dt/4.),1.,1.-exp(-dt*roller*2.4));
  // Swimmers affect face velocities above. Their bubbles belong in the
  // fine surface pass, not this metre-scale, long-lived breaker history.
  // Bed shear lifts fines into the return flow. Sediment settles more
  // slowly than entrained air and dilutes rapidly in deeper water.
  float shear=speed*speed/max(.08,pow(h,.3333));
  float lift=(.75*roller+.38*smoothstep(.19,1.6,shear))*(1.-smoothstep(.45,2.8,h));
  float sand=mix(prev.g*exp(-dt/6.),1.,1.-exp(-dt*lift));
  // A thin film drains in physical time, not once per rendered frame.
  float drain=exp(-dt*3.*(1.-wet));
  gl_FragColor=vec4(white*drain,sand*drain,damp,roller);
}
`;

export class ShallowWater {
  constructor(renderer, uniforms, waves, {n=192,size=512}={}) {
    this.r=renderer;this.n=n;this.size=size;this.cell=size/n;this.waves=waves;this.ready=false;this.front=0;
    const opts={type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,stencilBuffer:false};
    this.states=[new THREE.WebGLRenderTarget(n,n,opts),new THREE.WebGLRenderTarget(n,n,opts)];this.velocity=new THREE.WebGLRenderTarget(n,n,opts);
    // Resolve the breaking ridge and trailing moisture separately
    // from the pressure lattice. Match the snap to whole texels.
    this.foamN=8*Math.ceil(n*1.5/8);this.foamFront=0;
    this.foamStates=[new THREE.WebGLRenderTarget(this.foamN,this.foamN,opts),new THREE.WebGLRenderTarget(this.foamN,this.foamN,opts)];
    this.rect=new THREE.Vector4(0,0,size,this.cell);this.previous=this.rect.clone();
    this.uniforms={uCoast:{value:this.states[0].texture},uCoastFoam:{value:this.foamStates[0].texture},uCoastRect:{value:this.rect},uCoastOn:{value:0}};
    const field=DECL+BATHY_GLSL+COAST_GLSL+oceanFieldGLSL(!!waves);
    this.bathers={uSwimmerCount:{value:0},uSwimmers:{value:Array.from({length:8},()=>new THREE.Vector4())},
      uStroke:{value:Array.from({length:8},()=>new THREE.Vector2())}};
    const shared={...this.bathers,...uniforms,...(waves?.uniforms||{}),...this.uniforms};
    this.foamRect=this.rect.clone();
    this.foamMaterial=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:field+FOAM_STEP,uniforms:{...shared,uFoamPrev:{value:this.foamStates[0].texture},uFoamPrevRect:{value:this.foamRect},uFoamN:{value:this.foamN},uFoamDt:{value:0},uFoamReset:{value:1}},depthTest:false,depthWrite:false});
    this.material=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:field+SWIMMERS+STEP,uniforms:{...shared,uHasBridges:{value:false},uBridgeFaces:{value:null},uPrev:{value:this.states[0].texture},uRect:{value:this.rect},uPrevRect:{value:this.previous},uDt:{value:1/60},uN:{value:n},uReset:{value:1},uVelocityPass:{value:1}},depthTest:false,depthWrite:false});
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.material);this.quad.frustumCulled=false;this.scene=new THREE.Scene();this.scene.add(this.quad);this.camera=new THREE.Camera();
    this.probeRT=new THREE.WebGLRenderTarget(PROBES,1,{type:THREE.FloatType,format:THREE.RGBAFormat,depthBuffer:false});
    this.probeMaterial=new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:field+`
      uniform vec4 uPoints[96];
      void main(){int i=int(gl_FragCoord.x);vec2 p=uPoints[i].xy;float px=max(1.0,uPoints[i].w);
      float h=waterSurfaceHeight(p,px);vec2 v=coastState(p).gb*coastWeight(p);gl_FragColor=vec4(h,v,1.0);}
      `,uniforms:{...shared,uPoints:{value:Array.from({length:PROBES},()=>new THREE.Vector4())}},depthTest:false,depthWrite:false});
    this.probeBuf=new Float32Array(PROBES*4);this.probeOut=new Float32Array(PROBES*3);this.probeCount=0;this.probeBusy=false;
  }
  // An inland spawn can keep this solver switched off for hours. Compile
  // its offscreen programs under the loader, not on the first wet depth
  // tile. No simulation steps, wave history writes or probe readbacks.
  warmPrograms(){
    const r=this.r,previous=r.getRenderTarget(),scene=new THREE.Scene();
    for(const material of [this.material,this.foamMaterial,this.probeMaterial]){
      scene.add(new THREE.Mesh(this.quad.geometry,material));
    }
    try{
      r.setRenderTarget(this.velocity);
      return r.compileAsync(scene,this.camera);
    }finally{r.setRenderTarget(previous);}
  }
  pass(material,target){this.quad.material=material;this.r.setRenderTarget(target);this.r.render(this.scene,this.camera);}
  updateBridges(mesh,level,time){
    const u=this.material.uniforms;
    if(!mesh){
      this.bridgeScan=this.bridgeSnapshot=null;
      u.uHasBridges.value=false;
      return;
    }
    if(this.bridgeScan?.scene!==mesh)this.bridgeScan=new SceneWaterObstacles(mesh);
    const {x,y:z}=this.rect;
    const snap=this.bridgeScan.capture(x,z,this.size,time);
    if(snap===this.bridgeSnapshot && x===this.bridgeX && z===this.bridgeZ && level===this.bridgeLevel)return;
    this.bridgeSnapshot=snap;this.bridgeX=x;this.bridgeZ=z;this.bridgeLevel=level;
    u.uHasBridges.value=false;
    if(!snap.shapes.some(s=>s.bounds.min.y<=level&&s.bounds.max.y>=level))return;
    const t=u.uBridgeFaces.value??=new THREE.DataTexture(new Uint8Array(this.n*this.n*2),this.n,this.n,THREE.RGFormat);
    u.uHasBridges.value=bridgeFaces(snap,level,this.n,this.cell,x,z,t.image.data);
    t.needsUpdate=true;
  }
  addSwimmer(x,z,u,v,immersion,stroke){
    const b=this.bathers, i=b.uSwimmerCount.value;
    if(i>=8||!this.ready||!Number.isFinite(x+z+u+v+immersion+stroke))return;
    b.uSwimmers.value[i].set(x,z,u,v);
    b.uStroke.value[i].set(immersion,stroke);
    b.uSwimmerCount.value++;
  }
  surfaceAt(x,z,level){
    let best=9,h=level;
    for(let i=0;i<(this.samplePoints?.length||0);i++){
      const p=this.samplePoints[i],d=(p.x-x)**2+(p.z-z)**2;
      if(d<best){best=d;h=level+this.probeOut[i*3];}
    }
    return h;
  }
  update(cam,dt){
    if(!this.material.uniforms.uDepthRect.value.w){this.bathers.uSwimmerCount.value=0;return;}
    const r=this.r,rt=r.getRenderTarget(),xr=r.xr.enabled,clear=r.autoClear; r.xr.enabled=false;r.autoClear=false;
    try{
      if(this.enabled===false){this.ready=false;this.uniforms.uCoastOn.value=0;this.sampleProbes();return;}
      const reset=!this.ready,snap=this.size/8;this.previous.copy(this.rect);this.rect.set(Math.round(cam.x/snap)*snap-this.size/2,Math.round(cam.z/snap)*snap-this.size/2,this.size,this.cell);
      this.updateBridges(this.bridges,this.seaLevel,this.material.uniforms.uTime.value);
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
    } finally {this.bathers.uSwimmerCount.value=0;r.setRenderTarget(rt);r.xr.enabled=xr;r.autoClear=clear;}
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
  dispose(){this.disposed=true;this.material.uniforms.uBridgeFaces.value?.dispose();for(const t of [...this.states,...this.foamStates,this.velocity,this.probeRT])t.dispose();this.material.dispose();this.foamMaterial.dispose();this.probeMaterial.dispose();this.quad.geometry.dispose();}
}
