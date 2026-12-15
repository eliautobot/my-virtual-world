// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Visual reboarding in metres. Only the harbour switches ownership of motion.
// The local player, passengers seen over the network and the crew all use this
// track; the contact points are recomputed on the moving boat every frame.
import { BOATS, boatPoint } from '../../../shared/boat-model.js';
const {sin, cos, atan2, hypot, min, max, PI}=Math;
const clamp=(x,a,b)=>max(a,min(b,x));
const mix=(a,b,u)=>a+(b-a)*u;
const turn=(a,b,u)=>a+atan2(sin(b-a),cos(b-a))*u;
export function ramp(u,a,b) {
  const v=clamp((u-a)/(b-a),0,1);
  return v*v*(3-2*v);
}
export function track(u,keys) {
  for(let i=1;i<keys.length;i++)if(u<=keys[i][0]){
    const [t,v]=keys[i-1],[end,w]=keys[i];
    return mix(v,w,ramp(u,t,end));
  }
  return keys[keys.length-1][1];
}
function local(b,p){
  const dx=p.x-b.x,dz=p.z-b.z,c=cos(b.heading),s=sin(b.heading);
  return {x:dx*c-dz*s,z:dx*s+dz*c};
}

// The top strip in marine-yard.js: fair beam, flared shoulder and sheer.
// Grip halfway across the rolled cap, not on the smaller walkable deck.
export function gunwale(type,side,z) {
  const {B,L,form:f}=BOATS[type],coast=type==='coastal';
  const t=z/L+.5,r=max(0,1-Math.abs(t-.55)/.108);
  const b=.5*B*min(clamp((1-t)/.45,0,1)**.75,f.transom+(1-f.transom)*min(1,t/.3));
  const flare=.09*B*t**3*(1-t)*6*ramp(t,.55,.81);
  return {x:side*(min(B*.5,b-.013*B*r*r+flare)-(coast?.062:.0465)),
    y:f.free+f.rise*t*t,z:z+(coast?.045:.041)*L*t**7};
}
// The crew's server destination is a point on deck. While still swimming
// stay just outside the near side, not underneath the boat en route to it.
export function besideHull(b,body,goal) {
  const {B,L}=BOATS[b.type],dest=local(b,goal);
  if(Math.abs(dest.z)>L*.5+.5)return;
  const side=Math.sign(local(b,body).x)||1;
  const shift=side*max(0,B*.5+.38-side*dest.x);
  goal.x+=shift*cos(b.heading);
  goal.z-=shift*sin(b.heading);
}
const world=(b,p)=>boatPoint(b,p.x,p.y,p.z);
export function planClimb(from,b,to,size=[1,1]){
  const start=local(b,from),goal=local(b,to),big=b.type==='coastal';
  const side=Math.sign(Math.abs(start.x)>.12?start.x:goal.x)||1;
  // Keep away from the propellers and the sharply tapering stem.
  let z=clamp(start.z,big?-3.02:-1.81,big?1.54:.85);
  // Come up beside the destination's aisle. This also keeps the bow
  // passenger out of the skipper's hands when both board on the same side.
  if(big && Math.abs(goal.z+1.2)<.12)z=-1.16;
  if(big && goal.z>1.32)z=goal.z>2.4?1.52:1.34;
  if(big && goal.z<-2.85)z=-2.94;
  if(!big && goal.z<-1.53)z=-1.76;
  if(!big && goal.z>1.15)z=.84;
  const rim=gunwale(b.type,side,z),point=world(b,rim);
  const inside=side*max(.28,Math.abs(rim.x)-(big?.50:.38));
  const dist=hypot(start.x-rim.x-side*.48,start.z-rim.z);
  const step=hypot(goal.x-inside,goal.z-z);
  const approach=clamp(dist/2.85,.26,1.48),walk=clamp(step/1.96,.35,2.35);
  const core=1.98;
  return {from:{...from},size,side,z,rim,inside,approach,walk,core,step,
    time:1000*(approach+core+walk),startY:clamp(from.y,point.y-3,point.y-1.25)};
}

export function climbFrame(plan,b,to,elapsed){
  const {from,size,side,z,rim,inside,approach,walk,core}=plan;
  const sec=elapsed*.001,body=clamp((sec-approach)/core,0,1);
  const stride=clamp((sec-approach-core)/walk,0,1);
  const u=.17*min(1,sec/approach)+.71*body+.12*stride;
  const rail=world(b,rim),face=b.heading-side*PI/2;
  const H=size[0],width=H*size[1];
  const A=ramp(u,0,.17),squat=ramp(u,.145,.203),launch=ramp(u,.203,.315);
  const settle=ramp(u,.736,.813),cross=ramp(u,.644,.795),pull=ramp(u,.435,.69);
  const deck=boatPoint(b,inside,BOATS[b.type].floor,z);
  const gap=mix(.49,.222,launch)+.075*pull;
  const x=rail.x+side*cos(b.heading)*gap,z0=rail.z-side*sin(b.heading)*gap;
  const point={x:mix(from.x,mix(x,deck.x,cross),A),z:mix(from.z,mix(z0,deck.z,cross),A)};
  const water=mix(plan.startY,b.y-1.26*H,A)-.117*squat;
  // Distinct catch and loaded hang: the shoulders yield under the hands,
  // before the elbows pull down. The hips rise above the rim BEFORE crossing.
  const lift=track(u,[[0,-1.54],[.314,-1.54],[.367,-1.655],[.425,-1.643],
    [.55,-1.255],[.687,-.66]]);
  // Once the second hand starts to release, clear the actual deck height.
  // The low skiff needs a smaller tuck than the tall offshore boat.
  const crest=max(0,deck.y+.11*H-(rail.y-.66*H));
  const vault=rail.y+lift*H+crest*ramp(u,.614,.687);
  point.y=mix(mix(water,vault,launch),deck.y,settle);
  const walkK=ramp(stride,0,1);
  for(const k of ['x','y','z'])point[k]=mix(point[k],to[k],walkK);
  const targetYaw=to.yaw??b.heading;
  const walkYaw=plan.step>.18?atan2(to.x-deck.x,to.z-deck.z):targetYaw;
  const yaw=turn(turn(turn(from.yaw??face,face,ramp(u,0,.19)),walkYaw,ramp(u,.772,.903)),targetYaw,ramp(u,.925,1));
  // Targets in the actual scaled and yawed rig, including roll along the cap.
  const hand=sign=>{
    const p=world(b,gunwale(b.type,side,z+side*sign*.264*width));
    const dx=p.x-point.x,dz=p.z-point.z;
    return [(dx*cos(yaw)-dz*sin(yaw))/width,(p.y-point.y+.016)/H,(dx*sin(yaw)+dz*cos(yaw))/width];
  };
  const climb={boarding:true,u,left:hand(1),right:hand(-1),stride:walkK,step:plan.step,
    rail:(rail.y-point.y)/H,deck:(deck.y-point.y)/H,side};
  return {...point,yaw,climb,face,rail,u};
}
