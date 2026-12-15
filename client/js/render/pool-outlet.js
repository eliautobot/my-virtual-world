// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Float32BufferAttribute } from 'three';
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};

// Match the real, resampled river section, not the straight-line bearing
// from the lip. A bend can turn considerably before it leaves a pool.
export function fitPoolOutlets(rows,pools,river,index){
 const outlets=index.outlets??=new Map();
 for(const k of pools){
  if(k.river!==river)continue;
  for(let i=1;i<rows.length-1;i++){
   const p=rows[i],prev=rows[i-1];
   if(!prev.hide||p.hide||p.brk||prev.brk||Math.abs(p.y-k.level)>1.5||
      Math.hypot(prev.x-k.x,prev.z-k.z)>k.r)continue;
   const dx=p.nz,dz=-p.nx;
   if((p.x-k.x)*dx+(p.z-k.z)*dz<=0)continue;
   const length=Math.max(2,.38*k.r);
   outlets.set(k.id,{x:p.x,z:p.z,dx,dz,half:p.w*.5+4.5,length});
   // The first wet cross-section is at the lake's stage. Restore the
   // natural grade progressively. Preserve lips and their tangents.
   for(let j=i;j<rows.length;j++){
    const a=rows[j],d=a.s-p.s;
    if(d>=length||a.brk||a.join<1)break;
    a.y=k.level-.04+(a.y+.04-k.level)*smooth(d/length);
   }
   for(let j=i;j+1<rows.length;j++){
    const a=rows[j],b=rows[j+1];
    if(a.s-p.s>=length||a.brk||a.join<1)break;
    a.slope=(a.y-b.y)/Math.max(.001,Math.hypot(b.x-a.x,b.z-a.z));
   }
   break;
  }
 }
}

// Wind waves lose fetch inside the narrow throat. Use the same suppression
// for hull heave and the surface. This never suppresses solver displacement.
export function outletBlend(outlet,x,z){
 if(!outlet)return 0;
 const {x:X,z:Z,dx,dz,half}=outlet;
 const along=(x-X)*dx+(z-Z)*dz,cross=Math.abs((z-Z)*dx-(x-X)*dz);
 return smooth((along+5)/5)*smooth((half+1-cross)/2);
}

// Lake vertices behind a descending reach must not form a level lid
// above it. Fit the submerged overlap to the actual query triangles.
// Preserve the absolute bed and do not clip near the ribbon's outer edge.
export function fitPoolMesh(mesh,index){
 const k=mesh.userData.lake,exit=k?.pool&&index?.outlets?.get(k.id);
 if(!exit)return;
 const g=mesh.geometry,{position:p,aBed:bed}=g.attributes;
 if(g.attributes.aRiver)return;
 const seam=new Float32BufferAttribute(new Float32Array(p.count*3),3);
 for(let i=0;i<p.count;i++){
  const x=k.x+p.getX(i),z=k.z+p.getZ(i);
  const along=(x-exit.x)*exit.dx+(z-exit.z)*exit.dz;
  const wind=outletBlend(exit,x,z);
  const q=along>=-.01&&index.sample(x,z,0,true);
  let cover=0;
  if(q&&q.riverId===k.river&&q.join>=1&&Math.abs(q.level-k.level)<2){
   cover=smooth((q.width*.5+4.5-Math.abs(q.cross))/2);
   const offset=(q.level-k.level-.018)*cover;
   p.setY(i,offset);bed.setX(i,bed.getX(i)-offset);
  }
  seam.setXYZ(i,along,cover,Math.max(cover,wind));
 }
 g.setAttribute('aRiver',seam);g.computeBoundingSphere();
 p.needsUpdate=bed.needsUpdate=true;
}
