// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Patrols are tied to world cells, not the camera. A dive through the same
// district finds the same den; moving fast scares the small fish away.
import { stream, clamp, habitat, worldPoint, vault } from './ocean-habitat.js';
import { swim3D,seaLimits } from './fish-school.js';
import { marineCourse } from './marine-course.js';
import { foodWeb } from './whale-routes.js';
const {cos,sin,PI,hypot}=Math;
const reef=['yellowtail','triggerfish','hogfish','redgrouper','mutton','grunt','pompano'];
export const GIANTS={
  octopus:{name:'Veil octopus',span:15},squid:{name:'Crown squid',span:24},crab:{name:'Furnace crab',span:12}
};

export const PELAGIC=[...reef,'blacktip','bluemarlin','yellowfin','hammerhead','bullshark','ghostmarlin','abyssalsquid','squidreef'];

export function migrants(s){
  const r=stream(s.id^84772), list=[];
  function add(id,length,speed,depth,net=false,personal=0){
    list.push({id,length,speed,depth,net,phase:r()*PI*2,personal,alert:0,until:0,clock:0});
  }
  const {shear,bloom}=foodWeb(s.x,s.z,s.seed??0);
  const zone=habitat(s.x,s.z,s.depth),kelp=zone==='Titan kelp',hot=zone==='Caldera fields';
  const cover=!!(s.cave || s.ledge || s.chamber || kelp), slope=s.slope||0;
  const current=Math.abs(shear),food=bloom*.62+current*.38;
  // One nursery or hunting territory can span many scatter patches.
  // Sample a whole water column; avoid parallel schools on fixed planes.
  const shelf=s.depth<19+18*r(), resource=food+.16*cover;
  const band=(lo,hi)=>Math.min(s.depth-1.9,lo+r()*Math.max(0,hi-lo));
  if(shelf && r()<.27+.89*resource){
    const id=cover?reef[1+Math.floor(4*r())]:reef[Math.floor(r()*reef.length)];
    const center=band(1.35,Math.min(12,s.depth*.68));
    for(let j=0;j<2+Math.floor(3*food);j++)add(id,.37+.42*r(),.22+r()*.12,center+.41*r(),true);
    if(resource>.48 && s.depth>4){
      const grazer=cover?'grunt':'pompano';
      if(id!==grazer)add(grazer,.48,.17,Math.max(1.7,s.depth-1.53),true);
    }
    if(s.depth>6 && r()<.12+.27*current)add('blacktip',2.42,.31,band(2,7));
  }else if(s.depth>16){
    if(r()<.13+.48*food)add(current>.6?'bluemarlin':'yellowfin',3.1+r()*2,.33,band(3,Math.min(39,s.depth*.73)));
    if(s.depth>24 && r()<.06+.27*current+.11*Math.min(1,slope))
      add(slope>.19 || shear>0?'hammerhead':'bullshark',4.8+r()*2.6,.22,band(9,Math.min(53,s.depth*.82)),false,12);
    if(s.depth>43 && !hot && r()<.13+.39*bloom)add('ghostmarlin',5.5+r()*1.9,.28,band(27,Math.min(117,s.depth*.87)));
    if(s.depth>58 && r()<.1+.27*cover+.24*food)
      add('abyssalsquid',6.9+r()*3,.14,band(36,s.depth-6));
    if(!s.chamber && s.depth<113 && r()<.12+.39*resource)
      for(let i=0;i<3;i++)add(kelp || s.depth<33?'yellowtail':'squidreef',.62+r()*.47,.25,s.depth-2-r()*6,true);
  }
  // Midwater forage patches follow productive currents, not the floor.
  // The group has a shared heading and staggered offsets, not independent circles.
  if(!shelf && s.depth>24 && food>.37 && r()<.58){
    const mid=band(5,Math.min(42,s.depth*.66)),drift=r()*2*PI;
    const species=mid>25?'squidreef':'yellowtail';
    for(let i=0;i<5;i++){
      add(species,.41+r()*.29,.218,mid+.72*r(),true);
      Object.assign(list.at(-1),{drift,flank:(i%2?1:-1)*(.45+.17*i),lag:i*.18});
    }
  }
  return list;
}

export function patrol(m,s,t,dt,diver,atlas,school) {
  if(t<m.until)return false;
  const a=t*m.speed+m.phase;
  // Stagger a climb-dive and a coasting interval within each patrol.
  const angle=a+.29*sin(2.1*a+m.phase),wide=m.net?4.9:13.3;
  const g={
    x:s.x+wide*cos(angle),z:s.z+wide*.78*sin(angle),
    y:s.sea-m.depth+Math.min(m.net?1.12:4.7,m.depth*.34)*sin(a*1.76),
    yaw:Math.atan2(-sin(angle),.78*cos(angle)),
    action:m.net?'Schooling':'Cruising'
  };
  if(m.drift!=null){
    const heading=t*.218+m.drift-m.lag;
    g.x=s.x+(6+m.flank)*cos(heading)+.31*sin(a);
    g.z=s.z+(4+m.flank)*sin(heading);
    g.y=s.sea-m.depth+1.58*cos(heading*1.41)+.45*sin(a*3.6);
    g.yaw=Math.atan2(-6*sin(heading),4*cos(heading));
  }
  const d=diver?hypot((m.x??g.x)-diver.x,(m.y??g.y)-diver.y,(m.z??g.z)-diver.z):Infinity;
  if(m.personal && d<m.personal && diver){
    const bearing=Math.atan2((m.x??g.x)-diver.x,(m.z??g.z)-diver.z)+1.31;
    g.x=diver.x+6.4*sin(bearing);g.z=diver.z+6.4*cos(bearing);
    g.y=diver.y-1.4+1.24*sin(angle*3);g.action='Circling';g.shy=m.length*.65;
  }else if(m.net && s.depth-m.depth<3.4 && cos(1.34*a)>.36){
    g.y=atlas.ground.height(g.x,g.z)+m.length*.51;
    g.graze=true;g.action='Foraging';
  }
  return swim3D(m,g,t,dt,diver,school,(fish,x,z)=>seaLimits(fish,x,z,atlas,s));
}

// Not every cave has the same residents. Hot fissures support crabs,
// cooler drop-offs attract squid. Keep this stable across return dives.
export function occupied(s,kind) {
  const hot=habitat(s.x,s.z,s.depth)==='Caldera fields';
  if(kind==='crab')return hot;
  if(kind==='squid')return s.sea-s.base>=48 && (hot?s.id%3===0:s.id%4!==2);
  if(hot || s.depth>239)return false;
  const {bloom}=foodWeb(s.x,s.z,s.id);
  return s.width>7.5 && bloom>.21 && (s.id%5!==4 || bloom>.73);
}

export const DEEP_HUNTERS={
  moray:{name:'Honeycomb moray',length:16},angler:{name:'Lantern maw anglerfish',length:6.1}
};

export function hunterSite(s){
  if(!s.buried)return null;
  const {shear,bloom}=foodWeb(s.x,s.z,s.id);
  const hot=habitat(s.x,s.z,s.depth)==='Caldera fields';
  // A dark, wide nursery with drifting prey favours an ambush hunter;
  // tighter or faster passages favour the long resident eel.
  if(hot || bloom<.19)return null;
  if(s.depth>252)return bloom>.39 && s.width>6.73?'angler':null;
  return s.width+.94*bloom-.48*Math.abs(shear)+.31>7.66?'angler':'moray';
}

export function stalk(s,kind,t,atlas){
  const p=ambush(s,kind,t);
  return marineCourse(s,kind,p,t,atlas,p.length,.46,time=>ambush(s,kind,time),true);
}

function ambush(s,kind,t){
  const eel=kind==='moray', clock=t+s.id%104;
  const wave=clock*(eel?.184:.49), side=s.id&1?1:-1;
  // The moray lunges on its outward pass, then backs into cover.
  const age=Math.atan2(sin(wave),cos(wave))/(eel?.184:.49);
  const reach=eel?2.26:1.63, width=eel?.66:.54;
  const strike=Math.exp(-((age/width)**2));
  const u=((eel?sin(wave)*s.length*.37:2.6*sin(wave*.32))+reach*strike)*side;
  const v=(eel?.87:1.23)*sin(.62*wave);
  const drift=eel?cos(wave)*s.length*.37*.184:2.6*.32*.49*cos(wave*.32);
  const pace=Math.abs(drift-2*age*reach*strike/(width*width));
  const rib=vault(s,u), pos=worldPoint(s,u,v);
  const sway=sin(wave*.79);
  const yaw=s.angle+(side<0?PI:0)+(eel?.14:.24)*sway;
  // Follow a whole-body chord rather than pivoting on each floor rib.
  const length=DEEP_HUNTERS[kind].length, span=length*.39;
  const head=vault(s,u+span*side),tail=vault(s,u-span*side);
  const y=.6*rib.height+.2*(head.height+tail.height)-(eel?7.22:7.13)+.34*sin(wave*1.17);
  const pitch=-.74*Math.atan((head.height-tail.height)/(2*span))+.02*sin(2*wave);
  const bend=(eel?.32:.12)*sway*(1-.56*strike);
  const mode=eel?(cos(wave)>.3?'Travel':'Idle'):(strike>.14?'Travel':'Forage');
  return {...pos,y,yaw,pitch,roll:-.083*cos(wave*.79),kind,mode,length,bend,
    rate:.68+.64*Math.tanh(pace*.87)+.41*strike, age, strike, pulse:.55+.45*cos(wave*3),
    action:strike>.14?'Striking':eel?(mode==='Travel'?'Emerging':'Watching'):'Luring'};
}

// Inhabit the chamber, the layer above its crest, and its hot seaward sill.
// Nominal dimensions are scaled once; a close pass doesn't shrink the animal.
export function den(s,kind,t,atlas) {
  const p=routine(s,kind,t);
  const step=kind==='squid'?.8:kind==='crab'?1.1:.72;
  return marineCourse(s,kind,p,t,atlas,GIANTS[kind].span,step,time=>routine(s,kind,time),kind==='octopus');
}

function routine(s,kind,t){
  // A pulse every few seconds accelerates the squid mantle first. The
  // derivative of the route determines the heading, not the arms' axis.
  const time=t+(s.id%81)*.37;
  const a=time*.134+s.angle;
  if(kind==='squid'){
    const surge=time*.345+s.angle;
    const pulse=time*1.96+.43*s.angle;
    const angle=a+.306*sin(surge)+.017*sin(pulse)*(.56+.44*cos(surge));
    const drive=.5+.5*cos(surge);
    const p=worldPoint(s,22*sin(angle),15*cos(angle));
    const travel=drive>.42,scan=!travel && sin(time*.18)>.12;
    const tangent=hypot(22*cos(angle),15*sin(angle));
    const turn=330/(tangent*tangent);
    return {...p,kind,pulse,drive,y:s.base+35.8+1.7*sin(angle*2),
      yaw:s.angle+Math.atan2(-15*sin(angle),22*cos(angle)),
      pitch:-Math.atan(3.4*cos(angle*2)/tangent),roll:turn*(.045+.15*drive),
      mode:travel?'Travel':scan?'Forage':'Idle',rate:.61+drive*(.41+.019*tangent),
      action:travel?'Jetting':scan?'Reaching':'Drifting'};
  }
  if(kind==='octopus'){
    // Return arms-first close to the bed; accelerate mantle-first on
    // the outward pass. The same impulse closes the web and expels water.
    const pulse=time*1.84+s.angle;
    const glide=a*.63,thrust=clamp((cos(glide)+.09)*1.08,0,1);
    const crawl=glide+.018*thrust*(sin(pulse)+.125*sin(2*pulse));
    const pace=Math.abs(cos(crawl)),drive=thrust*thrust*(3-2*thrust);
    const advance=pace>.68,probe=!advance && cos(time*.5)>.03;
    const pos=worldPoint(s,sin(crawl)*s.length*.56,1.06*cos(a*.85));
    return {...pos,kind,pulse,drive,settle:s.mega?1-drive:0,
      y:s.base+4.05+1.11*sin(a)+.26*sin(2.9*a)+.12*drive*sin(pulse),
      yaw:s.angle+PI+(.28-.18*drive)*sin(a)+.1*cos(time*.41),
      pitch:.068*sin(a*2.7)-.065*drive,roll:.063*cos(a*1.73),
      mode:advance?'Travel':probe?'Forage':'Idle',rate:.64+pace*(.57+.15*cos(pulse)),
      action:drive>.62?'Jetting':advance?'Crawling':probe?'Exploring':'Watching'};
  }
  // At the outer ends of the sideways scuttle, pause to probe the rock.
  const pace=Math.abs(cos(a)),travel=pace>.63,feed=!travel && sin(time*.61)>-.41;
  const stride=a+.135*sin(2*a);
  return {...worldPoint(s,-s.length-7.6+1.2*cos(stride),5.1*sin(stride)),kind,
    yaw:s.angle+.26*sin(stride),pitch:0,mode:travel?'Travel':feed?'Forage':'Idle',
    rate:.49+.68*pace*(1+.21*cos(2*a)),action:travel?'Scuttling':feed?'Foraging':'Resting'};
}
