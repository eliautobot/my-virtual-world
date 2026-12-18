// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

// Local dyadic refinement of the two original triangle planes per grid cell.
// Never resample the terrain function here: roads, holes and attachment
// points follow the worker's exact surface, including the diagonal.
const {max,min,round,sqrt}=Math;
const buffer=(count,size,type=Float32Array)=>new THREE.BufferAttribute(new type(count*size),size).setUsage(THREE.DynamicDrawUsage);
export class BedPatch {
  constructor(tile,high) {
    this.tile=tile;
    const base=this.base=tile.mesh.geometry, n=tile.n;
    const g=this.g=new THREE.BufferGeometry();
    const cap=high?48000:18000;
    const count=base.attributes.position.count;
    const pos=buffer(cap,3),nor=buffer(cap,3);
    pos.array.set(base.attributes.position.array);nor.array.set(base.attributes.normal.array);
    g.setAttribute('position',pos);g.setAttribute('normal',nor);
    g.setIndex(buffer(cap*6,1,Uint16Array));
    g.boundingBox=base.boundingBox.clone().expandByScalar(.081);
    g.boundingSphere=g.boundingBox.getBoundingSphere(new THREE.Sphere());
    this.mid=new Map();
    this.high=high;
    this.first=count;
    // Decisions are made on the shared hypotenuse, not the triangle
    // centre. Each parent has enough extra reach for both of its children.
    this.radii=[];
    for(let len=tile.S/n*Math.SQRT2;len>(high?.064:.128);len/=Math.SQRT2){
      const reach=high?(len<.14?2.54:len<.28?5.12:6.85):(len<.28?2.3:4.84);
      this.radii.push((reach+1.58*len)**2);
    }
  }
  focus(cx,cz) {
    if(this.cx===cx && this.cz===cz)return;
    this.cx=cx;this.cz=cz;
    const {tile,g,base,radii,mid}=this;
    const x=cx-tile.x0,z=cz-tile.z0;
    const p=g.attributes.position.array,n=g.attributes.normal.array,f=g.index.array;
    mid.clear();
    let verts=this.first,idx=0;
    function triangle(a,b,c,level){
      if(level<radii.length){
        const j=3*b,k=3*c;
        const X=(p[j]+p[k])*.5,Z=(p[j+2]+p[k+2])*.5;
        if((X-x)**2+(Z-z)**2<radii[level]){
          const id=min(b,c)*65536+max(b,c);
          let m=mid.get(id);
          if(m===undefined){
            m=verts++;mid.set(id,m);
            const i=3*m;
            p[i]=X;p[i+1]=(p[j+1]+p[k+1])*.5;p[i+2]=Z;
            for(let t=0;t<3;t++)n[i+t]=(n[j+t]+n[k+t])*.5;
          }
          triangle(m,a,b,level+1);triangle(m,c,a,level+1);
          return;
        }
      }
      f[idx++]=a;f[idx++]=b;f[idx++]=c;
    }
    function skirt(a,b,bottom){
      const m=mid.get(min(a,b)*65536+max(a,b));
      if(m===undefined){f[idx++]=a;f[idx++]=b;f[idx++]=bottom;}
      else {skirt(a,m,bottom);skirt(m,b,bottom);}
    }
    const src=base.index.array,end=tile.n*tile.n*6;
    for(let i=0;i<end;i+=6){
      triangle(src[i],src[i+1],src[i+2],0);
      triangle(src[i+5],src[i+3],src[i+4],0);
    }
    for(let i=end;i<src.length;i+=6){
      skirt(src[i],src[i+1],src[i+2]);
      f[idx++]=src[i+3];f[idx++]=src[i+4];f[idx++]=src[i+5];
    }
    if(verts>p.length/3 || idx>f.length){this.restore();return;}
    g.setDrawRange(0,idx);
    for(const attr of [g.attributes.position,g.attributes.normal,g.index]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,attr===g.index?idx:verts*3);
      attr.needsUpdate=true;
    }
    this.vertices=verts;
    tile.mesh.geometry=g;
    tile.mesh.material.userData.bedReach.value=this.high?6:4;
  }
  restore(){
    this.tile.mesh.geometry=this.base;
    this.tile.mesh.material.userData.bedReach.value=0;
  }
  dispose(){this.restore();this.g.dispose();}
}

// Update only when crossing a metre boundary. Displacement itself stays
// fixed in world space, tapering to the material normal before the outer ring.
export function focusBed(terrain,cam) {
  const high=terrain.quality==='high',radius=high?6:4;
  const wet=cam.y<terrain.params.seaLevel-.025;
  if(!wet && !terrain.bedTiles?.size)return;
  const active=terrain.bedTiles??=new Set();
  for(const t of active){
    const dx=max(0,t.x0-cam.x,cam.x-t.x0-t.S),dz=max(0,t.z0-cam.z,cam.z-t.z0-t.S);
    const box=t.bed.base.boundingBox;
    if(!wet || !t.mesh.parent || dx*dx+dz*dz>(radius+2)**2 ||
       cam.y>box.max.y+radius+2 || cam.y<box.min.y-radius-2){
      t.bed.dispose();t.bed=null;active.delete(t);
    }
  }
  if(!wet)return;
  for(const key of terrain.shown){
    const t=terrain.tiles.get(key);
    if(!t || t.level!==0 || t.bed || !t.mesh.parent || !t.mesh.material.userData.bedReach)continue;
    const box=t.mesh.geometry.boundingBox;
    if(cam.y>box.max.y+radius+.2 || cam.y<box.min.y-radius-.2)continue;
    const dx=max(0,t.x0-cam.x,cam.x-t.x0-t.S),dz=max(0,t.z0-cam.z,cam.z-t.z0-t.S);
    if(dx*dx+dz*dz>(radius+.45)**2)continue;
    t.bed=new BedPatch(t,high);active.add(t);
  }
  for(const t of active)t.bed.focus(round(cam.x),round(cam.z));
}
