// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

// Water, light shafts, animals and terrain all use the same bent sun ray.
export function wetDirection(source, power, target) {
  const x=source.x/1.333,z=source.z/1.333;
  return target.set(x,Math.sqrt(1-x*x-z*z),z,power);
}
export const marine = {
  uLamp:{value:0},
  uDiveSurface:{value:new THREE.Vector2(-100000,0)},
  uWetSun:{value:new THREE.Vector4(0,1,0,1)},
  uGrotto:{value:new THREE.Vector4(0,0,0,0)},
  uGrottoAxis:{value:new THREE.Vector2(0,1)}
};
export function shadeFrom(site){
  if(!site){marine.uGrotto.value.w=0;return;}
  marine.uGrotto.value.set(site.x,site.base+(site.mega?15:4.13),site.z,site.length);
  marine.uGrottoAxis.value.set(site.sin,site.cos);
}

export const scatterField=/* glsl */`
uniform vec4 uWetSun, uGrotto;
uniform vec2 uGrottoAxis;
vec2 surfacePoint(vec3 p, float depth) {
  return p.xz + uWetSun.xz*(depth/uWetSun.y);
}
float openWater(vec3 p) {
  if (uGrotto.w<.1 || p.y>uGrotto.y) return 1.;
  vec2 q=surfacePoint(p,uGrotto.y-p.y)-uGrotto.xz;
  vec2 a=abs(vec2(dot(q,uGrottoAxis),dot(q,vec2(uGrottoAxis.y,-uGrottoAxis.x))));
  return smoothstep(-1.15,.45,max(a.x-uGrotto.w,a.y-(uGrotto.w>15.?19.3:5.7)));
}
`;

// Broad bands modulate the fine crossing folds so no uniform grid covers the floor.
export const caustics=scatterField+/* glsl */`
uniform float uLamp;
// Warm lamp in the centre of the view, with a wide area of spill.
float headlamp(vec3 wp) {
  vec3 p=(viewMatrix*vec4(wp,1.)).xyz;
  float d=max(.01,length(p));
  float cone=smoothstep(.73,.993,-p.z/d);
  return uLamp*(.24+.76*cone)/(1.+d*d*.014)*(1.-smoothstep(17.,35.,d));
}
float reefSun(vec2 p, float t) {
  float patchLight=.65+.35*sin(p.x*.82+p.y*.51+t*.57);
  p += .27*sin(2.2*p.yx+t*.73)+.32*cos(p*.8-t*.52);
  vec2 f = sin(4.17*p + 1.97*sin(p.yx*2.14+t*.48) + t*.63);
  float a = abs(f.x + .82*f.y + .45*sin(5.0*(p.x-p.y)-t*.75));
  float b = abs(f.y - .73*f.x + .7*cos(4.2*(p.x+.7*p.y)+t*.35));
  return (.75*exp(-a*8.)+.64*exp(-b*10.))*patchLight;
}
`;

// Integrate scattering through a moving field of focused sunlight. March
// only to the first solid or the air boundary, whichever comes first.
// The atmosphere pass supplies the resolved depth and trilinear noise.
export function seaVolume(steps) {
  return scatterField + /* glsl */`
uniform float oceanDepth, seaClock, uLamp;
vec4 underwaterVolume(vec3 ro, vec3 rd, float hit){
  float travel=min(min(hit,36.),oceanDepth/max(.001,rd.y));
  // At depth local light, not sunlight, catches suspended particles.
  // cameraMatrix is provided by the depth reconstruction pass.
  float beam=smoothstep(.82,.996,dot(rd,-cameraMatrix[2].xyz))*uLamp;
  float mistK=1.-exp(-travel*.078);
  vec3 glow=vec3(.014,.041,.064)*mistK*beam;
  if(oceanDepth>49. && rd.y<.35) {
    float hot=smoothstep(79.,111.,oceanDepth)*smoothstep(-.3,.54,cos(ro.z*.03+ro.x*.031));
    vec3 scatterTint=mix(vec3(.004,.016,.031),vec3(.056,.013,.008),hot);
    float density=noise3((ro+rd*(travel*.49)+vec3(0.,-seaClock*.37,0.))/480.);
    glow+=mistK*scatterTint*(.38+.68*density);
  }
  float stepM=travel/${steps}.;
  float align=max(0.,dot(rd,uWetSun.xyz));
  float phase=.53+1.95*pow(align,4.)+1.7*pow(align,24.);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  float beams=0., mist=0.;
  for(int i=0;i<${steps};i++){
    float d=(float(i)+.32+.36*jitter)*stepM;
    vec3 p=ro+d*rd;
    float depth=max(0.,oceanDepth-d*rd.y);
    vec2 q=surfacePoint(p,depth);
    float pool=texture(noiseVolume,vec3(q*.0091,seaClock*.0025)).r;
    float ripple=texture(noiseVolume,vec3(q*.029+pool*.017,seaClock*.005)).r;
    // Long crest ridges spread into soft fans of narrow rays. Finer
    // fluctuations break them up instead of repeating parallel stripes.
    float transverse=dot(q,vec2(.617,-.787));
    float fold=sin(2.31*transverse+3.44*pool+1.42*sin(1.77*transverse-.32*seaClock)+seaClock*.37);
    float window=smoothstep(.36,.86,pool*.65+ripple*.35);
    float scatter=exp(-.074*depth-.081*d)*openWater(p)*stepM;
    beams+=(.22*window*window+(.065+1.02*window)*smoothstep(.38,.99,fold))*scatter;
    mist+=scatter;
  }
  vec3 shaft=mix(vec3(.26,.83,1.),vec3(.86,1.,.96),align*align);
  vec3 color=shaft*beams*.098*phase + vec3(.006,.055,.081)*mist*(.063+.109*max(0.,rd.y));
  return vec4(color*uWetSun.w+glow, min(.14,mist*.012)*uWetSun.w);
}
`;
}
