// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Depth is positive down. This field is sampled before local rock cuts.
// All interpolation is arithmetic only, including at negative map coordinates.
const step=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const mix=(a,b,t)=>a+(b-a)*t;
export const VOLCANO=Object.freeze({x:-177,z:2911});
export const volcanoDistance=(x,z)=>Math.hypot(x-VOLCANO.x,z-VOLCANO.z);

// Scattered heat sources, not stripes or depth contours. Same integer hash
// in the floor shader. An irregular cap on each cell dies before its edge.
export function plume(x,z) {
  const u=(x*.8+z*.6)/448, v=(z*.8-x*.6)/448;
  const i=Math.floor(u),j=Math.floor(v);
  let h=Math.imul(i,0x9e3779b1)^Math.imul(j,0x85ebca77)^0x27316b93;
  h=Math.imul(h^(h>>>16),0x7feb352d);
  h=(h^(h>>>15))>>>0;
  if((h&7)===0)return 0;
  const a=u-i-.31-((h>>>3)&255)*.00149;
  const b=v-j-.31-((h>>>11)&255)*.00149;
  const p=a+((h>>>19&15)-7.5)*.048*b;
  const q=b+1.65*p*p-.026;
  return 1-step(.37,1.03,(p*p*11+q*q*24)*(1.38-.042*((h>>>23)&15)));
}
export const heatAt=(x,z,depth)=>depth>300 ? step(300,324,depth)*
  Math.max(plume(x,z),1-step(23,43,volcanoDistance(x,z))):0;

// Tongues of cold recharge water quench strips of crust beside the
// vents. Mirror this metre-scale mask in seabed.js for bottom walkers.
export function recharge(x,z){
  return Math.sin(.52*x+.28*z+.65*Math.cos(.69*z))+.51*Math.cos(.46*z-.37*x);
}

// Cinder Crown. Carve the caldera into the *physical* height field, not
// a prop on top of the floor. Exposed talus fans, a breached lip and a
// recessed bowl. Other islands never lose a shallow bank to this formation.
export function crownDepth(x,z,base,seed,noise){
  const r=volcanoDistance(x,z);
  if(r>=57 || base<=300)return base;
  const a=Math.atan2(z-VOLCANO.z,x-VOLCANO.x);
  const f=noise(x*.148,z*.148,seed+317);
  const flank=noise(x*.067,z*.067,seed+523);
  const radius=r*(1+.047*Math.sin(3*a)+.041*Math.cos(5*a)+.038*flank);
  const rise=(1-step(8,49,radius))*(1-.013*Math.max(0,radius-10));
  const rim=step(.74,9.6,radius);
  const breach=step(.54,.99,Math.cos(a+.28));
  const ridge=step(6,10,radius)*(1-step(19,34,radius));
  const score=Math.sin(11*a+.145*r+2.13*flank);
  const depth=357-38*rise+(1-rim)*9.8+
    ridge*(breach*4.2+1.35*score+1.26*f)+2.82*flank+1.48*f;
  return mix(base,depth,(1-step(37,57,r))*step(300,331,base));
}

// Bluff crests follow an offset contour, while the troughs follow the
// drainage line. The two rarely run parallel. Wide aprons of deposited
// ooze interrupt the escarpments and bury small faults and rock texture.
export function basinDepth(x,z,d,seed,noise,old) {
  if(d<=43)return old;
  const bend=noise(x/347,z/347,seed+910);
  const shelf=noise((x+z*.52)/185,(z-x*.52)/185,seed+641);
  const scar=noise(x/99+1.4*bend,z/116+.49*shelf,seed+713);
  const course=d+step(48,174,d)*(43*bend+17*shelf+4*scar);
  const incised=1-step(.025,.33,Math.abs(scar+.38*bend));
  const spur=step(.05,.81,shelf)*step(-.55,.23,scar);
  const ledge=step(67,85,course), apron=step(116,138,course);
  const wall=step(187,212,course), fan=step(223,257,course);
  const outer=step(284,321,course);
  const fold=step(142,200,d);
  const plane=apron*(1-wall), plain=fan*(1-outer);
  const basin=step(305,394,course);
  let floor=51+12*step(48,80,course)+36*ledge+8*step(85,126,course)
    +52*apron+14*step(118,203,course)+40*wall+43*fan+14*step(235,302,course)
    +56*outer+22*basin;
  // Keep some cliffs exposed as long sea mounts, others as narrow cuts.
  const outcrop=1-.96*Math.max(plane,plain);
  const terrace=noise((x+z*.27)/48,(z-x*.27)/48,seed+530);
  floor+=outcrop*(7.5*shelf+4*terrace+3.6*scar-(19+32*fold)*spur
    +(9+21*fold)*incised)+2.35*bend+1.36*scar;
  // A broken volcanic rim, then the central caldera. Keep the majority
  // of the deep sea cold and do not let the outer map run off to infinity.
  if(floor>283){
    const f=plume(x,z);
    floor+=step(283,330,floor)*f*(52*f-23+8*terrace);
  }
  if(floor>359)floor=359+21*(floor-359)/(floor-338);
  if(floor>300 && Math.abs(x-VOLCANO.x)<57 && Math.abs(z-VOLCANO.z)<57)
    floor=crownDepth(x,z,floor,seed,noise);
  return mix(old,floor,step(43,75,d));
}
