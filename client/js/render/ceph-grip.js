// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as T from 'three';
import { spine,sleeve,sleeveBack,sleeveRadius } from './octopus-arms.js';
import { waistRadius } from './swim-waist.js';
import { wetSkin } from './animal-light.js';
import { nativeOctopus,takeArm,fitOctopusSleeve } from './cephalopod.js';

const {sin,cos,PI,min,max}=Math;
const vec=()=>new T.Vector3();
const ease=(a,b,v)=>T.MathUtils.smoothstep(v,a,b);
const posture=new T.Euler();
// Measurements in spans. The long squid swim mantle-first (-Z crown);
// Dumbo and the little resident squid carry their mouths under the bell.
const forms={
  // Fallback geometry only. Veil.glb has its own underside mouth and arms.
  octopus:{z:.049,y:-.112,tilt:1.15,jaw:.017,arm:.024,skin:0xb6654d,palm:0xf2ad89,count:4},
  dumbo:{z:.205,y:-.304,jaw:.112,arm:.055,skin:0xe86150,palm:0xffbd8a,count:2,tilt:.62},
  squid:{z:.134,y:-.17,jaw:.085,arm:.046,skin:0x7136b8,palm:0x88e2de,count:2,tilt:.77},
  squidreef:{z:-.23,y:-.059,jaw:.089,arm:.046,skin:0xc68365,palm:0xf6c8a2,count:2},
  cuttle:{z:.344,y:-.034,jaw:.069,arm:.038,skin:0xc36636,palm:0xffdc94,count:2},
  'giant-squid':{z:-.06,y:-.003,jaw:.022,arm:.008,skin:0x8f2832,palm:0xdd7663,count:4},
  abyssalsquid:{z:-.19,y:-.013,jaw:.047,arm:.021,skin:0xae3b64,palm:0xf69b91,count:2}
};
const attacking=b=>!b.dead && (b.mode==='wind'||b.mode==='rush'||b.mode==='wrap'||b.mode==='release');
function form(f){
  return forms[f.giant && f.species==='squid'?'giant-squid':f.species];
}
function orientation(f){
  return posture.set(f.pitch??f.posePitch??0,f.yaw||0,f.roll??f.bank??f.poseBank??0,'YXZ');
}
export const mantleFirst=f=>form(f)?.z<0;
const mouth=vec();
export function beakPoint(f){
  const spec=form(f);
  if(!spec)return {x:f.x,y:f.y,z:f.z};
  if(f.species==='octopus' && f.oral)mouth.copy(f.oral);
  else mouth.set(0,spec.y,spec.z);
  mouth.multiplyScalar(f.span*(f.fade??1)).applyEuler(orientation(f)).add(f);
  return {x:mouth.x,y:mouth.y,z:mouth.z};
}

// Revolved cross-sections: the raised china rim and dark pit of a sucker,
// the pleated oral disc, and two opposing horn sheaths with hooked tips.
function lathe(rows,sides,hook=false){
  const geometry=new T.LatheGeometry(rows.map(([r,y])=>new T.Vector2(r,y)),sides);
  const color=[],p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const [,y,paint,bend]=rows[i%rows.length];
    new T.Color(paint).toArray(color,3*i);
    if(hook){
      // Flatten the cutting faces and taper into a recurved horn, not a
      // round bullet pointing straight at the lens. Keep a dark outer cap.
      const x=p.getX(i),z=p.getZ(i);
      p.setXYZ(i,.86*x,bend+z*(z<0?.44:.7),y-.32*x*x);
    }
  }
  geometry.setAttribute('color',new T.Float32BufferAttribute(color,3));
  if(hook)geometry.computeVertexNormals();
  return geometry;
}
function fittings(){
  const material=wetSkin(new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:.41}));
  const cup=lathe([[.3,0,0xc57865],[.36,.31,0xe9ab90],[.46,.43,0xffdfbd],
    [.32,.5,0xffefd7],[.21,.37,0xb05f57],[0,.32,0x672c41]],9);
  const disc=lathe([[0,-2.55,0x641d35],[.83,-1.86,0x902d42],[.98,-1.35,0x9e3842],[1,-.95,0x813238],
    [.92,-.86,0xb05b46],[.84,-.79,0xd18363],[.79,-.835,0x91383c],[.72,-.89,0x621c2a],
    [.66,-.92,0x732033],[.6,-1,0x411128],[.43,-1.08,0x260d17],[0,-1.18,0x110910]],72);
  // LatheGeometry revolves around Y; the mouth opens down local +Z.
  // Flute the rim and recess the throat behind the opposing mandibles.
  disc.rotateX(PI/2);
  const ring=disc.attributes.position;
  for(let i=0;i<ring.count;i++){
    const x=ring.getX(i),y=ring.getY(i);
    const a=Math.atan2(y,x),fold=cos(18*a+1.8*Math.hypot(x,y));
    const shape=1+.035*fold+.013*sin(7*a);
    ring.setXYZ(i,.91*x*shape,y*shape,ring.getZ(i)+.059*fold*Math.hypot(x,y));
    const paint=disc.attributes.color,gain=.75+.24*fold;
    paint.setXYZ(i,gain*paint.getX(i),gain*paint.getY(i),gain*paint.getZ(i));
  }
  disc.computeVertexNormals();
  const beak=lathe([[.44,0,0x160e12,.28],[.54,.33,0x281921,.34],[.51,.58,0x402328,.35],
    [.43,.78,0x643526,.33],[.37,.91,0x503024,.28],[.23,1.04,0x9b5a35,.19],
    [.121,1.105,0xba8049,.056],[.064,1.132,0xecd3a3,-.048],[0,1.096,0xf5ddb3,-.154]],28,true);
  return {material,cup,disc,beak};
}

const shaft=24,steps=44,sides=12,split=20;
const taper=u=>.035+.965*(1-u)**1.55;
const center=vec(),axis=vec(),right=vec(),up=vec(),front=vec(),base=vec(),goal=vec(),sample=vec();
const tangent=vec(),under=vec(),across=vec(),n=vec(),p=vec(),matrix=new T.Matrix4();
const cuff=vec(),cuffAxis=vec(),sleeveTarget=vec();
const row=[-.47,.47],single=[0];
function along(points,u,out){
  const v=u*(points.length-1),i=min(points.length-2,Math.floor(v));
  return out.lerpVectors(points[i],points[i+1],v-i);
}
function armMesh(spec,index,material){
  const g=new T.BufferGeometry(),faces=[],colors=[];
  const skin=new T.Color(spec.skin),palm=new T.Color(spec.palm),hue=new T.Color();
  for(let i=0;i<=steps;i++)for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides;
    if(i<steps)faces.push(a,b,a+sides,b,b+sides,a+sides);
    // Pale oral stripe; irregular mottling breaks up the dorsal surface.
    const patch=sin(i*2.1+j*1.7+index)*cos(i*.63-j*3.1);
    hue.copy(skin).lerp(palm,ease(.14,.91,cos(2*PI*j/sides))).multiplyScalar(.89+.24*patch);
    hue.toArray(colors,a*3);
  }
  g.setIndex(faces);
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  for(const key of ['position','normal']){
    g.setAttribute(key,new T.BufferAttribute(new Float32Array(colors.length),3).setUsage(T.DynamicDrawUsage));
  }
  const mesh=new T.Mesh(g,material);
  mesh.frustumCulled=false;
  mesh.name='gripping arm '+(index+1);
  return {mesh,line:Array.from({length:steps+1},vec),index};
}

// Transport the oral stripe around the bend instead of rolling each ring
// independently. Both rows of cups are placed in that moving frame.
function surface(arm,cups,width,target,oneRow){
  const {line,index,mesh,cut}=arm;
  const {position,normal}=mesh.geometry.attributes;
  const side=index%2?-1:1;
  under.copy(right).multiplyScalar(-side);
  for(let i=0;i<=steps;i++){
    const point=line[i],u=i/steps;
    tangent.subVectors(line[min(steps,i+1)],line[max(0,i-1)]);
    if(tangent.lengthSq()<1e-12)tangent.copy(axis);
    tangent.normalize();
    if(!cut && i>=shaft && target){
      n.subVectors(target,point);
      n.addScaledVector(cuffAxis,-n.dot(cuffAxis)).normalize();
      under.lerp(n,.46);
    }
    across.crossVectors(tangent,under);
    if(across.lengthSq()<1e-8)across.crossVectors(tangent,Math.abs(tangent.dot(axis))<.8?axis:right);
    across.normalize();
    under.crossVectors(across,tangent);
    let r=width*(cut ? (1-.42*u)*(1-ease(.91,1,u)) : taper(u));
    // A full-size fallback arm is wider than the sleeve. Taper it before
    // the bend, leaving space for the two rows of suckers inside the coil.
    if(arm.fit){
      const w=max(0,(i-shaft)/(steps-shaft));
      r+=(.03-.023*w-r)*arm.fit*ease(shaft-10,shaft,i);
    }
    for(let j=0;j<sides;j++){
      const a=j*2*PI/sides,k=i*sides+j;
      n.copy(under).multiplyScalar(cos(a)).addScaledVector(across,sin(a));
      p.copy(point).addScaledVector(n,r);
      position.setXYZ(k,p.x,p.y,p.z);
      normal.setXYZ(k,n.x,n.y,n.z);
    }
    if(i<2 || i>steps-2 || i%(cut?6:2))continue;
    for(const a of oneRow?single:row){
      n.copy(under).multiplyScalar(cos(a)).addScaledVector(across,sin(a));
      p.copy(point).addScaledVector(n,.83*r);
      matrix.makeBasis(tangent,n,sample.crossVectors(tangent,n)).scale(sample.setScalar(r)).setPosition(p);
      cups.setMatrixAt(cups.count++,matrix);
    }
  }
  position.needsUpdate=normal.needsUpdate=true;
}

// Preserve the last intact pose in world space: the loose end must not
// follow either the diver or a retreating animal after the blade lands.
function sever(arm,parent,t){
  const {mesh}=arm;
  arm.cut=true;
  const loose=mesh.visible?mesh.geometry.clone():null;
  const {color}=mesh.geometry.attributes;
  for(let i=color.count-3*sides;i<color.count;i++)color.setXYZ(i,.39,.037,.048);
  color.needsUpdate=true;
  if(!loose)return;
  arm.cutAt=t;
  arm.before=arm.line.slice(0,split+1).map(p=>p.clone().add(parent.position));
  const piece=arm.piece=new T.Mesh(loose,mesh.material);
  piece.geometry.setDrawRange(split*sides*6,(steps-split)*sides*6);
  piece.name='released tip';
  piece.position.copy(parent.position);
  piece.userData.origin=parent.position.clone();
  parent.parent.add(piece);
}
function remove(mesh){
  mesh.removeFromParent();
  mesh.geometry.dispose();
}
function recoil(arm,t,width){
  const loose=arm.piece;
  if(!loose)return;
  const age=t-arm.cutAt;
  if(age>=.9){
    remove(loose);
    arm.piece=arm.before=null;
    return;
  }
  const sign=arm.index%2?-1:1;
  loose.rotation.set(age*.28,age*.45*sign,-age*.21);
  loose.scale.setScalar(1-ease(.42,.9,age));
  // Pivot around the cut, not the origin of the animal.
  p.subVectors(arm.before[split],loose.userData.origin).applyEuler(loose.rotation).multiplyScalar(loose.scale.x);
  loose.position.copy(arm.before[split]).sub(p).addScaledVector(right,sign*age*(.54+width));
  loose.position.y+=age*(.35-age*.83);
}

function reach(arm,spec,t,b,span,origin,dt,belt){
  const {index,line,native,cut}=arm;
  const s=index%2?-1:1,k=index>>1;
  const phase=b.phase||0,wind=b.mode==='wind',rushing=b.mode==='rush',release=b.mode==='release';
  const blend=wind?ease(0,.86,phase):release?1-ease(.06,1,phase):1;
  const lunge=wind?0:rushing?ease(0,.95,phase):release?1-ease(.05,.78,phase):1;
  const wrap=b.mode==='wrap'?ease(0,.27,phase):release?1-ease(0,.51,phase):0;
  const width=span*spec.arm*(1-.09*k);
  const length=span*(spec===forms.dumbo?.68:spec===forms.octopus?.4:.305);
  const beat=3.2*(b.dead?b.deathAt??0:t)+index*2.4;
  if(native)base.subVectors(native.points[0],origin);
  else{
    base.copy(right).multiplyScalar(s*width*(1.72+.6*k)).addScaledVector(front,-span*spec.jaw*1.4);
    base.addScaledVector(up,(k-.38)*width);
  }
  // Only a long feeding arm can bridge the extra distance to the hand.
  // Keep the other club bound to the body, including on camera changes.
  const hand=arm.hand??={center:vec(),axis:vec(),x:vec(),y:vec(),blend:0};
  const grab=!cut && index===1 && span>1.25 && sleeve(b,hand);
  hand.blend=cut?0:max(0,min(1,hand.blend+dt*(grab?2.3:-3.6)));
  const wHand=ease(0,1,hand.blend);
  arm.fit=spec===forms.octopus?wHand:0;
  cuff.copy(center);cuffAxis.copy(axis);
  if(wHand){
    cuff.lerp(sample.subVectors(hand.center,origin),wHand);
    cuffAxis.lerp(hand.axis,wHand).normalize();
  }
  // The contact patch stays in metres, independent of the attacker's
  // reach. Opposed arms wind around the suit in separate helical tracks.
  const openRadius=.345+width*.32-wrap*(.157+.036*phase+.011*sin(t*10));
  const track=s*.5+(spec.count>2?k%2?1:-1:0);
  const pitch=belt?.05:.08;
  const band=track*min(belt?.071:.128,width*.5+.05)-pitch*.5;
  const extent=min(4.56,1.2+length*2.8);
  for(let i=0;i<=steps;i++){
    const v=line[i],u=i/steps,h=min(1,i/shaft),w=max(0,(i-shaft)/(steps-shaft));
    const wave=sin(beat-6*u);
    if(cut){
      const age=t-(arm.cutAt??-10),jerk=age<.9?Math.exp(-age*5)*sin(19*age):0;
      v.copy(base).addScaledVector(front,length*(.27-.14*jerk)*u)
        .addScaledVector(right,length*s*(.16+.07*jerk)*sin(u*2))
        .addScaledVector(up,length*u*(.07*wave-.12+.28*jerk));
      if(arm.before)v.lerp(along(arm.before,u,sample).sub(origin),1-ease(0,.29,age));
      continue;
    }
    // Curl during wind-up. The web opens before the ends unroll.
    v.copy(base).addScaledVector(front,length*(.64*u+.24*sin(u*PI)))
      .addScaledVector(right,s*length*(.31*sin(PI*u)+.09*u+.041*u*wave))
      .addScaledVector(up,length*(u*(.05*wave-.17+.13*k)+.38*ease(.63,1,u)));
    if(lunge && b.target){
      const turn=.23+.14*wave+wrap*extent,theta=turn*w;
      sample.copy(right).multiplyScalar(s*cos(theta)).addScaledVector(up,s*sin(theta));
      const radius=belt?waistRadius(belt,sample)+width*taper(max(i,shaft)/steps)+.16*(1-wrap):openRadius;
      goal.copy(center).addScaledVector(sample,radius).addScaledVector(axis,band+pitch*w);
      if(i<shaft){
        // A bowed Hermite reach. Match the helix's tangent at the
        // contact point so the inside edge doesn't fold across itself.
        const arc=6.75*h*(1-h)**2,join=h*h*(1-h)*shaft/(steps-shaft);
        goal.lerp(base,1-h*h*(3-2*h));
        goal.addScaledVector(right,s*arc*(.36+.09*k+.05*wave)*length)
          .addScaledVector(up,arc*(.09*wave-.11+.21*k)*length-s*join*turn*radius)
          .addScaledVector(axis,-pitch*join);
      }
      if(wHand){
        const sweep=1.3+6.8*ease(.32,1,hand.blend);
        const r=arm.fit?sleeveRadius(w):.048+min(.063,width*.36)*(1-w);
        const back=arm.fit?sleeveBack(w):.147-.143*w;
        sleeveTarget.subVectors(hand.center,origin).addScaledVector(hand.axis,back)
          .addScaledVector(hand.x,r*cos(sweep*w)).addScaledVector(hand.y,r*sin(sweep*w));
        if(i<shaft){
          const bow=h*(1-h)**2*min(5,length),join=h*h*(1-h)*shaft/(steps-shaft);
          sleeveTarget.lerp(base,1-ease(0,1,h))
            .addScaledVector(hand.y,-sweep*r*join-bow)
            .addScaledVector(hand.x,.35*bow).addScaledVector(hand.axis,(arm.fit?sleeveBack(0)-sleeveBack(1):.143)*join);
        }
        goal.lerp(sleeveTarget,wHand);
      }
      v.lerp(goal,lunge);
    }
    if(blend<1){
      if(native)v.lerp(along(native.points,u,sample).sub(origin),1-blend);
      else v.lerp(base,1-blend);
    }
  }
  return width*(native || cut?1:blend);
}

class Grip {
  constructor(scene,parts){
    const {material,disc,beak,cup}=parts;
    this.root=new T.Group();
    this.root.name='cephalopod grip';
    scene.add(this.root);
    this.mouth=new T.Group();
    this.upper=new T.Mesh(beak,material);
    this.lower=new T.Mesh(beak,material);
    this.lower.scale.set(.86,-.84,.91);
    this.lower.position.z=this.upper.position.z=-1.06;
    this.mouth.add(new T.Mesh(disc,material),this.upper,this.lower);
    this.cups=new T.InstancedMesh(cup,material,8*steps);
    this.cups.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.cups.frustumCulled=false;
    this.root.add(this.mouth,this.cups);
    this.arms=[];
    this.material=material;
  }
  draw(f,spec,t,dt){
    const b=f.battle,span=f.span*(f.fade??1),cuts=min(8,b.severed||0);
    const active=attacking(b);
    // A subsequent attack can still use the next pair, even if both
    // original grippers were lost. Never grow back a cut arm on release.
    const spares=cuts>=spec.count && b.mode!=='release'?1:0;
    const count=active?min(8,max(cuts+spares,spec.count)):cuts;
    for(let i=0;i<count;i++){
      if(!this.arms[i]){
        const arm=this.arms[i]=armMesh(spec,i,this.material);
        arm.mesh.visible=false;
        this.root.add(arm.mesh);
      }
      const arm=this.arms[i];
      if(i<cuts && !arm.cut)sever(arm,this.root,t);
    }
    const origin=this.root.position.copy(beakPoint(f));
    front.set(0,0,Math.sign(spec.z)).applyEuler(orientation(f));
    if(b.mode!=='release')this.waist=b.diver?.waist?.();
    if(b.target)center.subVectors(this.waist?.center??b.target,origin);
    else center.copy(front).multiplyScalar(span*.25);
    // Optional diver spine direction for a banked or steeply pitched swim.
    if(this.waist)axis.copy(this.waist.axis);
    else spine(b,axis);
    if(axis.lengthSq()<.5)axis.copy(front);
    // Carry the frame through release, when the diver reference clears.
    // Looking along an animal's flank must not flip the coils by 180°.
    if(b.mode==='release' && this.lastAxis)axis.copy(this.lastAxis);
    (this.lastAxis??=vec()).copy(axis);
    right.set(1,0,0).applyEuler(orientation(f));
    if(this.lastRight)right.lerp(this.lastRight,Math.exp(-4*dt));
    if(right.lengthSq()<.01 || Math.abs(axis.dot(right.normalize()))>.96){
      right.set(0,1,0).applyEuler(orientation(f));
      if(Math.abs(axis.dot(right))>.96)right.set(1,0,0).applyEuler(orientation(f));
    }
    right.addScaledVector(axis,-right.dot(axis)).normalize();
    (this.lastRight??=vec()).copy(right);
    up.crossVectors(axis,right).multiplyScalar(Math.sign(spec.z));
    this.mouth.quaternion.setFromEuler(orientation(f));
    if(spec.z<0)this.mouth.rotateY(PI);
    if(spec.tilt)this.mouth.rotateX(spec.tilt);
    const close=b.mode==='wrap'?ease(.6,1,b.phase):0;
    const open=active?.122+.42*(.5+.5*sin(9*t))**.68*(1-close)+.26*sin(16*t)**2*close:0;
    this.upper.rotation.x=-open;
    this.lower.rotation.x=open*.93;
    this.mouth.scale.setScalar(spec.jaw*span*(1+.05*open));
    this.cups.count=0;
    for(const arm of this.arms){
      const i=arm.index;
      arm.mesh.visible=i<count;
      if(!arm.mesh.visible){arm.native?.restore();continue;}
      arm.native=takeArm(f,i);
      const width=reach(arm,spec,t,b,span,origin,dt,this.waist);
      if(width<1e-6){arm.mesh.visible=false;continue;}
      surface(arm,this.cups,width,b.target?cuff:null,spec===forms.dumbo);
      recoil(arm,t,width);
    }
    this.cups.instanceMatrix.needsUpdate=true;
  }
  dispose(){
    for(const arm of this.arms){
      arm.native?.restore();
      if(arm.piece)remove(arm.piece);
      remove(arm.mesh);
    }
    this.cups.dispose();
    this.root.removeFromParent();
  }
}

export class CephGrip {
  constructor(scene){
    this.scene=scene;
    this.grips=new Map();
  }
  draw(f,t,dt){
    const spec=form(f),b=f.battle;
    if(!spec || !b || !(f.span>0) || !(f.fade??1) || nativeOctopus(f))return;
    if(!b.severed && !attacking(b))return;
    let grip=this.grips.get(f);
    if(!grip || grip.battle!==b){
      grip?.dispose();
      grip=new Grip(this.scene,this.parts??=fittings());
      grip.battle=b;
      this.grips.set(f,grip);
    }
    grip.draw(f,spec,t,dt??1/60);
    grip.used=true;
  }
  fitSleeve(f,t){
    if(f?.species!=='octopus' || f.battle?.mode!=='wrap')return;
    const grip=this.grips.get(f);
    if(grip?.arms[1]?.fit){
      // The procedural fallback shares one cup buffer across all arms.
      // Rebuild that buffer at the current pose without advancing time.
      grip.draw(f,forms.octopus,t,0);
    }else fitOctopusSleeve(f,t);
  }
  end(){
    for(const [f,grip] of this.grips){
      if(grip.used)grip.used=false;
      else{
        grip.dispose();
        this.grips.delete(f);
      }
    }
    if(this.parts && !this.grips.size){
      for(const part of Object.values(this.parts))part.dispose();
      this.parts=null;
    }
  }
}
