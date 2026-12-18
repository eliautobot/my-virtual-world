// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Quaternion,Vector3 } from 'three';
import { grasp,armPose,blendDirection,sleeve } from './octopus-arms.js';
import { bindCoils,curlTip } from './octopus-coil.js';
import { localPoint, vault, soffit } from './ocean-habitat.js';

// Soft-body layers on the original Blender rigs. Never use a joint from
// the previous output as the next animation input (mixers skip static keys).
const {sin,cos,max,min,exp,PI}=Math;
const smooth=(a,b,x)=>{const t=max(0,min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const vec=()=>new Vector3(),quat=()=>new Quaternion();
const up=new Vector3(0,1,0);
const power=a=>((1+cos(a))*.5)**3;
const num=i=>String(i).padStart(2,'0');

// Gripping is evaluated after the mixers, before rendering and contacts.
// Only squid lend their feeding clubs to the external grip. Veil octopus
// always retains its own skin, web, paired suckers and contact curves.
const rigs=new WeakMap();
export function nativeOctopus(f){
  const rig=rigs.get(f);
  return !!rig && !rig.squid && rig.owner.diveFish===f && rig.owner.visible;
}
// Wildlife advances before the camera and close-up pose are finalized.
// Re-seat only the distal guides; a second IK or mixer step would advance
// the animal twice. Even one frame of drift can bury the coil in the suit.
export function fitOctopusSleeve(f,t){
  if(!nativeOctopus(f) || f.battle?.mode!=='wrap')return;
  const {arms,owner}=rigs.get(f);
  for(const c of arms){
    if(c.grip?.wrist && !c.cut && sleeve(f.battle,c.grip))curlTip(c,owner.scale.x,t,true);
  }
}
export function takeArm(f,index){
  const rig=rigs.get(f);
  if(!rig?.squid || rig.owner.diveFish!==f || !rig.owner.visible)return;
  const {owner,held}=rig;
  // Squid lead with the two long feeding clubs, not the uppermost arms.
  const k=[8,9,1,6,2,5,0,7][index];
  let arm=held[index];
  if(!arm){
    const first=(k>=8?'Club':'Brachium')+num(k)+'00';
    const bones=[];
    for(let b=owner.getObjectByName(first);b?.isBone;b=b.children[0])bones.push(b);
    if(!bones.length)return;
    const points=bones.map(vec);
    arm=held[index]={bones,points,scale:bones[0].scale.clone(),restore(){
      if(!this.taken)return;
      bones[0].scale.copy(this.scale);
      this.taken=false;
    }};
  }
  if(!arm.taken){
    const {bones,points}=arm;
    bones[0].updateWorldMatrix(true,true);
    bones.forEach((b,i)=>points[i].setFromMatrixPosition(b.matrixWorld));
    arm.scale.copy(bones[0].scale);
    bones[0].scale.multiplyScalar(.01);
    arm.taken=true;
  }
  return arm;
}

function breathe(scene,kind,owner,arms){
  const rig={owner,arms,squid:kind==='squid',held:[]};
  const sacs=kind==='squid'?Array.from({length:7},(_,i)=>scene.getObjectByName('Mantle'+num(i))):
    [scene.getObjectByName('Mantle')];
  const base=sacs.map(m=>m.scale.clone());
  return {
    restore(){
      for(const arm of rig.held)arm?.restore();
      for(let i=0;i<sacs.length;i++)sacs[i].scale.copy(base[i]);
    },
    move(t,interest,dt,{drive,pulse,jet=0,squeeze:impulse=0}){
      if(owner.diveFish && rigs.get(owner.diveFish)!==rig){
        // The same pooled model can show a different site next frame.
        // Old grip cleanup must not restore the new occupant's arm scales.
        rig.held=[];
        rigs.set(owner.diveFish,rig);
      }
      for(let i=0;i<sacs.length;i++){
        const s=sacs[i].scale;
        base[i].copy(s);
        // Closed end first, funnel last. A short power stroke followed by
        // slow refill, superimposed on the breathing and display clips.
        const squeeze=(power(pulse-.12-.069*i)-.31)*(.044+.124*drive)*(1-jet)+impulse;
        s.x*=1-squeeze;s.z*=1-squeeze;s.y*=1+.38*squeeze;
      }
    }
  };
}

// Store the bind frame's twist around each tangent. Parallel transport,
// rather than an Euler angle per joint, keeps the two rows of suckers on
// the underside as a tip unrolls or changes direction.
function chain(scene,k){
  const bones=[],points=[],lengths=[],twist=[];
  const prev=quat(),q=quat(),d=vec(),v=vec();
  for(let j=0;j<14;j++){
    const b=scene.getObjectByName('A'+num(k+1)+num(j+1));
    b.getWorldQuaternion(q);
    d.copy(up).applyQuaternion(q);
    if(j){
      const turn=quat().setFromUnitVectors(v,d);
      twist.push(prev.clone().invert().multiply(turn.invert()).multiply(q));
      lengths.push(b.position.length());
    }
    points.push(vec());bones.push(b);
    v.copy(d);prev.copy(q);
  }
  // The terminal bone has no child in the exported rig.
  lengths.push(lengths[12]*.85);
  return {bones,points,twist,lengths,action:points.map(vec),previous:points.map(vec),
    base:bones.slice(6,11).map(b=>b.scale.clone()),length:lengths.slice(0,11).reduce((a,b)=>a+b),
    reach:lengths.slice(0,10).reduce((a,b)=>a+b),start:bones[0].getWorldQuaternion(quat()),
    axis:up.clone().applyQuaternion(bones[0].getWorldQuaternion(quat())),
    yaw:[.31,1.06,1.95,2.66,-2.66,-1.95,-1.06,-.31][k],
    phase:(k*2.39996+.28)%(2*PI),anchor:vec(),weight:0};
}

// Aim ten segments at one patch of suckers, leaving four free to explore.
// A circular arc with N equal links reaches d = L sin(a)/(N sin(a/N)).
// Solving for a spreads compression along the arm. Pinning a single joint
// by pulling a nearly straight chain backwards causes a sharp elbow.
const chord=vec(),side=vec(),contact=vec();
const center=vec(),tangent=vec();

// Deflect an approaching link along the surface of the diver's mask.
// Test the segment (not just its end); a distal joint can pass on either
// side of the eye while the arm itself cuts through the near plane.
export function clearMask(point,dir,eye,length,radius,prior){
  center.subVectors(eye,point);
  const r=center.length();
  if(r>length+radius || r<.00001)return;
  center.multiplyScalar(1/r);
  const along=dir.dot(center);
  if(along<=0)return;
  const cone=Math.min(radius/r,1),limit=Math.sqrt(1-cone*cone);
  if(along<=limit)return;
  tangent.copy(dir).addScaledVector(center,-along);
  if(tangent.lengthSq()<.002 && prior)tangent.copy(prior).addScaledVector(center,-prior.dot(center));
  if(tangent.lengthSq()<.00001){
    tangent.set(1,0,0);
    if(Math.abs(center.x)>.9)tangent.set(0,0,1);
    tangent.addScaledVector(center,-tangent.dot(center));
  }
  dir.copy(center).multiplyScalar(limit).addScaledVector(tangent.normalize(),cone).normalize();
}
function grip(c,root,scale){
  chord.subVectors(c.anchor,root);
  const r=chord.length()/(c.reach*scale);
  if(r>=1 || r<.38)return 0;
  chord.normalize();
  side.crossVectors(up,chord);
  const flat=side.length();
  if(flat<.18)return 0;
  side.normalize().multiplyScalar(c.yaw<0?-1:1);
  // Bow a little upwards for purchase, not down through the ground.
  side.addScaledVector(up,.21).addScaledVector(chord,-.21*chord.y).normalize();
  let lo=0,hi=2.26;
  for(let i=0;i<12;i++){
    const a=(lo+hi)*.5;
    if(sin(a)>10*r*sin(.1*a))lo=a;
    else hi=a;
  }
  c.arc=(lo+hi)*.5;
  return c.weight*smooth(.38,.62,r)*(1-smooth(.935,1,r))*smooth(.18,.52,flat);
}
const root=vec(),local=vec(),dir=vec(),last=vec();
const q=quat(),turn=quat(),prev=quat(),inv=quat();

// Straightened arms can reach eleven metres. A pivot that clears the
// mantle can sweep their tips across the wall. Curl the approaching
// links along the rib, retaining their length and the contact samples.
function followWall(s,point,dir){
  const {u,v}=localPoint(s,point.x,point.z);
  if(Math.abs(u)>s.length+1)return;
  const rib=vault(s,max(-s.length,min(s.length,u)));
  const cross=v-(rib.centre??0);
  const wall=Math.abs(cross),side=cross<0?-1:1;
  const out=side*(s.cos*dir.x-s.sin*dir.z);
  // The two sides of an incised gallery need not have the same roof.
  const headroom=soffit(rib,v)-point.y;
  if(out>0 && wall>rib.width-5){
    const bend=smooth(rib.width-5,rib.width-1.8,wall)*out;
    dir.x-=1.28*side*s.cos*bend;
    dir.z+=1.28*side*s.sin*bend;
    dir.y+=bend*(headroom>2.7?1:-.56);
    dir.normalize();
  }
  if(headroom<2.4 && dir.y>0){
    dir.y*=smooth(.63,2.4,headroom);dir.normalize();
  }
}

export function cephalopod(kind,owner,scene){
  if(kind!=='octopus' && kind!=='squid')return null;
  if(kind==='squid')return breathe(scene,kind,owner);
  scene.updateMatrixWorld(true);
  const crown=scene.getObjectByName('Crown');
  const arms=Array.from({length:8},(_,i)=>chain(scene,i));
  const breath=breathe(scene,kind,owner,arms);
  bindCoils(scene,arms);
  // Both the solver and the diver collision pass consume the same samples.
  owner.userData.arms=arms.map(c=>c.points);
  const tips=owner.userData.armTips=arms.map(vec);
  const point=vec(),frame={},sight=vec();
  return {
    restore(){
      breath.restore();
      for(const c of arms)if(c.cut)for(let j=6;j<11;j++)c.bones[j].scale.copy(c.base[j-6]);
    },
    move(t,interest,dt,pose,atlas,tracking){
      breath.move(t,interest,dt,pose);
      const {drive,pulse,jet=0}=pose,scale=owner.scale.x;
      if(!(scale>.001))return;
      crown.updateWorldMatrix(true,false);
      const bed=atlas?.ground;
      const battle=owner.diveFish?.battle,open=grasp(frame,owner,dt,tracking);
      for(let k=0;k<8;k++){
        const c=arms[k],{bones,phase,yaw,lengths}=c;
        root.copy(bones[0].position).applyMatrix4(crown.matrixWorld);
        const active=armPose(c,k,battle,root,owner,t,open,tracking,dt,frame.waist);
        let taper=1;
        const life=t*(.92+.11*cos(phase))+phase;
        const search=.5+.5*sin(life+.6*sin(.31*t+phase));
        const front=k===0||k===7;
        const lift=interest*(front?.88:.34)*(.44+.56*search);
        const reach=3.55+.62*cos(phase);
        const stride=t*(1.77+.09*cos(phase))+phase;
        const step=.5-.5*cos(stride);
        const brace=(1-drive)*(1-lift)*smooth(.05,.46,step);
        const rate=1-exp(-dt*(5+11*jet));
        if(!tracking){c.weight=0;c.lock=false;c.sample=-Infinity;c.ready=false;}
        if(!c.lock || step<.058 || drive>.5 || root.distanceToSquared(c.anchor)>32*scale*scale){
          c.lock=false;
          if(bed && brace>.04 && c.weight<.048 && drive<.46){
            c.anchor.set(reach*sin(yaw),0,reach*cos(yaw)+.56).multiplyScalar(scale)
              .applyQuaternion(owner.quaternion).add(root);
            c.anchor.y=bed.height(c.anchor.x,c.anchor.z)+.19*scale;
            c.lock=root.distanceToSquared(c.anchor)<28*scale*scale && c.anchor.y<root.y;
          }
        }
        const goal=c.lock?brace:0;
        c.weight+=rate*(goal-c.weight);
        // Hold the surveyed floor briefly so the soft tip cannot pivot on
        // individual small ridges. No per-bone terrain reads on patrol.
        if(t>=(c.sample??-Infinity) || !tracking){
          c.sample=t+(.16+.048*sin(phase))*(1-.62*jet);
          const trail=yaw*(1-.93*jet);
          local.set(sin(trail)*4.7,0,cos(trail)*4.7).applyQuaternion(owner.quaternion).add(root);
          c.floor=bed?bed.height(local.x,local.z):-Infinity;
          if(!c.ready)c.bed=c.floor;
        }
        if(bed)c.bed+=rate*(c.floor-c.bed);
        const floor=min(c.bed,root.y-scale*.55);
        const weight=c.weight>.001?grip(c,root,scale)*(1-jet):0;
        crown.getWorldQuaternion(prev);
        point.copy(root);
        for(let j=0;j<14;j++){
          const u=j/13,distal=smooth(.42,1,u);
          // The web closes first. The travelling wave reaches the thin
          // ends later; lateral arms must wrap under, not through, the head.
          const beat=pulse-2.62*u-.22*cos(phase);
          const fold=drive*(.842+.113*power(beat))*(.50+.50*smooth(0,.34,u));
          const wave=life-4.53*u;
          const tip=(1-drive*.73)*smooth(.68,1,u);
          const flow=.16*sin(wave)+.084*cos(beat+phase)+.19*distal*sin(1.24*wave+phase);
          let angle=yaw*(1-fold)+flow*(.47+.53*u)*(1-.52*drive)+tip*(.44+.55*search)*sin(phase);
          const drop=.34+.36*(1-drive)+.13*cos(phase)+.09*drive*(k>1 && k<6?1:-1);
          let tilt=-drop*(1-smooth(.14,.74,u))+.16*sin(wave+.69)+.14*cos(beat)
            +lift*(.7+.46*u)+tip*(.46+2.64*search)+.13*distal*sin(2*wave);
          if(jet){
            // The basal web gathers first. Keep the inner and outer rows
            // at different depths, with a little flutter at the streamers.
            const tuck=smooth(.25*u,1,jet);
            const web=1-smooth(0,.33,u);
            const narrow=.093*sin(yaw)+.31*yaw*web+.038*sin(wave*1.6);
            const trail=-.058+.105*cos(yaw)-.41*web+.044*cos(wave*1.6+phase);
            angle+=tuck*(narrow-angle);
            tilt+=tuck*(trail-tilt);
          }
          dir.set(sin(angle)*cos(tilt),sin(tilt),cos(angle)*cos(tilt)).applyQuaternion(owner.quaternion);
          if(weight>0){
            const a=c.arc*(1-.2*(min(j,9)+.5));
            contact.copy(chord).multiplyScalar(cos(a)).addScaledVector(side,sin(a));
            dir.lerp(contact,weight*(1-smooth(9,12,j))).normalize();
          }
          if(active===1)dir.copy(c.action[j]);
          else if(active){
            // Let the web lead the tips out, and trail them on release.
            const delay=(battle.mode==='release'?1:-1)*.58*(u-.25);
            blendDirection(dir,c.action[j],active+delay*active*(1-active));
          }
          if(pose.chamber)followWall(pose.chamber,point,dir);
          // Carry links forward at bind length except past a cut. Limit
          // angular velocity as a new contact becomes reachable on a slope.
          if(c.cut && j>=6 && j<11)taper*=bones[j].scale.x/c.base[j-6].x;
          const old=c.previous[j],l=scale*lengths[j]*taper;
          if(c.ready){
            const angle=old.angleTo(dir);
            const limit=dt*(3.3+3.5*jet);
            if(active){
              const step=min(dt*(battle.mode==='release'?2.8:3.65),angle*(1-exp(-dt*14)));
              if(angle>step)blendDirection(dir,old,1-step/angle);
            }else if(angle>limit){
              if(jet){
                // A near-opposite vector blend stalls and then flips.
                turn.setFromUnitVectors(old,dir);
                dir.copy(old).applyQuaternion(q.identity().slerp(turn,limit/angle));
              }else dir.lerp(old,1-limit/angle).normalize();
            }
          }
          if(j && active){
            const bend=last.angleTo(dir),limit=j>=11?1.43:.93;
            if(bend>limit)blendDirection(dir,last,1-limit/bend);
          }else if(j && dir.dot(last)<.57){
            const angle=last.angleTo(dir);
            dir.lerp(last,1-.93/angle).normalize();
          }
          // In a jet the trailing end can cross the whole sampled patch
          // before the next probe. Refine only low links near the bed.
          let bedY=floor;
          if(pose.escape && bed && point.y+dir.y*l<max(floor+2.1,root.y)){
            bedY=max(floor,bed.height(point.x+dir.x*l,point.z+dir.z*l));
          }
          const bottom=bedY+(.34-.021*j)*scale;
          if(point.y+dir.y*l<bottom){
            const y=min(.86,(bottom-point.y)/l);
            dir.y=0;dir.setLength(Math.sqrt(1-y*y));dir.y=y;
          }
          if(active && battle.mask){
            const radius=.147+scale*(.355-.02*j);
            // Also leave a short sight channel between the mask and
            // the beak. A link clear of the lens can still cover the
            // whole reticle on a narrow phone screen.
            if(j>=4 && battle.diver?.dir && battle.mode==='wrap'){
              for(let n=3;n>0;n--){
                sight.copy(battle.mask).addScaledVector(battle.diver.dir,n*.27);
                clearMask(point,dir,sight,l,radius+.03*n,old);
              }
            }
            clearMask(point,dir,battle.mask,l,radius,old);
          }
          old.copy(dir);
          c.points[j].copy(point);
          point.addScaledVector(dir,l);
          if(j===0){
            q.multiplyQuaternions(owner.quaternion,c.start);
            local.copy(c.axis).applyQuaternion(owner.quaternion);
            q.premultiply(turn.setFromUnitVectors(local,dir));
          }else{
            q.multiplyQuaternions(turn.setFromUnitVectors(last,dir),prev).multiply(c.twist[j-1]);
          }
          bones[j].quaternion.multiplyQuaternions(inv.copy(prev).invert(),q);
          prev.copy(q);last.copy(dir);
        }
        tips[k].copy(point);
        curlTip(c,scale,t,tracking);
        c.ready=true;
      }
    }
  };
}
