// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { stream, clamp } from './ocean-habitat.js';
import { podPose } from './whale-routes.js';
import { marine } from './reef-light.js';
import { animalLight } from './animal-light.js';

const { sin, cos, sqrt }=Math;
function basis(p){
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(p.pitch,p.yaw,p.roll,'YXZ'));
}
function ease(a,b,x){
  const u=clamp((x-a)/(b-a),0,1);
  return u*u*(3-2*u);
}

// Sample the moving jaw plane in the school's fixed coordinate system.
// Both opening times and offsets correspond to the Blender Forage action.
export function mouthPath(s,feed){
  const p=podPose(s,0,feed.center);
  const rotation=basis(p), inverse=rotation.clone().invert();
  const center=new THREE.Vector3(0,-.044,.47).multiplyScalar(p.length).applyQuaternion(rotation).add(p);
  const steps=[];
  for(let i=-20;i<=20;i++){
    const sec=i*.1,q=podPose(s,0,feed.center+sec),rot=basis(q);
    const gape=ease(-1.85,-.45,sec)*(1-ease(.54,1.92,sec));
    const pos=new THREE.Vector3(0,.008-.052*gape,.497-.027*gape).multiplyScalar(q.length)
        .applyQuaternion(rot).add(q).sub(center).applyQuaternion(inverse);
    const local=rot.premultiply(inverse);
    steps.push({sec,gape,pos,
      right:new THREE.Vector3(1,0,0).applyQuaternion(local),
      up:new THREE.Vector3(0,1,0).applyQuaternion(local),
      ahead:new THREE.Vector3(0,0,1).applyQuaternion(local)});
  }
  return {center,rotation,steps,length:p.length};
}

// Crossing of the moving mouth, not distance from the whale's centre.
// Stored per krill once per encounter, so a camera cut cannot reset the bite.
const rel=new THREE.Vector3();
export function crossing(path,point,out){
  const {steps,length}=path;
  let l=0,r=steps.length-1;
  while(r-l>1){
    const m=(r+l)>>1, f=steps[m];
    if(rel.subVectors(point,f.pos).dot(f.ahead)>0)l=m;
    else r=m;
  }
  const a=steps[l],b=steps[r];
  rel.subVectors(point,a.pos);
  const front=rel.dot(a.ahead),x=rel.dot(a.right),y=rel.dot(a.up);
  rel.subVectors(point,b.pos);
  const back=rel.dot(b.ahead);
  const w=clamp(front/Math.max(.00001,front-back),0,1);
  const dx=x+(rel.dot(b.right)-x)*w,dy=y+(rel.dot(b.up)-y)*w;
  const gape=a.gape+(b.gape-a.gape)*w;
  const d2=(dx/(length*.054))**2+(dy/(length*(.001+.081*gape)))**2;
  const caught=front>=0 && back<=0 && gape>.16 && d2<1;
  const factor=caught?-.54:length*.082/Math.max(length*.028,sqrt(dx*dx+dy*dy));
  // Escape up and around the snout, or entrain in the inrushing water.
  out.copy(b.right).multiplyScalar(dx*factor).addScaledVector(b.up,dy*factor)
    .addScaledVector(b.ahead,length*(caught?-.039:.037));
  out.time=a.sec+.1*w;out.caught=caught;return out;
}

export function seedSchool(path,seed,positions,impulses){
  const r=stream(seed),p=new THREE.Vector3(),hit=new THREE.Vector3();
  const spread=path.length/32;
  const clusters=[];
  for(let i=0;i<17;i++){
    const u=r()*2-1;
    clusters.push([u*3+sin(10*u),sin(4*u)*1.18+r()-.5,4.75*u,r()*.75+.43]);
  }
  // Points are generated in the same order for both detail levels.
  const noise=()=>r()+r()+r()+r()-2;
  let catches=0;
  for(let i=0;i<positions.length/3;i++){
    const [x,y,z,d]=clusters[Math.floor(r()*clusters.length)];
    const core=r()<.43;
    p.set(core?noise()*4.3:x+noise()*2.1*d,core?noise()*2.75:y+noise()*1.5*d,
      core?noise()*5:z+noise()*2.8*d);
    p.y+=.47*sin(p.x*1.46+p.z*.57);
    p.multiplyScalar(spread).toArray(positions,i*3);
    crossing(path,p,hit);
    hit.toArray(impulses,i*4);
    impulses[i*4+3]=hit.time+(hit.caught?8:0);
    if(hit.caught)catches++;
  }
  return catches;
}

// A single draw per school. At arm's length each sprite resolves into a
// translucent segmented abdomen, tail fan, eyes and feelers. At distance
// use a subpixel footprint rather than stippling the water with bright dots.
function swarm(count){
  const g=new THREE.BufferGeometry();
  for(const [key,n] of [['position',3],['impulse',4]]){
    g.setAttribute(key,new THREE.BufferAttribute(new Float32Array(n*count),n));
  }
  const mat=new THREE.ShaderMaterial({
    depthWrite:false,transparent:true,
    uniforms:{...marine,elapsed:{value:0},pixels:{value:600},fade:{value:1},density:{value:1}},
    vertexShader:animalLight+`
      uniform float elapsed,pixels,fade,density;
      attribute vec4 impulse;
      varying vec4 tint;
      varying vec3 spin;
      void main(){
        float seed=fract(dot(position,vec3(21.642,3.532,17.939)));
        float phase=seed*6.283;
        float t=elapsed;
        float caught=step(4.,impulse.w);
        float age=t-impulse.w+8.*caught;
        float jet=mix(smoothstep(-.37,.78+seed,age),smoothstep(-.52,.11,age),caught);
        float alive=1.-caught*smoothstep(-.035,.14,age);
        vec3 q=position;
        float eddy=position.z*.78+position.x*.55+t*.78;
        float drift=1.-.88*smoothstep(-2.,-.1,age)*(1.-smoothstep(.2,2.,age));
        q+=drift*(vec3(.34*sin(eddy),.36*cos(eddy+position.y),.23*cos(eddy*.84))+
          .087*vec3(sin(phase+t*4.),cos(phase-t*2.),sin(phase+t*3.)));
        q+=impulse.xyz*jet*(1.+(1.-caught)*(.5*seed+.42*sin(phase+age*.6)));
        q+=vec3(.15,.049,.04)*min(0.,age+1.);
        vec4 p=modelViewMatrix*vec4(q,1.);
        gl_Position=projectionMatrix*p;
        float dist=max(-p.z,.08);
        float size=(.056+.074*seed)*pixels*projectionMatrix[1][1]*.5/dist;
        gl_PointSize=clamp(size,1.45,86.);
        float alpha=alive*fade*smoothstep(.12,.37,dist)*(1.-smoothstep(24.,58.,dist));
        // Project the flow into the view rather than mirroring the entire
        // school whenever the diver swims around it. Krill flee tail first.
        vec3 flow=vec3(.54+.26*cos(eddy),.24*sin(eddy*.6),.44*sin(eddy*.43)+.2);
        flow-=impulse.xyz*(1.-caught)*jet*(1.-smoothstep(.9,3.,age));
        vec2 dir=(mat3(modelViewMatrix)*flow).xy;
        float turn=.42*cos(phase+t*3.)+.18*sin(t*9.+phase);
        vec2 axis=normalize(vec2(-dir.x,dir.y)+vec2(.0001));
        spin=vec3(mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*axis,size);
        vec3 flesh=mix(vec3(.155,.024,.021),vec3(.84,.32,.17),seed*seed);
        flesh+=vec3(.16,.23,.22)*pow(max(0.,sin(phase+eddy*1.3)),8.);
        // One light sample per animal, not per pixel of its sprite.
        vec3 P=(modelMatrix*vec4(q,1.)).xyz;
        float depth=max(0.,uDiveSurface.x-P.y);
        vec3 key;
        vec3 up=vec3(0.,1.,0.);
        vec3 sky=animalSky(P,up,depth,dist,key);
        vec3 light=sky+.68*key+colonyLight(P,up)+vec3(1.,.92,.8)*headlamp(P);
        tint=vec4(flesh*light*animalReturn(depth,dist),alpha*min(.96,density*(.23+.46*seed)*smoothstep(.16,2.5,size)));
      }`,
    fragmentShader:`
      varying vec4 tint;
      varying vec3 spin;
      void main(){
        vec2 v=gl_PointCoord-.5;
        float d=length(v);
        float a=.86*(1.-smoothstep(.085,.465,d));
        vec3 col=tint.rgb;
        if(spin.z>2.8){
          vec2 q=mat2(spin.x,-spin.y,spin.y,spin.x)*v;
          float x=q.x,y=(spin.x<0.?-q.y:q.y)-.43*x*x;
          float w=.072-.047*smoothstep(-.07,.245,x);
          float body=(1.-smoothstep(w*.51,w,abs(y)))*smoothstep(-.284,-.19,x)*(1.-smoothstep(.268,.31,x));
          float tail=(1.-smoothstep(.046,.061,abs(y)*.7+abs(x-.31)))*smoothstep(.236,.31,x);
          float legs=(1.-smoothstep(.011,.024,abs(y-.074)))*step(.45,sin(156.*x))*(1.-smoothstep(.11,.16,abs(x)));
          float whisker=(1.-smoothstep(.002,.012,abs(abs(y)-abs(x+.213)*.31)))*step(x,-.197)*(1.-smoothstep(.36,.47,-x));
          float eye=1.-smoothstep(.015,.031,length(vec2(x+.207,y+.029)));
          float k=smoothstep(2.8,5.6,spin.z);
          a=mix(a,max(max(body,eye),max(tail,.53*(legs+whisker))),k);
          col*=mix(1.,(1.-.87*eye)*(.91+.11*sin(x*125.)-.37*sin(y*42.)),k);
        }
        gl_FragColor=vec4(col,a*tint.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const points=new THREE.Points(g,mat);points.name='Krill • feeding grounds';
  // The two-sided water surface is transparent at order 1, even when viewed
  // from below. Keep opaque rock and whale depth tests, but draw after it.
  points.renderOrder=2;points.frustumCulled=false;
  return points;
}

export class KrillBanks {
  constructor(group,compact){
    this.group=group;this.compact=compact;
    this.slots=[];this.routes=new WeakMap();this.buffer=new THREE.Vector2();
  }
  begin(renderer){
    for(const p of this.slots)p.visible=false;
    this.nearest=null;
    this.pixels=renderer.getDrawingBufferSize(this.buffer).y;
  }
  visit(s,feed,eye,underwater=true){
    const {sec,seed}=feed;
    if(sec<=-22 || sec>=15)return;
    let slot=this.slots.find(p=>p.userData.seed===seed);
    let path=this.routes.get(s);
    if(!slot && path?.seed!==seed){
      path=mouthPath(s,feed);path.seed=seed;
      this.routes.set(s,path);
    }
    const center=slot?.position??path.center;
    const distance=eye.distanceTo(center);
    if(sec<2 && distance<58 && (!this.nearest || distance<this.nearest.distance))
      this.nearest={center,distance};
    if(!underwater || distance>=58 || sec<=-19)return;
    if(!slot){
      if(this.slots.length<(this.compact?2:4)){
        slot=swarm(this.compact?6500:21500);
        this.slots.push(slot);this.group.add(slot);
      }else{
        slot=this.slots.find(p=>!p.visible);
        if(!slot)return;
      }
      slot.position.copy(path.center);slot.quaternion.copy(path.rotation);
      const {position,impulse}=slot.geometry.attributes;
      slot.userData={seed,caught:seedSchool(path,seed,position.array,impulse.array)};
      position.needsUpdate=impulse.needsUpdate=true;
    }
    slot.visible=true;
    const u=slot.material.uniforms;
    u.pixels.value=this.pixels;u.elapsed.value=sec;
    u.fade.value=ease(-19,-12,sec)*(1-ease(8,15,sec))*(1-ease(43,58,distance));
    u.density.value=this.compact?2.2:1;
  }
}
