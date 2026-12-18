// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { speciesOf } from '/shared/fish-species.js';
import { PelagicModels } from './pelagic-models.js';
import { GIANTS, migrants, den, patrol, occupied } from './abyss-ecology.js';
import { clearSight, habitat, clamp } from './ocean-habitat.js';
import { marineModel } from './marine-models.js';
import { marine } from './reef-light.js';
import { heatAt } from '../../../shared/ocean-basins.js';
import { ventHeat,jetHeight } from './vent-flow.js';
import { ventField } from './vent-volume.js';
import { DiveLamp } from './dive-lamp.js';
import { OctopusEscape } from './octopus-escape.js';

const ray=new THREE.Vector3();
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
const ease=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};

export class Expedition {
  constructor(life){
    this.life=life;
    this.lamp=new DiveLamp(life);
    this.escape=new OctopusEscape();
    this.models=new PelagicModels(life.group);
    this.giants={};
    this.vents=[];
  }
  giant(kind,s,p,t,dt,d,diver) {
    const info=GIANTS[kind];
    let o=this.giants[kind];
    if(!o){
      const compact=this.life.low || this.life.app.stage.renderer.capabilities.maxTextures<=16;
      o=this.giants[kind]=marineModel(kind,compact);
      this.life.group.add(o);
    }
    const range=this.life.low?45:56;
    const override=o.diveFish?.site===s.id && o.diveFish.battle?.pose;
    const escaping=kind==='octopus' && this.escape.lane && !override;
    if(!o.userData.ready || d>=range && !escaping)return;
    const active=diver?1-ease(6,19,distance(diver,override || (escaping?o.position:p))):0;
    const state=o.userData;
    const tracking=state.site===s.id && t-state.seen<.5;
    const prior=tracking?state.interest:0;
    const interest=state.interest=prior+(active-prior)*(1-Math.exp(-dt*2.24));
    // Look partway towards the diver; passing directly behind the body
    // should not make the animal pivot through half a revolution.
    let yaw=p.yaw;
    if(diver && kind!=='squid') {
      const turn=Math.atan2(diver.x-p.x,diver.z-p.z)-yaw;
      yaw+=Math.sin(turn)*interest*(kind==='crab'?.32:.48-.36*p.drive);
    }
    if(tracking && kind!=='squid'){
      const delta=Math.atan2(Math.sin(yaw-state.yaw),Math.cos(yaw-state.yaw));
      const limit=kind==='crab'?.32:.43;
      yaw=state.yaw+clamp(delta*(1-Math.exp(-dt*4.3)),-dt*limit,dt*limit);
    }
    state.yaw=yaw;state.site=s.id;state.seen=t;
    // Align the legs to the bottom after turning towards a diver, not
    // to the original patrol heading. Sample across the full stance.
    if(kind==='crab'){
      const ground=this.life.atlas.ground;
      const slope=(dx,dz)=>(ground.height(p.x+dx,p.z+dz)-ground.height(p.x-dx,p.z-dz))/8;
      const dx=4*Math.sin(yaw),dz=4*Math.cos(yaw);
      const pitch=clamp(-Math.atan(slope(dx,dz)),-.48,.48);
      const roll=clamp(Math.atan(slope(dz,-dx)*Math.cos(pitch)),-.48,.48);
      const blend=1-Math.exp(-dt*3.6);
      p.pitch=state.pitch=tracking?state.pitch+blend*(pitch-state.pitch):pitch;
      p.roll=state.roll=tracking?state.roll+blend*(roll-state.roll):roll;
    }
    p.yaw=yaw;
    if(kind==='octopus'){
      // Keep the patrol look-at separate from the evasion turn. Use the
      // final world transform for interactions, sightings and contacts.
      const hunt=this.life.app.diveHunt;
      if(override){
        // A hit interrupts an ongoing jet as well as preventing a new
        // takeoff. Do not resume a stale lane when combat hands back.
        this.escape.lane=null;
        this.escape.samples.clear();
        if(s.cave)p.chamber=s;
      }else this.escape.react(p,this.life.atlas,diver,hunt?.buddies);
      d=distance(override || p,this.eye);
      if(d>=range)return;
    }
    if(this.life.app.diveHunt?.giant(o,kind,info,p,t,s.id)===false)return;
    o.rotation.set(p.pitch,p.yaw,p.roll||0,'YXZ');
    o.position.copy(p);
    o.scale.setScalar(info.span*(o.diveFish?.fade??1)/o.userData.span);
    const dead=o.diveFish?.battle?.dead;
    o.userData.pose=dead?'Floating':p.escape || (interest>.58?'Alert':p.mode);
    if(!dead)o.userData.animate(t,interest*(1-.9*(p.jet||0)),Math.min(dt,.1),p.mode,p.rate,p,this.life.atlas,tracking);
    else if(kind==='octopus' || kind==='squid'){
      // Keep world-space arm samples attached to the rolling body, but
      // stop the mixer, mantle pump and arm solver's animation clocks.
      p.drive=p.pulse=0;
      o.userData.animate(o.diveFish.battle.deathAt,0,0,'Idle',0,p,this.life.atlas,false);
    }
    o.visible=true;
    if(d<Math.min(info.span*1.94,this.nearestGiant) && ray.copy(p).sub(this.eye).normalize().dot(this.dir)>.82 &&
      clearSight(this.life.atlas,this.eye,p) && !this.target){
      this.label=info.name+' · '+(dead?'Floating':p.escape || (interest>.6?'Alert':p.action));
      this.sighting='giant:'+kind;
      this.nearestGiant=d;
    }
    if(!dead && diver && active>.74 && clearSight(this.life.atlas,diver,p))this.warning=info.name+' nearby';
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
    this.vents.length=0;
    let heat=0,score=100,nearest=Infinity,denSite=null;
    const depth=app.terrain.params.seaLevel-eye.y;
    const equipped=view && p?.active && p.swim && p.wet?.kind==='sea' && app.dives?.gear.lamp;
    this.lamp.update(equipped ? app.dives.lampPower(
      Math.max(ease(9,23,depth),.79*(1-ease(.07,.34,marine.uWetSun.value.w))*ease(.5,2.7,depth))
    ) : 0);
    if(view && diver && depth>260 && atlas?.ground){
      const y=atlas.ground.height(diver.x,diver.z);
      heat=heatAt(diver.x,diver.z,app.terrain.params.seaLevel-y)*.59*(1-ease(.4,4.2,diver.y-y));
    }
    if(view)for(const data of patches.values()){
      const s=data.site;
      const d=Math.hypot(s.x-eye.x,s.z-eye.z);
      if(s.mega){
        if(!s.buried && d<nearest){nearest=d;denSite=s;}
      }
      if(d<67 && s.depth>73 && Math.abs(s.y-eye.y)<65){
        for(const q of data.mouths){
          const y=q.y+q.sy;
          const dx=q.x-eye.x,dy=y-eye.y,dz=q.z-eye.z;
          const d2=dx*dx+dy*dy+dz*dz;
          const H=jetHeight(q),r=q.volcano?59:35;
          const h=clamp(-dy,0,H),dist=Math.sqrt(Math.max(0,d2+h*(2*dy+h)));
          const facing=dx*dir.x+dy*dir.y+dz*dir.z+Math.max(0,H*dir.y);
          if(dist<r && facing>-(q.volcano?11:5)){
            q.ventDist=dist;
            q.priority=q.volcano?-.5:dist+.55*Math.max(0,dist-facing);
            this.vents.push(q);
          }
          if(diver)heat=Math.max(heat,ventHeat(q,diver.x,diver.y,diver.z,t));
        }
      }
      if(level==='off'||s.mega)continue;
      const distant=d>(low?37:52);
      if(distant && !data.migrants?.some(m=>m.battle?.pose))continue;
      const fish=data.migrants??=migrants(s);
      for(let i=0;i<fish.length;i++){
        const m=fish[i];
        const override=m.battle?.pose;
        if(!override && (distant || (level==='fewer'||low)&&m.net && i%2 || Math.abs(depth-m.depth)>28))continue;
        if(!patrol(m,s,t,dt,diver,atlas,this.life.school))continue;
        const dist=distance(m,eye);
        if(dist>(low?29:39) || !override && dist<.24)continue;
        const aim=ray.copy(m).sub(eye).normalize().dot(dir);
        if(!override && aim<.21 && dist>m.length*1.5)continue;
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
    // Give the closest jets first claim on the shared particle budget.
    this.vents.sort((a,b)=>a.priority-b.priority);
    ventField(this.vents,low);
    if(this.vents.length && app.stage.bubbles)
      app.stage.bubbles.erupt?.(this.vents,t,app.terrain.params.seaLevel);
    if(view && depth>277 && app.stage.bubbles?.boil){
      const seeps=this.seeps??=[];
      seeps.length=0;
      for(const patch of patches.values())if(patch.seeps)for(const q of patch.seeps){
        q.dist=distance(q,eye);
        if(q.dist<18 && (q.x-eye.x)*dir.x+(q.y-eye.y)*dir.y+(q.z-eye.z)*dir.z>-3)seeps.push(q);
      }
      seeps.sort((a,b)=>a.dist-b.dist);
      for(const q of seeps)app.stage.bubbles.boil(q,t,app.terrain.params.seaLevel);
    }
    if(p)p.hazard=heat*3;
    const patrolClock=this.escape.patrolTime(level==='off'?null:denSite,t);
    if(denSite && level!=='off'){
      const s=denSite;
      for(const kind of ['octopus','squid','crab']){
        if(!occupied(s,kind))continue;
        const clock=kind==='octopus'?patrolClock:t;
        const q=den(s,kind,clock,atlas);
        const f=this.giants[kind]?.diveFish;
        const override=f?.site===s.id && f.battle?.pose;
        const d=distance(override || q,eye);
        // Prefetch through the mist before an animal becomes visible.
        if(d<(low?54:68) || kind==='octopus' && this.escape.lane)this.giant(kind,s,q,t,dt,d,diver);
      }
    }
    if(heat>.08)this.warning=heat>.65?'Extreme heat · Air draining':'Vent heat · Air draining';
  }
}
