// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The mask and the suit supply the same palm frames. Keep the two
// props on those frames when switching between diver and buddy views.
import * as THREE from 'three';
import { viewArm } from './view-arm.js';
import { armLook } from './arm-look.js';
import { closePiece } from './close-art.js';
import { scull } from './tide-handoff.js';
import { heldCatch } from './close-catch.js';
import { defenseMotion, stepDefense } from './swim-melee.js';

const {sin,cos,PI,min,max}=Math;
const {smoothstep:ease,lerp}=THREE.MathUtils;
const V=THREE.Vector3;
const target=new V(),wrist=new V(),link=new V(),across=new V(),up=new V();
const basis=new THREE.Matrix4();
const bladeRotation=new THREE.Quaternion(), bladeAngles=new THREE.Euler();
const aimEdge=new V(), bevel=new V();

// Set the angle on the handle before the cut. Local +Y runs to the tip;
// +Z points to the bevel. On the return, roll the bevel over to meet
// the opposite diagonal. Only twist about the grip, never the pommel.
function slashGrip(m){
  const set=ease(m.u,.015,.235)*(1-ease(m.u,.6,.94));
  const turn=m.backhand ? -.98-.48*(1-ease(m.u,.32,.56)) : .38;
  // With the thumb rolled inward the spine needs extra forward pitch to lead the hand.
  const pitch=m.backhand ? .84-.3*ease(m.u,.31,.54) : .4;
  return bladeRotation.setFromEuler(bladeAngles.set(pitch*set,turn*set,0));
}

// A thrust changes to a forward, thumb-supported grip. The handle rolls
// across the palm, never the sleeve. Share the same local grip with the
// full-body suit, including when the camera changes during a thrust.
function pointGrip(u){
  return ease(u,0,.27)*(1-ease(u,.52,.91));
}
function setGripOffset(out,k){
  return out.set(.014*k,.023*k,.008*k);
}
// A trapped diver cuts across the waist with the forearm, not by
// flipping the knife lengthwise through a closed fist.
const pointAngle=1.31;
function knifeTurn(u,wrap=0){
  return pointGrip(u)*(1-.68*wrap);
}
const tip=new V(),offset=new V(),hinge=new V(1,0,0);

// Use the spear support hand's lateral power/recovery stroke. Keep a
// smaller oval while finning straight ahead, even when treading water.
function paddle(phase,fins){
  const side=scull(fins?.side||0,phase);
  const power=.32+.68*(fins?.drive||0),k=side?.weight||0;
  return {
    drive:sin(2*PI*phase)*lerp(power,1,k),
    sweep:lerp(.68*power*cos(2*PI*phase),side?.sweep||0,k),
    press:(side?.sign||0)*k
  };
}

// The watch and the bite socket share the sleeve axis. Measure back
// from the wrist in metres, independent of the elbow bend.
function sleevePoint(out,sign,back=0){
  return out.set(-sign*.018,-.003,-.08-back);
}

function arm(view,grip,sign,other){
  const glove=closePiece('glove'),shoulder=new V();
  const limb=viewArm(view,sign,[[glove,()=>closePiece('bare').geometry]]);
  const {sleeve}=limb;
  glove.scale.x=sign;
  glove.name=sign<0?'left-close-glove':'right-close-glove';
  view.add(glove);
  const p=grip.position,q=grip.quaternion,right=sign>0;
  function pose(m,cam,t,beat,jerk,caught,stroke,defense,look){
    const {bite,wrap,bump,tug,twist,haul,breath,shock,recoil,side}=defense;
    const {action,u,ready}=m,blade=m.weapon!=='fists',grab=action==='grab';
    const width=min(1,max(.42,cam.aspect*Math.tan(cam.fov*PI/360)));
    const bob=sin(t*2.27+sign*.5),breathe=cos(t*1.66);
    let x=(.184+.012*bob)*width,y=-.124+.009*breathe,z=-.438+.008*bob;
    let roll=.43+.06*bob,open=.04,edge=0;
    let elbowX=.305+.09*width,elbowY=-.37,elbowDepth=.046;
    const {drive:pull,sweep,press}=stroke;
    if(!right && (blade || grab && !m.twoHand)){
      x=max(.093,(.237+.143*sweep-.023*press)*width);
      y=-.178+.038*pull-.027*sweep+.007*breathe;
      z=-.512-.082*pull;
      elbowX=.31+.078*sweep;
      roll=1.39+.54*press*(.5+.5*pull)**2-.18*pull;
      open=.88-.09*pull;
      if(grab && caught)y-=.56*ease(u,.86,1);
    }else if(blade){
      // Counterstroke without letting go of the handle.
      x+=.029*width*sweep;y+=.016-.016*pull;z+=.032*pull-.069*(1-bite-wrap);
      elbowX=.402+.04*sweep;elbowY=-.145;
      roll=.43*width+.06*bob+.085*pull;
    }
    if(action==='punch'){
      const wind=ease(u,0,.13)*(1-ease(u,.13,.32));
      const drive=ease(u,.13,.4)*(1-ease(u,.44,.96));
      const follow=ease(u,.4,.53)*(1-ease(u,.53,.93));
      if(right===(m.side==='R')){
        x=lerp(x+.055*width*wind,.007,drive)-.03*follow;
        y=lerp(y-.039*wind,.008,drive)-.028*follow;
        z=lerp(z+.065*wind,-.716,drive)+.04*follow;
        elbowX=lerp(elbowX,.29,drive);elbowY+=.14*drive;
        roll=lerp(roll-.26*wind,1.48,drive);
        open*=1-drive;
      }else{
        x+=.041*drive*width;y+=.063*drive;z+=.024*drive;
        roll-=.21*drive;
      }
    }
    if(action==='stab'){
      const load=ease(u,0,.14)*(1-ease(u,.14,.34));
      const lunge=ease(u,.13,.4)*(1-ease(u,.46,.91));
      if(right){
        // Chamber below the eye, drive the actual point to the sight,
        // then draw back along the same line before resuming the paddle.
        x=lerp(x+.054*width*load,.105,lunge);
        y=lerp(y-.058*load,-.083,lunge);
        z=lerp(z+.056*load,-.668,lunge);
        elbowX=lerp(elbowX,.19,lunge);
        elbowY=lerp(elbowY,-.14,lunge);
        roll=lerp(roll,.92,pointGrip(u));
        open=.11*pointGrip(u);
      }else{
        x+=.046*width*lunge;y+=.041*lunge;z+=.083*lunge;
        roll-=.3*lunge;
      }
    }
    if(action==='slash'){
      // Trace the edge, not the fist. Run straight through the eye ray
      // at .4, then let the elbow carry the hand below the return arc.
      if(right){
        const back=m.backhand, dir=back?-1:1;
        const load=ease(u,0,.19)*(1-ease(u,.56,.93));
        const drive=ease(u,back?.035:.13,back?.235:.29)*(1-ease(u,.57,.94));
        const cut=ease(u,.21,.59);
        const dip=ease(u,.54,.73)*(1-ease(u,.73,1));
        edge=drive;
        // Reserve room for the outward-facing tip on portrait screens.
        const reach=back ? Math.min(1,.62+.5*width) : 1;
        x=lerp(lerp(x,dir*(back?.17:.29)*width,load),dir*(.38-.76*cut)*width*reach,drive);
        y=lerp(lerp(y,back?-.082:.034,load),.22-.44*cut,drive)-.09*dip;
        z=lerp(lerp(z,back?-.56:-.47,load),-.56,drive)+.06*dip;
        // Bring the elbow across before opening the backhand. The
        // undersleeve, cuff and knuckles share this pronation.
        const turn=ease(u,.25,.66);
        const elbow=back?.305+.17*turn:.47+.1*turn;
        elbowX=lerp(elbowX,elbow*(.6+.4*width),drive);
        elbowY=lerp(elbowY,back?.145-.12*turn:.09,drive);
        roll=lerp(roll,back?.35:-.16,load);
        roll=lerp(roll,back?.37-.55*turn:-.5+.56*turn,drive);
      }else{
        // Clear the off hand before the blade arrives, including the
        // return sweep when the swimmer is reaching across the mask.
        const clear=ease(u,.14,.35)*(1-ease(u,.7,.98));
        x=lerp(x,.37*width,clear);y=lerp(y,-.425,clear);z=lerp(z,-.275,clear);
      }
    }
    if(bite || wrap){
      if(!right){
        // Hold the sleeve across the mask even during a right counter.
        // A waist grab pulls the other way: claw down and haul upwards.
        const w=bite||wrap,arc=4*w*(1-w);
        x=lerp(x,bite ? -.065+.019*tug-.014*shock-.069*(1-width) : max(.073,.148*width)+.026*tug,w);
        y=lerp(y,bite ? .074+.019*haul-.023*shock : -.047+.046*haul-.043*shock,w);
        z=lerp(z,bite ? -.55-.105*(1-width)+.024*twist+.074*shock : -.525+.042*twist+.027*recoil,w);
        // Lead with the knuckles, let the elbow flare as the palm rolls
        // over, then settle into the sleeve or hook under the coil.
        x+=.04*width*arc;y+=(bite?.06:-.047)*arc;z-=.062*arc;
        elbowX=lerp(elbowX,bite ? .358+.047*recoil : .39+.04*haul,w)+.074*arc;
        elbowY=lerp(elbowY,bite ? -.062+.03*twist : -.185+.045*tug,w);
        roll=lerp(roll,bite ? .74+.13*twist-.17*shock : 1.58+.34*tug-.19*recoil,w);
        open=lerp(open,bite ? .085-.05*twist-.055*shock : .37-.21*twist-.13*shock,w);
      }else if(wrap){
        // Pose the entire counter in mask space. Previously the aim
        // correction moved the grip *after* solving its elbow, lifting
        // the upper sleeve into the lens at the instant of impact.
        const counter=action==='punch'||action==='stab';
        const wind=counter?ease(u,0,.125)*(1-ease(u,.125,.34)):0;
        const hit=counter?ease(u,.12,.40)*(1-ease(u,.46,.92)):0;
        const carry=counter?ease(u,.32,.52)*(1-ease(u,.54,.82)):0;
        const turn=counter?ease(u,.06,.37)*(1-ease(u,.53,.96)):0;
        const rest=1-hit;
        const narrow=1-width;
        const homeX=width*((blade?.23:.19)+.018*twist+.021*recoil+.035*wind);
        const homeY=-.127+.019*tug+.01*breath+.033*wind;
        const homeZ=-.47-.086*narrow+.018*haul+.022*recoil+.036*wind;
        x=lerp(x,lerp(homeX,blade?.124-.022*narrow:.012,hit)-.026*carry,wrap);
        y=lerp(y,lerp(homeY,blade?-.146:-.205,hit)-.013*carry,wrap);
        z=lerp(z,lerp(homeZ,blade?-.516:-.532,hit)-.012*carry,wrap);
        // Trail below and outboard of the wrist. Let the elbow move
        // forward on extension instead of pulling the hand backwards.
        elbowX=lerp(elbowX,.36-.036*hit+.026*wind+.018*rest*tug,wrap);
        elbowY=lerp(elbowY,-.24+(blade?.054:.015)*hit-.016*wind+.018*rest*twist,wrap);
        elbowDepth=lerp(elbowDepth,-.14-.066*hit,wrap);
        roll=lerp(roll,lerp(.54+.14*narrow+.08*twist,blade?1.69:1.31,turn)+.07*carry,wrap);
        open=lerp(open,blade?.035:0,wrap);
      }else{
        const counter=action==='punch'||action==='stab';
        const hit=counter?ease(u,.13,.4)*(1-ease(u,.46,.91)):0;
        const check=counter?ease(u,.4,.56)*(1-ease(u,.58,.87)):0;
        // The free shoulder trails the pull. Keep the point steady on
        // contact; carry the elbow outward and down on the way back.
        const held=bite,free=held*(1-hit);
        x+=width*(free*(.032*twist+.043*recoil)+.049*held*check-hit*.129*bite);
        if(blade)x+=.062*held*width;
        y+=free*(.032*tug+.016*breath)-.049*held*check-.072*hit*bite;
        z+=free*(.04*haul+.057*recoil)+.034*held*check;
        elbowX+=free*(.051*tug+.04*recoil);
        elbowY+=.046*free*twist-.068*held*check;
        roll+=free*(.14*twist-.17*recoil)+.14*held*check;
        if(blade){
          // Keep the chambered knife in the mask even in portrait.
          const chamber=free*(1-(counter?ease(u,0,.18)*(1-ease(u,.68,1)):0));
          z-=chamber*(.064+.048*(1-width));
          roll+=chamber*(.09+.21*(1-width)+.086*recoil);
          // On tall screens keep the edge outside the braced fist,
          // not laid across the wrist or the shark's bite point.
          const narrow=(1-ease(width,.43,.97))*bite*chamber;
          roll-=narrow*(.41-.1*recoil);
          x+=.022*narrow;
          y-=.027*narrow;
        }
      }
    }
    if(bump){
      x+=width*(.13+.052*side*sign)*bump;
      y+=(.09+.09*side*sign)*bump;
      z+=.12*bump;
      roll-=.6*bump;
      if(!blade || !right)open=lerp(open,.77,bump);
    }
    const out=1-ready;
    p.set(sign*(x+.135*width*out),y-.53*out,z+.09*out);
    if(grab && (right || m.twoHand)){
      // Lead with the right, then close the other palm under the belly
      // only on a larger catch. A miss closes on water and recoils.
      const missed=!caught && u>.24;
      const reach=ease(u,0,.24)*(missed?1-ease(u,.27,.66):1);
      const spread=ease(u,0,.13)*(1-ease(u,.14,.256));
      if(right){
        const haul=ease(u,.24,.51),stow=ease(u,.73,.89);
        // Stow the small fish to the right of the free paddle.
        const tuck=m.twoHand?0:.13*ease(u,.66,.78);
        target.set(.043+.086*spread+.019*jerk+.026*haul+tuck,
          .049+.048*spread-.037*haul+.018*jerk-(.48+.28*(1-width))*stow,
          -.718+.24*haul-(m.twoHand?.32:.11)*(1-width)+.012*jerk+.18*stow);
        roll=lerp(roll,1.4+.09*sin(beat*.56)*haul,reach);
        elbowX=lerp(elbowX,.254,reach);elbowY=lerp(elbowY,-.14,reach);
      }else{
        // The span is only known from contact; settle without snapping.
        const span=lerp(.38,m.fish?.span??.38,ease(u,.24,.34));
        target.set(.25*span+.062*spread,.32*span+.08*spread,0)
          .applyQuaternion(other.quaternion).add(other.position);
        roll=lerp(roll,-1.38,reach);
        elbowX=lerp(elbowX,.286,reach);elbowY=lerp(elbowY,-.25,reach);
      }
      p.lerp(target,reach);
      open=lerp(open,.28+.54*spread+(right?0:.13)+.05*jerk-.24*(missed?ease(u,.24,.33):0),reach);
    }
    // The close glove points along +Z (not the spear glove's finger
    // axis). Build one forearm frame in eye space. Pronation about that
    // axis turns the hand, watch and sleeve together, never the wrist alone.
    // Solve for the edge and the elbow together. Translating just the
    // hand after the roll can put the sleeve through the near plane.
    if(edge){
      aimEdge.copy(p);
      bevel.set(0,.138,m.weapon==='tideknife'?.020:.018).applyQuaternion(slashGrip(m));
    }
    for(let i=0;i<(edge?3:1);i++){
      // Brace broadside so the far knuckles clear the nose instead of
      // reaching up through it. Let the elbow give with the wrist.
      const elbowZ=right?elbowDepth:lerp(.046,p.z+.147,bite);
      link.set(sign*elbowX,elbowY,elbowZ);
      link.subVectors(p,link).normalize();
      across.crossVectors(up.set(0,1,0),link).normalize();up.crossVectors(link,across);
      q.setFromRotationMatrix(basis.makeBasis(across,up,link));
      grip.rotateZ(-sign*(roll-.85*out));
      if(edge)p.copy(aimEdge).addScaledVector(target.copy(bevel).applyQuaternion(q),-edge);
    }
    if(action==='stab' && right && wrap<1){
      const k=knifeTurn(u,wrap),trench=m.weapon==='tideknife';
      // The tanto point sits farther back on the spine than the drop point.
      tip.set(0,trench?.242:.222,trench?-.015:-.005).applyAxisAngle(hinge,k*pointAngle)
        .add(setGripOffset(offset,k)).applyQuaternion(q);
      const aim=ease(u,.21,.4)*(1-ease(u,.46,.74))*(1-wrap);
      // Keep a rolling blade on the free side until the point clears
      // the sleeve, particularly on narrow screens.
      p.x+=.09*bite*ease(u,0,.13)*(1-ease(u,.82,1));
      p.x=lerp(p.x,-tip.x-width*.123*bite,aim);
      p.y=lerp(p.y,-tip.y-.056*bite,aim);
    }
    glove.position.copy(p);glove.quaternion.copy(q);
    glove.morphTargetInfluences[0]=open;
    sleevePoint(wrist,sign);
    if(right&&blade&&look.model){
      wrist.x=look.kit?-.026:-.033;
      wrist.z=look.kit?-.08:-.092;
    }
    wrist.applyQuaternion(q).add(p);
    sleeve.position.copy(wrist);
    sleeve.quaternion.copy(q);sleeve.rotateZ(sign*PI/2);
    const brace=right?0:bite;
    shoulder.set(sign*(.208-(.086+.112*(1-width))*brace+.014*pull),-.224-.128*brace+.014*breathe,.045-.095*brace);
    // Extend on a strike, tuck the elbow in a guard. The off-hand
    // elbow floats out slightly as the diver absorbs the bite.
    const extension=ease(-wrist.z,.42,.66);
    // As the blade crosses the nose, carry the upper arm outboard
    // instead of bridging from the far fist straight into the lens.
    const cross=right?edge*(1-ease(wrist.x,-.06,.19)):0;
    shoulder.x+=.213*cross;
    shoulder.y+=.076*cross;
    shoulder.z-=.095*cross;
    limb.update(look,shoulder,.245+.052*extension+brace*(.012*recoil-.056*(1-width))+.035*cross,(1-open)*(blade&&right?.93:1.09));
  }
  return {pose,dispose:limb.dispose};
}

export class CloseFX {
  constructor(scene){
    this.root=new THREE.Group();
    this.root.name='Close water';
    this.root.visible=false;
    scene.add(this.root);
    this.left=new THREE.Group();this.right=new THREE.Group();
    this.root.add(this.left,this.right);
    this.mount=new THREE.Matrix4();
  }
  guardPoint(out){
    return this.biting ? this.left.localToWorld(sleevePoint(out,-1,.142)) : null;
  }
  wrapPoint(out,back=.1){
    return this.wrapping ? this.left.localToWorld(sleevePoint(out,-1,back)) : null;
  }
  draw(app,diver,fp,t,dt){
    const m=diver.pose?.melee;
    const hold=stepDefense(m,dt);
    const fish=m?.action==='grab' && m.u>=.24 && m.u<.86 && m.fish;
    const knife=m?.weapon==='reefknife'||m?.weapon==='tideknife';
    if(this.catch && this.catch.id!==fish?.species){
      this.catch.dispose();this.catch=null;
    }
    if(this.knife && this.knife.name!==m?.weapon){
      this.knife.removeFromParent();this.knife=null;
    }
    // Remember the stow through the brief guard fade, but never through
    // a new attack, an equipment switch or a dive exit.
    if(fish)this.caught=true;
    else if(!m || m.defense || m.weapon!=='fists' || m.action==='punch' || m.action==='grab'&&m.u<.24)this.caught=false;
    const stowed=this.caught && m?.action==='idle' && m.ready<1;
    this.root.visible=!!m && m.ready>0 && !stowed && !!(fp||fish||knife);
    this.biting=this.root.visible && fp && m.defense?.mode==='bite' && m.defense.weight>0;
    this.wrapping=this.root.visible && fp && m.defense?.mode==='wrap' && m.defense.weight>0;
    if(!this.root.visible)return;
    const {root,left,right}=this;
    const defense=fp?defenseMotion(hold):null;
    const beat=31*t+1.1*sin(11*t),force=.56+.44*cos(t*7)**2;
    const jerk=fish?force*(sin(beat*.51)+.34*sin(beat*1.34)):0;
    if(fp){
      if(!this.view){
        this.view=new THREE.Group();root.add(this.view);
        // Solve the anchor before the palm that cups its catch.
        this.arms=[arm(this.view,right,1),arm(this.view,left,-1,right)];
      }
      const cam=app.stage.camera;
      root.position.copy(cam.position);root.quaternion.copy(cam.quaternion);
      this.view.visible=true;
      const stroke=paddle(diver.phase??0,diver.pose.fins);
      const look=armLook(app,diver);
      for(const arm of this.arms)arm.pose(m,cam,t,beat,jerk,this.caught,stroke,defense,look);
      left.visible=right.visible=true;
      left.scale.setScalar(1);right.scale.setScalar(1);
    }else{
      if(this.view)this.view.visible=false;
      root.position.set(0,0,0);root.quaternion.identity();
      const chars=app.agents?.chars;
      left.visible=false;
      right.visible=!!(chars?.suits?.meleeMount?.(diver.index,'R',this.mount) ||
        chars?.meleeMount?.(diver.index,'R',this.mount));
      if(right.visible)this.mount.decompose(right.position,right.quaternion,right.scale);
    }
    if(knife && right.visible && !this.knife){
      this.knife=closePiece(m.weapon);
      right.add(this.knife);
    }
    if(this.knife){
      const k=m.action==='stab'?knifeTurn(m.u,defense?.wrap):0;
      setGripOffset(this.knife.position,k);
      if(m.action==='slash')this.knife.quaternion.copy(slashGrip(m));
      else this.knife.quaternion.setFromAxisAngle(hinge,pointAngle*k);
    }
    if(fish && right.visible){
      if(!this.catch){
        this.catch=heldCatch(app,fish.species);
        right.add(this.catch.mesh);
      }
      const {mesh,animate}=this.catch;
      // +Z nose to +Y grip, dorsal to -X. Rock about the grip, never
      // about a point in world space left behind by the moving diver.
      mesh.scale.setScalar(fish.span);
      mesh.quaternion.set(-.5,-.5,-.5,.5);
      mesh.rotateZ(PI+.25*jerk);mesh.rotateY(.13*jerk);
      mesh.position.set(0,0,.12*fish.span).applyQuaternion(mesh.quaternion);
      mesh.position.x+=max(0,fp?fish.span*.16-.023:fish.span*.11-.032);
      animate(beat,force);
    }
  }
  dispose(){
    this.wrapping=this.biting=false;
    this.root.removeFromParent();
    this.catch?.dispose();this.catch=null;
    for(const arm of this.arms??[])arm.dispose();
  }
}
