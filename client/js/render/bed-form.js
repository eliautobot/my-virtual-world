// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The same continuous surface in both stages. w is height (metres), xyz
// is its analytic gradient. Differencing two adjacent pixels of a filtered
// byte texture turns a sub-mm lighting slope into a screen-door pattern.
import { thermalGLSL } from './sea-provinces.js';
export const bedForm=/* glsl */`
vec4 axisAt(vec3 p,vec3 d){return vec4(d,dot(p,d));}
vec4 swellAt(vec4 u){return vec4(cos(u.w)*u.xyz,sin(u.w));}
vec4 smoothBank(vec4 u,float a,float b){
  float t=clamp((u.w-a)/(b-a),0.,1.);
  return vec4(u.xyz*(6.*t*(1.-t)/(b-a)),t*t*(3.-2.*t));
}
vec4 fissure(vec4 u,float width){
  float t=u.w/width;
  float s=1./(1.+t*t);
  return vec4(u.xyz*(-2.*t*s*s/width),s);
}
// C2 value and derivative in a warped plane. Hash integer lattice points
// only; all four samples are blended at full precision, even on phones.
vec4 stratum(vec4 a,vec4 b){
  vec2 q=vec2(a.w,b.w);
  uvec2 i=uvec2(ivec2(floor(q)));
  uvec4 k=i.x*0x9e3779b1u+i.y*0x85ebca77u+uvec4(0u,0x9e3779b1u,0x85ebca77u,0x24234428u);
  k=(k^(k>>16u))*0x7feb352du;
  k=(k^(k>>15u))*0x846ca68bu;
  vec4 h=vec4(k>>8u)*(2./16777216.)-1.;
  vec2 t=fract(q),f=t*t*t*(t*(t*6.-15.)+10.);
  vec2 df=30.*t*t*(1.-t)*(1.-t);
  vec2 row=mix(h.xz,h.yw,f.x);
  return vec4(a.xyz*(mix(h.y-h.x,h.w-h.z,f.y)*df.x)+b.xyz*((row.y-row.x)*df.y),mix(row.x,row.y,f.y));
}
vec4 sandFold(vec3 p,float deep,out vec4 u,out vec4 v){
  u=axisAt(p,vec3(.86,0.,.51));
  v=axisAt(p,vec3(-.51,0.,.86));
  vec4 tidal=stratum(.68*u,.39*v);
  vec4 drift=stratum(1.63*v+.49*tidal,1.34*u);
  vec4 phase=13.1*u+3.72*tidal+.83*drift+1.07*swellAt(2.1*v+.88*u);
  // Ripple bifurcations where two runs of deposited sand meet.
  vec4 fork=smoothBank(stratum(.36*u,.71*v),-.48,.52);
  vec4 first=swellAt(phase),second=swellAt(.94*phase+3.32*v+1.87*tidal);
  vec4 crest=mix(first,second,fork.w)+vec4(fork.xyz*(second.w-first.w),0.);
  vec4 lee=smoothBank(crest,-.10,.96);
  return ((.023*crest+.017*lee+.006*drift)*mix(1.,.29,deep)+.012*tidal);
}
vec4 rockFold(vec3 p,out vec4 u,out vec4 v,out vec4 joint,out vec4 layer){
  u=axisAt(p,vec3(.72,.27,-.69));
  v=axisAt(p,vec3(.63,-.15,.81));
  vec4 z=axisAt(p,vec3(.19,1.,.097));
  vec4 block=stratum(.99*u,.81*v+.5*z);
  vec4 weather=stratum(2.18*v+.34*block,1.9*z+.91*u);
  vec4 face=z+.114*block+.039*weather;
  // Uneven ledges, a softer bed eroded beneath them and cross fractures.
  vec4 edge=stratum(1.38*u+.73*v+.24*weather,1.75*v-1.08*z+.26*block);
  joint=fissure(edge,.175);
  layer=swellAt(9.5*face+2.35*weather+.66*u);
  vec4 shelf=smoothBank(layer,-.79,.57);
  return .026*block+.021*weather+.028*shelf-.044*joint-.019*fissure(layer-vec4(0.,0.,0.,.67),.34);
}
float exposedBed(vec3 p,vec3 n,float depth,float hot){
  float tw=smoothstep(13.,48.,depth);
  float weather=stratum(axisAt(p,vec3(.18,.04,-.24)),axisAt(p,vec3(.17,.08,.21))).w;
  // Pelagic silt buries exposed bedding planes on the flatter aprons.
  float silt=smoothstep(131.,151.,depth)*(1.-smoothstep(178.,196.,depth))+
             smoothstep(229.,254.,depth)*(1.-smoothstep(280.,301.,depth));
  float stone=1.-n.y+.045*weather+tw*(.138+.155*weather);
  return mix(smoothstep(.049,.212,stone-.231*silt),1.,hot);
}
${thermalGLSL}
float bedLift(vec3 p,vec3 n,float depth){
  float rock=exposedBed(p,n,depth,caldera(p,depth));
  vec4 u,v,j,l;
  float h=0.;
  if(rock<1.)h=sandFold(p,smoothstep(13.,48.,depth),u,v).w;
  if(rock>0.)h=mix(h,rockFold(p,u,v,j,l).w,rock);
  return clamp(h,-.079,.079);
}
float sandOffset(vec3 rest,vec3 n,vec3 eye,float sea,float reach){
  float depth=sea-rest.y;
  float r=distance(eye,rest);
  if(reach<=0.||r>=reach||depth<=.22)return 0.;
  float fade=1.-smoothstep(.52*reach,reach,r);
  return fade*smoothstep(.22,1.04,depth)*bedLift(rest,normalize(n),depth);
}
float wallOffset(vec3 p,vec3 eye,float width){
  float r=distance(eye,p);
  if(r>=6.||width<.12)return 0.;
  vec4 u,v,c,l;
  float lift=rockFold(p,u,v,c,l).w;
  float strength=smoothstep(.12,1.34,width)*(1.-smoothstep(3.2,6.,r));
  return strength*clamp(lift,-.059,.05);
}
`;
