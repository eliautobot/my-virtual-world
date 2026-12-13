// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Physics proxies come from the SAME visible instance transforms and connected
// rock components as rendering. No extra stones, point whitelist or giant box
// around an entire pebble cluster. Submerged stones raise the bed; emergent parts
// reduce open water area. Geometry caches are weak, and snapshots are local.
import * as THREE from 'three';
const cache=new WeakMap(),clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const intersects=(b,x,z,size)=>b.max.x>=x&&b.min.x<=x+size&&b.max.z>=z&&b.min.z<=z+size;
export function rockComponents(geometry){
 const saved=cache.get(geometry);if(saved&&saved.version===(geometry.attributes.position?.version??0)&&saved.index===geometry.index)return saved.bounds;
 const p=geometry.attributes.position;if(!p)return[];const parent=Array.from({length:p.count},(_,i)=>i),weld=new Map();
 const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 const join=(a,b)=>{a=root(a);b=root(b);if(a!==b)parent[b]=a;};
 for(let i=0;i<p.count;i++){const key=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e5)).join(':');if(weld.has(key))join(i,weld.get(key));else weld.set(key,i);}
 const index=geometry.index?.array,count=index?.length??p.count;
 for(let i=0;i+2<count;i+=3){const a=index?index[i]:i,b=index?index[i+1]:i+1,c=index?index[i+2]:i+2;join(a,b);join(a,c);}
 const boxes=new Map(),v=new THREE.Vector3();for(let i=0;i<p.count;i++){const r=root(i);let b=boxes.get(r);if(!b)boxes.set(r,b=new THREE.Box3());b.expandByPoint(v.fromBufferAttribute(p,i));}
 const out=[...boxes.values()].filter(b=>b.max.y-b.min.y>.015&&b.max.x-b.min.x>.015&&b.max.z-b.min.z>.015);cache.set(geometry,{bounds:out,version:p.version,index:geometry.index});return out;
}
function proxy(box,matrix,source){
 const c=box.getCenter(new THREE.Vector3()),r=box.getSize(new THREE.Vector3()).multiplyScalar(.5);
 // The ellipsoid is an explicit bounded collision approximation, not exact triangle contact.
 const shape=matrix.clone().multiply(new THREE.Matrix4().makeTranslation(c.x,c.y,c.z)).scale(r),centre=new THREE.Vector3().setFromMatrixPosition(shape),inverse=shape.clone().invert().elements;
 const dot=(a,b)=>inverse[a]*inverse[b]+inverse[a+1]*inverse[b+1]+inverse[a+2]*inverse[b+2];
 const bounds=box.clone().applyMatrix4(matrix),Q=[dot(0,0),dot(4,4),dot(8,8),dot(0,4),dot(0,8),dot(4,8)];
 if(!Q.every(Number.isFinite)||Q[1]<1e-12)return null;
 return{source,x:centre.x,y:centre.y,z:centre.z,bounds,Q,area:Math.PI*(bounds.max.x-bounds.min.x)*(bounds.max.z-bounds.min.z)*.25};
}
export function rockTop(shape,x,z){
 const dx=x-shape.x,dz=z-shape.z,[xx,yy,zz,xy,xz,yz]=shape.Q,b=2*(xy*dx+yz*dz),c=xx*dx*dx+2*xz*dx*dz+zz*dz*dz-1,D=b*b-4*yy*c;
 return D<0?-Infinity:shape.y+(-b+Math.sqrt(D))/(2*yy);
}
export class WaterObstacleSnapshot {
 constructor(shapes=[],rect=null){
  this.rect=rect;this.shapes=shapes;this.bins=new Map();this.sources={};
  const keys=[];for(const o of shapes){this.sources[o.source]=(this.sources[o.source]||0)+1;keys.push([o.source,o.x,o.y,o.z,...o.Q,...o.bounds.min.toArray(),...o.bounds.max.toArray()].map(v=>typeof v==='number'?Math.round(v*1e4):v).join(','));
   for(let z=Math.floor(Math.max(o.bounds.min.z,rect?.z??-Infinity)/4);z<=Math.floor(Math.min(o.bounds.max.z,rect?rect.z+rect.size:Infinity)/4);z++)for(let x=Math.floor(Math.max(o.bounds.min.x,rect?.x??-Infinity)/4);x<=Math.floor(Math.min(o.bounds.max.x,rect?rect.x+rect.size:Infinity)/4);x++){const key=x+':'+z;let rows=this.bins.get(key);if(!rows)this.bins.set(key,rows=[]);rows.push(o);}
  }
  keys.sort();let hash=2166136261;for(const key of keys)for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);this.signature=(hash>>>0)+':'+keys.length;
 }
 sample(x,z,level,ground,cell){
  // Four area samples plus the centre: gravel gives bed stress, not an enlarged dam.
  const offsets=[[-.3,-.3],[.3,-.3],[-.3,.3],[.3,.3]],top=new Float64Array(4).fill(ground),seen=new Set();let centre=ground,smallCover=0,rough=0,contacts=0;
  for(let bz=Math.floor((z-cell*.5)/4);bz<=Math.floor((z+cell*.5)/4);bz++)for(let bx=Math.floor((x-cell*.5)/4);bx<=Math.floor((x+cell*.5)/4);bx++)for(const o of this.bins.get(bx+':'+bz)||[]){
   if(seen.has(o))continue;seen.add(o);const b=o.bounds;
   if(b.min.y>level+.03||b.max.y<ground+.01||b.max.x<x-cell*.5||b.min.x>x+cell*.5||b.max.z<z-cell*.5||b.min.z>z+cell*.5)continue;
   const area=Math.max(0,Math.min(x+cell*.5,b.max.x)-Math.max(x-cell*.5,b.min.x))*Math.max(0,Math.min(z+cell*.5,b.max.z)-Math.max(z-cell*.5,b.min.z))/(cell*cell);
   const c=rockTop(o,x,z);centre=Math.max(centre,c);let hit=false;
   for(let i=0;i<4;i++){const h=rockTop(o,x+offsets[i][0]*cell,z+offsets[i][1]*cell);if(h>top[i]){top[i]=h;hit=true;}}
   if(c>=level-.02)smallCover=Math.max(smallCover,Math.min(.8,o.area/(cell*cell)));
   rough+=area*clamp((b.max.y-ground)/Math.max(.1,level-ground));if(hit||c>ground)contacts++;
  }
  let solid=0,bed=0;for(const h of top){if(h>=level-.02)solid++;else bed+=Math.max(ground,h);}
  const cover=Math.max(solid/4,solid?0:smallCover),open=1-cover;
  return{bed:solid===4?level+.02:Math.max(ground,bed/Math.max(1,4-solid),centre<level-.02?centre:ground),open,roughness:clamp(rough),contacts};
 }
}
export class SceneWaterObstacles {
 constructor(scene){this.scene=scene;this.last=-Infinity;this.snapshot=null;this.scanMs=0;}
 capture(x,z,size,time=0,force=false){
  const rect=x+':'+z+':'+size;if(!force&&this.snapshot&&rect===this.rect&&time-this.last<.4&&time>=this.last)return this.snapshot;
  const start=performance.now(),shapes=[],instance=new THREE.Matrix4(),world=new THREE.Matrix4();this.last=time;this.rect=rect;
  this.scene.traverseVisible(node=>{
   if(!node.isMesh||node.isSkinnedMesh||node.userData.waterObstacle===false)return;
   const supplied=node.geometry?.userData?.waterSolids,list=Array.isArray(supplied)?supplied:null;
   const natural=/^scatter-(rock|boulder|pebbles)-/.exec(node.name),eligible=list||node.userData.waterObstacle||natural||node.name==='ground-rocks'||/(^|[-_ ])(rock|rocks|stone|stones|boulder)([-_ ]|$)/i.test(node.name);
   if(!eligible)return;node.updateWorldMatrix(true,false);
   if(list){for(const o of list){if(!Array.isArray(o?.centre)||!Array.isArray(o?.radius)||o.centre.length!==3||o.radius.length!==3||!o.centre.every(Number.isFinite)||!o.radius.every(v=>Number.isFinite(v)&&v>.001)||!Number.isFinite(o.yaw||0))continue;const m=new THREE.Matrix4().makeRotationY(o.yaw||0).setPosition(...o.centre).premultiply(node.matrixWorld),r=o.radius,b=new THREE.Box3(new THREE.Vector3(-r[0],-r[1],-r[2]),new THREE.Vector3(...r)),q=proxy(b,m,'baked-rock');if(q&&intersects(q.bounds,x,z,size))shapes.push(q);}return;}
   const g=node.userData.waterGeometry||node.geometry;if(!g?.attributes?.position)return;const old=cache.get(g);if(old&&(old.version!==g.attributes.position.version||old.index!==g.index)){g.computeBoundingBox();g.computeBoundingSphere();}if(!g.boundingBox)g.computeBoundingBox();if(!g.boundingSphere)g.computeBoundingSphere();
   const source=natural?'scatter-'+natural[1]:node.name||'scene-rock',count=node.isInstancedMesh?node.count:1;
   for(let i=0;i<count;i++){
    if(node.isInstancedMesh){node.getMatrixAt(i,instance);world.multiplyMatrices(node.matrixWorld,instance);}else world.copy(node.matrixWorld);
    const e=world.elements,r=g.boundingSphere.radius*Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
    const c=g.boundingSphere.center,cx=e[0]*c.x+e[4]*c.y+e[8]*c.z+e[12],cz=e[2]*c.x+e[6]*c.y+e[10]*c.z+e[14];
    if(cx+r<x||cx-r>x+size||cz+r<z||cz-r>z+size)continue;
    for(const b of rockComponents(g)){const q=proxy(b,world,source);if(q&&intersects(q.bounds,x,z,size))shapes.push(q);}
   }
  });
  const next=new WaterObstacleSnapshot(shapes,{x,z,size});if(next.signature!==this.snapshot?.signature)this.snapshot=next;this.scanMs=performance.now()-start;return this.snapshot;
 }
}
