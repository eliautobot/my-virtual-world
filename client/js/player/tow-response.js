// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared by a swimmer and a diving companion. Sample the moving point on
// the animal once, before the camera and the two articulated arms are posed.
// Only the local swimmer or an explicitly watched buddy drives the camera.
import { contact } from './tide-line.js';
const { atan2,sin,cos,exp,min,max,hypot,PI }=Math;
const clamp=(x,a=0,b=1)=>min(b,max(a,x));
const wrap=a=>atan2(sin(a),cos(a));
const approach=(a,b,k,dt)=>a+(b-a)*(1-exp(-dt*k));
function steer(a,b,rate,speed,dt){
  const delta=wrap(b-a)*(1-exp(-dt*rate));
  return a+clamp(delta,-speed*dt,speed*dt);
}

export function brace(actor,d,body,dt,active){
  const {pose,line}=d;
  dt=clamp(dt,0,.1);
  let r=pose.tow;
  if(!active || line.state!=='tow' || !line.f || line.f.tide!==line){
    // Release the controls immediately. Let elbows and shoulders finish
    // recoiling into the normal handoff rather than snapping straight.
    if(!r)return null;
    r.lock=false;
    r.weight=active?max(0,r.weight-dt*5.6):0;
    if(!r.weight)pose.tow=null;
    return null;
  }
  const end=contact(line.f,line.u);
  const x=end.x-body.x,y=end.y-body.y,z=end.z-body.z;
  const flat=hypot(x,z),dist=hypot(flat,y);
  if(!r || !r.lock){
    r=pose.tow={weight:0,lock:true,range:dist,yaw:actor.yaw,pitch:actor.swimTilt??actor.swimPitch??0,
      side:0,lift:0,power:0,phase:0,rush:0};
  }
  r.end=end;
  const oldYaw=r.yaw,oldPitch=r.pitch;
  // At a pole preserve the last stable azimuth, not atan2 of two
  // centimetre-scale offsets. Never wind all the way round the seam.
  const yaw=flat>max(.13,dist*.04)?atan2(x,z):oldYaw;
  const pitch=clamp(atan2(-y,flat),-1.39,1.39);
  r.yaw=steer(oldYaw,yaw,25,7.5,dt);
  r.pitch=steer(oldPitch,pitch,21,4.7,dt);
  const inv=1/max(.005,dt);
  const rate=(r.yaw-oldYaw)*inv;
  r.side=approach(r.side,clamp(rate*.44,-1,1),9,dt);
  r.lift=approach(r.lift,clamp((oldPitch-r.pitch)*inv*.67,-1,1),10,dt);
  const taut=clamp((dist-1.15)/1.65);
  const strain=taut*clamp(line.strain??(.27+.057*dist));
  const leaving=clamp((dist-r.range)*inv*.25);
  r.range=dist;
  r.power=approach(r.power,strain,8,dt);
  r.weight=min(1,r.weight+dt*4.7);
  // Short outward snatches, a slower brace, then a two-handed recovery.
  // Distance change and lateral runs drive the response even between beats.
  r.phase+=dt*(3.35+1.28*r.power+.56*leaving);
  const beat=r.phase+.32*sin(.64*r.phase);
  const surge=max(0,cos(beat))**4;
  const jerk=taut*clamp(.72*leaving+.41*Math.abs(r.side)+.7*surge+.78*exp(-line.age*8));
  r.rush=approach(r.rush,jerk,jerk>r.rush?20:7,dt);
  r.haul=(.5-.5*cos(beat-.34))*(.34+.66*r.power);
  r.reach=clamp(.34+.58*r.rush+.22*r.power-.41*r.haul);
  r.roll=-.21*r.side+.08*r.haul+.046*r.power*sin(2.1*beat);
  // Finite inertia at the hips: the shoulder completes the last part of
  // the turn. The movement input still goes through the normal collision,
  // current and ascent solvers; this only steers the character's facing.
  const prev=actor.yaw;
  actor.yaw=steer(prev,r.yaw,16,5.8,dt);
  actor.turnRate=(actor.yaw-prev)*inv;
  r.lead=clamp(wrap(yaw-actor.yaw),-.56,.56);
  r.tilt=r.pitch-.055+.145*r.haul-.042*r.rush;
  pose.tilt=r.tilt;
  return r;
}

// Give the orbit a bearing, not a pinned camera: zoom, shoulder clearance,
// the mask position and the first-person glide all remain in effect.
export function towOrbit(cam,r){
  if(!r?.lock || cam.pinOn || !cam.swimView)return;
  cam.goalYaw=cam.yaw+wrap(r.yaw+PI-cam.yaw);
  cam.goalPitch=clamp(r.pitch,cam.minPitch,cam.maxPitch);
  // No deferred mouse/drag delta or old surface angle on release.
  if(cam.fpSave)cam.fpSave.pitch=clamp(cam.goalPitch,cam.fpSave.minPitch,cam.fpSave.maxPitch);
}
