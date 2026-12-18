// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Spatial lookup of the exact ribbon's travel coordinates for buoyancy/current queries. Built once with the mesh.
import { riverSpeed, riverDomain, riverVelocityFactor } from './water-flow.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Reconstruct the sub-cell slip velocity at a rounded channel stone.
// Mirror inlandAroundStone. This affects probes only: never inject a
// second force or modify the solver's mass flux at a cell face.
export function stoneVelocity(current,x,z,r){
  if(!(r>.01))return current;
  const d=Math.hypot(x,z);
  if(d>=3.6*r)return current;
  if(d<.001)return {x:0,z:0};
  const t=clamp((d/r-1.2)/2.4,0,1),f=(1-t*t*(3-2*t))*Math.min(1,r*r/(d*d));
  const dot=(x*current.x+z*current.z)/(d*d);
  return {x:current.x+f*(.25*current.x-1.25*x*dot),z:current.z+f*(.25*current.z-1.25*z*dot)};
}
export class RiverFlowIndex {
  constructor(){this.cells=new Map();this.estuaryCells=new Set();}
  add(a,b,rocks=[]){
    const pad=Math.max(a.w,b.w)/2+4.5,dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz)||1;
    const corners=q=>{const nx=q.nx??-dz/len,nz=q.nz??dx/len,w=q.w/2+(q.step ? .36 : 4.5);return[[q.x-nx*w,q.z-nz*w],[q.x+nx*w,q.z+nz*w]];};
    const A=corners(a),B=corners(b),entry={a,b,rocks,quad:[A[0],A[1],B[1],B[0]]};
    entry.x0=Math.min(a.x,b.x)-pad;entry.x1=Math.max(a.x,b.x)+pad;
    entry.z0=Math.min(a.z,b.z)-pad;entry.z1=Math.max(a.z,b.z)+pad;
    for(let z=Math.floor(entry.z0/64);z<=Math.floor(entry.z1/64);z++)for(let x=Math.floor(entry.x0/64);x<=Math.floor(entry.x1/64);x++){
      const key=x+':'+z;let rows=this.cells.get(key);if(!rows)this.cells.set(key,rows=[]);rows.push(entry);
      if(a.seaLevel!==undefined||b.seaLevel!==undefined)this.estuaryCells.add(key);
    }
  }
  // Same bins as locate with zero reach, including both edges.
  overlaps(x0,z0,x1,z1){
    for(let z=Math.floor(z0/64);z<=Math.floor(z1/64);z++)for(let x=Math.floor(x0/64);x<=Math.floor(x1/64);x++){
      if(this.cells.has(x+':'+z))return true;
    }
    return false;
  }
  // An observer on the bank may sit beyond the ribbon's wet lookup. Search
  // adjacent spatial bins for simulation placement, never for water contact.
  locate(x,z,reach=0){
    let best=null,dist=Infinity;
    for(let cz=Math.floor((z-reach)/64);cz<=Math.floor((z+reach)/64);cz++)for(let cx=Math.floor((x-reach)/64);cx<=Math.floor((x+reach)/64);cx++){
    const rows=this.cells.get(cx+':'+cz);if(!rows)continue;
    for(const row of rows){
      if(x<row.x0-reach||x>row.x1+reach||z<row.z0-reach||z>row.z1+reach)continue;
      const{a,b}=row,dx=b.x-a.x,dz=b.z-a.z,len2=dx*dx+dz*dz;if(len2<1e-6)continue;
      const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/len2,0,1),px=a.x+dx*t,pz=a.z+dz*t,d=Math.hypot(x-px,z-pz),width=a.w+(b.w-a.w)*t;
      if(d>=dist||d>width/2+4.5+reach||reach===0&&!insideQuad(x,z,row.quad))continue;dist=d;best={row,t,px,pz,dx,dz,len:Math.sqrt(len2)};}
    }return best;
  }
  // The terrain query classifies a bed below sea level as ocean, even
  // upstream where the river free surface is still higher. Only look up
  // channel coordinates in the small set of actual estuary bins.
  estuaryAt(x,z,time=0){
    if(!this.estuaryCells.has(Math.floor(x/64)+':'+Math.floor(z/64)))return null;
    const q=this.sample(x,z,time,true);
    return q?.seaLevel!==undefined?q:null;
  }
  nearCentre(x,z,reach){const q=this.locate(x,z,reach);return q?{centreX:q.px,centreZ:q.pz}:null;}
  sample(x,z,time,reference=false){
    const best=this.locate(x,z);if(!best)return null;
    const{row:{a,b,rocks},t,px,pz,dx,dz,len}=best,cross=(-(x-px)*dz+(z-pz)*dx)/len;
    const travel=a.travel+(b.travel-a.travel)*t,along=a.s+(b.s-a.s)*t,rough=clamp((a.slope+(b.slope-a.slope)*t)*3,0,1);
    // Match the actual interpolated travel clock at a change in grade, not a
    // second speed evaluated from interpolated roughness.
    const duration=b.travel-a.travel,speed=duration>1e-6?len/duration:riverSpeed(rough);
    const width=a.w+(b.w-a.w)*t,factor=riverVelocityFactor(cross,width),join=(a.join??1)+((b.join??1)-(a.join??1))*t;
    const domain=riverDomain(cross,travel,time);let head=0;
    const rock=rocks.find(o=>Math.abs(along-o.s)<o.r*9);
    if(rock){const X=cross-rock.cross,Z=along-rock.s,R=rock.r*.8,r2=X*X+Z*Z,aa=R*R/Math.max(r2,R*R);
      domain[0]-=X*aa;domain[1]+=Z*aa*1.5/Math.max(rock.speed,.3);
      const cs=(X*X-Z*Z)/Math.max(r2,.001),q=clamp((Math.sqrt(r2)-R*4)/(R*4),0,1),fade=1-q*q*(3-2*q);
      head=clamp(rock.speed*rock.speed/(2*9.81)*(1-(1+2*aa*cs+aa*aa)),-.16,.16)*fade;
    }
    const result={riverId:a.riverId,x:domain[0],z:domain[1],cross,along,travel,direction:{x:dx/len,z:dz/len},slope:Math.max(0,(a.y-b.y)/len),centreX:px,centreZ:pz,level:a.y+(b.y-a.y)*t+.04,gain:1+rough*.8,rough,head,width,join,factor,current:{x:dx/len*speed*factor,z:dz/len*speed*factor}};
    if(a.seaLevel!==undefined||b.seaLevel!==undefined){
      result.seaLevel=a.seaLevel??b.seaLevel;
      result.seaMix=(a.seaMix??0)*(1-t)+(b.seaMix??0)*t;
    }
    if(a.grade!==undefined&&b.grade!==undefined)result.grade=a.grade+(b.grade-a.grade)*t;
    if(!reference){const state=this.fluid?.sample(x,z,result.level);if(state){result.fluid=state;result.current.x+=(state.u-result.current.x)*state.weight;result.current.z+=(state.v-result.current.z)*state.weight;}}
    if(!reference&&rock&&Number.isFinite(rock.x+rock.z)){
      result.current=stoneVelocity(result.current,x-rock.x,z-rock.z,rock.r*.8);
    }
    return result;
  }
}

// Two triangles exactly cover the drawn ribbon quad; unlike endpoint capsules,
// this never claims the vertical waterfall's empty horizontal span as deep water.
function insideQuad(x,z,p){
 const triangle=(a,b,c)=>{if(Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))<1e-8)return false;const cross=(u,v)=>(v[0]-u[0])*(z-u[1])-(v[1]-u[1])*(x-u[0]);const A=cross(a,b),B=cross(b,c),C=cross(c,a);return Math.min(A,B,C)>=-1e-5||Math.max(A,B,C)<=1e-5;};
 return triangle(p[0],p[1],p[3])||triangle(p[1],p[2],p[3]);
}
