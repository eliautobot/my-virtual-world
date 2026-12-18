// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Live 65-bone poses. Use the same measured joints and per-instance texture
// rows as hand interactions, so clothing, faces, depth and shadows move together.
import { poseRig, sample, writeCabin } from './cabin-pose.js';
import { handoff, scull } from './tide-handoff.js';
import { arm, frame, pin, mixFrame } from '../../../shared/gesture-motion.js';
import { aim, rotAbout, add, sub, scale, len, nrm, dot, cross, inv, mul, rotv, app } from '../../../shared/motion-math.js';
import { T } from './charClips.js';
import { railPose } from './rail-pose.js';
import { meleeStroke, bareFingers, meleeFrame } from './swim-melee.js';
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
function swimArm(p, j, grip, stroke, braced=false) {
  const { J, M } = p, h = j+2, shoulder = p.at(j), elbow = p.at(j+1), wrist = p.at(h);
  const upper = sub(J[j+1],J[j]), fore = sub(J[h],J[j+1]);
  const u = nrm(stroke?.upper ?? sub(elbow,shoulder)), v = nrm(stroke?.fore ?? sub(wrist,elbow));
  if(braced){
    // With a fixed two-handed grip, work backwards from the wrist.
    // Halving a signed roll through +/-pi would reverse one sleeve.
    const wristFrame=align(rigid(M[h]),fore,v);
    const axis=mul(aim(v,u,O),wristFrame);
    const e=add(shoulder,scale(u,len(upper))),w=add(e,scale(v,len(fore)));
    const sign=j===15?1:-1;
    M[j]=pin(mul(rotAbout(u,.64*sign,O),align(axis,upper,u)),J[j],shoulder);
    M[j+1]=pin(mul(rotAbout(v,.23*sign,O),wristFrame),J[j+1],e);
    p.turn(h,h+20,pin(rotAbout(X,0,O),wrist,w));
    return;
  }
  const side = j === 15 ? X : [-1,0,0];
  const lateral = mul(rigid(M[j-1]),aim(upper,side,O));
  const A = align(lateral,upper,u);
  const F = align(A,fore,v), hand = M[h];
  // Reorient the streamline palm with the new forearm and feather
  // about its length, carrying the whole finger chain along only once.
  let H = rigid(hand);
  if (stroke) {
    H = mul(rotAbout(v,stroke.feather,O),align(H,fore,v));
    H = mul(rotAbout(X,stroke.flex,O),H);
    // Preserve an authored grip through a partial release. Even a tiny
    // amount of sculling must not snap the palm onto the forearm axis.
    if(stroke.release<1)H=mixFrame(rigid(hand),H,stroke.release);
  }
  // Resolve pronation once in the arm's plane. Share it across the
  // shoulder, forearm and wrist instead of winding one joint backwards.
  const across = nrm(cross(fore,rotv(grip,Z)));
  const from = rotv(F,across), to = rotv(align(H,fore,v),across);
  const roll = Math.atan2(dot(v,cross(from,to)),dot(from,to));
  const e = add(shoulder,scale(u,len(upper))), w = add(e,scale(v,len(fore)));
  M[j] = pin(mul(rotAbout(u,.43*roll,O),A),J[j],shoulder);
  M[j+1] = pin(mul(rotAbout(v,.80*roll,O),F),J[j+1],e);
  M[h] = pin(H,J[h],w);
  if (stroke) return p.turn(h+1,h+20,mul(M[h],inv(hand)));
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

function sweepArm(p,j,grip,base,paddle,axis) {
  if (!paddle) return swimArm(p,j,grip,base);
  const {weight:w}=paddle;
  const mix=(a,b)=>add(scale(nrm(a),1-w),scale(nrm(axis ? rotv(axis,b):b),w));
  swimArm(p,j,grip,{
    upper:mix(base?.upper??sub(p.at(j+1),p.at(j)),paddle.upper),
    fore:mix(base?.fore??sub(p.at(j+2),p.at(j+1)),paddle.fore),
    feather:(base?.feather||0)*(1-w)+paddle.feather*w,
    flex:(base?.flex||0)*(1-w)+paddle.flex*w,release:base ? 1:w
  });
}

function surfaceStroke(p, t, flow, crawl, back) {
  const wave=Math.sin(t), breathe=Math.cos(t);
  // Keep the two splash entries / six kicks on the baked phase. Lead
  // a change of heading with the eyes, shorten the inside recovery and
  // let the hips trail; on the back the shoulders roll the other way.
  const {turn=0,side=0,back:reverse=0,drive=0}=flow;
  const lead=.7*turn+.3*side;
  for (const s of [1,-1]) {
    const j=s>0 ? 15 : 42, k=s>0 ? 1 : 6;
    const reach=crawl ? s*breathe : s*wave;
    // Ease outwards at both ends of the stroke. Turning both arms
    // by the same heading would drive the far elbow into the temple.
    const draw=crawl ? -s*reach*(.12+.22*reverse+.28*Math.max(0,-s*lead)) :
      lead*(.18+.08*reach)+.21*side+s*.19*reverse;
    p.turn(j,j+22,rotAbout(Y,-draw,p.at(j)));
    p.turn(j+1,j+22,rotAbout(X,(crawl ? .09 : .18)*reach-.29*reverse,p.at(j+1)));
    if (crawl) {
      const kick=s*Math.sin(3*t), trail=s*Math.cos(3*t);
      // The thigh stays in the water. Let only the upward beat of a
      // fin brush the surface, instead of kicking from above the waves.
      const amp=.126+.076*drive, a=amp*kick-.158;
      const b=a+.037+amp*.55*(1-trail);
      const width=s*(.075+.09*reverse)+.07*lead;
      point(p,k,k+4,[width,a,-1]);
      point(p,k+1,k+4,[width,b,-1]);
      p.turn(k+2,k+4,rotAbout(X,.11*trail,p.at(k+2)));
    } else {
      p.turn(k+1,k+4,rotAbout(X,.1*reach,p.at(k+1)));
    }
  }
  const spine=p.at(11), bank=(back ? -.14 : .125)*lead+.045*wave;
  p.turn(11,64,mul(rotAbout(Z,bank,spine),rotAbout(Y,-.14*lead,spine)));
  p.turn(38,40,rotAbout(Y,-.28*turn-.09*side,p.at(38)));
}

// Work in the prone frame (+Z leads, +X is the left shoulder). Bank in
// that frame, THEN pitch: a diver looking straight down still rolls about
// the spine, not around the horizon. The camera tracks the hip / tilt and
// doesn't inherit any of the alternating shoulder or leg motion.
function finStroke(p, rig, name, t, flow) {
  const {turn=0,side=0,drive=0,lift=0,back=0}=flow;
  const hover=name==='swim_hover', glide=name==='swim_glide', frog=name==='swim_under';
  const rise=name==='swim_rise', dive=name==='swim_dive';
  const wave=Math.sin(t), breathe=Math.cos(t), centre=hip(p);
  const angle=hover ? -.49+.028*wave : flow.tilt ?? (dive ? .94 : rise ? -.94 : 0);
  const steer=.68*turn+.32*side, crab=Math.abs(side);
  const brace=Math.max(crab*.7,back,Math.abs(turn)*.45);
  const power=glide ? .17 : .61+.33*drive+.08*Math.abs(lift);
  const bank=.24*turn+.13*side+(glide ? .023 : hover ? .047 : .078)*wave;

  for (const s of [1,-1]) {
    const j=s>0 ? 15 : 42, k=s>0 ? 1 : 6;
    // The outside arm leads the reach. Phase the two catches slightly
    // apart even when both hands follow a breaststroke sweep.
    const beat=t+s*(.13+.27*steer);
    const sweep=Math.sin(beat), returnStroke=Math.cos(beat), press=.5-.5*returnStroke;
    let wide, drop, reach, draw, depth, feather;
    if (frog) {
      const open=(.5-.5*Math.cos(beat+1.02))**2, fold=(.5-.5*Math.cos(beat-.3))**2;
      wide=.22+.77*open;
      drop=.08+.57*press;
      reach=1-1.19*(.5-.5*Math.cos(beat+.45))**2;
      draw=-.14+.56*open-.49*fold;
      depth=.06+(.58+.34*drive)*press;
      feather=.59*sweep;
    } else if (hover) {
      // Quiet figure eights: wrists feather at each reversal while the
      // opposite knee opens to hold depth.
      wide=.82-.16*s*sweep;
      drop=.39+.095*s*returnStroke;
      reach=.31+.29*s*sweep;
      draw=-.08+.43*s*returnStroke;
      depth=.59-.17*s*sweep;
      feather=-.51*s*sweep;
    } else {
      // Alternate long draws up to the surface, narrow and tuck the
      // arms on descent. Coasting has only a residual wrist movement.
      const catchArm=.5+.5*s*sweep;
      const pull=catchArm*catchArm*(rise ? .87+.13*lift : glide ? .035 : dive ? .18+.05*lift : .36);
      wide=(dive ? .21 : .245)+.49*pull;
      drop=.075+.55*pull;
      reach=1-.94*pull;
      draw=-.21-.22*pull;
      depth=.09+.51*pull;
      feather=.11*s*returnStroke-.32*pull;
    }
    // A lateral draw catches water on the leading side. Reversing cups
    // both hands ahead of the chest instead of reaching into the glide.
    wide+=.36*brace-.21*s*side;
    reach+=.19*s*steer-(frog || hover ? .15 : .33)*brace;
    draw+=.22*brace*sweep-.24*s*side+.18*back;
    drop+=.24*back;
    depth+=back*(.34-depth-.51*press);
    feather+=.32*s*side+.38*back*sweep;
    sweepArm(p,j,s>0 ? rig.d.grips.L : rig.d.grips.R,{
      upper:[s*wide,-drop,reach],fore:[s*draw,-depth,1-.47*back*press],feather:s*feather,
      flex:.13*s*sweep-.52*back
    },scull(side,t/tau,s));

    // Hip leads, heel trails, ankle unloads last. Bend only toward the
    // back of the thigh; offsetting two sine waves alone inverts the
    // knee for half a cycle. The frog kick follows (not mirrors) the pull.
    let thigh, bend, spread, flick;
    if (frog) {
      const tuck=(.5-.5*Math.cos(t-.35))**5, snap=(.5-.5*Math.cos(t-1.17))**5;
      thigh=-(.48+.22*drive)*tuck;
      bend=.055+(1.22+.35*drive)*tuck;
      spread=.06+.54*snap;
      flick=.25*tuck-.21*snap;
    } else if (hover) {
      thigh=-.5+.18*s*wave;
      bend=.88-.19*s*breathe;
      spread=.27+.13*s*breathe;
      flick=.13*s*wave;
    } else {
      thigh=power*(.28*s*wave-.087);
      bend=.045+power*.19*(1-s*breathe);
      spread=.062+.04*power;
      flick=.16*power*s*breathe;
    }
    const lateral=.076*side+.058*turn;
    spread+=.13*back+.06*crab;
    thigh-=.18*back;
    bend+=.22*back;
    point(p,k,k+4,[s*spread+lateral,Math.sin(thigh),-Math.cos(thigh)]);
    point(p,k+1,k+4,[s*spread+lateral,Math.sin(thigh+bend),-Math.cos(thigh+bend)]);
    p.turn(k+2,k+4,rotAbout(X,flick,p.at(k+2)));
  }

  const chest=p.at(11);
  p.turn(11,64,mul(rotAbout(Y,-.095*steer,chest),rotAbout(Z,.061*breathe,chest)));
  const neck=p.at(38);
  p.turn(38,40,mul(rotAbout(Y,-.24*turn-.1*side,neck),
    mul(rotAbout(X,-.35-.085*lift+.025*breathe,neck),rotAbout(Z,-.64*bank,neck))));
  const body=mul(rotAbout(X,angle,centre),rotAbout(Z,bank,centre));
  body[7]+=(glide ? .009 : .018)*wave;
  p.turn(0,64,body);
  return p;
}

// Both wrists share a line of action. Solve the rear hand first, then
// slide the supporting hand along that axis as the elbows close. Work
// in the swimmer's prone frame before pitching into a dive.
function bracePose(rig,t,r){
  const p=sample(rig,T.swim_under,0);
  const {reach,haul,roll,pitch,rush,side,lead,lift,sight=0}=r;
  const centre=hip(p),flick=Math.sin(t),brace=.29+.37*haul+.17*r.power;
  for(const s of [1,-1]){
    const k=s>0?1:6;
    // Scissor the fins across a lateral run; tuck the knees to pull
    // back and extend on the next snatch rather than swimming at rest.
    if(sight){
      // Feather the fins below the sight line instead of kicking a
      // flipper up through the over-shoulder camera each half-cycle.
      point(p,k,k+4,[s*.10,-.46+.09*s*flick,-1]);
      point(p,k+1,k+4,[s*.09,-.135+.09*s*flick+.05*s*Math.cos(t),-1]);
      p.turn(k+2,k+4,rotAbout(X,-.08*s*flick,p.at(k+2)));
      continue;
    }
    const beat=s*flick,fold=brace*(.76+.39*beat);
    point(p,k,k+4,[s*(.16+.17*haul)-.18*side,.28*beat-fold,-1]);
    point(p,k+1,k+4,[s*.19-.24*side,.48*beat+fold+.2*s*Math.cos(t),-1]);
    p.turn(k+2,k+4,rotAbout(X,-.23*beat+.13*fold,p.at(k+2)));
  }
  p.turn(0,64,rotAbout(Y,-.115*side,centre));
  p.turn(0,64,rotAbout(Z,roll+.056*flick,centre));
  const spine=p.at(11);
  p.turn(11,64,rotAbout(Y,.18*side+.47*lead-.18*haul,spine));
  p.turn(11,64,rotAbout(X,.27*haul-.11*rush-.095*lift,spine));
  p.turn(13,64,rotAbout(Z,roll-.105*haul,p.at(13)));
  p.turn(38,40,rotAbout(X,-.1-.32*haul+.085*rush,p.at(38)));
  p.turn(38,40,rotAbout(Y,.45*lead-.07*side+.15*haul,p.at(38)));
  p.turn(0,64,rotAbout(X,r.tilt,centre));

  const axis=rotAbout(X,pitch,O);
  const travel=(x,y,z)=>rotv(axis,[x,y,z]);
  const R=arm(p,'R',rig.d.grips.R),L=arm(p,'L',rig.d.grips.L);
  const chest=scale(add(R.S,L.S),.5);
  const target=add(chest,scale(travel(-.116+.052*side+.063*lead-.202*sight,
    -.61+.177*reach+.028*lift+.27*sight,.173+.303*reach),R.span));
  const forward=rotv(rotAbout(Y,lead,O),travel(0,0,1));
  let end=add(centre,scale(forward,Math.max(2.2,r.range)));
  if(sight)end=add(end,travel(-.56,.26,0));
  const palm=frame(travel(-.73,.34,.67),travel(.03,.98,-.12));
  const local=[0,.028,.014],wrist=rotv(palm,sub(L.wrist,local));
  // On a hard turn even the inner end of the foregrip can leave a
  // short arm's reach. Tuck the rear elbow before posing either hand.
  const inner=add(add(target,wrist),scale(nrm(sub(end,target)),.204+.012*rush-.037*haul));
  const offset=sub(inner,L.S),excess=Math.max(0,len(offset)-L.span+.018);
  const tucked=sub(target,scale(nrm(offset),excess));
  R.reach(tucked,O,frame(travel(.42,.2,.88),travel(.96,.16,-.23)),1.22,travel(-1,-.81,-1.24));
  const grip=app(mul(p.M[44],rig.d.grips.R),O);
  const aimAxis=nrm(sub(end,grip));
  // Intersect the forward axis with the wrist's reachable sphere. This
  // handles short arms without pulling a shoulder out of the suit.
  const from=sub(add(grip,wrist),L.S);
  const along=dot(from,aimAxis);
  const maxReach=Math.sqrt(Math.max(0,along*along+(L.span-.012)**2-dot(from,from)))-along;
  const slide=Math.min(.296-.112*haul+.024*rush,Math.max(.1,maxReach));
  L.reach(add(grip,scale(aimAxis,slide)),local,palm,1.36,travel(.8,-1.02,-.82));
  swimArm(p,15,rig.d.grips.L,null,true);
  swimArm(p,42,rig.d.grips.R,null,true);
  return p;
}

// A shoulder socket in the same chest frame used to skin the cylinders.
// Keep the length of the rail outboard of the wing, along the spine.
export function rackPoints(p,out={}) {
  const h=hip(p),spine=sub(p.at(38),h),basis=frame(spine,rotv(p.M[13],Z));
  const root=add(h,scale(spine,.88));
  out.B=add(root,rotv(basis,[-.209,0,-.209]));
  out.T=sub(out.B,nrm(spine));
  out.F=sub(out.B,rotv(basis,X));
  return out;
}

function liftTool(p,rig,rack) {
  const {B,T,F}=rackPoints(p);
  const forward=sub(B,T),out=sub(F,B),up=cross(forward,scale(out,-1));
  const r=arm(p,'R',rig.d.grips.R);
  // High elbow on the catch, carry the handle around (not through)
  // the cylinder, roll the wrist over as the nose comes forward.
  const {swing:k,lift}=rack;
  const target=add(add(scale(B,1-k),scale(app(r.grip,O),k)),
    add(scale(out,.36*lift),scale(up,.09*lift)));
  const hooked=frame(add(scale(out,-.82),scale(up,.42)),forward);
  const palm=mixFrame(hooked,rigid(r.grip),k);
  const pole=add(scale(out,.92),add(scale(forward,-.81),scale(up,-.36-.35*k)));
  r.reach(target,O,palm,1.31,pole);
  swimArm(p,42,rig.d.grips.R,null,true);
}

// Blend into the reach from the actual moving stroke, not a neutral T.
// At release the same path runs in reverse, even while changing direction.
export function swimPose(rig,name,phase,pitch) {
  const rack=pitch?.rack;
  if (pitch?.melee && !rack?.draw) {
    const flow=pitch.fins ?? (pitch.drive!=null ? pitch : pitch.tilt);
    const p=strokePose(rig,name,phase,flow);
    const w=ramp(pitch.melee.ready??1,0,1);
    if(!w)return p;
    const free=w<1 ? {M:p.M.slice()} : null;
    if(name==='swim_float')blendSwim(p,strokePose(rig,'swim_idle',phase,flow),1);
    meleeStroke(p,rig,name,phase,pitch);
    swimArm(p,15,rig.d.grips.L,null,true);
    swimArm(p,42,rig.d.grips.R,null,true);
    if(free){
      blendSwim(p,free,1-w);
      // The free stroke can have a cupped wrist. Straighten it before
      // the fist closes or the knife comes up, even on the first jab.
      if(pitch.melee.action!=='grab'){
        const lock=ramp(pitch.melee.ready,0,.34);
        for(const h of [17,44]){
          const palm=mul(p.M[h],h===17?rig.d.grips.L:rig.d.grips.R);
          const wrist=p.at(h), turn=aim(rotv(palm,Y),sub(wrist,p.at(h-1)),O);
          p.turn(h,h+20,pin(mixFrame(rotAbout(X,0,O),turn,lock),wrist,wrist));
        }
      }
    }
    p.melee.L*=w; p.melee.R*=w;
    p.melee.open=1-w;
    p.melee.catch=pitch.melee.action==='grab';
    return p;
  }
  if (!rack || !pitch.fins || !name.startsWith('swim')) return strokePose(rig,name,phase,pitch);
  if (!rack.draw) return strokePose(rig,name,phase,pitch.fins);
  const p=strokePose(rig,'swim_kick',phase,pitch);
  if (rack.draw<.96) {
    const k=rack.swing;
    const free=strokePose(rig,name,phase,pitch.fins);
    if (k<1) {
      // The left hand stays free and balances the reach.
      blendSwim(p,free,1-k);
      liftTool(p,rig,rack);
      if(rack.reach<1)blendSwim(p,free,1-rack.reach);
    }
  }
  return p;
}

function strokePose(rig, name, phase, pitch) {
  // A tilt-only object predates locomotion controls and selects the
  // existing interaction pose. Numeric pitch and boarding stay unchanged.
  const controls = typeof pitch==='object' && pitch;
  const flow = controls && !pitch.boarding && (pitch.drive!=null || pitch.turn!=null ||
    pitch.side!=null || pitch.lift!=null || pitch.back!=null) ? controls : null;
  const lure = flow ? null : controls;
  if (controls) pitch = controls.tilt;
  const t = phase * tau;
  const tow=lure?.tow;
  // Raise both hands together for a steady sight picture. Keep a small
  // kick, but don't play the strain and snatching of a hooked animal.
  const hold=tow || (lure?.sight>0 ? {sight:1,weight:lure.sight,reach:.55,haul:0,roll:0,
    pitch,tilt:pitch,rush:0,side:0,lead:0,lift:0,power:0,range:lure.sightRange||8} : null);
  if(hold?.weight>=1)return bracePose(rig,t,hold);
  const tread = name === 'swim_idle', back = name === 'swim_float';
  const crawl = name === 'swim' || name === 'swim_sprint';
  const hover = name === 'swim_hover', glide = name === 'swim_glide';
  const breast = name === 'swim_under';
  const base = tread || back ? T.swim_idle : crawl ? T.swim : T.swim_under;
  if (flow && !tread && !back && !crawl) return finStroke(sample(rig,base,0),rig,name,t,flow);
  const wave = Math.sin(t), breathe = Math.cos(t);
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
    if (!flow) for(const k of [1,6]) p.turn(k,k+4,rotAbout(X,(k===1?1:-1)*(fast?.16:.07)*Math.sin(3*t),p.at(k)));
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
  if (flow) surfaceStroke(p,t,flow,crawl,back);
  const surface=crawl && flow;
  const side=surface ? flow.side : lure?.fins?.side;
  const paddle=scull(side||0,phase);
  if (paddle && lure) {
    // Keep the rail clear of the left wrist even at full extension.
    paddle.upper[0]+=.21;
    paddle.fore[0]+=.12;
    paddle.weight*=lure.paddle??1;
  }
  sweepArm(p,15,rig.d.grips.L,null,paddle?.weight ? paddle:null,lure && rotAbout(X,pitch,O));
  sweepArm(p,42,rig.d.grips.R,null,surface && scull(side||0,phase,-1));
  for(const m of p.M) m[7] += bob;
  if(hold?.weight>0){
    const w=hold.weight;
    blendSwim(p,bracePose(rig,t,hold),w*w*(3-2*w));
  }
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

// Settle into the same clocked stance the renderer will draw next.
// Rotate each link about its own joint. Preserve authored offsets in
// the parent's frame and keep the digits attached during the release.
export const DOCK_STAND = .96;
function settleDock(p, stance, u, fit) {
  const upper=ramp(u,.701,.926), lower=ramp(u,.884,DOCK_STAND);
  const {J,M:A}=p, B=stance.M, M=Array(65);
  const mix=(a,b,k)=>add(a,scale(sub(b,a),k));
  function joint(a,b,pivot,w) {
    return pin(mixFrame(rigid(a),rigid(b),w),pivot,mix(app(a,pivot),app(b,pivot),w));
  }
  M[0]=joint(A[0],B[0],scale(add(J[1],J[6]),.5),lower);
  for(const [j,parent] of links) {
    const w=j<11 ? lower : upper;
    const a=mul(inv(A[parent]),A[j]), b=mul(inv(B[parent]),B[j]);
    M[j]=mul(M[parent],joint(a,b,J[j],w));
  }
  for(const [j,end] of [[3,5],[8,10],[17,37],[39,40],[44,64]]) {
    const w=j<11 ? lower : upper;
    const a=inv(A[j]),b=inv(B[j]);
    for(let i=j+1;i<=end;i++) {
      const from=mul(a,A[i]), to=mul(b,B[i]);
      M[i]=mul(M[j],joint(from,to,J[j],w));
    }
  }
  for(let i=0;i<65;i++) A[i]=lower===1 ? B[i] : M[i];
  // A live row suppresses the shader's normal shoulder calibration.
  // Restore that correction after the last grip, not on the next frame.
  if(fit) for(const j of [14,41]) {
    const shift=scale(rotv(A[13],[j===14 ? fit[0] : -fit[0],fit[1],fit[2]]),upper);
    for(let i=j;i<=j+23;i++) {
      A[i][3]+=shift[0]; A[i][7]+=shift[1]; A[i][11]+=shift[2];
    }
  }
  return p;
}

// Both the loaner suit and normal avatar need the same moving grip and footwork.
export function boardingPose(rig, pitch, phase) {
  const { u, stride, step } = pitch;
  const idle = pitch.standing;
  const stance = pitch.dock && u > .675 && idle && rig.d.len[idle.clip] && idle.phase >= 0
    ? sample(rig,idle.clip,idle.phase%1) : null;
  const p = railPose(rig,pitch,stance);
  if (pitch.dock) {
    if (u < .21) blendSwim(p,swimPose(rig,'swim_idle',phase,0),1-ramp(u,0,.21));
    return stance && u>.701 ? settleDock(p,stance,u,idle.fit) : p;
  }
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
  if (p.melee)bareFingers(p,rig);
  if (hands) hands.lumbar=p.M[11];
  if (hands && !hands.waistOnly && model.grips) {
    if(pitch?.rack)rackPoints(p,hands);
    const L=mul(p.M[17],model.grips.L), R=mul(p.M[44],model.grips.R);
    if(p.melee){
      hands.mountL=meleeFrame(L,true,p.melee.catch);
      hands.mountR=meleeFrame(R,false,p.melee.catch);
      // Same 'Guard' mount as DiveSuits, after the final stroke blend.
      if(p.melee.guard)hands.mountGuard={...hands.mountL,base:scale(add(p.at(16),p.at(17)),.5)};
    }
    hands.L=app(L,[0,.028,.014]);
    hands.R=app(R,O);
  }
  return writeCabin(rows,p);
}
