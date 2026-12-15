// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import {bindFalls,advanceFalls} from './fall-transport.js';
// Rendered rollovers are finite transfers. Explicitly prescribed boundary
// jets (no sheet geometry) are separate, never a fallback at a dry lip.
export function buildInlandJets(fluid,impacts=[]){
 if(impacts.some(r=>r.sheet))return bindFalls(fluid,impacts.filter(r=>r.sheet));
 if(fluid.fallTransport?.bound.size)bindFalls(fluid,[]);
 const jets=[],{solver:s,n,cell,x,z,flow}=fluid;
 for(const jet of impacts){
  const radius=Math.max(cell*1.5,jet.width*.4);
  if(!(jet.discharge>0)||jet.x+2*radius<x||jet.z+2*radius<z||jet.x-2*radius>x+n*cell||jet.z-2*radius>z+n*cell)continue;
  const targets=[];let total=0;
  // Normalize on the world-aligned full footprint, INCLUDING cells outside
  // this local window. Moving the camera cannot squeeze the entire jet into
  // the few receiving cells that remain visible.
  for(let y=Math.floor((jet.z-2*radius-z)/cell);y<=Math.ceil((jet.z+2*radius-z)/cell);y++)for(let X=Math.floor((jet.x-2*radius-x)/cell);X<=Math.ceil((jet.x+2*radius-x)/cell);X++){
   const i=y*n+X;
   const dx=x+(X+.5)*cell-jet.x,dz=z+(y+.5)*cell-jet.z,along=dx*jet.dx+dz*jet.dz,cross=-dx*jet.dz+dz*jet.dx;
   const r2=cross*cross/(radius*radius)+along*along/(radius*radius*.36);if(r2>4)continue;
   const weight=Math.exp(-r2*2);total+=weight;
   if(X<0||y<0||X>=n||y>=n||s.core.solid[i]||s.h[i]<=.001||!flow[i]||Math.abs(flow[i].level-jet.level)>.4)continue;
   const length=Math.hypot(dx,dz)||1,radial=.12*Math.sqrt(jet.speed*jet.speed+2*9.81*jet.drop);
   targets.push({i,weight,u:jet.dx*jet.speed+dx/length*radial,v:jet.dz*jet.speed+dz/length*radial});
  }
  if(total&&targets.length)jets.push({discharge:jet.discharge,aeration:Math.min(.65,.025*Math.sqrt(2*9.81*jet.drop)),targets:targets.map(q=>({...q,weight:q.weight/total}))});
 }return jets;
}
export function applyInlandJets(s,jets,dt){
 if(jets[0]?.take)return advanceFalls(s,jets,dt);
 const area=s.cell*s.cell;let volume=0;
 for(const jet of jets)for(const q of jet.targets){
  const i=q.i;if(s.core.solid[i])continue;
  const amount=jet.discharge*dt*q.weight,dH=amount/area,old=s.h[i],next=old+dH;
  s.sediment[i]=(s.sediment[i]*old+.025*dH)/next;s.foam[i]=Math.min(1,(s.foam[i]*old+jet.aeration*dH)/next);
  s.h[i]=next;s.core.hu[i]+=dH*q.u;s.core.hv[i]+=dH*q.v;volume+=amount;
 }
 if(volume){s.core.sync();s.sourceVolume=(s.sourceVolume||0)+volume;}return volume;
}
