// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A climbing pose in the wearer's skeleton. The approach and last steps blend
// with the normal movement clips, but neither plays during the loaded hang.
import { sample, step } from './cabin-pose.js';
import { T } from './charClips.js';
import { arm, frame, mixFrame, pin } from '../../../shared/gesture-motion.js';
import { add, sub, scale, len, app, rotAbout, rotv, mul } from '../../../shared/motion-math.js';
import { ramp, track } from '../player/rail-climb.js';

const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],O=[0,0,0];
const between=(a,b,k)=>add(a,scale(sub(b,a),k));
const palm=[0,.024,.008];
const rigid=m=>frame(rotv(m,Y),rotv(m,Z));

export function railPose(rig,c,stance){
  if (c.dock) return dockPose(rig,c,stance);
  const {u,left,right}=c;
  const p=sample(rig,T.walk,.25);
  const hips=scale(add(p.at(1),p.at(6)),.5);
  const plant=ramp(u,.15,.307),haul=ramp(u,.435,.655);
  const brace=ramp(u,.735,.811)*(1-ramp(u,.811,.876));
  const lean=track(u,[[0,.04],[.195,.37],[.316,.188],[.435,.16],[.546,.36],
    [.663,1.04],[.719,1.23],[.79,.69],[.82,.78],[.89,.11]]);
  const root=[0,.91-.148*brace-.06*(1-plant),0];
  const delta=sub(root,hips);
  for(const m of p.M){m[3]+=delta[0];m[7]+=delta[1];m[11]+=delta[2];}
  p.turn(11,64,rotAbout(X,lean,root));
  p.turn(38,40,rotAbout(X,-.62*lean-.17*plant*(1-haul),p.at(38)));
  // A shoulder shrug takes the initial load. Shorter arms pull the body
  // slightly higher instead of sliding the grip down the side of the hull.
  const shrug=plant*(1-ramp(u,.445,.55));
  for(const j of [14,41])p.turn(j,j+23,rotAbout(Z,(j===14?1:-1)*.47*shrug,p.at(j)));
  const dir=frame([0,.41-.96*haul,1],[0,-1,-.2]);
  let rise=0;
  for(const side of ['L','R']){
    const h=arm(p,side,rig.d.grips[side]);
    const v=sub(add(side==='L'?left:right,rotv(dir,sub(h.wrist,palm))),h.S);
    const reach=Math.sqrt(Math.max(0,(h.span-.009)**2-v[0]**2-v[2]**2));
    rise=Math.max(rise,v[1]-reach);
  }
  if(rise>0)for(const m of p.M)m[7]+=Math.min(.22,rise)*shrug;
  // One foot hooks over first; the other stays outboard, folds behind
  // and comes through as the chest clears the rail. Never scale a limb.
  for(const sign of [1,-1]){
    const j=sign>0?1:6,lead=sign===c.side;
    const knee=lead?ramp(u,.512,.687):ramp(u,.608,.71);
    const land=lead?ramp(u,.709,.808):ramp(u,.761,.855);
    const kick=Math.sin(Math.PI*ramp(u,.18,.33));
    const a=lead?.12:.28;
    const trailing=[sign*.16,.13+a*(1-plant)+.045*plant+.15*kick,-.25-.14*kick-.11*(1-haul)];
    const hook=lead?[sign*.31,.958,.23]:[sign*.18,.918,-.382];
    const planted=[sign*.155,.105,lead?.115:-.148];
    const ankle=between(between(trailing,hook,knee),planted,land);
    const pole=[sign*(.38+knee*(1-land)*(lead?1.24:.73)),.06,1];
    const shoe=mul(rotAbout(X,(.88-.42*knee)*(1-land),O),rigid(p.read(j+2)));
    step(p,j,ankle,pole,shoe);
  }
  for(const sign of [1,-1]){
    const side=sign>0?'L':'R',h=arm(p,side,rig.d.grips[side]);
    const release=sign===c.side?ramp(u,.642,.735):ramp(u,.695,.783);
    const latch=plant*(1-release);
    const target=sign>0?left:right;
    // Push down through the wrists, then open the arms for balance.
    const open=between([sign*.33,.99,.255],[sign*.53,.94,.16],release);
    const reaching=between(open,target,latch);
    reaching[1]+=.18*Math.sin(Math.PI*plant)+.115*Math.sin(Math.PI*release);
    const R=mixFrame(rigid(h.grip),dir,latch);
    h.reach(reaching,palm,R,1.53,[sign*.69,-.81,-.95]);
  }
  return p;
}

export function palmAt(p,rig,side){
  return app(mul(p.read(side==='L'?17:44),rig.d.grips[side]),palm);
}

// The deck never rolls. Keep each support foot in its surface frame while
// the pelvis crosses it. Three contacts: step on, bring the rear leg through,
// then collect the first foot under the body rather than jumping into idle.
function dockLeg(p,c,sign,j,pad,stance) {
  const {u,feet,lip,depth,rail,deck}=c;
  const lead=sign===c.side, tread=feet?.[sign>0 ? 0 : 1];
  const sole=p.J[j+2][1]+pad;
  const lift=lead ? ramp(u,.47,tread ? .624 : .64) : ramp(u,.635,.819);
  const advance=lead ? ramp(u,tread ? .529 : .517,.649) : ramp(u,.677,.831);
  const collect=lead ? ramp(u,.823,.937) : 0;
  const arch=Math.sin(Math.PI*lift), stepUp=Math.sin(Math.PI*collect);
  const land=lead ? .31+.69*collect : 1;
  const unload=ramp(u,.21,.45);
  const loose=[sign*.145,.074+.086*(1-unload),-.285-.068*unload];
  // Ball of the shoe over the rung, not the ankle. Keep the toe clear of
  // the vertical face until the sole is above it.
  const start=tread ? sub(tread,[0,0,.13]) : loose;
  const startY=tread ? tread[1] : loose[1]+(lead ? .14*ramp(u,.336,.485) : 0);
  // Land directly at this avatar's idle footprint. Never drag both
  // shoes from a generic narrow stance to a different one after landing.
  const foot=stance?.at(j+2);
  const finish=lead ? collect : advance;
  const x=start[0]+(sign*.094-start[0])*advance + (foot ? foot[0]-sign*.094 : 0)*finish;
  const behind=tread ? start[2] : start[2]+(lead ? .082*ramp(u,.41,.515) : 0);
  const z=behind+(lip+land*depth-behind)*advance + (foot ? foot[2] : 0)*finish;
  const y=startY+((rail+(deck-rail)*land)-startY)*lift;
  const roll=(tread ? c.pitch[sign>0 ? 0 : 1] : .71)*(1-ramp(lift,0,.71))+.14*arch+.19*stepUp;
  const ankle=[x+sign*(lead ? (tread ? .038 : .105) : .018)*arch,
    y+sole+(lead ? (tread ? .234 : .166) : .208)*arch+.085*stepUp,z];
  const pole=[sign*(.14+(tread ? .31 : .75)*(1-advance)),0,1];
  const shoe=rotAbout(X,roll,O);
  step(p,j,ankle,pole,shoe);
  // Bind shoes are level. The walk clip at .25 has its left toes up
  // and the right heel lifting; discard that flex as well as the pitch.
  p.M[j+3]=p.M[j+4]=p.M[j+2];
}

function dockPose(rig,c,stance) {
  const {u,feet,side,progress}=c;
  // A walk sample contains a turned pelvis, opposing shoulder swing
  // and a pre-bent wrist. Start square in the avatar's own rest pose.
  const p=rig.d.len[T.idle] ? sample(rig,T.idle,0) : sample(rig,T.walk,.25);
  const hips=scale(add(p.at(1),p.at(6)),.5);
  const span=j=>len(sub(p.at(j),p.at(j+1)))+len(sub(p.at(j+1),p.at(j+2)));
  const pad=rig.d.man.custom ? .010 : .003;
  const height=Math.min(span(1)+p.J[3][1],span(6)+p.J[8][1])+pad-.018;
  const sway=feet ? -.024*Math.sin(Math.PI*progress) : 0;
  const root=[sway+side*.045*(ramp(u,.53,.685)-ramp(u,.72,.882)),
    .9+(height-.9)*ramp(u,.598,.865),0];
  if(feet) {
    // Short legs need a lower pelvis, not a hovering heel on the lower tread.
    const support=Math.min(feet[0][1]+p.J[3][1]+span(1), feet[1][1]+p.J[8][1]+span(6));
    root[1]-=Math.max(0,.978-support)*(1-ramp(u,.469,.534));
  }
  const delta=sub(root,hips);
  for(const m of p.M){m[3]+=delta[0];m[7]+=delta[1];m[11]+=delta[2];}
  const lean=feet ? .144+.16*ramp(u,.404,.55)-.304*ramp(u,.64,.91) :
    track(u,[[0,.12],[.26,.17],[.385,.73],[.46,1.22],[.55,1.29],[.64,.55],[.735,.34],[.92,0]]);
  // Hinge through the pelvis first. Bending the spine alone around
  // the hip centre detached the waist. Let the head follow the chest
  // and spread the small gaze correction over the neck and skull.
  const hinge=rotAbout(X,.86*lean,root);
  p.turn(0,0,hinge);
  p.turn(11,64,hinge);
  // Carry the hip sockets with the pelvis, not the starting thigh
  // directions. A high knee otherwise turns against the full lean.
  for(const j of [1,6]) {
    const at=p.at(j);
    p.turn(j,j+4,pin(rotAbout(X,0,O),at,app(hinge,at)));
  }
  p.turn(11,64,rotAbout(X,.14*lean,p.at(11)));
  p.turn(38,40,rotAbout(X,-.23*lean,p.at(38)));
  p.turn(39,40,rotAbout(X,-.18*lean,p.at(39)));
  const plant=ramp(u,.043,.22);
  for(const sign of [1,-1]) {
    dockLeg(p,c,sign,sign>0 ? 1 : 6,pad,stance);
    const lead=sign===side, i=sign>0 ? 0 : 1;
    const release=feet ? ramp(u,lead ? .527 : .563,lead ? .67 : .701)
      : ramp(u,lead ? .456 : .534,lead ? .596 : .663);
    const hold=plant*(1-release);
    const collar=i ? 41 : 14;
    const target=i ? c.right : c.left;
    const high=ramp(target[1]-root[1],.48,.77);
    const forward=feet ? .47*high+.37*c.posts[i]*ramp(target[2],.211,.351) : .21*(1-ramp(u,.26,.338))+.17*ramp(u,.36,.435);
    p.turn(collar,collar+23,rotAbout(Y,-sign*forward*hold,p.at(collar)));
    if(feet) {
      p.turn(collar,collar+23,rotAbout(Z,sign*.85*high*hold,p.at(collar)));
    } else {
      p.turn(collar,collar+23,rotAbout(Z,-sign*.135*hold*ramp(u,.37,.446),p.at(collar)));
    }
    const h=arm(p,i ? 'R' : 'L',rig.d.grips[i ? 'R' : 'L']);
    // Once clear, the palm faces the thigh, fingers following the
    // forearm. A grip on the vertical rail turns inwards from above.
    const down=ramp(u,.57,.837);
    const reach=add(h.S,[sign*.113,-h.span*(.65+.40*down),.245-.18*down]);
    const touch=between(reach,target,hold);
    touch[1]+=.055*Math.sin(release*Math.PI);
    const flat=frame([0,feet ? .12 : -.22,1],[0,-1,0]);
    // Reach round the near face of each upright: thumb up, palms
    // facing one another. Do not invert the forearms.
    const post=frame([.25*sign,.08,1],[-sign,0,.25]);
    const grip=mixFrame(flat,post,c.posts[i]);
    const loose=frame([sign*.025,-1,.88-.49*down],[-sign,0,.07]);
    const dir=mixFrame(loose,grip,hold);
    const pole=between([sign*.36,-.31,-1],feet ? [sign*.78,-.60,-.38] : [sign*.82,-.24,-.8],hold);
    h.reach(touch,palm,dir,.34+.54*hold,pole);
  }
  return p;
}
