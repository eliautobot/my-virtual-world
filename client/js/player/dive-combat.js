// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Coordinates combat after wildlife placement and before final weapon rendering.
// Only on-screen bodies enter the simulation. Owners share a local fight with
// their party; inventory and signed-in health always remain server decisions.
import { Matrix4,Vector3 } from 'three';
import { fmtVc } from '../../../shared/play.js';
import { auth } from '../core/auth.js';
import { post } from '../core/net.js';
import { h } from '../core/util.js';
import { PICKUP_REACH,PICKUP_MS } from '../../../shared/dive-catch.js';
import { partsFor,HARVEST_REACH,HARVEST_MS } from '../../../shared/dive-parts.js';
import { advanceVitals, createVitals } from '../../../shared/vitals.js';
import { seaInjury, applySeaHit } from '../../../shared/dive-injury.js';
import { SeaFight, animalId, constitution, flank, large, trapped } from './sea-fight.js';
import { gap, dirTo, offset, point, mix, focusFish, recoverable } from './tide-line.js';
import { isBlade, stepClose } from './dive-close.js';
import { PredatorJaws, bitePoint } from '../render/predator-jaws.js';
import { CephGrip, beakPoint, mantleFirst } from '../render/ceph-grip.js';
import { DiveBlood } from '../render/dive-blood.js';

const {sin,cos,min,max,atan2,hypot,PI}=Math;
const clamp=x=>min(1,max(0,x));
const request=body=>post('/api/fishing/dive',body);
const labels={bite:'Bite',nip:'Snap',ram:'Head strike',tail:'Tail strike',wrap:'Tentacles'};
const socket=new Matrix4(),pocket=new Vector3();
export class DiveCombat {
  constructor(hunt,name){
    const a=hunt.app,scene=a.stage.scene;
    this.hunt=hunt;this.app=a;this.name=name;
    this.jaws=new PredatorJaws(scene);this.arms=new CephGrip(scene);
    this.blood=new DiveBlood(scene);
    this.fight=new SeaFight({
      visible:hunt.visible,guard:d=>this.guard(d),bitePoint,beakPoint,mantleFirst,
      roof:q=>{
        const section=a.terrain.oceanAtlas?.section(q.x,q.z,0);
        return section && q.y<section.top?section.ceiling-.16:Infinity;
      },
      surface:f=>a.terrain.ground?.water(f.x,f.z)?.level??a.terrain.params.seaLevel,
      injury:(d,kind,b)=>this.injury(d,kind,b),
      lock:(d,b)=>this.lock(d,b),
      breakFree:(d,b,free)=>{
        this.sound('tug',d.body,.55,1.2);
        if(free && d.local)a.toast('Broke free','good',1200);
      },
      impact:(...args)=>this.impact(...args),
    });
    this.meter=hunt.hud.querySelector('.dh-focus').appendChild(h(`<div class="dh-life" hidden>
      <svg viewBox="0 0 54 54" aria-hidden="true">
        <circle class="dh-well" cx="27" cy="27" r="22"/>
        <circle class="dh-lag" pathLength="100" cx="27" cy="27" r="22"/>
        <circle class="dh-rest" pathLength="100" cx="27" cy="27" r="22"/>
      </svg><b></b><em hidden></em></div>`));
    this.hp=this.meter.querySelector('b');this.note=this.meter.querySelector('em');
    this.party=[];this.stamp=0;
  }
  reset(){
    this.stamp++;this.fight.reset(this.hunt.time);
    this.corpse=this.processing=this.focus=null;
    this.blood.clear();this.jaws.end();this.arms.end();this.meter.hidden=true;
  }
  sound(id,at,gain,rate=1){
    this.app.diveSound?.mix?.shot(id,point(at),{kind:'effects',gain,rate,ref:3,max:27});
  }
  guard(d){
    const out=new Vector3(),chars=this.app.agents.chars;
    if(d.fx?.close?.guardPoint(out))return out;
    if(chars?.suits?.meleeMount?.(d.index,'Guard',socket)||chars?.meleeMount?.(d.index,'Guard',socket))
      return out.setFromMatrixPosition(socket);
    const y=d.yaw||0;
    return out.copy(d.body).addScaledVector(d.dir,.56).add(new Vector3(.2*cos(y),.13,-.2*sin(y)));
  }
  injury(d,kind,b){
    const p=b.kind==='bite'?this.guard(d):d.body;
    const hit=seaInjury(kind);
    if(!hit)return;
    if(d.local)this.app.focus?.seaHit(kind);
    else if(d.mine){
      if(auth.account)request({action:'contact',agent:d.agent,injury:kind}).then(r=>{
        if(!Number.isFinite(r.health))return;
        d.life=r.health;
        if(!d.life)d.recoverAt=this.hunt.time+(r.downMs||3000)/1000;
      }).catch(()=>{}); // No speculative change if the owner has left the dive.
      else{
        const v=d.seaVitals??=createVitals({health:d.life});
        const now=this.hunt.time;
        advanceVitals(v,Math.max(0,now-(d.seaAt??now)));
        d.seaAt=now;
        if(applySeaHit(v,kind,now*1000)===null)return;
        d.life=v.health;
        if(!d.life)d.recoverAt=now+v.downMs/1000;
      }
    }
    this.sound(kind==='squeeze'?'mantle':'jolt',p,.84,.77);
    this.sound('thrash',p,.75,1.2);
    if(kind!=='squeeze')this.blood.burst(p,kind==='beak'?3:b.kind==='bite'?1.75:.48,d.dir);
    this.app.stage.bubbles?.shed(this.app.player.wet,d.body,p);
  }
  lock(d,b){
    if(d.line.state!=='idle')d.line.cut(this.hunt.time);
    // Keep the raised sleeve through the contact frame. Clearing melee
    // here removes its socket until the next suit pass and sends the
    // shark towards the fallback point behind the diver's mask.
    if(d.move || d.pose.rack?.draw)stepClose(d,null,0,this.hunt.contacts);
    d.combo=0;d.pose.rack=d.pose.tow=null;d.guard=1;
    if(d.local){
      const h=this.hunt;h.watching=null;h.selector.toggle(false);h.aimControl.clear();
      if(h.armed){
        h.weapon=this.app.fishStore?.knives?.[0]||'fists';h.armed=false;
      }
    }else{d.next=this.hunt.time+.62;d.target=null;}
  }
  defend(d,weapon,t){
    const b=d.grapple,m=d.pose.melee,attack=d.pursuer;
    if(!b){
      // Present the left forearm as the jaws approach, not a frame after
      // the damage. The open sleeve is also the physical bite target.
      const lead=attack?.kind!=='bite'?Infinity:
        attack.mode==='rush'?attack.duration*(1-attack.phase):
        attack.mode==='wind'?.52+attack.duration*(1-attack.phase):Infinity;
      if(lead<.69 && !d.pose.rack?.draw && !d.move){
        d.guard=.54;
        const hand=d.pose.melee??={action:'idle',weapon,ready:1,side:'R',u:0};
        hand.defense={mode:'bite',kind:'bite',phase:0,weight:clamp((.69-lead)/.53),age:-lead,escape:0};
      }else if(m)m.defense=null;
      return;
    }
    d.guard=.85;
    const hands=d.pose.melee??={action:'idle',weapon,ready:1,side:'R',u:0};
    hands.defense={mode:b.mode,phase:b.phase,weight:b.mode==='bite'?1:clamp((t-b.start)*7),age:max(0,t-b.start),escape:b.escape,kind:b.kind};
  }
  face(cam,d){
    const b=d.pursuer;
    if(!b || cam.pinOn || !cam.swimView || b.mode==='bump' || this.hunt.watching)return;
    const v=b.mode==='wrap' || b.kind==='wrap' && b.mode==='rush'?beakPoint(b.f):b.f;
    const x=v.x-d.body.x,z=v.z-d.body.z;
    if(hypot(x,z)<.28)return;
    const yaw=atan2(x,z)+PI-cam.yaw,rel=atan2(sin(yaw),cos(yaw));
    // Let the player keep looking around. On contact bring the opponent into
    // view once, without rotating the shark and guard in a feedback loop.
    if(b.kind==='bite' && b.mode==='rush')return;
    if(b.mode==='wind' || b.mode==='rush'||b.mode==='wrap'&&b.phase<.5){
      cam.goalYaw=cam.yaw+rel*.75;
      // The lamp sits below the mask. Lift its pool onto the underside
      // during the reel-in and keep the beak clear of the central prompt.
      const veil=b.f.species==='octopus' && b.kind==='wrap';
      const bias=.07-(veil?.222*(b.mode==='wind'?clamp((b.phase-.44)/.56):1):0);
      cam.goalPitch=max(cam.minPitch,min(cam.maxPitch,atan2(d.body.y-v.y,hypot(x,z))+bias));
    }
  }
  impact(b,d,at,action,held){
    const f=b.f,dir=dirTo(f,d.body);
    // Bring the plume to the visible side of a large body, not inside its skin.
    const site=held?at:action==='spear'?offset(at,dir,min(f.span*.105,2.8)):at;
    const mass=min(1,f.span*.45);
    this.blood.burst(site,action==='spear'?1.6+mass:action==='punch'?.38+mass:.89+mass,dir);
    b.wound={dx:site.x-f.x,dy:site.y-f.y,dz:site.z-f.z,at:this.hunt.time+.14};
    if(b.dead)b.hunter=d;
    if(b.dead)this.sound('thrash',f,.54+mass*.26,1.21-.51*mass);
    if(d.local){
      this.focus=f;this.until=this.hunt.time+(b.dead?1:1.64);
      d.resultUntil=this.hunt.time+.81;
      d.result=this.name(f)+(b.dead?' · Down':held&&b.kind==='wrap'&&action!=='punch'?' · Arm severed':' · −'+b.hit);
    }
  }
  strike(d,f,action,weapon,hit){
    return this.fight.strike(f,d,action,weapon,this.hunt.time,hit);
  }
  spear(d,l,t){
    const b=this.strike(d,l.f,'spear','tideglass',l.end);
    if(!b)return false;
    if(b.dead){
      // Preserve retrieval for a landed small fish, never double-credit
      // a corpse as both a line catch and a harvest.
      if(!large(l.f) && !l.f.giant && !['jelly','reef-crab','crab','jellyfish','sea-turtle'].includes(l.f.species)){
        b.pose=null;return true;
      }
      l.cut(t,'slain');return false;
    }
    l.state='tow';l.overload=true;
    l.fightTime=min(l.fightTime,3.55+3.4/Math.sqrt(l.f.span));
    return false;
  }
  get pickup(){
    const f=this.processing||this.corpse;
    return !!f && !large(f);
  }
  swimming(){
    const p=this.app.player;
    return p.active && p.swim && !p.surfacing && !p.air && p.state==='walk' && !this.app.focus?.down();
  }
  get prompt(){
    const d=this.hunt.player;
    if(trapped(d))return 'Break free';
    if(this.pickup)return this.processing?'Picking up…':'Pick up';
    return this.processing?'Harvesting…':this.corpse?'Harvest':'';
  }
  act(){
    const d=this.hunt.player;
    if(this.fight.escape(d,this.hunt.time))return true;
    if(this.processing)return true;
    if(!this.corpse||d.grapple||d.move||d.line.state!=='idle')return false;
    this.harvest(d,this.corpse);return true;
  }
  bodyNear(d,t,onlyPickup=false){
    let best=null,score=Infinity;
    for(const f of this.fight.active){
      const b=f.battle;
      if(!b?.dead || b.pending || f.taken || f.tide || t-f.drawn>.24)continue;
      const whole=!large(f);
      if(whole ? !d.local || !recoverable(f,t) : onlyPickup || !partsFor(animalId(f),f.span).length)continue;
      const q=whole?f:flank(f,d.body),distance=gap(q,d.body);
      if(distance>(whole?PICKUP_REACH:HARVEST_REACH) || !this.hunt.visible(d.body,q))continue;
      const cost=distance+.7*(1-d.dir.dot(dirTo(d.body,q)));
      if(cost<score){best=f;score=cost;}
    }
    return best;
  }
  async harvest(d,f){
    const b=f.battle,id=animalId(f),stamp=this.stamp,whole=!large(f);
    const reach=whole?PICKUP_REACH:HARVEST_REACH;
    const contact=whole?point(f):flank(f,d.body);
    if(!b?.dead || b.pending || d.processing || f.tide || f.taken ||
       gap(contact,d.body)>reach || !this.hunt.visible(d.body,contact))return;
    if(whole && (!d.local || !this.swimming() || !recoverable(f,this.hunt.time)))return;
    const guest=!auth.account,parts=whole?null:partsFor(id,f.span);
    if(!whole && !parts.length)return;
    d.processing=f;b.pending=true;
    if(d.local){this.processing=f;this.corpse=null;this.hunt.aimControl.clear();}
    let ticket;
    try{
      if(!guest){
        const r=await request({action:'start',method:whole?'pickup':'harvest',species:id,metres:f.span,
          contact,...(!d.local?{agent:d.agent}:{})});
        if(!r.ticket)throw Error('Collection unavailable');
        ticket=r.ticket;
      }
      b.collect=performance.now();
      if(whole)b.scoop=contact;
      this.sound('grab',d.body,.47,.74);
      await new Promise(resolve=>setTimeout(resolve,whole?PICKUP_MS+40:HARVEST_MS));
      // Check the original spot, not the cosmetic pull towards the hands.
      const end=whole?contact:flank(f,d.body);
      if(this.stamp!==stamp || f.battle!==b || f.taken || f.tide || d.grapple ||
         (whole?!this.swimming():!this.party.includes(d)) ||
         gap(end,d.body)>reach+.36 || !this.hunt.visible(d.body,end))
        throw Error('Stay beside the body');
      let result;
      if(ticket){
        const key=ticket;ticket=null;
        result=await request({action:'land',ticket:key});
        if(!result.ok)throw Error(result.text||'Unable to collect');
      }
      if(stamp!==this.stamp)return;
      if(!guest)this.app.inventory?.refresh?.();
      if(result?.dex)this.app.fishdex?.refresh?.();   // (pick-ups and harvests count in the Fishdex too)
      const dexNote=result?.dex&&d.local?result.dex.fresh?' · 📖 New in your Fishdex':result.dex.record?' · 🥇 Fishdex record':'':'';
      if(whole)this.app.dives?.land(id,this.name(f),f.span);
      const text=whole?Math.round(f.span*100)+' cm · '+(guest?'Guest log only':'In inventory'):
        (result?.text||parts.map(p=>p.count+' × '+p.name.split(' ').at(-1)).join(' · '))+(guest?' · Guest preview':'');
      this.app.toast((d.local?'':d.name+' · ')+this.name(f)+' · '+text+(result?.value?' · '+fmtVc(result.value):'')+dexNote,'good',whole?2900:4100);
      this.sound('latch',d.body,.53,.82);
      this.fight.clear(f,this.hunt.time,true);
    }catch(e){
      if(ticket)request({action:'cancel',ticket}).catch(()=>{});
      if(whole && b.scoop && b.pose)Object.assign(b.pose,contact);
      const reason=whole && e.code==='catch'?'Pickup needs the game server update':e.message;
      if(this.stamp===stamp)this.app.toast(reason||'Collection unavailable','',2400);
    }finally{
      b.pending=false;b.collect=null;b.scoop=null;
      if(d.processing===f)d.processing=null;
      if(this.processing===f)this.processing=null;
    }
  }
  frame(on,t,dt){
    const h=this.hunt,d=h.player,party=this.party;
    party.length=0;
    if(on)party.push(d);
    for(const a of h.buddies.values()){
      if(!a.life && t>=a.recoverAt)a.life=100;
      if(a.diving && a.mine && a.q.air>5 && !a.q.wade && a.life!==0 && a.q.mode!=='return' &&
         a.q.mode!=='up' && gap(a.body,this.app.stage.camera.position)<42)party.push(a);
    }
    this.fight.tick(h.options,party,t,dt);
    for(const f of this.fight.active){
      const b=f.battle;
      if(t-f.drawn>.25)continue;
      if(b.scoop && b.pose && d.processing===f && gap(d.body,b.scoop)<=PICKUP_REACH+.36){
        // Draw the same inert fish into the diver's reach, never a second
        // live fish playing the struggling hand-catch animation.
        const u=clamp((performance.now()-b.collect)/PICKUP_MS);
        const near=offset(d.body,dirTo(d.body,b.scoop),min(.44,gap(d.body,b.scoop)));
        near.y-=.15;
        // Lower a catch in front of the mask into the right side of
        // the frame instead of pulling its flank through the near plane.
        const cam=this.app.stage.camera,fp=this.app.cam.fpK;
        if(fp && pocket.subVectors(b.scoop,cam.position).dot(d.dir)>.28){
          pocket.set(.24,-.49-.22*f.span,-.43-.32*f.span).applyQuaternion(cam.quaternion).add(cam.position);
          near.x+=(pocket.x-near.x)*fp;
          near.y+=(pocket.y-near.y)*fp;
          near.z+=(pocket.z-near.z)*fp;
        }
        near.y=min(near.y,b.level-.11);
        if(h.visible(d.body,b.scoop) && h.visible(b.scoop,near))Object.assign(b.pose,mix(b.scoop,near,u*u*(3-2*u)));
      }
      if(b.mode==='bite' && t>=(b.bleedAt??0)){
        b.bleedAt=t+.24;
        this.blood.burst(this.guard(b.diver),.25,b.diver.dir);
      }
      if(b.kind==='bite'||b.kind==='nip')this.jaws.draw(f,t,dt);
      // Give the wrapping links a little room around the mask. Don't
      // steer a companion's arms towards a spectator's camera.
      if(f.species==='octopus'){
        if(b.diver)b.localHold=b.diver===d;
        b.mask=b.localHold && b.pose && !b.dead && !h.watching && this.app.cam?.fpK>.6
          ? this.app.stage.camera.position : null;
      }
      if(b.kind==='wrap'||b.severed)this.arms.draw(f,t,dt);
      if(b.wound && t>=b.wound.at && t-b.hitAt<(b.dead?2.5:1.5)){
        const w=b.wound;w.at=t+.24;
        const k=Math.exp(-(t-b.hitAt)*.78);
        this.blood.burst({x:f.x+w.dx,y:f.y+w.dy,z:f.z+w.dz},(.23+.18*min(f.span,3))*k);
      }
    }
    this.arms.end();this.jaws.end();this.blood.step(dt);
    this.corpse=(on || this.swimming()) && !this.processing && !d.move && !d.grapple && !h.watching &&
      d.line.state==='idle'?this.bodyNear(d,t,!on):null;
  }
  show(t,wet,touch){
    const h=this.hunt,d=h.player,b=d.pursuer;
    const show=wet && !h.watching && !h.selector.open;
    let f=show && (b?.f || this.processing || this.corpse || d.line.f || h.aim?.f || h.near?.f);
    if(show&&!f && !h.armed && !h.handTarget && !h.netTarget){
      const p=focusFish(h.options,this.app.stage.camera.position,d.dir,d.body,t,h.visible,touch);
      if(p && large(p.f))f=p.f;
    }
    if(show && !f && t<this.until && t-this.focus?.drawn<.2)f=this.focus;
    if(show && this.pickup && !b)h.tag.textContent=this.name(this.processing||this.corpse);
    const active=!!f && (large(f)||!!b);
    this.meter.hidden=!active;
    h.hud.classList.toggle('dh-target',active);
    if(!active)return;
    const s=f.battle,full=s?.max??constitution(f),hp=s?.hp??full,k=100*hp/full;
    const work=!!this.processing;
    const fill=work?100*clamp((performance.now()-(s?.collect??performance.now()))/HARVEST_MS):k;
    const lag=!work && t-s?.hitAt<.54?min(100,k+100*s.hit/full):fill;
    this.meter.style.setProperty('--hp',fill.toFixed(2));
    this.meter.style.setProperty('--before',lag.toFixed(2));
    this.meter.classList.toggle('alert',!!b);
    this.meter.classList.toggle('spent',!work&&!hp);
    const title=work?'Harvesting':!hp?'Down':hp+' / '+full;
    if(title!==this.hp.textContent)this.hp.textContent=title;
    let note='';
    if(trapped(d)){
      const pct=Math.floor(b.escape*100);
      const counter=isBlade(h.weapon)?b.kind==='wrap'?'Cut arms':'Stab head':'Punch';
      note=counter+'  /  '+(touch?'Tap Break free':'Tap E')+' · '+pct+'%';
      if(b.kind==='wrap' && large(f))note+=' · '+Math.ceil((1-b.phase)*b.duration)+'s';
    }else if(b)note=labels[b.kind]+(b.mode==='bump'?'':' · Dodge');
    else if(!work && !hp && this.corpse===f)note=touch?'Tap Harvest':'E · Harvest';
    this.note.hidden=!note;
    if(this.note.textContent!==note)this.note.textContent=note;
    if(!h.tag.textContent || b || work || this.corpse)h.tag.textContent=this.name(f);
  }
}
