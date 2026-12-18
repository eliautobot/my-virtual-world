// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

// Refine only the part of a vault in swimming reach. Each edge decides
// whether to split from its endpoints, never from a triangle's third point.
// Reuse interpolated normals and pigment so seams survive LOD changes.
const {min,max,sqrt}=Math;
export class CarvedWall {
  constructor(mesh,high){
    this.mesh=mesh;this.base=mesh.geometry;this.high=high;
    this.pool=new Map();this.eye=new THREE.Vector3();
    this.anchor=new THREE.Vector3(Infinity,Infinity,Infinity);
    this.g=new THREE.BufferGeometry();
    const g=this.g,source=this.base;
    this.cap=source.attributes.position.count+(high?23500:9400);
    for(const [key,a] of Object.entries(source.attributes)){
      const out=new THREE.BufferAttribute(new Float32Array(a.itemSize*this.cap),a.itemSize);
      out.setUsage(THREE.DynamicDrawUsage);out.array.set(a.array);
      g.setAttribute(key,out);
    }
    this.attributes=Object.values(g.attributes);
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(6*this.cap),1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere=source.boundingSphere.clone();g.boundingSphere.radius+=.08;
  }
  focus(world){
    const {mesh,eye,anchor,pool,g,base,attributes,high,cap}=this;
    eye.copy(world).sub(mesh.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP,-mesh.rotation.y).round();
    if(eye.equals(anchor))return;
    anchor.copy(eye);pool.clear();
    const p=g.attributes.position.array,ix=g.index.array;
    let count=base.attributes.position.count,used=0;
    const ratio=high?1:1.95;
    function priority(a,b){
      const j=3*a,k=3*b;
      const l=(p[j]-p[k])**2+(p[j+1]-p[k+1])**2+(p[j+2]-p[k+2])**2;
      if(l<.0073*ratio)return 0;
      const dx=(p[j]+p[k])*.5-eye.x,dy=(p[j+1]+p[k+1])*.5-eye.y,dz=(p[j+2]+p[k+2])*.5-eye.z;
      const reach=(l<.028*ratio?2.52:l<.112*ratio?4.1:6.4)+.57*sqrt(l);
      return dx*dx+dy*dy+dz*dz<reach*reach?l:0;
    }
    function split(a,b,c){
      if(count>=cap||used>=ix.length)return;
      const ab=priority(a,b),bc=priority(b,c),ca=priority(c,a);
      if(!ab&&!bc&&!ca){ix[used++]=a;ix[used++]=b;ix[used++]=c;return;}
      if(bc>ab && bc>=ca){const t=a;a=b;b=c;c=t;}
      else if(ca>ab){const t=a;a=c;c=b;b=t;}
      const id=min(a,b)*65536+max(a,b);
      let m=pool.get(id);
      if(m===undefined){
        m=count++;pool.set(id,m);
        for(const attr of attributes){
          const v=attr.array,n=attr.itemSize;
          for(let j=0;j<n;j++)v[n*m+j]=.5*(v[n*a+j]+v[n*b+j]);
        }
      }
      split(a,m,c);split(m,b,c);
    }
    const src=base.index.array;
    for(let i=0;i<src.length;i+=3)split(src[i],src[i+1],src[i+2]);
    if(count>=cap||used>=ix.length){mesh.geometry=base;return;}
    for(const a of [...attributes,g.index]){
      a.clearUpdateRanges();a.addUpdateRange(0,a===g.index?used:count*a.itemSize);a.needsUpdate=true;
    }
    this.vertices=count;g.setDrawRange(0,used);mesh.geometry=g;
  }
  dispose(){this.mesh.geometry=this.base;this.g.dispose();}
}

// Test distance to the *wall*, not the centre of a potentially 70 m tunnel.
// Quantise the local query; a patch includes an extra metre for motion.
export function wallDetail(p,eye,high){
  const s=p.shell;
  if(p.wallEye?.distanceToSquared(eye)<.45)return;
  (p.wallEye??=new THREE.Vector3()).copy(eye);
  const at=p.wallEye.clone().sub(s.position).applyAxisAngle(THREE.Object3D.DEFAULT_UP,-s.rotation.y);
  const a=(p.wall?.base||s.geometry).attributes.position.array;
  let near=false;
  for(let j=0;j<a.length;j+=3){
    if((a[j]-at.x)**2+(a[j+1]-at.y)**2+(a[j+2]-at.z)**2<81){near=true;break;}
  }
  if(near)(p.wall??=new CarvedWall(s,high)).focus(eye);
  else if(p.wall){p.wall.dispose();p.wall=null;}
}
