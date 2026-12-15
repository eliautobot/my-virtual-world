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
// Road structures are upright extrusions, not ellipsoids. The waterline
// must not shrink with the height of the deck or the depth of the river.
const shaft = new THREE.CylinderGeometry(1,1,2,32,1,true);
function bakedSolid(o, world) {
 if (!Array.isArray(o?.centre) || !Array.isArray(o.radius) || o.centre.length !== 3 || o.radius.length !== 3 ||
     !o.centre.every(Number.isFinite) || !o.radius.every(v=>Number.isFinite(v)&&v>.001) || !Number.isFinite(o.yaw??0)) return;
 const m = new THREE.Matrix4().makeRotationY(o.yaw??0).setPosition(...o.centre).premultiply(world);
 const r = new THREE.Vector3(...o.radius);
 const q = proxy(new THREE.Box3(r.clone().negate(),r),m,o.bridge ? 'bridge-'+o.bridge : 'baked-rock');
 if (!q || !o.bridge) return q;
 const round = o.bridge==='column' || o.bridge==='footing';
 m.scale(r);
 const e = m.clone().invert().elements;
 q.footprint = [e[0],e[8],e[2],e[10],round];
 // Reuse a single indexed shaft for the existing incident/shoulder ray tests.
 if (round) { q.geo=shaft; q.m=m; }
 return q;
}
export function rockTop(shape,x,z){
 const dx=x-shape.x,dz=z-shape.z;
 if (shape.footprint) {
  const [a,b,c,d,round]=shape.footprint,u=a*dx+b*dz,v=c*dx+d*dz;
  const inside=round ? u*u+v*v<=1 : Math.max(Math.abs(u),Math.abs(v))<=1;
  return inside ? shape.bounds.max.y : -Infinity;
 }
 const [xx,yy,zz,xy,xz,yz]=shape.Q,b=2*(xy*dx+yz*dz),c=xx*dx*dx+2*xz*dx*dz+zz*dz*dz-1,D=b*b-4*yy*c;
 return D<0?-Infinity:shape.y+(-b+Math.sqrt(D))/(2*yy);
}
// Permanent channel rocks must remain standable even while the camera-local
// water solver is rebuilding. Reuse the rendered mesh and instance transform.
export function channelFooting(sources){
 const shapes=[];
 for(const {geo,m,inverse} of sources){
  const shape=proxy(geo.boundingBox,m,'river-channel-rocks');
  if(shape)shapes.push({...shape,geo,m,inverse});
 }
 return new WaterObstacleSnapshot(shapes);
}

export class WaterObstacleSnapshot {
 constructor(shapes=[],rect=null){
  this.rect=rect;this.shapes=shapes;this.bins=new Map();this.sources={};
  const keys=[];for(const o of shapes){this.sources[o.source]=(this.sources[o.source]||0)+1;keys.push([o.source,o.x,o.y,o.z,...o.Q,...(o.footprint||[]),...o.bounds.min.toArray(),...o.bounds.max.toArray()].map(v=>typeof v==='number'?Math.round(v*1e4):v).join(','));
   for(let z=Math.floor(Math.max(o.bounds.min.z,rect?.z??-Infinity)/4);z<=Math.floor(Math.min(o.bounds.max.z,rect?rect.z+rect.size:Infinity)/4);z++)for(let x=Math.floor(Math.max(o.bounds.min.x,rect?.x??-Infinity)/4);x<=Math.floor(Math.min(o.bounds.max.x,rect?rect.x+rect.size:Infinity)/4);x++){const key=x+':'+z;let rows=this.bins.get(key);if(!rows)this.bins.set(key,rows=[]);rows.push(o);}
  }
  keys.sort();let hash=2166136261;for(const key of keys)for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619);this.signature=(hash>>>0)+':'+keys.length;
 }
 sample(x,z,level,ground,cell){
  // Integrate the submerged volume once. The previous maximum centre tap
  // could turn a shoulder into a cell-wide step in addition to its fractional
  // coverage. Use a union of footprints, not a sum of overlapping volumes.
  const side=5,N=side*side;
  let top,seen,contacts=0,crown=-Infinity;
  for(let bz=Math.floor((z-cell*.5)/4);bz<=Math.floor((z+cell*.5)/4);bz++)
   for(let bx=Math.floor((x-cell*.5)/4);bx<=Math.floor((x+cell*.5)/4);bx++)
    for(const o of this.bins.get(bx+':'+bz)||[]){
     const b=o.bounds;
     if(b.min.y>level+.03||b.max.y<ground+.01||b.max.x<x-cell*.5||b.min.x>x+cell*.5||b.max.z<z-cell*.5||b.min.z>z+cell*.5)continue;
     if(!top){top=new Float64Array(N).fill(ground);seen=new Set();}
     if(seen.has(o))continue;seen.add(o);
     let hit=false;
     for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      const h=rockTop(o,x+(i-2)*cell/side,z+(j-2)*cell/side),k=j*side+i;
      if(h>top[k]){top[k]=h;hit=true;}
     }
     if(hit){contacts++;crown=Math.max(crown,b.max.y);}
    }
  if(!contacts)return {bed:ground,open:1,roughness:0,contacts:0,crown};
  let solid=0,submerged=0;
  for(const h of top){if(h>=level-.02)solid++;else submerged+=h-ground;}
  const open=1-solid/N,bed=solid===N?level+.02:ground+submerged/(N-solid);
  const roughness=clamp(1-open+submerged/(N*Math.max(.1,level-ground)));
  return {bed,open,roughness,contacts,crown};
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
   const natural=/^scatter-(rock|boulder|pebbles|waterSlab|waterStone)-/.exec(node.name),eligible=list||node.userData.waterObstacle||natural||node.name==='ground-rocks'||/(^|[-_ ])(rock|rocks|stone|stones|boulder)([-_ ]|$)/i.test(node.name);
   if(!eligible)return;node.updateWorldMatrix(true,false);
   if(list){
    for(const o of list){
     const q=bakedSolid(o,node.matrixWorld);
     if(q&&intersects(q.bounds,x,z,size))shapes.push(q);
    }
    return;
   }
   const g=node.userData.waterGeometry||node.geometry;if(!g?.attributes?.position)return;const old=cache.get(g);if(old&&(old.version!==g.attributes.position.version||old.index!==g.index)){g.computeBoundingBox();g.computeBoundingSphere();}if(!g.boundingBox)g.computeBoundingBox();if(!g.boundingSphere)g.computeBoundingSphere();
   const source=natural?'scatter-'+natural[1]:node.name||'scene-rock',count=node.isInstancedMesh?node.count:1;
   for(let i=0;i<count;i++){
    if(node.isInstancedMesh){node.getMatrixAt(i,instance);world.multiplyMatrices(node.matrixWorld,instance);}else world.copy(node.matrixWorld);
    const e=world.elements,r=g.boundingSphere.radius*Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
    const c=g.boundingSphere.center,cx=e[0]*c.x+e[4]*c.y+e[8]*c.z+e[12],cz=e[2]*c.x+e[6]*c.y+e[10]*c.z+e[14];
    if(cx+r<x||cx-r>x+size||cz+r<z||cz-r>z+size)continue;
    for(const b of rockComponents(g)){const q=proxy(b,world,source);if(q&&intersects(q.bounds,x,z,size)){
     // Retain only the local single-stone transforms, not the tile or
     // scene graph. Shoulder spray can hit the same actual geometry.
     if(natural?.[1]==='waterStone'||natural?.[1]==='waterSlab'){
      q.geo=g;q.m=world.clone();
     }
     shapes.push(q);
    }}
   }
  });
  const next=new WaterObstacleSnapshot(shapes,{x,z,size});if(next.signature!==this.snapshot?.signature)this.snapshot=next;this.scanMs=performance.now()-start;return this.snapshot;
 }
}

// The coastal GPU solve stores velocity on east/north faces. Rasterise
// submerged supports onto those faces only on a grid snap or scene change.
// Sample across the face and between both cell centres: even a column
// narrower than a phone texel must interrupt the current. Do not raise the
// beach depth texture (a fake island would bleed into reflections and swash).
export function bridgeFaces(snapshot, level, n, cell, x, z, pixels) {
 pixels.fill(0);
 let any=false;
 for(const shape of snapshot.shapes){
  const {min,max}=shape.bounds;
  if(!shape.footprint || min.y>level || max.y<level)continue;
  const left=Math.max(0,Math.floor((min.x-x)/cell)-1),right=Math.min(n-1,Math.floor((max.x-x)/cell));
  const low=Math.max(0,Math.floor((min.z-z)/cell)-1),high=Math.min(n-1,Math.floor((max.z-z)/cell));
  for(let j=low;j<=high;j++)for(let i=left;i<=right;i++){
   const cx=x+(i+.5)*cell,cz=z+(j+.5)*cell;
   for(let axis=0;axis<2;axis++){
    let count=0;
    for(let k=-2;k<=2;k++){
     const side=k*cell/5;
     for(let m=0;m<=4;m++){
      const along=m*cell/4;
      if(rockTop(shape,cx+(axis?side:along),cz+(axis?along:side))>=level){
       count++;break;
      }
     }
    }
    if(!count)continue;
    any=true;
    const index=(j*n+i)*2+axis;
    pixels[index]=Math.max(pixels[index],count*51);
   }
  }
 }
 return any;
}
