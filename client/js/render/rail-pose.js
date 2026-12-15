// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A climbing pose in the wearer's skeleton. The approach and last steps blend
// with the normal movement clips, but neither plays during the loaded hang.
import { sample, step } from './cabin-pose.js';
import { T } from './charClips.js';
import { arm, frame, mixFrame } from '../../../shared/gesture-motion.js';
import { add, sub, scale, app, rotAbout, rotv, mul } from '../../../shared/motion-math.js';
import { ramp, track } from '../player/rail-climb.js';

const X=[1,0,0],Y=[0,1,0],Z=[0,0,1],O=[0,0,0];
const between=(a,b,k)=>add(a,scale(sub(b,a),k));
const palm=[0,.024,.008];
const rigid=m=>frame(rotv(m,Y),rotv(m,Z));

export function railPose(rig,c){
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
