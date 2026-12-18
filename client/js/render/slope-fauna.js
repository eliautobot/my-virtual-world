// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { stream, habitat, clamp, worldPoint, vault } from './ocean-habitat.js';
import { battlePose, swim3D, seaLimits } from './fish-school.js';
import { heldPose } from '../player/tide-line.js';
import { recharge,volcanoDistance } from '../../../shared/ocean-basins.js';
import { foodWeb } from './whale-routes.js';
const {cos,sin,PI,hypot,abs,max,min}=Math;
export const STRIDE={isopod:1,yeti:.18,scotoplanes:.14};
// Walker geometry is rooted at the soles. Aim and pivot the tether at the torso.
export const TORSO={isopod:.14,yeti:.16,scotoplanes:.24};
export const SLOPE={
  leaffish:'Leafy seadragon',batfish:'Longfin batfish',cuttle:'Broadclub cuttlefish',nautilus:'Chambered nautilus',
  hatchet:'Silver hatchetfish',coelacanth:'West Indian Ocean coelacanth',dragonfish:'Black dragonfish',gulper:'Pelican eel',
  yeti:'Yeti crab',scotoplanes:'Sea pig',grenadier:'Rattail grenadier',chimneyshrimp:'Vent shrimp',
  lionfish:'Red lionfish',sunfish:'Ocean sunfish',oarfish:'Giant oarfish',
  viperfish:'Sloane’s viperfish',comb:'Bloody-belly comb jelly',siphon:'Bathyphysa siphonophore',
  chimaera:'Jade-eye chimaera',isopod:'Giant isopod',dumbo:'Dumbo octopus'
};

// One pass on cell entry; no camera depth or frustum test determines
// which animals live here. Food, current, shelter and the terrain control
// overlapping guilds; leave stretches of the depositional plains empty.
export function community(s,mouths){
  const animals=[];
  if((s.mega && !s.levels) || s.depth<6)return animals;
  const r=stream(s.id^0xe10b63), {shear,bloom}=foodWeb(s.x,s.z,s.seed);
  const zone=habitat(s.x,s.z,s.depth), d=s.depth, edge=s.slope>.28;
  const shelter=!!(s.cave||s.ledge||s.chamber||edge);
  const plain=zone==='Pale silt plain'||zone==='Manganese flats';
  const wall=zone==='Black coral walls'||zone==='Blue escarpment';
  const add=(id,span,depth,radius,speed,offset=0)=>{
    const phase=2*PI*r(),length=span*(.79+.34*r());
    animals.push({id,name:'slope:'+id,length,offset,phase,depth,radius,speed,
      originX:s.x+offset*cos(phase),originZ:s.z+offset*sin(phase),direction:shear>0?1:-1,
      clock:phase,until:0});
  };
  // Dens in excavated rock have their own lanes, not the open water
  // steering band on top of the roof. Vary the side on which they feed.
  if(s.mega){
    const heated=zone==='Caldera fields';
    if(d>82 && d<297 && r()<.64)add('nautilus',.28,d-3,2.2,.081);
    if(d>88 && d<298 && r()<.51)add('coelacanth',1.78,d-3.4,4.4,.107);
    if(d>186 && !heated && r()<.74)add('grenadier',1.07,d-1.6,4.4,.088);
    if(d>163 && r()<.48)add('dragonfish',.39,d-4,2.4,.13);
    const vent=heated && mouths?.find(v=>!v.volcano);
    if(vent)add('chimneyshrimp',.17,s.sea-vent.y-.58*vent.sy,.69,.16);
    for(const m of animals){
      const u=sin(m.phase)*8;
      const p=worldPoint(s,u,vault(s,u).centre);
      if(m.id==='chimneyshrimp'){
        m.originX=vent.x+cos(m.phase);m.originZ=vent.z+sin(m.phase);
      }else{m.originX=p.x;m.originZ=p.z;}
      m.gallery=true;
    }
    return animals;
  }
  if(d<64 && !s.chamber && (shelter||zone==='Sea fan terraces') && r()<.17+.28*bloom)
    add('lionfish',.46,d-1.3,2.44,.116);
  if(d>20 && bloom>.49 && r()<.2*bloom+.04*abs(shear))
    add('sunfish',2.46,6+(min(d*.61,54)-6)*r(),9,.104);
  if(d>69 && (edge||s.chamber||abs(shear)>.68) && r()<.22+.07*edge)
    add('oarfish',8.55,44+(min(d-17,259)-44)*r(),10,.075);
  if(d>101 && !s.chamber && zone!=='Caldera fields'){
    if(r()<(wall?.53:plain?.085:.26)+.11*bloom)add('chimaera',1.73,d-3.28,7,.16);
    if(d>124 && !edge && r()<(plain?.27:.17)+.29*bloom){
      const n=bloom>.7?3:1;
      for(let j=0;j<n;j++)add('isopod',.64,d,1.36,.071,j*.72);
    }
    if(d>169 && r()<(zone==='Glass sponge basin'?.49:plain?.106:.24)+.08*bloom)
      add('dumbo',.68,d-4.67,2.26,.097);
  }
  // Invertebrate drifts straddle the wall instead of swimming circuits
  // over each square of bottom. The colder current carries longer chains.
  if(d>117 && bloom>.31 && r()<.32+.22*bloom)
    add('comb',.44,78+(d-84)*r(),2.4,.084);
  if(d>193 && abs(shear)>.47 && r()<.47)
    add('siphon',5.25,136+(d-152)*r(),3.74,.045);
  if(d>181 && r()<.24+.19*abs(shear))
    add('viperfish',.58,143+(d-147)*r(),5.6,.084);
  // Keep the original resident rolls stable as new niches are added.
  const shoal=(id,n,span,level,radius,speed,spread)=>{
    const start=r()*2*PI;
    for(let j=0;j<n;j++){
      add(id,span,level+.31*sin(j*2.4),radius,speed,spread*Math.sqrt(j));
      animals.at(-1).phase=start+j*.082;
    }
  };
  if(d<40 && (zone==='Titan kelp'||d<17 && bloom>.59) && r()<.34+.28*bloom)
    add('leaffish',.36,d-1.66,1.31,.084);
  if(d<67 && bloom>.34 && r()<.08+.17*bloom)
    shoal('batfish',2+Math.floor(r()*3),.42,d*.66,4.2,.114,.61);
  if(d<66 && !s.cave && r()<(edge?.14:.28))add('cuttle',.53,d-1.1,2.56,.125);
  if(d>83 && d<298 && !plain && (shelter||wall||abs(shear)>.37)){
    if(r()<.29)add('nautilus',.29,d-2.66,2.73,.073);
    if(d>103 && r()<(shelter?.25:.13))add('coelacanth',1.72,d-3.6,5,.076);
  }
  if(d>111 && bloom>.37 && r()<.25)
    shoal('hatchet',3+Math.floor(r()*4),.158,87+r()*min(156,d-92),3.42,.153,.34);
  if(d>207 && r()<.14+.13*abs(shear))add('dragonfish',.42,172+r()*(d-182),3.77,.087);
  if(d>232 && r()<.09+.16*abs(shear))add('gulper',.99,202+r()*(d-216),4.81,.094);
  if(zone==='Caldera fields'){
    // Anchor colonies to a real smoker, never the lava lake itself.
    const vent=mouths?.find(v=>!v.volcano);
    if(vent){
      if(!edge && r()<.86)add('yeti',.39,d,.77,.08);
      shoal('chimneyshrimp',3,.185,d-1.1,1.03,.29,.25);
      for(const m of animals){
        if(m.id!=='yeti' && m.id!=='chimneyshrimp')continue;
        const shrimp=m.id==='chimneyshrimp',gap=(shrimp?1.24:1.96)*vent.scale;
        if(!shrimp){
          // Survey the annulus around the stack, never the molten fissure.
          let best=-2,dir=m.phase;
          for(let j=0;j<13;j++){
            const a=m.phase+j*2.39996,x=vent.x+gap*sin(a),z=vent.z+gap*cos(a);
            const cool=recharge(x,z);
            if(cool>best && volcanoDistance(x,z)>42){best=cool;dir=a;}
          }
          if(best<.79){m.unsuitable=true;continue;}
          m.phase=dir;
        }
        m.originX=vent.x+gap*sin(m.phase);m.originZ=vent.z+gap*cos(m.phase);
        m.depth=s.sea-vent.y-(shrimp?.61*vent.sy:0);
      }
    }
  }else if(d>178 && !edge){
    if(r()<(plain?.125:.41))add('grenadier',1.02,d-1.43,4.2,.124);
    if(d>247 && bloom>.3 && r()<(zone==='Cold basin'?.36:.14))
      for(let j=0;j<3;j++)add('scotoplanes',.216,d,.89,.03,.39*j);
  }
  return animals.filter(m=>!m.unsuitable);
}

// Deep-bodied fish steer with their paired fins. Keep the director on
// the patrol tangent even while changing depth; chasing the waypoint
// directly below the snout makes it pitch vertically and then flip back.
const trim={
  batfish:{lead:.72,pitch:.27,bank:.134,turn:.99,alarm:2.08},
  hatchet:{lead:.47,pitch:.22,bank:.15,turn:1.72,alarm:3.51},
  coelacanth:{lead:1.18,pitch:.35,bank:.124,turn:.65,alarm:1.08},
  lionfish:{lead:.46,pitch:.39,bank:.155,turn:1.04,alarm:2.04}
};

// Match the brief power loss after the first surge of a struck swimmer.
function strength(m,t){
  if(!(t<m.woundedUntil))return 1;
  const injury=clamp((m.woundedUntil-t)*.24,0,1)*clamp(t-m.hitAt-.42,0,1);
  return 1-injury*(m.length>1.4?.18:.32);
}

// Sea cucumbers don't spin to escape a diver. Retract and hold, then
// extend the tube feet and resume following a slightly meandering furrow.
// Probe ahead of the mouth for bad footing before committing a footfall.
function sift(m,t,dt,diver,atlas){
  const g=atlas.ground,span=m.length,phase=m.phase;
  if(m.swam==null || abs(t-m.swam)>.6){
    m.x=m.originX;m.z=m.originZ;m.y=g.height(m.x,m.z);
    m.bank=m.pitch=m.bend=m.pace=m.alert=0;
    m.yaw=phase+t*m.speed*m.direction;
    m.veer=0;
    if(atlas.section(m.x,m.z) || atlas.solids?.distance(m.x,m.y+span*.18,m.z,span)<.38*span)return false;
  }
  const near=diver?hypot(diver.x-m.x,diver.y-m.y,diver.z-m.z):Infinity;
  const alarm=t<m.flightUntil?1:clamp((1.3-near)/.76,0,1);
  m.alert+=(alarm-m.alert)*(1-Math.exp(-dt*(alarm>m.alert?4.6:1.3)));
  const feed=-cos(t*.54+phase)+.21*sin(t*.97+phase*1.7);
  const stop=clamp((feed-.68)*3.8,0,1);
  const rate=span*.063;
  const pace=rate*strength(m,t)*(1-stop)*(1-clamp(1.36*m.alert,0,1))*(.87+.13*sin(2*PI*m.clock));
  m.pace+=(pace-m.pace)*(1-Math.exp(-dt*4.1));
  if(m.pace<.00003)m.pace=0;
  // The steering rate is curvature times speed. A planted animal cannot
  // rotate even if a new feeding site is directly behind it.
  const a=phase+m.direction*t*m.speed;
  const aim=Math.atan2(m.originX+m.radius*sin(a)-m.x,m.originZ+m.radius*cos(a)-m.z);
  const angle=aim-m.yaw+.21*sin(m.clock*.39+phase);
  const feel=span*1.56,probeY=m.y+span*.16;
  if(t>=m.veer && m.pace>0){
    const X=m.x+feel*sin(m.yaw),Z=m.z+feel*cos(m.yaw);
    if(abs(g.height(X,Z)-m.y)>feel*.41 || atlas.section(X,Z) ||
       atlas.solids?.distance(X,probeY,Z,span)<span*.34){
      m.veer=t+19;
    }
  }
  const turn=(t<m.veer?m.direction:clamp(1.36*Math.atan2(sin(angle),cos(angle)),-1,1));
  m.bend+=(turn*m.pace/rate-m.bend)*(1-Math.exp(-dt*2.7));
  const yaw=m.yaw+1.12*m.bend*m.pace*dt/span,dx=sin(yaw),dz=cos(yaw);
  const x=m.x+dx*m.pace*dt,z=m.z+dz*m.pace*dt,y=g.height(x,z);
  if(abs(y-m.y)>.48*m.pace*dt+.0002 || atlas.section(x,z) ||
     atlas.solids?.distance(x,probeY,z,span)<.25*span){
    m.pace=0;
  }else{
    m.clock+=hypot(x-m.x,y-m.y,z-m.z)/(span*STRIDE.scotoplanes);
    m.x=x;m.z=z;m.y=y;m.yaw=yaw;
  }
  const pt=span*.32;
  const slope=(u,v)=>(g.height(m.x+u*pt,m.z+v*pt)-g.height(m.x-u*pt,m.z-v*pt))/(2*pt);
  m.pitch=-Math.atan(slope(dx,dz));m.bank=Math.atan(slope(dz,-dx));
  m.effort=m.pace/rate;m.swam=t;
  m.action=m.alert>.41?'Contracting':m.effort<.16?'Feeding':'Sifting silt';
  return true;
}

// Isopods contact the floor, not the fish steering lane above the bed.
// Progress around a feeding site in short bouts, testing foot support at
// the front and back, turning from ledges and any solid obstructions.
function crawl(m,t,dt,diver,atlas){
  if(m.id==='scotoplanes')return sift(m,t,dt,diver,atlas);
  const crab=m.id==='yeti';
  const a=m.phase,age=t*.47+a,awake=clamp(.43+1.02*cos(age),0,1);
  const g=atlas.ground, point=m.length*.29;
  if(m.swam==null || abs(t-m.swam)>.6){
    m.x=m.originX;m.z=m.originZ;m.yaw=a;m.bank=0;m.pitch=0;m.bend=0;m.pace=0;m.alert=0;
    m.y=g.height(m.x,m.z);
  }
  const range=diver?hypot(diver.x-m.x,diver.y-m.y,diver.z-m.z):Infinity;
  m.alert+=min(1,dt*4)*((range<1.8 || t<m.flightUntil?1:0)-m.alert);
  const aim=m.alert>.4 && diver?Math.atan2(m.x-diver.x,m.z-diver.z):
    Math.atan2(m.originX+m.radius*sin(m.speed*t+a)-m.x,m.originZ+m.radius*cos(m.speed*t+a)-m.z);
  const delta=aim-m.yaw,turn=clamp(Math.atan2(sin(delta),cos(delta)),-1,1);
  m.yaw+=dt*(t<m.veer?2.16*m.direction:1.4*turn);
  const sx=sin(m.yaw),cz=cos(m.yaw);
  const rate=crab?.184:.34;
  m.pace+=min(1,dt*5)*(rate*strength(m,t)*(.41*awake+.59*m.alert)-m.pace);
  const x=m.x+sx*m.pace*dt,z=m.z+cz*m.pace*dt,y=g.height(x,z);
  const dist=atlas.solids?.distance(x+sx*point,y+.08,z+cz*point,.16)??.16;
  const heat=crab && recharge(x+.16*sx,z+.16*cz)<.58;
  if(heat || dist<.12||abs(y-m.y)>.45*m.pace*dt+.002||atlas.section(x,z)){
    if(!(t<m.veer))m.veer=t+1.23;
    m.pace=0;
    if(dist<.03 && m.swam==null)return false;
  }else{
    m.clock+=hypot(x-m.x,y-m.y,z-m.z)/(m.length*STRIDE[m.id]);
    m.x=x;m.y=y;m.z=z;
  }
  const slope=(u,v)=>(g.height(m.x+u*point,m.z+v*point)-g.height(m.x-u*point,m.z-v*point))/(2*point);
  m.pitch=-Math.atan(slope(sx,cz));m.bank=Math.atan(slope(cz,-sx));
  m.swam=t;m.effort=m.pace/rate;
  m.action=m.alert>.2?'Retreating':crab?'Combing bacteria':m.pace>.047?'Tracking scent':'Scavenging';
  return true;
}

function openWater(atlas,sea,x,y,z,extent){
  if(y-extent<atlas.ground.height(x,z) || y+extent>sea)return false;
  const bed=atlas.section(x,z,extent*.28);
  if(bed && y-extent<bed.top && y+extent>bed.ceiling)return false;
  return !(atlas.solids?.distance(x,y,z,extent)<extent);
}

function drift(m,s,t,dt,diver,atlas){
  const k=m.id==='comb', f=t*m.speed+m.phase;
  let x=m.originX+m.radius*sin(f),z=m.originZ+.68*m.direction*m.radius*sin(f*.71);
  let y=s.sea-m.depth+(k?1.26:2.73)*cos(f*1.35);
  const extent=.57*m.length;
  // A colony pulses away under tension. After release, rejoin the current
  // from the actual point on the line, not the old procedural position.
  const run=m.tide || t<m.flightUntil;
  const age=t-(m.hitAt??m.tide?.latched??m.flightUntil-2.8);
  if(run && m.swam!=null){
    const yaw=m.yaw+.45*sin(age*3),step=dt*strength(m,t)*(k?.52:1.47)*(.8+.2*cos(age*6));
    x=m.x+step*sin(yaw);z=m.z+step*cos(yaw);y=m.y+.36*step*sin(age*2);
    m.rejoinDrift=true;
  }else if(m.rejoinDrift){
    const d=hypot(x-m.x,y-m.y,z-m.z);
    if(d>dt*1.1){
      const a=dt*1.1/d;
      x=m.x+(x-m.x)*a;y=m.y+(y-m.y)*a;z=m.z+(z-m.z)*a;
    }else m.rejoinDrift=false;
  }
  if(!openWater(atlas,s.sea,x,y,z,extent)){
    if(!run || m.swam==null){
      // A reel can cross the old patrol corridor. Never keep retrying
      // the same obstructed return step forever.
      if(m.rejoinDrift){m.rejoinDrift=false;m.returned=t;m.swam=undefined;}
      return false;
    }
    x=m.x;y=m.y;z=m.z;
  }
  const near=diver?hypot(x-diver.x,z-diver.z,y-diver.y):99;
  m.alert=run?1:(m.alert||0)+min(1,dt*3)*(clamp((3.5-near)/2,0,1)-(m.alert||0));
  m.x=x;m.y=y;m.z=z;m.swam=t;
  // The model's +Y is the long axis; TideLine uses +Z with positive pitch down.
  m.pitch=-PI/2+.12*sin(.73*f);m.bank=.1*cos(.85*f);m.yaw=m.phase+.28*sin(.9*f);
  m.bend=.34*sin(f);m.effort=.24+.16*cos(t+m.phase)+.45*m.alert;
  if(run){
    m.pitch+=.24*sin(7*age);m.bank+=.39*sin(9*age);
    m.bend+=.48*sin(age*11);m.clock+=dt*3;
  }
  m.action=m.tide?'Surging':run?'Evading':m.alert>.42?'Flashing':k?'Filtering':'Drifting';
  return true;
}

export function follow(m,s,t,dt,day,diver,atlas,school){
  if(t<m.until)return false;
  if(!m.species){
    m.species=m.id;m.span=m.length;m.label=SLOPE[m.id];
    m.round=m.id==='comb' || m.id==='nautilus' || m.id==='dumbo';
    m.clock??=m.phase;
  }
  dt=clamp(dt,0,.12);
  const walker=STRIDE[m.id];
  if(m.battle?.pose || m.battle?.dead){
    // Walkers pivot at the torso, not at the seabed. The other slope
    // models normally use absolute time when no stroke clock is set.
    if(walker){m.lifted=true;m.bedY=undefined;}
    else if(m.beat==null){
      m.beat=m.phase+(m.swam??t)+.31*m.clock;
      m.battleBeat=true;
    }
    if(!battlePose(m,t,dt,school))return false;
    if(!walker)m.beat+=dt*m.tempo;
    m.travelPitch=m.pitch;m.travelBank=m.bank;
    return true;
  }
  if(m.battleBeat){m.beat=undefined;m.battleBeat=false;}
  if(m.tide && heldPose(m,t,dt)){
    // Neither the foot solver nor a patrol offset may overwrite retrieval.
    if(walker){m.lifted=true;m.bedY=undefined;}
    if(m.beat!=null)m.beat+=dt*(.5+4*m.effort);
    m.fade=1;
    school?.members.add(m);
    return true;
  }
  if(!walker && m.id!=='comb' && m.id!=='siphon')return swim(m,s,t,dt,day,diver,atlas,school);

  // These residents bypass swim3D, but need its same lifecycle and velocity
  // contract for both Tideglass lead and FishSchool predator prediction.
  if(m.taken){
    m.returned=t;m.taken=false;m.swam=undefined;
    m.alert=0;m.lifted=m.rejoinDrift=false;
  }
  const {x,y,z}=m,step=m.swam!=null && abs(t-m.swam)<=.6 && dt>0;
  m.bite=0;
  if(walker){
    if(m.lifted){
      // A cut while reeling can leave a walker well above the bottom.
      const bed=atlas.ground.height(x,z),floor=bed+TORSO[m.id]*m.length;
      m.y=max(floor,y-dt*1.15);
      m.lifted=m.y>floor;
      if(!m.lifted)m.bedY=bed;
      m.pitch*=Math.exp(-dt*6);m.bank*=Math.exp(-dt*6);
      m.clock+=dt*1.7;m.action='Sinking';m.swam=t;
    }
    if(!m.lifted){
      if(m.bedY!=null)m.y=m.bedY;
      if(!crawl(m,t,dt,diver,atlas))return false;
    }
  }else if(!drift(m,s,t,dt,diver,atlas))return false;
  m.vx=step?(m.x-x)/dt:0;m.vz=step?(m.z-z)/dt:0;
  m.vy=step?(m.y-(m.bedY??y))/dt:0;
  m.bedY=undefined;
  m.fade=clamp((t-(m.returned??-2))*1.6,0,1);
  school?.members.add(m);
  return true;
}

function swim(m,s,t,dt,day,diver,atlas,school){
  const a=m.phase+t*m.speed*m.direction, f=t*.67+m.phase, b=t*.28+m.phase;
  const x=m.originX+m.radius*sin(a),z=m.originZ+.68*m.radius*cos(a);
  const bed=atlas.ground.height(x,z);
  const g={x,z,y:s.sea-m.depth,trim:trim[m.id],yaw:Math.atan2(cos(a)*m.direction,-.68*sin(a)*m.direction)};
  let head=0, bank=0;
  switch(m.id){
    case 'leaffish':
      bank=.17*sin(f);head=-.21+.14*cos(b);
      g.y=bed+1.61+.61*sin(f*.57);g.pace=.083+.047*cos(f);g.shy=.68;g.action='Mimicking kelp';break;
    case 'batfish':
      // Slow climbs and glide intervals rather than a vertical slalom.
      g.y+=.56*sin(b*.55)+.09*cos(a*2.1);g.shy=1.76;g.action='Shoaling';break;
    case 'cuttle':
      g.y=bed+.76+.32*cos(b);g.shy=1.26;g.pace=.08+.29*max(0,sin(f));
      g.action=sin(f)>.32?'Stalking':'Camouflaging';break;
    case 'nautilus':
      g.y=bed+2.63+.59*sin(b)+(m.gallery?0:(1-day)*16);
      g.shy=1;g.pace=.06+.23*max(0,sin(f*2.84))**4;g.action='Pulsing';break;
    case 'coelacanth':
      g.y=bed+3.6+.68*cos(.56*b);g.shy=3.4;
      g.pace=.12+.28*(1-day)+.06*sin(f);g.action=day>.46?'Sheltering':'Searching';break;
    case 'hatchet':
      g.y+=.23*cos(f*.72)+min(47,m.depth-65)*(1-day);g.shy=.84;g.action='Shoaling';break;
    case 'gulper':
      g.y+=2.4*sin(b);head=-.19+.09*cos(f);
      g.pace=.143+.21*max(0,cos(f));g.shy=1.93;g.action='Ambushing';break;
    case 'dragonfish':
      g.y+=.58*sin(f)+(m.gallery?0:41*(1-day));g.shy=1.1;
      g.pace=.063+.17*max(0,cos(b));g.action='Luring';break;
    case 'grenadier':
      head=.28+.16*cos(f);g.y=bed+1.06+.51*sin(b);
      g.pace=.29+.12*cos(b);g.shy=2.3;g.action='Searching silt';break;
    case 'chimneyshrimp':
      g.y+=.34*sin(2.3*f);head=-.4*cos(f);
      g.shy=.62;g.pace=.077+.29*max(0,cos(f*2.7))**4;g.action='Grazing';break;
    case 'lionfish':{
      const stalk=.5+.5*cos(f);
      g.y=bed+1.3+.46*sin(.76*b);
      g.shy=1.08;g.pace=.07+stalk*.24;g.action=stalk<.45?'Hovering':'Stalking';
      break;
    }
    case 'sunfish':{
      // Basking drifts on one flank; spend the cooler phase deeper.
      const bask=clamp((cos(a*.54)+.34)*1.42,0,1)*day;
      g.y+=bask*(m.depth-2.81)+1.54*sin(b*.43);g.shy=4.35;
      bank=bask*.82*m.direction;
      g.action=bask>.68?'Basking':'Gliding';
      break;
    }
    case 'oarfish':{
      const hang=.5+.5*sin(.69*b);
      g.y+=5.6*sin(.61*b);
      const free=clamp((min(s.sea-(m.y??g.y),(m.y??g.y)-bed)-m.length*.57)/6,0,1);
      head=-1.28*hang*free;
      g.pace=1.44-1.22*hang;g.shy=5.1;g.action=hang>.65?'Suspended':'Undulating';
      break;
    }
    case 'dumbo':{
      const beat=cos(1.78*t+m.phase);
      g.y=bed+3.1+2.1*sin(b)+.22*beat;g.shy=2.7;
      g.pace=.18+.24*max(0,beat);g.action=sin(b)<-.6?'Searching':'Paddling';
      break;
    }
    case 'viperfish':{
      // Ascend toward the scattering layer at dusk to ambush small prey.
      const lift=min(104,m.depth-51)*(1-day);
      g.y+=lift+2.15*sin(b*.59);
      g.shy=1.73;g.pace=.11+.31*(.5+.5*cos(f));
      g.action=lift>37?'Hunting':'Luring';break;
    }
    case 'chimaera':
      g.y=bed+2.62+1.46*cos(.84*b);g.shy=3.4;
      g.graze=cos(.84*b)<-.72;g.action=g.graze?'Probing':'Patrolling';break;
  }
  // Keep steering independent of the basking and head-up display poses,
  // but expose the *drawn* axis to focusFish, contact and the impact FX.
  m.pitch=m.travelPitch??m.pitch;m.bank=m.travelBank??m.bank;
  if(!swim3D(m,g,t,dt,diver,school,(fish,X,Z)=>seaLimits(fish,X,Z,atlas,s,!!m.gallery)))return false;
  m.travelPitch=m.pitch;m.travelBank=m.bank;
  const blend=1-Math.exp(-dt*1.77),calm=1-clamp(m.alert*3+abs(m.bend)*.64,0,1);
  m.restRoll=(m.restRoll||0)*(1-blend)+bank*calm*blend;
  m.restPitch=(m.restPitch||0)*(1-blend)+head*calm*blend;
  m.pitch=m.id==='dumbo'?.16*m.pitch+.07*sin(f):clamp(m.pitch+m.restPitch,-1.49,1.27);
  if(g.trim){
    // Integrate stroke frequency instead of changing the phase of a
    // running beat in response to every small speed or heading change.
    const work=clamp(m.pace/m.cruise,0,1);
    const sprint=clamp((m.pace-m.cruise)/(m.burst-m.cruise),0,1);
    const tempo=.58+.42*work+.45*sprint;
    m.beatSpeed??=tempo;
    m.beatSpeed+=(tempo-m.beatSpeed)*(1-Math.exp(-dt*4));
    m.beat=(m.beat??m.phase)+min(.12,dt)*m.beatSpeed;
  }
  m.bank+=m.restRoll;
  return true;
}
