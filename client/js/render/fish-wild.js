// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { battlePose,swim3D,seaLimits } from './fish-school.js';
import { heldPose } from '../player/tide-line.js';
import { waterColumn } from './freshwater.js';

const {cos,hypot,PI}=Math;
const ocean=new Set(['reef-fish','marlin','manta','shark']);
export function wildSwimmer(sp){
  return !!sp.fish || ocean.has(sp.id);
}

// These animals have their own breaching, breathing, drifting or walking
// motion. Mirror the *drawn* pose for targeting, don't steer them twice.
const native=new Map([['sea-turtle','sea-turtle'],['dolphin','dolphin'],['whale','whale'],
  ['jellyfish','jelly'],['crab','reef-crab']]);
export function trackWild(sp,m,size,school,dt,t){
  const species=native.get(sp.id);
  if(!species)return;
  const f=m.nav??={species,label:sp.name,span:size,independent:true,round:species==='jelly'||species==='reef-crab'};
  if(f.taken){f.taken=false;f.returned=t;}
  const step=dt>0 && t-f.swam<.36;
  f.vx=step?(m.x-f.x)/dt:0;f.vy=step?(m.y-f.y)/dt:0;f.vz=step?(m.z-f.z)/dt:0;
  f.x=m.x;f.y=m.y;f.z=m.z;f.pitch=-m.pitch;f.yaw=m.yaw+PI/2;f.bank=m.roll;
  f.swam=t;f.fade=Math.min(1,(t-(f.returned??-2))*1.6);
  school.members.add(f);
  return f;
}

// The wildlife renderer's meshes face +X. The ocean simulation faces +Z.
// Keep the generated patrol separate from the animal leaving that patrol.
export function swimWild(app,g,m,school,dt,now,diver){
  const {sp,a}=g, inland=!!sp.fish, T=app.terrain;
  const fish=m.nav??={
    id:sp.fish||sp.id,phase:m.r[1]*PI*2,length:m.length??sp.size*(.85+.3*m.r[3]),
    water:inland?(a.river?'run:'+a.riverId:'lake:'+a.lake.x+':'+a.lake.z):undefined
  };
  if(fish.battle?.pose || fish.battle?.dead){
    if(!battlePose(fish,now,dt,school))return false;
    return applyWild(fish,m,now);
  }
  if(fish.independent && heldPose(fish,now,dt))return applyWild(fish,m,now);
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
  return applyWild(fish,m,now);
}

function applyWild(fish,m,now){
  const burst=fish.action==='Pursuing'||fish.action==='Striking';
  const flee=fish.action==='Fleeing'||fish.action==='Evading'||fish.action==='flee';

  m.x=fish.x;m.y=fish.y;m.z=fish.z;
  m.pitch=-fish.pitch;m.yaw=fish.yaw-PI/2;m.roll=fish.bank;
  m.pace=fish.pace??0;m.vigor=.36+1.55*fish.effort;
  m.action=flee?'flee':burst?'chase':fish.action.toLowerCase();
  m.seen=now;m.px=m.x;m.py=m.y;m.pz=m.z;m.heading=m.yaw;
  return true;
}
