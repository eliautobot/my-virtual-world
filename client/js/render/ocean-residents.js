// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { clamp, stream, worldPoint } from './ocean-habitat.js';

import { heldPose } from '../player/tide-line.js';
import { battlePose, swim3D, seaLimits } from './fish-school.js';
import { foodWeb } from './whale-routes.js';

export const SPECIES = {
  blue:'Sapphire damsel', sun:'Sundrop butterfly', dart:'Jade sprat', scout:'Peach wrasse',
  hunter:'Copper jack', ray:'Starry eagle ray', jelly:'Moon lantern', crab:'Ember crab',
  squid:'Prism squid', streamer:'Ribbon giant'
};
const {sin,cos,PI,hypot} = Math;
const pulse = x => Math.max(0,cos(x))**6;

export function residents(s) {
  const r=stream(s.id^6529), school=['sun','blue','dart'][Math.floor(r()*3)];
  const {shear,bloom}=foodWeb(s.x,s.z,s.seed??0);
  const cover=s.cave || s.ledge || s.vent;
  const pod={site:s,phase:r()*PI*2, members:[], chase:!s.cave && s.depth>4 && r()<.09+.65*bloom};
  const lightLimit=19+18*r()+6*bloom;
  if(s.chamber || s.depth>lightLimit){
    pod.chase=false;
    if(!s.chamber && bloom>.44 && s.depth<39+r()*24){
      if(r()<bloom)add('jelly',2+Math.floor(5*r()),.83,2.26);
      if(Math.abs(shear)>.47)add('streamer',1,5.9,2.87);
    }
    return pod;
  }
  function add(name,n,size,freq) {
    for(let i=0;i<n;i++) pod.members.push({name,i,phase:r()*2*PI,offset:r()-.5,flank:r()-.5,
      scale:size*(.78+r()*.44),beat:freq*(.86+r()*.3),yaw:null,alert:0});
  }
  add(school,4+Math.floor(8*r()+9*bloom),school==='dart'?.31:.39,9);
  if (pod.chase) add('hunter',1,1.18,4.8);
  if (cover || r()<.33) add('crab',2,.52,6);
  if (s.cave || r()<.54) add('scout',2,.53,7);
  if (s.cave || s.depth>6 && r()<.43) add('jelly',3+Math.floor(r()*4),.8,2.28);
  if (s.depth>4 && r()<.18+.42*Math.abs(shear)) add('ray',1,1.92,2.46);
  if (s.cave || s.depth>8 && r()<.49) add('squid',2,.84,4.24);
  if (!s.cave && s.depth>13 && r()<.29) add('streamer',1,5.9,2.87);
  return pod;
}

// Daily rhythm plus a shared, time-continuous hunt. The jack accelerates
// into the shoal; all the little fish break formation on that same beat.
export function schoolFrame(pod,t,day) {
  const a=.274*t+pod.phase, s=pod.site, rush=pod.chase?pulse(t*.42+pod.phase)*day:0;
  const radius=1.26+day*2.74;
  const x=s.x+radius*cos(a), z=s.z+.83*radius*sin(a*1.2);
  // In the open sea alternate resident shoals with plankton feeders in
  // the upper water column. Deep water is not just a distant populated floor.
  const pelagic=!s.cave && s.depth>12 && (s.id&1);
  const y=pelagic ? s.sea-3.2-day*3.57-1.86*sin(.74*a) :
    s.y+Math.min(s.depth*.47,.91+day*1.67+.46*sin(1.87*a));
  return {x,y,z,a,rush,day};
}

// The actual animal positions persist across frames; steering has a short
// memory, so a startled shoal gradually regroups rather than teleporting.
export function swimResident(m,pod,f,t,dt,diver,atlas,school) {
  if(t<m.until)return false;
  if(m.name==='crab'||m.name==='jelly'){
    if(!m.species){
      m.species=m.name==='crab'?'reef-crab':'jelly';
      m.span=m.scale;m.label=SPECIES[m.name];m.independent=m.round=true;
    }
    if(m.taken && !m.battle?.pose){m.taken=false;m.returned=t;m.yaw=null;}
    if(m.tide && !m.battle?.pose && !m.battle?.dead && heldPose(m,t,dt))return true;
  }
  if(m.battle?.pose || m.battle?.dead){
    if(!battlePose(m,t,dt,school))return false;
    if(!m.battle.dead)m.extra=(m.extra||0)+dt*(m.tempo-1)*m.beat;
    return true;
  }
  const s=pod.site, a=f.a+m.phase, b=m.phase, time=m.beat*t+b;
  let x=s.x,z=s.z,y=s.y,action, yaw, pitch=0, rate=1, height=0, shy=2.9;
  switch (m.name) {
    case 'hunter': {
      const d=4.8-4.29*f.rush;
      x=f.x+d*cos(a); z=f.z+d*sin(a); y=f.y+.59*sin(a*2);
      action=f.rush>.25?'Hunting':'Circling'; rate+=f.rush*1.96; shy=1.5;
      break;
    }
    case 'scout': {
      const k=2.04+cos(a*1.4);
      x+=k*cos(a); z+=k*sin(a); height=1.37-.82*pulse(a*2.4);
      action=height<.86?'Grazing':'Inspecting';
      if (diver && hypot(diver.x-x,diver.z-z,diver.y-s.y-height)<6.3 && diver.speed<.55) {
        x=diver.x+1.7*cos(a); z=diver.z+1.7*sin(a);
        y=diver.y+.36*cos(a*2); height=0; yaw=Math.atan2(diver.x-x,diver.z-z);
        action='Curious';
      }
      shy=1.1;
      break;
    }
    case 'ray': {
      const k=t*.198+b;
      x+=7*cos(k); z+=5.4*sin(k); height=1.76+1.03*cos(k*1.68)+.13*sin(time);
      yaw=Math.atan2(-7*sin(k),5.4*cos(k));
      action=height<.82?'Foraging':'Gliding'; shy=2.36;
      break;
    }
    case 'streamer': {
      const k=t*.155+b;
      x+=10*sin(k); z+=8*sin(k*2); y=s.sea-(.31+.14*f.day+.13*sin(.095*t+b))*Math.min(s.depth,28);
      yaw=Math.atan2(10*cos(k),16*cos(k*2));
      action=f.day<.3?'Rising':'Cruising'; shy=3.2;
      break;
    }
    case 'jelly': {
      const k=.106*t+b;
      x+=3.75*cos(k)+2*m.offset; z+=3.75*sin(k)+2*m.flank;
      y=s.sea-Math.min(s.depth*.56,2.3+f.day*1.4+.64*sin(2*k)+.16*sin(time));
      action=f.day<.3?'Blooming':'Pulsing'; shy=0;
      break;
    }
    case 'crab': {
      const k=.156*t+b;
      x+=m.i?4.5:-4.5; x+=1.92*sin(k+sin(k)); z+=(s.cave?3.48:2)*cos(k);
      height=.018; yaw=k*.52; shy=1.56;
      action=cos(k)<-.61?'Picking':'Scuttling'; rate=action==='Picking'?.33:1;
      break;
    }
    case 'squid': {
      const k=.3*t+b, jet=pulse(k*2);
      x+=(3+jet)*cos(k); z+=4*sin(k);
      y+=Math.min(s.depth*.46,2.4+jet*1.73+.55*sin(k)); rate+=jet;
      action=jet>.18?'Jetting':'Hovering'; shy=3.13;
      break;
    }
    default: {
      const scatter=m.swam==null?1+1.27*f.rush:1;
      x=f.x+scatter*(3*m.offset+.41*sin(t*1.17+b));
      z=f.z+scatter*(3*m.flank+.37*cos(t*1.43+b));
      y=f.y+scatter*(.49*cos(b)+.14*sin(2*t+b));
      action=f.rush>.18?'Scattering':f.day<.32?'Sheltering':'Schooling'; rate+=2*f.rush;
    }
  }
  if (s.cave && m.name!=='ray' && m.name!=='jelly') {
    // Cave residents use the clear corridor; the other schools patrol outside.
    const p=worldPoint(s,clamp((z-s.z)*1.4,-6,6),(x-s.x)*.24);
    x=p.x; z=p.z;
    if (!height) y=s.base+1.3+sin(a*2.4)*.68;
  }
  if(m.name!=='crab' && m.name!=='jelly'){
    // The daily rhythm only brings predator and school within reach. Once
    // streamed, only a real nearby threat can break up a school.
    if(m.swam!=null && action==='Scattering')action=f.day<.32?'Sheltering':'Schooling';
    if(m.swam!=null && action==='Hunting')action='Circling';
    if(height)y=atlas.ground.height(x,z)+height;
    const graze=action==='Grazing'||action==='Foraging';
    const g={x,y,z,action,shy,graze,yaw:yaw??Math.atan2(-sin(f.a),cos(f.a))};
    const inside=s.cave && m.name!=='ray';
    if(!swim3D(m,g,t,dt,diver,school,(fish,X,Z)=>seaLimits(fish,X,Z,atlas,s,inside)))return false;
    // The fins and tail use different harmonics of this continuous beat.
    // Wrapping the offset at 2π snaps the slower appendages mid stroke.
    m.extra=(m.extra||0)+dt*(m.tempo-1)*m.beat;
    return true;
  }
  if (diver && shy) {
    const dx=(m.x??x)-diver.x, dz=(m.z??z)-diver.z;
    const dist=hypot(dx,dz,(m.y??(y+height))-diver.y);
    if(dist<shy){
      m.alert=1;
      const az=Math.atan2(dx,dz)+.51*sin(b);
      m.ex=sin(az); m.ez=cos(az);
    }
  }
  if(m.alert>.03) {
    const k=m.alert*(m.name==='crab'?1.68:3.46);
    x+=m.ex*k; z+=m.ez*k; action='Fleeing'; rate+=m.alert*2;
    m.alert*=Math.exp(-1.1*dt);
  }
  const ease=m.yaw==null?1:1-Math.exp(-dt*(m.alert>.25?5:2.8));
  const oldX=m.x??x, oldY=m.y??y, oldZ=m.z??z;
  x=oldX+(x-oldX)*ease; z=oldZ+(z-oldZ)*ease;
  // Cache a fish's footing for short steps, not the height at the centre of its patch.
  if(m.gx==null || (m.gx-x)**2+(m.gz-z)**2>(m.name==='crab'?.001:.09)) {
    m.gx=x; m.gz=z;
    m.floor=atlas.ground.height(x,z);
    m.wet=s.sea-m.floor>.84 && atlas.ground.water(x,z)?.kind==='sea';
    m.vault=atlas.section(x,z,.28);
  }
  if(!m.wet) { m.yaw=null; m.x=m.z=m.y=undefined; return false; }
  if(height)y=m.floor+height;
  const roof=m.vault;
  let min=m.floor+(m.name==='crab'?.01:.24), max=s.sea-(m.name==='streamer'?1.25:.7);
  if(roof){
    if(s.cave && m.name!=='ray' && m.name!=='jelly' && Number.isFinite(roof.ceiling)) max=Math.min(max,roof.ceiling-.37);
    else min=Math.max(min,roof.top+.39);
  }
  if(max<min) { m.x=x; m.z=z; return false; }
  y=clamp(m.name==='crab'?y:oldY+(y-oldY)*ease,min,max);
  const dx=x-oldX,dz=z-oldZ, speed=hypot(dx,dz);
  if (yaw==null) yaw=speed>.00001?Math.atan2(dx,dz):m.yaw??a;
  if (m.name!=='jelly' && m.name!=='crab') pitch=clamp(-Math.atan2(y-oldY,.007+speed),-.66,.66);
  const turn=yaw-(m.yaw??yaw);
  m.yaw=m.yaw==null?yaw:m.yaw+Math.atan2(sin(turn),cos(turn))*(1-Math.exp(-dt*6));
  m.pitch=(m.pitch||0)+(pitch-(m.pitch||0))*ease;
  // Integrate changes in tail rate rather than multiplying absolute time by a variable rate.
  m.extra=(m.extra||0)+dt*(rate-1)*m.beat;
  const bank=m.name==='crab'||m.name==='jelly'?0:clamp(-.5*Math.atan2(sin(turn),cos(turn)),-.48,.48);
  m.bank=(m.bank||0)+(bank-(m.bank||0))*ease;
  m.effort=clamp(m.alert+(rate-1)*.48,0,1);
  m.vx=dt?dx/dt:0;m.vy=dt?(y-oldY)/dt:0;m.vz=dt?dz/dt:0;
  m.swam=t;m.fade=clamp((t-(m.returned??-2))*1.6,0,1);
  school?.members.add(m);
  m.x=x; m.y=y; m.z=z; m.action=action;
  return true;
}
