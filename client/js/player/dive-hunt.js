// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { bus } from '../core/state.js';
import { post } from '../core/net.js';
import { auth } from '../core/auth.js';
import { h } from '../core/util.js';
import { speciesOf } from '/shared/fish-species.js';
import { clearSight } from '../render/ocean-habitat.js';
import { CLIP } from '../render/anim.js';
import { besideHull } from './rail-climb.js';
import { SPECIES } from '../render/ocean-residents.js';
import { TideFX } from '../render/tide-fx.js';
import { TideLine, centre, gap, point, dirTo, offset, focusFish, heavy, available } from './tide-line.js';

const {sin,cos,abs,min,max,hypot}=Math;
const name=f=>f.label||SPECIES[f.species]||speciesOf(f.species)?.name||f.species;
const url='/api/fishing/dive';
const clamp=x=>min(1,max(0,x));
const vessel=p=>p?.active && p.swim && p.diving && !p.surfacing && !p.air && p.state!=='drive';
const turn=(a,b)=>Math.atan2(sin(b-a),cos(b-a));

export class DiveHunt {
  constructor(app){
    this.app=app;this.buddies=new Map();this.big=new Set();this.options=[];
    this.armed=false;this.time=0;this.aim=null;this.netTarget=null;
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
    this.ui();
    app.agents.diveTeam=this;
    bus.on('frame',(dt,now)=>this.frame(min(dt,.1),now/1000));
    bus.on('msg:harbour',m=>this.team(m.crew||[]));
    bus.on('net',on=>{if(!on)this.team([]);});
    bus.on('auth',()=>{this.stop();this.team([]);});
    bus.on('mode',mode=>{if(mode!=='play')this.stop();});
  }
  diver(data){
    const d={local:!data,pose:{tilt:0},dir:new THREE.Vector3(),body:new THREE.Vector3(),...data};
    d.line=new TideLine((type,l)=>this.event(d,type,l));
    return d;
  }
  stop(){
    this.armed=false;this.aim=null;this.netTarget=null;
    if(this.line.state!=='idle')this.line.cut(this.time);
    this.hud.hidden=true;
  }
  ui(){
    const a=this.app;
    this.hud=document.getElementById('ui').appendChild(h(`<div id="dive-hunt" hidden>
      <div class="dh-focus"><i></i><span></span></div>
      <div class="dh-switch"><button data-dh="arm">Arm</button><button data-dh="view">View</button></div>
      <button class="dh-action" data-dh="fire">Fire</button></div>`));
    const q=k=>this.hud.querySelector(k);
    this.arm=q('[data-dh="arm"]');this.view=q('[data-dh="view"]');this.fire=q('[data-dh="fire"]');this.tag=q('span');
    this.hud.addEventListener('pointerdown',e=>{
      const k=e.target.dataset.dh;if(!k)return;
      e.stopPropagation();e.preventDefault();this.action(k);
    });
    this.hud.addEventListener('click',e=>{if(e.detail===0)this.action(e.target.dataset.dh);});
    window.addEventListener('pointerdown',e=>{
      if(e.button!==0 || e.pointerType==='touch'||!this.armed||!vessel(a.player)||this.hud.hidden)return;
      if(e.target!==a.stage.renderer.domElement && !a.cam.locked)return;
      if(e.target.closest?.('button,input,textarea,.panel'))return;
      if(this.line.state==='idle'){e.preventDefault();e.stopPropagation();this.action('fire');}
    },true);
  }
  key(e){
    const k=({KeyR:'arm',KeyB:'view',KeyX:'cut',KeyV:'fire'})[e.code];
    if(!k || this.hud.hidden || (!this.armed && (k==='cut'||k==='fire')))return false;
    if(!e.repeat)this.action(k);return true;
  }
  action(k){
    const a=this.app,p=a.player,t=this.time,l=this.line;
    if(this.hud.hidden||!p.swim)return;
    if(k==='view'){const before=a.cam.goalPitch;a.cam.setFP(!a.cam.fp);a.cam.goalPitch=before;return;}
    if(k==='arm'){
      if(!a.fishStore?.spear){a.toast('Tideglass · Marina › Dock Store › Dive','',2500);return;}
      this.armed=!this.armed;
      if(!this.armed)l.cut(t);
      else if(!p.diving)a.toast('Armed · Dive to fish','good',1800);
      this.updateHUD(t);return;
    }
    if(!this.armed)return;
    if(k==='cut'||k==='fire' && l.state==='tow'){l.cut(t);this.updateHUD(t);return;}
    if(k!=='fire'||!vessel(p)||!a.fishStore?.spear)return;
    const d=this.player;
    if(!d.fx||!d.fx.shell.visible)return;
    if(!this.visible(d.body,d.fx.out))return a.toast('Move clear of the rock','',1250);
    l.start(d.fx.out,d.dir,this.aim,t);
  }
  updateHUD(t){
    const {app:a,armed,line:l,aim}=this,p=a.player,wet=vessel(p);
    const own=a.fishStore?.spear,hide=!p.active||!p.swim||p.surfacing||(!own&&!wet);
    this.hud.hidden=hide;if(hide)return;
    const touch=matchMedia('(pointer:coarse)').matches;
    this.arm.hidden=!own;
    this.arm.textContent=(armed?'Disarm':touch?'Arm':'Arm spear')+(touch?'':' · R');
    this.arm.setAttribute('aria-pressed',String(armed));
    this.view.textContent=(a.cam.fp?'3rd':'1st')+(touch?'':' · B');
    const tow=l.state==='tow',reload=t<l.ready;
    this.hud.classList.toggle('dh-aiming',armed&&wet);
    this.hud.classList.toggle('dh-locked',!!aim);
    this.hud.classList.toggle('dh-tow',tow);
    this.fire.disabled=!tow && (l.state!=='idle'||reload);
    this.fire.textContent=tow?(touch?'Cut':'Cut line · X'):reload?'Reload':l.state==='idle'?(touch?'Fire':'Fire · V'):'Line out';
    const pct=tow?clamp(l.age/(l.fightTime||10)):reload?clamp((t-l.ready+1.19)/1.19):0;
    this.fire.style.setProperty('--progress',Math.round(pct*100)+'%');
    const s=tow?name(l.f)+' · Towed · '+Math.round(100*pct)+'%':l.state==='retrieve'?'Retrieving':l.state==='struggle'?'On the line':reload?'Reloading':aim?name(aim.f)+' · '+gap(aim.hit,this.player.body).toFixed(1)+' m':'';
    if(this.tag.textContent!==s)this.tag.textContent=s;
  }
  // A claim opens at contact. Never issue an inventory item from the
  // renderer: only the server can accept a catch for its individual owner.
  begin(d,f,method){
    if(!auth.account)return null;
    const data={action:'start',method,species:f.giant&&f.species==='squid'?'giant-squid':f.species,
      metres:f.span,...(!d.local?{agent:d.agent}:{})};
    return post(url,data).then(r=>({id:r.ticket,at:performance.now()})).catch(e=>{d.error=e.message;return null;});
  }
  async complete(d,f,ticket,net=false){
    const who=d.local?'':d.name||'Buddy',cm=Math.round(f.span*100),what=(who?who+' · ':'')+name(f)+' · '+cm+' cm';
    let stored=false,reason='';
    if(ticket){
      const issued=await ticket,id=issued?.id;
      if(id)try{
        const still=(net?710:heavy(f)?4050+min(7000,Math.round(f.span*100)*5):950)-(performance.now()-issued.at);
        if(still>0)await new Promise(done=>setTimeout(done,still));
        const r=await post(url,{action:'land',ticket:id});
        stored=!!r.ok;reason=r.text||'';
        if(stored)this.app.inventory?.refresh?.();
      }catch(e){reason=e.message;}
      else reason=d.error||'Catch not confirmed';
    }
    if(stored||!ticket)this.app.dives?.land(f.species,name(f),f.span,who);
    this.app.toast(what+(stored?(d.local?' · In inventory':' · In their inventory'):ticket?' · '+reason:' · Guest log only'),stored||!ticket?'good':'',2900);
  }
  event(d,type,l){
    const t=this.time;
    if(type==='cast')d.fired=t;
    if(type==='hit'){
      d.fx?.hit(l,t);
      if(d.local||d.mine)d.claim=this.begin(d,l.f,'spear');
      d.lastHit=t;
    }
    if(type==='landed'){
      if(d.local||d.mine)this.complete(d,l.f,d.claim);
      d.claim=null;
    }
    if(type==='cut'||type==='lost'){
      d.fx?.unhook(t);
      d.claim?.then(r=>r && post(url,{action:'cancel',ticket:r.id}).catch(()=>{}));d.claim=null;
      if(d.local||d.mine)this.app.toast((d.local?'':d.name+' · ')+(type==='cut'?'Line cut':'Line parted')+' · No catch','',1800);
    }
  }
  catchNet(d=this.player,f=this.netTarget){
    if(d.local&&this.armed)return false;
    const t=this.time;
    if(!available(f,t)||d.line.state!=='idle'||heavy(f)||gap(d.body,f)>5||!this.visible(d.body,f)||t<d.netAt)return false;
    if(d.local&&(!vessel(this.app.player)||this.app.dives?.id==='free'))return false;
    const ticket=this.begin(d,f,'net');
    f.until=t+21;f.alert=1;f.taken=true;d.netAt=t+2.8;
    if(d.local)this.netTarget=null;
    setTimeout(()=>this.complete(d,f,ticket,true),1050);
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
    if(f.tide||t<f.flightUntil){
      const age=t-(f.tide?.latched??f.flightUntil-2.8);
      const force=f.tide?1:clamp((f.flightUntil-t)/2.8);
      const fwd=force*min(2.6,age*2.7);
      p.yaw+=sin(age*4)*force*.33;p.roll=(p.roll||0)+sin(age*8.6)*force*.18;
      p.x+=fwd*sin(p.yaw);p.z+=fwd*cos(p.yaw);
      p.rate=1.85;p.mode='Alert';p.strike=1;
    }
    Object.assign(f,point(p),{yaw:p.yaw,pitch:p.pitch,swam:t,drawn:t});
    this.big.add(f);return true;
  }
  frame(dt,t){
    const {app:a,player:d}=this,p=a.player;
    this.time=t;
    if(!p.active||!p.swim||p.surfacing||p.state==='drive'||!a.fishStore?.spear)this.armed=false;
    const on=vessel(p);
    if(!on && this.line.state!=='idle')this.line.cut(t);
    this.options.length=0;
    for(const f of this.big)if(t-f.drawn>.24)this.big.delete(f);
    if(on||this.buddies.size){
      for(const list of [a.oceanLife?.school?.members,a.inlandFish?.members,this.big]){
        if(list)for(const f of list)if(t-f.drawn<.16 && available(f,t))this.options.push(f);
      }
    }
    this.aim=null;this.netTarget=null;
    if(p.active && p.swim){
      d.body.copy(centre(p));d.index=p.extra.app;d.yaw=p.yaw;
      const camera=a.stage.camera;camera.getWorldDirection(d.dir);
      if(on && (this.armed||a.dives?.id!=='free')){
        const aim=focusFish(this.options,camera.position,d.dir,d.body,t,this.visible,matchMedia('(pointer:coarse)').matches);
        if(this.armed)this.aim=aim;
        else{
          const near=a.oceanLife?.expedition?.target;
          const f=aim?.f||near;
          if(available(f,t)&&!heavy(f)&&gap(d.body,f)<=5 && this.visible(d.body,f))this.netTarget=f;
        }
      }
      this.updateHUD(t);
    }else this.hud.hidden=true;
    if(d.fx||this.armed)this.draw(d,on&&this.armed,dt,t);
    for(const b of this.buddies.values())this.decide(b,t,dt);
  }
  draw(d,on,dt,t){
    const fx=d.fx??=new TideFX(this.app.stage.scene);
    d.pose.kick=max(0,1-(t-(d.fired??-10))/.39)**2;
    d.pose.reload=clamp(1-(d.line.ready-t)/1.19);
    d.pose.tug=d.line.pull?d.line.strain:0;
    d.pose.tilt=Math.asin(max(-.95,min(.95,-d.dir.y)));
    if(!on && d.line.state!=='idle')d.line.cut(t);
    else d.line.tick(fx.hand,d.body,t,dt,this.visible);
    fx.draw(this.app,d,on,t,dt);
  }
  team(rows){
    const keep=new Set();
    for(const [boat,i,,,,,q] of rows){
      if(!q||!Number.isInteger(i))continue;
      keep.add(i);
      let d=this.buddies.get(i);
      if(!d){
        const mine=q.owner===this.app.remote?.me?.pid;
        d=this.diver({index:i,mine,agent:q.agent,name:q.name,yaw:q.yaw,phase:.33,at:this.time,
          next:this.time+1.6,seenCut:q.cut,side:i%2?1:-1});
        d.body.copy(centre(q));this.buddies.set(i,d);
      }
      d.q=q;d.boat=boat;d.mine=q.owner===this.app.remote?.me?.pid;
      if(q.cut!==d.seenCut){d.line.cut(this.time);d.seenCut=q.cut;d.next=this.time+4;}
    }
    for(const [i,d] of this.buddies)if(!keep.has(i)){
      if(d.line.state!=='idle')d.line.cut(this.time);
      d.fx?.dispose();this.buddies.delete(i);
    }
  }
  renderAgent(A,i,frame,dt,cp){
    const d=this.buddies.get(i),q=d.q,body=d.body;
    const underwater=q.depth>.39,armed=q.mode==='hunt'&&underwater;
    const goal=centre(q),tow=d.line.pull;
    if(tow){
      goal.x+=tow.x*1.4;goal.z+=tow.z*1.4;goal.y+=tow.y*.68;
    }else if(d.target && underwater && gap(q,d.target)<9){
      const v=dirTo(goal,d.target),k=min(1.52,max(0,gap(goal,d.target)-2.45));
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
    const speed=min(tow?5.4:4.7,gap(body,goal)*4.3);
    body.lerp(goal,min(1,speed*dt/max(.002,gap(body,goal))));
    const want=d.target||d.line.f;
    const yaw=want?Math.atan2(want.x-body.x,want.z-body.z):q.yaw;
    d.yaw+=turn(d.yaw,yaw)*(1-Math.exp(-dt*7));
    const tilt=want?Math.atan2(body.y-want.y,hypot(body.x-want.x,body.z-want.z)):Math.atan2(body.y-goal.y,.86);
    d.dir.set(sin(d.yaw)*cos(tilt),-sin(tilt),cos(d.yaw)*cos(tilt));
    d.phase=(d.phase+dt*(armed?.78+speed*.15:.35+speed*.28))%1;
    const clip=q.wade?(speed>.3?CLIP.walk:CLIP.idle):entering?CLIP.swim_dive:underwater?(armed||speed>1.4?CLIP.swim_kick:speed>.3?CLIP.swim_under:CLIP.swim_hover):speed>.45?CLIP.swim:CLIP.swim_idle;
    const x=body.x,z=body.z,y=body.y-.98+(entering?.41*sin(clamp((this.time-d.at)/.97)*Math.PI):0);
    A.rx[i]=x;A.ry[i]=y;A.rz[i]=z;A.yaw[i]=d.yaw;A.ctx[i]=-1;A.last[i]=frame;A.mov[i]=1;
    const dist=gap(body,cp);
    A.vis[i]=dist<48?1:0;
    if(dist<48){
      A.chars.push(dist<14?0:1,x,y,z,d.yaw,clip,d.phase,clip,d.phase,0,i,0,0,0,false,0,armed?d.pose:entering?.85:tilt,q.wade?undefined:q.kit);
      if(dist<20){
        const w=terrain.ground.water(x,z);
        if(w)A.swimmers?.touch('dive'+i,x,y,z,d.yaw,{...w,bed:floor},!q.wade,speed,underwater,tilt,d.phase);
      }
    }
    return true;
  }
  decide(d,t,dt){
    const q=d.q,active=q.depth>.39 && q.air>5 && (q.mode==='hunt'||q.mode==='net');
    const armed=active&&q.mode==='hunt',l=d.line;
    if(!active||gap(this.app.stage.camera.position,d.body)>42){
      d.target=null;
      if(d.fx)this.draw(d,false,dt,t);return;
    }
    if(l.state==='tow' && (q.air<14 || l.strain>.94 && l.age>2 && (d.index%3!==0||q.depth>106))){
      l.cut(t);d.next=t+4;
    }
    if(l.state!=='idle'||t<d.next||t<l.ready)d.target=null;
    else{
      if(!available(d.target,t)||gap(d.body,d.target)>(armed?12:5)||!this.visible(d.body,d.target)){
        d.target=null;let score=Infinity;
        for(const f of this.options){
          const dist=gap(d.body,f);
          if(f===this.aim?.f || f===this.netTarget || dist>(armed?10:4.8) ||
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
