// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { speciesOf } from '/shared/fish-species.js';
import { PelagicModels } from './pelagic-models.js';
import { GIANTS, migrants, den, patrol, occupied } from './abyss-ecology.js';
import { clearSight, habitat, clamp } from './ocean-habitat.js';
import { marineModel } from './marine-models.js';
import { marine } from './reef-light.js';
import { GU } from './scene.js';

const ray=new THREE.Vector3();
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};

// One transparent draw for rising mineral clouds and sparks. Stop them
// against the actual depth buffer. The opaque core is part of the bed batch.
function plume(parent){
  const n=36*30,offset=new THREE.BufferAttribute(new Float32Array(n*3),3);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',offset);
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{clock:GU.uTime},
    vertexShader:`
      uniform float clock;
      varying float intensity,ember;
      void main(){
        float j=float(gl_VertexID),f=fract(.11*clock+fract(j*.618034));
        float a=j*4.83+clock*.73;
        vec3 p=position+vec3(cos(a)*(.22+f)+f*f*1.83,7.5*f,sin(a)*(.23+.85*f));
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        ember=step(.69,fract(j*.312));
        gl_PointSize=clamp((1.-.92*ember)*(212.+712.*f)/max(.1,-v.z),1.,132.);
        intensity=(1.-smoothstep(17.,39.,-v.z))*(1.-f)*(1.-f)*smoothstep(.02,.14,f)*smoothstep(.75,2.1,-v.z);
      }`,
    fragmentShader:`
      varying float intensity,ember;
      void main(){
        float f=1.-smoothstep(.015,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(mix(vec3(.17,.081,.08),vec3(2.9,.39,.035),ember),intensity*f*(.25+.7*ember));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const cloud=new THREE.Points(g,mat);cloud.frustumCulled=false;cloud.renderOrder=3;
  parent.add(cloud);return cloud;
}

export class Expedition {
  constructor(life){
    this.life=life;
    this.models=new PelagicModels(life.group);
    this.giants={};
    this.cloud=plume(life.group);
  }
  giant(kind,s,p,t,dt,d,diver) {
    const info=GIANTS[kind];
    let o=this.giants[kind];
    if(!o){
      const compact=this.life.low || this.life.app.stage.renderer.capabilities.maxTextures<=16;
      o=this.giants[kind]=marineModel(kind,compact);
      this.life.group.add(o);
    }
    if(!o.userData.ready || d>=(this.life.low?45:56))return;
    const active=diver?1-ease(6,19,distance(diver,p)):0;
    const interest=o.userData.interest=(o.userData.interest||0)+(active-(o.userData.interest||0))*(1-Math.exp(-dt*2.24));
    // A nearby animal acknowledges the swimmer without spinning on the spot.
    let yaw=p.yaw;
    if(diver && kind!=='squid') {
      const turn=Math.atan2(diver.x-p.x,diver.z-p.z)-yaw;
      yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*interest;
    }
    const previous=o.userData.yaw;
    if(o.userData.site===s.id && previous!=null){
      const delta=Math.atan2(Math.sin(yaw-previous),Math.cos(yaw-previous));
      yaw=previous+clamp(delta,-dt*1.24,dt*1.24);
    }
    o.userData.yaw=yaw;o.userData.site=s.id;
    // Align the legs to the bottom after turning towards a diver, not
    // to the original patrol heading. Sample across the full stance.
    if(kind==='crab'){
      const ground=this.life.atlas.ground;
      const slope=(dx,dz)=>(ground.height(p.x+dx,p.z+dz)-ground.height(p.x-dx,p.z-dz))/8;
      const dx=4*Math.sin(yaw),dz=4*Math.cos(yaw);
      p.pitch=-Math.atan(slope(dx,dz));
      p.roll=Math.atan(slope(dz,-dx)*Math.cos(p.pitch));
    }
    p.yaw=yaw;
    if(this.life.app.diveHunt?.giant(o,kind,info,p,t,s.id)===false)return;
    o.rotation.set(p.pitch,p.yaw,p.roll||0,'YXZ');
    o.position.copy(p);
    o.scale.setScalar(info.span*(o.diveFish?.fade??1)/o.userData.span);
    o.userData.pose=interest>.58?'Alert':p.mode;
    o.userData.animate(t,interest,Math.min(dt,.1),p.mode,p.rate);
    o.visible=true;
    if(d<Math.min(info.span*1.94,this.nearestGiant) && ray.copy(p).sub(this.eye).normalize().dot(this.dir)>.82 &&
      clearSight(this.life.atlas,this.eye,p) && !this.target){
      this.label=info.name+' · '+(interest>.6?'Alert':p.action);
      this.sighting='giant:'+kind;
      this.nearestGiant=d;
    }
    if(diver && active>.74 && clearSight(this.life.atlas,diver,p))this.warning=info.name+' nearby';
  }
  catchFish(){return this.life.app.diveHunt?.catchNet()??false;}
  update(eye,dir,diver,dt,t,view){
    const {patches,atlas,level,low,app}=this.life;
    const p=app.player;
    this.time=t;this.dir=dir;this.eye=eye;
    this.models.begin();
    for(const o of Object.values(this.giants))o.visible=false;
    const last=this.target;
    this.target=null;this.label='';this.warning='';
    this.sighting=null;this.nearestGiant=Infinity;
    this.cloud.visible=false;
    const smoke=this.cloud.geometry.attributes.position;
    let n=0,heat=0,score=100,nearest=Infinity,denSite=null;
    const depth=app.terrain.params.seaLevel-eye.y;
    marine.uLamp.value=view && p?.kit?.boost>1 ? ease(9,23,depth):0;
    if(view)for(const data of patches.values()){
      const s=data.site;
      const d=Math.hypot(s.x-eye.x,s.z-eye.z);
      if(s.mega){
        if(!s.buried && d<nearest){nearest=d;denSite=s;}
      }
      if(d<45 && s.depth>73 && Math.abs(s.y-eye.y)<39){
        for(const q of data.plants){
          if(q.name!=='smoker' || q.sy<2.1)continue;
          const y=q.y+q.sy;
          if(n<smoke.count && distance(q,eye)<31){
            for(let i=0;i<30;i++)smoke.setXYZ(n++,q.x,y,q.z);
          }
          if(diver)heat=Math.max(heat,1-ease(1.25,3.96,Math.hypot(q.x-diver.x,q.z-diver.z,(y-diver.y)*.6)));
        }
      }
      if(level==='off'||s.mega||d>(low?37:52))continue;
      const fish=data.migrants??=migrants(s);
      for(let i=0;i<fish.length;i++){
        const m=fish[i];
        if((level==='fewer'||low)&&m.net && i%2)continue;
        if(Math.abs(depth-m.depth)>28 || !patrol(m,s,t,dt,diver,atlas,this.life.school))continue;
        const dist=distance(m,eye);
        if(dist>(low?29:39) || dist<.24)continue;
        const aim=ray.copy(m).sub(eye).normalize().dot(dir);
        if(aim<.21 && dist>m.length*1.5)continue;
        if(!this.models.put(m.id,m.x,m.y,m.z,m.yaw,m.pitch,m.length*m.fade,m.clock+m.phase,m.fast,m))continue;
        m.drawn=t;
        if(m.tide || !diver || !p.diving || p.surfacing || aim<.93)continue;
        const near=distance(diver,m);
        if(near>Math.max(9,m.length*3.3))continue;
        const can=m.net && p.kit?.boost>1 && near<=5 && aim>(last===m ? .933 : .963);
        const rank=(can?0:1)+.009*dist+1-aim-(last===m ? .06 : 0);
        if(rank<score && clearSight(atlas,eye,m) && clearSight(atlas,diver,m)){
          score=rank;
          this.target=can?m:null;
          this.sighting='fish:'+m.id;
          this.label=speciesOf(m.id).name+' · '+(can?Math.ceil(near)+' m':m.action);
        }
      }
    }
    this.models.end();
    if(n){
      this.cloud.geometry.setDrawRange(0,n);smoke.needsUpdate=true;this.cloud.visible=true;
    }
    if(p)p.hazard=heat*3;
    if(denSite && level!=='off'){
      const s=denSite;
      for(const kind of ['octopus','squid','crab']){
        if(!occupied(s,kind))continue;
        const q=den(s,kind,t);
        if(kind==='crab')q.y=atlas.ground.height(q.x,q.z)+.12;
        const d=distance(q,eye);
        // Prefetch through the mist before an animal becomes visible.
        if(d<(low?54:68))this.giant(kind,s,q,t,dt,d,diver);
      }
    }
    if(heat>.08)this.warning='Vent heat · Air draining';
  }
}
