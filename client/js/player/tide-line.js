// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Tideglass encounter is local to the animated fauna, like net fishing.
// No physical weapon model, inventory claims, or targets outside the fish lists.
import { canRecover, fightsLine, overLimit } from '../../../shared/dive-catch.js';
const {hypot,min,max,cos,sin}=Math;
export const gap=(a,b)=>hypot(a.x-b.x,a.y-b.y,a.z-b.z);
export const point=p=>({x:p.x,y:p.y,z:p.z});
export const centre=p=>({x:p.x,y:p.y+.98,z:p.z});
export const offset=(p,d,k)=>({x:p.x+d.x*k,y:p.y+d.y*k,z:p.z+d.z*k});
export function dirTo(a,b){
  const d=max(.001,gap(a,b));
  return {x:(b.x-a.x)/d,y:(b.y-a.y)/d,z:(b.z-a.z)/d};
}
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
export const mix=(a,b,k)=>({x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k});
const clamp=x=>max(0,min(1,x));
export const oversized=f=>!!f.giant || overLimit(f.species,f.span);
export const heavy=f=>!!f.giant || fightsLine(f.species,f.span);
export function available(f,t){
  return f && !f.tide && !f.taken && !f.battle?.dead && f.fade>.48 && f.span>0 && !(t<f.until) &&
    Math.abs(t-f.swam)<.21 &&
    // Pod bodies (including calves) are over 1.25 m. Don't promote
    // a tiny marker in a feeding forecast into an attackable animal.
    !(f.span<1.25 && /^(dolphin|whale|orca|bottlenose|spinner|bluewhale|humpback)$/.test(f.species));
}

// Dead bodies must never enter live targeting, predation or melee again.
// Only a whole, rendered, unclaimed catch can be picked up or reeled in.
export function recoverable(f,t){
  const b=f?.battle;
  return !!(b?.dead && b.pose && !b.pending && !f.giant && !f.tide && !f.taken &&
    !(t<f.until) && !(t>b.expires) && Math.abs(t-f.drawn)<.24 && canRecover(f.species,f.span));
}

// Pick the nearest visible point on a long body rather than a sphere around
// its origin. A small screen-space allowance for small animals tapers at range.
export function focusFish(list,eye,dir,diver,t,visible,touch=false,allowRecovery=false){
  let best=null,cost=Infinity;
  for(const f of list){
    if(!available(f,t) && !(allowRecovery && recoverable(f,t)))continue;
    if(gap(diver,f)>15+f.span*.45)continue;
    const yaw=f.yaw||0,p=f.pitch||0;
    const axis={x:sin(yaw)*cos(p),y:-sin(p),z:cos(yaw)*cos(p)};
    const v={x:f.x-eye.x,y:f.y-eye.y,z:f.z-eye.z};
    const a=dot(axis,dir),b=dot(v,dir),c=dot(v,axis),l=f.span*(f.round?.09:.32);
    const u=max(-l,min(l,(a*b-c)/max(.001,1-a*a)));
    const hit=offset(f,axis,u),depth=b+u*a;
    if(depth<=.28 || gap(diver,hit)>15)continue;
    const miss=gap(hit,offset(eye,dir,depth));
    // Deep, flat bodies have considerably more flank than a typical fish.
    const girth=f.round?.24:f.giant?.096:/^(sunfish|batfish|hatchet|dumbo)$/.test(f.species)?.27:.141;
    const width=f.span*girth+min(touch?.45:.31,depth*(touch?.033:.019))+.055;
    if(miss>width)continue;
    const score=miss/width+depth*.052;
    if(score>=cost || !visible(eye,hit) || !visible(diver,hit))continue;
    best={f,u,hit};cost=score;
  }
  return best;
}

export function contact(f,u){
  const p=f.pitch||0,y=f.yaw||0;
  return {x:f.x+u*sin(y)*cos(p),y:f.y-u*sin(p),z:f.z+u*cos(y)*cos(p)};
}

// Every diver owns a single encounter. A committed shot can miss as the
// target moves. Large animals tow before they can be landed.
export class TideLine {
  constructor(event=()=>{}){this.event=event;this.reset();this.ready=0;}
  reset(){
    if(this.f?.tide===this)this.f.tide=null;
    this.recovery=null;
    this.f=null;this.state='idle';this.pull=null;this.end=null;this.age=0;this.u=0;
    this.strain=undefined;this.fightTime=0;this.overload=false;this.fatigue=0;
  }
  start(origin,dir,aim,t){
    if(this.state!=='idle'||t<this.ready)return false;
    this.f=aim?.f;this.u=aim?.u||0;
    // Pin the death record, not just a reusable school slot.
    this.recovery=this.f?.battle?.dead?this.f.battle:null;
    this.origin=point(origin);this.end=point(origin);
    this.goal=aim?point(aim.hit):offset(origin,dir,13);
    this.state='cast';this.age=0;this.time=t;this.blocked=false;
    this.flight=.095+gap(origin,this.goal)*.016;
    // A shot is committed in world space. Keep its candidate simulated
    // during scope recoil, even if it momentarily leaves the draw budget.
    // Still test the future position, intervening rock and ownership.
    if(this.f)this.f.castUntil=Math.max(this.f.castUntil??0,t+this.flight+.12);
    // Commit to the lead at launch. No retargeting mid-flight.
    if(this.recovery)this.goal.y+=(this.recovery.rise||0)*this.flight;
    else if(this.f?.vx!=null)this.goal=offset(this.goal,{x:this.f.vx,y:this.f.vy,z:this.f.vz},this.flight*.86);
    this.event('cast',this);return true;
  }
  cut(t,why='cut'){
    if(this.state==='idle')return false;
    const f=this.f;
    if(f?.tide===this && !f.battle?.dead){
      f.flightUntil=t+2.8;f.alert=1;f.cool=t+4;
    }
    this.event(why,this);this.reset();this.ready=t+1.19;return true;
  }
  tick(hand,body,t,dt,visible){
    if(this.state==='idle')return;
    const f=this.f;
    this.age+=dt;
    if(this.state==='cast'){
      const k=clamp(this.age/this.flight);
      this.end=mix(this.origin,this.goal,k*(1.39-.39*k));
      this.end.y+=.048*Math.sin(k*Math.PI);
      if(!visible(body,this.end)){this.blocked=true;this.goal=point(this.end);this.f=null;this.state='miss';this.age=0;this.event('miss',this);return;}
      if(k<1)return;
      const valid=this.recovery ? recoverable(f,t) && f.battle===this.recovery : available(f,t);
      if(!valid||gap(body,this.goal)>16||gap(this.goal,contact(f,this.u))>f.span*.16+.14||
        !visible(body,this.goal)){
        this.f=null;this.state='miss';this.age=0;this.event('miss',this);return;
      }
      this.end=contact(f,this.u);
      if(this.recovery){
        // The line now owns position. Preserve the belly-up pose and start
        // winding immediately, without another injury or live struggle.
        this.recovery.pose=null;
        f.tide=this;this.latched=t;
        this.reel(f,gap(body,this.end));
        return;
      }
      this.state=heavy(f)?'tow':'struggle';this.age=0;
      this.distance=gap(hand,this.goal);this.latched=t;
      this.angle=f.yaw||0;this.roll=f.bank||0;this.pitch=f.pitch;
      this.overload=oversized(f);
      // Oversized animals never start an inventory claim. A surge or a
      // longer run stresses the cord sooner; even a slack line cannot win.
      this.fightTime=this.overload?3.3+4.4/Math.sqrt(f.span):5.1+min(8,f.span*.59);
      f.woundedUntil=t+9;f.hitAt=t;
      f.tide=this;f.alert=1;f.prey=null;f.threat=null;
      this.event('hit',this);return;
    }
    if(this.state==='miss'){
      this.end=mix(this.goal,hand,clamp(this.age/.48));
      if(this.age>=.48){this.reset();this.ready=t+1.19;}
      return;
    }
    this.end=contact(f,this.u);
    const d=gap(body,this.end);
    if(f.tide!==this || (this.recovery && f.battle!==this.recovery) || Math.abs(f.swam-t)>.46 || d>25 || !visible(body,this.end)){
      this.cut(t,'lost');return;
    }
    if(this.state==='tow'){
      const wave=sin(this.age*4.2);
      this.strain=clamp(.27+.057*d+.11*wave+(this.overload?.26+.25*this.fatigue:0));
      if(this.overload){
        this.fatigue=clamp(this.fatigue+dt*(.79+.46*this.strain)/this.fightTime);
        if(this.fatigue>=1){this.cut(t,'lost');return;}
      }else if(this.age>this.fightTime){
        f.until=t+50;f.taken=true;
        this.event('landed',this);this.reset();this.ready=t+1.19;return;
      }
      const k=clamp((d-1.24)*.44)*clamp(this.age*3.5)*(3.35+2.1*this.strain);
      this.pull=offset({x:0,y:0,z:0},dirTo(body,this.end),k);this.pull.y*=.6;
      return;
    }
    if(this.state==='struggle' && this.age>.82){
      this.reel(f,d);
    }else if(this.state==='retrieve'){
      const k=clamp(this.age/this.duration);
      const near=offset(hand,dirTo(hand,this.from),.38);
      const pos=mix(this.from,near,k*k*(3-2*k));
      pos.y+=sin(k*3.14)*.1;
      if(!visible(body,pos)){this.cut(t,'lost');return;}
      Object.assign(f,pos);this.end=contact(f,this.u);
      if(k>=1){
        if(!this.recovery){f.until=t+26;f.taken=true;}
        this.event('landed',this);this.reset();this.ready=t+1.19;
      }
    }
  }
  reel(f,d){
    this.state='retrieve';this.age=0;this.from=point(f);
    this.duration=max(this.recovery?1:0,.54+.134*d);
    this.event('reel',this);
  }
}

// Pose override before the existing reef / pelagic / freshwater instance
// writers run. Towed fish still steer and obey the same bottom limits.
export function heldPose(f,t,dt){
  const line=f.tide;if(!line || line.state==='tow')return false;
  const age=t-line.latched;
  const pulse=.14+.86*Math.exp(-1.52*age)+.25*Math.max(0,sin(age*13))**6;
  f.yaw=line.angle+.49*pulse*sin(age*32);
  f.bank=line.roll+.98*min(1,age*3)+.63*pulse*sin(age*24);
  f.pitch=(line.pitch||0)+pulse*.35*sin(age*36);
  f.effort=pulse;f.bend=sin(43*age)*pulse;f.bite=.45*pulse;
  f.clock=(f.clock||0)+dt*(.42+4.4*pulse);f.fast=pulse>.39;
  f.vx=f.vy=f.vz=0;f.swam=t;f.action='Struggling';return true;
}
