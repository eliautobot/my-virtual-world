// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A ray through the hydrothermal boundary is deflected only up to the
// nearest solid. Work in the existing quarter/half-size atmosphere target.
import {Vector4} from 'three';
import {jetHeight,jetWidth} from './vent-flow.js';
import {thermalGLSL} from './sea-provinces.js';

const slots=8;
export const ventUniforms={
  uVents:{value:Array.from({length:slots},()=>new Vector4())},
  uDischarge:{value:Array.from({length:slots},()=>new Vector4())},
  uVentCount:{value:0}
};

export function ventField(vents,low){
  // Fade unsupported outer jets before a nearer one replaces them.
  const n=Math.min(low?5:slots,vents.length),edge=vents[n]?.priority??1e3;
  for(let i=0;i<n;i++){
    const q=vents[i],d=q.ventDist;
    const fade=Math.min(1,.08+.7*(edge-q.priority),Math.max(0,(q.volcano?59-d:35-d)/8));
    ventUniforms.uVents.value[i].set(q.x,q.y+q.sy,q.z,jetWidth(q,0));
    ventUniforms.uDischarge.value[i].set(jetHeight(q),q.phase,fade,q.volcano?1:0);
  }
  ventUniforms.uVentCount.value=n;
}

export const boiling=thermalGLSL+/* glsl */`
uniform vec4 uVents[8],uDischarge[8];
uniform int uVentCount;
vec2 axisOffset(float h,float a){
  float r=min(h,3.8+.075*h);
  return h*vec2(.114,-.073)+r*vec2(.098*sin(a)+.051*cos(1.47*a),.105*cos(.61*a)+.046*sin(1.53*a));
}
// Return heat and the effective path length through it. Ash and suspended
// sulphides are footed in the same discharge as the particles and lift.
vec2 convection(vec3 ro,vec3 rd,float end,vec2 uv,inout vec4 volume){
  float path=min(60.,end), temper=0.,plane=path;
  vec3 D=vec3(.114,1.,-.073);
  float cosine=dot(rd,D),den=max(.009,dot(D,D)-cosine*cosine);
  float alpha=0.;
  vec3 flux=vec3(0.);
  for(int i=0;i<8;i++){
    if(i>=uVentCount)break;
    vec4 vent=uVents[i],plume=uDischarge[i];
    vec3 dif=vent.xyz-ro;
    float h=clamp((cosine*dot(rd,dif)-dot(D,dif))/den,0.,plume.x);
    vec3 center=dif+D*h;
    float s=clamp(dot(rd,center),0.,path);
    float width=vent.w+.168*h;
    if(length(rd*s-center)>width*3.6+1.2)continue;
    vec3 q=rd*s-dif;
    h=clamp(q.y,0.,plume.x);
    float fade=smoothstep(-.27,.08,q.y)*(1.-smoothstep(.55,1.,h/plume.x))*plume.z;
    if(fade<.001)continue;
    width=vent.w+.168*h;
    float phase=1.42*seaClock-.74*h+plume.y;
    vec2 off=q.xz-axisOffset(h,phase);
    float time=seaClock-h*mix(.34,.156,plume.w)+plume.y;
    float burst=max(0.,.55*sin(3.15*time)+.34*sin(5.6*time+plume.y)+.34*cos(1.71*time));
    float surge=.21+.79*min(1.,burst*burst);
    vec3 pos=q+vec3(.14,-mix(2.94,6.4,plume.w),-.07)*seaClock;
    float eddy=noise3(pos/mix(55.,168.,plume.w))-.5;
    float cloud=noise3((pos+vec3(eddy,.0,-eddy)+.16*q)/mix(24.,78.,plume.w))-.5;
    // The large plume rolls into successive billows rather than a
    // stack of concentric sprites. All turbulent scales advect upwards.
    float fine=noise3((pos+vec3(-1.,eddy,cloud)*.83)/mix(10.,31.,plume.w))-.5;
    // Displace each advancing pressure front in 3D. Using width or
    // temperature to scale the clock stretches the noise into scanlines.
    float billow=clamp(surge*.63+.39+.55*cloud+.36*eddy,0.,1.);
    float shape=1.12+.33*billow+1.06*eddy+.76*cloud+.31*fine;
    float radius=length(off)/(width*max(.43,shape));
    float shaft=1.-smoothstep(0.,.28+.13*plume.w,max(0.,h/ plume.x-.14*eddy-.16*cloud));
    float density=fade*(1.-smoothstep(.27,1.45,radius))*clamp(.68+.21*surge+.49*eddy+.41*cloud+.24*fine,.13,.96);
    float backscatter=clamp(.26+.22*plume.w+.49*headlamp(ro+rd*s)+.16*billow+.55*eddy+.33*cloud+.3*fine,0.,1.);
    vec3 sulphide=mix(vec3(.006,.007,.01),vec3(.215,.204,.19),backscatter*backscatter);
    sulphide*=.53+.47*smoothstep(.06,.95,radius);
    vec3 glow=vec3(.91,.235,.057)*(.3+.6*billow+.34*cloud+.2*eddy)*shaft;
    // An incandescent core at the vent lip. Farther out the same
    // mineral suspension shades out the light behind it.
    flux+=(1.-alpha)*(density*(sulphide+glow*(.39+.52*plume.w))+glow*.054*fade*exp(-radius));
    alpha+=(1.-alpha)*clamp(density,0.,.94);
    float heat=fade*(1.-smoothstep(.1,1.3,length(off)/(2.9*width+1.12)))*
      (.4+.6*shaft+.21*surge)/(1.+s*.061);
    if(heat>temper){temper=heat;plane=s;}
  }
  if(end<35.){
    vec3 p=ro+rd*end;
    float geothermal=caldera(p,oceanDepth-rd.y*end);
    if(geothermal>.001){
      vec3 lit=texture(tLit,uv).rgb;
      float ember=smoothstep(.038,.65,lit.r-1.23*lit.b);
      float mixHeat=geothermal*(.36+.93*ember)*(1.-smoothstep(2.,35.,end))/(1.+end*.081);
      if(mixHeat>temper){temper=mixHeat;plane=max(.3,end-.46);}
      flux+=geothermal*vec3(.069,.012,.002)*ember*(1.-alpha);
    }
  }
  volume.rgb=volume.rgb*(1.-alpha)+flux;
  volume.a+=alpha*(1.-volume.a);
  return vec2(min(1.,temper),min(1.,plane/60.));
}
`;

export const refraction=/* glsl */`
uniform sampler3D noiseVolume;
uniform float seaClock;
// Two scales of refractive turbulence travel up through the warm water.
// The depth rejection keeps the diver and cold foreground rock sharp.
vec2 bentSample(vec2 uv,vec3 ro,vec3 rd,float d,vec2 hot){
  if(hot.x<.005)return uv;
  vec3 p=ro+rd*hot.y*60.;
  vec3 flow=p+vec3(-.19,-1.46,.092)*seaClock;
  vec3 warp=flow/38.;
  float a=texture(noiseVolume,warp).r-.5,b=texture(noiseVolume,warp.yzx+.35).r-.5;
  vec3 threads=flow/14.+vec3(a,b,0.)*.019;
  vec2 ripple=vec2(texture(noiseVolume,threads).r,texture(noiseVolume,threads.zxy+.36).r)-.5;
  vec2 bend=vec2(a,b)*.0078+ripple*.0063;
  vec2 offset=hot.x*bend*vec2(volumeSize.y/volumeSize.x,1.);
  vec2 target=clamp(uv+offset,vec2(.001),vec2(.999));
  float other=packedDistance(rayEnd(target,ro));
  return mix(uv,target,1.-smoothstep(.009,.038,abs(other-d)));
}
`;
