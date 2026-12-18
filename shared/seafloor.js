// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { plume, volcanoDistance } from './ocean-basins.js';

// The two lattices interleave. A 42 m catchment leaves an uncut seam even
// across the diagonal to the other lattice. Use only deterministic terrain
// arithmetic here; the worker, physics grid and cave survey all cut this bed.
export const FAULT=120;
const HALF=FAULT/2;
const {min,max,abs,floor,sqrt}=Math;
function ease(a,b,v){
  const t=min(1,max(0,(v-a)/(b-a)));
  return t*t*(3-2*t);
}
function wave(t){
  const f=1-abs((t-floor(t))*2-1);
  return 2*f*f*(3-2*f)-1;
}

// Choose the fold from lattice coordinates, not the local province:
// a province boundary crossing a chamber must not shear it in two.
// The shelf keeps its old survey; both cuts feather to zero at 150 m.
function network(i,j,seed,fault,deep){
  let id=Math.imul(i+11,374761393)^Math.imul(j-103,668265263)^seed^(fault?0:0x46cb517);
  id=Math.imul(id^(id>>>13),1274126177)>>>0;
  const offset=fault ? .5 : 0;
  const x=(i+offset)*FAULT,z=(j+offset)*FAULT;
  if(id%100 >= (deep?92:fault?48:39) || volcanoDistance(x,z)<78)return null;
  let state=id;
  const roll=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  const a=roll()*2-1,h=1/sqrt(1+a*a);
  const axis={id,x,z,sin:id&1?h:a*h,cos:id&1?a*h:h};
  if(deep)return deepNetwork(axis,fault,roll);
  const length=fault?17+5*roll():24+4*roll();
  const width=fault?5.9+2.73*roll():8.3+1.64*roll();
  const branches=[];
  const side=roll()<(fault ? .78 : .5)?-1:1;
  const n=roll()<(fault ? .23 : .52)?2:1;
  for(let k=0;k<n;k++){
    branches.push({side:k?-side:side,origin:(roll()-.5)*length*.83,
      length:24+5.7*roll(),width:3.57+1.57*roll(),phase:roll(),turn:roll()*7-3.5});
  }
  return {...axis,
    length,width,branches,phase:roll(),sway:2.1+2.2*roll(),frequency:.017+.012*roll(),
    cut:(fault?22:25)+3*roll(),ridge:fault?18+7*roll():2+4*roll()};
}
// The same two cross-run records drive the shader, collision, and axial
// escape. Two on one side can fork around a buttress or rejoin beyond a
// free-standing pier; opposed runs can be staggered along the main fault.
const fissures=['Rift','Pillar hall','Crosscut','Arcade'];
const halls=['Scallop hall','Arcade','Pillar hall','Crosscut'];
function deepNetwork(axis,fault,roll){
  const volcanic=plume(axis.x,axis.z)>.12;
  if(!volcanic && axis.id%100>=78)return null;
  const shapes=fault?fissures:halls;
  const variant=volcanic && roll()<.63?'Lava tube':shapes[floor(shapes.length*roll())];
  const pier=variant==='Pillar hall',fork=variant==='Arcade',rift=variant==='Rift';
  const tube=variant==='Lava tube',hall=variant==='Scallop hall';
  const length=(fault?19:23)+4*roll(),width=(fault?6.7:8.3)+1.6*roll();
  const side=roll()<.5?-1:1;
  const branches=[];
  if(pier || fork){
    const reach=25+3*roll(),phase=roll(),shift=3*roll()-1.5;
    for(const sign of [-1,1]){
      branches.push({side,origin:shift+sign*(pier?3:2),turn:sign*(pier ? .6 : 6),
        bow:sign*(pier?4.3:1.8),length:reach,width:4.25+.58*roll(),phase,
        swing:1.15,bell:pier ? .78 : 1.41});
    }
  }else{
    const n=rift || ((hall || tube) && roll()<.4) ? 1 : 2;
    const stagger=roll()<.5?-1:1;
    for(let k=0;k<n;k++){
      const sign=k?-stagger:stagger;
      branches.push({side:k?-side:side,origin:sign*(2+roll()*length*.28),
        turn:sign*(rift?-6:roll()*7-4),bow:sign*(roll()-.5)*3,
        length:23+roll()*5.5,width:(hall?5.2:3.9)+1.13*roll(),phase:roll(),
        swing:rift?2.6:1.64,bell:hall?3.24:tube?1:2.2});
    }
  }
  return {...axis,volcanic,variant,length,width,branches,phase:roll(),
    sway:(rift?3:1.8)+1.9*roll(),frequency:.015+.014*roll(),
    flare:hall?4.3:rift?-.8:tube ? .47 : 1.9,
    cut:(rift?27:23)+3*roll(),ridge:(fault?8:3)+6*roll()};
}
export const faultAt=(i,j,seed,depth=0)=>network(i,j,seed,true,depth>=150);
export const cathedralAt=(i,j,seed,depth=0)=>network(i,j,seed,false,depth>=150);

// A broad wandering gallery, constrictions, asymmetric elbows and smaller
// scalloped runs crossing the bedding. The animals retain a clear axial lane.
export function gallery(s,u){
  const t=u/s.length, p=s.phase;
  const centre=s.sway*wave(u*s.frequency+p)*ease(0,.72,abs(t));
  let width=s.width+1.9*(1-min(1,t*t))+.97*wave(u*.046+p)+.41*wave(.086*u-p);
  if(s.variant){
    // A scalloped expansion and return before each throat. Retain a
    // clear straight run down the centre for the longest residents.
    width+=s.flare*ease(.1,.44,abs(t))*(1-ease(.53,.95,abs(t)));
    width=max(width,abs(centre)+3.75);
  }
  return {centre,width};
}
export function offshoot(b,d){
  const bow=b.bow?b.bow*ease(1,15,d)*(1-ease(18,b.length,d)):0;
  return {centre:b.origin+b.turn*d/b.length+(b.swing??2.28)*wave(b.phase+.029*d)+bow,
    width:b.width+.56*wave(.067*d+b.phase)+(b.bell??2.08)*(1-ease(1,7,abs(d-17-b.phase*3)))};
}

// Positive bank = open beneath the cover. The smooth union rounds off
// pillars at confluences; it never inserts a cap between two passages.
export function passage(s,u,v){
  const main=gallery(s,u), a=abs(u), d=abs(v);
  const lip=v-main.centre;
  let bank=main.width-abs(lip);
  let end=s.variant?s.length-a+portal(s,lip,s.phase+(u<0 ? .5 : 0)):
    s.length-a+.42+.79*wave(.062*v+s.phase+(u<0 ? .5 : 0))+min(2.6,.018*v*v);
  for(const b of s.branches){
    if(v*b.side<=0)continue;
    const cross=offshoot(b,d);
    const gap=min(d*1.3,cross.width-abs(u-cross.centre));
    const k=max(0,3-abs(bank-gap));
    bank=max(bank,gap)+k*k/12;
    end=min(end,b.length-d+(s.variant?portal(s,u-cross.centre,b.phase):
      .77*wave(.073*u+b.phase)+min(2.7,.028*(u-cross.centre)**2)));
  }
  return {bank,end};
}

// The diver aims three metres beyond the nominal lip. Cut the middle
// back and project the shoulders, rather than ending on a vertical plane.
function portal(s,x,p){
  const notch=wave(.071*x+p);
  if(s.variant==='Rift')return .88*notch+min(2.45,.24*abs(x))-.24;
  if(s.variant==='Lava tube')return .46*notch+min(2.65,.062*x*x)-.55;
  return .86*notch+min(2.62,.034*x*x)-.22;
}

// Sparse windows through the silt, more on manganese flats and exposed
// slopes. Fade the entire excavation (including the ridge) at a boundary.
// A rejected survey on a cliff still leaves a real, open trench.
function strength(s,depth){
  if(depth<150)return ease(48,66,depth)*(1-ease(129,150,depth));
  const rank=s.id%100;
  const upper=ease(rank<7?150:176,rank<7?160:191,depth);
  const plain=rank<28?1:1-ease(234,251,depth)*(1-ease(274,295,depth));
  const basin=rank<62 || s.volcanic ? 1 : 1-ease(285,310,depth);
  return upper*plain*basin;
}

// Terrain queries come in rows, often thousands of samples per chunk.
let last;
function nearby(i,j,seed,fault,deep){
  if(!last || last.i!==i || last.j!==j || last.seed!==seed || last.fault!==fault || last.deep!==deep)
    last={i,j,seed,fault,deep,site:network(i,j,seed,fault,deep)};
  return last.site;
}
export function faultRelief(x,z,depth,seed){
  if(depth<=48)return 0;
  let i=floor(x/FAULT),j=floor(z/FAULT);
  const X=x-i*FAULT,Z=z-j*FAULT;
  const fault=abs(X-HALF)+abs(Z-HALF)<HALF;
  if(!fault){if(X>=HALF)i++;if(Z>=HALF)j++;}
  const offset=fault ? .5 : 0;
  const dx=x-(i+offset)*FAULT,dz=z-(j+offset)*FAULT;
  const rr=dx*dx+dz*dz;
  if(rr>=42*42)return 0;
  const s=nearby(i,j,seed,fault,depth>=150);
  if(!s)return 0;
  const weight=strength(s,depth);
  if(!weight)return 0;
  const u=dx*s.sin+dz*s.cos,v=dx*s.cos-dz*s.sin;
  const {bank,end}=passage(s,u,v);
  const pit=ease(-4,1,-end), lip=2.2*pit;
  const trench=(1-ease(1.65+lip,7.9+lip,-bank))*(1-ease(5,14,-end));
  const spur=(1-ease(0,12,abs(abs(v)-23-u*.19)))*(1-ease(6,26,abs(u)));
  const crest=s.ridge*spur*ease(4,11,-bank)*(s.variant ? .15+.85*ease(180,201,depth) : 1);
  const rubble=.84*wave(.041*u+.022*v+s.phase)+.41*wave(.117*v-.037*u);
  const cut=min(max(0,399.5-depth),s.cut+2.2*pit+rubble);
  return weight*(1-ease(34,42,sqrt(rr)))*(crest-trench*cut);
}
