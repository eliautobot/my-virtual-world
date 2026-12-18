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
  leaffish:[.09,.45,0,0,2.37],cuttle:[.22,2.1,2.3,.43,3.3],batfish:[.37,1.64,0,0,3.16],
  nautilus:[.12,.67,0,0,1.76],hatchet:[.36,1.69,0,0,4.27],coelacanth:[.28,1.77,2.84,.21,1.03],
  gulper:[.25,2.65,2.67,.6,2.46],dragonfish:[.198,2.27,3.02,.51,3.6],
  grenadier:[.36,1.8,2.26,.2,1.94],chimneyshrimp:[.16,.85,0,0,4.45],
  lionfish:[.21,1.26,2.75,.45,3.1],sunfish:[.69,2.89,0,0,1.14],oarfish:[.82,3.92,0,0,.61],
  chimaera:[.83,3.3,3.45,.24,1.72],dumbo:[.22,.92,0,0,2.18],
  viperfish:[.25,2.87,3.81,.61,3.8],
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
const recent=(m,t)=>m && !m.taken && t-m.swam<.36 && t>=m.swam-.02 && !(t<m.until);
// Combat and independently steered residents share the targeting registry,
// not the food web. Also invalidate prey picked on the previous sense tick.
const live=(m,t)=>recent(m,t) && !m.tide && !m.independent && !m.battle?.pose && !m.battle?.dead;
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
      if(!live(m,t)){
        if(!recent(m,t) || m.tide && !m.battle?.pose)this.members.delete(m);
        m.prey=m.threat=null;continue;
      }
      const k=key(floor(m.x/16),floor(m.z/16));
      if(!bins.has(k))bins.set(k,[]);
      bins.get(k).push(m);
    }
    for(const m of this.members){
      if(!live(m,t))continue;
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
            if(score<best && d<m.range && (n===m.prey || (dx*sin(m.yaw)+dz*cos(m.yaw))*(m.species==='abyssalsquid'?-1:1)>-.63*d)){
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
    x:g.x,y:g.y,z:g.z,yaw:g.yaw??m.phase,pitch:0,bank:0,bend:0,armsFirst:false,braking:false,
    sample:null,blocked:0,lo:-Infinity,hi:Infinity,turnRate:0,pitchRate:0,side:sin(m.phase)>0?1:-1,
    vx:0,vy:0,vz:0,pace:cruise*.55,swam:t,alert:0,attack:0,bite:0,effort:.36,
    sx:0,sy:0,sz:0,ax:0,ay:0,az:0,prey:null,threat:null,escape:0,gulp:0,lunge:0});
}

function spook(m,source,t,player){
  const dx=m.x-source.x,dy=m.y-source.y,dz=m.z-source.z;
  let side=sin(m.phase*4.76)>0?1:-1;
  const length=max(.16,hypot(dx,dy,dz));
  const away=atan2(dx,dz);
  // A broad batfish breaks across a predator's path on the nearer side.
  // Reusing a fixed offset on each pass makes it circle its pursuer.
  if(m.species==='batfish' && !player){
    const angle=sin(m.yaw-away);
    if(abs(angle)>.1)side=Math.sign(angle);
  }
  const a=away+side*(player?.35:.88);
  m.ex=sin(a);m.ez=cos(a);
  m.ey=clamp(dy/length+(player?-.38:.58*cos(m.phase*4.73)),-1.28,1.28);
  m.escape=t+.68+.31*abs(sin(m.phase));m.alarmAt=t;
  m.fromDiver=player;m.alert=1;
  if(m.prey){m.prey=null;m.cool=t+1.2;}
}

// Jaw contact is in the animal's pitched local frame. A prey fish crossing
// behind the tail or above the mouth never counts as a meal.
export function atMouth(m,q,travelFrame=false){
  const arms=m.species==='abyssalsquid';
  const front=m.span*(arms?(travelFrame?.39:-.39):m.species.includes('marlin')?.325:.44);
  const forward=front*cos(m.pitch);
  return hypot(q.x-m.x-forward*sin(m.yaw),q.y-m.y+front*sin(m.pitch),
    q.z-m.z-forward*cos(m.yaw))<m.span*.096+q.span*.32+.043;
}

function hunt(m,t,goal){
  const p=m.prey;
  if(!live(p,t) || t>m.deadline){m.prey=null;return;}
  const d=gap(p,m), reach=m.span*(m.armsFirst?.475:.53)+p.span*.3;
  // The arm crown has to accelerate from a hover. Commit only to prey
  // that can be reached during the extension, not a full-speed fish lunge.
  const launch=reach+(m.armsFirst?m.pace*.28+.32:m.burst*(m.span<2?.163:.276));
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
  if(m.lunge && atMouth(m,p,true)){
    p.until=t+13+abs(sin(p.phase))*13;
    p.prey=null;p.taken=true;
    m.meals=(m.meals||0)+1;
    m.cool=t+6.5+abs(cos(m.phase))*8;
    m.prey=null;m.lunge=0;m.gulp=t+1.14;m.attack=1;
    goal.action='Feeding';
  }
}

// The combat controller owns the world transform. Keep the same animal in
// the aim list and advance only the local stroke, never its patrol or chase.
export function battlePose(m,t,dt,school){
  // During retrieval a dead fish travels on the line itself: it writes
  // m.x/y/z directly, with no separate patrol or combat transform.
  const b=m.battle,p=b.pose??m;
  if(m.taken || t<m.until)return false;
  const rate=b.dead?0:p.rate,step=clamp(dt,0,.12)*rate;
  const turn=p.yaw-(m.yaw??p.yaw);
  const curl=b.dead?0:clamp(Math.atan2(sin(turn),cos(turn))/Math.max(.04,dt)/3.7,-1,1);
  m.bend=b.dead?0:mix(m.bend||0,curl,1-exp(-dt*7));
  m.x=p.x;m.y=p.y;m.z=p.z;m.yaw=p.yaw;m.pitch=p.pitch;m.bank=p.roll??m.bank;
  m.prey=m.threat=m.sample=null;
  m.lunge=m.gulp=m.turnRate=m.pitchRate=m.blocked=m.alert=0;
  m.vx=m.vy=m.vz=0;
  m.bite=b.mode==='bite' && !b.dead?1:0;
  m.pace=rate*(m.cruise??1);m.tempo=rate;m.effort=clamp(rate*.55,0,1);
  m.fast=m.effort>.59;
  m.clock=(m.clock??0)+step;
  if(m.pulse!=null)m.pulse+=step*2*Math.PI;
  if(m.finClock!=null)m.finClock+=step*4;
  m.action=b.dead?'Floating':b.mode==='flee'?'Fleeing':'Defending';
  m.swam=t;m.fade=1;
  school?.members.add(m);
  return true;
}

// Heading is +Z, positive pitch is down. Steering, not interpolation of
// world positions, drives the path. Decelerate into turns before reapplying
// thrust. A startled fish can flex into a much tighter C than a cruising one.
export function swim3D(m,g,t,dt,diver,school,bounds){
  if(m.battle?.pose || m.battle?.dead)return battlePose(m,t,dt,school);
  if(t<m.until)return false;
  if(m.tide && heldPose(m,t,dt)){m.tempo=.5+4*m.effort;return true;}
  const fresh=m.swam==null || abs(t-m.swam)>.6 || m.taken;
  if(fresh){
    init(m,g,t);
    if(m.taken){m.returned=t;m.taken=false;}
  }
  dt=clamp(dt,0,.12);
  // A hunting squid backs up its usual direction of travel, reaching
  // arms first. Steer and probe terrain in that frame; present the actual
  // mantle axis to the renderer, colliders and other animals afterwards.
  if(m.species!=='abyssalsquid')return advanceFish(m,g,t,dt,diver,school,bounds,fresh);
  const huntNow=(m.prey!=null || t<m.gulp) && !(t<m.escape || m.tide || t<m.flightUntil);
  m.braking=huntNow!==m.armsFirst && m.pace>max(.09,dt*m.burst*1.46);
  const reverse=m.braking?m.armsFirst:huntNow;
  if(reverse!==m.armsFirst){
    m.pace=0;m.sample=null;m.blocked=0;m.turnRate=m.pitchRate=0;
  }
  m.armsFirst=reverse;
  if(!reverse)return advanceFish(m,g,t,dt,diver,school,bounds,fresh);
  m.yaw+=Math.PI;m.pitch*=-1;m.pitchRate*=-1;
  try{return advanceFish(m,g,t,dt,diver,school,bounds,fresh);}
  finally{m.yaw-=Math.PI;m.pitch*=-1;m.pitchRate*=-1;}
}
function advanceFish(m,g,t,dt,diver,school,bounds,fresh){
  m.fade=clamp((t-(m.returned??-2))*1.6,0,1);
  m.attack=0;
  if(!m.prey)m.lunge=0;
  const trim=g.trim;
  const d=diver?gap(m,diver):Infinity;
  const shy=(g.shy??(m.range?1.6:2.26))*(.72+.41*min(3,abs(diver?.speed||0)));
  if(m.tide || t<m.flightUntil){
    const run=t-(m.tide?.latched??m.flightUntil-2.8);
    const yaw=m.yaw+.47*sin(run*2.76+m.phase);
    m.prey=m.threat=null;m.escape=t+.32;m.ex=sin(yaw);m.ez=cos(yaw);m.ey=.36*sin(run*1.64);
    m.alarmAt=t-.24;m.fromDiver=false;m.alert=1;
  }else if(d<shy && (t>m.escape || !m.fromDiver || !trim && t-m.alarmAt>.36))spook(m,diver,t,true);
  else if(live(m.threat,t) && (t>m.escape || !trim && t-m.alarmAt>.44))spook(m,m.threat,t,false);
  m.alert*=exp(-dt*1.86);
  if(m.braking){
    g.x=m.x+sin(m.yaw);g.z=m.z+cos(m.yaw);g.y=m.y;
    g.action='Braking';g.pace=.01;
  }else if(t<m.escape){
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
  const dy=g.y-m.y+k*(m.sy*1.68+m.ay);
  const big=m.span>=1.4, lane=m.sample;
  const planar=hypot(dx,dz),dist=hypot(planar,lane?clamp(dy,m.lo-m.y,m.hi-m.y):dy);
  const hold=g.current && !m.prey && t>=m.gulp && t>=m.escape && planar<.85;
  // Ride the patrol tangent through a waypoint. A centimetre of travel past
  // it shouldn't order a marlin to double back, especially while climbing.
  if(trim && t>=m.escape && !m.prey && t>=m.gulp && Number.isFinite(g.yaw)){
    const lead=max(0,trim.lead-.52*planar);
    dx+=sin(g.yaw)*lead;dz+=cos(g.yaw)*lead;
  }else if(big && !g.pace && Number.isFinite(g.yaw)){
    const lead=max(0,m.span*.39-planar*.55);
    dx+=sin(g.yaw)*lead;dz+=cos(g.yaw)*lead;
  }
  const desired=hold?g.yaw:abs(dx)+abs(dz)>.045?atan2(dx,dz):m.yaw;
  m.rejoin=t<m.blocked?desired:null;
  const turn=norm((t<m.blocked?m.course:desired)-m.yaw);
  const agility=big?min(m.agility,2.36/Math.sqrt(m.span)):m.agility;
  const limit=trim?(t<m.escape?trim.alarm:m.prey?trim.turn*1.34:trim.turn):
    agility*(t<m.escape?1.76:m.prey?1.3:1);
  const graze=g.graze && !m.prey && t>=m.escape;
  const angle=trim?trim.pitch*(t<m.escape || m.prey?1.6:1):big?((t<m.escape || m.prey) ? .93 : .72):1.25;
  let pitch=clamp(-atan2(dy,max(hold?.6:trim?trim.lead:big?.37*m.span:.08,planar))+(graze?(big?.09:.25):0),-angle,angle);
  // Flatten before reaching the bed or surface. Use the *angle* required
  // at the nose, not a fixed lift added to an arbitrarily distant target.
  if(lane){
    const run=m.span*.47+.51*m.pace+.12;
    const room=min((m.hi-m.lo)*.32,big?.16*m.span:.16);
    const lower=max(m.lo+room,lane.floor),upper=min(m.hi-room,lane.roof);
    const rise=atan2(m.y-upper,lane.roof<m.hi?run*.56:run);
    const fall=atan2(m.y-lower,lane.floor>m.lo?run*.56:run);
    pitch=clamp(clamp(pitch,rise,fall),-angle,angle);
  }else if(!fresh){
    if(m.y<m.lo+.3)pitch=min(pitch,0);
    if(m.y>m.hi-.17)pitch=max(pitch,0);
  }
  const glide=.76+.24*sin(t*1.52+m.phase)+.11*sin(t*.78+m.phase);
  const drift=g.pace??min(m.cruise*glide+min(m.cruise*.61,dist*.19),dist*2.86);
  const brake=min(t<m.blocked?.81:1,lane?.brake??1);
  // Keep propulsion on the simulation clock, including while out of view.
  // The mantle reaches minimum volume shortly after the power stroke.
  const squidJet=m.species==='abyssalsquid';
  if(squidJet || m.species==='hammerhead'){
    const hz=squidJet?.26+.35*m.effort:.43+.78*m.effort;
    m.pulse=((m.pulse??m.phase)+dt*2*Math.PI*hz*clamp((6/m.span)**.36,.72,1.32))%(2*Math.PI);
    if(squidJet)m.finClock=((m.finClock??m.phase*2)+dt*(3.76+2.64*m.effort))%(2*Math.PI);
  }
  const jet=squidJet&&!m.armsFirst ? .69+.86*(.5+.5*cos(m.pulse+.18))**2 : 1;
  const bat=m.species==='batfish';
  // A struck fish surges first. Damage limits sustained thrust, then
  // wears off after the escape. Never weaken a giant into a valid catch.
  const injury=t<m.woundedUntil ? clamp((m.woundedUntil-t)*.24,0,1)*clamp(t-m.hitAt-.42,0,1) : 0;
  const thrust=hold?g.current:drift*(1-injury*(big?.18:.32))*clamp(cos(turn)*1.12,bat?.37:big?.34:.15,1)*brake*jet;
  const acc=(big?(thrust<m.pace?1.46:.94):bat?(thrust<m.pace?1.76:1.44):(thrust<m.pace?4.1:2.64))*m.burst*dt;
  m.pace+=clamp((squidJet?min(m.burst,thrust):thrust)-m.pace,-acc,acc);
  // Angular inertia, then coordinated roll and flex. Small fish retain a
  // quick C-start; long bodies carve wider arcs and coast through reversals.
  const response=1-exp(-dt*(trim?7:big?8:21));
  const steering=mix(m.turnRate,clamp(turn*(trim?3.38:big?3.2:9),-limit,limit),response);
  // Let the last escape stroke coast out instead of snapping to cruise.
  m.turnRate=trim?steering:clamp(steering,-limit,limit);
  m.pitchRate=mix(m.pitchRate,clamp((pitch-m.pitch)*(trim?3.64:big?3.8:10),-.72*limit,.72*limit),response);
  m.yaw+=m.turnRate*dt;
  m.pitch+=m.pitchRate*dt;
  const curve=clamp(m.turnRate/limit,-1,1);
  m.bank=mix(m.bank,-(trim?trim.bank:squidJet?.25:m.species==='hammerhead'?.23:big?.43:.51)*curve,1-exp(-dt*(big?5:9)));
  m.bend=mix(m.bend,curve,1-exp(-dt*(big?8:15)));
  m.bite=mix(m.bite,m.attack,1-exp(-dt*26));
  const effort=clamp(m.pace/m.burst+.28*abs(curve)+m.alert*.27,0,1);
  m.effort=mix(m.effort,effort,1-exp(-dt*8));
  const step=fresh?0:dt*m.pace;
  const kick=!big && !trim && t<m.escape?max(0,1-(t-m.alarmAt)*6)*.62:0;
  const advance=step*(1-kick)*(big || trim?1:max(0,cos(turn)))*cos(m.pitch);
  const start=step*kick*cos(m.pitch);
  // Station-holding in a river: water-relative effort still drives the
  // tail while the fish drifts back or sideways into its feeding pocket.
  const driftStep=hold?min(1-exp(-dt*4),step/max(.001,planar)):0;
  const x=m.x+(hold?dx*driftStep:sin(m.yaw)*advance+(start?m.ex*start:0));
  const z=m.z+(hold?dz*driftStep:cos(m.yaw)*advance+(start?m.ez*start:0));
  const y=m.y-step*sin(m.pitch);
  m.vx=m.vy=m.vz=0;
  const lo=m.lo,hi=m.hi;
  const valid=bounds(m,x,z) && m.lo<=m.hi;
  let h=clamp(y,m.lo,m.hi);
  if(fresh && valid && m.sample?.solids && m.sample.clear<m.sample.radius){
    // Find an open depth before the first visible frame. Never relocate a
    // tracked fish merely because its moving patrol target is inside rock.
    const a=m.sample;
    for(let i=1;i<=3;i++){
      const above=min(m.hi,h+i*max(.6,a.radius));
      if(fits(a,x,above,z,null)){h=above;break;}
      const below=max(m.lo,h-i*max(.6,a.radius));
      if(fits(a,x,below,z,null)){h=below;break;}
    }
  }
  if(!valid || !fits(m.sample,x,h,z,fresh?null:m) || !fresh && abs(h-m.y)>step+.01){
    if(fresh){m.swam=undefined;return false;}
    // Last resort at a newly loaded edge: choose ONE escape bearing, not
    // "turn behind me" relative to the rotating body on every frame.
    if(valid && abs(h-m.y)>step+.01 && abs(h-m.y)<.31*m.span && fits(m.sample,m.x,h,m.z,m)){
      const lift=clamp(h-m.y,-step,step);
      m.y+=lift;m.vy=dt?lift/dt:0;
    }else if(t>=m.blocked){m.course=m.yaw+m.side*1.92;m.blocked=t+2.15/agility;}
    m.pace*=exp(-dt*10);
    m.lo=lo;m.hi=hi;m.sample=lane;
    m.prey=null;
  }else{
    if(m.sample?.veer && t>=m.blocked && m.sample!==lane){
      m.side=m.sample.veer;m.course=m.yaw+m.side*1.59;m.reach=m.sample.look;
      m.blocked=t+2.2/agility;
    }else if(m.sample?.detour && t<m.blocked && !m.sample.veer && m.sample!==lane){
      m.blocked=max(m.blocked,t+.36);
    }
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

// Coarse path survey. In clear water a single range-limited distance
// query rules out the entire forward corridor. Only investigate alternative
// headings when something is actually in the way.
function survey(m,a,pad,sea){
  const {x,y,z,atlas,inside,solids}=a;
  const fx=sin(m.yaw),fz=cos(m.yaw),big=m.span>=1.4;
  const look=.44+.53*m.span+(big?1.05:.62)*max(m.pace,.72*m.cruise);
  const width=a.radius+.12+look*.12;
  // Don't search dozens of hash cells for a sprinting marlin. When its
  // lookahead is long, use narrow probes at each station instead.
  const range=min(look+width,max(4,a.radius+.72));
  if(solids)a.clear=solids.distance(x,y,z,range);
  const near=solids && (range<look+width || a.clear<range);
  const bottom=big || inside || y-a.lo<look+1.25;
  if(!bottom && !near)return;
  // The nose may already be past the rock when the turn's trailing wing
  // or belly descends onto it. Hold depth until the whole swimmer clears.
  if(near && a.clear<a.radius+.52){
    const relief=a.radius+.62-a.clear;
    if(solids.distance(x,y+.5,z,width+.62)>a.clear+.17)a.floor=min(a.hi,y+relief*.62);
    else if(solids.distance(x,y-.5,z,width+.62)>a.clear+.17)a.roof=max(a.lo,y-relief*.62);
  }
  // Continue along a long wall until the original bearing opens up.
  // Without this check the fish slaloms back into the same wall.
  if(m.rejoin!=null){
    const reach=max(look,m.reach||0)+width*.68;
    const X=x+sin(m.rejoin)*reach,Z=z+cos(m.rejoin)*reach;
    a.detour=space(a,X,Z,pad,width,.09*look)<0;
  }
  // Sample the animal's projected depth rather than a ray along the
  // horizontal. A falling shark must feel the wall below its snout.
  const slope=-sin(m.pitch),room=big?.19*m.span:.14;
  for(let i=big?1:2;i<=2;i++){
    const run=i*.5*look,X=x+fx*run,Z=z+fz*run;
    let floor=-Infinity,roof=sea-pad;
    if(bottom){
      const q=atlas.section(X,Z,.27);
      floor=atlas.ground.height(X,Z)+pad;
      if(q){
        if(inside && Number.isFinite(q.ceiling))roof=min(roof,q.ceiling-pad);
        else floor=max(floor,q.top+pad);
      }
    }
    const Y=clamp(y+slope*run,floor,roof);
    const wall=floor>roof || floor-y>.59*run || y-roof>.59*run;
    if(!wall && near && solids.distance(X,Y,Z,width)<width){
      // A low coral head calls for a climb, not a U-turn. Also allow
      // swimming under an overhang when there's room on the lower side.
      const lift=min(.53*run,width+.22);
      const up=Y+lift,down=Y-lift;
      if(up<roof && solids.distance(X,up,Z,width)>=width)floor=up;
      else if(down>floor && solids.distance(X,down,Z,width)>=width)roof=down;
      else floor=Infinity;
      a.brake=.67;
    }
    if(wall || floor>roof || floor>a.roof || roof<a.floor){
      const left=space(a,x+run*(.54*fx-.84*fz),z+run*(.54*fz+.84*fx),pad,width);
      const right=space(a,x+run*(.54*fx+.84*fz),z+run*(.54*fz-.84*fx),pad,width);
      a.veer=abs(right-left)>.07?Math.sign(right-left):m.side;
      a.look=look;a.brake=.45;
      break;
    }
    if(floor>y-room && floor>a.lo+.04)a.floor=max(a.floor,min(floor+room,a.hi));
    if(roof<y+room && roof<a.hi-.04)a.roof=min(a.roof,max(roof-room,a.lo));
    if(floor>y || roof<y)a.brake=min(a.brake,.76);
  }
}

function space(a,x,z,pad,width,margin=0){
  const q=a.atlas.section(x,z,.27);
  let gap=a.y-a.atlas.ground.height(x,z)-pad;
  if(q)gap=min(gap,(a.inside && Number.isFinite(q.ceiling)?q.ceiling-a.y:a.y-q.top)-pad);
  return min(gap,a.solids?a.solids.distance(x,a.y,z,width)-a.radius-margin:width);
}

// Reject only an actual collision. A newly streamed stone surrounding
// an existing swimmer must still let it leave the stone.
function fits(a,x,y,z,previous){
  if(!a?.solids || a.clear>a.radius+.22+abs(y-a.y))return true;
  const d=a.solids.distance(x,y,z,a.radius);
  return d>=a.radius || previous && d>=a.solids.distance(previous.x,previous.y,previous.z,a.radius);
}

// Cache terrain and vault queries over short moves, but never use the
// previous floor at the entrance to a newly streamed route.
export function seaLimits(m,x,z,atlas,s,inside=false){
  const ray=m.species==='ray',manta=m.species==='manta';
  const pad=min(2.36,max(.2,m.span*(ray?.36:manta?.27:m.species==='batfish'?.74:.207)));
  const last=m.sample,solids=atlas.solids;
  if(!last || last.atlas!==atlas || last.inside!==inside || last.solids!==solids ||
    (x-last.x)**2+(z-last.z)**2+(m.y-last.y)**2>.044 ||
    abs(m.yaw-last.yaw)>.27 || abs(m.pitch-last.pitch)>.24 || abs(m.pace-last.pace)>1.6){
    let bed=atlas.ground.height(x,z);
    const q=atlas.section(x,z,.27);
    // Feather the edge of the low dome under a colony, also before its
    // more detailed solid map has streamed in.
    if(m.y-bed<3){
      const roots=(atlas.at?.(x,z)??s).roots;
      if(roots)for(const r of roots){
        const u=((x-r.x)**2+(z-r.z)**2)/(r.size**2);
        if(u<3.1)bed=max(bed,r.y+.68*r.size*(1-u/3.1));
      }
    }
    let lo=bed+pad,hi=s.sea-max(.69,pad);
    if(q){
      if(inside && Number.isFinite(q.ceiling))hi=min(hi,q.ceiling-pad);
      else lo=max(lo,q.top+pad);
    }
    const radius=max(.11,m.span*(ray?.7:manta?.46:m.species==='batfish'?.51:.22));
    const a=m.sample={x,y:clamp(m.y,lo,hi),z,atlas,inside,solids,lo,hi,radius,
      yaw:m.yaw,pitch:m.pitch,pace:m.pace,floor:-Infinity,roof:Infinity,brake:1,veer:0};
    if(lo<=hi && m.cruise)survey(m,a,pad,s.sea);
  }
  m.lo=m.sample.lo;m.hi=m.sample.hi;
  return m.lo<=m.hi;
}
