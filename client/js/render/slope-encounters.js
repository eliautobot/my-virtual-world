// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { Mesh,Sphere,Vector3 } from 'three';
import { lanternAnimal } from './lantern-fauna.js';
import { settle } from './sea-pig-contact.js';
import { bindSurface } from './animal-surface.js';
import { animalMaterial } from './animal-light.js';
import { twilightAnimal } from './twilight-visitors.js';
import { bathyalAnimal } from './bathyal-fauna.js';
import { shelfAnimal } from './shelf-visitors.js';
import { midnightAnimal } from './midnight-visitors.js';
import { trenchAnimal } from './trench-visitors.js';
import { community,follow,SLOPE,STRIDE,TORSO } from './slope-fauna.js';

const sphere=new Sphere(),delta=new Vector3(),ascent={viperfish:104,hatchet:47,dragonfish:41,nautilus:16};
const residentKey=(s,m)=>s.id+':'+m.id+':'+m.phase;
const makers={
  leaffish:shelfAnimal,cuttle:shelfAnimal,batfish:shelfAnimal,nautilus:shelfAnimal,
  gulper:midnightAnimal,hatchet:midnightAnimal,dragonfish:midnightAnimal,coelacanth:midnightAnimal,
  yeti:trenchAnimal,grenadier:trenchAnimal,scotoplanes:trenchAnimal,chimneyshrimp:trenchAnimal,
  comb:lanternAnimal,siphon:lanternAnimal,viperfish:lanternAnimal,
  lionfish:twilightAnimal,oarfish:twilightAnimal,sunfish:twilightAnimal,
  dumbo:bathyalAnimal,isopod:bathyalAnimal,chimaera:bathyalAnimal};

// A bounded set of deforming models for nearby encounters. Logical
// residents live with the streamed site, never on a recycled draw slot.
export class SlopeEncounters {
  pool=new Map();
  queue=[];
  absent=new Map();
  constructor(life){
    this.life=life;
    this.material=animalMaterial();
    this.detailed=animalMaterial(true);
  }
  // The population is deterministic on re-entry. Keep just the outstanding
  // catch timers, not the whole patch, if the diver swims away and back.
  release(patch){
    for(const m of patch.fauna??[]){
      this.life.school.members.delete(m);
      if(m.taken)this.absent.set(residentKey(patch.site,m),m.until);
    }
  }
  hide(){
    for(const slot of this.pool.values()){
      if(!slot.n)continue;
      slot.n=0;
      for(const {mesh,m} of slot.list){
        if(mesh.visible && m?.drawn!=null){
          m.drawn=undefined;m.fade=0;
        }
        mesh.visible=false;
      }
    }
    this.queue.length=0;
  }
  show(m,lite,dt,t,eye){
    const key=m.id+(lite?'Lite':'');
    let slot=this.pool.get(key);
    if(!slot)this.pool.set(key,slot={n:0,list:[]});
    const i=slot.n++;
    if(!slot.list[i]){
      const model=makers[m.id](m.id,lite,!lite && this.life.high);
      const decorated=bindSurface(m.id,model.geometry);
      const mesh=new Mesh(model.geometry,decorated?this.detailed:this.material);
      mesh.name=SLOPE[m.id];this.life.group.add(mesh);slot.list.push({mesh,model});
    }
    const entry=slot.list[i],{mesh,model}=entry;
    mesh.position.set(m.x,m.y,m.z);
    mesh.rotation.set(m.pitch,m.yaw,m.bank,'YXZ');
    if(m.id==='comb'||m.id==='siphon')mesh.rotateX(Math.PI/2);
    mesh.scale.setScalar(m.fade*m.length);
    if(m.lifted)mesh.translateY(-TORSO[m.id]*mesh.scale.x);
    // Pose on a continuous clock. Distant models need fewer uploads;
    // immediately initialise reused geometry, even within the same tick.
    const supported=m.id==='scotoplanes' && !m.lifted && eye && m.dist<=5.5;
    if(m.tide || supported || entry.m!==m || t-entry.time>=(m.dist<7?.001:lite?.063:.031) || t<entry.time){
      const phase=STRIDE[m.id]?m.clock:(m.beat??m.phase+t+.31*m.clock);
      model.animate(phase,m.effort,m.bend,Math.max(m.alert,m.bite||0),m.battle?.dead?m.battle.deathAt:t,m.battle);
      if(supported)settle(m,mesh,this.life.app?.terrain,eye,this.life);
      entry.time=t;entry.m=m;
    }
    mesh.visible=true;
    return mesh;
  }
  update(eye,dir,diver,t,dt,day,active,frustum){
    this.hide();
    const {atlas,level,low,patches,school}=this.life;
    if(!active||level==='off')return;
    for(const [key,until] of this.absent)if(t>=until)this.absent.delete(key);
    const cap=low?6:level==='fewer'?8:14;
    let sight,score=Infinity;
    for(const patch of patches.values()){
      const s=patch.site;
      if(s.mega && !s.levels)continue;
      const far=Math.hypot(s.x-eye.x,s.z-eye.z)>(low?43:56);
      if(far && !patch.fauna)continue;
      if(!patch.fauna){
        patch.fauna=community(s,patch.mouths);
        if(this.absent.size)for(const m of patch.fauna){
          const key=residentKey(s,m),until=this.absent.get(key);
          if(until>t){m.until=until;m.taken=true;this.absent.delete(key);}
        }
      }
      for(const m of patch.fauna){
        const fighting=m.battle?.pose;
        if(far && !fighting && !m.tide && !(t<m.flightUntil))continue;
        const reach=m.id==='sunfish'?m.depth:(ascent[m.id]||0)*(1-day);
        if(!fighting && !m.tide && (eye.y<s.sea-m.depth-47 || eye.y>s.sea-m.depth+reach+47))continue;
        if(!follow(m,s,t,dt,day,diver,atlas,school))continue;
        m.dist=delta.copy(m).sub(eye).length();
        const range=Math.min(low?29:39,13+15*m.length);
        // Only a committed draw is aimable, even for buddies already
        // tracking this object or a cast in flight as it leaves the pool.
        m.viewFade=m.tide?1:m.fade*Math.min(1,(range-m.dist)*.24);
        m.fade=0;
        const look=delta.dot(dir)/Math.max(.001,m.dist);
        const inFlight=t<m.castUntil || !!fighting && m.dist<range;
        if(!m.tide && !inFlight){
          if(m.viewFade<=0 || m.dist<.04 || look<.24 && m.dist>m.length)continue;
          sphere.center.copy(m);sphere.radius=m.length*.84;
          if(frustum && !frustum.intersectsSphere(sphere))continue;
        }
        m.priority=m.tide?-1:inFlight?0:m.dist/(.49+Math.min(2,m.length))+.77*(1-look);
        m.look=look;
        this.queue.push(m);
      }
    }
    this.queue.sort((a,b)=>a.priority-b.priority);
    let close=0;
    for(let i=0;i<Math.min(cap,this.queue.length);i++){
      const m=this.queue[i],limit=Math.min(18,5.5+3.1*m.length);
      if(m.taken || t<m.until)continue; // another animal may have fed during this pass
      m.close=!low && m.dist<limit*(m.close?1.12:1) && close++<4;
      m.fade=m.viewFade;
      const mesh=this.show(m,!m.close,dt,t,eye);
      if(STRIDE[m.id] && !m.lifted){
        m.bedY=m.y;
        m.y=mesh.position.y+TORSO[m.id]*mesh.scale.x;
      }
      m.drawn=t;
      if(m.id==='scotoplanes' && !m.lifted && m.dist<4 && this.life.put){
        // The existing soft contact batch, below the belly and inside the
        // feet. Derive its slope from the rendered pose, not the route.
        const L=mesh.scale.x;
        this.life.put('shade',m.x,mesh.position.y+.002,m.z,.379*L,1,.514*L,m.yaw,
          mesh.rotation.x,0,0,1,null,mesh.rotation.z);
      }
      if(diver && m.dist<Math.min(21,7+3*m.length) && m.look>.951){
        const cost=1-m.look+.003*m.dist;
        if(cost<score){score=cost;sight=m;}
      }
    }
    return sight;
  }
}
