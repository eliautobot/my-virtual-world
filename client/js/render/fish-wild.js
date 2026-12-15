// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { swim3D,seaLimits } from './fish-school.js';
import { waterColumn } from './freshwater.js';

const {cos,hypot,PI}=Math;
const ocean=new Set(['reef-fish','marlin','manta','shark']);
export function wildSwimmer(sp){
  return !!sp.fish || ocean.has(sp.id);
}

// The wildlife renderer's meshes face +X. The ocean simulation faces +Z.
// Keep the generated patrol separate from the animal leaving that patrol.
export function swimWild(app,g,m,school,dt,now,diver){
  const {sp,a}=g, inland=!!sp.fish, T=app.terrain;
  const fish=m.nav??={
    id:sp.fish||sp.id,phase:m.r[1]*PI*2,length:m.length??sp.size*(.85+.3*m.r[3]),
    water:inland?(a.river?'run:'+a.riverId:'lake:'+a.lake.x+':'+a.lake.z):undefined
  };
  const walk={x:m.x,y:m.y,z:m.z,yaw:m.yaw+PI/2,action:m.action};
  const leap=m.action==='breach';
  if(a.river && m.action!=='flee'){
    walk.current=m.pace;
    walk.yaw=Math.atan2(-a.dx,-a.dz);
  }
  if(inland && (m.action==='forage' || m.action==='hold' && cos(now*1.28+fish.phase)>.8)){
    walk.graze=true;
    walk.y+=Math.min(.15,m.column.depth*.19);
    walk.action='forage';
  }
  const bounds=inland?(f,x,z)=>{
    const q=waterColumn(T,x,z);
    if(!q || q.kind!==(a.river?'river':'lake') || !Number.isFinite(q.level+q.depth))return false;
    const pad=f.span*.33+.045;
    f.lo=q.level-q.depth+pad;f.hi=q.level-pad;
    if(a.lake && hypot(x-a.lake.x,z-a.lake.z)>a.lake.r)return false;
    return f.hi>f.lo;
  }:(f,x,z)=>{
    const ok=seaLimits(f,x,z,T.oceanAtlas,{sea:T.params.seaLevel});
    if(leap)f.hi=Math.max(f.hi,m.y);
    return ok;
  };
  if(!swim3D(fish,walk,now,dt,diver,school,bounds))return false;
  const burst=fish.action==='Pursuing'||fish.action==='Striking';
  const flee=fish.action==='Fleeing'||fish.action==='Evading'||fish.action==='flee';

  m.x=fish.x;m.y=fish.y;m.z=fish.z;
  m.pitch=-fish.pitch;m.yaw=fish.yaw-PI/2;m.roll=fish.bank;
  m.pace=fish.pace;m.vigor=.36+1.55*fish.effort;
  m.action=flee?'flee':burst?'chase':fish.action.toLowerCase();
  m.seen=now;m.px=m.x;m.py=m.y;m.pz=m.z;m.heading=m.yaw;
  return true;
}
