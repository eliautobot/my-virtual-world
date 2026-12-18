// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Overlay on a live stroke. The travelling frame has +X to the swimmer's
// left, +Z down the line of attack, even during a near-vertical dive.
import { arm, frame, mixFrame, pin } from '../../../shared/gesture-motion.js';
import { add, sub, scale, mul, app, rotv, rotAbout, aim, inv, len } from '../../../shared/motion-math.js';
import { scull } from './tide-handoff.js';
import { ramp } from '../player/rail-climb.js';
import { sample } from './cabin-pose.js';
import { T } from './charClips.js';

const O=[0,0,0], X=[1,0,0], Y=[0,1,0], Z=[0,0,1];
const midway=(a,b)=>scale(add(a,b),.5);
const mix=(a,b,t)=>add(a,scale(sub(b,a),t));
// Seat the handle inside the curled fingers, the catch a little deeper.
const handle=[0,.014,.021], catchPoint=[0,.016,.034];

export function meleeFrame(palm,left,grab) {
  const base=app(palm,!left&&grab ? catchPoint:handle);
  // Preserve the wrist-to-middle-knuckle axis even under nonuniform build.
  // +Z along the forearm, +Y out the thumb side (blade or fish nose).
  const axes=frame(rotv(palm,Y),rotv(palm,left?[-1,0,0]:X));
  return {base, thumb:rotv(axes,Z), forward:rotv(axes,Y)};
}

// Sample the struggle clock, not the swim cycle. A pinned diver may
// have stopped finning; both the mask and the suit still feel the pull.
const relaxed={bite:0,wrap:0,bump:0,side:1,tug:0,twist:0,haul:0,breath:0,
  recoil:0,shock:0,kick:0,flutter:0,effort:0};
export function defenseMotion(defense) {
  if(!defense)return relaxed;
  const {mode,weight,age=0,escape=0,phase=0,kind}=defense;
  if(mode==='bump')return {...relaxed,bump:weight*(1-ramp(phase,.24,1)),side:kind==='tail'?-1:1};
  const bite=mode==='bite',w=ramp(weight,0,1);
  // The sleeve is already up on the rush. Absorb contact in the hands
  // first, then the chest. Start the resistance *after* the first give.
  const pulse=(a,b,c)=>ramp(age,a,b)*(1-ramp(age,b,c));
  const shock=pulse(0,.09,.32),recoil=pulse(.035,.155,.43);
  const strain=ramp(age,.08,.36)*(.85+.15*escape);
  const pull=age*(bite?6.1:5.3)+.51*Math.sin(3.6*age);
  const flutter=age*11.7+.71*Math.sin(4.4*age)-2.1;
  const effort=ramp(age,.03,.21)*(.8+.2*Math.cos(pull-.7));
  return {
    bite:bite?w:0,wrap:mode==='wrap'?w:0,bump:0,side:1,shock,recoil,
    tug:strain*Math.sin(pull),twist:strain*Math.sin(pull-.72),
    haul:strain*Math.cos(pull-.28),breath:Math.sin(3.2*age+.24*Math.sin(5*age)),
    flutter,effort,kick:effort*Math.cos(flutter)
  };
}

// The gameplay hold can end on the hit frame. Keep only its visual
// follow-through, never the jaw socket. Advance once per CloseFX draw
// (also in third person), not once per rig, crossfade or hidden chest.
const releases=new WeakMap();
export function stepDefense(m,dt=0){
  if(!m)return;
  const d=m.defense;
  if(d?.mode==='bite'||d?.mode==='wrap'){
    releases.set(m,{...d,start:d.weight,weapon:m.weapon,action:m.action,u:m.u,elapsed:0});
    return d;
  }
  const tail=releases.get(m);
  if(!tail)return d;
  const duration=tail.mode==='bite'?.26:.33;
  tail.elapsed+=dt;
  if(d || tail.elapsed>=duration || m.weapon!==tail.weapon || m.action==='grab' ||
      m.action==='slash' || m.action==='punch' && m.side==='L'){
    releases.delete(m);
    return d;
  }
  // A dodged rush lowers the guard without playing a phantom impact.
  if((tail.age??0)>=0)tail.age=(tail.age??0)+dt;
  tail.weight=tail.start*(1-tail.elapsed/duration);
  // A new attack after escape must be back on the normal aim ray.
  if(m.action!=='idle' && (m.action!==tail.action || m.u<tail.u))tail.newStrike=true;
  if(tail.newStrike)tail.weight*=1-ramp(m.u,0,.3);
  return tail;
}

export function meleeStroke(p,rig,name,phase,pitch) {
  const {action,side,weapon,u=0,ready=1,fish,twoHand,defense}=pitch.melee;
  const motion=defenseMotion(defense??releases.get(pitch.melee));
  const {bite,wrap,bump,tug,twist,haul,breath,shock,recoil,flutter,effort,kick,side:impact}=motion;
  const held=bite+wrap;
  const punch=action==='punch', slash=action==='slash', grab=action==='grab';
  const stab=action==='stab', backhand=slash && pitch.melee.backhand;
  const knife=weapon==='reefknife'||weapon==='tideknife', heavy=weapon==='tideknife';
  const left=punch && side==='L', sign=left ? 1:-1;
  const beat=(a,b,c,d)=>ramp(u,a,b)*(1-ramp(u,c,d));
  const wind=punch||slash||stab ? beat(0,.16-.035*held,.17-.035*held,.355-.03*held):0;
  const strike=stab ? beat(.13-.035*held,.4,.46,.91) : punch ? beat(.18-.07*held,.4,.423,.81):0;
  const cut=slash ? beat(.15,.397,.43,.79):0;
  const swing=slash ? beat(.19,.598,.61,1):0;
  const recover=slash ? beat(.59,.8,.85,1):0;
  const present=knife ? 1-ramp(ready,.36,1):0;
  const reach=grab ? beat(0,.24,.27,.56):0;
  const hold=grab ? beat(.13,.26,.84,1):0;
  const help=grab && twoHand ? beat(.1,.34,.825,.98):0;
  const struggle=fish ? beat(.24,.34,.76,.86)*Math.sin(39*u):0;
  const wave=Math.sin(phase*2*Math.PI), lift=Math.cos(phase*2*Math.PI);
  const tread=name==='swim_idle'||name==='swim_float';
  const crawl=name==='swim'||name==='swim_sprint';
  const hover=name==='swim_hover';
  const tilt=tread||crawl ? 0 : pitch.tilt??pitch.fins?.tilt??0;
  const travel=rotAbout(X,tilt,O);
  const axis=v=>rotv(travel,v);
  const up=axis(Y), forward=axis(Z);

  // Load the rear shoulder, drive it through the target and let the hips
  // and opposite fin check the turn a beat after the arm starts to fold.
  const drive=strike+cut+reach;
  const follow=punch||slash||stab ? beat(.32,.55,.57,1):0;
  // On the second diagonal the right shoulder begins across the chest.
  // Keep it forward through contact before unwinding with the hips.
  const swingTorque=backhand ? .31*wind+.46*cut-.32*follow :
    sign*(.27*wind-.34*strike-.46*cut-.26*reach-.14*follow);
  // Take a blow through the shoulder, twist against a hold. Don't wrench
  // the trapped sleeve away from the jaws when the right fist comes over.
  const torque=swingTorque*(1-.63*bite-.72*wrap)+bite*(-.18+.11*tug-.12*shock)
    +wrap*(.26*tug+.15*recoil)+.34*bump*impact;
  const hips=midway(p.at(1),p.at(6));
  const roll=.04*wave+(backhand?-sign:sign)*(.11*wind-.16*drive+.12*follow)*(1-bite)
    +bite*(.09*twist+.055*recoil)+wrap*(.17*twist+.045*kick)+.32*bump*impact;
  // Keep the bend at the waist small when swimming up but looking down.
  const lean=hover ? .49+tilt : tread||crawl ? 0 : tilt-(pitch.fins?.tilt??tilt);
  const bend=Math.max(-.32,Math.min(.32,lean*.65));
  const body=mul(rotAbout(forward,roll,hips),
    mul(rotAbout(up,.26*torque,hips),rotAbout(X,lean-bend,hips)));
  const thrust=axis([.018*torque,.012*held*breath,
    (.037*drive-.016*wind-.012*follow)*(1-held)-.09*bump-.059*bite*recoil]);
  body[3]+=thrust[0];body[7]+=thrust[1];body[11]+=thrust[2];
  p.turn(0,64,body);
  for(const s of [1,-1]){
    const k=s>0?1:6;
    const power=(.31*wrap+.18*bite)*effort;
    const scissor=s*power*Math.cos(flutter+s*.17)-.1*held*recoil;
    p.turn(k,k+4,rotAbout(X,sign*s*(.13*drive-.1*follow-.07*wind)+scissor-.19*bump,p.at(k)));
    if(held){
      // Fold the trailing knee and let the ankle unload last. The fins
      // keep working even when the ordinary swim clock has stopped.
      const fold=.5-.5*s*Math.cos(flutter-.86);
      p.turn(k+1,k+4,rotAbout(X,1.38*power*fold+.17*held*recoil,p.at(k+1)));
      p.turn(k+2,k+4,rotAbout(X,.64*power*s*Math.cos(flutter-1.68),p.at(k+2)));
    }
  }
  const spine=p.at(11);
  const brace=wrap*(.17+.13*recoil-.06*haul)-bite*(.11*recoil+.04*haul)-.035*held*breath;
  p.turn(11,64,rotAbout(X,bend+(.09*drive-.06*wind)*(1-bite)+.06*help+brace-.23*bump,spine));
  p.turn(13,64,rotAbout(up,.78*torque+.05*struggle,p.at(13)));
  // Don't breathe sideways through a cut, or bury the mask in the guard.
  const gaze=axis([.1*torque+.18*bite-.07*held*twist,
    -.1-(tread?0:.2)-.18*help-.6*wrap+.21*bump+.09*held*(recoil-breath),1]);
  const turn=aim(rotv(p.M[39],Z),gaze,O);
  const look=mixFrame(rotAbout(X,0,O),turn,.75+.17*drive);
  const neck=p.at(38);
  p.turn(38,40,pin(look,neck,neck));

  const chest=midway(p.at(15),p.at(42));
  const height=tread ? .35 : hover ? .08 : 0;
  const {drive:power=0,side:drift=0,back=0,lift:rise=0}=pitch.fins??pitch;
  const move=ramp(Math.max(power,Math.abs(drift),back,Math.abs(rise)),.04,.76);
  const paddle=(knife||grab) && scull(drift,phase);
  const clear=backhand ? beat(0,.14,.64,.98) : slash||stab ? beat(.08,.32,.64,.98):0;
  const set=slash ? beat(.015,.235,.6,.94):0;
  const closure=p.melee={guard:bite>0 && !!defense,finFlex:held*effort*.19*Math.sin(flutter-1.68)};
  const check=held && (punch||stab) ? beat(.4,.56,.58,.87):0;
  // Follow the actual belt, not the aim ray: prone and treading divers
  // have very different waist positions even with identical camera tilt.
  const waist=wrap && midway(p.at(1),p.at(6));
  const belt=wrap && frame(sub(neck,waist),rotv(p.M[13],Z));
  for(const hand of ['R','L']) {
    const h=arm(p,hand,rig.d.grips[hand]), s=h.sign, active=s===sign;
    const blade=knife&&hand==='R';
    const breathe=.036*s*wave;
    let at=[s*((blade?.58:.49)+breathe),height-.29+.04*s*lift,.655+.052*s+.03*wave];
    let along=[-s*.39,blade ? -.1:.36,1], palm=[-s,-.12,0];
    let curl=blade ? .83 : knife ? .54 : 1.035;
    let anchor=handle;
    // The free hand takes a full stroke, feathering into the rail's
    // lateral paddle. Keep the armed hand on a smaller counter-stroke.
    if(hand==='L' && (knife||grab)) {
      const stroke=move*(grab ? beat(0,.13,.86,1) : 1-clear);
      let goal=[.66+.32*wave,height-.4+.21*lift,.8+.34*lift-.15*back];
      if(paddle){
        const sideReach=add([.41,height,0],scale(add(paddle.upper,paddle.fore),.49));
        goal=mix(goal,sideReach,paddle.weight);
      }
      at=mix(at,goal,stroke);
      const feather=.48*wave+(paddle ? (paddle.feather-.48*wave)*paddle.weight : 0);
      palm=mix(palm,[-.43+feather,-1,.24*wave],stroke);
      along=mix(along,[-.14+.39*wave,-.24+.28*lift,1],stroke);
      curl+=stroke*(.09-curl);
    }
    if(blade) {
      const stroke=move*(1-clear);
      at[0]-=(.14*wave+.08+.08*drift*lift)*stroke;
      at[1]-=.09*lift*stroke;
      at[2]-=.11*lift*stroke;
      palm[1]+=.18*wave*stroke;
    }
    if(grab) {
      if(active) {
        // Right hand over the tail root, fish nose toward the left.
        anchor=mix(handle,catchPoint,hold);
        at=mix(at,[-.115+.023*struggle,height-.465+.025*struggle,.875+.023*Math.sin(28*u)],hold);
        at=mix(at,[-.075,height-.21,1.12],reach);
        along=mix(along,[.12,.07+.13*struggle,1],hold);
        palm=mix(palm,[.12,-1,.08],hold);
        curl-=.97*beat(0,.14,.22,.31)+.49*beat(.22,.31,.83,.96);
      } else if(help) {
        along=mix(along,[-.25,.14,1],help);
        // Turn through thumb-up, never lerp two opposed palm normals.
        const roll=Math.atan2(-palm[1],-palm[0])*(1-help)-1.42*help;
        const radius=Math.hypot(palm[0],palm[1])*(1-help)+help;
        palm=[-radius*Math.cos(roll),-radius*Math.sin(roll),palm[2]*(1-help)-.1*help];
        curl+=help*(.29-curl);
      }
    } else if(active && punch) {
      at=mix(at,[s*.67,height-.38,.39],wind);
      at=mix(at,[s*.16,height-.19,1.36],strike);
      along=mix(along,[-s*.28,.02,1],strike);
      palm=mix(palm,[-s*.25,-1,0],strike);
      curl+=.11*strike;
    } else if(active && stab) {
      at=mix(at,[-.61,height-.38,.37],wind);
      at=mix(at,[-.26,height-.205,1.38],strike);
      along=mix(along,[.07,-.05,1],strike);
      palm=mix(palm,[.64,-.81,0],beat(0,.27,.52,.91));
      curl+=.08*strike;
    } else if(active && slash) {
      // One continuous diagonal sweep: travel THROUGH contact at .4,
      // then roll the edge away before recovering under the leading hand.
      const sweep=heavy?1.62:1.5;
      if(backhand){
        const load=beat(0,.215,.61,.985);
        // The tip extends past the thumb to the swimmer's left. Lead
        // back across the sight with the grip so the edge meets the aim.
        at[0]+=1.56*load-(sweep+.64)*swing-.16*cut;
        at[1]+=.05*wind-.22*swing;
        at[2]+=.45*wind+.62*cut+.14*swing+.23*recover;
        // Roll the thumb up and left on the load, then unwind the
        // whole forearm as the shoulder opens toward the right.
        const turn=ramp(u,.24,.67);
        along=mix(along,[.45-1.18*turn,-.43,1],set);
        palm=mix(palm,[.9,-.36+.42*turn,0],set);
      }else{
        // Treading starts farther behind the sight than prone swimming.
        at[0]+=-.45*wind+sweep*swing-(tread?.045:.205)*cut;
        at[2]+=-.13*wind+.62*cut+.11*swing+.29*recover;
        along=mix(along,[.84,-.45,.68],cut);
        palm=mix(palm,[1,.47,-.42],set);
        palm[1]-=.51*swing*ramp(u,.4,.6);
        along[0]+=.55*swing;
      }
      at[1]+=.54*wind+.33*cut-.86*swing;
      along[1]-=.42*swing+.32*recover;
    } else {
      at[0]+=s*(.17*drive+.36*swing);
      if(backhand){at[0]+=.3*wind;at[1]-=.33*clear;at[2]-=.16*clear;}
      at[1]+=.08*strike+.075*swing;
      at[2]-=.12*drive+.09*swing;
    }
    if(blade) {
      // Bring the knife up outside the harness, then turn the guard in.
      at[0]-=.29*present; at[1]-=.52*present; at[2]-=.29*present;
      palm[1]+=.45*present;
    }
    let target=add(chest,scale(axis(at),h.span));
    if(help && hand==='L') {
      // Follow the solved socket, including any reach clamp on a short
      // arm. Cup the underside just forward of the right hand.
      const grip=meleeFrame(mul(p.M[44],rig.d.grips.R),false,true);
      const span=.4+((fish?.span??.4)-.4)*beat(.24,.36,.79,.86);
      const under=add(scale(grip.thumb,.29*span),scale(up,-.22*span));
      target=mix(target,add(grip.base,under),help);
    }
    // Solve around the handle, not the hand bone's authored roll. Zero
    // bend aligns the actual middle knuckle (grip +Y) to elbow -> wrist.
    const flex=grab ? (active ? hold : help)*.56 : 0;
    const pole=[s*.9,-1,-.55];
    if(blade && set){
      pole[0]+=backhand?.47*set:0;
      pole[1]+=set*(backhand?1.32:1.12);
    }
    if(bite){
      if(hand==='L'){
        // Offer the middle of the sleeve broadside, fist above the jaw.
        const arc=4*bite*(1-bite);
        const guard=[.12+.061*tug-.042*shock,height+.12+.047*haul-.054*shock,
          .97+.053*twist-.145*shock];
        target=mix(target,add(chest,scale(axis(guard),h.span)),bite);
        target=add(target,scale(axis([.095,.083,.12]),arc*h.span));
        along=mix(along,[-.8,.78,.56],bite);
        palm=mix(palm,[-.55,-.41+.17*twist,-.87],bite);
        pole[0]+=.17*arc+.11*bite*shock;
        pole[2]+=(.82+.12*haul)*bite;
        curl+=(.99+.07*shock+.055*twist-curl)*bite;
      }else{
        // Counter across the mask, below the raised glove.
        const free=1-strike;
        const counter=[.25*strike-.08*check-.06*free*recoil,
          -.15*strike-.075*check+free*(.065*twist+.04*breath),
          -.07*check+free*(.084*haul-.12*recoil)];
        target=add(target,scale(axis(counter),h.span*bite));
        pole[1]+=bite*(.23*wind-.18*check);
      }
    }
    if(bump){
      target=add(target,scale(axis([.35*s,.22,-.48]),h.span*bump));
      if(!blade)curl*=1-.72*bump;
    }
    let direction=frame(axis(along),axis(palm)), elbow=axis(pole);
    if(wrap){
      const pry=hand==='L';
      const position=pry ? [.17+.04*tug,.21+.052*haul-.035*shock,.2+.039*twist]
        : [-.31-.08*wind+(blade ? .19 : .31)*strike-.048*check,
           .14+.085*wind-.025*strike-.044*check+.031*twist*(1-strike),
           .28+(.047*haul+.05*recoil)*(1-strike)-(blade ? .005 : .07)*strike+.034*check];
      target=mix(target,add(waist,rotv(belt,position)),wrap);
      // Sweep over the chest rather than folding through the shoulder.
      const arc=4*wrap*(1-wrap);
      target=add(target,rotv(belt,[0,0,.19*arc]));
      elbow=mix(elbow,rotv(belt,[s,.06+.14*twist,.61+.12*haul]),wrap);
      elbow=add(elbow,[s*arc,0,0]);
      const grip=frame([-s,-.46,-.33],[-s*.42,-1,-.55+(pry?.16*tug:0)]);
      direction=mixFrame(direction,mul(belt,grip),wrap);
      if(pry)curl+=(.65+.22*twist+.13*shock-curl)*wrap;
    }
    if(bite && hand==='R'){
      // Ease into the last few centimetres of reach. Hard-clamping the
      // wrist at full extension locks the elbow before the fist arrives.
      const delta=sub(target,h.S),distance=len(delta),soft=.24*h.span;
      const excess=distance-(.975*h.span+len(sub(h.wrist,anchor))-soft);
      if(excess>0)target=add(target,scale(delta,bite*(soft*(1-Math.exp(-excess/soft))-excess)/distance));
    }
    h.reach(target,anchor,direction,flex,elbow);
    closure[hand]=curl;
  }
}

// Ordinary skins already have their own closed-hand bake. Transplant
// just those relative finger matrices onto the final crossfaded wrists.
const fists=new WeakMap();
export function bareFingers(p,rig) {
  if(!rig.d.len[T.fish_net])return;
  let closed=fists.get(rig);
  if(!closed){
    const q=sample(rig,T.fish_net,0);
    closed=[];
    for(const h of [17,44]){
      const base=inv(q.M[h]);
      for(let i=h+1;i<=h+20;i++)closed[i]=mul(base,q.M[i]);
    }
    fists.set(rig,closed);
  }
  for(const h of [17,44]){
    const curl=Math.min(1,h===17?p.melee.L:p.melee.R);
    for(let i=h+1;i<=h+20;i++){
      const target=mul(p.M[h],closed[i]), m=p.M[i];
      for(let k=0;k<12;k++)m[k]+=(target[k]-m[k])*curl;
    }
  }
}
