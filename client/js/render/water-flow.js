// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Centreline travel is integral(ds/current), in seconds. Bank drag uses the same
// bounded profile for rendering and craft queries, not a second guessed current.
export const RIVER_TRAVEL_SCALE=1.5;
export const RIVER_FLOW_PERIOD=8;
export const riverSpeed=rough=>.65+3*Math.max(0,Math.min(1,rough));
export const riverDomain=(across,travel,t)=>[across,(travel-t)*RIVER_TRAVEL_SCALE];
const clamp=v=>Math.max(0,Math.min(1,v));
export function riverVelocityFactor(across,width){
 const u=clamp((Math.abs(across)/Math.max(.5,width*.5)-.1)/.9);
 return 1-.82*u*u*(3-2*u);
}
export function riverVelocityGradient(across,width){
 const half=Math.max(.5,width*.5),u=clamp((Math.abs(across)/half-.1)/.9);
 return -.82*6*u*(1-u)*Math.sign(across)/(.9*half);
}
// Two short-lived flow-map samples blend with zero value/derivative at reset.
// Shear can never accumulate for minutes/hours and stretch the surface to stripes.
export function riverTransport(across,travel,time,width,phase=0){
 const age=((time+phase)%RIVER_FLOW_PERIOD+RIVER_FLOW_PERIOD)%RIVER_FLOW_PERIOD;
 return [across,(travel-time+(1-riverVelocityFactor(across,width))*age)*RIVER_TRAVEL_SCALE];
}
export const riverTransportBlend=t=>.5-.5*Math.cos(2*Math.PI*t/RIVER_FLOW_PERIOD);
// The ribbon has ~2m longitudinal cells. Filter unresolved geometry; retain fine normals.
export const riverFootprint=rough=>Math.max(1.2,2*RIVER_TRAVEL_SCALE/riverSpeed(rough));
export const FLOW_GLSL=/* glsl */`
float riverSpeed(float rough){return .65+3.0*clamp(rough,0.0,1.0);}
float riverFootprint(float rough){return max(1.2,3.0/riverSpeed(rough));}
float riverVelocityFactor(float x,float width){float u=clamp((abs(x)/max(.5,width*.5)-.1)/.9,0.,1.);return 1.-.82*u*u*(3.-2.*u);}
float riverVelocityGradient(float x,float width){float halfW=max(.5,width*.5),u=clamp((abs(x)/halfW-.1)/.9,0.,1.);return -.82*6.*u*(1.-u)*sign(x)/(.9*halfW);}
vec2 riverDomain(vec2 coordinate,float t,float rough){return vec2(coordinate.x,(coordinate.y-t)*1.5);}
vec2 riverTransport(vec2 p,float t,float width,float phase){return p+vec2(0.,1.5*(1.-riverVelocityFactor(p.x,width))*mod(t+phase,8.));}
float riverTransportBlend(float t){return .5-.5*cos(6.28318530718*t/8.);}
`;
