// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { heldPose } from '../player/tide-line.js';
import { clamp, clearSight } from './ocean-habitat.js';

const {hypot, sin, cos, atan2, abs, min, max, exp, floor}=Math;
const mix=(a,b,k)=>a+(b-a)*k;
const norm=a=>atan2(sin(a),cos(a));
const gap=(a,b)=>hypot(a.x-b.x,a.y-b.y,a.z-b.z);
// Preferred cruising and burst speeds (m/s), pursuit radius, maximum
// prey/body length ratio, and turning agility. A ray is not a generic shark.
const shoal=[1.25,3.25,0,0,5.1], picker=[.84,2.74,0,0,5.8];
const bill=[4.45,11,16,.29,1.84], shark=[2.86,7.86,14,.46,1.72];
const trout=[.71,3,5,.37,4.7], bass=[.64,3.69,8,.56,4.3];
const squid=[1.14,3.75,4,.39,4.2];
const habits={
  blue:shoal,dart:[1.48,3.9,0,0,6],sun:picker,scout:picker,
  hunter:[1.96,5.47,7.5,.53,4.27],ray:[1.64,3.72,0,0,2.26],
  streamer:[2.5,4.4,0,0,1.62],squid,
  yellowtail:shoal,grunt:picker,pompano:shoal,hogfish:picker,triggerfish:picker,
  redgrouper:[.83,3.85,4,.45,3.9],mutton:[1.21,4.12,5,.41,4.1],
  blacktip:[3.14,7.54,13,.44,2.68],hammerhead:shark,bullshark:shark,
  yellowfin:[4.26,9.84,15,.31,2.24],bluemarlin:bill,ghostmarlin:bill,
  squidreef:squid,abyssalsquid:[2.17,6.1,13,.4,1.62],
  pike:[.74,4.81,10,.56,3.8],smallmouth:bass,largemouth:bass,rainbow:trout,brook:trout,
  perch:[.58,2.34,0,0,5.2],bluegill:[.46,2.12,0,0,5.34],
  'reef-fish':shoal,fish:shoal,marlin:bill,shark,manta:[2.1,4,0,0,1.51]
};
const key=(x,z)=>x*65536+z;
const live=(m,t)=>m && !m.tide && t-m.swam<.36 && t>=m.swam-.02 && !(t<m.until);
function edible(a,b){
  return a.range>0 && a.species!==b.species && b.span<a.span*a.ratio &&
    b.span>a.span*.025 && b.species!=='streamer' && b.species!=='manta';
}

// Coarse sensing and per-frame steering have separate clocks. Cells include
// both reef and fishing assets; queries never scan the whole ocean per fish.
export class FishSchool {
  constructor(){
    this.visitors=[];
    this.members=new Set();
    this.next=0;
  }
  clear(){this.members.clear();this.next=0;this.visitors=[];}
  sense(t,atlas,compact=false){
    if(t<this.next && this.next-t<.3)return;
    this.next=t+(compact?.19:.125);
    const bins=new Map();
    for(const m of this.members){
      if(!live(m,t)){this.members.delete(m);m.prey=m.threat=null;continue;}
      const k=key(floor(m.x/16),floor(m.z/16));
      if(!bins.has(k))bins.set(k,[]);
      bins.get(k).push(m);
    }
    for(const m of this.members){
      const x=floor(m.x/16),z=floor(m.z/16);
      let prey=null,threat=null,best=m.range,alarm=Infinity;
      let sx=0,sy=0,sz=0,ax=0,ay=0,az=0,count=0;
      const canHunt=m.range && !(t<m.cool) && !(t<m.escape);
      for(let i=x-1;i<=x+1;i++)for(let j=z-1;j<=z+1;j++){
        const list=bins.get(key(i,j));
        if(!list)continue;
        for(const n of list){
          if(n===m || n.water!==m.water)continue;
          const dx=n.x-m.x,dy=n.y-m.y,dz=n.z-m.z;
          const d2=dx*dx+dy*dy+dz*dz;
          if(d2>256 || d2<.000001)continue;
          const d=Math.sqrt(d2);
          if(n.species===m.species){
            const space=.53*(n.span+m.span);
            if(d<space){
              const force=space/d-1;
              sx-=dx*force;sy-=dy*force;sz-=dz*force;
            }
            if(d<2.7 && m.span<1.2 && count<7){
              ax+=n.vx;ay+=n.vy;az+=n.vz;count++;
            }
            continue;
          }
          if(canHunt && edible(m,n)){
            const score=d*(n===m.prey?.61:1);
            if(score<best && d<m.range && (n===m.prey || dx*sin(m.yaw)+dz*cos(m.yaw)>-.63*d)){
              prey=n;best=score;
            }
          }
          if(edible(n,m)){
            const closing=-(dx*n.vx+dy*n.vy+dz*n.vz)/d;
            const r=min(9,n.span*.78+1.09+max(0,closing)*.38);
            if(d<r && d/r<alarm){threat=n;alarm=d/r;}
          }
        }
      }
      m.sx=sx;m.sy=sy;m.sz=sz;
      const align=count?.18/count:0;
      m.ax=ax*align;m.ay=ay*align;m.az=az*align;
      // Occlusion is checked only for selected candidates, never every pair.
      if(threat && atlas && !clearSight(atlas,m,threat))threat=null;
      if(prey && atlas && !clearSight(atlas,m,prey))prey=null;
      // Passing toothed cetaceans can flush a shoal or displace a shark.
      for(const p of this.visitors){
        if(m.water || m.span>p.length*.86)continue;
        const d=gap(m,p), r=p.length*.67+1.9;
        if(d<r && d/r<alarm && (!atlas || clearSight(atlas,m,p))){threat=p;alarm=d/r;}
      }
      m.threat=threat;
      if(threat || !prey || m.prey && t>m.deadline){
        if(m.prey)m.cool=t+2.2+abs(sin(m.phase))*3;
        m.prey=null;
      }else if(!m.prey){
        m.prey=prey;m.found=t;m.deadline=t+4.2+.13*m.range;
      }else if(!live(m.prey,t) || gap(m,m.prey)>m.range || prey!==m.prey){
        m.prey=null;
      }
    }
  }
}

function init(m,g,t){
  const species=m.id||m.name;
  const [cruise,burst,range,ratio,agility]=habits[species]||shoal;
  Object.assign(m,{species,span:m.length||m.scale,cruise,burst,range,ratio,agility,
    x:g.x,y:g.y,z:g.z,yaw:g.yaw??m.phase,pitch:0,bank:0,bend:0,
    sample:null,blocked:0,lo:-Infinity,hi:Infinity,avoid:-Infinity,
    vx:0,vy:0,vz:0,pace:cruise*.55,swam:t,alert:0,attack:0,bite:0,effort:.36,
    sx:0,sy:0,sz:0,ax:0,ay:0,az:0,prey:null,threat:null,escape:0,gulp:0,lunge:0});
}

function spook(m,source,t,player){
  const dx=m.x-source.x,dy=m.y-source.y,dz=m.z-source.z;
  const side=sin(m.phase*4.76)>0?1:-1;
  const length=max(.16,hypot(dx,dy,dz));
  const a=atan2(dx,dz)+side*(player?.35:.88);
  m.ex=sin(a);m.ez=cos(a);
  m.ey=clamp(dy/length+(player?-.38:.58*cos(m.phase*4.73)),-1.28,1.28);
  m.escape=t+.68+.31*abs(sin(m.phase));m.alarmAt=t;
  m.fromDiver=player;m.alert=1;
  if(m.prey){m.prey=null;m.cool=t+1.2;}
}

// Jaw contact is in the animal's pitched local frame. A prey fish crossing
// behind the tail or above the mouth never counts as a meal.
export function atMouth(m,q){
  const front=m.span*(m.species.includes('marlin')?.325:.44);
  const forward=front*cos(m.pitch);
  return hypot(q.x-m.x-forward*sin(m.yaw),q.y-m.y+front*sin(m.pitch),
    q.z-m.z-forward*cos(m.yaw))<m.span*.096+q.span*.32+.043;
}

function hunt(m,t,goal){
  const p=m.prey;
  if(!live(p,t) || t>m.deadline){m.prey=null;return;}
  const d=gap(p,m), reach=m.span*.53+p.span*.3;
  const launch=reach+m.burst*(m.span<2?.163:.276);
  const toward=((p.x-m.x)*sin(m.yaw)+(p.z-m.z)*cos(m.yaw))*cos(m.pitch)-(p.y-m.y)*sin(m.pitch);
  if(!m.lunge && d<launch && toward>d*.82){
    // Commit to one line. A late jink by the prey can now beat the strike.
    m.lunge=t+.39+.17*abs(cos(3*m.phase));
    const predict=min(.16,max(0,d-reach)/m.burst);
    const dx=p.x-m.x+p.vx*predict,dy=p.y-m.y+p.vy*predict,dz=p.z-m.z+p.vz*predict;
    const scale=3/max(.1,hypot(dx,dy,dz));
    m.lx=dx*scale;m.ly=dy*scale;m.lz=dz*scale;
  }
  if(m.lunge && t>m.lunge){
    m.misses=(m.misses||0)+1;
    m.prey=null;m.lunge=0;m.cool=t+3+abs(sin(m.phase))*4;
    goal.action='Recovering';return;
  }
  const stalk=t-m.found<.64 && d>reach+m.burst*.42;
  const lead=clamp((d-reach)/m.burst,0,.49);
  goal.x=p.x+p.vx*lead;goal.y=p.y+p.vy*lead;goal.z=p.z+p.vz*lead;
  goal.pace=stalk?m.cruise*.69:m.burst;
  goal.action=stalk?'Stalking':d>reach+m.burst*.24?'Pursuing':'Striking';
  m.attack=clamp(1-(d-reach)/(.21*m.burst),0,1);
  if(m.lunge){
    goal.x=m.x+m.lx;goal.y=m.y+m.ly;goal.z=m.z+m.lz;
    goal.pace=m.burst;goal.action='Striking';
    m.attack=max(m.attack,min(1,5*(m.lunge-t)));
  }
  if(m.lunge && atMouth(m,p)){
    p.until=t+13+abs(sin(p.phase))*13;
    p.prey=null;p.taken=true;
    m.meals=(m.meals||0)+1;
    m.cool=t+6.5+abs(cos(m.phase))*8;
    m.prey=null;m.lunge=0;m.gulp=t+1.14;m.attack=1;
    goal.action='Feeding';
  }
}

// Heading is +Z, positive pitch is down. Steering, not interpolation of
// world positions, drives the path. Decelerate into turns before reapplying
// thrust. A startled fish can flex into a much tighter C than a cruising one.
export function swim3D(m,g,t,dt,diver,school,bounds){
  if(t<m.until)return false;
  if(m.tide && heldPose(m,t,dt)){m.tempo=.5+4*m.effort;return true;}
  const fresh=m.swam==null || abs(t-m.swam)>.6 || m.taken;
  if(fresh){
    init(m,g,t);
    if(m.taken){m.returned=t;m.taken=false;}
  }
  dt=clamp(dt,0,.12);
  m.fade=clamp((t-(m.returned??-2))*1.6,0,1);
  m.attack=0;
  if(!m.prey)m.lunge=0;
  const d=diver?gap(m,diver):Infinity;
  const shy=(g.shy??(m.range?1.6:2.26))*(.72+.41*min(3,abs(diver?.speed||0)));
  if(m.tide || t<m.flightUntil){
    const run=t-(m.tide?.latched??m.flightUntil-2.8);
    const yaw=m.yaw+.47*sin(run*2.76+m.phase);
    m.prey=m.threat=null;m.escape=t+.32;m.ex=sin(yaw);m.ez=cos(yaw);m.ey=.36*sin(run*1.64);
    m.alarmAt=t-.24;m.fromDiver=false;m.alert=1;
  }else if(d<shy && (t>m.escape || !m.fromDiver || t-m.alarmAt>.36))spook(m,diver,t,true);
  else if(live(m.threat,t) && (t>m.escape || t-m.alarmAt>.44))spook(m,m.threat,t,false);
  m.alert*=exp(-dt*1.86);
  if(t<m.escape){
    const jump=t-m.alarmAt;
    g.x=m.x+3*m.ex;g.y=m.y+3*m.ey;g.z=m.z+3*m.ez;
    g.action=m.fromDiver?'Fleeing':'Evading';
    g.pace=m.burst*(1-.37*clamp(jump,0,1));
  }else if(m.prey)hunt(m,t,g);
  else if(t<m.gulp){
    const rem=m.gulp-t;
    m.attack=max(0,1-(1.14-rem)*5.6);
    g.x=m.x+sin(m.yaw);g.z=m.z+cos(m.yaw);g.y=m.y+.16*sin(8*rem);
    g.action='Feeding';g.pace=.34*m.cruise;
  }else if(g.graze){
    g.pace=m.cruise*.38;
    m.attack=max(0,cos(t*8+m.phase))**4*.64;
  }
  const free=!g.pace;
  const k=free?1:.18;
  let dx=g.x-m.x+k*(m.sx*1.94+m.ax), dz=g.z-m.z+k*(m.sz*1.94+m.az);
  let dy=g.y-m.y+k*(m.sy*1.68+m.ay);
  // Anticipate reefs and boundaries with the nose, so a pursuit can climb
  // a shelf rather than running along its vertical face with the head down.
  if(!fresh){
    const high=max(m.lo,m.avoid);
    if(m.y<high+.3)dy=max(dy,min(high+.3,m.hi)-m.y);
    if(m.y>m.hi-.17)dy=min(dy,m.hi-.17-m.y);
  }
  if(m.blocked>t){dx=-sin(m.yaw)+m.side*cos(m.yaw);dz=-cos(m.yaw)-m.side*sin(m.yaw);}
  const planar=hypot(dx,dz),dist=hypot(planar,dy);
  const hold=g.current && !m.prey && t>=m.gulp && t>=m.escape && planar<.85;
  const desired=hold?g.yaw:planar>.04?atan2(dx,dz):m.yaw;
  const turn=norm(desired-m.yaw);
  const limit=m.agility*(t<m.escape?1.76:m.prey?1.3:1)*dt;
  const change=clamp(turn,-limit,limit);
  const pitch=clamp(-atan2(dy,max(hold?.6:.028,planar))+(g.graze && !m.prey && t>=m.escape?.25:0),-1.25,1.25);
  const glide=.76+.24*sin(t*1.52+m.phase)+.11*sin(t*.78+m.phase);
  const drift=g.pace??min(m.cruise*glide+min(m.cruise*.61,dist*.19),dist*2.86);
  const thrust=hold?g.current:drift*clamp(cos(turn)*1.25,.12,1);
  const acc=(thrust<m.pace?4.1:2.64)*m.burst*dt;
  m.pace+=clamp(thrust-m.pace,-acc,acc);
  m.yaw+=change;
  m.pitch+=clamp(pitch-m.pitch,-.72*limit,.72*limit);
  const curve=change/max(.0001,limit);
  m.bank=mix(m.bank,-.57*curve,1-exp(-dt*7));
  m.bend=mix(m.bend,curve,1-exp(-dt*13));
  m.bite=mix(m.bite,m.attack,1-exp(-dt*26));
  const effort=clamp(m.pace/m.burst+.28*abs(curve)+m.alert*.27,0,1);
  m.effort=mix(m.effort,effort,1-exp(-dt*8));
  const step=fresh?0:dt*m.pace;
  const kick=t<m.escape?max(0,1-(t-m.alarmAt)*6)*.62:0;
  const advance=step*(1-kick)*max(0,cos(turn))*cos(m.pitch);
  const start=step*kick*cos(m.pitch);
  // Station-holding in a river: water-relative effort still drives the
  // tail while the fish drifts back or sideways into its feeding pocket.
  const driftStep=hold?min(1-exp(-dt*4),step/max(.001,planar)):0;
  const x=m.x+(hold?dx*driftStep:sin(m.yaw)*advance+(start?m.ex*start:0));
  const z=m.z+(hold?dz*driftStep:cos(m.yaw)*advance+(start?m.ez*start:0));
  const y=m.y-step*sin(m.pitch);
  m.vx=m.vy=m.vz=0;
  if(!bounds(m,x,z) || m.lo>m.hi || !fresh && (m.lo>m.y+step+.04 || m.hi<m.y-step-.04)){
    if(fresh){m.swam=undefined;return false;}
    if(!(m.blocked>t)){m.side=sin(m.phase)>0?1:-1;m.blocked=t+.52;}
    m.pace*=exp(-dt*10);
    if(m.lo<=m.hi && m.lo>m.y && m.lo-m.y<1.8)m.y+=min(dt*.94,m.lo-m.y);
    m.prey=null;
  }else{
    const h=clamp(y,m.lo,m.hi);
    if(dt && !fresh){m.vx=(x-m.x)/dt;m.vy=(h-m.y)/dt;m.vz=(z-m.z)/dt;}
    m.x=x;m.y=h;m.z=z;
  }
  m.action=m.tide?'Surging':g.action;
  if(m.tide){
    const age=t-m.tide.latched;
    m.bank+=.17*sin(age*15)*exp(-dt*8);m.bend+=.32*sin(age*28);m.bend=clamp(m.bend,-1,1);
  }
  m.fast=m.effort>.59 || m.fast && m.effort>.42;
  m.tempo=.26+1.94*m.effort;
  m.clock=(m.clock||0)+dt*m.tempo;
  m.swam=t;
  school?.members.add(m);
  return true;
}

// Cache terrain and vault queries over short moves, but never use the
// previous floor at the entrance to a newly streamed route.
export function seaLimits(m,x,z,atlas,s,inside=false){
  const pad=min(1.44,max(.2,m.span*.189));
  if(!m.sample || m.sample.atlas!==atlas || (x-m.sample.x)**2+(z-m.sample.z)**2>.038){
    let bed=atlas.ground.height(x,z);
    const q=atlas.section(x,z,.27);
    // The stone under a coral colony is a low dome, not the flat terrain
    // beneath its origin. Feather its edge so small fish rise before contact.
    const roots=(atlas.at?.(x,z)??s).roots;
    if(roots && m.y-bed<3){
      for(const r of roots){
        const u=((x-r.x)**2+(z-r.z)**2)/(r.size**2);
        if(u<3.1)bed=max(bed,r.y+.68*r.size*(1-u/3.1));
      }
    }
    m.avoid=-Infinity;
    if(!inside && m.y-bed<m.span+2.1){
      const look=pad+.4*m.span+.34*m.pace;
      const X=x+sin(m.yaw)*look,Z=z+cos(m.yaw)*look;
      const lip=max(atlas.ground.height(X,Z),atlas.section(X,Z,.27)?.top??-Infinity);
      if(lip>bed+.08)m.avoid=min(lip+pad,s.sea-.79);
    }
    m.sample={x,z,atlas,bed,q};
  }
  const {bed,q}=m.sample;
  m.lo=bed+pad;m.hi=s.sea-max(.69,pad);
  if(q){
    if(inside && Number.isFinite(q.ceiling))m.hi=min(m.hi,q.ceiling-pad);
    else m.lo=max(m.lo,q.top+pad);
  }
  return m.lo<=m.hi;
}
