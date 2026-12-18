// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The original coastal turtle, dolphin, jelly and whale loops use +X
// forward, unlike the offshore pod rigs. Preserve their breath and breach
// clocks while lifting the whole path smoothly over a rising reef.
const {sin,cos,abs,min,max,exp,atan2}=Math;
const clamp=(v,r)=>min(r,max(-r,v));
export function coastalGlide(m,sp,atlas,level,now,dt){
  const float=sp.behaviour==='drift',big=sp.behaviour==='roam',jump=sp.behaviour==='pod';
  if(!float&&!big&&!jump&&sp.behaviour!=='cruise')return;
  if(!atlas?.ground)return;
  const length=m.length??sp.size, pad=min(2.5,.09+.125*length);
  const reach=float?0:length*.43,lead=float?0:min(6,max(.85,sp.speed*1.25));
  const old=m.coast,live=old && now-old.at<.52;
  const x=cos(m.yaw),z=-sin(m.yaw);
  let floor=-Infinity,desired=m.y;
  const roof=max(m.y,level-(jump?.24:pad*.66));
  // Probe nose, keel, tail and a point ahead. Do not add spurious
  // bobbing to the animal as it grazes along a sloping sandbar.
  for(let i=float?1:0;i<=(float?1:3);i++){
    const d=i===3?reach+lead:(i-1)*reach;
    const X=m.x+d*x,Z=m.z+d*z;
    const section=atlas.section(X,Z,pad*.6);
    let bed=max(atlas.ground.height(X,Z),section?.top??-Infinity)+pad;
    if(atlas.solids){
      let y=max(bed,m.y+d*sin(m.pitch));
      // Search for open water above a hard colony, not for a different
      // random waypoint that would reverse the animal at contact.
      for(let step=0;step<8 && y<roof;step++){
        const gap=atlas.solids.nearest(X,y,Z,pad+.14);
        if(gap>=pad+.139)break;
        y+=pad+.15-gap;
        bed=max(bed,y);
      }
    }
    if(i!==3)floor=max(floor,bed-d*sin(m.pitch));
    desired=max(desired,bed-d*sin(m.pitch)-(i===3?.15:0));
  }
  const target=min(roof,desired);
  const k=1-exp(-dt*(big?2.1:4.6));
  const rise=live?old.lift+(target-m.y-old.lift)*k:target-m.y;
  const base=m.y;
  m.y=min(roof,max(floor,base+rise));
  const lift=m.y-base;
  const bank=live?atan2(sin(m.yaw-old.yaw),cos(m.yaw-old.yaw))/max(.01,dt):0;
  const pitch=m.pitch+(live && !float?clamp(atan2(lift-old.lift,max(.01,dt*sp.speed)),.36):0);
  const roll=m.roll+(float?0:clamp(-bank*.43,.28));
  m.pitch=live?old.pitch+clamp((pitch-old.pitch)*min(1,dt*(jump?13:6)),dt*(jump?4.4:1.1)):pitch;
  m.roll=live?old.roll+(roll-old.roll)*k:roll;
  m.coast={at:now,yaw:m.yaw,lift,pitch:m.pitch,roll:m.roll};
}
