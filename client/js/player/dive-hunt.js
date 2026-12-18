// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { helm, finDrive, swimSlide, diveWaypoint, followDive, limitDive } from './swim-dynamics.js';
import { surfaceDraft } from './swim-motion.js';
import { bus } from '../core/state.js';
import { post } from '../core/net.js';
import { fmtVc } from '../../../shared/play.js';
import { auth } from '../core/auth.js';
import { h } from '../core/util.js';
import { speciesOf } from '/shared/fish-species.js';
import { clearSight } from '../render/ocean-habitat.js';
import { CLIP } from '../render/anim.js';
import { besideHull } from './rail-climb.js';
import { SPECIES } from '../render/ocean-residents.js';
import { isBlade, loadout, beginMove, stepClose, closeTarget, nextStrike } from './dive-close.js';
import { DiveCombat } from './dive-combat.js';
import { trapped, large } from './sea-fight.js';
import { DiveSelector } from './dive-selector.js';
import { DiveAim } from './dive-aim.js';
import { brace, towOrbit } from './tow-response.js';
import { stepRack } from '../render/tide-handoff.js';
import { TideFX } from '../render/tide-fx.js';
import { TideLine, centre, gap, point, dirTo, offset, focusFish, heavy, oversized, available, recoverable } from './tide-line.js';

const {sin,cos,abs,min,max,hypot}=Math;
const name=f=>f.label||SPECIES[f.species]||speciesOf(f.species)?.name||f.species;
const url='/api/fishing/dive';
const clamp=x=>min(1,max(0,x));
const vessel=p=>p?.active && p.swim && p.diving && !p.surfacing && !p.air && p.state!=='drive';
const turn=(a,b)=>Math.atan2(sin(b-a),cos(b-a));

export class DiveHunt {
  constructor(app){
    this.app=app;this.buddies=new Map();this.big=new Set();this.options=[];
    this.weapon='fists';this.armed=false;this.time=0;this.aim=null;this.netTarget=null;
    this.player=this.diver();this.line=this.player.line;
    this.visible=(a,b)=>{
      const T=app.terrain;
      if(T.oceanAtlas && app.player.wet?.kind==='sea')return clearSight(T.oceanAtlas,a,b);
      const n=Math.ceil(gap(a,b)*2.5);
      for(let i=1;i<n;i++){
        const k=i/n,x=a.x+(b.x-a.x)*k,z=a.z+(b.z-a.z)*k,y=a.y+(b.y-a.y)*k;
        if(T.pointHeight(x,z)>y)return false;
      }
      return true;
    };
    this.contacts={
      contact:(d,a)=>this.contact(d,a),
      finish:(d,a)=>{if(d.local||d.mine)this.complete(d,a.caught,a.ticket,'hand');},
      cancel:(d,a)=>{
        a.ticket?.then(r=>r && post(url,{action:'cancel',ticket:r.id}).catch(()=>{}));
        if(a.caught)a.caught.until=this.time+.28;
      }
    };
    this.ui();
    this.combat=new DiveCombat(this,name);
    this.selector=new DiveSelector(this);
    this.aimControl=new DiveAim(this);
    bus.on('preframe',dt=>this.aimControl.step(dt));
    app.agents.diveTeam=this;
    bus.on('msg:harbour',m=>this.team(m.crew||[]));
    bus.on('net',on=>{if(!on)this.team([]);});
    bus.on('auth',()=>{this.stop();this.team([]);});
    bus.on('mode',mode=>{if(mode!=='play')this.stop();});
  }
  diver(data){
    const d={local:!data,pose:{tilt:0},dir:new THREE.Vector3(),body:new THREE.Vector3(),...data};
    // Resolve after character submission, for the player and each buddy.
    d.waist=()=>this.app.agents.chars.diveWaist(d.index);
    d.line=new TideLine((type,l)=>this.event(d,type,l));
    return d;
  }
  // Sample before character posing. The visible hands, view model,
  // muzzle, cues and controls all consume this exact frame of the clip.
  equip(d,carry,wanted,dt,t){
    const {pose,line}=d;
    const last=pose.rack;
    const reloading=last?.ready && t<line.ready;
    pose.rack=carry ? stepRack(last,wanted||reloading||pose.sight>0,min(.1,dt)) : null;
    const rack=pose.rack;
    pose.fins=d.local ? this.app.player.fins : d.fins;
    pose.reload=rack && !rack.ready ? rack.load : clamp(1-(line.ready-t)/1.19);
    pose.kick=max(0,1-(t-(d.fired??-10))/.39)**2;
    if(!pose.tow?.lock)pose.tilt=Math.asin(max(-.98,min(.98,-d.dir.y)));
    const free=rack?.ready && line.state==='idle' ? clamp((pose.reload-.82)/.18):0;
    // Release the foregrip smoothly; take it back for sight, line and load.
    const goal=free*(1-(pose.sight||0))*(1-(pose.tow?.weight||0));
    pose.paddle=carry ? (pose.paddle||0)+(goal-(pose.paddle||0))*(1-Math.exp(-dt*18)):0;
  }
  suit(dt,t){
    const p=this.app.player,d=this.player,wet=vessel(p) && !this.app.focus?.down();
    if(!p.swim || p.surfacing || !p.active || !loadout(this.app.fishStore).includes(this.weapon)){
      this.weapon='fists';this.armed=false;
    }
    const blade=isBlade(this.weapon);
    const hands=wet && !this.armed && !d.pose.rack?.draw && !this.watching;
    const move=d.move;
    if(move?.queued && (this.selector.open || this.blocked()))move.queued=false;
    stepClose(d,!wet?null:hands?this.weapon:'stow',min(.1,dt),this.contacts);
    if(move?.queued && !d.move && hands && blade && move.weapon===this.weapon &&
       this.move(d,this.weapon)){
      // Publish the new phase at zero on this frame. A buffered attack
      // must not inherit the old clip's end marker in the HUD or wake.
      stepClose(d,this.weapon,0,this.contacts);
    }
    this.combat.defend(d,this.weapon,t);
    this.equip(d,wet&&!d.grapple&&this.app.fishStore?.spear,this.armed&&!d.pose.melee,dt,t);
    if((d.pose.melee || blade) && !d.pose.rack?.draw)d.pose.tilt=p.swimTilt;
  }
  get engaged(){return this.armed || isBlade(this.weapon) || !!this.player.pose.melee || !!this.player.move;}
  blocked(){
    const a=this.app;
    return this.hud.hidden || a.focus?.down() || a.mapOpen || a.custOpen || a.focus?.menu ||
      a.cam.pinOn || document.querySelector('.modal-back:not(.floating,.hidden),#fishmarket:not(.hidden)');
  }
  select(id){
    if(!loadout(this.app.fishStore).includes(id)||this.combat.processing)return;
    if(this.player.grapple && id==='tideglass')return this.app.toast('Break free first','',1000);
    this.selector.toggle(false,true);
    if(this.player.move || this.line.state!=='idle'||!this.player.grapple && this.time<this.line.ready){
      this.app.toast(this.line.state==='tow'?'Cut the line first':'Hands busy','',1000);return;
    }
    this.watching=null;this.weapon=id;this.armed=id==='tideglass';
    this.aimControl.held=false;this.aim=this.handTarget=this.netTarget=this.near=null;
    this.updateHUD(this.time);
  }
  canZoom(){
    return !this.armed && !this.player.pose.rack?.draw && !this.watching && vessel(this.app.player);
  }
  canAim(){return this.armed && this.player.pose.rack?.ready && this.app.fishStore?.spear && vessel(this.app.player);}
  stop(){
    this.combat.reset();
    this.watching=null;
    this.player.pose.rack=null;
    stepClose(this.player,null,0,this.contacts);
    this.selector.toggle(false);this.weapon='fists';this.near=this.handTarget=null;
    this.aimControl.clear();
    this.armed=false;this.aim=null;this.netTarget=null;
    if(this.line.state!=='idle')this.line.cut(this.time);
    this.hud.hidden=true;
  }
  ui(){
    const a=this.app;
    this.hud=document.getElementById('ui').appendChild(h(`<div id="dive-hunt" hidden>
      <div class="dh-focus"><i></i><span></span></div>
      <div class="dh-tools" id="dh-tools" role="group" aria-label="Weapons" hidden></div>
      <div class="dh-switch"><button data-dh="gear" aria-expanded="false" aria-controls="dh-tools" aria-keyshortcuts="Q"></button><button hidden data-dh="watch">Watch</button></div>
      <button class="dh-action" data-dh="fire">Attack</button></div>`));
    const q=k=>this.hud.querySelector(k);
    this.watch=q('[data-dh="watch"]');
    this.fire=q('[data-dh="fire"]');this.tag=q('span');
    this.hud.addEventListener('pointerdown',e=>{
      const button=e.target.closest('button[data-dh]');
      if(!button || button.disabled || e.button!==0)return;
      const k=button.dataset.dh;
      e.stopPropagation();e.preventDefault();this.action(k);
    });
    this.hud.addEventListener('click',e=>{if(e.detail===0)this.action(e.target.closest('[data-dh]')?.dataset.dh);});
    window.addEventListener('pointerdown',e=>{
      if(e.button!==0 || e.pointerType==='touch' || this.selector.open || this.blocked() || !vessel(a.player) ||
         this.watching || this.armed&&!this.canAim())return;
      if(e.pointerType==='mouse' && (e.buttons&2))return; // chord handled by DiveAim
      if(e.target!==a.stage.renderer.domElement && !a.cam.locked)return;
      if(e.target.closest?.('button,input,textarea,.panel'))return;
      if(this.line.state==='idle'){
        if(this.armed){e.preventDefault();e.stopPropagation();}
        this.action('fire');
      }
    },true);
  }
  key(e){
    if(this.hud.hidden || this.app.mapOpen || this.app.custOpen)return false;
    if(this.selector.key(e))return true;
    if((e.code==='KeyE' || e.code==='KeyY' && this.combat.pickup) && this.combat.prompt && !this.blocked()){
      if(!e.repeat)this.combat.act();
      return true;
    }
    const k=({KeyN:'watch',KeyB:'view',KeyX:'cut'})[e.code];
    if(k==='watch' && this.watch.hidden)return false;
    if(!k || (!this.armed && k==='cut'))return false;
    if(!e.repeat)this.action(k);return true;
  }
  // Accept one follow-up during recovery, not a repeated hit for holding.
  canChain(){
    const m=this.player.move;
    return !!m?.contacted && !m.queued && isBlade(m.weapon);
  }
  action(k){
    const a=this.app,p=a.player,t=this.time,l=this.line;
    if(this.hud.hidden||!p.swim)return;
    if(k==='view'){const before=a.cam.goalPitch;a.cam.setFP(!a.cam.fp);a.cam.goalPitch=before;return;}
    if(k==='watch'){
      this.watching=this.watching?null:this.watchable();
      this.updateHUD(t);return;
    }
    if(this.combat.processing)return;
    if(k==='gear'){this.selector.toggle();return;}
    if(loadout(a.fishStore).includes(k)){this.select(k);return;}
    this.selector.toggle(false);
    if(this.watching)return;
    if(!this.armed){
      if(k==='fire' && vessel(p)){
        if(this.canChain())this.player.move.queued=true;
        else this.move(this.player,this.weapon);
      }
      return;
    }
    if(k==='cut'||k==='fire' && l.state==='tow'){l.cut(t);this.updateHUD(t);return;}
    if(k!=='fire'||!vessel(p)||!a.fishStore?.spear)return;
    const d=this.player;
    if(!d.pose.rack?.ready||!d.fx||!d.fx.shell.visible)return;
    if(!this.visible(d.body,d.fx.out))return a.toast('Move clear of the rock','',1250);
    l.start(d.fx.out,d.dir,this.aim,t);
  }
  // A nearby hunt never commandeers someone else's view. Opt in only
  // while your own hands are free, and release when either diver leaves.
  watchable(){
    const p=this.app.player;
    if(!vessel(p)||this.engaged||this.player.pose.rack?.draw||this.line.state!=='idle')return null;
    let nearest=null,range=30;
    for(const d of this.buddies.values()){
      if(!d.mine || d.line.state!=='tow' || !d.pose.tow?.lock || d.q.mode!=='hunt' || !d.diving)continue;
      const dist=gap(p,d.body);
      if(dist>30)continue;
      if(this.watching===d)return d;
      if(dist<range){nearest=d;range=dist;}
    }
    return nearest;
  }
  updateHUD(t){
    const {app:a,armed,line:l,aim}=this,p=a.player,wet=vessel(p);
    const hide=!p.active||!p.swim||p.surfacing||!!a.focus?.down()||p.state!=='walk';
    this.hud.hidden=hide;if(hide){this.selector.toggle(false);return;}
    const touch=matchMedia('(pointer:coarse)').matches;
    const buddy=this.watchable();
    this.watch.hidden=!buddy;
    if(buddy)this.watch.textContent=(this.watching?'Back':'Watch')+(touch?'':' · N');
    this.selector.sync(touch);
    if(this.selector.open && this.blocked())this.selector.toggle(false);
    const tow=l.state==='tow',reload=t<l.ready,rack=this.player.pose.rack;
    const drawing=armed && wet && !rack?.ready;
    const stage=drawing ? (rack?.draw===1?'Loading':'Drawing') : !armed && rack?.draw?'Stowing':'';
    this.hud.classList.toggle('dh-aiming',wet&&!this.watching);
    this.hud.classList.toggle('dh-close',!armed);
    this.hud.classList.toggle('dh-hand',!!this.player.move?.caught);
    this.hud.classList.toggle('dh-locked',!!aim);
    const sight=armed && wet && a.cam.sight>.5;
    this.hud.classList.toggle('dh-sight',sight);
    this.hud.classList.toggle('dh-glass',sight && a.cam.fpK>.97 && a.cam.sight>.97);
    this.hud.classList.toggle('dh-tow',tow);
    this.hud.classList.toggle('dh-touch',touch);
    if(!armed){
      const d=this.player,move=d.move,m=d.pose.melee,blade=isBlade(this.weapon);
      const stowing=rack?.draw || m && m.weapon!==this.weapon;
      const ready=!stowing && (!blade || m?.ready>=.93);
      const label=stowing?'Stowing':!ready?'Drawing':move?.action==='grab'?
        (move.caught?'Holding':move.contacted?'Missed':'Grabbing'):'Attack';
      this.fire.disabled=(!!move && !this.canChain()) || !ready;
      if(this.fire.textContent!==label)this.fire.textContent=label;
      this.fire.title='Left click to attack · Hold right click to zoom';
      this.fire.style.setProperty('--progress',move?Math.round((m?.u||0)*100)+'%':'0%');
      this.hud.classList.toggle('dh-locked',!!this.near||!!this.handTarget);
      const fish=this.handTarget || this.near?.f;
      const s=move?.caught ? '' : t<d.resultUntil ? d.result :
        !move && ready && fish ? name(fish):'';
      if(this.tag.textContent!==s)this.tag.textContent=s;
      this.combat.show(t,wet,touch);
      return;
    }
    this.fire.disabled=!tow && (drawing||l.state!=='idle'||reload);
    this.fire.textContent=tow?(touch?'Cut':'Cut line · X'):drawing?stage:reload?'Reload':l.state==='idle'?'Attack':'Line out';
    this.fire.title=touch||tow?'':'Hold right mouse to aim · Left click to fire';
    const pct=tow?(l.overload?l.fatigue:clamp(l.age/l.fightTime)):drawing?((rack?.draw||0)+(rack?.load||0))*.5:reload?clamp((t-l.ready+1.19)/1.19):0;
    this.fire.style.setProperty('--progress',Math.round(pct*100)+'%');
    const s=stage || (tow?name(l.f)+(l.overload?' · Line stress · ':' · Towed · ')+Math.round(100*pct)+'%':l.state==='retrieve'?'Retrieving':l.state==='struggle'?'On the line':reload?'Reloading':aim?name(aim.f)+' · '+gap(aim.hit,this.player.body).toFixed(1)+' m'+(aim.f.battle?.dead?' · Reel in':oversized(aim.f)?' · Too large to land':''):'');
    if(this.tag.textContent!==s)this.tag.textContent=s;
    this.combat.show(t,wet,touch);
  }
  // A claim opens at contact. Never issue an inventory item from the
  // renderer: only the server can accept a catch for its individual owner.
  begin(d,f,method){
    if(!auth.account)return null;
    if(method==='hand' && this.app.fishStore?.handReady===false){
      d.error='Hand catches not yet available on this server';return Promise.resolve(null);
    }
    const data={action:'start',method,species:f.giant&&f.species==='squid'?'giant-squid':f.species,
      metres:f.span,...(method==='hand'?{contact:point(f)}:{}),...(!d.local?{agent:d.agent}:{})};
    return post(url,data).then(r=>({id:r.ticket,at:performance.now()})).catch(e=>{d.error=e.message;return null;});
  }
  async complete(d,f,ticket,method='spear'){
    const who=d.local?'':d.name||'Buddy',cm=Math.round(f.span*100),what=(who?who+' · ':'')+name(f)+' · '+cm+' cm';
    let stored=false,reason='',worth='';
    if(ticket){
      const issued=await ticket,id=issued?.id;
      if(id)try{
        const still=(method==='hand'?965:method==='net'?710:heavy(f)?4050+min(7000,Math.round(f.span*100)*5):950)-(performance.now()-issued.at);
        if(still>0)await new Promise(done=>setTimeout(done,still));
        const r=await post(url,{action:'land',ticket:id});
        stored=!!r.ok;reason=r.text||'';
        if(stored && r.value)worth=' · '+fmtVc(r.value);
        if(stored)this.app.inventory?.refresh?.();
        // (the Fishdex counts dive catches too: server/play/angler.js diveLanded)
        if(stored&&r.dex){this.app.fishdex?.refresh?.();if(r.dex.fresh&&d.local)worth+=' · 📖 New in your Fishdex';else if(r.dex.record&&d.local)worth+=' · 🥇 Fishdex record';}
      }catch(e){reason=e.message;}
      else reason=d.error||'Catch not confirmed';
    }
    if(stored||!ticket)this.app.dives?.land(f.species,name(f),f.span,who);
    this.app.toast(what+(stored?(d.local?' · In inventory':' · In their inventory'):ticket?' · '+reason:' · Guest log only')+worth,stored||!ticket?'good':'',2900);
    return stored||!ticket;
  }
  async stowRecovery(d,f,b,ticket){
    // TideLine resets synchronously; reserve the same floating body until
    // the server accepts the catch. On rejection it can be picked up again.
    if(f.battle!==b || b.pending)return;
    b.pending=true;
    try{
      const stored=await this.complete(d,f,ticket);
      if(stored && f.battle===b)this.combat.fight.clear(f,this.time,true);
    }finally{b.pending=false;}
  }
  event(d,type,l){
    this.app.diveSound?.event(d,type,l);
    const t=this.time;
    if(type==='cast')d.fired=t;
    if(d===this.watching && (type==='landed'||type==='cut'||type==='lost'))this.watching=null;
    if(d.pose.tow && (type==='landed'||type==='cut'||type==='lost'))d.pose.tow.lock=false;
    if(type==='hit'){
      d.fx?.hit(l,t);
      const reel=this.combat.spear(d,l,t);
      d.claim=reel && !l.overload && (d.local||d.mine) ? this.begin(d,l.f,'spear') : null;
      d.lastHit=t;
    }
    if(type==='reel' && l.recovery){
      d.claim=d.local||d.mine ? this.begin(d,l.f,'spear') : null;
    }
    if(type==='slain'){
      d.fx?.unhook(t);
      if(d.pose.tow)d.pose.tow.lock=false;
      if(this.watching===d)this.watching=null;
    }
    if(type==='landed'){
      if(l.recovery)this.stowRecovery(d,l.f,l.recovery,d.claim);
      else if(d.local||d.mine)this.complete(d,l.f,d.claim);
      d.claim=null;
    }
    if(type==='cut'||type==='lost'){
      d.fx?.unhook(t);
      d.claim?.then(r=>r && post(url,{action:'cancel',ticket:r.id}).catch(()=>{}));d.claim=null;
      if(d.local||d.mine)this.app.toast((d.local?'':d.name+' · ')+(type==='cut'?'Line cut':l.overload?'Line snapped · Too large':'Line parted')+' · No catch','',1800);
    }
  }
  move(d,weapon,fish=null){
    if(d.processing || !beginMove(d,weapon,fish))return false;
    this.app.diveSound?.event(d,d.move.action,d.line);
    if(d.local){this.handTarget=this.netTarget=null;d.resultUntil=0;}
    return true;
  }
  contact(d,a){
    const t=this.time,grab=a.action==='grab';
    // A punch or sweep can connect with a moving target. A scoop may only
    // close on the fish selected at the start, never a substitute behind it.
    // The biting mouth/coil is already touching the diver, regardless
    // of where a long body is centred or how the camera is orbiting.
    const hold=!grab && trapped(d) && d.grapple;
    const pick=hold ? {f:hold.f,hit:hold.mode==='bite'?this.combat.guard(d):d.body} :
      closeTarget(grab?[a.target]:this.options,d,a.action,t,this.visible,true);
    if(!pick){
      if(grab && d.local){d.result='Slipped away';d.resultUntil=t+.9;}
      return;
    }
    const {f,hit}=pick;
    if(grab){
      const water=d.local?this.app.player.wet:this.app.terrain.ground.water(hit.x,hit.z);
      this.app.stage.bubbles?.shed(water,d.body,hit);
      a.caught=f;
      if(d.local||d.mine)a.ticket=this.begin(d,f,'hand');
      f.until=t+21;f.alert=1;f.taken=true;d.netAt=t+3.1;
      this.app.diveSound?.event(d,'hold',{end:hit,f});
      return;
    }
    if(!this.combat.strike(d,f,a.action,a.weapon,hit))return;
    d.fx?.hit({end:hit,f},t);
    this.app.diveSound?.event(d,'strike',{end:hit,f,blade:isBlade(a.weapon)});
  }
  tryCatch(){
    if(this.combat.act())return true;
    const d=this.player;
    if(!vessel(this.app.player) || this.weapon!=='fists' || this.watching || d.move || this.time<d.netAt)return false;
    const f=this.handTarget;
    if(f)return !!closeTarget([f],d,'grab',this.time,this.visible) && this.move(d,'fists',f);
    return this.catchNet();
  }
  catchNet(d=this.player,f=this.netTarget){
    if(d.pose.rack?.draw || d.move || d.local&&(this.weapon!=='fists'||this.watching))return false;
    const t=this.time;
    if(!available(f,t)||d.line.state!=='idle'||heavy(f)||large(f)||/^(jelly|reef-crab|crab|sea-turtle)$/.test(f.species)||gap(d.body,f)>5||!this.visible(d.body,f)||t<d.netAt)return false;
    if(d.local&&(!vessel(this.app.player)||this.app.dives?.id==='free'))return false;
    this.app.diveSound?.event(d,'net',d.line);
    const ticket=this.begin(d,f,'net');
    f.until=t+21;f.alert=1;f.taken=true;d.netAt=t+2.8;
    if(d.local)this.netTarget=null;
    setTimeout(()=>this.complete(d,f,ticket,'net'),1050);
    return true;
  }
  giant(holder,kind,info,p,t,site){
    if(!holder.diveFish||holder.diveFish.site!==site){
      holder.diveFish={site,species:kind,span:info.span,giant:true,round:['angler','octopus','crab'].includes(kind),label:info.name,fade:1};
    }
    const f=holder.diveFish;
    if(t<f.until)return false;
    if(f.taken){f.taken=false;f.returned=t;}
    f.fade=clamp((t-(f.returned??-5))*.87);
    const battle=f.battle;
    if(battle?.pose){
      Object.assign(p,battle.pose);
      p.mode=battle.dead?'Floating':'Alert';p.strike=battle.dead?0:1;p.jet=0;
      f.rejoin={...point(p),yaw:p.yaw,pitch:p.pitch,at:t};
    }else if(f.rejoin && t-f.rejoin.at<3.6){
      // A pooled, authored route can be several metres away after a fight.
      // Blend back to that moving route rather than teleporting on release.
      const v=f.rejoin,k=clamp((t-v.at)/3.6),w=k*k*(3-2*k);
      for(const key of ['x','y','z','pitch'])p[key]=v[key]+(p[key]-v[key])*w;
      p.yaw=v.yaw+turn(v.yaw,p.yaw)*w;
    }else if(f.tide||t<f.flightUntil){
      // Preserve the same burst across release, rather than snapping
      // back to the patrol position as soon as the line parts.
      const age=t-(f.hitAt??f.tide?.latched??f.flightUntil-2.8);
      const force=f.tide?1:clamp((f.flightUntil-t)/2.8);
      const fwd=force*min(2.6,age*2.7);
      p.yaw+=sin(age*4)*force*.33;p.roll=(p.roll||0)+sin(age*8.6)*force*.18;
      p.x+=fwd*sin(p.yaw);p.z+=fwd*cos(p.yaw);
      p.rate=1+force*(t<f.woundedUntil?.85:.63);p.mode='Alert';p.strike=1;
    }
    Object.assign(f,point(p),{yaw:p.yaw,pitch:p.pitch,roll:p.roll||0,swam:t,drawn:t});
    this.big.add(f);return true;
  }
  facePull(dt){
    const p=this.app.player;
    const focus=brace(p,this.player,centre(p),dt,this.armed && vessel(p));
    if(focus)p.tyaw=focus.yaw;
    return focus;
  }
  track(cam,d=this.watching||this.player){
    if(d.local)this.combat.face(cam,d);
    if(d===this.watching && d!==this.watchable()){this.watching=null;return null;}
    const r=d.pose.tow;
    if(!r?.lock || d.line.state!=='tow' || cam.pinOn)return null;
    if(d.local ? !this.armed || !vessel(this.app.player) : !d.diving || d.q.mode!=='hunt')return null;
    towOrbit(cam,r);
    return r;
  }
  frame(dt,t){
    const {app:a,player:d}=this,p=a.player;
    this.time=t;
    if(this.watching && this.watching!==this.watchable())this.watching=null;
    if(!p.active||!p.swim||p.surfacing||p.state==='drive'||!a.fishStore?.spear)this.armed=false;
    const on=vessel(p) && !a.focus?.down();
    // A downed player skips suit(), including its usual catch cancellation.
    if(!on && (d.move || d.pose.melee))stepClose(d,null,0,this.contacts);
    if(!on && this.line.state!=='idle')this.line.cut(t);
    this.options.length=0;
    for(const f of this.big)if(t-f.drawn>.24)this.big.delete(f);
    if(on||this.buddies.size){
      for(const list of [a.oceanLife?.school?.members,a.oceanLife?.passage?.targets,a.inlandFish?.members,this.big]){
        if(list)for(const f of list)if(t-f.drawn<.16 && available(f,t))this.options.push(f);
      }
    }
    this.aim=null;this.netTarget=this.handTarget=this.near=null;
    if(p.active && p.swim){
      d.body.copy(centre(p));d.index=p.extra.app;d.yaw=p.yaw;
      const camera=a.stage.camera;camera.getWorldDirection(d.dir);
      const free=on && !d.grapple && !d.processing && !d.move && !this.watching && !d.pose.rack?.draw && !this.armed;
      if(free){
        this.near=closeTarget(this.options,d,nextStrike(d,this.weapon),t,this.visible);
        if(this.weapon==='fists' && !(t<d.netAt)){
          this.handTarget=closeTarget(this.options,d,'grab',t,this.visible)?.f;
        }
      }
      if(on && (!d.pose.rack?.draw || d.pose.rack.ready && this.armed) && !this.watching && this.line.state!=='tow' && (this.armed||free && this.weapon==='fists' && !this.handTarget && !(t<d.netAt) && a.dives?.id!=='free')){
        // Keep floating targets separate from the live melee, predator
        // and companion list. Score both in a single line-of-sight pass.
        let targets=this.options;
        if(this.armed)for(const f of this.combat.fight.active){
          if(!recoverable(f,t))continue;
          if(targets===this.options)targets=this.options.slice();
          targets.push(f);
        }
        const aim=focusFish(targets,camera.position,d.dir,d.body,t,this.visible,matchMedia('(pointer:coarse)').matches,this.armed);
        if(this.armed)this.aim=aim;
        else{
          const near=a.oceanLife?.expedition?.target;
          const f=aim?.f||near;
          if(available(f,t)&&!heavy(f)&&!large(f)&&!/^(jelly|reef-crab|crab|sea-turtle)$/.test(f.species)&&gap(d.body,f)<=5 && this.visible(d.body,f))this.netTarget=f;
        }
      }
    }
    this.combat.frame(on,t,dt);
    if(p.active && p.swim){
      this.updateHUD(t);
    }else{
      this.hud.hidden=true;this.selector.toggle(false);
    }
    d.phase=p.swimPhase;
    if(d.fx||d.pose.rack||d.pose.melee||p.swim&&a.cam.fpK>.4&&Math.abs(p.fins?.side)>.12)this.draw(d,on&&this.armed,dt,t);
    for(const b of this.buddies.values())this.decide(b,t,dt);
    const hold=(this.watching||d).grapple;
    if(hold?.mode==='wrap')this.combat.arms.fitSleeve(hold.f,t);
  }
  draw(d,on,dt,t){
    const fx=d.fx??=new TideFX(this.app.stage.scene);
    const out=d.line.state!=='idle';
    if(!on && out)d.line.cut(t);
    else d.line.tick(fx.hand,d.body,t,dt,this.visible);
    // Tick can return a dart after we have already sampled the hands.
    // Keep the rail empty until the next frame begins the recovery.
    if(out && d.line.state==='idle')d.pose.reload=0;
    if(d.line.state==='tow' && d.pose.tow?.lock)this.app.cam.finishTow(d.pose.tow,d.line.end);
    fx.draw(this.app,d,on && !!d.pose.rack,t,dt);
    this.app.diveSound?.grip(d,d.pose.rack?.draw>=.29,t);
  }
  team(rows){
    const keep=new Set();
    for(const [boat,i,,,,,q] of rows){
      if(!q||!Number.isInteger(i))continue;
      keep.add(i);
      let d=this.buddies.get(i);
      if(!d){
        const mine=q.owner!=null && q.owner===this.app.remote?.me?.pid;
        d=this.diver({index:i,mine,agent:q.agent,name:q.name,yaw:q.yaw,phase:.33,at:this.time,
          next:this.time+1.6,seenCut:q.cut,side:i%2?1:-1});
        d.body.copy(centre(q));this.buddies.set(i,d);
      }
      d.q=q;d.boat=boat;d.mine=q.owner!=null && q.owner===this.app.remote?.me?.pid;
      if(q.cut!==d.seenCut){d.line.cut(this.time);d.seenCut=q.cut;d.next=this.time+4;}
    }
    for(const [i,d] of this.buddies)if(!keep.has(i)){
      if(d.line.state!=='idle')d.line.cut(this.time);
      stepClose(d,null,0,this.contacts);
      this.combat.fight.leave(d,this.time);
      d.fx?.dispose();this.buddies.delete(i);
    }
  }
  renderAgent(A,i,frame,dt,cp){
    const d=this.buddies.get(i),q=d.q,body=d.body;
    const underwater=q.depth>.39,armed=!d.grapple && q.mode==='hunt'&&underwater&&q.air>5;
    const weapon=d.grapple?isBlade(q.knife)?q.knife:'fists':q.mode==='fists'?'fists':q.mode==='knife' && isBlade(q.knife)?q.knife:null;
    const goal=centre(q),tow=d.drag||d.line.pull;
    if(tow){
      goal.x+=tow.x*1.4;goal.z+=tow.z*1.4;goal.y+=tow.y*.68;
    }else if(d.target && underwater && gap(q,d.target)<9){
      const v=dirTo(goal,d.target),k=min(1.52,max(0,gap(goal,d.target)-(weapon?.82:2.45)));
      goal.x+=k*v.x;goal.z+=k*v.z;goal.y+=v.y*k;
    }
    const terrain=this.app.terrain,section=terrain?.oceanAtlas?.section(goal.x,goal.z,.35);
    const floor=terrain?.pointHeight(goal.x,goal.z)??-Infinity;
    if(underwater){
      goal.y=min(q.level-.2,max(floor+1.05,goal.y));
      if(section && goal.y<section.top && goal.y>section.ceiling-.89)
        goal.y=body.y>section.ceiling?section.top+1.06:section.ceiling-.89;
      if(!this.visible(centre(q),goal))Object.assign(goal,centre(q));
    }
    if(d.boat && q.mode==='return'){
      const boat=this.app.boating?.poseOf(d.boat);
      if(boat)besideHull(boat,body,goal);
    }
    const entering=d.boat && this.time-d.at<.97;
    const via=underwater && !entering && !tow ? diveWaypoint(d,terrain?.oceanAtlas,body,goal,q.level,dt) : goal;
    if(via===goal && (!underwater || entering || tow))d.detour=null;
    const speed=min(tow?5.4:4.7,gap(body,via)*4.3);
    const prior={x:body.x,y:body.y,z:body.z};
    if(underwater && !entering && !tow)followDive(d,body,via,speed,dt);
    else {d.glide=null;body.lerp(via,min(1,speed*dt/max(.002,gap(body,via))))}
    const want=d.pursuer?.f||d.target||d.line.f;
    const yaw=via!==goal?Math.atan2(via.x-body.x,via.z-body.z):want?Math.atan2(want.x-body.x,want.z-body.z):q.yaw;
    d.diving=underwater;
    const focus=brace(d,d,body,dt,armed);
    if(!focus)helm(d,yaw,dt);
    const look=via!==goal?via:want||goal;
    const targetTilt=underwater?Math.atan2(body.y-look.y,max(.57,hypot(body.x-look.x,body.z-look.z))):0;
    const tilt=d.swimPitch=focus?focus.tilt:(d.swimPitch??0)+(targetTilt-(d.swimPitch??0))*(1-Math.exp(-dt*6));
    if(!q.wade && !entering && terrain?.oceanAtlas?.solids){
      const height=A.chars.bodyScale?.(i)?.[0]||1;
      const touch=swimSlide(terrain.oceanAtlas.solids,prior,body,d.yaw,tilt,{
        height,auto:true,flat:underwater||speed>.45,surface:!underwater,marine:d.grapple?null:this.app.oceanLife?.contacts
      });
      if(underwater){
        if(!limitDive(terrain.oceanAtlas,prior,body,q.level,height))d.glide=null;
      }else if(touch){
        body.y=min(q.level,max(terrain.pointHeight(body.x,body.z)+.96,body.y));
      }
    }
    const step=max(dt,.001);
    const fins=finDrive(d,dt,(body.x-prior.x)/step,(body.y-prior.y)/step,(body.z-prior.z)/step,tilt);
    d.dir.set(sin(d.yaw)*cos(tilt),-sin(tilt),cos(d.yaw)*cos(tilt));
    d.fins=fins;
    const equipped=underwater && !entering && !q.wade && q.air>5;
    stepClose(d,equipped && weapon && !d.pose.rack?.draw && gap(cp,body)<42 ? weapon:null,min(.1,dt),this.contacts);
    this.combat.defend(d,weapon,this.time+dt);
    this.equip(d,equipped&&!d.grapple&&(armed||!!d.pose.rack),armed,dt,this.time+dt);
    d.phase=(d.phase+dt*(armed?.78+speed*.15:.35+speed*.28))%1;
    const clip=q.wade?(speed>.3?CLIP.walk:CLIP.idle):entering?CLIP.swim_dive:
      underwater?(armed?CLIP.swim_kick:fins.lift>.48?CLIP.swim_rise:fins.lift<-.48?CLIP.swim_dive:
        speed>1.4?CLIP.swim_kick:speed>.3?CLIP.swim_under:CLIP.swim_hover):speed>.45?CLIP.swim:CLIP.swim_idle;
    if(d.stroke!==clip){
      d.before=d.stroke??clip;d.previousPhase=d.phase;d.stroke=clip;d.blend=1;
    }
    d.blend=max(0,d.blend-dt/.28);
    const x=body.x,z=body.z;
    let y=body.y-.98+(entering?.41*sin(clamp((this.time-d.at)/.97)*Math.PI):0);
    if(!underwater && !entering && !q.wade){
      // Follow the same moving waterline as the player without steering
      // the companion's server route or moving a submerged line anchor.
      const w=A.swimmers?.water?.('dive'+i,x,y,z,{kind:'sea',level:q.level,bed:floor});
      const prone=speed>.45?1:0;
      d.prone=(d.prone??prone)+(prone-(d.prone??prone))*(1-Math.exp(-dt*6));
      const draft=surfaceDraft(A.chars.bodyScale?.(i)?.[0]||1,d.prone);
      y=max(floor,(w?.surface??q.level)-draft);
    }
    A.rx[i]=x;A.ry[i]=y;A.rz[i]=z;A.yaw[i]=d.yaw;A.ctx[i]=-1;A.last[i]=frame;A.mov[i]=1;
    const dist=gap(body,cp);
    A.vis[i]=dist<48?1:0;
    if(dist<48){
      if(this.watching!==d || this.app.cam.fpK<.6)A.chars.push(dist<14?0:1,x,y,z,d.yaw,clip,d.phase,d.before,d.previousPhase,d.blend,i,0,0,0,false,0,d.pose.rack||d.pose.melee?d.pose:entering?.85:fins,q.wade?undefined:q.kit);
      if(dist<20){
        const w=terrain.ground.water(x,z);
        if(w){
          const contact={...w,bed:floor};
          if(entering && !d.splashed && this.time-d.at>.54 && Math.abs(body.y-q.level)<1.55){
            d.splashed=true;
            A.swimmers?.splash?.(contact,x,z,0,0,.88,'dive'+i);
          }
          A.swimmers?.touch('dive'+i,x,y,z,d.yaw,contact,!q.wade,speed,underwater,tilt,d.phase,false,i,q.kit);
        }
      }
    }
    return true;
  }
  decide(d,t,dt){
    const q=d.q,weapon=q.mode==='fists'?'fists':q.mode==='knife' && isBlade(q.knife)?q.knife:null;
    const active=q.depth>.39 && q.air>5 && !q.wade && (q.mode==='hunt'||q.mode==='net'||weapon);
    const armed=active&&q.mode==='hunt',l=d.line;
    if(d.grapple && d.life!==0){
      if(trapped(d) && !d.move && t>=d.next){
        const counter=weapon||'fists';
        if(this.move(d,counter))d.next=t+.96;
        else this.combat.fight.escape(d,t);
      }
      this.draw(d,false,dt,t);return;
    }
    if(!active||d.life===0||gap(this.app.stage.camera.position,d.body)>42){
      d.target=null;
      stepClose(d,null,0,this.contacts);
      if(d.fx)this.draw(d,false,dt,t);return;
    }
    if(d.mine && !d.move && !d.processing && t>=d.next && l.state==='idle'){
      const f=this.combat.bodyNear(d,t);
      if(f && f!==this.combat.corpse && f.battle.deathAt+3<t && f.battle.hunter===d){
        this.combat.harvest(d,f);d.next=t+6;
      }
    }
    if(weapon){
      if(!d.move && t>=d.next && !d.pose.rack?.draw && l.state==='idle'){
        const hand=weapon==='fists' && d.mine && !(t<d.netAt);
        // Leave the local diver's choice alone. Pursuit stays within
        // the same 1.52 m offset and solid checks used for net fishing.
        const options=this.options.filter(f=>f!==this.handTarget && f!==this.aim?.f && f!==this.netTarget);
        const grab=hand && closeTarget(options,d,'grab',t,this.visible);
        const strike=grab || closeTarget(options,d,nextStrike(d,weapon),t,this.visible);
        if(strike && this.move(d,weapon,grab?grab.f:null)){
          d.next=t+(grab?4.3:1.7);d.target=null;
        }else{
          let range=2.86;d.target=null;
          for(const f of options){
            const dist=gap(f,d.body);
            if(dist<range && this.visible(d.body,f)){range=dist;d.target=f;}
          }
        }
      }else d.target=null;
      this.draw(d,false,dt,t);return;
    }
    if(l.state==='tow' && (q.air<14 || !l.overload && l.strain>.94 && l.age>2 && (d.index%3!==0||q.depth>106))){
      l.cut(t);d.next=t+4;
    }
    if(l.state!=='idle'||t<d.next||t<l.ready||(armed?!d.pose.rack?.ready:d.pose.rack?.draw))d.target=null;
    else{
      if(!available(d.target,t)||gap(d.body,d.target)>(armed?12:5)||!this.visible(d.body,d.target)){
        d.target=null;let score=Infinity;
        for(const f of this.options){
          const dist=gap(d.body,f);
          if(f===this.aim?.f || f===this.handTarget || f===this.netTarget || dist>(armed?10:4.8) ||
             heavy(f)&&(!armed||q.air<17)|| dist<.92 || !this.visible(d.body,f))continue;
          const rank=dist*(1.25-.38*d.dir.dot(dirTo(d.body,f)))+(heavy(f)?1:0);
          if(rank<score){d.target=f;score=rank;}
        }
        d.start=t;
      }
      if(d.target && t-d.start>.6 && d.dir.dot(dirTo(d.body,d.target))>.955){
        const f=d.target;
        if(armed && d.fx?.shell.visible)l.start(d.fx.out,d.dir,{f,u:0,hit:f},t);
        else if(!armed && d.mine)this.catchNet(d,f);
        d.next=t+5.7+d.index%4;d.target=null;
      }
    }
    if(armed||d.fx)this.draw(d,armed,dt,t);
  }
}
