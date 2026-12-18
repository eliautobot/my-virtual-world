// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Tideglass • an imaginary luminous fishing tool. +Z points away from the hand.
import * as THREE from 'three';
import { viewPart as piece, scopeY, sightGlass } from './pelagic-art.js';
import { viewArm } from './view-arm.js';
import { armLook } from './arm-look.js';
import { CloseFX } from './close-fx.js';
import { handoff, scull } from './tide-handoff.js';
const {sin,cos,min,max,PI}=Math;
const V=THREE.Vector3,clamp=x=>max(0,min(1,x));
function mist(){
  const n=39,g=new THREE.BufferGeometry(),pos=new THREE.BufferAttribute(new Float32Array(n*3),3);
  for(let i=0;i<n;i++)pos.setXYZ(i,sin(i*43.16),cos(i*1.873),sin(i*7.13));
  g.setAttribute('position',pos);
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{age:{value:0},size:{value:1}},
    vertexShader:`
      uniform float age,size;
      varying float alpha,seed;
      void main(){
        seed=float(gl_VertexID);
        float f=fract(seed*.618);
        float k=age*(.68+.52*f);
        vec3 p=position*(.03+size*(1.-exp(-k*1.5))*(.05+.54*f));
        p.x+=k*(.11+.14*sin(seed*.5+k));
        p.y+=k*.055+.067*cos(seed+age*3.);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((size*(.14+.31*f+.38*k))*690./max(.2,-mv.z),1.,168.);
        alpha=(1.-smoothstep(.07,1.97,k))*.44;
      }`,fragmentShader:`
      varying float alpha,seed;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float r=length(p);
        float w=1.-smoothstep(.04,.49,r+.045*sin(19.*p.y+seed)*sin(19.*p.x));
        vec3 c=mix(vec3(.21,.002,.012),vec3(.65,.008,.023),fract(seed*.381));
        gl_FragColor=vec4(c,alpha*w*w);
        #include <colorspace_fragment>
      }`});
  const cloud=new THREE.Points(g,mat);cloud.frustumCulled=false;cloud.renderOrder=4;return cloud;
}

// A moving, submerged cord. Carry transverse velocity across frames and
// constrain adjacent particles in both directions. More tension removes slack.
export class Filament {
  constructor(){
    this.n=24;this.nodes=[];this.last=[];
    for(let i=0;i<=this.n;i++){this.nodes.push(new V());this.last.push(new V());}
    // Native GL lines collapse to a single device pixel. A camera-facing
    // ribbon stays legible against caustics on a low-resolution phone.
    this.pos=new THREE.BufferAttribute(new Float32Array((this.n+1)*3),3);
    const g=new THREE.BufferGeometry(),idx=[];
    this.strip=new THREE.BufferAttribute(new Float32Array((this.n+1)*6),3).setUsage(THREE.DynamicDrawUsage);
    for(let i=0;i<this.n*2;i+=2)idx.push(i,i+1,i+2,i+1,i+3,i+2);
    g.setAttribute('position',this.strip);g.setIndex(idx);
    this.mesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0xffcf62,side:THREE.DoubleSide,transparent:true,opacity:.98,depthWrite:false}));
    this.mesh.material.forceSinglePass=true;
    this.at=new V();this.eye=new V();this.next=new V();this.edge=new V();
    this.mesh.frustumCulled=false;this.mesh.renderOrder=3;this.mesh.visible=false;
    this.v=new V();
  }
  face(cam,screenHeight){
    const {pos,strip,at,eye,next,edge}=this;
    const px=2/(Math.max(320,screenHeight)*cam.projectionMatrix.elements[5]);
    for(let i=0;i<=this.n;i++){
      at.fromBufferAttribute(pos,i);eye.subVectors(cam.position,at);
      edge.fromBufferAttribute(pos,max(0,i-1));next.fromBufferAttribute(pos,min(i+1,this.n));
      edge.sub(next).cross(eye).normalize().multiplyScalar(min(.025,.003+eye.length()*px*.79));
      strip.setXYZ(2*i,at.x-edge.x,at.y-edge.y,at.z-edge.z);
      strip.setXYZ(2*i+1,at.x+edge.x,at.y+edge.y,at.z+edge.z);
    }
    strip.needsUpdate=true;
  }
  move(a,b,dt,t,tight){
    const n=this.n,q=this.nodes,r=this.last,v=this.v;
    dt=min(.05,dt);
    const d=a.distanceTo(b);
    if(!this.mesh.visible || q[n].distanceTo(b)>2.5){
      for(let i=0;i<=n;i++)r[i].copy(q[i].lerpVectors(a,b,i/n));
      this.mesh.visible=true;
    }
    const rest=(d+(1-tight)*min(.42,.082*d))/n;
    for(let i=1;i<n;i++){
      v.subVectors(q[i],r[i]).multiplyScalar(Math.exp(-dt*6));
      r[i].copy(q[i]);q[i].add(v);
      q[i].x+=dt*dt*1.6*sin(t*2+i*.26);q[i].y+=dt*dt*1.15;
    }
    for(let j=0;j<7;j++){
      q[0].copy(a);q[n].copy(b);
      for(let k=1;k<=n;k++){
        const i=j%2?k:n-k+1;
        v.subVectors(q[i],q[i-1]);
        const stretch=1-rest/max(.0001,v.length());
        if(stretch>0){
          if(i>1)q[i-1].addScaledVector(v,stretch*(i===n?1:.5));
          if(i<n)q[i].addScaledVector(v,-stretch*(i===1?1:.5));
        }
      }
    }
    for(let i=0;i<=n;i++){
      q[i].lerp(v.lerpVectors(a,b,i/n),min(1,dt*(tight*16+1.1)));
      this.pos.setXYZ(i,q[i].x,q[i].y,q[i].z);
    }
    this.pos.needsUpdate=true;
  }
}

const Z=new V(0,0,1),axis=new V(),tip=new V(),aim=new V();
// First person has no visible head/body. Pose an articulated glove in
// view space instead. The palm pivot is the same contact as the suited rig.
const reachWidth=cam=>min(1,max(.29,cam.aspect*.69));
function glove(parent,side=1) {
  const palm=piece('palm'),digits=piece('digits');
  digits.name=side>0?'left-glove-fingers':'right-glove-fingers';
  palm.scale.x=side;
  const target=new V(),pad=new V(),rotation=new THREE.Quaternion(),halfway=new THREE.Quaternion();
  const limb=viewArm(parent,-side,[[palm,()=>piece('barePalm').geometry],[digits,()=>digits.geometry]]);
  const {sleeve,cuff}=limb;
  palm.add(digits);parent.add(palm);
  const handRotation=new THREE.Quaternion(),cup=new THREE.Quaternion(),vertical=new V(0,1,0);
  const padFrame=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(
    0,0,-side,0, 0,-1,0,0, -side,0,0,0, 0,0,0,1));
  const wrist=new V(),elbow=new V(),link=new V(),inverse=new THREE.Quaternion();
  const across=new V(),top=new V(),frame=new THREE.Matrix4();
  function animate(show,cam,pose,angle,contact,tow,paddle,look,free=false){
    palm.visible=cuff.visible=sleeve.visible=show;
    if(!show)return;
    const {reach,lift,sweep,press,grasp,open,back,pickup}=pose;
    const t=reach*(1-back);
    // Reach out of frame, raise the glow in a broad arc, pause in
    // contact, then separate the fingers before drawing the wrist back.
    const x=(.385-.136*lift-.249*sweep)*reachWidth(cam)+.108*open*min(1,cam.aspect);
    const y=.165+.16*lift-.07*sweep-.181*press+.054*open;
    const z=.136-.02*lift+.029*press-.042*open;
    // Sweep the whole wrist below the contact before the fingers close.
    const scoop=.26*min(1,reach*4)*(1-pickup);
    palm.position.set(.002+(x-.002)*t,-.017+(y+.017)*t-scoop,.323+(z-.323)*t);
    const w=tow?.weight??0;
    if(w){
      // Pull back along the foregrip, slide forward on a snatch. The
      // fingers, wrist and visible end of the sleeve share the pivot.
      palm.position.z+=w*(.04*tow.reach-.084*tow.haul);
      palm.position.y-=w*.005*tow.haul;
    }
    palm.quaternion.copy(angle);
    // Relax at rest, spread for the reach, close towards the palm.
    const curl=grasp+.53*(1-t)*(1-grasp);
    digits.morphTargetInfluences[0]=w?curl+w*(.67+.22*tow.power+.11*tow.rush-curl):curl;
    const k=paddle ? (free ? 1:paddle.weight) : 0;
    palm.morphTargetInfluences[0]=k;
    digits.morphTargetInfluences[1]=k;
    elbow.set(-.31*side,-.34,.055);
    top.set(0,1,0).applyQuaternion(cam.quaternion);
    if(k){
      const {sign,drive,sweep,weight}=paddle;
      // In eye space, point down the arm, not around the camera's
      // vertical axis. Leave enough room for the thumb in portrait.
      const width=reachWidth(cam);
      const x=side*.237+.143*sweep-.023*sign;
      const y=-.178+.038*drive-.027*side*sweep;
      elbow.x-=.078*weight*sweep;
      target.set(-side*max(.093,side*x*width),y-(free ? .53*(1-weight):0),-.512-.082*drive);
      link.subVectors(target,elbow);
      link.y-=.104+.019*drive; // relaxed wrist, slightly cupped
      link.normalize().multiplyScalar(-side);

      // The mirrored mesh reverses X only. Build both hands from the
      // finger axis, pad normal and thumb edge, in that order. Press
      // broadside against travel, then slice back nearly palm-down.
      const roll=sign*.76*(.5+.5*drive)**2-.10*side;
      pad.set(-sin(roll),-cos(roll),0);
      across.crossVectors(link,pad).normalize();
      pad.crossVectors(across,link).normalize();
      rotation.setFromRotationMatrix(frame.makeBasis(link,pad,across));
      const relative=inverse.copy(parent.quaternion).invert().multiply(cam.quaternion);
      rotation.premultiply(relative);
      if(free)palm.quaternion.copy(rotation);
      else{
        // Don't slerp straight across the half-turn between an upturned
        // grip and a downward paddle. Always pass through thumb-up.
        halfway.setFromRotationMatrix(frame.makeBasis(
          link.set(0,0,1),pad.set(1,0,0),across.set(0,1,0))).premultiply(relative);
        if(k<.5)palm.quaternion.slerp(halfway,2*k);
        else palm.quaternion.copy(halfway).slerp(rotation,2*k-1);
      }
      target.applyQuaternion(cam.quaternion).add(cam.position);
      palm.position.lerp(parent.worldToLocal(target),k);
      digits.morphTargetInfluences[0]*=1-k;
      // Keep the watch on the back of the wrist through pronation.
      top.lerp(pad.set(0,-1,0).applyQuaternion(palm.quaternion).applyQuaternion(parent.quaternion),k);
    }
    palm.getWorldPosition(contact);
    if(look.model){
      const length=look.kit?.085:.097;
      wrist.set(.78*length*(1-k)+.104*k,-.037+.008*k,-.62*length*(1-k));
    }else wrist.set(.068+.036*k,-.036+.007*k,-.073*(1-k));
    palm.localToWorld(wrist);
    if(w){
      elbow.x-=w*(.115*tow.haul+.058*tow.side);
      elbow.y+=w*(.1*tow.lift-.075*tow.haul+.063*tow.rush);
      elbow.z-=w*(.19*tow.reach-.05*tow.haul);
    }
    elbow.applyQuaternion(cam.quaternion).add(cam.position);
    link.subVectors(wrist,elbow);
    // Roll with the forearm without the half-turn at a camera pole.
    link.normalize();
    across.crossVectors(top,link).normalize();
    top.crossVectors(link,across).normalize();
    sleeve.quaternion.setFromRotationMatrix(frame.makeBasis(across,top,link));
    parent.worldToLocal(wrist);
    sleeve.position.copy(wrist);
    sleeve.quaternion.premultiply(inverse.copy(parent.quaternion).invert());
    const shoulder=elbow.set(-.213*side,-.225,.045).applyQuaternion(cam.quaternion).add(cam.position);
    handRotation.copy(palm.quaternion).multiply(cup.setFromAxisAngle(vertical,.67*(1-k))).multiply(padFrame);
    if(look.model){
      // The support palm faces the rail, opposite the swimming pose.
      // Take the sleeve's roll from the hand, not the horizon, so the
      // wrist doesn't collapse during the half-turn into a stroke.
      top.set(0,1,0).applyQuaternion(handRotation);
      link.set(0,0,1).applyQuaternion(sleeve.quaternion);
      across.crossVectors(top,link).normalize();
      top.crossVectors(link,across);
      sleeve.quaternion.setFromRotationMatrix(frame.makeBasis(across,top,link));
    }
    limb.update(look,parent.worldToLocal(shoulder),.258+.018*(paddle?.drive||0),
      digits.morphTargetInfluences[0],handRotation);
  }
  animate.dispose=limb.dispose;
  return animate;;
}
export class TideFX {
  constructor(scene){
    this.root=new THREE.Group();this.root.name='Tideglass';
    this.shell=piece('shell');this.dart=piece('dart');this.right=piece('right');
    this.cloud=mist();this.burst=-100;this.release=-100;
    this.cord=new Filament();this.hand=new V();this.out=new V();
    this.lens=sightGlass();
    this.shell.add(this.right,this.lens);
    this.glove=glove(this.shell);
    this.trigger=viewArm(this.shell,1,[[this.right,()=>piece('bareRight').geometry]]);
    this.triggerRotation=new THREE.Quaternion().setFromAxisAngle(new V(0,0,1),PI/2);
    this.trigger.sleeve.position.set(-.047,-.068,-.098);
    this.trigger.sleeve.rotation.set(-.6,.44,0,'YXZ');
    this.support=new V();this.loadAxis=new THREE.Quaternion();
    this.twist=new THREE.Quaternion();this.arc=new THREE.Euler();this.contact=new V();
    this.waiting=new V();this.airAt=new V();this.wasMoving=false;
    this.mount={B:new V(),T:new V(),F:new V(),normal:new V(),side:new V(),
      frame:new THREE.Matrix4(),rail:new THREE.Quaternion()};
    this.root.add(this.shell,this.dart,this.cord.mesh,this.cloud);scene.add(this.root);
    this.root.visible=false;
  }
  hit(line,t){
    this.burst=t;this.cloud.position.copy(line.end);
    this.cloud.material.uniforms.size.value=min(1.9,.46+line.f.span*.48);
  }
  unhook(t){
    if(!this.cord.mesh.visible)return;
    this.release=t;this.loose=this.cord.nodes.map(v=>v.clone());
  }
  shoulder(chars,index,rack) {
    const {B,T,F,frame,rail,normal,side}=this.mount;
    if(!chars.diveHand?.(index,B,'B') || !chars.diveHand(index,T,'T') || !chars.diveHand(index,F,'F'))return false;
    // Positive roll takes the long end outboard, never through the mask.
    T.sub(B).normalize();F.sub(B).normalize();
    normal.crossVectors(T,F).normalize();
    side.crossVectors(normal,T).normalize();
    const turn=rack.swing*PI;
    axis.copy(T).multiplyScalar(cos(turn)).addScaledVector(side,sin(turn));
    side.crossVectors(normal,axis).normalize();
    rail.setFromRotationMatrix(frame.makeBasis(side,normal,axis));
    this.shell.position.lerp(B,1-rack.grip);
    this.shell.quaternion.slerp(rail,1-rack.present);
    return true;
  }
  // A change of direction briefly crosses zero velocity. Feather through
  // it instead of twisting back onto the gun and immediately letting go.
  stroke(fp,diver,dt){
    const side=fp ? diver.pose.fins?.side||0 : 0;
    const beat=scull(side,diver.phase);
    const w=beat?.weight||0;
    const reversing=side*this.lastSide<0;
    if(side)this.lastSide=side;
    if(!fp || w>=(this.open||0)){
      this.open=w;this.pause=.17;
    }else if(reversing){
      this.pause=.17;
    }else if((this.pause-=dt)<=0)this.open=max(w,this.open-dt*4.6);
    if(!this.open)return null;
    const hand=beat||scull(1,diver.phase);
    const amount=min(1,Math.abs(side)/.84);
    hand.sign*=amount;hand.sweep*=amount;hand.weight=this.open;
    return hand;
  }
  freeStroke(beat,cam,diver,app) {
    const visible=beat && diver.local && app.player?.active && app.player.swim && !app.player.surfacing && !app.diveHunt?.watching;
    const weight=visible && beat.weight*(1-(diver.pose.rack?.reach||0));
    if(this.arms)this.arms.visible=weight>.001;
    if(!(weight>.001))return false;
    if(!this.arms){
      this.arms=new THREE.Group();
      this.arms.name='Scull';
      this.pair=[glove(this.arms),glove(this.arms,-1)];
      this.root.add(this.arms);
    }
    this.arms.position.copy(cam.position);
    this.arms.quaternion.copy(cam.quaternion);
    const {sweep,drive,sign}=beat,rest=handoff(1);
    const look=armLook(app,diver);
    this.pair[0](true,cam,rest,this.twist,this.contact,null,{sign,sweep,drive,weight},look,true);
    this.pair[1](true,cam,rest,this.twist,this.contact,null,{sign,sweep:-sweep,drive:-drive,weight},look,true);
    return true;
  }
  attackWake(app,diver,fp){
    const m=diver.pose.melee, air=app.stage.bubbles;
    if(!air?.armWake || !m || (m.action!=='punch' && m.action!=='slash' && m.action!=='stab') ||
       diver.body.distanceToSquared(app.stage.camera.position)>16**2){
      if(this.wake)this.wake.side=null;
      return;
    }
    const s=this.wake??={frame:new THREE.Matrix4(),from:new V(),to:new V(),along:new V()};
    const chars=app.agents?.chars;
    if(fp){
      const grip=m.side==='R'?this.close.right:this.close.left;
      grip.updateWorldMatrix(true,false);
      s.frame.copy(grip.matrixWorld);
    }else if(!chars?.suits?.meleeMount?.(diver.index,m.side,s.frame) &&
             !chars?.meleeMount?.(diver.index,m.side,s.frame)){
      s.side=null;return;
    }
    s.to.setFromMatrixPosition(s.frame);
    s.along.setFromMatrixColumn(s.frame,2).normalize();
    // Never join one arm, camera or attack to another with a long streak.
    if(s.side===m.side && s.fp===fp && s.u<m.u){
      const w=diver.local?app.player.wet:app.terrain.ground.water(s.to.x,s.to.z);
      air.armWake(w,s.from,s.to,s.along,s.u,m.u,m.action==='slash',fp);
    }
    s.side=m.side;s.fp=fp;s.u=m.u;s.from.copy(s.to);
  }
  draw(app,diver,on,t,dt){
    const {line,pose}=diver,{shell,dart,hand,cord,cloud}=this;
    // Switch on the same frame as the suit and chest lamp, not one
    // frame earlier: otherwise the lamp floats in front of the mask.
    const cam=app.stage.camera,fp=(diver.local || app.diveHunt?.watching===diver) && (pose.tow?.lock || pose.sight || pose.melee ? app.cam.fpK>=.6 : app.cam.fpK>.53);
    const age=t-this.burst;
    cloud.visible=age<2.8;cloud.material.uniforms.age.value=age;
    const {rack}=pose;
    const beat=this.stroke(fp,diver,dt);
    if(pose.melee && !this.close)this.close=new CloseFX(app.stage.scene);
    this.close?.draw(app,diver,fp,t,dt);
    this.attackWake(app,diver,fp);
    const free=this.freeStroke(pose.melee?null:beat,cam,diver,app);
    const moving=!!rack && rack.draw>0;
    const carried=!!rack && (diver.local?app.player?.diving&&!app.player.surfacing:diver.diving && cam.position.distanceToSquared(diver.body)<42**2);
    const show=carried ? !fp||rack.present>0 : !!on&&!rack;
    this.root.visible=show||free||cloud.visible||t-this.release<.62;
    shell.visible=dart.visible=show;
    dart.scale.z=1;
    const reload=rack ? pose.reload : clamp(1-(line.ready-t)/1.19);
    const dip=sin(PI*reload),recoil=pose.kick||0;
    const tow=pose.tow,w=tow?.weight??0;
    const sight=tow ? 0 : pose.sight||0;
    const glass=this.lens.material.uniforms;
    this.lens.visible=fp;
    glass.focus.value=fp ? clamp((sight-.84)/.16) : 0;
    glass.acquired.value=app.diveHunt?.aim ? 1 : 0;
    const inHand=line.state==='idle';
    if(show){
      const direction=axis.copy(diver.dir);
      if(fp){
        hand.set(.128+.017*sin(t*2),-.108+.008*cos(t*3)-.043*dip,-.338+.067*recoil+.024*dip)
          .applyQuaternion(cam.quaternion).add(cam.position);
      }else if(!app.agents.chars.diveHand?.(diver.index,hand)){
        hand.copy(diver.body).addScaledVector(direction,.79);
        hand.x-=.21*cos(diver.yaw);hand.z+=.21*sin(diver.yaw);hand.y-=.13;
      }
      shell.position.copy(hand);
      if(!inHand && line.end && aim.copy(line.end).distanceTo(hand)>.55)
        direction.lerp(aim.sub(hand).normalize(),.8).normalize();
      else if(fp)direction.lerp(aim.copy(cam.position).addScaledVector(direction,4.7).sub(hand).normalize(),.92).normalize();
      const motion=handoff(reload);
      shell.rotation.set(-Math.asin(Math.max(-1,min(1,direction.y)))-recoil*.108+.24*dip,
        Math.atan2(direction.x,direction.z)+(fp?0:motion.turn),(fp?0:motion.bank)-.63*dip,'YXZ');
      if((sight || w && tow.lock) && !fp && app.agents.chars.diveHand?.(diver.index,this.support,'L')){
        // Once both palms close, they DEFINE the prop's long axis. The
        // hip, shoulder, elbows and prop cannot swivel independently.
        const v=this.support.sub(hand);
        if(v.lengthSq()>.0025){
          this.loadAxis.setFromEuler(this.arc.set(-Math.atan2(v.y,Math.hypot(v.x,v.z)),
            Math.atan2(v.x,v.z),tow?.roll||0,'YXZ'));
          const hold=sight||w;
          shell.quaternion.slerp(this.loadAxis,hold*hold*(3-2*hold));
        }
      }
      if(!fp && rack && rack.draw<.99){
        const mounted=this.shoulder(app.agents.chars,diver.index,rack);
        if(!mounted && !moving)shell.visible=false;
      }
      if(!fp && rack?.present>0)app.agents.chars.suits?.fitTool?.(diver.index,shell,rack.present,sight||w);
      // Keep the usual launch anchor in the hip pose. While aiming the
      // sight and both grips move inboard together with the emitter.
      this.out.set(0,.055,.715).applyQuaternion(shell.quaternion).add(hand);
      if(fp){
        const width=min(1,cam.aspect*.73);
        shell.position.set((.163+.005*sin(t*2))*width,-.122+.004*cos(t*3)-.043*dip,-.427+.042*recoil+.02*dip);
        let tilt=-.049+.21*dip-.09*recoil,pan=.147*width,bank=-.52*dip;
        if(w){
          const {reach,haul,side,roll,lift,rush,power,phase}=tow;
          const tremor=.005*power*sin(phase*5.3);
          // The run stretches both arms, recovery brings the rear glove
          // back toward the mask. Leave room above the tip for the line.
          shell.position.x+=w*width*(.017-.041*side+.029*haul);
          shell.position.y+=w*(-.022+.025*rush-.022*haul+.036*lift+tremor);
          shell.position.z+=w*(.091*haul-.099*reach);
          tilt+=w*(.048-.027*rush+.052*haul-.06*lift-tremor);
          pan+=w*width*(-.098+.058*side-.041*haul);
          bank+=w*(roll+.13*haul+.024*rush+tremor);
        }
        if(sight){
          // Move the whole prop with the gripping hands. In the settled
          // pose the optical centre coincides with the actual camera ray.
          shell.position.lerp(this.waiting.set(0,-scopeY,-.363),sight);
          tilt*=1-sight;pan*=1-sight;bank*=1-sight;
        }
        if(rack && rack.present<1){
          const out=1-rack.present;
          shell.position.x+=.36*width*out;
          shell.position.y-=.52*out*out;
          shell.position.z+=.17*out;
          tilt+=.61*out;pan-=.62*out;bank-=.88*out;
        }
        shell.position.applyQuaternion(cam.quaternion).add(cam.position);
        shell.quaternion.setFromEuler(this.arc.set(tilt,PI+pan,bank,'YXZ')).premultiply(cam.quaternion);
      }
      this.right.visible=fp;
      this.twist.setFromEuler(this.arc.set(-.12*(1-motion.lift)+.33*(motion.lift-motion.press),
        -.34*(1-motion.sweep),0,'YXZ'));
      const contact=this.contact;
      if(w){
        this.loadAxis.setFromEuler(this.arc.set(-.07+.17*tow.haul,-.16-.12*tow.side,.12*tow.haul,'YXZ'));
        this.twist.slerp(this.loadAxis,w);
      }
      if(sight)this.twist.slerp(this.loadAxis.setFromEuler(this.arc.set(-.2,-.41,-.11,'YXZ')),sight);
      const paddle=pose.paddle>.001 && beat;
      if(paddle)paddle.weight*=pose.paddle*(1-sight)*(1-w);
      const look=fp&&armLook(app,diver);
      this.glove(fp,cam,motion,this.twist,contact,tow,paddle,look);
      this.trigger.cuff.visible=this.trigger.sleeve.visible=fp;
      if(fp){
        const shoulder=this.waiting.set(.21,-.23,.045).applyQuaternion(cam.quaternion).add(cam.position);
        const grip=this.trigger.sleeve;
        grip.rotation.set(-.6,.44,look.model?PI/2:0,'YXZ');
        if(look.model)grip.position.set(-.037,-.058,look.kit?-.086:-.098);
        else grip.position.set(-.047,-.068,-.098);
        this.trigger.update(look,shell.worldToLocal(shoulder),.236,.94,this.triggerRotation);
      }
      // The art ends before the simulation anchor. Embed the first
      // visible segment in the actual nose, in both views.
      tip.set(0,.015,.641).applyQuaternion(shell.quaternion).add(shell.position);
      if(fp && sight && inHand)this.out.lerp(tip,sight);
      // Cosmetic entrainment from the animated prop. Only the first
      // movement makes a puff; a thin disturbance stays in world space.
      const air=app.stage.bubbles;
      if(air && !inHand){
        const w=diver.local ? app.player.wet : app.terrain.ground.water(hand.x,hand.z);
        if(!this.wasMoving){
          air.shed(w,shell.position,tip,true);
          this.airAt.copy(tip);
        }
        if(recoil>0 && line.end)air.shed(w,this.airAt,line.end);
        if(line.end)this.airAt.copy(line.end);
      }
      if(inHand){
        const transfer=!rack||reload>0;
        const carry=transfer && reload<.775 && (fp || app.agents.chars.diveHand?.(diver.index,contact,'L'));
        dart.visible=transfer && (!fp || reload>.046) && (!!carry || reload>=.775);
        if(rack && rack.draw<1){
          dart.scale.z=rack.present;
          dart.visible&&=rack.present>.01;
        }
        dart.position.set(0,.057,.135+.69*dart.scale.z).applyQuaternion(shell.quaternion).add(shell.position);
        dart.quaternion.copy(shell.quaternion);
        if(carry && dart.visible){
          // Attach to the animated palm, not the camera or a timer-based
          // floating offset. Hold contact while the character turns.
          dart.quaternion.multiply(this.twist);
          if(fp && motion.pickup<1){
            // Open palm faces up. Keep the incoming glow above the pad
            // in glove space even if the player is looking up or down.
            const ease=1-motion.pickup;
            contact.add(this.waiting.set(0,.034*ease,-1.06*ease*ease).applyQuaternion(dart.quaternion));
          }else if(!fp && motion.take<1){
            // Start alongside the diver's hip rather than in open water.
            const q=this.twist.setFromEuler(this.arc.set(pose.tilt||0,diver.yaw+motion.turn,motion.bank,'YXZ'));
            const wait=this.waiting.set(.206,-.05,.166).applyQuaternion(q).add(diver.body);
            contact.lerp(wait,1-motion.take);
            dart.quaternion.slerp(q,1-motion.take);
          }
          const held=aim.set(0,0,.68).applyQuaternion(dart.quaternion).add(contact);
          dart.position.lerp(held,1-motion.pass);
        }
      }else{
        const p=aim.copy(line.end),feed=axis.subVectors(p,hand).normalize();
        dart.position.copy(p).addScaledVector(feed,line.f?.tide?.21:.06);
        dart.quaternion.setFromUnitVectors(Z,feed);
        const tail=aim.copy(dart.position).addScaledVector(feed,-.69);
        if(tail.distanceTo(hand)<.53)cord.mesh.visible=false;
        else {
          if(this.wasFirst!==fp)cord.mesh.visible=false;
          this.wasFirst=fp;
          const tension=tow?.lock ? .51+.37*tow.power+.1*tow.rush : .88;
          cord.move(tip,tail,dt,t,line.state==='tow'?tension:line.state==='retrieve'?.74:.33);
          cord.mesh.material.opacity=1;
          this.release=-100;
        }
      }
    }
    this.wasMoving=on && !inHand;
    if(!on||inHand){
      const age=t-this.release;
      cord.mesh.visible=age<.62;
      if(cord.mesh.visible){
        cord.mesh.material.opacity=1-age/.62;
        this.loose.forEach((v,i)=>{
          const p=this.loose[Math.min(24,i+Math.floor(age*22))];
          cord.pos.setXYZ(i,p.x+.08*sin(i+age*5),p.y+.46*age,p.z);
        });
        cord.pos.needsUpdate=true;
      }
    }
    if(cord.mesh.visible)cord.face(cam,app.stage.renderer.domElement.height);
  }
  dispose(){
    this.close?.dispose();
    this.trigger.dispose();this.glove.dispose();
    for(const hand of this.pair??[])hand.dispose();
    this.root.removeFromParent();this.cloud.geometry.dispose();this.cloud.material.dispose();
    this.lens.geometry.dispose();this.lens.material.dispose();
    this.cord.mesh.geometry.dispose();this.cord.mesh.material.dispose();
  }
}
