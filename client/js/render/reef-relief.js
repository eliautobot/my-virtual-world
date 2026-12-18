// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Small features are a height field, not a colour decal. Surface gradients
// evaluated in world space perturb both the lamp and the overhead light.
// No UV seam on narrow, forked stalks; moving tissue supplies rest metres.
export const microRelief=/* glsl */`
vec3 reliefNormal(vec3 n,vec3 p,float height){
  vec3 x=dFdx(p),y=dFdy(p);
  vec3 a=cross(y,n),b=cross(n,x);
  float det=dot(a,x);
  vec3 dh=sign(det)*(dFdx(height)*a+dFdy(height)*b);
  return normalize(n-dh/max(1.e-10,max(abs(det),1.96*length(dh))));
}
vec2 calyx(vec3 p,float gold,bool stony){
  float px=length(fwidth(p));
  float fine=1.-smoothstep(.003,.013,px);
  float med=1.-smoothstep(.008,.032,px);
  // Section through neighbouring corallites. A smooth cream lip around
  // each recessed centre gives a light-facing edge and a shadowed edge.
  // Do not resample the lip at a second, finer scale.
  vec3 warp=sin(12.1*p+.96*cos(8.1*p.yzx));
  vec3 q=53.*p+21.*p.yzx-17.*p.zxy+1.58*warp;
  vec3 cell=sin(q+.87*cos(.49*q.zxy+.48*warp));
  float radius=dot(cell,cell);
  float pit=1.-smoothstep(.06,.48,radius);
  float lip=1.-smoothstep(.012,.37,abs(radius-.58));
  float h=fine*(.0013*lip-.003*pit);
  float color=1.+fine*(.14*lip-.49*pit)+med*.09*warp.x*warp.z;
  if(stony){
    vec3 fold=24.*p+.83*warp;
    float valley=abs(dot(sin(fold),cos(fold.yzx)));
    float channel=1.-smoothstep(.06,.62,valley);
    float rim=1.-smoothstep(.04,.54,abs(valley-.69));
    h+=med*gold*(.004*rim-.009*channel);
    color+=med*gold*(.21*rim-.36*channel);
  }
  return vec2(h,max(.26,color));
}
`;
