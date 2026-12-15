// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Refine existing water triangles, never a coincident second sheet. CPU work is
// sliced between frames; all affected meshes and their filter publish together.
import * as THREE from 'three';
import {refineInlandGeometrySteps} from './inland-tessellation.js';
import {fitPoolMesh} from './pool-outlet.js';
import {inlandEdgeSpacing} from './inland-resolution.js';
export class InlandSurface {
 constructor(fluid,field,riverMesh){
  this.resolution=fluid.uniforms.uInlandResolution.value;this.desired=this.resolution.clone();this.resolution.set(0,0,6,0);this.fluid=fluid;this.sources=new Map();this.bedEpoch=0;this.sourceEpoch=0;this.dirty=true;this.primary=riverMesh;this.box=new THREE.Box3();
  this.stats={overlappingPatch:false,addedVertices:0,localTriangles:0,rebuildMs:0,maxSliceMs:0};
  if(riverMesh)this.add(riverMesh);fluid.onRebuild=()=>{this.dirty=true;};
 }
 get geometry(){return this.primary?.geometry;}
 get triangles(){return this.stats.localTriangles;}
 add(mesh){
  if(this.sources.has(mesh))return;
  fitPoolMesh(mesh,this.fluid.index);
  // Terrain workers send cloned lake records. Match by stable id so the
  // solver sees exactly the polygon that will be drawn, including edits.
  const {lake,rim}=mesh.userData;
  if(rim){this.fluid.domain.rims.set(lake.id,rim);this.fluid.invalidate();}
  this.sources.set(mesh,{original:mesh.geometry,refined:null,key:null});
  this.sourceEpoch++;this.cancelPending();this.resolution.z=6;this.dirty=true;
 }
 source(mesh){return this.sources.get(mesh)?.original||mesh.geometry;}
 remove(mesh){
  const q=this.sources.get(mesh);if(!q)return;
  const {lake,rim}=mesh.userData;
  if(rim&&this.fluid.domain.rims.get(lake.id)===rim){this.fluid.domain.rims.delete(lake.id);this.fluid.invalidate();}
  mesh.geometry=q.original;q.refined?.dispose();this.sources.delete(mesh);
  this.sourceEpoch++;this.cancelPending();this.dirty=true;
 }
 key(mesh,q,rect,resolution){return[this.bedEpoch,rect.x,rect.z,rect.size,...resolution.toArray(),q.original.attributes.position.version,q.original.attributes.aBed?.version,...mesh.matrixWorld.elements].join(':');}
 start(){
  const f=this.fluid,rect={x:f.x,z:f.z,size:f.size},resolution=this.desired.clone(),bed=f.renderBedSnapshot(),items=[];
  const spacing=(ax,az,bx,bz)=>inlandEdgeSpacing(ax,az,bx,bz,resolution);
  for(const[mesh,q]of this.sources){
   mesh.updateWorldMatrix(true,false);const key=this.key(mesh,q,rect,resolution);if(q.key===key)continue;
   if(!q.original.boundingBox)q.original.computeBoundingBox();this.box.copy(q.original.boundingBox).applyMatrix4(mesh.matrixWorld);
   const near=this.box.max.x>=rect.x&&this.box.min.x<=rect.x+rect.size&&this.box.max.z>=rect.z&&this.box.min.z<=rect.z+rect.size;
   items.push({mesh,q,key,iterator:near?refineInlandGeometrySteps(q.original,mesh.matrixWorld.clone(),rect,spacing,bed,{maxVertices:f.n*f.n*16}):null,result:near?null:{geometry:null,stats:{}}});
  }
  this.pending={rect,resolution,sourceEpoch:this.sourceEpoch,bedEpoch:this.bedEpoch,items,index:0,workMs:0,maxSliceMs:0,frames:0};this.dirty=false;
 }
 update(position){
  const frameStart=performance.now();
  if(position){const x=Math.round(position.x/4)*4,z=Math.round(position.z/4)*4;if(x!==this.desired.x||z!==this.desired.y){this.desired.set(x,z,this.fluid.cell<=1 ? .18 : .25,this.fluid.cell<=1 ? .035 : .05);this.dirty=true;}}
  if(Math.hypot(this.desired.x-this.resolution.x,this.desired.y-this.resolution.y)>this.fluid.size*.5)this.resolution.set(this.desired.x,this.desired.y,6,0);
  if(this.pending&&Math.hypot(this.desired.x-this.pending.resolution.x,this.desired.y-this.pending.resolution.y)>this.fluid.size*.5){this.cancelPending();this.dirty=true;}
  if(!this.fluid.solver||this.fluid.pending)return;
  if(!this.pending&&this.dirty)this.start();const p=this.pending;if(!p)return;
  const start=frameStart;p.frames++;
  while(p.index<p.items.length){const item=p.items[p.index];if(item.iterator){const next=item.iterator.next();if(!next.done)break;item.result=next.value;}p.index++;if(performance.now()-start>2.5)break;}
  const used=performance.now()-start;p.workMs+=used;p.maxSliceMs=Math.max(p.maxSliceMs,used);
  if(p.index===p.items.length)this.publish(p);
 }
 publish(p){
  // Terrain edits/removal while a job was yielding cannot publish stale geometry.
  const valid=p.sourceEpoch===this.sourceEpoch&&p.bedEpoch===this.bedEpoch&&p.items.every(o=>this.sources.get(o.mesh)===o.q&&this.key(o.mesh,o.q,p.rect,p.resolution)===o.key);
  if(!valid){for(const o of p.items)o.result?.geometry?.dispose();this.pending=null;this.dirty=true;return;}
  for(const o of p.items){o.mesh.geometry=o.result.geometry||o.q.original;o.q.refined?.dispose();o.q.refined=o.result.geometry;o.q.stats=o.result.stats;o.q.key=o.key;}
  this.resolution.copy(p.resolution);this.pending=null;
  const stats={overlappingPatch:false,addedVertices:0,localTriangles:0,maxEdge:0,maxRatio:0,bytes:0,rebuildMs:p.items.length?p.workMs:this.stats.rebuildMs,maxSliceMs:Math.max(this.stats.maxSliceMs,p.maxSliceMs),rebuildFrames:p.items.length?p.frames:this.stats.rebuildFrames};
  for(const q of this.sources.values()){for(const k of ['addedVertices','localTriangles','bytes'])stats[k]+=q.stats?.[k]||0;stats.maxEdge=Math.max(stats.maxEdge,q.stats?.maxEdge||0);stats.maxRatio=Math.max(stats.maxRatio,q.stats?.maxRatio||0);}
  // A bounded build may stop before its last complete split. Never ask an
  // incomplete mesh to displace wavelengths finer than its actual edges.
  stats.budgetFallback=stats.maxRatio>1.00001;if(stats.budgetFallback)this.resolution.z=Math.max(this.resolution.z,stats.maxEdge);
  this.stats=stats;
 }
 cancelPending(){if(this.pending)for(const o of this.pending.items){o.iterator?.return();o.result?.geometry?.dispose();}this.pending=null;}
 rebuild(){this.bedEpoch++;this.cancelPending();this.dirty=true;}
 dispose(){this.cancelPending();for(const mesh of [...this.sources.keys()])this.remove(mesh);this.fluid.onRebuild=null;}
}
