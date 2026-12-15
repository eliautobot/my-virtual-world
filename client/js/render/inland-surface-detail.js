// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fragment-only detail. No extra texture units: the foam atlas also supplies
// filtered, non-directional phase variation. Keep derivatives valid across
// resets and millimetre-scale offsets far from the world origin.
export const INLAND_DETAIL_GLSL=/* glsl */`
// Linear-light response to the unresolved image of the sun. A single
// mirror facet can otherwise fill the wide bloom pass. Keep ordinary
// specular values exactly and roll off smoothly above display white.
vec3 inlandSunHighlight(vec3 sun){
 float peak=max(max(sun.r,sun.g),sun.b);
 if(peak<=1.5)return sun;
 float excess=peak-1.5;
 return sun*((1.5+2.5*(excess/(2.5+excess)))/peak);
}
vec2 inlandAroundStone(vec2 velocity,vec3 stone){
 // Unresolved portion of the slip boundary of a rounded obstacle. At the
 // surface project out the normal speed; at distance the correction falls
 // off with the dipole. The solver already redirects resolved discharge.
 float r=max(.001,stone.z),d=length(stone.xy);
 if(d<.001&&r>.01)return vec2(0);
 vec2 n=stone.xy/max(d,.001);
 float f=smoothstep(.01,.13,r)*(1.-smoothstep(1.2,3.6,d/r))*min(1.,r*r/max(d*d,.000001));
 vec2 tangent=velocity-n*dot(n,velocity);
 return mix(velocity,tangent*1.25,f);
}
float inlandBubbles(vec2 q,float lod){
 vec4 eddy=textureLod(uFoamTex,q/6.3,max(0.,lod-.91));
 vec4 streak=textureLod(uFoamTex,q/2.1,max(0.,lod+.58));
 vec2 uv=q/3.2+(eddy.ba-.5)*.074+(streak.ba-.5)*.024;
 vec4 a=textureLod(uFoamTex,uv,lod);
 vec4 b=textureLod(uFoamTex,mat2(.8,.6,-.6,.8)*uv*2.25,max(0.,lod+1.17));
 float patches=.17*eddy.b+.29*streak.b+.29*a.b+.25*b.b;
 float bubbles=.34*a.r+.25*a.g+.24*b.r+.17*b.g;
 return patches*.706+bubbles*.294;
}
float inlandPatchCover(float field,float c,float px){
 // Threshold each moving patch separately. Mixing raw noise first
 // periodically erased contrast everywhere as the two fields crossed.
 float center=.633-.282*c;
 float coverage=smoothstep(center-.089,center+.11,field)*smoothstep(.0,.20,c);
 float farCover=c*(.48+.6*smoothstep(.37,.56,field));
 // Let transported concentration carry the broad brightness; the
 // small facets should not light up the whole wake in unison.
 return mix(.63*coverage+.20*c,farCover,smoothstep(.026,.19,px));
}
vec2 inlandPatchOffset(float cycle){
 // A fresh atlas window per packet. Only change it at zero weight.
 return fract(mod(cycle,1024.)*vec2(.618034,.414214))*9.7;
}
float inlandFroth(vec2 p,vec2 velocity,float t,float px,float concentration){
 if(concentration<.002)return 0.;
 // Unrelated portions of the reach must not reset on one short clock.
 // Keep the backtrace centred so even at peak shear it stays local.
 const float period=1.16;
 float clock=t/period+.19*sin(dot(p,vec2(.43,.69)));
 float a=fract(clock),b=fract(clock+.5),k=.5-.5*cos(a*6.2831853);
 vec2 qA=p-velocity*((a-.5)*period)+inlandPatchOffset(floor(clock));
 vec2 qB=p-velocity*((b-.5)*period)+inlandPatchOffset(floor(clock+.5))+vec2(.71,1.9);
 // The faster the current, the further a fleck travels between frames.
 // Prefilter that footprint in the existing atlas, not just the pixel.
 float footprint=max(1.22*px,length(velocity)*.024);
 float lod=max(0.,log2(max(.001,footprint)*80.));
 float c=1.-exp(-2.45*clamp(concentration,0.,1.));
 float first=inlandPatchCover(inlandBubbles(qA,lod),c,px);
 float second=inlandPatchCover(inlandBubbles(qB,lod),c,px);
 return mix(second,first,k);
}
vec2 inlandWindChop(vec2 p,float t,float px,float depth) {
 // Longer, slightly refracted packets survive after the centimetre waves
 // disappear below the pixel footprint. Scale time by sqrt(k) as well.
 const mat2 basis=mat2(.8,-.6,.6,.8);
 vec2 q=basis*p;
 vec2 drift=(textureLod(uFoamTex,q/37.,max(0.,log2(max(.001,px)*7.))).ba-.5)*1.6;
 return rfMicroSurface((q+drift)*.31,t*.557,px*.31,depth).yz*basis;
}
`;
