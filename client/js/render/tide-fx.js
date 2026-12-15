// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Tideglass • an imaginary luminous fishing tool. +Z points away from the hand.
import * as THREE from 'three';
import { leftDigits } from './left-glove.js';
import { handoff } from './tide-handoff.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const {sin,cos,min,max,PI}=Math;
const V=THREE.Vector3,clamp=x=>max(0,min(1,x));
const dark=0x142737,boot=0x071521,brass=0xe39a40,ice=0x71edec,white=0xdfebdf,steel=0x688897;
const surface=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.24,emissive:0x07121f,emissiveIntensity:.46});
const shapes={};
function piece(key){
  if(shapes[key])return new THREE.Mesh(shapes[key],surface);
  const list=[];
  function add(g,color,x,y,z,a=0,b=0,c=0){
    g=g.index?g.toNonIndexed():g;
    g.rotateX(a);g.rotateY(b);g.rotateZ(c);g.translate(x,y,z);
    const rgb=new THREE.Color(color),n=g.attributes.position.count,cols=new THREE.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)cols.setXYZ(i,rgb.r,rgb.g,rgb.b);
    g.setAttribute('color',cols);list.push(g);
  }
  const lens=(col,x,y,z,w,h,d,a,b,c)=>add(new THREE.SphereGeometry(1,12,8).scale(w,h,d),col,x,y,z,a,b,c);
  const tube=(col,r,q,z0,z1,x=0,y=0)=>add(new THREE.CylinderGeometry(q,r,z1-z0,14),col,x,y,(z0+z1)*.5,PI/2);
  const rail=(col,x,y,z,w,h,d,a,b,c)=>add(new THREE.BoxGeometry(w,h,d),col,x,y,z,a,b,c);
  if(key==='shell'){
    lens(boot,0,.026,.143,.053,.044,.276);
    tube(dark,.032,.017,.24,.68,0,.026);
    for(const s of [-1,1]){
      lens(steel,.029*s,.029,.2,.031,.033,.235,0,-.048*s);
      lens(brass,.047*s,.038,.172,.016,.022,.19,0,-.053*s);
      tube(ice,.006,.004,.196,.63,.023*s,.047);
      lens(dark,s*.021,.03,.596,.016,.029,.097,0,-s*.09);
      for(let i=0;i<5;i++)rail(boot,.06*s,.036,.088+.024*i,.005,.027,.012,.37);
    }
    for(const z of [.38,.405,.585,.629])tube(z<.4||z>.6?brass:steel,.032,.031,z,z+.015,0,.03);
    lens(dark,0,-.018,.006,.025,.086,.034,-.28);
    lens(boot,0,-.011,.181,.048,.055,.059);
    for(const s of [-1,1]){
      add(new THREE.CylinderGeometry(.044,.044,.013,20),brass,s*.047,-.015,.18,0,0,PI/2);
      add(new THREE.CylinderGeometry(.031,.031,.015,20),dark,s*.049,-.015,.18,0,0,PI/2);
      lens(ice,s*.057,-.015,.18,.004,.014,.014);
    }
    rail(boot,0,.063,.085,.046,.016,.11);
    for(let i=0;i<3;i++)rail(ice,0,.072,.057+.025*i,.025,.005,.012);
  }else if(key==='dart'){
    tube(white,.007,.008,-.74,-.088);
    for(let j=0;j<3;j++)tube(brass,.009,.009,-.695+j*.046,-.673+j*.046);
    tube(ice,.022,.014,-.14,-.045);
    tube(white,.017,0,-.052,.018);
    for(const s of [-1,1])lens(brass,s*.013,0,-.1,.008,.008,.063,0,-s*.29);
  }else if(key==='palm'){
    // Heel, thenar pad and back of the left hand.
    lens(boot,.054,-.027,-.048,.037,.032,.058,0,-.4);
    lens(dark,.042,-.027,-.003,.033,.029,.063,0,-.24);
    lens(boot,.024,-.035,.001,.022,.018,.054);
    lens(dark,.048,-.012,.012,.025,.03,.043,0,-.27);
    lens(steel,.063,-.001,-.034,.011,.005,.024,-.28,-.3,.19);
  }else if(key==='sleeve'){
    tube(boot,.078,.045,-1,0);
  }else if(key==='cuff'){
    tube(steel,.053,.05,-.066,.004);
    tube(ice,.054,.053,-.038,-.024);
    rail(dark,.015,.043,-.031,.062,.026,.053,0,0,-.28);
    for(let i=0;i<3;i++)rail(ice,.018+i*.011,.055-i*.003,-.031,.006,.004,.029,0,0,-.28);
  }else{
    // Right glove.
    tube(boot,.074,.042,-.36,-.09,0,-.045);
    tube(steel,.054,.052,-.16,-.108,0,-.045);
    tube(brass,.055,.054,-.136,-.121,0,-.045);
    lens(dark,0,-.041,-.042,.043,.061,.079);
    for(let i=0;i<4;i++){
      lens(boot,0,-.003-i*.022,.012,.041,.016,.027);
      lens(steel,-.028,-.003-i*.022,.022,.009,.01,.014);
    }
    lens(dark,.034,-.014,-.01,.018,.019,.053,.24);
  }
  shapes[key]=mergeGeometries(list);return new THREE.Mesh(shapes[key],surface);
}

function mist(){
  const n=64,g=new THREE.BufferGeometry(),pos=new THREE.BufferAttribute(new Float32Array(n*3),3);
  for(let i=0;i<n;i++)pos.setXYZ(i,sin(i*43.16),cos(i*1.873),sin(i*7.13));
  g.setAttribute('position',pos);
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{age:{value:0},size:{value:1}},
    vertexShader:`
      uniform float age,size;
      varying float alpha,bubble,seed;
      void main(){
        seed=float(gl_VertexID);
        bubble=step(39.,seed);
        float f=fract(seed*.618);
        float k=age*(.68+.52*f);
        vec3 p=position*(.03+size*(1.-exp(-k*1.5))*(.05+.54*f));
        p.x+=k*(.11+.14*sin(seed*.5+k));
        p.y+=k*(.055+bubble*.68)+.067*cos(seed+age*3.);
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((bubble>.5?.018+.04*f:size*(.14+.31*f+.38*k))*690./max(.2,-mv.z),1.,168.);
        alpha=(1.-smoothstep(.07,1.97,k))*(bubble>.5?.74:.44);
      }`,fragmentShader:`
      varying float alpha,bubble,seed;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float r=length(p),k=1.-smoothstep(.02,.5,r);
        float rim=smoothstep(.29,.41,r)*(1.-smoothstep(.42,.5,r));
        float w=1.-smoothstep(.04,.49,r+.045*sin(19.*p.y+seed)*sin(19.*p.x));
        vec3 c=mix(vec3(.21,.002,.012),vec3(.65,.008,.023),fract(seed*.381));
        gl_FragColor=vec4(mix(c,vec3(.63,.93,1.),bubble),alpha*mix(w*w,rim*.62+k*.38,bubble));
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
const reachWidth=cam=>min(1,max(.4,cam.aspect*.84));
function glove(parent) {
  const palm=piece('palm'),digits=new THREE.Mesh(leftDigits(),surface);
  digits.name='left-glove-fingers';
  const sleeve=piece('sleeve'),cuff=piece('cuff');
  palm.add(digits);parent.add(palm,sleeve,cuff);
  const wrist=new V(),elbow=new V(),link=new V(),inverse=new THREE.Quaternion();
  return function animate(show,cam,pose,angle,contact){
    palm.visible=cuff.visible=sleeve.visible=show;
    if(!show)return;
    const {reach,lift,sweep,press,grasp,open,back,pickup}=pose;
    const t=reach*(1-back);
    // Reach out of frame, raise the glow in a broad arc, pause in
    // contact, then separate the fingers before drawing the wrist back.
    const x=(.385-.136*lift-.249*sweep)*reachWidth(cam)+.108*open;
    const y=.165+.16*lift-.07*sweep-.181*press+.054*open;
    const z=.136-.02*lift+.029*press-.042*open;
    // Sweep the whole wrist below the contact before the fingers close.
    const scoop=.26*min(1,reach*4)*(1-pickup);
    palm.position.set(.069+(x-.069)*t,-.067+(y+.067)*t-scoop,.266+(z-.266)*t);
    palm.quaternion.copy(angle);
    // Relax at rest, spread for the reach, close towards the palm.
    digits.morphTargetInfluences[0]=grasp+.48*(1-t)*(1-grasp);
    palm.getWorldPosition(contact);
    palm.localToWorld(wrist.set(.068,-.036,-.073));
    elbow.set(-.31,-.34,.055).applyQuaternion(cam.quaternion).add(cam.position);
    link.subVectors(wrist,elbow);
    sleeve.scale.z=link.length();
    sleeve.quaternion.setFromUnitVectors(Z,link.normalize());
    parent.worldToLocal(wrist);
    sleeve.position.copy(wrist);cuff.position.copy(wrist);
    sleeve.quaternion.premultiply(inverse.copy(parent.quaternion).invert());
    cuff.quaternion.copy(sleeve.quaternion);
  };
}
export class TideFX {
  constructor(scene){
    this.root=new THREE.Group();this.root.name='Tideglass';
    this.shell=piece('shell');this.dart=piece('dart');this.right=piece('right');
    this.cloud=mist();this.burst=-100;this.release=-100;
    this.cord=new Filament();this.hand=new V();this.out=new V();
    this.shell.add(this.right);
    this.glove=glove(this.shell);
    this.twist=new THREE.Quaternion();this.arc=new THREE.Euler();this.contact=new V();
    this.waiting=new V();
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
  draw(app,diver,on,t,dt){
    const {line,pose}=diver,{shell,dart,hand,cord,cloud}=this;
    const cam=app.stage.camera,fp=diver.local && app.cam.fpK>.53;
    const age=t-this.burst;
    cloud.visible=age<2.8;cloud.material.uniforms.age.value=age;
    this.root.visible=!!on||cloud.visible||t-this.release<.62;
    shell.visible=dart.visible=!!on;
    const reload=clamp(1-(line.ready-t)/1.19);
    const dip=sin(PI*reload),recoil=pose.kick||0,tug=pose.tug||0;
    const inHand=line.state==='idle';
    if(on){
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
        Math.atan2(direction.x,direction.z)+(fp?0:motion.turn),(fp?0:motion.bank)-.63*dip+.074*tug*sin(t*16),'YXZ');
      this.right.visible=fp;
      this.twist.setFromEuler(this.arc.set(-.24*(1-motion.lift)+.33*(motion.lift-motion.press),
        -.34*(1-motion.sweep),0,'YXZ'));
      const contact=this.contact;
      this.glove(fp,cam,motion,this.twist,contact);
      tip.set(0,.055,.715).applyQuaternion(shell.quaternion).add(hand);
      this.out.copy(tip);
      if(inHand){
        const carry=reload<.775 && (fp || app.agents.chars.diveHand?.(diver.index,contact,'L'));
        dart.visible=(!fp || reload>.046) && (!!carry || reload>=.775);
        dart.position.set(0,.057,.825).applyQuaternion(shell.quaternion).add(hand);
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
          cord.move(tip,tail,dt,t,line.state==='tow'?.88:line.state==='retrieve'?.74:.33);
          cord.mesh.material.opacity=1;
          this.release=-100;
        }
      }
    }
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
    this.root.removeFromParent();this.cloud.geometry.dispose();this.cloud.material.dispose();
    this.cord.mesh.geometry.dispose();this.cord.mesh.material.dispose();
  }
}
