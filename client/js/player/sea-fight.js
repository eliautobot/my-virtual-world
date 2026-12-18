// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One encounter per animal, shared by the local diver and their companions.
// A separate life from the lines: cutting a line never resets accumulated damage.
import { WHOLE_LIMIT } from '../../../shared/dive-catch.js';
import { gap, point, dirTo, offset, contact } from './tide-line.js';

const {sin,cos,hypot,abs,min,max,exp,atan2,PI}=Math;
const clamp=x=>min(1,max(0,x));
const ease=x=>{const k=clamp(x);return k*k*(3-2*k);};
const lerp=(a,b,k)=>a+(b-a)*k;
const delta=(a,b)=>atan2(sin(b-a),cos(b-a));
const blend=(a,b,k)=>a+delta(a,b)*k;
const sharks=new Set(['blacktip','shark','bullshark','hammerhead']);
const teeth=new Set([...sharks,'orca','moray','angler']);
const nippers=new Set(['gulper','viperfish','dragonfish']);
const tentacles=new Set(['octopus','dumbo','giant-squid','abyssalsquid','squid','squidreef','cuttle']);
const heavyTail=new Set(['bluewhale','humpback','whale','oarfish','streamer','ray','manta','chimaera']);
const rams=new Set(['marlin','ghostmarlin','bluemarlin','yellowfin','crab','sunfish','bottlenose','spinner','dolphin']);
export const animalId=f=>f.giant && f.species==='squid'?'giant-squid':
  f.species==='crab'&&!f.giant?'reef-crab':f.species;
export const large=f=>f.span>WHOLE_LIMIT;
export function constitution(f){
  const id=animalId(f),s=f.span;
  if(!large(f))return 1;
  // Whales are endurance hunts, not an oversized normal health bar.
  if(id==='bluewhale'||id==='humpback'||id==='whale')return Math.ceil((11000+s*s*18)/100)*100;
  if(id==='orca')return Math.round(1350+s*86);
  if(teeth.has(id))return Math.round(80+s*49+s*s*1.7);
  if(tentacles.has(id))return Math.round(52+s*38+s*s*1.6);
  return Math.round(32+s*30+s*s*1.9);
}
export function attackKind(f,round=0){
  const id=animalId(f);
  if(teeth.has(id))return round%3===1?'ram':round%3===2 && (sharks.has(id)||id==='orca')?'tail':'bite';
  if(nippers.has(id))return 'nip';
  if(tentacles.has(id))return 'wrap';
  if(heavyTail.has(id))return 'tail';
  if(rams.has(id) && large(f))return 'ram';
  return null;
}
export function power(f,action,weapon,held=false){
  if(!large(f))return 1;
  if(action==='spear')return 150;
  if(action==='punch')return held?34:19;
  const edge=weapon==='tideknife'?1.12:1;
  if(held && f.battle?.kind==='bite')return Math.round(265*edge);
  return Math.round((action==='stab'?69:56)*edge);
}
export function flank(f,p){
  const v=dirTo(f,contact(f,1));
  const reach=f.span*(f.round?.1:.37);
  const h=(p.x-f.x)*v.x+(p.y-f.y)*v.y+(p.z-f.z)*v.z;
  const q=contact(f,max(-reach,min(reach,h)));
  const r=min(gap(p,q),f.span*(f.round?.17:f.span>10?.073:.103));
  return offset(q,dirTo(q,p),r);
}
const pose=f=>({...point(f),pitch:f.pitch||0,yaw:f.yaw||0,roll:f.bank??f.roll??0,rate:1});
const phase=(b,mode,t,duration)=>{b.mode=mode;b.start=t;b.phase=0;b.duration=duration;};
const threat=b=>b.mode==='wind'||b.mode==='rush'||b.mode==='bite'||b.mode==='wrap'||b.mode==='bump';
export const trapped=d=>d.grapple?.mode==='bite'||d.grapple?.mode==='wrap';
const snap=(v,p)=>{v.x=p.x;v.y=p.y;v.z=p.z;};
const face=(q,p,amount,reverse=false)=>{
  const dx=p.x-q.x,dz=p.z-q.z;
  q.yaw=blend(q.yaw,atan2(dx,dz)+(reverse?PI:0),amount);
  q.pitch=blend(q.pitch,atan2(q.y-p.y,hypot(dx,dz))*(reverse?-1:1),amount);
};
export class SeaFight {
  constructor(hooks){
    this.h=hooks;this.active=new Set();
  }
  state(f){
    if(!f.battle){
      const hp=constitution(f);
      f.battle={f,hp,max:hp,dead:false,mode:'idle',round:0,phase:0,hitAt:-Infinity,severed:0,cool:0};
    }
    this.active.add(f);
    return f.battle;
  }
  clear(f,t,retire=false){
    const b=f.battle;
    if(b?.diver)this.free(b,t);
    if(b)b.pose=null;
    if(retire){f.taken=true;f.until=t+(large(f)?55:24);}
    this.active.delete(f);
    f.battle=null;
  }
  reset(t){
    for(const f of this.active)this.clear(f,t);
  }
  free(b,t){
    const d=b.diver;
    if(d?.grapple===b){
      d.grapple=null;d.safeUntil=t+2.6;d.drag=null;
      if(d.pose?.melee)d.pose.melee.defense=null;
    }
    if(d?.pursuer===b)d.pursuer=null;
    b.diver=null;
  }
  release(b,t){
    // A beak-first lunge must retract away from the released waist, not
    // continue travelling through the diver. Squid approach tail-first.
    b.retract=b.mode==='wrap' && !this.h.mantleFirst?.(b.f);
    b.withdraw=b.mode==='bite'||b.mode==='bump'&&b.kind!=='tail';
    b.releasedGape=b.lastGape??0;
    if(b.target)b.target=point(b.target);
    this.free(b,t);
    b.cool=t+6;
    if(b.pose){
      b.begin={...b.pose};phase(b,'release',t,b.f.species==='octopus'?1.62:1.15);
    }else b.mode='idle';
  }
  leave(d,t){
    if(d.pursuer)this.release(d.pursuer,t);
    for(const f of this.active)if(f.battle?.diver===d)this.release(f.battle,t);
    d.drag=d.grapple=d.pursuer=null;
  }
  escape(d,t,amount=.26){
    if(!trapped(d))return false;
    const b=d.grapple;
    b.escape=clamp(b.escape+amount);
    this.h.breakFree?.(d,b,b.escape>=1);
    if(b.escape>=1)this.release(b,t);
    return true;
  }
  strike(f,d,action,weapon,t,at){
    const b=this.state(f);
    if(b.dead)return null;
    const held=d.grapple===b && trapped(d),knife=action==='stab'||action==='slash';
    const damage=min(b.hp,power(f,action,weapon,held));
    b.hp-=damage;b.hitAt=t;b.hit=damage;
    f.alert=1;f.hitAt=t;f.cool=t+4;
    f.woundedUntil=t+(action==='spear'?9:knife?12:4);
    if(held && knife && b.kind==='wrap')b.severed=min(8,b.severed+1);
    if(b.hp===0){
      this.free(b,t);
      b.dead=true;b.deathAt=t;b.mode='dead';b.target=null;
      b.pose=pose(f);b.pose.rate=0;b.begin={...b.pose};
      b.level=this.h.surface(f);
      b.expires=t+(large(f)?110:32);
      f.vx=f.vy=f.vz=0;f.prey=f.threat=null;
    }else if(held){
      this.escape(d,t,knife?(b.kind==='wrap'?.56:1):.35);
    }else if(f.tide){
      this.free(b,t);b.pose=null;b.mode='idle';b.cool=t+.2;
    }else if(!threat(b) && b.mode!=='flee' && b.mode!=='release'){
      this.flee(b,d,t);
    }
    this.h.impact?.(b,d,at,action,held);
    return b;
  }
  flee(b,d,t){
    const f=b.f;
    b.diver=d;b.kind=attackKind(f,b.round);
    b.pose=pose(f);b.begin={...b.pose};
    b.away=dirTo(d.body,f);b.away.y*=.4;
    b.first=gap(flank(f,d.body),d.body);
    f.flightUntil=t+1;
    phase(b,'flee',t,large(f)?1.08:.72);
  }
  scan(list,divers,t){
    for(const f of list){
      if(f.battle && (f.battle.mode!=='idle'||f.battle.cool>t))continue;
      if(f.tide||f.taken||t<f.returned+1||!attackKind(f))continue;
      const id=animalId(f);
      // Baleen whales, rays and dolphins flee unless actually injured.
      const provoked=t<(f.battle?.hitAt??-Infinity)+12;
      if(!provoked&&!teeth.has(id)&&!nippers.has(id)&&!tentacles.has(id)&&!(f.giant&&id==='crab'))continue;
      for(const d of divers){
        if(d.pursuer || t<d.safeUntil || gap(f,d.body)>f.span*.55+6)continue;
        const dist=gap(flank(f,d.body),d.body);
        const radius=nippers.has(id)?.97:tentacles.has(id)?min(6,.73+f.span*.36):min(4.4,1.6+f.span*.34);
        if(dist>(provoked?radius+2:radius)||!this.h.visible(d.body,f))continue;
        this.flee(this.state(f),d,t);break;
      }
    }
  }
  move(q,p){
    if(this.h.visible(q,p))snap(q,p);
  }
  drift(f,b,t,dt){
    const q=b.pose,v=b.begin,age=t-b.deathAt;
    const float=clamp(age/1.32),k=ease(age/(f.span>9?2.1:1.1));
    // Irregular motor bursts decay quickly. Keep a quiet, buoyant body
    // afterwards rather than swimming the patrol upside down.
    const twitch=exp(-age*.85)*(.15+.85*max(0,cos(11*age))**4)*sin(age*41);
    q.roll=lerp(v.roll,v.roll<0?-PI:PI,k)+.57*twitch+.038*sin(2.4*age)*float;
    q.pitch=v.pitch*(1-k)+.24*twitch+.038*sin(1.5*age)*float;
    q.yaw=v.yaw+.18*twitch+.064*sin(1.6*age);
    q.twitch=twitch;
    const cap=min(b.level-min(1.5,f.span*.065)-.06,this.h.roof(q));
    const rise=(large(f)?.43:.74)*float;
    b.rise=dt>0?min(rise,max(-.4,(cap-q.y)/dt)):0;
    q.y+=b.rise*dt;
  }
  tick(list,divers,t,dt){
    dt=min(.1,max(0,dt));
    this.scan(list,divers,t);
    for(const f of this.active){
      const b=f.battle;
      if(!b || f.taken || (t-f.drawn>100 && !b.pending)){this.clear(f,t);continue;}
      if(b.dead){
        // A ticket or an attached line owns this body until it settles.
        if(b.pending || f.tide)continue;
        if(t>b.expires)this.clear(f,t,true);
        else {
          if(!b.pose){b.pose=pose(f);b.pose.rate=0;b.begin={...b.pose};}
          this.drift(f,b,t,dt);
        }
        continue;
      }
      if(b.mode==='idle')continue;
      b.phase=clamp((t-b.start)/b.duration);
      const u=b.phase,d=b.diver,q=b.pose;
      if(b.mode==='release'){
        const v=b.begin;
        const veil=f.species==='octopus';
        const turn=ease(b.withdraw?(u-.06)/.94:u);
        q.roll=v.roll*(1-turn)+.23*sin(PI*turn);
        q.pitch=v.pitch*(1-turn);
        q.yaw=v.yaw+(b.withdraw?2.17:.97)*turn;
        q.rate=lerp(v.rate??1,1,ease(u))+.47*sin(PI*turn);
        // Back the head clear before the swimmer accelerates away.
        const speed=b.retract?-(veil?1.75:2.8):b.withdraw?lerp(-1.52,3.22,ease((u-.19)/.57)):2.8;
        this.move(q,offset(q,{x:sin(q.yaw),y:0,z:cos(q.yaw)},speed*dt));
        if(u===1){b.pose=null;b.mode='idle';b.target=null;f.flightUntil=t+1.35;}
        continue;
      }
      if(!divers.includes(d)||t-f.drawn>.5 || f.tide || gap(f,d.body)>f.span*.62+16 || !this.h.visible(d.body,q)){
        this.release(b,t);continue;
      }
      const bite=b.kind==='bite',wrap=b.kind==='wrap',tail=b.kind==='tail';
      if(b.mode==='flee'){
        const retreat=min(3.7,.72+f.span*.38),w=ease(u);
        const p=offset(b.begin,b.away,retreat*w);
        q.yaw=blend(b.begin.yaw,atan2(b.away.x,b.away.z),w*.8);
        q.roll=lerp(b.begin.roll,0,w)+.26*sin(PI*w);q.rate=lerp(b.begin.rate,1.14,w)+.71*sin(PI*w);
        this.move(q,p);
        if(u<1)continue;
        const chased=gap(flank(f,d.body),d.body)<b.first+retreat*.89;
        const close=gap(flank(f,d.body),d.body)<(large(f)?2.95:1.05);
        if(!b.kind||d.pursuer||t<d.safeUntil||t<b.cool||d.line?.state==='tow'||
           (!chased&&!close && t-b.hitAt>10)||gap(f,d.body)>min(22,5+f.span*.69)){
          this.release(b,t);continue;
        }
        d.pursuer=b;b.round++;b.begin={...q};
        b.turn=b.commit=null;phase(b,'wind',t,.74+min(.64,.047*f.span));continue;
      }
      b.target=bite?this.h.guard(d):d.body;
      const reverse=tail || (wrap && this.h.mantleFirst?.(f));
      const veil=f.species==='octopus' && wrap;
      if(b.mode==='wind'){
        // Start and end the turn at rest. Unwrap the target bearing so
        // crossing the +/-PI seam never changes which way a fish banks.
        if(bite && sharks.has(f.species)){
          // Continue the retreat through the banking turn. With a fast
          // swimmer right on its tail the snout needs room to come round.
          const room=max(0,1.92+f.span*.43-gap(b.begin,d.body));
          const ahead=dirTo(d.body,b.begin);
          const step=offset(b.begin,ahead,min(room,1.62)*ease(u/.92));
          this.move(q,step);
        }
        const wanted={...q};
        face(wanted,bite?d.body:b.target,1,reverse);
        const w=ease(u),p=b.begin;
        const bearing=b.turn??p.yaw;
        b.turn=bearing+delta(bearing,wanted.yaw);
        q.yaw=lerp(p.yaw,b.turn,w);
        q.pitch=lerp(p.pitch,wanted.pitch-(veil?1.151:0),w);
        q.roll=lerp(p.roll,0,w)+(tail?.56:veil?-.11:-.29)*sin(PI*w);
        q.rate=lerp(p.rate,1.38,w)-.44*sin(PI*w);
        if(u===1){
          b.begin={...q};b.aim=point(b.target);
          phase(b,'rush',t,min(1.36,(veil?.61:.38)+gap(q,b.target)/17));
        }
        continue;
      }
      if(b.mode==='rush'){
        // Commit halfway through the lunge; a sideways dodge still works.
        if(u<.48){
          b.aim=point(b.target);
          b.commit=point(d.body);
        }else if(bite && b.commit){
          // Follow the rising guard relative to the committed body, never
          // chase a late sidestep or swing the nose into the camera.
          for(const k of ['x','y','z'])b.aim[k]=b.commit[k]+b.target[k]-d.body[k];
        }
        const prior=q.pitch,follow=1-exp(-dt*6);
        face(q,b.aim,follow,reverse);
        if(veil)q.pitch=lerp(prior,atan2(q.y-b.aim.y,hypot(q.x-b.aim.x,q.z-b.aim.z))-1.151,follow);
        if(tail)q.yaw+=delta(q.yaw,b.begin.yaw+(u-.6)*1.45)*min(1,dt*9);
        const end=bite||b.kind==='nip'?this.h.bitePoint({...f,...q}):wrap?this.h.beakPoint({...f,...q}):contact({...f,...q},f.span*(tail?-.395:.41));
        const wanted=offset(b.aim,dirTo(b.aim,q),veil?3.15:wrap?min(4.6,f.span*.27):b.kind==='nip'?.34:.03);
        const drive=ease(u);
        const newPos={};
        for(const k of ['x','y','z'])newPos[k]=lerp(b.begin[k],wanted[k]+q[k]-end[k],drive);
        q.roll=(tail?-.53:veil?.076:.17)*sin(PI*drive);
        q.rate=lerp(b.begin.rate,veil?.77:1.26,drive)+(veil?.32:1.05)*sin(PI*drive);
        this.move(q,newPos);
        if(u<1)continue;
        const reach=wrap?min(5.75,f.span*.41+.47):min(1.76,.71+f.span*.073);
        if(gap(q,newPos)>.46||gap(wanted,b.target)>reach||d.grapple){
          this.release(b,t);continue;
        }
        d.grapple=b;b.escape=0;b.next=t+1.65;b.begin={...q};
        phase(b,bite?'bite':wrap?'wrap':'bump',t,bite?5.4:wrap?(large(f)?8.2:3.2):.57);
        this.h.lock?.(d,b);
        if(!wrap)this.h.injury(d,b.kind,b);
        continue;
      }
      if(b.mode==='bite'){
        const beat=u*27+.69*sin(u*11),strain=ease(u*12)*(.68+.32*cos(u*13));
        q.roll=.17*strain*sin(beat+.54);
        q.yaw=b.begin.yaw+.118*strain*sin(beat);
        q.pitch=b.begin.pitch+.064*strain*sin(beat-1.19);
        q.rate=lerp(b.begin.rate,.8,ease(u*8))+.18*strain*cos(beat);
        const mouth=this.h.bitePoint({...f,...q});
        const next={};
        for(const k of ['x','y','z'])next[k]=q[k]+b.target[k]-mouth[k];
        if(!this.h.visible(q,next) || !this.h.visible(d.body,next)){
          this.release(b,t);continue;
        }
        snap(q,next);
        if(t>=b.next){this.h.injury(d,'tear',b);b.next=t+1.65;}
        if(d.grapple!==b)continue;
        d.drag=offset({x:0,y:0,z:0},dirTo(d.body,q),.28+.51*sin(u*30));
      }else if(b.mode==='wrap'){
        const mouth=this.h.beakPoint({...f,...q});
        const dist=gap(mouth,d.body);
        // Reel in over the entire escape window, braking before the camera
        // passes inside the beak. Resistance is overcome on the final tug.
        const remaining=max(0,dist-.64);
        const strength=large(f)?min(2.65,remaining/max(.23,b.duration*(1-u))*(1.06+.2*sin(u*32))):.14;
        d.drag=offset({x:0,y:0,z:0},dirTo(d.body,mouth),strength);
        q.rate=lerp(b.begin.rate,.72,ease(u*12))+.18*sin(u*19);q.roll=(veil?.044:.1)*sin(u*22);
        if(t>=b.next && u<.75 && large(f)){this.h.injury(d,'squeeze',b);b.next=t+1.75;}
        if(u===1 && dist<max(.94,f.span*.084))this.h.injury(d,large(f)?'beak':'nip',b);
      }else if(b.mode==='bump'){
        const k=1-u;
        d.drag=offset({x:0,y:0,z:0},dirTo(q,d.body),(b.kind==='nip'?.87:4.9)*k*k);
        q.roll=(tail?.6:-.34)*sin(u*PI);q.rate=1.4;
        if(tail)q.yaw+=dt*1.85;
      }
      if(u===1)this.release(b,t);
    }
  }
}
