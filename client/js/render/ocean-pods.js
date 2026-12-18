// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { GU } from './scene.js';
import { wetSkin } from './animal-light.js';
import { marine } from './reef-light.js';
import { hunterSite,stalk } from './abyss-ecology.js';
import { marineMotion } from './marine-motion.js';
import { loadOceanModel } from './reef-studio.js';
import { swim3D,seaLimits } from './fish-school.js';
import { KrillBanks } from './krill.js';
import { poseBiteRig } from './predator-jaws.js';
import { PODS,LANE,lane,podPose } from './whale-routes.js';

const {sin,cos,hypot}=Math;
const dir=new THREE.Vector3();

export function warmPodSkins(out) {
  // Match the glTF skin, RGBA vertex colours and the two material layouts.
  // No whale/dolphin downloads on land and no extra draws.
  // Position and normal presence are themselves part of the program key.
  const geo = new THREE.PlaneGeometry();
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(16), 4));
  for (const textured of [true, false]) {
    const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true });
    if (textured) { mat.map = new THREE.Texture(); mat.normalMap = new THREE.Texture(); }
    wetSkin(mat, { value: 0 });
    out.draw.push(new THREE.SkinnedMesh(geo, mat));
  }
}

// Each pod shares geometry and textures but keeps independent skeletons.
// Pool by species so crossing a tile boundary never leaks bone textures.
export class MarinePool {
  constructor(life){
    this.compact=life.low || life.app.stage.renderer.capabilities.maxTextures<=16;
    this.group=new THREE.Group();
    this.group.name='Passage';
    life.app.stage.scene.add(this.group);
    this.sea={value:0};
    this.species=new Map();
  }
  begin(sea){
    this.group.visible=true;this.sea.value=sea;
    for(const slot of this.species.values()){
      slot.used=0;
      for(const m of slot.members){
        if(!m.root.visible || !m.fish?.battle?.dead || m.fish.taken)m.fish=null;
        m.root.visible=false;
      }
    }
  }
  fetch(kind){
    if(!this.species.has(kind)){
      const slot={members:[],used:0};
      this.species.set(kind,slot);
      slot.ready=loadOceanModel(kind+(this.compact?'-compact':'')).then(({scene,animations})=>{
        const box=new THREE.Box3();
        scene.traverse(m=>{
          if(!m.isSkinnedMesh)return;
          m.geometry.computeBoundingBox();
          box.union(m.geometry.boundingBox);
          wetSkin(m.material,this.sea);
        });
        slot.span=box.max.z-box.min.z;
        if(!(slot.span>0))throw Error('Empty animal');
        slot.animations=animations;slot.scene=scene;
      }).catch(err=>console.warn('Ocean model unavailable: '+kind,err));
    }
    return this.species.get(kind);
  }
  draw(p,n,dt,interest,fish){
    const slot=this.fetch(p.kind);
    if(!slot.scene)return;
    // Reserve a frozen skeleton for its owner across visibility changes
    // elsewhere in the pod. Keep active draws dense for marine contacts.
    const k=slot.used++,dead=fish?.battle?.dead;
    let index=dead?slot.members.findIndex(m=>m.fish===fish):-1;
    if(index<0)index=slot.members.findIndex((m,i)=>i>=k && !m.fish);
    if(index<0){
      index=slot.members.length;
      const root=clone(slot.scene);
      root.traverse(m=>{
        if(m.isSkinnedMesh)m.boundingSphere=new THREE.Sphere(new THREE.Vector3(),slot.span*.94);
      });
      const motion=marineMotion(root,slot.animations);
      if(!dead)motion.update(.37*n,p.mode,interest,p.rate,p.feedTime,p.bend);
      slot.members.push({root,motion});
      this.group.add(root);
    }
    if(index!==k)[slot.members[k],slot.members[index]]=[slot.members[index],slot.members[k]];
    const {root,motion}=slot.members[k];
    slot.members[k].fish=fish;
    root.visible=true;root.position.copy(p);root.scale.setScalar(p.length*(fish?.fade??1)/slot.span);
    root.rotation.set(p.pitch,p.yaw,p.roll,'YXZ');
    if(!dead)motion.update(Math.min(.1,dt),p.mode,interest,p.rate,p.feedTime,p.bend);
    return root;
  }
}

function spray(parent){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(640*3),3));
  g.setAttribute('mist',new THREE.Float32BufferAttribute(new Float32Array(640*2),2));
  const mat=new THREE.ShaderMaterial({
    depthWrite:false,transparent:true,uniforms:{day:GU.uDay},
    vertexShader:`attribute vec2 mist;varying float alpha;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p;
      gl_PointSize=clamp(mist.x*710./max(.4,-p.z),1.,104.);
      alpha=mist.y;
    }`,
    fragmentShader:`varying float alpha;uniform float day;
    void main(){
      float v=1.-smoothstep(.02,.5,length(gl_PointCoord-.5));
      gl_FragColor=vec4(vec3(.72,.92,1.)*(.17+day),v*alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const points=new THREE.Points(g,mat);points.frustumCulled=false;
  parent.add(points);
  return points;
}

function lantern(){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(3),3));
  const mat=new THREE.ShaderMaterial({
    uniforms:{pulse:{value:1}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`uniform float pulse;
    void main(){
      vec4 p=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*p;
      gl_PointSize=clamp((1120.+380.*pulse)/max(.5,-p.z),1.,512.);
    }`,
    fragmentShader:`uniform float pulse;
    void main(){
      vec2 p=gl_PointCoord-.5;
      gl_FragColor=vec4(.075,.93,1.,(.36+.44*pulse)*exp(-24.*dot(p,p)));
    }`
  });
  const obj=new THREE.Points(g,mat);obj.frustumCulled=false;obj.renderOrder=2;
  return obj;
}

export class Passage {
  constructor(life){
    this.life=life;this.pool=new MarinePool(life);
    this.targets=[];
    this.lanes=new Map();
    this.spray=spray(this.pool.group);
    this.krill=new KrillBanks(this.pool.group,this.pool.compact);
    this.glows=[];
  }
  horizon(eye){
    const {atlas}=this.life, g=atlas.sync();
    if(!g)return;
    const i=Math.round(eye.x/LANE),j=Math.round(eye.z/LANE);
    if(this.ground!==g){this.lanes.clear();this.ground=g;this.key=null;}
    if(this.key===i+','+j)return;
    this.key=i+','+j;
    const next=new Map();
    for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
      const k=a+','+b;
      const s=this.lanes.has(k)?this.lanes.get(k):lane(g,this.pool.sea.value,atlas.seed,a,b);
      // Krill also samples podPose along this lane, including future bites.
      if(s)s.atlas=atlas;
      next.set(k,s);
    }
    this.lanes=next;
  }
  ambush(root,p,t,k,data,dt,diver){
    const eel=p.kind==='moray',s=data.site;
    const battle=data.diveFish?.battle;
    const jaw=root?.getObjectByName('Mandible');
    const opening=Math.exp(-(((p.age+.18)/.26)**2));
    const closing=Math.exp(-(((p.age-.19)/.205)**2));
    if(jaw)jaw.rotation.x=battle?.pose?(battle.mode==='bite'?.32:.04):
      (eel?.047:.035)+.029*sin(t*2)+opening*(eel?.37:.16)-closing*(eel?.06:.36);
    if(root && battle)poseBiteRig(data.diveFish,root,t);
    const reach=eel?7.48:2.19;
    const mouth=root?root.localToWorld(new THREE.Vector3(0,eel?-.23:-.2,reach)):new THREE.Vector3().copy(p);
    let lure=mouth;
    if(root && !eel && !battle?.dead){
      const lamp=this.glows[k]??=lantern();
      if(!lamp.parent)this.pool.group.add(lamp);
      const tip=root.getObjectByName('Beacon');
      if(tip)tip.getWorldPosition(lamp.position);
      else root.getObjectByName('Illicium').localToWorld(lamp.position.set(0,-.455*6.1,.226*6.1));
      // The lure grazes the face and passing bait. Use the animated
      // bone, not the halo's small offset towards the camera.
      const eye=this.life.app.stage.camera.position;
      const range=lamp.position.distanceToSquared(eye);
      if(range<this.nearestLure){
        this.nearestLure=range;
        const {x,y,z}=lamp.position;
        marine.uLure.value.set(x,y,z,.36+.64*p.pulse);
      }
      lamp.position.addScaledVector(dir.copy(eye).sub(lamp.position).normalize(),.16);
      lamp.visible=true;
      lamp.material.uniforms.pulse.value=p.pulse;
      lure=lamp.position;
    }
    const bait=data.bait??=[];
    const hunting=root && !battle?.pose;
    const lureIn=hunting?1-THREE.MathUtils.smoothstep(.42,2.73,Math.abs(p.age)):0;
    let toward;
    if(lureIn){
      const intercept=stalk(s,p.kind,t-p.age,this.life.atlas);
      toward=new THREE.Vector3(0,eel?-.23:-.2,reach).multiply(root.scale)
        .applyEuler(new THREE.Euler(intercept.pitch,intercept.yaw,intercept.roll,'YXZ')).add(intercept);
    }
    mouth.swam=t;
    for(let j=0;j<(this.life.low?4:8);j++){
      if(!root && !bait[j]?.battle?.pose && !bait[j]?.battle?.dead)continue;
      const m=bait[j]??={name:j%2?'blue':'dart',phase:j*2.4,scale:.41};
      const a=t*.84+m.phase,r=(eel?1.9:.77)+.84*(1-p.pulse)+.14*j;
      const g={x:lure.x+sin(a)*r,y:lure.y+.6*cos(a*2)-.46,z:lure.z+cos(a)*r,
        action:'Investigating',yaw:a+Math.PI,shy:1.85};
      if(j<2 && toward){
        g.x+=(toward.x+.21*j-g.x)*lureIn;
        g.y+=(toward.y+.13*j-g.y)*lureIn;
        g.z+=(toward.z-.17*j-g.z)*lureIn;
      }
      m.threat=hunting && p.age>(j?-.59:-.055) && p.age<.52?mouth:null;
      if(!swim3D(m,g,t,dt,diver,null,(f,x,z)=>seaLimits(f,x,z,this.life.atlas,s,true)))continue;
      if(hunting && !m.battle?.pose && !m.battle?.dead && !m.tide && Math.abs(p.age)<.18 && t>(data.fed??-Infinity)+2 &&
        dir.copy(m).distanceTo(mouth)<(eel?.76:.94)){
        m.until=t+6.2;m.taken=true;data.fed=t;continue;
      }
      const size=m.scale*m.fade;
      // These fish follow the den's lure, not the open-ocean flock. Offer
      // the actual rendered instances without adding a second AI controller.
      if(this.life.put(m.name,m.x,m.y,m.z,size,size,size,m.yaw,m.pitch,m.phase+m.clock*8.3,0,
        this.life.painted?m.effort:1,null,m.bank,m)){
        m.drawn=t;this.targets.push(m);
      }
    }
    if(t-data.fed<1.24)p.action='Feeding';
  }
  update(eye,aim,diver,dt,t,view){
    const {level,low,app}=this.life,sea=app.terrain.params.seaLevel;
    this.pool.begin(sea);
    this.targets.length=0;
    const visitors=this.life.school.visitors;
    visitors.length=0;
    this.krill.begin(app.stage.renderer);
    this.horizon(eye);
    this.contact=null;
    const mist=this.spray.geometry,attr=mist.attributes;
    let count=0,best,score=Infinity;
    for(const s of this.lanes.values()){
      if(!s || hypot(eye.x-s.x,eye.z-s.z)>156 && !s.animals?.some(a=>a.diveFish?.battle?.pose))continue;
      const kind=s.kind,info=PODS[kind],animals=s.animals??=[];
      const max=level==='fewer'||low?Math.ceil(info.count*.56):info.count;
      for(let n=0;n<max;n++){
        // Cull distant flanks before looking up their bottom profiles.
        // Keep the whale lane for its krill forecast even out of view.
        const holder=animals[n]??={site:'pod:'+s.x+','+s.z+':'+kind+':'+n};
        const f=holder.diveFish,override=f?.battle?.pose;
        if(t<f?.until)continue;
        const raw=podPose(s,n,t,null);
        if(!override && !raw.feed && hypot(eye.x-raw.x,eye.z-raw.z)>(view?65:98)+raw.length*.53)continue;
        const p=override?raw:podPose(s,n,t);
        const d=dir.copy(override || p).sub(eye).length();
        if(!override && !f?.taken){
          if(p.length<12 && d<55){p.swam=t;visitors.push(p);}
          if(p.feed)this.krill.visit(s,p.feed,eye,view);
          if(!view && n===0 && d<98 && (!this.contact || d<this.contact.distance))
            this.contact={...p,distance:d};
        }
        if(d>(view?65:95)+p.length*.53)continue;
        const face=dir.dot(aim)/Math.max(d,.01);
        if(!override && face<-.18 && d>p.length)continue;
        if(!this.pool.fetch(kind).scene)continue;
        if(app.diveHunt?.giant(holder,kind,{name:info.name,span:p.length},p,t,holder.site)===false)continue;
        if(override){p.feedTime=null;p.bend=0;}
        const near=diver?hypot(diver.x-p.x,diver.y-p.y,diver.z-p.z):Infinity;
        const alert=1-THREE.MathUtils.smoothstep(near,p.length*.35+1,p.length*.55+5);
        const root=this.pool.draw(p,n,dt,alert,holder.diveFish);
        if(!root)continue;
        if(kind==='orca' && holder.diveFish?.battle)poseBiteRig(holder.diveFish,root,t);
        if(holder.diveFish?.battle?.dead)continue;
        if(view && near<Math.max(14,Math.min(49,p.length*2.85)) && face>(p.length>14?.87:.954)){
          const cost=1-face+d*.002;
          if(cost<score){score=cost;best={...p,name:'pod:'+kind};}
        }
        if(override)continue;
        const blow=p.length>12;
        if(blow ? Math.abs(p.age)>1.65 : Math.abs(p.y-sea)>p.length*.18+.59)continue;
        const scale=blow?p.length/39:p.length*.12;
        for(let j=0;j<(blow?118:38) && count<attr.position.count;j++){
          const f=blow?(p.age+.67-j*.006)/1.43:(t*1.94+j*.613)%1;
          if(f<0||f>1)continue;
          const r=(blow?.18+1.86*f:1.83*f+.38)*(.54+.44*sin(j*25)),a=j*2.4;
          const y=blow?(9.7-4.1*f+sin(j*72)*2)*f:4.8*f*(1-f);
          const along=blow?p.length*.276-3.9*f:-f*p.length;
          attr.position.setXYZ(count,p.x+sin(p.yaw)*along+scale*(cos(a)*r+f*f),sea+.11+scale*y,p.z+cos(p.yaw)*along+scale*sin(a)*r);
          attr.mist.setXY(count++,scale*(blow?.41+1.92*f:.3),(.99-f)*(blow?.39:.94));
        }
      }
    }
    for(const g of this.glows)g.visible=false;
    marine.uLure.value.w=0;
    this.nearestLure=Infinity;
    let index=0;
    if(view)for(const data of this.life.patches.values()){
      const s=data.site;
      const kind=hunterSite(s);
      if(!kind)continue;
      const override=data.diveFish?.battle?.pose,bait=data.bait?.some(m=>m.battle?.pose || m.battle?.dead);
      if(!override && !bait && (hypot(eye.x-s.x,eye.z-s.z)>57 || Math.abs(s.y-eye.y)>64))continue;
      const p=stalk(s,kind,t,this.life.atlas);
      const d=dir.copy(override || p).sub(eye).length();
      if(d>44 || !this.pool.fetch(kind).scene ||
        app.diveHunt?.giant(data,kind,{name:kind==='moray'?'Honeycomb moray':'Lantern Maw',span:p.length},p,t,s.id)===false){
        // The bait's corpse or fight must outlive a disappearing predator.
        if(bait)this.ambush(null,p,t,index,data,dt,diver);
        continue;
      }
      const face=dir.dot(aim)/Math.max(.01,d);
      const near=diver?hypot(diver.x-p.x,diver.y-p.y,diver.z-p.z):Infinity;
      if(override)p.bend=0;
      const root=this.pool.draw(p,0,dt,Math.max(p.strike,1-THREE.MathUtils.smoothstep(near,4,10)),data.diveFish);
      if(!root)continue;
      this.ambush(root,p,t,index++,data,dt,diver);
      if(face>.84 && near<22 && !data.diveFish?.battle?.dead)best={...p,name:'den:'+kind};
    }
    mist.setDrawRange(0,count);this.spray.visible=count>0;
    if(count)attr.position.needsUpdate=attr.mist.needsUpdate=true;
    return best;
  }
}
