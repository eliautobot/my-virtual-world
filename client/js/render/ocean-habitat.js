// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Metres in world space. The diver, camera, animals and renderer share this layout;
// it must not depend on tile upload order, graphics quality, time or visibility.
import { FAULT, faultAt } from '../../../shared/seafloor.js';

export const CELL = 20;
export function habitat(x,z,depth) {
  if(depth>78 && Math.cos(z*.03+x*.031)>.06)return 'Caldera fields';
  if(depth>=64)return 'Midnight rift';
  if(depth>=39)return 'Prism gorge';
  if(depth>=17)return Math.cos(x*.043+z*.022)>-.42?'Titan kelp':'Shadow banks';
  return null;
}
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
export const soffit = (rib, v) => rib.height - (rib.arch??1.16)*(v/rib.width)**2;
export const roof = (rib, v) => rib.crown - (rib.drop??1.86)*(v/rib.edge)**2;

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

// A second scale, independent of the 20 m scatter cells. Align a cavern
// roughly along the contours and leave a completely clear route at both ends.
export const DISTRICT=120;
function cathedral(g,i,j,seed,sea){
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

// Sample the actual post-carve ground at each mesh rib. Do not span
// a shallow shelf, edited terrain, or a blind exit with a solid lid.
function undercroft(g,i,j,sea){
  if(g.island?.s==null)return null;
  const s=faultAt(i,j,g.island.s);
  if(!s)return null;
  const y=g.height(s.x,s.z);
  if(sea-y<72 || g.water(s.x,s.z)?.kind!=='sea')return null;
  const spine=[];
  let low=y;
  for(let k=-12;k<=12;k++){
    const u=s.length*k/12, p=worldPoint(s,u,0), h=g.height(p.x,p.z);
    if(sea-h<69 || k>-12 && Math.abs(h-spine.at(-1))>1.95)return null;
    spine.push(h);low=Math.min(low,h);
    for(const v of [-5,5]){
      const w=worldPoint(s,u,v);
      if(g.height(w.x,w.z)>h+4.7)return null;
    }
  }
  return {...s,y,sea,spine,depth:sea-y,base:y,toe:low-5,angle:Math.atan2(s.sin,s.cos),
    cave:true,mega:true,buried:true};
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
      this.districts.set(key,cathedral(this.ground,i,j,this.seed,this.terrain.params.seaLevel));
    }
    return this.districts.get(key);
  }
  fault(i,j){
    if(!this.sync())return null;
    const key='fault:'+i+','+j;
    if(!this.districts.has(key)){
      if(this.districts.size>=48)this.districts.delete(this.districts.keys().next().value);
      this.districts.set(key,undercroft(this.ground,i,j,this.terrain.params.seaLevel));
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
          if(Math.abs(u)<s.length+15 && Math.abs(v)<37){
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
    // Query the fault in world coordinates, not by the nearest scatter
    // cell: the two mouths and their walls straddle multiple patches.
    const site=this.at(x,z), f=this.fault(Math.floor(x/FAULT),Math.floor(z/FAULT));
    const s=f && Math.hypot(f.x-x,f.z-z)<34 ? f : site?.chamber||site;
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
  const along = (u < 0 ? -1 : 1)*2.35, across = clamp(-v*2,-1.8,1.8);
  return {x:along*s.sin + across*s.cos,z:along*s.cos - across*s.sin};
}
