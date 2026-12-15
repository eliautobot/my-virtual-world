// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Live 65-bone poses. Use the same measured joints and per-instance texture
// rows as hand interactions, so clothing, faces, depth and shadows move together.
import { poseRig, sample, writeCabin } from './cabin-pose.js';
import { handoff } from './tide-handoff.js';
import { arm, frame, pin, mixFrame } from '../../../shared/gesture-motion.js';
import { aim, rotAbout, add, sub, scale, len, nrm, dot, cross, inv, mul, rotv, app } from '../../../shared/motion-math.js';
import { T } from './charClips.js';
import { railPose } from './rail-pose.js';
import { ramp } from '../player/rail-climb.js';

const X = [1,0,0], Y = [0,1,0], Z = [0,0,1], tau = Math.PI * 2;
const hip = p => scale(add(p.at(1),p.at(6)),.5);
function point(p, j, end, direction) {
  const base = p.at(j);
  p.turn(j,end,aim(sub(p.at(j+1),base),direction,base));
}

const O = [0,0,0];
const rigid = m => frame(rotv(m,Y),rotv(m,Z));
const align = (R, bone, dir) => mul(aim(rotv(R,bone),dir,O),R);

// Keep the stroke's landmarks and palm, not the baked forearm's spin.
// Some bakes halve a signed roll across +/- pi; interpolating those two
// frames can reduce the sleeve to a line. Rebuild BOTH links from the
// bind skeleton, going via a lateral reach so overhead is not singular
// even for a pack bound with its arms down rather than in a T.
function swimArm(p, j, grip) {
  const { J, M } = p, h = j+2, shoulder = p.at(j), elbow = p.at(j+1), wrist = p.at(h);
  const upper = sub(J[j+1],J[j]), fore = sub(J[h],J[j+1]);
  const u = nrm(sub(elbow,shoulder)), v = nrm(sub(wrist,elbow));
  const side = j === 15 ? X : [-1,0,0];
  const lateral = mul(rigid(M[j-1]),aim(upper,side,O));
  const A = align(lateral,upper,u);
  const F = align(A,fore,v), H = rigid(M[h]);
  // Resolve pronation once in the arm's plane. Share it across the
  // shoulder, forearm and wrist instead of winding one joint backwards.
  const across = nrm(cross(fore,rotv(grip,Z)));
  const from = rotv(F,across), to = rotv(align(H,fore,v),across);
  const roll = Math.atan2(dot(v,cross(from,to)),dot(from,to));
  const e = add(shoulder,scale(u,len(upper))), w = add(e,scale(v,len(fore)));
  M[j] = pin(mul(rotAbout(u,.43*roll,O),A),J[j],shoulder);
  M[j+1] = pin(mul(rotAbout(v,.80*roll,O),F),J[j+1],e);
  M[h] = pin(H,J[h],w);
  const delta = sub(w,wrist);
  for (let i=h+1;i<=h+20;i++) {
    M[i][3]+=delta[0]; M[i][7]+=delta[1]; M[i][11]+=delta[2];
  }
}

// Draw the free hand out beside the hip, then in an arc past the
// shoulder. Work from measured shoulders rather than a fixed model size.
function carry(p,rig,u,tilt) {
  if (!(u>0 && u<1)) return;
  const {reach,lift,sweep,press,open,back,fold,turn,bank}=handoff(u);
  const chest=scale(add(p.at(15),p.at(42)),.5);
  const out=Math.sin(Math.PI*lift);
  const axis=rotAbout(X,tilt,O);
  const travel=(x,y,z)=>rotv(axis,[x,y,z]);
  for (const side of ['R','L']){
    const h=arm(p,side,rig.d.grips[side]),left=side==='L';
    const w=left?reach*(1-back):fold;
    const target=left
      ? [.31+.01*lift-.366*sweep+.103*open+.156*out,
         -.196+.16*lift-.104*press+.037*open-.13*out,
         -.122+.382*lift+.066*sweep-.09*open]
      : [-.078,-.2,.173];
    const anchor=left?[0,.028,.014]:O;
    const from=app(h.grip,anchor);
    const desired=add(chest,scale(travel(...target),h.span/.475));
    const point=add(from,scale(sub(desired,from),w));
    const want=left
      ? frame(travel(-.44-.5*sweep,.38-.55*lift,.65-.45*sweep),travel(-.28,-1,.12))
      : frame(travel(.27,.34,.86),travel(1,.15,0));
    h.reach(point,anchor,mixFrame(rigid(h.grip),want,w),1.38,travel(left?.71:-.88,-.75,-1.34));
  }
  p.turn(0,64,mul(rotAbout(Y,turn,hip(p)),rotAbout(travel(0,0,1),bank,hip(p))));
}

export function swimPose(rig, name, phase, pitch) {
  const lure=typeof pitch==='object'&&pitch;
  if(lure)pitch=lure.tilt;
  const t = phase * tau, wave = Math.sin(t), breathe = Math.cos(t);
  const tread = name === 'swim_idle', back = name === 'swim_float';
  const crawl = name === 'swim' || name === 'swim_sprint';
  const hover = name === 'swim_hover', glide = name === 'swim_glide';
  const breast = name === 'swim_under';
  const base = tread || back ? T.swim_idle : crawl ? T.swim : T.swim_under;
  const p = sample(rig,base,tread || back || crawl || breast ? phase : 0);
  const centre = hip(p);
  let bob = 0;
  if (tread) {
    // Opposed shoulder and hip turns as the hands sweep past the hips.
    p.turn(13,64,rotAbout(Y,.12 * wave,p.at(13)));
    p.turn(38,40,rotAbout(Y,-.09 * wave,p.at(38)));
    bob = .024 * Math.sin(t*2);
  } else if (back) {
    // Supine rest: broad, relaxed arms, knees slightly flexed, palms sculling.
    for (const s of [1,-1]) {
      const j = s > 0 ? 15 : 42, k = s > 0 ? 1 : 6;
      point(p,j,j+22,[s*.87,-.56 + .12 * wave,-.1]);
      point(p,j+1,j+22,[s*.72,-.66,.19*breathe]);
      point(p,k,k+4,[s*.14,-1,.12+.05*s*wave]);
      point(p,k+1,k+4,[s*.04,-1,-.08-.05*s*wave]);
    }
    p.turn(38,40,rotAbout(X,.23,p.at(38)));
    p.turn(0,64,rotAbout(X,-1.44+.03*wave,centre));
    p.turn(0,64,rotAbout(Z,.045*breathe,centre));
    bob = .025*wave;
  } else if (crawl) {
    // Roll into the recovery and turn the head to breathe to one side.
    const fast = name === 'swim_sprint', breath = Math.max(0, Math.cos(t-.42)) ** 2;
    p.turn(13,64,rotAbout(Z,.115*breathe,p.at(13)));
    p.turn(38,40,rotAbout(Z,(fast?.54:.82)*breath,p.at(38)));
    p.turn(38,40,rotAbout(X,-.13*breath,p.at(38)));
    for(const k of [1,6]) p.turn(k,k+4,rotAbout(X,(k===1?1:-1)*(fast?.16:.07)*Math.sin(3*t),p.at(k)));
    bob = .024*Math.sin(t*2) + .025*breath;
  } else {
    // Prone rig points along +Z. Keep the hands together for the descent,
    // open them for a braking hover and sweep back to break the surface.
    if (!breast) for (const s of [1,-1]) {
      const j = s > 0 ? 15 : 42, k = s > 0 ? 1 : 6;
      const kick = s*Math.sin(t), rise = name === 'swim_rise';
      const reach = hover ? .3+.26*wave : rise ? .64+.52*wave : .98;
      const wide = hover ? .86 : rise ? .42+.3*breathe : glide ? .18 : .095;
      point(p,j,j+22,[s*wide,hover?-.33:-.07,reach]);
      point(p,j+1,j+22,[s*(hover?.22:-.08),hover?-.76+.16*breathe:-.08,1]);
      const amp = glide ? .055 : hover ? .18 : .32;
      point(p,k,k+4,[s*(hover?.24:.08),amp*kick-(hover?.54:0),-1]);
      point(p,k+1,k+4,[s*.1,amp*(kick-.48*s*breathe)+(hover?.51:.06),-1]);
    }
    const angle = pitch ?? (name==='swim_dive' ? .94 : name==='swim_rise' ? -.94 : 0);
    p.turn(0,64,rotAbout(X,hover?-.49+.04*wave:angle,centre));
    p.turn(0,64,rotAbout(Z,(glide?.025:.09)*wave,centre));
    bob = .022*wave;
  }
  if(lure && !tread && !back && !crawl){
    // Both hands move through the recovery; one braces against a pull,
    // the other sweeps in to reform the glowing game dart.
    const {reload=0,kick=0,tug=0}=lure, dip=Math.sin(Math.PI*reload);
    const z=pitch+.21*dip-.14*kick;
    const reach=(side,lift,forward)=>[side,lift*Math.cos(z)-forward*Math.sin(z),lift*Math.sin(z)+forward*Math.cos(z)];
    point(p,42,64,reach(-.24,-.43-.42*kick-.28*dip+.14*tug,.89));
    point(p,43,64,reach(.17,.16+.21*kick+.08*dip,1));
    point(p,15,37,reach(.36+.38*(1-dip),-.59+.07*wave,.62+.24*dip));
    point(p,16,37,reach(-.39-.74*dip,.1+.18*dip,.81+.17*tug));
    carry(p,rig,reload,pitch);
    p.turn(38,40,rotAbout(X,-.09+.1*kick+.153*dip,p.at(38)));
  }
  swimArm(p,15,rig.d.grips.L);
  swimArm(p,42,rig.d.grips.R);
  for(const m of p.M) m[7] += bob;
  return p;
}

// GPU crossfades average skin matrices. That shrinks even a perfectly
// rigid elbow halfway between a back float and a front crawl. For the
// short swim-to-swim fade rotate each link relative to its parent, then
// attach the fingers and toes to their new hand / foot in one piece.
const links = [[1,0],[2,1],[3,2],[6,0],[7,6],[8,7],[11,0],[12,11],[13,12],
  [14,13],[15,14],[16,15],[17,16],[38,13],[39,38],[41,13],[42,41],[43,42],[44,43]];
export function blendSwim(a,b,w) {
  const { J } = a, A = a.M, B = b.M, M = Array(65);
  const centre = scale(add(J[1],J[6]),.5);
  M[0] = pin(mixFrame(rigid(A[0]),rigid(B[0]),w), centre,
    add(scale(app(A[0],centre),1-w),scale(app(B[0],centre),w)));
  for (const [j,parent] of links) {
    const ra = rigid(mul(inv(A[parent]),A[j])), rb = rigid(mul(inv(B[parent]),B[j]));
    M[j] = pin(mul(M[parent],mixFrame(ra,rb,w)),J[j],app(M[parent],J[j]));
  }
  for (const [j,end] of [[3,5],[8,10],[17,37],[39,40],[44,64]]) {
    const shift=mul(M[j],inv(A[j]));
    for (let i=j+1;i<=end;i++) M[i]=mul(shift,A[i]);
  }
  for (let j=0;j<65;j++) A[j]=M[j];
  return a;
}

// Both the loaner suit and normal avatar need the same moving grip and footwork.
export function boardingPose(rig, pitch, phase) {
  const { u, stride, step } = pitch;
  const p = railPose(rig,pitch);
  if (u < .183) blendSwim(p,swimPose(rig,'swim_idle',phase,0),1-ramp(u,.12,.183));
  if (u > .836) {
    const walk = sample(rig,T.walk,(.25+stride*step/1.43)%1);
    blendSwim(p,walk,ramp(u,.836,.89));
  }
  return p;
}

export function swimRow(rows, model, name, phase, pitch, previous, prevPhase, weight, hands) {
  if (!rows || !model || rows.count >= 96 || !(phase >= 0)) return phase;
  const rig = poseRig(model);
  if (!model.len?.[T.swim_idle] || !model.len[T.swim] || !model.len[T.swim_under]) return phase;
  if (!rig) return phase;
  if (pitch?.boarding && model.len[T.walk]) return writeCabin(rows,boardingPose(rig,pitch,phase));
  const p = swimPose(rig,name,phase,pitch);
  if (weight > .003 && previous?.startsWith('swim') && prevPhase >= 0) {
    blendSwim(p,swimPose(rig,previous,prevPhase,pitch),weight);
  }
  if (hands && model.grips) {
    hands.L=app(mul(p.M[17],model.grips.L),[0,.028,.014]);
    hands.R=app(mul(p.M[44],model.grips.R),O);
  }
  return writeCabin(rows,p);
}
