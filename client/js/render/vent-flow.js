// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The ascending jet entrains cold water. Its section grows with height,
// so centreline speed decays. Sample the same bent column for suspended
// minerals and body lift, including when the camera faces away from a vent.
const {max,min,sin,cos}=Math;
export const jetHeight=q=>min(q.volcano?42:6.9+.82*q.sy,q.clearance??Infinity);
export const jetWidth=(q,h)=>(q.volcano?1.83:.157*q.scale)+.168*h;
const clip=x=>min(1,max(x,0));
// A sustained discharge plus two irregular pressure pulses. h is measured
// from the throat, so each pulse propagates *up* the jet as it cools.
export function surge(q,h,t){
  const k=t-h*(q.volcano?.156:.34)+q.phase;
  const crest=clip(.55*sin(3.15*k)+.34*sin(5.6*k+q.phase)+.34*cos(1.71*k));
  return .21+.79*crest*crest;
}
export function ventHeat(q,x,y,z,t){
  const H=jetHeight(q), h=y-q.y-q.sy;
  if(h>H || h<-(q.volcano?5:3.6))return 0;
  const span=max(0,h),p=axis(q,span,t,column);
  const w=jetWidth(q,span)+(q.volcano?4.6:2.98);
  const mix=clip(1-((x-p.x)**2+(z-p.z)**2+(h<0?h*h:0))/(w*w));
  return mix*mix*(1-span/H)*(.77+.23*surge(q,h,t));
}
export function axis(q,h,t,out){
  const a=1.42*t-.74*h+q.phase;
  const r=min(h,3.8+.075*h);
  out.x=q.x+h*.114+r*(.098*sin(a)+.051*cos(1.47*a));
  out.z=q.z-h*.073+r*(.105*cos(.61*a)+.046*sin(1.53*a));
  return out;
}
const column={};
export function thermalLift(q,x,y,z,t) {
  const h=y-q.y-q.sy, height=jetHeight(q);
  if(h<0 || h>=height || Math.abs(x-q.x)>12 || Math.abs(z-q.z)>12)return 0;
  axis(q,h,t,column);
  const spread=.33+jetWidth(q,h);
  const f=max(0,1-((x-column.x)**2+(z-column.z)**2)/(spread*spread));
  // Drag on a swimmer is much weaker than the speed of the water itself.
  const thrust=q.volcano?1.4+.75*surge(q,h,t):min(.72,.24+.11*q.sy)*(.87+.13*surge(q,h,t));
  return thrust*min(1,h*5)*f*f*(1-h/height)/(1+.25*h);
}
