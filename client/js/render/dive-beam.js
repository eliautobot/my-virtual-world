// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared lens projection. Distances are metres, slopes are tan(half-angle).
// The boundary and the receiver use the same optics, not a camera overlay.
export const projector=/* glsl */`
uniform float uLamp;
uniform vec3 uLampOrigin, uLampAxis;
uniform mat4 uLampVP;
uniform highp sampler2DShadow uLampDepth;
uniform float uLampPixel;
const float aperture=.026;
const float scatterSlope=.198;

float lampVisible(vec3 p,float z){
  if(uLampPixel<=0.)return 1.;
  vec4 h=uLampVP*vec4(p,1.);
  vec3 uv=.5+.5*h.xyz/max(.001,h.w);
  // Perspective depth bias: footprint grows with range, but device
  // depth is reciprocal. PCF keeps grazing patches from striping.
  uv.z-=(.34*uLampPixel+.00048)/max(z,.1)+.000025;
  return texture(uLampDepth,uv);
}
// Soft, indirect light scattered back onto nearby surfaces by suspended
// fines. The cone and projected shadows remain the direct component.
vec3 lampScatter(vec3 p,vec3 n){
  vec3 delta=uLampOrigin-p;
  float range2=dot(delta,delta);
  float lateral=smoothstep(-1.3,2.7,-dot(delta,uLampAxis));
  float facing=max(0.,dot(delta,n)*inversesqrt(.001+range2));
  return vec3(.079,.109,.124)*uLamp*(.33+.67*lateral)*(.37+.63*facing)*
    (1.-smoothstep(60.,208.,range2))/(1.+.023*range2);
}
float headlamp(vec3 wp){
  if(uLamp<=0.)return 0.;
  vec3 v=wp-uLampOrigin;
  float z=dot(v,uLampAxis);
  if(z<=0.||z>=22.)return 0.;
  vec3 lateral=v-uLampAxis*z;
  float slope=length(lateral)/(.14+z);
  if(slope>=.316)return 0.;
  float core=1.-smoothstep(.047,.175,slope);
  float skirt=1.-smoothstep(.13,.316,slope);
  float beam=(1.48*core+.30*skirt)*(1.+.7*smoothstep(2.,7.,z))*(1.-smoothstep(13.,22.,z));
  float loss=.016+.028*uProvince.w+.009*uProvince.x;
  return uLamp*beam*lampVisible(wp,z)/(1.+loss*z*z);
}
`;

// Clip the viewing ray against a truncated diverging cone. Integrating
// only this interval resolves the thin beam near the lens even on Low.
export const shaft=/* glsl */`
vec3 lampShaft(vec3 ro,vec3 rd,float travel,float suspended){
  if(uLamp<=0.)return vec3(0.);
  vec3 q=ro-uLampOrigin;
  float z=dot(q,uLampAxis), k=dot(rd,uLampAxis);
  float lo=0.,hi=travel;
  if(abs(k)>.00001){
    vec2 t=(vec2(0.,18.)-z)/k;
    lo=max(lo,min(t.x,t.y));hi=min(hi,max(t.x,t.y));
  }else if(z<0.||z>18.)return vec3(0.);
  if(hi<=lo)return vec3(0.);
  vec3 r=q-uLampAxis*z, d=rd-uLampAxis*k;
  float w=aperture+scatterSlope*z, dw=scatterSlope*k;
  float a=dot(d,d)-dw*dw,b=dot(r,d)-dw*w,c=dot(r,r)-w*w;
  float disc=b*b-a*c;
  if(disc<=0.)return vec3(0.);
  // A ray nearly parallel to the cone wall has one finite root.
  if(abs(a)<.00001){
    if(b>0.)hi=min(hi,-.5*c/b);
    else if(b<0.)lo=max(lo,-.5*c/b);
  }else{
    float root=sqrt(disc);
    float h=-b-(b<0.?-root:root);
    float x=h/a,y=c/h;
    if(a>0.){lo=max(lo,min(x,y));hi=min(hi,max(x,y));}
    else if(k>0.)lo=max(lo,max(x,y));
    else hi=min(hi,min(x,y));
  }
  if(hi<=lo)return vec3(0.);
  float sum=0.;
  // Equal-width strata across the shaft. The depth of opaque geometry
  // terminates the view ray; the lamp's depth map terminates light rays.
  for(int j=0;j<TORCH_STEPS;j++){
    float t=mix(lo,hi,(float(j)+.5)/float(TORCH_STEPS));
    float along=z+t*k;
    float radius=aperture+scatterSlope*along;
    vec3 crossRay=r+d*t;
    float rho2=dot(crossRay,crossRay)/(radius*radius);
    float flux=(1.-smoothstep(.06,1.,rho2))*(1.+1.6*exp(-7.*rho2));
    float decay=exp(-.078*t-.115*along)/(1.+1.16*along+.117*along*along);
    sum+=flux*decay*lampVisible(ro+rd*t,along);
  }
  float density=sum*(hi-lo)/float(TORCH_STEPS);
  // Visible side scatter is much weaker looking along the same direction as
  // the torch. Keep the first-person sight line clear, even in black water.
  // A following observer can see the length of the shaft, while the
  // diver sees only the near edge. Use perpendicular distance to the
  // light axis, not a first/third person switch or screen coordinates.
  float parallax=smoothstep(.32,1.55,length(r));
  float oblique=1.-smoothstep(.74,.999,k);
  float side=mix(.018+.982*oblique,.32+.68*oblique,parallax);
  vec3 warm=mix(vec3(1.,.945,.78),vec3(.63,.91,.91),smoothstep(.5,7.,z+k*(lo+hi)*.5));
  return warm*(.32*side*suspended*uLamp*density);
}
`;
