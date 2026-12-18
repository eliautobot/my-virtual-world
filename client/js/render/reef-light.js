// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { radiance, localField } from './ocean-radiance.js';
import { canopyGLSL } from './reef-canopy.js';
import { projector, shaft } from './dive-beam.js';

// Water, light shafts, animals and terrain all use the same bent sun ray.
export function wetDirection(source, power, target) {
  const x=source.x/1.333,z=source.z/1.333;
  return target.set(x,Math.sqrt(1-x*x-z*z),z,power);
}
// Before the first dive WebGL still validates shadow sampler bindings.
// A generic empty colour texture is not a legal comparison texture.
const emptyDepth=new THREE.DepthTexture(1,1);
emptyDepth.compareFunction=THREE.LessEqualCompare;
emptyDepth.needsUpdate=true;
export const marine = {
  ...radiance,
  uLamp:{value:0},
  uLure:{value:new THREE.Vector4(0,0,0,0)},
  uLampOrigin:{value:new THREE.Vector3()},
  uLampAxis:{value:new THREE.Vector3(0,0,1)},
  uLampVP:{value:new THREE.Matrix4()},
  uLampDepth:{value:emptyDepth},
  uLampPixel:{value:0},
  uSunRegion:{value:new THREE.Vector4(0,0,1,0)},
  uSunPlane:{value:new THREE.Vector2(0,1)},
  uSunFlux:{value:null},
  uSunColumns:{value:null},
  uDiveSurface:{value:new THREE.Vector2(-100000,0)},
  uWetSun:{value:new THREE.Vector4(0,1,0,1)},
  uGrotto:{value:new THREE.Vector4(0,0,0,0)},
  uGrottoAxis:{value:new THREE.Vector2(0,1)},
  uSkylight:{value:new THREE.Vector4()},
  uRoofTilt:{value:new THREE.Vector3()},
  uCrossRun:{value:[new THREE.Vector4(),new THREE.Vector4()]}
};
export function shadeFrom(site){
  if(!site){marine.uGrotto.value.w=0;return;}
  marine.uGrotto.value.set(site.x,site.base+(site.mega?15:4.13),site.z,site.length);
  marine.uGrottoAxis.value.set(site.sin,site.cos);
  // Trace into an inclined roof, including both side passages. The
  // surveyed 4 m bed grid also supplies the roof's mean grade.
  const h=site.levels;
  const tilt=marine.uRoofTilt.value.set(0,0,0);
  if(h){
    marine.uGrotto.value.y=h[220]-(site.buried?5:4.5);
    const hole=site.well;
    marine.uSkylight.value.set(hole?.u||0,hole?.v||0,site.phase-.5,hole?2.86:0);
    tilt.set((h[325]-h[115])/40,(h[225]-h[215])/40,site.width+7.5);
    for(let i=0;i<2;i++){
      const b=site.branches[i],v=marine.uCrossRun.value[i];
      if(b)v.set(b.origin,b.turn/b.length,b.side*b.length,b.width+6);
      else v.set(0,0,0,0);
    }
  }
}

// Shift into the frame of the refracted sun so each pair of slices follows
// the same ray bundle instead of dissolving between unrelated light maps.
export const lightPlanes=/* glsl */`
float lightDepth(float k){return 1.+k*(1.25+.37*k);}
`;
const transport=lightPlanes+/* glsl */`
uniform sampler2D uSunFlux;
uniform vec4 uSunRegion;
uniform vec2 uSunPlane;
float sunSlice(vec2 uv,float k,float lod){
  vec2 cell=vec2(mod(k,4.),floor(k*.25));
  return textureLod(uSunFlux,(uv+cell)*vec2(.25,.5),lod).r*uSunPlane.y;
}
// Relative irradiance. A flat, unobstructed interface gives about one.
// Beyond the simulated patch resolve to diffuse daylight, never a repeated tile.
float sunDensity(vec3 p,float blur){
  if(uSunRegion.w<=0.)return 1.;
  float d=max(0.,uSunPlane.x-p.y);
  vec2 uv=(surfacePoint(p,d)-uSunRegion.xy)*uSunRegion.w;
  vec2 border=min(uv,1.-uv);
  float inside=min(border.x,border.y)/uSunRegion.w;
  float guard=1.1+d*.078;
  float confidence=smoothstep(guard,guard+3.,inside)*(1.-smoothstep(23.,33.,d));
  if(confidence<=0.)return 1.;
  float k=clamp((sqrt(1.5625+1.48*max(d-1.,0.))-1.25)/.74,0.,7.);
  float a=min(6.,floor(k));
  float t=clamp((d-lightDepth(a))/(lightDepth(a+1.)-lightDepth(a)),0.,1.);
  // Finite solar disc plus water scatter widen each beam with depth.
  float lod=clamp(max(blur,log2(max(1.,.009*d/uSunRegion.z))),0.,2.);
  float flux=mix(sunSlice(uv,a,lod),sunSlice(uv,a+1.,lod),t);
  return mix(1.,flux,confidence);
}
`;

export const scatterField=/* glsl */`
uniform vec4 uWetSun, uGrotto;
uniform vec2 uGrottoAxis;
uniform vec3 uRoofTilt;
uniform vec4 uSkylight;
uniform vec4 uCrossRun[2];
vec2 surfacePoint(vec3 p, float depth) {
  return p.xz + uWetSun.xz*(depth/uWetSun.y);
}
float roofDistance(vec2 q){
  vec2 p=vec2(dot(q,uGrottoAxis),dot(q,vec2(uGrottoAxis.y,-uGrottoAxis.x)));
  vec2 a=abs(p);
  if(uRoofTilt.z==0.)return max(a.x-uGrotto.w,a.y-(uGrotto.w>15.?19.3:5.7));
  float dist=max(a.x-uGrotto.w,a.y-uRoofTilt.z);
  for(int i=0;i<2;i++){
    vec4 b=uCrossRun[i];
    if(b.z*p.y>0.)dist=min(dist,max(a.y-abs(b.z),abs(p.x-b.x-b.y*a.y)-b.w));
  }
  if(uSkylight.w>0.){
    vec2 d=p-uSkylight.xy;
    d.x+=d.y*(uSkylight.z+.046*d.y);
    dist=max(dist,uSkylight.w-length(d*vec2(1.17,.849)));
  }
  return dist;
}
float openWater(vec3 p) {
  if (uGrotto.w<.1) return 1.;
  vec2 grade=uRoofTilt.x*uGrottoAxis+uRoofTilt.y*vec2(uGrottoAxis.y,-uGrottoAxis.x);
  float cover=uGrotto.y-p.y+dot(p.xz-uGrotto.xz,grade);
  if(cover<=0.)return 1.;
  vec2 q=p.xz-uGrotto.xz+uWetSun.xz*(cover/max(.06,uWetSun.y-dot(grade,uWetSun.xz)));
  return smoothstep(-1.15,.45,roofDistance(q));
}
`;

export const caustics=localField+scatterField+transport+projector+/* glsl */`
// Signed contrast darkens areas which gave up light to a neighbouring
// focus. Roll off intense folds rather than clipping out the substrate.
float reefSun(vec3 p) {
  float delta=sunDensity(p,0.)-1.;
  return delta/(1.+.48*abs(delta));
}
`;

// Integrate scattering through a moving field of focused sunlight. March
// only to the first solid or the air boundary, whichever comes first.
// The atmosphere pass supplies the resolved depth and trilinear noise.
export function seaVolume(steps) {
  const volume=shaft.replaceAll('TORCH_STEPS',steps>=18?'12':steps>=12?'9':'6');
  return localField + scatterField + transport + projector + volume + canopyGLSL + /* glsl */`
uniform float oceanDepth, seaClock;
uniform sampler2D uSunColumns;
// One view interval cuts across a strip of the sun field. Resolve its
// length along that strip instead of sampling one moving point. Keep
// fine detail across the shaft; use a wider footprint only if needed.
float sunDensity(vec3 p,vec2 strip){
  if(uSunRegion.w<=0.)return 1.;
  float depth=max(0.,uSunPlane.x-p.y);
  vec2 uv=(surfacePoint(p,depth)-uSunRegion.xy)*uSunRegion.w;
  vec2 edge=min(uv,1.-uv)/uSunRegion.w;
  float guard=1.6+.5*length(strip);
  float confidence=smoothstep(guard,guard+3.8,min(edge.x,edge.y))*(1.-smoothstep(23.,33.,depth));
  if(confidence<=0.)return 1.;
  const int taps=${steps>=12?4:3};
  float lod=clamp(log2(max(.128,length(strip)*(.72/float(taps)))/uSunRegion.z),0.,3.);
  vec2 ds=strip*uSunRegion.w/float(taps);
  float energy=0.;
  for(int j=0;j<taps;j++){
    vec2 q=uv+(float(j)+.5-.5*float(taps))*ds;
    energy+=textureLod(uSunColumns,q,lod).r;
  }
  energy*=uSunPlane.y/float(taps);
  return mix(1.,energy,confidence);
}
vec4 underwaterVolume(vec3 ro, vec3 rd, float hit){
  float travel=min(min(hit,36.),oceanDepth/max(.001,rd.y));
  float mistK=1.-exp(-travel*.078);
  vec3 mid=ro+rd*min(travel*.48,9.);
  float dust=noise3((mid+vec3(.084,-.17,.026)*seaClock)/206.);
  float suspended=.67+.61*dust;
  vec3 glow=lampShaft(ro,rd,travel,suspended);
  // Integrate scattered light locally around a vent or luminous garden.
  // Bound the closest point on the ray by both rock and water surface.
  for(int j=0;j<4;j++){
    vec3 q=uSource[j].xyz-ro;
    float section=clamp(dot(q,rd),0.,travel);
    vec3 diff=q-rd*section;
    float spread=dot(diff,diff)*uSource[j].w;
    float haze=1.-smoothstep(.0,.55,spread);
    glow+=uEmission[j]*(haze*haze*min(.018,.0075*travel)*exp(-.095*section)*suspended);
  }
  float hot=uProvince.w;
  vec3 scatterTint=vec3(.0005,.005,.014)+vec3(.0,.031,.012)*uProvince.x+
    vec3(.003,.004,.021)*uProvince.y+vec3(.009,.002,.014)*uProvince.z;
  float fines=smoothstep(120.,164.,oceanDepth)*(1.-smoothstep(175.,212.,oceanDepth));
  scatterTint=mix(scatterTint,vec3(.006,.017,.021),fines);
  scatterTint*=mix(vec3(1.),vec3(.21,.45,.31),smoothstep(171.,321.,oceanDepth));
  scatterTint=mix(scatterTint,vec3(.021,.003,.004),hot);
  float highAngle=.22+.78*smoothstep(-.7,.87,rd.y);
  glow+=mistK*suspended*scatterTint*(.10+.54*highAngle)*smoothstep(6.,36.,oceanDepth);
  // Use shorter intervals near the eye and integrate the actual beams.
  float stepM=36./${steps}.;
  float align=max(0.,dot(rd,uWetSun.xyz));
  float phase=.285+1.66*pow(align,3.)+2.34*pow(align,18.);
  vec2 crossing=rd.xz-rd.y*uWetSun.xz/uWetSun.y;
  float beams=0., mist=0.;
  for(int i=0;i<${steps};i++){
    // Keep sample positions independent of the sea-plane intersection.
    // Redistributing every sample at that boundary produced horizontal
    // rungs across the light shafts. Clip only the last interval.
    float b0=float(i)*stepM, b1=b0+stepM;
    float start=b0*(.135+.865*b0/36.);
    if(start>=travel)break;
    float span=min(travel,b1*(.135+.865*b1/36.))-start;
    float d=start+.5*span;
    vec3 p=ro+d*rd;
    float depth=max(0.,oceanDepth-d*rd.y);
    float scatter=exp(-.064*depth-(.084+.022*uProvince.x)*d)*openWater(p)*span;
    float flux=sunDensity(p,crossing*span);
    // A near-eye focus fills the view rather than reading as a shaft.
    // Let the diffuse term carry that part and soften peak irradiance.
    float focus=max(0.,.18+1.57*(flux-1.));
    if(canopyPixel>0.)scatter*=1.-.87*canopyShade(p,false);
    beams+=focus/(1.+.42*focus)*smoothstep(.12,3.3,d)*scatter;
    mist+=scatter;
  }
  vec3 shaft=mix(vec3(.19,.67,1.),vec3(.81,1.,.99),align*align);
  shaft=mix(shaft,vec3(.38,.91,.79),.68*uProvince.x);
  vec3 water=mix(vec3(.004,.048,.098),vec3(.011,.103,.077),uProvince.x);
  vec3 color=shaft*(beams*.147+mist*.0056)*phase + water*mist*(.057+.128*max(0.,rd.y));
  return vec4(color*uWetSun.w+glow, min(.14,mist*.012)*uWetSun.w);
}
`;
}
