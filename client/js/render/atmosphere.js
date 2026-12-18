// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Depth-clipped, reduced-resolution 3D density integration. Terrain/biome rules replace fixed mist zones.
// Separate pass: no extra texture units on water/terrain/character materials, no scene depth prepass.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ReefCanopy } from './reef-canopy.js';
import { contactGLSL } from './water-contact.js';
import { boiling,refraction,ventUniforms } from './vent-volume.js';
import { marine, seaVolume } from './reef-light.js';
import { atmosphereState } from '/shared/atmosphere.js';

export const ATMOSPHERE_QUALITY=Object.freeze({
  low:{scale:.3,maxWidth:480,maxHeight:320,cloudSteps:14,fogSteps:8,shadow:false},
  medium:{scale:.4,maxWidth:640,maxHeight:420,cloudSteps:22,fogSteps:12,shadow:true},
  high:{scale:.5,maxWidth:880,maxHeight:560,cloudSteps:32,fogSteps:18,shadow:true},
});
const VERT='in vec3 position;in vec2 uv;out vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0,1);}';
const PREC='precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;precision highp sampler2DArray;';
const RAYS=`
uniform sampler2D tDepth;uniform mat4 invProjection,cameraMatrix;uniform float ortho;
void rayAt(vec2 uv,out vec3 origin,out vec3 direction){
  vec4 a=invProjection*vec4(uv*2.0-1.0,-1,1),b=invProjection*vec4(uv*2.0-1.0,1,1);
  vec3 nearP=(cameraMatrix*vec4(a.xyz/a.w,1)).xyz,farP=(cameraMatrix*vec4(b.xyz/b.w,1)).xyz;
  origin=mix(cameraMatrix[3].xyz,nearP,ortho);direction=normalize(farP-origin);
}
float rayEnd(vec2 uv,vec3 origin){
  float depth=texture(tDepth,uv).r;if(depth>=.9999999)return 16000.0;
  vec4 p=invProjection*vec4(uv*2.0-1.0,depth*2.0-1.0,1);vec3 world=(cameraMatrix*vec4(p.xyz/p.w,1)).xyz;
  return min(16000.0,length(world-origin));
}
float packedDistance(float d){return log2(1.0+d)/16.0;}
`;
const FIELD=`
uniform sampler3D noiseVolume;uniform sampler2DArray environment;
uniform vec4 terrainRects[2];uniform vec2 terrainReady;
uniform vec3 drift,seedOffset,sunDirection,sunColor,horizonColor;
uniform vec4 cloud; // base, top, extinction, coverage
uniform vec4 mist; // radiation amount, layer depth, mountain base, mountain depth
uniform vec4 climate; // mountain extinction, weather fog, sea level, humidity
uniform vec4 lighting; // day, storm, flash, indoor
float noise3(vec3 p){vec3 q=fract(p)*64.0,f=fract(q);f=f*f*(3.0-2.0*f);return texture(noiseVolume,(floor(q)+f+.5)/64.0).r;}
vec4 environmentAt(vec2 p,out float valid){
  vec4 nearRect=terrainRects[0];vec2 nearUV=(p-nearRect.xy)/max(nearRect.z,1.0);
  float edge=min(min(nearUV.x,nearUV.y),min(1.0-nearUV.x,1.0-nearUV.y));
  if(terrainReady.x>=1.0&&edge>=.12){valid=1.0;return texture(environment,vec3((nearUV*(nearRect.w-1.0)+.5)/128.0,0.0));}
  vec4 env=vec4(climate.z,0,.3,1);valid=0.0;
  for(int i=1;i>=0;i--){
    vec4 r=terrainRects[i];vec2 q=(p-r.xy)/max(r.z,1.0);float e=min(min(q.x,q.y),min(1.0-q.x,1.0-q.y));
    float k=smoothstep(.015,.12,e)*(i==0?terrainReady.x:terrainReady.y);
    if(k>.001){vec4 v=texture(environment,vec3((q*(r.w-1.0)+.5)/128.0,float(i)));env=mix(env,v,k);valid=max(valid,k);}
  }
  return env;
}
float cloudDensity(vec3 p){
  float h=(p.y-cloud.x)/max(1.0,cloud.y-cloud.x);if(h<=0.0||h>=1.0)return 0.0;
  vec3 q=p-drift+seedOffset;
  float broad=noise3(vec3(q.x,0.0,q.z)/42000.0);
  float body=noise3(q/16000.0)*.64+noise3(q/7300.0)*.36;
  float shape=broad*.48+body*.52;
  float threshold=mix(.74,.25,cloud.w);
  float bottom=smoothstep(0.0,.13,h),top=1.0-smoothstep(.45+shape*.25,1.0,h);
  float d=max(0.0,(shape-threshold)*3.4)*bottom*top;
  if(d<=0.0)return 0.0; // an empty sample cannot gain density from erosion
  // Eroded edges are part of the 3D field, not a painted layer on the sky.
  d=max(0.0,d-(1.0-noise3(q/3400.0))*.16*(1.0-smoothstep(.2,.65,d)));
  return min(d,1.3)*cloud.z;
}
float fogDensity(vec3 p){
  float valid;vec4 env=environmentAt(p.xz,valid);if(valid<.001)return 0.0;
  float above=p.y-env.x;if(above<0.0)return 0.0;
  float wet=smoothstep(.18,.85,env.z),forest=smoothstep(.1,.85,env.y);
  float ground=mist.x*wet*(.12+.88*forest)*exp(-above/max(8.0,mist.y))*.012;
  ground*=smoothstep(.25,.95,env.w); // cool ground mist settles on sheltered terrain, not vertical cliff faces
  ground*=1.0-smoothstep(mist.y*2.0,mist.y*4.0,above);
  float rise=env.x-climate.z,base=mist.z-climate.z;
  float ridge=smoothstep(max(35.0,base*.2),max(130.0,base*.8),rise);
  float mountain=climate.x*ridge*exp(-pow((p.y-mist.z)/max(40.0,mist.w),2.0))*exp(-above/450.0);
  float weatherFog=climate.y*.0035*exp(-above/max(45.0,mist.y*2.0));
  float potential=ground+mountain+weatherFog;if(potential<1e-6)return 0.0;
  vec3 q=p-drift*.28+seedOffset;
  float banks=smoothstep(.22,.72,noise3(q/12500.0)*.7+noise3(q/4100.0)*.3);
  return potential*banks*smoothstep(0.0,4.0,above)*valid;
}
vec3 fogLight(){return mix(vec3(.035,.047,.073),horizonColor*.78+vec3(.16),lighting.x)*(1.0-lighting.y*.3)+lighting.z*vec3(.65,.75,.9);}
`;
function volumeShader(q){return PREC+RAYS+FIELD+contactGLSL(q.fogSteps>=18?14:q.fogSteps>=12?9:6)+seaVolume(q.fogSteps)+boiling+`
in vec2 vUv;layout(location=0)out vec4 volumeOut;layout(location=1)out vec4 distanceOut;
void main(){
  vec3 ro,rd;rayAt(vUv,ro,rd);float end=rayEnd(vUv,ro);
  if(oceanDepth>0.){
    volumeOut=underwaterVolume(ro,rd,end);
    float occlusion=1., shade=0.;
    if(end<min(32.,oceanDepth/max(.001,rd.y))){
      vec3 hit=ro+rd*end, bounce;
      occlusion=contact(vUv,end,bounce);
      float depth=max(0.,oceanDepth-rd.y*end);
      shade=canopyShade(hit,true)*uWetSun.w*(1.-smoothstep(23.,36.,depth));
      volumeOut.rgb+=bounce*(1.-.5*shade)*occlusion;
    }
    // No kelp shadows at abyssal depth: reuse those two channels for
    // heat strength and its position instead of a third render target.
    vec2 extra=oceanDepth>247.?convection(ro,rd,end,vUv,volumeOut):vec2(shade,0.);
    distanceOut=vec4(packedDistance(end),occlusion,extra);
    return;
  }
  vec4 fog=vec4(0),clouds=vec4(0);float fogMean=0.0,cloudMean=0.0;
  float fogStart=0.0,fogEnd=min(end,3600.0),phase=pow(max(dot(rd,sunDirection),0.0),8.0);
  vec3 fogCol=fogLight()+sunColor*phase*.12*lighting.x;
  // A dry sunny view below the condensation layer needs no terrain/fog texture work at all.
  if(mist.x<.001&&climate.y<.001){
    float lo=mist.z-3.0*mist.w,hi=mist.z+3.0*mist.w;
    if(abs(rd.y)<1e-5){if(ro.y<lo||ro.y>hi)fogEnd=-1.0;}
    else{float a=(lo-ro.y)/rd.y,b=(hi-ro.y)/rd.y;fogStart=max(0.0,min(a,b));fogEnd=min(fogEnd,max(a,b));}
  }
  if(fogEnd>fogStart&&max(terrainReady.x,terrainReady.y)>.001&&max(mist.x,max(climate.x*1000.0,climate.y))>.002){
    for(int i=0;i<${q.fogSteps};i++){
      float a=float(i)/float(${q.fogSteps}),b=float(i+1)/float(${q.fogSteps});
      // More samples at both ends: retain shallow forest layers from ground level AND from above.
      float ta=fogStart+(.5-.5*cos(a*3.14159265))*(fogEnd-fogStart),tb=fogStart+(.5-.5*cos(b*3.14159265))*(fogEnd-fogStart),t=(ta+tb)*.5;
      float density=fogDensity(ro+rd*t)*smoothstep(8.0,28.0,t)*(1.0-lighting.w);
      float alpha=1.0-exp(-density*(tb-ta)),weight=(1.0-fog.a)*alpha;
      fog.rgb+=fogCol*weight;fog.a+=weight;fogMean+=t*weight;if(fog.a>.985)break;
    }
  }
  float begin=0.0,finish=end;
  if(abs(rd.y)<1e-5){if(ro.y<cloud.x||ro.y>cloud.y)finish=-1.0;}
  else{float a=(cloud.x-ro.y)/rd.y,b=(cloud.y-ro.y)/rd.y;begin=max(0.0,min(a,b));finish=min(end,max(a,b));}
  if(finish>begin&&cloud.w>.005){
    float stepSize=(finish-begin)/float(${q.cloudSteps});
    for(int i=0;i<${q.cloudSteps};i++){
      float t=begin+(float(i)+.5)*stepSize;vec3 p=ro+rd*t;float density=cloudDensity(p);
      if(density>.00001){
        float h=clamp((p.y-cloud.x)/(cloud.y-cloud.x),0.0,1.0);
        float shadow=${q.shadow?'(lighting.x>0.0?exp(-cloudDensity(p+sunDirection*180.0)*240.0):1.0)':'mix(.4,1.0,h)'};
        vec3 ambient=mix(vec3(.035,.043,.068),mix(horizonColor,vec3(.95),.62),lighting.x);
        vec3 light=ambient*(.32+.48*h)*(1.0-.32*lighting.y)+sunColor*shadow*(.35+phase*.7)*lighting.x*(1.0-.45*lighting.y)+lighting.z*vec3(.9,1.0,1.2);
        float alpha=1.0-exp(-density*stepSize),weight=(1.0-clouds.a)*alpha;
        clouds.rgb+=light*weight;clouds.a+=weight;cloudMean+=t*weight;if(clouds.a>.99)break;
      }
    }
  }
  fogMean/=max(fog.a,.0001);cloudMean/=max(clouds.a,.0001);
  volumeOut=fogMean<cloudMean?vec4(fog.rgb+clouds.rgb*(1.0-fog.a),fog.a+clouds.a*(1.0-fog.a)):vec4(clouds.rgb+fog.rgb*(1.0-clouds.a),clouds.a+fog.a*(1.0-clouds.a));
  distanceOut=vec4(packedDistance(end),0,0,1);
}`;}
const COMPOSITE=PREC+RAYS+`
uniform float oceanDepth;
uniform sampler2D tDiffuse,tVolume,tVolumeDepth;uniform vec2 volumeSize;uniform float volumeEnabled;
${refraction}
in vec2 vUv;out vec4 outColor;
void main(){
  if(volumeEnabled<.5){outColor=texture(tDiffuse,vUv);return;}
  vec3 ro,rd;rayAt(vUv,ro,rd);
  float hit=rayEnd(vUv,ro),d=packedDistance(hit);
  // Compare lengths of water, not kilometres of empty space behind it.
  // A distant frond and the far plane see the same complete sun path.
  // Keep the full hit distance for heat refraction in the vent fields.
  float reach=min(36.,oceanDepth/max(.001,rd.y));
  float cap=oceanDepth>0. && oceanDepth<=247. ? packedDistance(reach) : 1.;
  vec2 p=vUv*volumeSize-.5,base=floor(p),f=fract(p);vec4 sum=vec4(0);float weights=0.0;
  vec4 nearby=vec4(0.);float nearDepth=0.;
  vec2 shadow=vec2(0.); vec2 hotPath=vec2(0.);
  for(int j=0;j<2;j++)for(int i=0;i<2;i++){
    vec2 offset=vec2(float(i),float(j)),uv=(base+offset+.5)/volumeSize;
    vec4 bounds=texture(tVolumeDepth,uv);
    float delta=abs(min(bounds.r,cap)-min(d,cap));
    float area=(i==0?1.0-f.x:f.x)*(j==0?1.0-f.y:f.y);
    float w=area*exp(-delta*170.0);
    vec4 tap=texture(tVolume,uv);
    nearby+=area*tap;
    nearDepth+=area*min(bounds.r,cap);
    sum+=tap*w;weights+=w;shadow+=bounds.gb*w;
    hotPath+=vec2(bounds.b,bounds.b*bounds.a)*w;
  }
  vec4 volume=weights>.002?sum/weights:vec4(0);vec2 st=vUv;
  // A subpixel blade or fish can miss all four coarse depth samples.
  // Recover just the in-scattered light from those same taps, not their
  // shadow or refractive offset. Attenuate it for nearer silhouettes so
  // distant haze cannot wash over a hand or a line close to the eye.
  if(oceanDepth>0. && weights<.035){
    float path=min(hit,reach);
    float ref=min(reach,exp2(nearDepth*16.)-1.);
    float portion=(1.-exp(-.11*path))/max(.0001,1.-exp(-.11*ref));
    volume=mix(nearby*min(1.,portion),volume,smoothstep(.002,.035,weights));
  }
  if(oceanDepth>247.){
    shadow.y=0.;
    if(weights>.002 && hotPath.x>.001)
      st=bentSample(vUv,ro,rd,d,vec2(hotPath.x/weights,hotPath.y/hotPath.x));
  }
  vec4 scene=texture(tDiffuse,st);
  if(oceanDepth>0. && weights>.002){
    shadow/=weights;
    // Occluded sun leaves cooler diffuse sky light. Preserve emission.
    vec3 tint=vec3(1.)-vec3(.83,.67,.48)*shadow.y;
    float hot=smoothstep(.41,1.6,max(max(scene.r,scene.g),scene.b));
    scene.rgb*=mix(tint*shadow.x,vec3(1.),hot*.66);
  }
  outColor=vec4(scene.rgb*(1.0-volume.a)+volume.rgb,scene.a);
}`;
function noiseTexture(){
  const n=64,data=new Uint8Array(n*n*n);let state=0x71c39ab5;
  for(let i=0;i<data.length;i++){state^=state<<13;state^=state>>>17;state^=state<<5;data[i]=state>>>24;}
  const t=new THREE.Data3DTexture(data,n,n,n);t.format=THREE.RedFormat;t.type=THREE.UnsignedByteType;t.minFilter=t.magFilter=THREE.LinearFilter;
  t.wrapS=t.wrapT=t.wrapR=THREE.RepeatWrapping;t.unpackAlignment=1;t.needsUpdate=true;return t;
}

export class AtmospherePass extends Pass{
  constructor(stage){
    super();this.stage=stage;this.q=ATMOSPHERE_QUALITY[stage.q.name]||ATMOSPHERE_QUALITY.high;this.needsSwap=true;
    this.noise=noiseTexture();this.environment=new THREE.DataArrayTexture(new Uint16Array(128*128*2*4),128,128,2);
    Object.assign(this.environment,{format:THREE.RGBAFormat,type:THREE.HalfFloatType,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,unpackAlignment:1});this.environment.needsUpdate=true;
    this.mapEpoch=-1;this.mapPending=false;this.centres=[null,null];this.requested=[false,false];this.seed=0;
    this.canopy=new ReefCanopy(stage.q.name);
    this.u={...marine,...ventUniforms,...this.canopy.uniforms,tLit:{value:null},oceanDepth:{value:0},seaClock:{value:0},tDepth:{value:null},invProjection:{value:new THREE.Matrix4()},cameraMatrix:{value:new THREE.Matrix4()},ortho:{value:0},noiseVolume:{value:this.noise},environment:{value:this.environment},terrainRects:{value:[new THREE.Vector4(),new THREE.Vector4()]},terrainReady:{value:new THREE.Vector2()},drift:{value:new THREE.Vector3()},seedOffset:{value:new THREE.Vector3()},sunDirection:{value:new THREE.Vector3(0,1,0)},sunColor:{value:new THREE.Color()},horizonColor:{value:new THREE.Color()},cloud:{value:new THREE.Vector4()},mist:{value:new THREE.Vector4()},climate:{value:new THREE.Vector4()},lighting:{value:new THREE.Vector4()}};
    const hdr=stage.hdr??(stage.renderer.extensions.has('EXT_color_buffer_float')||stage.renderer.extensions.has('EXT_color_buffer_half_float'));
    const type=hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
    this.target=new THREE.WebGLRenderTarget(2,2,{type,format:THREE.RGBAFormat,count:2,depthBuffer:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
    this.volumeMaterial=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:PREC+VERT,fragmentShader:volumeShader(this.q),uniforms:this.u,depthTest:false,depthWrite:false});
    this.compositeMaterial=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:PREC+VERT,fragmentShader:COMPOSITE,uniforms:{...this.u,tDiffuse:{value:null},volumeEnabled:{value:1},tVolume:{value:this.target.textures[0]},tVolumeDepth:{value:this.target.textures[1]},volumeSize:{value:new THREE.Vector2(2,2)}},depthTest:false,depthWrite:false});
    this.quad=new FullScreenQuad(this.volumeMaterial);this.setSize(innerWidth*stage.q.pr,innerHeight*stage.q.pr);
  }
  setTerrain(terrain){
    this.terrain=terrain;this.mapEpoch=-1;this.centres=[null,null];this.requested=[false,false];this.mapRetryAt=0;this.u.terrainReady.value.set(0,0);
    let h=2166136261;for(const c of String(terrain.params.seed??'world'))h=Math.imul(h^c.charCodeAt(0),16777619);
    this.u.seedOffset.value.set((h>>>0)%16384,((h>>>8)&255)*23,((h>>>16)&65535)%16384);
  }
  setMap(layer,m){
    if(m.n<2||m.n>128||m.px.length!==m.n*m.n*4)return;
    const dst=this.environment.image.data,base=layer*128*128*4;
    for(let j=0;j<m.n;j++)for(let i=0;i<m.n*4;i++)dst[base+j*128*4+i]=THREE.DataUtils.toHalfFloat(m.px[j*m.n*4+i]);
    (this.mapStats??=[])[layer]={ms:m.ms??0,n:m.n,bytes:m.px.byteLength};
    this.environment.addLayerUpdate(layer);this.environment.needsUpdate=true;
    this.u.terrainRects.value[layer].set(m.x0,m.z0,m.size,m.n);this.centres[layer]=[m.x0+m.size/2,m.z0+m.size/2];this.requested[layer]=true;
  }
  updateMaps(dt){
    const terrain=this.terrain;if(!terrain||this.disposed||this.suspendMaps)return;
    if(this.mapEpoch!==terrain.epoch){this.mapEpoch=terrain.epoch;this.centres=[null,null];} // keep the last cache until its edited replacement arrives
    const ready=this.u.terrainReady.value;ready.x=Math.min(1,ready.x+(this.requested[0]?dt*.8:0));ready.y=Math.min(1,ready.y+(this.requested[1]?dt*.8:0));
    if(this.mapPending||performance.now()<(this.mapRetryAt||0))return;
    const busy=terrain.pending?.size||terrain.ready?.length||terrain.detailReady?.length;
    if(busy){this.mapDeferSince??=performance.now();if(performance.now()-this.mapDeferSince<1500)return;}else this.mapDeferSince=undefined;
    const cam=this.stage.camera.position;
    for(let layer=0;layer<2;layer++){
      const size=layer===0?3072:16384,n=layer===0?97:128,snap=size/(n-1)*(layer===0?12:16),centre=this.centres[layer];
      if(centre&&Math.abs(cam.x-centre[0])<snap&&Math.abs(cam.z-centre[1])<snap)continue;
      const epoch=this.mapEpoch,requestTerrain=terrain;this.mapPending=true;
      const x0=Math.round(cam.x/snap)*snap-size/2,z0=Math.round(cam.z/snap)*snap-size/2;
      terrain.atmosphereMap({x0,z0,size,n}).then(m=>{if(!this.disposed&&this.terrain===requestTerrain&&epoch===terrain.epoch)this.setMap(layer,m);},e=>{if(!this.disposed&&this.terrain===requestTerrain&&epoch===terrain.epoch){this.mapRetryAt=performance.now()+5000;console.warn('[atmosphere] terrain cache unavailable:',e.message);}}).finally(()=>{this.mapPending=false;});break;
    }
  }
  update(hour,t){
    const stage=this.stage,dt=this.lastTime===undefined?0:Math.max(0,Math.min(.1,t-this.lastTime));this.lastTime=t;
    const sea=this.terrain?.params.seaLevel??0,state=this.state=atmosphereState({hour,weather:stage.weather,seaLevel:sea}),u=this.u;
    const storm=Math.max(0,Math.min(1,stage.weather.storm||0));
    u.cloud.value.set(state.cloudBase,state.cloudTop,state.cloudDensity*(1.28-.23*storm),state.coverage);
    u.mist.value.set(state.mist,state.mistDepth,state.mountainBase,state.mountainDepth);
    u.climate.value.set(state.mountainDensity,Math.max(0,Math.min(1,stage.weather.fog||0)),sea,state.humidity);
    const W=stage.weather,wind=W.wind||{dir:0,speed:3},speed=Math.max(0,Math.min(40,Number.isFinite(wind.speed)?wind.speed:3)),dir=Number.isFinite(wind.dir)?wind.dir:0;
    u.drift.value.x+=Math.cos(dir)*speed*dt;u.drift.value.z+=Math.sin(dir)*speed*dt;u.drift.value.y+=dt*(.4+.7*(W.storm||0));
    u.sunDirection.value.copy(stage.skyU.uSunDir.value);u.sunColor.value.copy(stage.skyU.uSunCol.value);u.horizonColor.value.copy(stage.skyU.uHorizon.value);
    u.lighting.value.set(stage.state.day,W.storm||0,W.flash||0,0);u.seaClock.value=t;
    u.oceanDepth.value=stage.under?.kind==='sea'?stage.under.depth:0;
    this.enabled=!stage.under||u.oceanDepth.value>0;this.updateMaps(dt);
  }
  setSize(width,height){const s=Math.min(this.q.scale,this.q.maxWidth/width,this.q.maxHeight/height),w=Math.max(2,Math.ceil(width*s)),h=Math.max(2,Math.ceil(height*s));this.target.setSize(w,h);this.compositeMaterial.uniforms.volumeSize.value.set(w,h);}
  render(renderer,writeBuffer,readBuffer){
    const camera=this.stage.camera;camera.updateMatrixWorld();this.u.invProjection.value.copy(camera.projectionMatrixInverse);this.u.cameraMatrix.value.copy(camera.matrixWorld);this.u.ortho.value=camera.isOrthographicCamera?1:0;this.u.tDepth.value=readBuffer.depthTexture;
    if(!readBuffer.depthTexture)throw new Error('Atmosphere requires the scene depth texture');
    this.u.tLit.value=readBuffer.texture;
    this.u.canopyPixel.value=0;
    if(this.u.oceanDepth.value>0)this.canopy.render(renderer);
    if(this.enabled){this.quad.material=this.volumeMaterial;renderer.setRenderTarget(this.target);this.quad.render(renderer);}
    this.compositeMaterial.uniforms.volumeEnabled.value=this.enabled?1:0;
    this.compositeMaterial.uniforms.tDiffuse.value=readBuffer.texture;this.quad.material=this.compositeMaterial;renderer.setRenderTarget(this.renderToScreen?null:writeBuffer);this.quad.render(renderer);
  }
  dispose(){this.disposed=true;this.canopy.dispose();this.target.dispose();this.noise.dispose();this.environment.dispose();this.volumeMaterial.dispose();this.compositeMaterial.dispose();this.quad.dispose();}
}

/** AA belongs to scene geometry, not fullscreen tone/fog/bloom quads. One reusable scene target replaces two
 * multisampled composer buffers; compositing writes straight into a color-only post buffer, without a copy pass. */
export class AtmosphereRenderPass extends RenderPass {
  constructor(stage,target){super(stage.scene,stage.camera);this.stage=stage;this.target=target;this.needsSwap=true;}
  setSize(w,h){this.target.setSize(w,h);this.stage.atmosphere.setSize(w,h);}
  render(renderer,writeBuffer,readBuffer){
    const screen=this.renderToScreen;this.renderToScreen=false;
    try{super.render(renderer,writeBuffer,this.target);}finally{this.renderToScreen=screen;}
    const atmosphere=this.stage.atmosphere,prior=atmosphere.renderToScreen;
    atmosphere.renderToScreen=screen;
    try{atmosphere.render(renderer,writeBuffer,this.target);}finally{atmosphere.renderToScreen=prior;}
  }
  dispose(){this.target.dispose();this.stage.atmosphere.dispose();}
}
