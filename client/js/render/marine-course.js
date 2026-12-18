// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { clamp } from './ocean-habitat.js';

// The mouth sweep and the animal must use the same course, even when a
// diver arrives halfway through feeding. Sample on the world clock (not
// the last rendered frame), memoized per lane/den, independent of the rig.
const routes=new WeakMap();
const {sin,cos,min,max}=Math;

// Sidestep at the sill rather than lifting the crab into the water.
// Check the carapace and both banks of feet against the same boulders.
function scuttle(site,p,atlas){
  let best=0,score=-1;
  if(atlas.solids)for(let shift=0;shift<=6;shift+=1.5){
    let gap=1.7;
    for(const v of [-3.5,0,3.5]){
      const x=p.x-shift*site.sin+v*site.cos,z=p.z-shift*site.cos-v*site.sin;
      gap=min(gap,atlas.solids.distance(x,atlas.ground.height(x,z)+1.45,z,1.7));
    }
    if(gap>score){best=shift;score=gap;}
    if(gap>=1.7)break;
  }
  return {lift:best,room:6,below:0};
}

function clearance(p,atlas,sea,length,inside){
  const arms=p.kind==='octopus', eel=p.kind==='moray', lure=p.kind==='angler';
  // Cathedral bases follow the highest sill, which can be well above
  // the local floor. Survey the foraging pass at its intended depth.
  const start=p.y;
  if(arms && p.settle)p.y-=p.settle*max(0,p.y-atlas.ground.height(p.x,p.z)-3.18);
  const beam=arms?2.85:eel?1.45:lure?1.86:length*.112+.29;
  const sx=sin(p.yaw),sz=cos(p.yaw);
  let low=-Infinity,high=sea-.16;
  // Include both ends: a moray backs into cover without turning around.
  // Octopus arms spread across the chamber as well as along the spine.
  for(let i=-2;i<=(arms?4:2);i++){
    const along=i>2?0:length*.235*i, across=i>2?(i===3?5:-5):0;
    const x=p.x+sx*along*cos(p.pitch)+sz*across;
    const z=p.z+sz*along*cos(p.pitch)-sx*across;
    const dy=-sin(p.pitch)*along;
    const section=atlas.section?.(x,z,beam*.55);
    let bed=atlas.ground.height(x,z);
    if(inside){
      if(Number.isFinite(section?.ceiling))high=min(high,section.ceiling-(lure?2.85:beam)-dy);
    }else if(section)bed=max(bed,section.top);
    low=max(low,bed+beam-dy);
    // Most probes stay in open water (one short-range lookup). When a
    // probe is inside a colony we only know distance, not a normal.
    if(atlas.solids){
      let y=max(p.y,low)+dy;
      for(let j=0;j<7 && y<high+dy;j++){
        const gap=atlas.solids.distance(x,y,z,beam);
        if(gap>=beam)break;
        const stride=max(.42,beam*.65,beam-gap);
        // Stalactites hang from the roof. Pass *under* those rather
        // than assuming every solid grows up from the bed.
        if(inside && j===0 && y-low-dy>beam &&
          atlas.solids.distance(x,y+1.6*beam,z,beam)<beam*.22 &&
          atlas.solids.distance(x,y-1.6*beam,z,beam)>beam*.78){
          for(let k=0;k<5 && y>low+dy;k++){
            y-=stride;
            if(atlas.solids.distance(x,y,z,beam)>=beam)break;
          }
          high=min(high,y-dy);
          break;
        }
        y+=stride;
        low=max(low,y-dy);
      }
    }
  }
  const room=max(0,high-p.y);
  // Only an interior route can force descent. The sea surface is porous:
  // a porpoising dolphin may already be in the air.
  const below=inside?max(0,p.y-low):0;
  return {lift:p.y-start+clamp(low-p.y,0,room)-clamp(p.y-high,0,below),
    room:max(0,high-start),below:inside?max(0,start-low):0};
}

export function marineCourse(site,key,p,t,atlas,length,step,sample,inside=false){
  if(!atlas?.ground)return p;
  let group=routes.get(site);
  if(!group)routes.set(site,group=new Map());
  let route=group.get(key);
  if(route?.atlas!==atlas || route.ground!==atlas.ground){
    route={atlas,ground:atlas.ground,knots:new Map()};
    group.set(key,route);
  }
  const {knots}=route;
  const u=t/step,k=Math.floor(u),f=u-k;
  // A broad shoulder either side of a ridge clears the tail as well as
  // the snout. Only one new cross-section per step in steady swimming.
  const crab=p.kind==='crab';
  if(knots.size>40)for(const i of knots.keys())if(Math.abs(i-k)>16)knots.delete(i);
  for(let i=k-5;i<=k+6;i++)if(!knots.has(i)){
    const q=sample(i*step);
    knots.set(i,crab?scuttle(site,q,atlas):clearance(q,atlas,site.sea??0,length,inside));
  }
  function shoulder(j){
    let up=0,down=0;
    for(let i=-4;i<=4;i++){
      const r=max(0,Math.abs(i)-1)*.25;
      const y=knots.get(j+i).lift*(1-r*r*(3-2*r));
      up=max(up,y);down=min(down,y);
    }
    const knot=knots.get(j);
    return clamp(up+down,-knot.below,knot.room);
  }
  // Cubic B-spline: continuous position, pitch and pitch rate at the
  // sample boundaries. Preserve the authored dive and breach in open sea.
  const a=shoulder(k-1),b=shoulder(k),c=shoulder(k+1),d=shoulder(k+2);
  if(!crab && !a && !b && !c && !d)return p;
  const h=1-f;
  const rise=(a*h**3+b*(4-6*f*f+3*f**3)+c*(4-6*h*h+3*h**3)+d*f**3)/6;
  if(crab){
    p.x-=site.sin*rise;p.z-=site.cos*rise;
    p.y=atlas.ground.height(p.x,p.z)+.12;
    return p;
  }
  const climb=((b-a)*h*h+(c-b)*(1+2*f*h)+(d-c)*f*f)/(2*step);
  p.y+=rise;
  // Look across several knots before changing trim. Backing into a
  // den is a controlled retreat, not a second nose-first dive.
  const blend=f*f*(3-2*f);
  const slope=(d-b)*blend+(c-a)*(1-blend);
  p.pitch-=(inside?.09:.18)*Math.tanh(slope/(step*(length*.16+1.5)));
  p.rate*=1+.12*Math.tanh(climb);
  return p;
}
