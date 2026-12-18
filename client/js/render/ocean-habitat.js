// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Metres in world space. The diver, camera, animals and renderer share this layout;
// it must not depend on tile upload order, graphics quality, time or visibility.
import { FAULT, faultAt, cathedralAt, gallery, offshoot, passage, faultRelief } from '../../../shared/seafloor.js';

export const CELL = 20;
export { habitat } from './sea-provinces.js';
export const REGIONS = ['Sun gardens', 'Ribbon forest', 'Twilight gardens', 'Glass depths'];
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function hash(i, j, seed) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ h >>> 16) >>> 0;
}
export function stream(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

// u runs between the mouths, v across. Sites never cross their cell boundary.
export function worldPoint(s, u, v) {
  return { x:s.x + u*s.sin + v*s.cos, z:s.z + u*s.cos - v*s.sin };
}
export function localPoint(s, x, z) {
  return { u:(x-s.x)*s.sin + (z-s.z)*s.cos, v:(x-s.x)*s.cos - (z-s.z)*s.sin };
}
export function vault(s, u) {
  if(s.levels){
    const {centre,width}=gallery(s,u), q=rockColumn(s,u,0);
    return {site:s,u,centre,width,edge:width+8,height:q.ceiling,crown:q.top};
  }
  if(s.buried){
    const f=clamp((u/s.length+1)*12,0,24), i=Math.min(23,Math.floor(f));
    const bed=s.spine[i]+(s.spine[i+1]-s.spine[i])*(f-i);
    const bell=1-(u/s.length)**2, k=u*.39+s.angle;
    return {width:s.width+bell+.76*Math.sin(k),edge:18.3+1.3*Math.sin(k*.73),
      height:bed+9.8+3.4*bell+1.2*Math.sin(k*.7),arch:3.1,
      crown:bed+19.7+1.7*Math.cos(k*.57),drop:1.24};
  }
  if(s.mega) {
    const k=u*.31+s.angle, bell=1-(u/s.length)**2;
    return {width:s.width+2.8*bell+.61*Math.sin(k),
      height:s.base+11+6.2*bell+1.32*Math.sin(k),edge:17.9+3.5*bell+Math.sin(k*.69),
      crown:s.base+18.7+9.2*bell+1.6*Math.cos(k),arch:4.5,drop:8.4};
  }
  const a = u/s.length, k = s.angle + 1.2*u, dome = 1-a*a;
  return {
    width:s.width + .32*dome + .17*Math.sin(k),
    height:s.base + 3.1 + .86*dome + .17*Math.cos(k),
    edge:5.45 + .75*dome + .24*Math.sin(.74*k),
    crown:s.base + 4.62 + 1.23*dome + .19*Math.sin(2*k)
  };
}
export const soffit = (rib, v) => rib.site?rockColumn(rib.site,rib.u,v).ceiling:rib.height - (rib.arch??1.16)*(v/rib.width)**2;
export const roof = (rib, v) => rib.site?rockColumn(rib.site,rib.u,v).top:rib.crown - (rib.drop??1.86)*(v/rib.edge)**2;

// Rough limestone domes support the larger colonies. The same radial profile
// is sampled by the shell builder, the swimmer and the animals.
export function ledgeY(l, radius) {
  const r = clamp(radius,0,1);
  return l.y+l.height*(1-.32*r*r-.68*r**6);
}
export function ledgeAt(l,x,z,margin=0) {
  const dx=x-l.x,dz=z-l.z;
  const a=(l.cos*dx-l.sin*dz)/(l.rx+margin), b=(l.sin*dx+l.cos*dz)/(l.rz+margin);
  const r=Math.sqrt(a*a+b*b);
  return r>=1 ? -Infinity : ledgeY(l,r);
}

function seaBed(g, x, z, sea, min) {
  const h = g.height(x,z);
  if (!(sea-h >= min) || g.water(x,z)?.kind !== 'sea' || g.island?.nearPad?.(x,z,1.5)) return null;
  return h;
}
function garden(g, i, j, seed, sea) {
  const x = (i+.5)*CELL, z = (j+.5)*CELL;
  const y = seaBed(g,x,z,sea,2.25);
  if (y == null) return null;
  const id = hash(i,j,seed), r = stream(id), depth = sea-y, angle = r()*Math.PI;
  const s = {i,j,id,x,y,z,depth,sea,angle,cos:Math.cos(angle),sin:Math.sin(angle),
    region:depth > 27 ? 3 : depth > 14 ? 2 : depth > 5 && Math.sin(x*.057)+Math.cos(z*.085) > -.12 ? 1 : 0,
    length:5.15+r()*1.52, width:2.65+r()*.63, cave:false, vent:null, roots:[]};
  // Relief and shelter are properties of the site, not of a camera or
  // a visit. Fish populations use them together with the regional food web.
  s.seed=seed;
  s.slope=Math.hypot(g.height(x+6,z)-g.height(x-6,z),g.height(x,z+6)-g.height(x,z-6))/12;
  // A different crossing in each district. Reject cliffs, bridges, land and thin roofs.
  const district = hash(Math.floor(i/3),Math.floor(j/3),seed);
  if (depth >= 7.45 && (i+300000)%3 === district%3 && (j+300000)%3 === (district>>>8)%3) {
    let hi = y, lo = y, clear = true;
    for (let a=-8;a<=8;a+=2) for (let b=-8;b<=8;b+=2) {
      const h = seaBed(g,x+a,z+b,sea,7.05);
      if (h == null) clear = false;
      else { hi = Math.max(hi,h); lo = Math.min(lo,h); }
    }
    if (clear && sea-hi>=7.92 && hi-lo < 4.8) Object.assign(s,{cave:true, base:hi+.03, toe:lo-.42});
  }
  // Bare sand channels between clumps; a rich centre and outlying satellite colonies.
  const count = s.cave ? 2 : 4 + Math.floor(r()*3);
  for (let n=0;n<count;n++) {
    const a = angle+n*2.4+r()*.8, d = n ? 3.7+4.8*r() : 2.3*r();
    const p = s.cave ? worldPoint(s, (r()-.5)*4, (n?1:-1)*7.65) :
      {x:x+Math.cos(a)*d,z:z+Math.sin(a)*d};
    const h = seaBed(g,p.x,p.z,sea,2.1);
    if (h != null) s.roots.push({...p, y:h, size:n && !s.cave ? .6+r()*.54 : 1.35});
  }
  if (s.cave || (depth > 6 && (depth > 18 || r()<.44))) {
    const p = worldPoint(s, s.cave ? -s.length-1.08 : -3.1, 1.55);
    const h = seaBed(g,p.x,p.z,sea,3);
    if (h != null) s.vent = {...p,y:h, rise:Math.min(11,sea-h-.62)};
  }
  if (!s.cave && depth>3.05 && s.roots.length && r()<.78) {
    const o=s.roots[0];
    const l={x:o.x,y:o.y,z:o.z,cos:s.cos,sin:s.sin,rx:2.14+r()*2,rz:1.58+r()*1.41,
      height:Math.min(1.03+r()*2.64,sea-o.y-2.17)};
    let clear=l.height>.68;
    for(let k=0;k<10 && clear;k++){
      const a=k*Math.PI*.2, u=l.rz*Math.sin(a), v=l.rx*Math.cos(a);
      const bed=seaBed(g,l.x+u*s.sin+v*s.cos,l.z+u*s.cos-v*s.sin,sea,1.8);
      if(bed==null || Math.abs(bed-l.y)>1.12)clear=false;
    }
    if(clear && (!s.vent || ledgeAt(l,s.vent.x,s.vent.z,1.2)===-Infinity))s.ledge=l;
  }
  return s;
}

function flatCathedral(g,i,j,seed,sea){
  const x=i*DISTRICT,z=j*DISTRICT,y=seaBed(g,x,z,sea,38);
  if(y==null)return null;
  const id=hash(i,j,seed^517),r=stream(id);
  const dx=g.height(x+14,z)-g.height(x-14,z), dz=g.height(x,z+14)-g.height(x,z-14);
  const angle=Math.atan2(dz,-dx)+.47*(r()-.5);
  const s={id,x,y,z,sea,angle,sin:Math.sin(angle),cos:Math.cos(angle),
    depth:sea-y,cave:true,mega:true,width:7.3+r()*2.4,length:24+10*r()};
  let hi=y,lo=y;
  for(let u=-36;u<=36;u+=4)for(let v=-24;v<=24;v+=4){
    const p=worldPoint(s,u,v), h=seaBed(g,p.x,p.z,sea,13);
    if(h==null)return null;
    if(Math.abs(v)<=12)hi=Math.max(hi,h);
    lo=Math.min(lo,h);
  }
  if(sea-hi<33)return null;
  return Object.assign(s,{base:hi+1,toe:lo-2.7});
}

// One lattice per family, both carved with the exact terrain seed. Keep
// synthetic flat seas (no Island) on the unexcavated fixture profile.
export const DISTRICT=FAULT;
const STEP=4,N=21;
function survey(g,i,j,sea,buried) {
  const seed=g.island.s;
  const offset=buried ? .5 : 0;
  const x=(i+offset)*DISTRICT,z=(j+offset)*DISTRICT;
  // Preserve the original inclined bedding, not a horizontal lid spanning
  // both sides of the hill. Height-only providers can sample uncut ground
  // just outside the catchment. Never infer a trench from depth alone.
  const natural=g.island.natural?((x,z)=>g.island.natural(x,z,true)):null;
  const datum=natural?natural(x,z):
    (g.height(x-43,z)+g.height(x+43,z)+g.height(x,z-43)+g.height(x,z+43))*.25;
  const depth=sea-datum;
  if(depth<54 || faultRelief(x,z,depth,seed)>-20)return null;
  const s=buried?faultAt(i,j,seed,depth):cathedralAt(i,j,seed,depth);
  if(!s)return null;
  const y=seaBed(g,s.x,s.z,sea,81);
  if(y==null || datum-y<20)return null;
  const levels=new Float32Array(N*N);
  for(let k=0;k<N;k++)for(let l=0;l<N;l++){
    const u=k*STEP-40,v=l*STEP-40;
    const p=worldPoint(s,u,v);
    levels[k*N+l]=natural?natural(p.x,p.z):datum;
  }
  Object.assign(s,{levels,y,sea,seed,depth:sea-y,rimDepth:depth,base:y,angle:Math.atan2(s.sin,s.cos),
    cave:true,mega:true,incised:!buried,buried});
  // A roof fall in a broad side chamber can leave an additional
  // opening between the junction and the side mouth.
  const arm=s.variant?s.branches[s.id%s.branches.length]:s.branches[1];
  if(arm && arm.width>4.15 && arm.length>25 && (!s.variant || s.phase<.53)){
    s.well=branchPoint(arm,16+3*arm.phase);
  }
  // Check the actual edited, gridded floor, including the approaches. No
  // false roofs on narrow shelves or where a branch would end in a cliff.
  for(let u=-33;u<=33;u+=3)for(let v=-33;v<=33;v+=3){
    const {bank,end}=passage(s,u,v);
    if(bank<-.85 || end<-3)continue;
    const p=worldPoint(s,u,v), bed=g.height(p.x,p.z), h=bedding(s,u,v);
    if(h-bed<17 || sea-h<48 || Math.abs(h-bedding(s,u+2,v))>2.48 ||
      Math.abs(h-bedding(s,u,v+2))>2.48)return null;
  }
  // The sounder should take a diver to open water, not the direction
  // of an old straight tunnel. Record the mouths in world coordinates
  // once here, including the smaller lateral channels and any roof fall.
  s.entries=[];
  const entrance=({u,v},shaft=false)=>{
    const q=worldPoint(s,u,v);
    if(rockColumn(s,u,v).cover<-.65)
      s.entries.push({...q,shaft,depth:sea-g.height(q.x,q.z)-4});
  };
  for(const u of [-s.length-3,s.length+3])entrance({u,v:gallery(s,u).centre});
  for(const b of s.branches)entrance(branchPoint(b,b.length+3));
  if(s.well)entrance(s.well,true);
  if(!buried){
    // Give the den routine a sill reference over its central patrol.
    // The moving animal still follows the local floor on steeper runs.
    let high=y,low=Infinity;
    for(let u=-.56*s.length;u<=.56*s.length;u+=1.5)for(const v of [-1,1]){
      const p=worldPoint(s,u,v);
      high=Math.max(high,g.height(p.x,p.z));
      low=Math.min(low,rockColumn(s,u,v).ceiling);
    }
    s.base=Math.max(y,Math.min(high,low-8.5));
  }
  return s;
}

function bedding(s,u,v){
  const x=clamp((u+40)/STEP,0,N-1),z=clamp((v+40)/STEP,0,N-1);
  const i=Math.min(N-2,Math.floor(x)),j=Math.min(N-2,Math.floor(z));
  const f=x-i,g=z-j,h=s.levels,k=i*N+j;
  const a=h[k]+(h[k+1]-h[k])*g,b=h[k+N]+(h[k+N+1]-h[k+N])*g;
  return a+(b-a)*f;
}

// Coordinates are local to the parent site. Use the full cross section at
// this u for pendants and colonies: it includes junctions, not a second lid.
export function branchPoint(b,d,offset=0){
  const {centre,width}=offshoot(b,d);
  return {u:centre+offset,v:d*b.side,width};
}

// Two signed distances define every surface: cover bounds the lid, bank
// bounds the navigable void. Positive bank at zero cover is a skylight lip.
// Roll the roof down into the cut at the outer edge, not up into a dome.
export function rockColumn(s,u,v){
  const {bank,end}=passage(s,u,v);
  let cover=Math.min(bank+8,end,37-Math.sqrt(u*u+v*v));
  if(s.well){
    const z=v-s.well.v,x=u-s.well.u+z*(s.phase-.5)+.046*z*z;
    cover=Math.min(cover,Math.sqrt(1.37*x*x+.72*z*z)-2.86);
  }
  const stone=bedding(s,u,v), phase=s.phase*6.28;
  const scallop=.49*Math.sin(.68*u+.34*v+phase)+.33*Math.cos(.51*v-.27*u);
  const ripple=.27*Math.sin(.32*u+phase-.15*v)+.13*Math.cos(.82*v+.57*u);
  const bevel=clamp(1-cover/2.85,0,1)**2;
  const top=stone+ripple-1.56*bevel-1.7*clamp(-bank/8,0,1)**3;
  const arch=clamp(1-bank/8,0,1);
  // Carve up into the overburden, never build up a hill above it. Fluted
  // fissures, rounded tubes and low-bedded galleries read differently
  // from the open water as well as under the diver's light.
  let ceiling=stone-(s.buried?9.1:8.5)-3.68*arch*arch+scallop+
    .89*Math.cos(.23*u-.28*v+phase)+.92*bevel;
  if(s.variant){
    const crown=1-arch;
    const ribs=Math.cos(.72*u+.16*v+phase);
    switch(s.variant){
      case 'Rift': ceiling+=2.72*crown*crown+.58*ribs; break;
      case 'Lava tube': ceiling+=2.02*crown-.83*arch+.48*Math.sin(.8*u-.22*v); break;
      case 'Scallop hall': ceiling+=.95*arch+1.24*scallop; break;
      case 'Arcade': ceiling+=1.86*crown+.55*ribs; break;
      case 'Pillar hall': ceiling+=1.37*Math.sin(.25*v+phase)*crown; break;
      case 'Crosscut': ceiling+=1.7*Math.abs(ribs)-.84; break;
    }
    ceiling=Math.min(ceiling,top-3);
  }
  return {bank,cover,top,ceiling};
}

export class OceanAtlas {
  constructor(terrain) {
    this.terrain = terrain;
    this.cache = new Map();
    this.districts = new Map();
  }
  sync() {
    const {ground,params} = this.terrain;
    if (!ground) return null;
    if (this.ground !== ground) {
      this.ground = ground;
      this.cache.clear(); this.districts.clear();
      this.seed = 5381;
      for (const ch of String(params.seed)) this.seed = Math.imul(33,this.seed) ^ ch.charCodeAt(0);
    }
    return ground;
  }
  deep(i,j) {
    if(!this.sync())return null;
    const key=i+','+j;
    if(!this.districts.has(key)){
      if(this.districts.size>=48)this.districts.delete(this.districts.keys().next().value);
      const sea=this.terrain.params.seaLevel;
      this.districts.set(key,this.ground.island?.s==null?flatCathedral(this.ground,i,j,this.seed,sea):
        survey(this.ground,i,j,sea,false));
    }
    return this.districts.get(key);
  }
  fault(i,j){
    if(!this.sync())return null;
    const key='fault:'+i+','+j;
    if(!this.districts.has(key)){
      if(this.districts.size>=48)this.districts.delete(this.districts.keys().next().value);
      this.districts.set(key,this.ground.island?.s==null?null:
        survey(this.ground,i,j,this.terrain.params.seaLevel,true));
    }
    return this.districts.get(key);
  }
  site(i,j) {
    const ground=this.sync();
    if(!ground)return null;
    const key = i+','+j;
    if (!this.cache.has(key)) {
      if (this.cache.size >= 144) this.cache.delete(this.cache.keys().next().value);
      const patch=garden(ground,i,j,this.seed,this.terrain.params.seaLevel);
      if(patch && patch.depth>16){
        const s=this.deep(Math.round(patch.x/DISTRICT),Math.round(patch.z/DISTRICT));
        if(s){
          const {u,v}=localPoint(s,patch.x,patch.z);
          if(s.levels?u*u+v*v<45*45:Math.abs(u)<s.length+15 && Math.abs(v)<37){
            patch.cave=false; patch.ledge=null; patch.vent=null; patch.chamber=s;
          }
        }
        const f=this.fault(Math.floor(patch.x/FAULT),Math.floor(patch.z/FAULT));
        if(f && Math.hypot(f.x-patch.x,f.z-patch.z)<43){
          patch.cave=false;patch.ledge=null;patch.vent=null;patch.chamber=f;
        }
        if(patch.depth>=17)patch.ledge=null;
        if(patch.depth>29){patch.cave=false; patch.vent=null;}
      }
      this.cache.set(key,patch);
    }
    return this.cache.get(key);
  }
  at(x,z) { return this.site(Math.floor(x/CELL),Math.floor(z/CELL)); }
  section(x,z,margin=.42) {
    // Both lattices can cross scatter tiles. Near a junction the closest
    // tile centre may be in open water, so never derive a lid from it.
    if(this.sync()?.island?.s!=null){
      const i=Math.round(x/DISTRICT),j=Math.round(z/DISTRICT);
      const dx=x-i*DISTRICT,dz=z-j*DISTRICT;
      const s=dx*dx+dz*dz<40*40?this.deep(i,j):
        (FAULT/2-Math.abs(dx))**2+(FAULT/2-Math.abs(dz))**2<40*40?
          this.fault(Math.floor(x/FAULT),Math.floor(z/FAULT)):null;
      if(s){
        const {u,v}=localPoint(s,x,z);
        const {bank,cover,top,ceiling}=rockColumn(s,u,v);
        if(cover < -margin)return null;
        // Pad for the rock displacement and interpolation across curved ribs.
        return {site:s,u,v,bank,top:top+.12+.2*margin,
          ceiling:bank>margin?ceiling-.12-.6*margin:-Infinity};
      }
    }
    const site=this.at(x,z),s=site?.chamber||site;
    if(s?.levels)return null;
    if (s?.ledge) {
      const top = ledgeAt(s.ledge,x,z,margin);
      return top===-Infinity ? null : {site:s,top:top+.06,ceiling:-Infinity};
    }
    if (!s?.cave) return null;
    const {u,v} = localPoint(s,x,z), a = Math.abs(u), b = Math.abs(v);
    if (a > s.length+margin) return null;
    const rib = vault(s,clamp(u,-s.length,s.length));
    if (b > rib.edge+margin) return null;
    return {site:s,u,v,top:roof(rib,Math.max(0,b-margin))+.12,
      ceiling:b < rib.width-margin ? soffit(rib,b+margin)-.12 : -Infinity};
  }
  aerated(x,y,z) {
    const vent = this.at(x,z)?.vent;
    return !!vent && y > vent.y && y < vent.y+vent.rise+.25 && (x-vent.x)**2+(z-vent.z)**2 < 1.45**2;
  }
}

// A photographable sighting needs a clear view, not just proximity to a
// fish on the other side of a tunnel wall. Only trace the best candidate.
export function clearSight(atlas, from, to) {
  const dx=to.x-from.x, dy=to.y-from.y, dz=to.z-from.z;
  const steps=Math.ceil(Math.hypot(dx,dy,dz)*2);
  for(let i=1;i<steps;i++) {
    const f=i/steps, x=from.x+dx*f, y=from.y+dy*f, z=from.z+dz*f;
    const q=atlas.section(x,z,0);
    if(q && y<q.top && y>q.ceiling || atlas.ground.height(x,z)>y) return false;
  }
  return true;
}

// A forced ascent under rock first follows the open passage. Steer towards the
// centreline so an uneven wall cannot snag a tired swimmer on the way out.
export function escapeCourse(section, feet) {
  if (!section?.site.cave || feet >= section.top-.14) return null;
  const {site:s,u,v} = section;
  if(s.levels){
    // Follow the tangent ahead as well as recentering. A swimmer in the
    // side run heads directly for its own shaft, not through a pillar.
    const {centre,width}=gallery(s,u), d=Math.abs(v);
    let along,across,b,best=width-Math.abs(v-centre);
    // At a bifurcation choose the lane on this side of the pier. The
    // first branch in the list can be on the other side of solid rock.
    if(d>5)for(const arm of s.branches){
      if(v*arm.side<=0)continue;
      const cross=offshoot(arm,d),gap=cross.width-Math.abs(u-cross.centre);
      if(gap>best){best=gap;b=arm;}
    }
    if(b){
      across=b.side*2.5;
      along=clamp((offshoot(b,d+.85).centre-u)*2.8,-3.4,3.4);
    }else{
      const sign=u<0?-1:1;
      along=sign*2.5;
      across=clamp((gallery(s,u+.85*sign).centre-v)*2.8,-3.4,3.4);
    }
    // Near a concave spur the nearer axis can change in one step. Take
    // a short inward stroke before resuming the tangent around the bend.
    if(section.bank<1 && passage(s,u+.1*along,v+.1*across).bank<section.bank){
      if(passage(s,u+.1*along,v).bank>passage(s,u,v+.1*across).bank)across=0;
      else along=0;
    }
    return {x:along*s.sin+across*s.cos,z:along*s.cos-across*s.sin};
  }
  const along = (u < 0 ? -1 : 1)*2.35, across = clamp(-v*2,-1.8,1.8);
  return {x:along*s.sin + across*s.cos,z:along*s.cos - across*s.sin};
}
