// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

// One dynamic scalar per existing vertex; no sampler or draw call per fall.
// The curtain samples the matching launch interval. The impact effects read
// arriving discharge, not this frame's upstream supply. Outside the local
// solver or before its first parcel arrives, use the steady reference sheet.
export function bindFallEffects(rollovers,meshes){
 const streams=[];
 for(const {mesh,key} of meshes){
  if(!['curtain','foam','spray','drop','mist'].includes(key))continue;
  const g=mesh.geometry;
  const attr=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1),1);
  attr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aDelivery',attr);
  streams.push({key,attr});
 }
 const curve=(rate,reference)=>Math.min(1.4,Math.sqrt(Math.max(0,rate)/reference));
 return function update(){
  for(const {key,attr} of streams){
   let lo=Infinity,hi=0;
   for(let j=0;j<rollovers.length;j++){
    const r=rollovers[j],f=r.transport;
    if(!f?.active&&!r.wasActive)continue;
    const start=r.offset[key],end=rollovers[j+1]?.offset[key]??attr.count;
    if(end===start)continue;
    // Unit discharge (m²/s) relative to a one-metre inlet. Opacity follows
    // sheet thickness, never scales the conserved water itself.
    const reference=Math.max(.01,r.drop.w*r.sheet.v);
    const set=(i,n,v)=>{
     if(Math.abs(attr.array[i]-v)<.001)return;
     attr.array.fill(v,i,i+n);lo=Math.min(lo,i);hi=Math.max(hi,i+n);
    };
    if(key==='curtain'){
     for(let k=0;k<r.ages.length;k++){
      const p=f?.active?f.sample(r.ages[k]):null;
      set(start+7*k,7,p?curve(p.discharge,reference):1);
     }
    }else{
     const v=f?.active&&f.time>=f.duration?curve(f.impactRate,reference):1;
     set(start,end-start,v);
    }
   }
   if(hi>lo){attr.clearUpdateRanges();attr.addUpdateRange(lo,hi-lo);attr.needsUpdate=true;}
  }
  for(const r of rollovers)r.wasActive=!!r.transport?.active;
 };
}
