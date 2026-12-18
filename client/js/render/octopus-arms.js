// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Vector3, Quaternion, MathUtils } from 'three';

const {sin,cos,PI,min,max,exp}=Math;
const fan=[.58,1.29,2.03,2.8];
const vec=()=>new Vector3();
const ease=(a,b,x)=>MathUtils.smoothstep(x,a,b);
const turn=new Quaternion(),rot=new Quaternion();
const tangent=vec(),rim=vec();
const goal=vec(),delta=vec(),out=vec(),across=vec(),palm=vec(),right=vec(),top=vec(),normal=vec();

// d.dir is the camera ray, not necessarily the swimmer's spine (e.g.
// an orbiting spectator). Use the same yaw and pitch as the prone suit.
export function spine(b,v){
  const d=b.diver;
  if(b.axis)return v.copy(b.axis).normalize();
  if(Number.isFinite(d?.yaw)){
    const t=d.pose?.tilt??d.swimPitch??0;
    return v.set(sin(d.yaw)*cos(t),-sin(t),cos(d.yaw)*cos(t));
  }
  return d?.dir?v.copy(d.dir).normalize():v.setScalar(0);
}

// Both the authored and fallback octopus wind from the elbow side
// towards the watch. Leave the first 6 cm free even under the tip.
export const sleeveBack=u=>.174-.087*u;
export const sleeveRadius=u=>.09-.036*u;

// Sample into scratch first: if the view has just changed, preserve the
// last valid frame for the arm to uncoil from rather than chasing the eye.
const hand=vec(),elbow=vec(),eye=vec(),lateral=vec();
export function sleeve(b,g){
  const fx=b.diver?.fx?.close;
  if(b.mode!=='wrap' || !fx?.wrapPoint?.(hand,0) || !fx.wrapPoint(elbow,.18))return false;
  const d=hand.distanceToSquared(b.target);
  if(d<.25 || d>2.56)return false;
  elbow.sub(hand).normalize();
  eye.subVectors(fx.root?.position||b.mask||b.target,hand);
  lateral.crossVectors(elbow,eye);
  if(lateral.lengthSq()<.001)return false;
  g.center.copy(hand);
  g.axis.copy(elbow);
  g.x.copy(lateral).normalize();
  g.y.crossVectors(g.x,g.axis);
  return true;
}

// Local -Y under the crown, tilted toward +Z by the offset of the oral ring.
// Transport the cuff with the swimmer rather than orbiting it around world Y.
export function grasp(frame,owner,dt,tracking){
  const b=owner.diveFish?.battle;
  if(!b || b.dead || !b.target || !['wind','rush','wrap','release'].includes(b.mode)){
    frame.battle=null;
    return 0;
  }
  const u=b.phase||0,release=b.mode==='release';
  const prior=tracking && frame.battle===b;
  // A missed or interrupted lunge must unwind what actually happened,
  // not snap to the pose of a successful catch just before the retreat.
  if(!release)frame.open=b.mode==='wind'?ease(0,.9,u):1;
  const open=release?(prior?frame.open:0)*(1-ease(.02,1,u)):frame.open;
  frame.battle=open?b:null;
  if(!open)return 0;
  palm.set(0,-.915,.405).normalize().applyQuaternion(owner.quaternion);
  // Preserve the last rendered belt through release, when b.diver is
  // already cleared. Do not move the fight's body/drag target.
  if(!release)frame.waist=b.diver?.waist?.();
  if(frame.waist)normal.copy(frame.waist.axis);
  else if(spine(b,normal).lengthSq()<.9)normal.copy(palm);
  // The spine is an unoriented axis. Keep the nearer hemisphere and
  // transport the previous right vector even when the diver rolls abeam.
  if(prior && frame.normal){
    if(normal.dot(frame.normal)<0)normal.negate();
    if(release)normal.copy(frame.normal);
    else if(!frame.waist)normal.lerp(frame.normal,exp(-dt*8)).normalize();
    right.copy(frame.right).applyQuaternion(turn.setFromUnitVectors(frame.normal,normal));
  }else if(Number.isFinite(b.diver?.yaw) && !b.axis){
    // At wind-up the crown still points down. Start in the diver's
    // frame so the near arm never has to cross the sight line.
    const yaw=b.diver.yaw;
    normal.negate();
    if(frame.waist)right.crossVectors(frame.waist.back,normal).normalize();
    else right.set(-cos(yaw),0,sin(yaw));
  }else{
    if(normal.dot(palm)<0)normal.negate();
    right.set(1,0,0).applyQuaternion(owner.quaternion)
      .applyQuaternion(turn.setFromUnitVectors(palm,normal));
  }
  (frame.normal??=vec()).copy(normal);
  (frame.right??=vec()).copy(right);
  top.crossVectors(normal,right);
  return open;
}

export function blendDirection(d,next,w){
  turn.setFromUnitVectors(d,next);
  d.applyQuaternion(rot.identity().slerp(turn,w));
}

// Keep the eleven long links at bind length. Start with a soft arch, then
// distribute wrist error over the whole curve. Re-normalizing the tangents
// at every pass absorbs slack in the bow, not in a single IK elbow.
function wrap(c,root,b,scale,t,side,close,grip,waist){
  const dirs=c.action,L=c.lengths;
  const pulse=sin(t*2.4+c.phase);
  // Roll the sucker patch slightly as the arm draws in. The swimmer
  // can be still for several seconds without freezing the wrist.
  const roll=.18*sin(t*1.56+c.phase);
  tangent.copy(right).multiplyScalar(cos(roll)).addScaledVector(top,sin(roll));
  rim.crossVectors(normal,tangent);
  const coil=.293+.018*pulse;
  const bend=.32+.09*sin(1.7*t+c.phase);
  dirs[11].copy(out).multiplyScalar(-.65).addScaledVector(tangent,-side*.65)
    .addScaledVector(palm,.21+.12*pulse).normalize();
  dirs[12].copy(tangent).multiplyScalar(-side);
  dirs[13].copy(tangent).multiplyScalar(-side*cos(bend+close*1.04))
    .addScaledVector(rim,-side*sin(bend+close*1.04));
  // Two offset tracks: approach opposite flanks, lay the penultimate
  // link across the suit, and turn the thin tip around the far side.
  goal.subVectors(waist?.center??b.target,root).multiplyScalar(1/scale)
    .addScaledVector(normal,side*.122+.025*pulse)
    .addScaledVector(tangent,side*(L[12]*.5+.94*(1-close)))
    .addScaledVector(rim,side*(coil+.35*(1-close)))
    .addScaledVector(dirs[11],-L[11]);
  if(grip.wrist){
    // Bring the web around the OUTSIDE of the sleeve before landing
    // the thinner part of the arm. Leave the diver's knife side clear.
    goal.subVectors(grip.center,root).addScaledVector(grip.y,-.19)
      .addScaledVector(grip.x,.14).addScaledVector(grip.axis,.16).multiplyScalar(1/scale);
    dirs[11].copy(grip.y);
    dirs[12].copy(grip.x).negate();
    dirs[13].copy(grip.y).negate();
  }else{
    grip.waist=waist;
    grip.center.copy(waist?.center??b.target);
    if(b.mode!=='release')grip.prone=Number.isFinite(b.diver?.yaw);
    grip.axis.copy(normal);
    grip.x.copy(tangent).multiplyScalar(side);
    grip.y.copy(rim).multiplyScalar(side);
  }
  goal.clampLength(0,c.length*.94);
  for(let j=0;j<11;j++){
    const h=j/10,a=(1.44+.12*pulse)*cos(PI*h);
    dirs[j].copy(out).multiplyScalar(sin(a)).addScaledVector(palm,cos(a))
      .addScaledVector(across,.19*sin(t*1.97+c.phase-5.5*h)).normalize();
  }
  for(let n=0;n<12;n++){
    delta.copy(goal);
    for(let j=0;j<11;j++)delta.addScaledVector(dirs[j],-L[j]);
    if(delta.lengthSq()<.000004)break;
    delta.multiplyScalar(1.33/c.length);
    for(let j=0;j<11;j++)dirs[j].add(delta).normalize();
  }
}

// A01/A08 take the first hold. On a cut, only the next intact pair
// takes over; the other arms keep fanning and feeling around the diver.
export function armPose(c,k,b,root,owner,t,open,tracking,dt,waist){
  const side=k<4?1:-1,pair=min(k,7-k),rank=pair*2+(side<0?1:0);
  const cut=rank<(b?.severed||0);
  if(cut){
    c.cut=!tracking || b.dead?1:min(1,(c.cut||0)+dt*3.7);
    const amount=ease(0,1,c.cut);
    // Taper just the severed end, leaving the proximal web intact.
    for(let j=6;j<11;j++)c.bones[j].scale.copy(c.base[j-6]).multiplyScalar(1-amount*(.18+.105*(j-6)));
  }else c.cut=0;
  if(!open){c.grip=null;c.hand=0;return 0;}
  const angle=side*fan[pair]+.093*sin(t*1.17+c.phase);
  out.set(sin(angle),.405*cos(angle),.915*cos(angle)).applyQuaternion(owner.quaternion);
  across.crossVectors(palm,out);
  const u=b.phase||0,lag=.08*pair+(side<0?.085:0);
  const g=c.grip??={center:vec(),axis:vec(),x:vec(),y:vec(),side,weight:0};
  // Reserve a lateral arm for the sleeve so the waist still has two
  // independent holds. Let it peel away if the camera leaves the mask.
  const spare=side<0 && pair===1+Math.floor((b.severed||0)/2);
  const hand=spare && !cut && sleeve(b,g);
  if(!tracking || b.mode==='wind')c.hand=0;
  c.hand=max(0,min(1,(c.hand||0)+dt*(hand?1.85:-2.72)));
  g.wrist=!!c.hand;
  const take=!cut && (rank<(b.severed||0)+2 || g.wrist);
  const release=b.mode==='release';
  if(!release){
    const advance=b.mode==='rush'?ease(.06+lag,.94,u):b.mode==='wrap'?1:0;
    // A spare reaches in over several beats after the first cut.
    if(!take || g.wrist)c.advance=0;
    else if(tracking && b.mode==='wrap')c.advance=min(1,(c.advance??1)+dt*1.7);
    else c.advance=advance;
    c.curl=b.mode==='wrap'?ease(lag*.22,.123+lag*.23,u):0;
  }
  const reach=g.wrist?ease(0,1,c.hand):take?(c.advance||0)*(release?1-ease(.01,.73,u):1):0;
  const close=(c.curl||0)*(release?1-ease(0,.46,u):1);
  g.close=g.wrist?ease(.32,1,c.hand):close;
  g.weight=g.wrist?ease(.23,.91,c.hand):ease(.52,1,reach)*ease(.04,.72,close);
  if(reach)wrap(c,root,b,owner.scale.x,t,side,close,g,waist);
  if(reach<1)for(let j=0;j<14;j++){
    const h=j/13,wave=t*(1.71+.17*cos(c.phase))+c.phase-5.3*h;
    const curl=ease(.59,1,h);
    const a=.26+.79*cos(2.16*h)+.28*sin(wave)-curl*(1.09+.91*sin(wave+.9))
      -.23*close*sin(PI*h)*(.6+.4*cos(t*2.5+c.phase-3*h))
      +(cut?ease(.12,.62,h)*c.cut*2.6:0);
    delta.copy(out).multiplyScalar(sin(a)).addScaledVector(palm,cos(a))
      .addScaledVector(across,.18*sin(wave+.74)+curl*.39*cos(wave)).normalize();
    if(reach)blendDirection(delta,c.action[j],reach);
    c.action[j].copy(delta);
  }
  return open;
}
