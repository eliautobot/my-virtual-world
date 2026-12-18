// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { stream,worldPoint,localPoint,habitat,rockColumn } from './ocean-habitat.js';
import { heatAt,volcanoDistance } from '../../../shared/ocean-basins.js';
import { foodWeb } from './whale-routes.js';

const {sin,cos}=Math;

// Patches span several terrain cells: an up-current reef face can grade
// into a quiet pocket of filter feeders before the next depth band.
// Each row specifies exposed / sheltered beds and a scattered fringe.
const belts={
  'Titan kelp':['lily','tunicate','grass'],
  'Shadow banks':['tunicate','vase','grass'],
  'Sea fan terraces':['primnoa','vase','lily'],
  'Prism gorge':['tunicate','vase','pipe'],
  'Blue escarpment':['primnoa','tunicate','lily'],
  'Lantern gardens':['tunicate','lily','polyp'],
  'Midnight rift':['primnoa','harp','tunicate'],
  'Pale silt plain':['pen','lily','basket'],
  'Glass sponge basin':['harp','vase','basket'],
  'Black coral walls':['primnoa','lily','velvet'],
  'Manganese flats':['lily','harp','ore'],
  'Knife-edge canyon':['primnoa','harp','lily'],
  'Cold basin':['harp','lily','basket'],
  'Caldera fields':['mussel','tubeworm','basalt']
};
function bed(zone,x,z,shear,roll){
  const a=.033*x+.011*z+1.47*cos(z*.049)+.62*shear;
  const b=sin(a)+.48*cos(.057*z-.021*x)+.83*shear;
  const types=belts[zone]||belts['Shadow banks'];
  return types[roll<.19?2:b>.34*roll?0:1];
}
const halls={
  'Rift':['harp','lily','basket'],
  'Pillar hall':['vase','primnoa','lily'],
  'Crosscut':['lily','harp','primnoa'],
  'Arcade':['primnoa','vase','basket'],
  'Scallop hall':['basket','harp','lily'],
  'Lava tube':['mussel','tubeworm','basalt']
};
// Settle organisms against the scanned rock, including in the cross runs.
// No scatter in the navigable spine or the diver's vertical exit shafts.
function galleryLife(s,g,add,r){
  const hot=heatAt(s.x,s.z,s.depth)>.26;
  const chalk=s.depth<110, black=s.depth>177;
  const types=hot?halls['Lava tube']:(halls[s.variant]||['vase','lily','primnoa']);
  const fringe=stream(s.id^0x14b6855b);
  let stacks=0;
  for(let j=0;j<620;j++){
    const u=(r()-.5)*66,v=(r()-.5)*66;
    const {top,ceiling,cover,bank}=rockColumn(s,u,v);
    if(cover<1.26)continue;
    const {x,z}=worldPoint(s,u,v);
    const y=g.height(x,z), k=.32+1.41*r();
    if(j%8===0 && cover>3 && bank>1.5){
      add('stone',x,top-.16,z,k,.31*k,k*.68);
      if(j%3===0)add(black?'basket':'pen',x,top-.02,z,.61*k,k,.61*k);
    }
    if(bank<.35 || bank>2.45 || ceiling-y<4)continue;
    // Rib and arch edges host repeated runs of the same organism.
    const stripe=sin(.39*u+.26*v+s.phase*10);
    const occupant=types[stripe<-.44?0:stripe>.32?1:2];
    const high=j%3===0;
    if(high){
      if(!black && j%4===0)add('spire',x,ceiling+.18,z,k*.47,-k*1.34,k*.46);
      else {
        const ceilingLife=j%5===0?'tunicate':black?'basket':'polyp';
        add(ceilingLife,x,ceiling+.07,z,k*.48,-k*(s.variant==='Arcade'?1.18:.76),k*.49);
      }
    }else{
      if(hot && s.sea-y>311 && heatAt(x,z,s.sea-y)>.44 && stacks<3 && bank>1.49 && ceiling-y>7.5){
        add('smoker',x,y-.19,z,.87,2.46+.57*k,.94);
        stacks++;
        continue;
      }
      // The base and its animal overlap; avoid floating colonies at the foot
      // of a steep wall. Keep the lane between ledges free for an ascent.
      add(hot?'basalt':'stone',x,y-.16,z,k*.72,k*.53,k*.6);
      const hue=hot?'mussel':chalk?'lace':black?'velvet':'bell';
      const id=j%5===0?hue:occupant;
      const rise=id==='harp'?1.66:id==='primnoa'?1.38:1.04;
      add(id,x,y+.13*k-.06,z,k*.76,k*rise,k*.68,s.angle+stripe*.45);
      // A mix of ages along a ledge. Survey each holdfast separately:
      // tilting an entire colony as a flat row leaves gaps on the talus.
      const count=2+Math.floor(fringe()*4);
      for(let i=0;i<count;i++){
        const a=2.39996*i+stripe,r0=.57+1.16*fringe();
        const du=r0*cos(a),dv=r0*sin(a);
        const q=rockColumn(s,u+du,v+dv);
        if(q.cover<.66||q.bank<.47||q.bank>3.05)continue;
        const {x:X,z:Z}=worldPoint(s,u+du,v+dv),Y=g.height(X,Z);
        if(Math.abs(Y-y)>1.12||q.ceiling-Y<2.2)continue;
        const type=hot?(i?'mussel':'tubeworm'):i===0?'tunicate':i===1?'lily':i===2?'polyp':occupant;
        const size=.26+fringe()*.47;
        add(type,X,Y-.046,Z,size,size*(1.22+fringe()*.46),size,a,i>1);
      }
    }
  }
}

// High-flow walls feed fans, sediment traps favour glass sponges, radial
// clusters of tube worms follow the sulphide chimneys. Never seed from a
// swimmer or a clock. Two sides of a plain can have very different edges.
export function colonies(s,g,add){
  const r=stream(s.id^0x5174a2af);
  if(s.levels){galleryLife(s,g,add,r);return;}
  const {shear,bloom}=foodWeb(s.x,s.z,s.seed);
  const bearing=Math.atan2(.7+shear,.72-bloom);
  const garden=bloom+.23*Math.abs(shear);
  const sparse=habitat(s.x,s.z,s.depth);
  if(sparse==='Pale silt plain' && garden<.86 && r()<.9)return;
  if(sparse==='Manganese flats' && garden<.54)return;
  // Colonies at a transition get their own random sequence so enriching
  // the boundary cannot move an existing vent mouth or kelp holdfast.
  const fringe=stream(s.id^0x4f71ab2);
  for(const root of s.roots){
    const {x,y,z}=root,d=s.sea-y;
    if(s.chamber){
      const {u,v}=localPoint(s.chamber,x,z);
      if(s.chamber.levels && Math.hypot(u,v)<39 || Math.abs(u)<s.chamber.length+11 && Math.abs(v)<s.chamber.width+2)continue;
    }
    const zone=habitat(x,z,d);
    const k=.78+r()*.96, h=heatAt(x,z,d);
    const high=s.slope>.46;
    const seed=(name,scale,sy,sz=scale)=>add(name,x,y-.064,z,scale,sy,sz,bearing+.67*(r()-.5));
    function group(name,n,w,height,reach){
      for(let i=0;i<n;i++){
        const a=r()*.79+i*2.4, radius=reach*(.2+.91*r());
        const X=x+radius*sin(a),Z=z+radius*cos(a),Y=g.height(X,Z);
        if(Math.abs(y-Y)>1.76 || s.chamber && Math.hypot(X-s.chamber.x,Z-s.chamber.z)<38)continue;
        const s0=(.41+.72*r())*w;
        add(name,X,Y-.035,Z,s0,s0*height,s0,bearing+r()*1.2,i>2);
      }
    }
    // Broken ribbons of soft bottom are deliberate negative space.
    const quiet=zone==='Pale silt plain'||zone==='Manganese flats'||zone==='Cold basin';
    const seam=.5+.5*cos(.043*x+.027*z+1.3*sin(.036*z)+shear);
    if(fringe()< (quiet?.15:.59)*(.38+seam) && volcanoDistance(x,z)>28){
      const type=bed(zone,x,z,shear,fringe());
      const n=type==='mussel'?6:quiet?2:3;
      const spread=type==='mussel'?.47:.86;
      for(let j=0;j<n;j++){
        const side=(j-1)*spread,run=1.14+.61*fringe();
        const X=x+run*cos(bearing)+side*sin(bearing),Z=z-run*sin(bearing)+side*cos(bearing);
        const Y=g.height(X,Z);
        if(Math.abs(Y-y)>1.22 || s.chamber && Math.hypot(X-s.chamber.x,Z-s.chamber.z)<39)continue;
        const size=(.39+fringe()*.64)*k;
        add(type,X,Y-.038,Z,size,size*(type==='harp'?1.85:1.32),size,bearing+.25*fringe(),j>2);
      }
    }
    if(zone==='Pale silt plain'){
      if(r()<.26)group('pen',2+r()*4,.84,1.31,3.8);
      else if(r()<.13)seed('ore',.52,.47);
    }else if(zone==='Manganese flats'){
      if(r()<.53)group('ore',3+r()*4,k*.75,.69,4.4);
      if(r()<.12)seed('basket',.56,1.03);
    }else if(zone==='Caldera fields'){
      const r0=volcanoDistance(x,z);
      if(r0<12)continue;
      seed('basalt',k*1.6,k*1.2);
      if(r0<29)continue;
      if(h>.47 && d>313 && r()<.75){
        const rise=Math.min(3.2+r()*6.1,d-301);
        seed('smoker',k,rise);
        group('tubeworm',5,1.21,1.38,3.2);
        for(let j=0;j<4;j++){
          const a=bearing+1.57*j, X=x+1.36*k*cos(a),Z=z+1.36*k*sin(a);
          const Y=g.height(X,Z);
          if(Math.abs(y-Y)<.82)add('mussel',X,Y-.03,Z,.9*k,.74*k,.84*k,a);
        }
      }else group('basalt',3,k,.72,2.43);
    }else if(zone==='Cold basin'){
      if(r()<.77)continue;
      group('ore',4,k,.84,2.85);
      if(garden>.84)group('basket',2,.98,1.96,4);
    }else if(zone==='Glass sponge basin'){
      if(garden<.29 || r()<.24)continue;
      seed('basket',k,k*2.4);
      group('basket',3,k*.69,1.96,2.16);
      if(r()<.43)group('pen',3,.79,1.33,2.8);
    }else if(zone==='Knife-edge canyon'){
      seed('stone',k*1.27,k*(high?3.2:.74));
      if(r()<.25)group('velvet',2,k,1.74,2.3);
      if(r()<.27)group('basket',3,k*.68,1.65,2.2);
    }else if(zone==='Black coral walls' || zone==='Sea fan terraces'){
      seed('stone',k,k*.86);
      seed(zone==='Black coral walls'?'velvet':'lace',k*1.5,k*1.91);
      group(zone==='Black coral walls'?'velvet':'pen',3,k*.73,1.36,2.75);
      if(garden>.55)group('pipe',2,.81,1.32,2.1);
    }else if(zone==='Lantern gardens'){
      if(r()<.28)continue;
      seed('bell',k,k*1.74);
      group('pen',3,k*.67,1.55,2.1);
      if(r()<.46)group('polyp',4,.81,1.14,3.42);
    }else if(zone==='Midnight rift'){
      seed('stone',k*1.24,k*(high?2.8:1.2));
      if(garden>.54)group('basket',3,k*.78,1.91,3.48);
      if(r()<.34)group('bell',2,k,1.52,2);
    }else if(zone==='Blue escarpment'){
      seed('stone',k*1.87,k*2.4);
      if(r()<.57)group('velvet',3,1.14,1.3,3.1);
      else group('lace',4,1.43,1.2,3.8);
    }else{
      seed('stone',k,1.7*r()+.65,k*.83);
      if(zone==='Titan kelp' && !s.chamber){
        seed('veil',1.67,Math.min(d-1.65,12+r()*15));
        group('grass',5,k*.82,1.5,3.7);
      }else if(zone==='Prism gorge'){
        seed('spire',k,2+r()*5.2);
        group('spire',3,k*.78,1.38,2.74);
      }else seed('lace',k,k*.92);
      group(r()<.46?'polyp':'bell',4,k*.71,1.32,3.6);
    }
  }
}
