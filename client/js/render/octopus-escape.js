// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { clamp, localPoint, vault, soffit } from './ocean-habitat.js';

const { abs, min, max, sin, cos, hypot, atan2 } = Math;
const turn=a=>atan2(sin(a),cos(a));
const ease=x=>{const f=clamp(x,0,1);return f*f*(3-2*f);};
const range=(a,b)=>hypot(a.x-b.x,a.y-b.y,a.z-b.z);

// Use the actual chamber even where a scatter cell hasn't loaded. The
// atlas also knows about neighbouring shelves, ledges and buried passages.
function wet(s,atlas,x,y,z,r) {
  if(y+r>=s.sea || y-r<=atlas.ground.height(x,z))return false;
  const q=atlas.section?.(x,z,r);
  if(q && y+r>(q.ceiling??-Infinity) && y-r<(q.top??Infinity))return false;
  if(s.cave && q?.site!==s){
    const {u,v}=localPoint(s,x,z);
    if(abs(u)<s.length+r){
      const rib=vault(s,clamp(u,-s.length,s.length));
      const cross=v-(rib.centre??0);
      if(abs(cross)+r>=rib.width || y+r>soffit(rib,v+(cross<0?-r:r)))return false;
    }
  }
  return !atlas.solids || atlas.solids.distance(x,y,z,r)>=r;
}

function visible(s,atlas,p,d) {
  const n=Math.ceil(range(p,d)*2.5);
  for(let i=1;i<n;i++){
    const f=i/n;
    if(!wet(s,atlas,p.x+(d.x-p.x)*f,p.y+(d.y-p.y)*f,p.z+(d.z-p.z)*f,.11))return false;
  }
  return true;
}

// The rig faces +Z, but propels the mantle (-Z) first. Reserve a swept
// corridor for the head and mantle, not just a free endpoint. The tucked
// arms trail through the same water. Do this search once, not per joint.
function escapeLane(s,atlas,p,d) {
  const bearing=hypot(d.x-p.x,d.z-p.z)<.01 ? p.yaw : atan2(d.x-p.x,d.z-p.z);
  const slope=clamp(.065+(p.y-d.y)*.03,-.13,.18);
  let best=null,score=0;
  for(const offset of [0,.46,-.46,.89,-.89,1.33,-1.33]){
    const yaw=bearing+offset,delta=turn(yaw-p.yaw);
    const dx=-sin(yaw),dz=-cos(yaw),merit=.48+.52*cos(offset);
    if(10.5*merit<=score)break;
    // A turn in place sweeps an arc with the rear of the mantle.
    const steps=max(1,Math.ceil(abs(delta)*5));
    let free=true;
    for(let i=0;i<=steps;i++){
      const a=p.yaw+delta*i/steps;
      if(!wet(s,atlas,p.x-2.7*sin(a),p.y+.51,p.z-2.7*cos(a),2)){
        free=false;break;
      }
    }
    if(!free)continue;
    for(const rise of [slope,0]){
      // Leave room behind for the extended streamers on release.
      let length=0;
      for(let i=-13;i<=22;i++){
        const l=.6*i;
        const y=p.y+rise*l+(i<0?-.83:.36);
        const x=p.x+dx*l,z=p.z+dz*l;
        if(!wet(s,atlas,x,y,z,i<0?1.13:2.38))break;
        // A solid has a distance field, but the bed is only a height.
        // Also sample the two shoulders on a cross-slope.
        if(i>=0 && (atlas.ground.height(x+1.4*dz,z-1.4*dx)>y-1.81 ||
           atlas.ground.height(x-1.4*dz,z+1.4*dx)>y-1.81))break;
        if(i>4)length=l-2.7;
      }
      const value=length*merit-.31*abs(delta);
      if(length>=2.6 && value>score){
        score=value;
        const wind=.43+.47*abs(delta),duration=.99+.071*length;
        // Finish the return translation before unwinding. That places
        // the second pivot exactly on the already surveyed first arc.
        const home=wind+duration+.48,pivot=home+1.52+.54*length;
        best={dx,dz,rise,start:p.yaw,delta,length,wind,duration,home,pivot,end:pivot+1.23*wind};
      }
      if(length>=10.49 || abs(slope)<.01)break;
    }
  }
  return best;
}

// Integrate a short acceleration and a much longer drag-limited coast.
// Both ends are at rest, so even a short retreat needs no position clamp.
function stroke(t) {
  const f=clamp(t,0,1),peak=.17;
  return f<peak ? f*f/peak : 1-(1-f)**2/(1-peak);
}

function propel(p,lane,age) {
  const {wind,duration,home,pivot,end,dx,dz,rise,start,delta,length}=lane;
  const phase=(age-wind)/duration;
  const back=ease((age-home)/(pivot-home));
  const travel=length*stroke(phase)*(1-back);
  const aim=ease(age/wind)*ease((end-age)/(end-pivot));
  p.x+=dx*travel;p.z+=dz*travel;p.y+=rise*travel;
  // Lock the sign at takeoff, even if the swimmer later crosses the
  // bearing directly behind the animal during a near-180 degree turn.
  p.yaw+=(delta+turn(start-p.yaw))*aim;
  p.pitch+=(Math.atan(rise)-p.pitch)*aim;
  p.roll+=.105*sin(phase*4)*aim*(1-back);
  // Fill the sac as the web closes, squeeze at peak acceleration and
  // refill slowly. Keep the bundle streamlined well into the coast.
  const tuck=ease(age/.38)*(1-ease((phase-.7)/.63));
  p.jet=tuck;
  p.squeeze=tuck*(-.064+.285*ease((phase+.05)/.22)*(1-ease((phase-.17)/.54)));
  p.drive+=(1-p.drive)*max(tuck,.49*aim*(1-back));
  p.rate+=(1.94-p.rate)*tuck;
  if(tuck>.18)p.mode='Travel';
  p.escape=phase<0?'Startled':phase<.38?'Escaping':age<home?'Gliding':'Returning';
}

// Freeze the patrol at the launch point and retrace the surveyed water
// arms-first. Blending straight back to a moving den() across a corner
// would cut through rock. Repay the small phase lag gradually afterwards.
export class OctopusEscape {
  samples=new Map();

  patrolTime(s,t) {
    const elapsed=t-this.time;
    if(this.site?.id!==s?.id || !(elapsed>=0) || elapsed>.75){
      this.lane=null;this.lag=0;this.ready=0;this.alarmed=false;
      this.samples.clear();
    }else if(this.lane){
      this.age+=min(.1,elapsed);
      this.lag+=elapsed;
      if(this.age>=this.lane.end)this.lane=null;
    }else this.lag=max(0,this.lag-elapsed*.19);
    this.site=s;this.time=t;
    return t-this.lag;
  }

  react(p,atlas,diver,buddies) {
    if(this.site.cave)p.chamber=this.site;
    if(this.lane){
      propel(p,this.lane,this.age);
      return;
    }
    const t=this.time;
    if(t<this.ready && !this.alarmed)return;
    let near=Infinity,danger=null,closest=Infinity;
    // Compare consecutive swimmer positions against the *same* origin.
    // Patrol motion, orbiting the camera and a stale speed cannot fake
    // an approach. A quiet swimmer already inside the web still counts.
    const sense=(key,d)=>{
      const dist=range(p,d),last=this.samples.get(key);
      const dt=t-last?.time;
      const closing=dt>0 && dt<.4 && (range(p,last)-dist)/dt>.48;
      const sample=last??{};
      sample.x=d.x;sample.y=d.y;sample.z=d.z;sample.time=t;
      if(!last)this.samples.set(key,sample);
      near=min(near,dist);
      if(!this.alarmed && t>=this.ready && dist<closest && dist<(closing?12.5:8.6) && visible(this.site,atlas,p,d)){
        closest=dist;danger=d;
      }
    };
    if(diver)sense(null,diver);
    if(buddies)for(const b of buddies.values())if(b.diving && b.body)sense(b,b.body);
    for(const [key,last] of this.samples)if(last.time!==t)this.samples.delete(key);
    if(near>15)this.alarmed=false;
    if(!danger || this.alarmed)return;
    this.lane=escapeLane(this.site,atlas,p,danger);
    if(!this.lane){this.ready=t+.6;return;}
    this.ready=t+14;
    this.alarmed=true;this.age=0;
    propel(p,this.lane,0);
  }
}
