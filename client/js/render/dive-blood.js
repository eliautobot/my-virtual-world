// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One camera-facing, depth-tested batch. A compact jet splits into eddies
// and suspended flecks. All distances are world metres, not screen pixels.
import * as THREE from 'three';
const CAP=192;
const vertexShader=`
attribute vec4 cloud;
attribute vec4 drift;
varying vec2 local;
varying vec4 plume;
void main(){
  vec4 p=modelViewMatrix*vec4(cloud.xyz,1.);
  float c=cos(drift.z),s=sin(drift.z);
  local=position.xy;
  p.xy+=mat2(c,s,-s,c)*(local*vec2(1.,drift.w))*cloud.w;
  // Never fill the viewport if the camera passes through an eddy.
  plume=vec4(drift.x*smoothstep(.075,.285,-p.z),drift.y,cloud.w,drift.w);
  gl_Position=projectionMatrix*p;
}`;
const fragmentShader=`
varying vec2 local;
varying vec4 plume;
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
  vec2 f=fract(p);f=f*f*(3.-2.*f);vec2 i=floor(p);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
    mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main(){
  float r=length(local);
  if(r>1.)discard;
  vec2 p=local*3.1+plume.y;
  float k=noise(p)+.48*noise(p*2.7)+.19*noise(7.*p);
  float veil=1.-smoothstep(.11,1.,r+.46*(.86-k));
  float alpha=veil*plume.x*clamp(k,.26,1.)*(1.-smoothstep(.76,1.,r));
  if(alpha<.006)discard;
  vec3 crimson=mix(vec3(.080,.0015,.007),vec3(.63,.009,.012),clamp(k-.36,0.,1.));
  gl_FragColor=vec4(crimson,alpha);
  #include <colorspace_fragment>
}`;
export class DiveBlood {
  constructor(scene){
    this.scene=scene;this.drops=[];this.cursor=0;
  }
  init(){
    const plane=new THREE.PlaneGeometry(2,2);
    const geometry=new THREE.InstancedBufferGeometry();
    geometry.index=plane.index;geometry.setAttribute('position',plane.attributes.position);
    for(const key of ['cloud','drift']){
      this[key]=new THREE.InstancedBufferAttribute(new Float32Array(CAP*4),4).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(key,this[key]);
    }
    const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,vertexShader,fragmentShader});
    const mesh=this.mesh=new THREE.Mesh(geometry,material);
    mesh.name='Dissolving plumes';mesh.frustumCulled=false;mesh.renderOrder=4;
    this.scene.add(mesh);
  }
  burst(p,amount=1,dir=null){
    if(!p || !Number.isFinite(p.x+p.y+p.z))return;
    if(!this.mesh)this.init();
    const rand=Math.random,w=Math.sqrt(Math.min(3,amount));
    for(let i=0;i<Math.ceil(9+amount*8);i++){
      const q=this.drops[this.cursor]??={};this.cursor=(this.cursor+1)%CAP;
      const mist=i%3!==0;
      const speed=(mist?.28:.6)+rand()*.9;
      Object.assign(q,{x:p.x,y:p.y,z:p.z,vx:((dir?.x||0)*.6+rand()-.5)*speed,
        vy:((dir?.y||0)*.5+rand()-.44)*speed,vz:((dir?.z||0)*.6+rand()-.5)*speed,
        seed:rand()*25,spin:rand()*3-1.5,size:w*(mist?.092+.16*rand():.019+.026*rand()),
        stretch:mist?.65+.48*rand():.28+.3*rand(),age:0,life:mist?1.46+1.56*rand():.46+.57*rand()});
    }
  }
  step(dt){
    if(!this.mesh)return;
    const damp=Math.exp(-3.5*dt);
    let n=0;
    for(const q of this.drops){
      if(q.age>=q.life)continue;
      const age=q.age+=dt,u=Math.min(1,age/q.life),a=q.seed+2.8*age;
      q.x+=dt*(q.vx+.041*Math.sin(a));q.y+=dt*(q.vy+.073);q.z+=dt*(q.vz+.05*Math.cos(a));
      q.vx*=damp;q.vy*=damp;q.vz*=damp;
      const r=q.size*(.23+1.44*Math.sqrt(u)+.4*u);
      this.cloud.setXYZW(n,q.x,q.y,q.z,r);
      this.drift.setXYZW(n,(q.stretch<.62?1.4:.73)*(1-u)**1.45,q.seed+u*.91,q.seed+age*q.spin,q.stretch);
      n++;
    }
    this.mesh.visible=n>0;this.mesh.geometry.instanceCount=n;
    if(n)this.cloud.needsUpdate=this.drift.needsUpdate=true;
  }
  clear(){this.drops.length=this.cursor=0;if(this.mesh)this.mesh.visible=false;}
  dispose(){if(this.mesh){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh=null;}this.clear();}
}
