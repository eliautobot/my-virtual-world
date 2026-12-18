// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A single inland surface contract: conservative hydraulic shape, band-limited
// wind/detail normals, material-carried foam, and scene-linear dielectric optics.
import * as THREE from 'three';
import {GU} from './scene.js';
import {WATER_GLSL,WATER_COMPOSITE,waterOutput} from './water-optics.js';
import {OCEAN_GLSL} from './ocean-fft.js';
import {GERSTNER_GLSL} from './water-wavefield.js';
import {MARKS_U,MARKS_GLSL} from './water-marks.js';
import {withUnderside} from './water.js';
import {FLOW_GLSL} from './water-flow.js';
import {NO_RIVER_FLUID,RIVER_FLUID_GLSL} from './river-fluid.js';
import {INLAND_DETAIL_GLSL} from './inland-surface-detail.js';
import {RIVER_DETAIL_GLSL} from './river-surface-detail.js';
import {RIPPLE_U,RIPPLE_GLSL} from './water-disturbances.js';
import {INLAND_OPTICS_GLSL} from './inland-optics.js';
import {INLAND_OPTICS_UNIFORMS} from './inland-capture.js';
import {INLAND_RESOLUTION_GLSL} from './inland-resolution.js';
import {applyWaterShaderBudget} from './water-shader-budget.js';
const VERTEX=/* glsl */`
#include <begin_vertex>
vec3 wp=(modelMatrix*vec4(position,1)).xyz;vBed=aBed;vBaseLevel=wp.y;vSeaMix=aSeaMix;vJoin=aJoin*(1.-aSeaMix);
vStone=aRock.xyz;vRiver=aRiver;vFlow=aFlow;vRUv=uv;
#ifdef INLAND_RIVER
 vec3 baseNormal=normalize(transpose(mat3(viewMatrix))*(normalMatrix*normal));vMeanSlope=-baseNormal.xz/max(baseNormal.y,.1);
#else
 vMeanSlope=vec2(0);
#endif
vec2 sampleP=wp.xz;float h=0.;vec4 meta=rfRead(uRiverFluidMeta,wp.xz);float hydraulicWeight=rfWeight(wp.xz,wp.y,meta);
#ifndef INLAND_RIVER
 float footprint=inlandGeometryFootprint(wp.xz,hydraulicWeight);
 h=inlandWindHeight(wp.xz,footprint,sampleP);float cap=max(.001,-aBed*.45);h=cap*tanh(h/cap)*(1.-aRiver.z);
#endif
h+=rfRead(uRiverFluid,wp.xz).r*hydraulicWeight;
h+=rippleAt(wp.xz,wp.y).r*smoothstep(.02,.35,h-aBed)*(1.-hydraulicWeight);
#ifdef INLAND_RIVER
 h*=vJoin;
#endif
transformed.y+=h;vLap=h;vSampleP=sampleP;
`;
const FRAGMENT=/* glsl */`
#include <color_fragment>
float dep=max(0.,vLap-vBed),px=length(fwidth(vRelativeWaterXZ));
float wEdge=smoothstep(0.,clamp(fwidth(dep),.008,.06),dep);
#ifdef INLAND_RIVER
 // The softer margins mix first. Scale the entire premultiplied result
 // (including foam and reflected light), not just its transparency.
 float margin=smoothstep(.15,1.2,abs(vRiver.x));
 wEdge*=(1.-vSeaMix)*(1.-margin*vSeaMix);
#endif
vec4 fluidState=rfRead(uRiverFluid,vWaterPos.xz),fluidMeta=rfRead(uRiverFluidMeta,vWaterPos.xz);
float fluidWeight=rfWeight(vWaterPos.xz,vBaseLevel,fluidMeta);
vec2 wx=dFdx(vRelativeWaterXZ),wy=dFdy(vRelativeWaterXZ);float det=wx.x*wy.y-wx.y*wy.x;
vec2 baseSlope=vMeanSlope;
vec2 slope=baseSlope+rfSlope(vWaterPos.xz)*fluidWeight*vJoin,stretch=vec2(0);float caps=0.;
vec2 sampleP=vWaterPos.xz;
#ifndef INLAND_RIVER
 #ifdef INLAND_FFT
  // Reconstruct fine wave coordinates per pixel, never across large triangles.
  sampleP-=ocDisp(sampleP,px).xz;
 #endif
#endif
#ifdef INLAND_RIVER
 vec2 along=normalize(vFlow.xy+vec2(.00001,0));
 vec2 referenceVelocity=along*riverSpeed(vRiver.z)*riverVelocityFactor(vRUv.x*6.,vRiver.y);
#else
 vec2 windSlope=vec2(0);
 #ifdef INLAND_FFT
  ocSurf(sampleP,px,windSlope,stretch,caps);windSlope/=max(vec2(.35),vec2(1)+stretch);
 #else
  vec3 wn;float wc;gerstnerFiltered(sampleP,px,wn,wc);windSlope=-wn.xz/max(wn.y,.35);caps=wc;
 #endif
 slope+=windSlope*smoothstep(.005,.16,dep)*(1.-vRiver.z);
 vec2 referenceVelocity=vec2(0);
#endif
vec2 localVelocity=inlandAroundStone(mix(referenceVelocity,fluidState.gb,fluidWeight),vStone);
float blend=rfDetailBlend(uRiverFlowTime);vec2 hd=vec2(0);
vec4 history=rfRead(uRiverFlow,vWaterPos.xz)/max(fluidMeta.a,.000001);
vec2 qA=rfDetailOrigin(vWaterPos.xz,history.xy,uRiverFlowTime,0.),qB=rfDetailOrigin(vWaterPos.xz,history.zw,uRiverFlowTime,3.);
// Differentiate small camera-relative coordinates, not kilometre-valued phases.
vec2 qRelA=vRelativeWaterXZ+history.xy,qRelB=vRelativeWaterXZ+history.zw;
vec2 qaX=dFdx(qRelA),qaY=dFdy(qRelA),qbX=dFdx(qRelB),qbY=dFdy(qRelB);
float pxA=length(abs(qaX)+abs(qaY)),pxB=length(abs(qbX)+abs(qbY));
if(fluidWeight>.001){
 vec2 gA=rfMicroSurface(qA,uTime,pxA,dep).yz,gB=rfMicroSurface(qB,uTime,pxB,dep).yz;
 hd=mix(vec2(dot(gB,qbX),dot(gB,qbY)),vec2(dot(gA,qaX),dot(gA,qaY)),blend)/sqrt(blend*blend+(1.-blend)*(1.-blend));

}
#ifdef INLAND_RIVER
 float shortClock=uTime*4.;
 float fallbackBlend=rfDetailBlend(shortClock);
 vec2 offsetA=-referenceVelocity*(.25*mod(shortClock,6.)),offsetB=-referenceVelocity*(.25*mod(shortClock+3.,6.));
 vec2 pA=rfDetailOrigin(vWaterPos.xz,offsetA,shortClock,0.),pB=rfDetailOrigin(vWaterPos.xz,offsetB,shortClock,3.);
 vec2 faX=dFdx(vRelativeWaterXZ+offsetA),faY=dFdy(vRelativeWaterXZ+offsetA),fbX=dFdx(vRelativeWaterXZ+offsetB),fbY=dFdy(vRelativeWaterXZ+offsetB);
 float fallbackPxA=length(abs(faX)+abs(faY)),fallbackPxB=length(abs(fbX)+abs(fbY));
 if(fluidWeight<.999){
  vec2 gA=rfMicroSurface(pA,uTime,fallbackPxA,dep).yz,gB=rfMicroSurface(pB,uTime,fallbackPxB,dep).yz;
  vec2 farDh=mix(vec2(dot(gB,fbX),dot(gB,fbY)),vec2(dot(gA,faX),dot(gA,faY)),fallbackBlend)/sqrt(fallbackBlend*fallbackBlend+(1.-fallbackBlend)*(1.-fallbackBlend));
  hd=mix(farDh,hd,fluidWeight);
 }
#endif
vec2 detailSlope=abs(det)>1e-8?vec2(wy.y*hd.x-wx.y*hd.y,wx.x*hd.y-wy.x*hd.x)/det:vec2(0);
// Bound steepness as a packet overturns instead of letting the history
// Jacobian turn a one-cell shear into a sharp, straight specular edge.
detailSlope*=inversesqrt(1.+dot(detailSlope,detailSlope)*32.);
vec2 chop=inlandWindChop(vWaterPos.xz,uTime,px,dep);
float windEnergy=clamp(length(uWind.xz)*.18,0.,1.);
// Wind roughens a quiet river; actual shear/breaking adds local surface energy.
// These unresolved waves are normal-only, not volume, discharge or hull motion.
float shear=length(dFdx(fluidState.gb))/max(length(wx),.05)+length(dFdy(fluidState.gb))/max(length(wy),.05);
float detailEnergy=clamp(.15+length(uWind.xz)*.09+shear*.13+fluidMeta.r*.5,.15,1.2);
#ifdef INLAND_RIVER
 slope+=(detailSlope*detailEnergy+chop*(.27+.32*windEnergy))*vJoin;
#else
 vec2 openWater=detailSlope*min(.65,shear*.12+fluidMeta.r*.6)*fluidWeight+chop*(.23*windEnergy+.38*fluidMeta.r*fluidWeight);
 slope+=mix(openWater,detailSlope*detailEnergy+chop*(.27+.32*windEnergy),vRiver.z);
#endif
slope+=rippleAt(vWaterPos.xz,vBaseLevel).gb*smoothstep(.02,.35,dep)*vJoin*(1.-fluidWeight);
float mkF,mkA;vec2 mkS;mkAt(vWaterPos.xz,mkF,mkA,mkS);slope+=mkS;
float bodyFoam=mkBody(vWaterPos.xz,vBaseLevel,px,uTime,slope);
vec3 waterNormal=normalize(vec3(-slope.x,1.,-slope.y));
// No ubiquitous scrolling white stripes: concentration is born from energetic
// compression, advected by the conservative flux, then stretched and decayed.
float wFoam=inlandFroth(vWaterPos.xz,localVelocity,uRiverFlowTime,px,fluidMeta.r*fluidWeight);
#ifndef INLAND_RIVER
 wFoam=max(wFoam,smoothstep(.35,.85,caps)*.18);
#endif
wFoam=clamp(max(wFoam,max(bodyFoam,mkFoam(vWaterPos.xz,mkF,px,uTime,mkA,vBaseLevel))),0.,1.);
float sediment=mix(uRiverSediment*.2,fluidState.a,fluidWeight);
float baseOpacity=waterOpacity(dep,normalize(cameraPosition-vWaterPos).y,1.);
float wBody=max(baseOpacity,max(wFoam*.95,mkA*.6));
vec3 body=waterBody(dep,1.);diffuseColor.rgb=mix(body,vec3(.82,.86,.84),wFoam);
`;
const OPTICAL=/* glsl */`
// Evaluate the ray cone before any discard or divergent depth search.
vec3 incidentRay = uInlandOptOrtho > .5 ? vec3(0,0,-1) : -normalize(vViewPosition);
float mirrorSpread = length(fwidth(reflect(incidentRay,normal)));
// All derivative-dependent shading/BRDF work is complete before clipping.
if(wEdge<.0001||mkDry(vWaterPos))discard;
#ifndef INLAND_RIVER
 if(vRiver.x>.6 && vRiver.y>.85)discard;
#endif
#ifdef INLAND_RIVER
 // Apply before either optical path; do not dim foam, local reflections,
 // other water bodies or the scene's bloom settings.
 reflectedLight.directSpecular=inlandSunHighlight(reflectedLight.directSpecular);
 totalSpecular=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
#endif
vec3 opticalTransmission,localReflection;float reflectionConfidence;
vec3 extinction=vec3(.18,.055,.035)+max(0.,sediment)*vec3(.55,.42,.25);
vec3 scattering=vec3(.012,.065,.047)*(.08+.92*uWDay);
bool captured=inlandOptics(-vViewPosition,normal,vWaterPos.y,extinction,scattering,opticalTransmission,localReflection,reflectionConfidence,mirrorSpread);
if(uInlandOptValid>.5){
 // At subpixel shorelines there may be no valid refracted receiver.
 // Fall back to the visible bed through the same optical thickness,
 // not an opaque dark deep-water pixel.
 vec3 pass=captured?vec3(0):inlandOptBeer(extinction,dep/max(.45,abs(normalize(cameraPosition-vWaterPos).y)));
 if(!captured)opticalTransmission=scattering*(1.-pass);
 float nv=clamp(dot(normal,normalize(geometryViewDir)),0.,1.);
 float fresnel=inlandOptFresnel(nv);
 float localWeight=reflectionConfidence*(1.-smoothstep(.10,.5,roughnessFactor))*(1.-.58*smoothstep(.05,.48,px));
 vec3 indirect=mix(reflectedLight.indirectSpecular,localReflection*fresnel,localWeight);
 vec3 clearWater=opticalTransmission*(1.-fresnel)+reflectedLight.directSpecular+indirect;
 vec3 foamLight=totalDiffuse*vec3(.82,.86,.84)/max(diffuseColor.rgb,vec3(.001))+totalSpecular;
 vec3 radiance=mix(clearWater,foamLight,wFoam);
 #if defined(TONE_MAPPING)
  radiance=toneMapping(radiance);
 #endif
 radiance=linearToOutputTexel(vec4(radiance,1.)).rgb;
 float coverage=1.-dot(pass,vec3(.213,.715,.072))*(1.-fresnel)*(1.-wFoam);
 gl_FragColor=captured?vec4(radiance*wEdge,wEdge):vec4(radiance*wEdge,coverage*wEdge);
}else{
`;

export function inlandWater(kind='lake',field=null,fluid=null){
 const river=kind==='river',fft=!!field?.waves;
 const m=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.06,metalness:0,ior:1.333,transparent:true,premultipliedAlpha:true,depthWrite:true,envMapIntensity:1});
 m.defines={...(river?{INLAND_RIVER:1}:{}),...(fft?{INLAND_FFT:1}:{})};
 m.defaultAttributeValues={...m.defaultAttributeValues,aJoin:[1],aSeaMix:[0],aRiver:[0,1,0],aFlow:[1,0,0],aRock:[0,0,0,0]};m.userData.inlandWater=true;
 const decl='uniform float uTime,uWaveH;uniform vec4 uWind;\n';
 const fields=RIVER_FLUID_GLSL+INLAND_RESOLUTION_GLSL+RIPPLE_GLSL+decl+(fft?OCEAN_GLSL:GERSTNER_GLSL);
 const wind=fft?'vec3 inlandWind(vec2 p,float px){return ocDisp(p,px);}\n':'vec3 inlandWind(vec2 p,float px){vec3 n;float c;return gerstnerFiltered(p,px,n,c);}\n';
 const height='float inlandWindHeight(vec2 p,float px,out vec2 sampleP){sampleP=p;for(int i=0;i<3;i++)sampleP=p-inlandWind(sampleP,px).xz;return inlandWind(sampleP,px).y;}\n';
 const vary='varying float vBed,vLap,vBaseLevel,vJoin,vSeaMix;varying vec3 vWaterPos,vRiver,vFlow,vStone;varying vec2 vSampleP,vRUv,vRelativeWaterXZ,vMeanSlope;\n';
 m.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,MARKS_U,RIPPLE_U,fluid?.uniforms||NO_RIVER_FLUID,INLAND_OPTICS_UNIFORMS,field?.uniforms||{uTime:GU.uTime,uWind:GU.uWind,uWaveH:{value:.065},uRiverSediment:{value:.04},uWaveLength:{value:18}},{uWDay:GU.uDay});
  sh.vertexShader=fields+wind+height+vary+'attribute float aBed,aJoin,aSeaMix;attribute vec3 aRiver,aFlow;attribute vec4 aRock;\n'+sh.vertexShader.replace('#include <begin_vertex>',VERTEX).replace('#include <project_vertex>','#include <project_vertex>\nvWaterPos=(modelMatrix*vec4(transformed,1)).xyz;vRelativeWaterXZ=vWaterPos.xz-cameraPosition.xz;');
  sh.fragmentShader=fields+FLOW_GLSL+RIVER_DETAIL_GLSL+WATER_GLSL+MARKS_GLSL+INLAND_DETAIL_GLSL+INLAND_OPTICS_GLSL+vary+'uniform float uWDay,uRiverSediment;\n'+sh.fragmentShader.replace('#include <color_fragment>',FRAGMENT).replace('#include <normal_fragment_maps>','normal=normalize((viewMatrix*vec4(waterNormal,0)).xyz);').replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=.068+min(.15,px*.3)+wFoam*.55;');
  waterOutput(sh);sh.fragmentShader=sh.fragmentShader.replace(WATER_COMPOSITE,OPTICAL+WATER_COMPOSITE+'\n}');
 };
 m.customProgramCacheKey=()=>['inland-single-surface-mobile-v3',kind,fft].join('-');
 withUnderside(m,'vWaterPos');
 const compile=m.onBeforeCompile,key=m.customProgramCacheKey();
 m.onBeforeCompile=(shader,renderer)=>{
  compile.call(m,shader,renderer);
  applyWaterShaderBudget(shader,renderer);
 };
 m.customProgramCacheKey=()=>key+'-fragment-budget-v1';
 return m;
}
