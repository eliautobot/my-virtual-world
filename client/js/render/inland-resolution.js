// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The tessellator, vertex shader and hull probe share this metre-valued filter.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const inlandDetailStep=(x,z,r)=>clamp(Math.hypot(x-r.x,z-r.y)*r.w,r.z,2);
export function inlandGeometryFootprint(x,z,weight,r){return 6+(inlandDetailStep(x,z,r)-6)*clamp(weight,0,1);}
export function inlandEdgeSpacing(ax,az,bx,bz,r){const dx=bx-ax,dz=bz-az,t=clamp(((r.x-ax)*dx+(r.y-az)*dz)/(dx*dx+dz*dz||1),0,1);return inlandDetailStep(ax+t*dx,az+t*dz,r);}
export const INLAND_RESOLUTION_GLSL='uniform vec4 uInlandResolution;\nfloat inlandGeometryFootprint(vec2 p,float weight){float stepSize=max(uInlandResolution.z,min(2.,distance(p,uInlandResolution.xy)*uInlandResolution.w));return mix(6.,stepSize,clamp(weight,0.,1.));}\n';
