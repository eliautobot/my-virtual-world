// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Halfway between the old cathedral sites. A rotated fault contains two
// open sinkholes joined by a deep channel. Cross-section and world axes are
// shared by the terrain worker, ground queries and the cave ceiling.
export const FAULT=120;
export function faultAt(i,j,seed){
  let id=Math.imul(i+11,374761393)^Math.imul(j-103,668265263)^seed;
  id=Math.imul(id^(id>>>13),1274126177)>>>0;
  if(id%5===0)return null;
  const a=((id>>>9)&255)/128-1;
  const h=1/Math.sqrt(1+a*a);
  return {id,x:(i+.5)*FAULT,z:(j+.5)*FAULT,sin:id&1?h:a*h,cos:id&1?a*h:h,
    length:15+((id>>>4)&7),width:6+((id>>>17)&7)*.39};
}
function ease(a,b,v){
  const t=Math.min(1,Math.max(0,(v-a)/(b-a)));
  return t*t*(3-2*t);
}
export function faultRelief(x,z,depth,seed){
  if(depth<=32)return 0;
  const s=faultAt(Math.floor(x/FAULT),Math.floor(z/FAULT),seed);
  if(!s)return 0;
  const dx=x-s.x,dz=z-s.z, u=dx*s.sin+dz*s.cos,v=dx*s.cos-dz*s.sin;
  const d=Math.sqrt(dx*dx+dz*dz);
  if(d>=46)return 0;
  const taper=1-ease(34,46,d), shaft=ease(s.length-4,s.length+6,Math.abs(u));
  const cut=1-ease(s.width+2+shaft*3,19+shaft*4,Math.abs(v));
  const spur=(1-ease(0,18,Math.abs(Math.abs(v)-23-u*.14)))*(1-ease(12,38,Math.abs(u)));
  const crest=12+14*ease(0,1,((s.id>>>19)&63)/63)+5*ease(-9,11,v);
  return taper*ease(32,55,depth)*(Math.min(depth-21,crest)*spur-(21+4*shaft)*cut);
}
