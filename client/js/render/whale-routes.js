// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { stream, clamp, habitat } from './ocean-habitat.js';
import { marineCourse } from './marine-course.js';

const { sin, cos, PI, atan2 }=Math;
const tau=2*PI;
export const LANE=128;
export const PODS={
  bluewhale:{name:'Blue whale',length:39,radius:47,speed:3.6,period:69,dive:27,count:1},
  humpback:{name:'Humpback whale',length:23,radius:41,speed:3,period:48,dive:17,count:1},
  orca:{name:'Orca',length:8.8,radius:37,speed:5,period:25,dive:12,count:3},
  bottlenose:{name:'Bottlenose dolphin',length:3.7,radius:28,speed:4,period:10,dive:4,count:4},
  spinner:{name:'Spinner dolphin',length:2.35,radius:34,speed:5.3,period:8,dive:5,count:6}
};

// Broad, connected ribbons of plankton and shear, shared by shoals and predators.
export function foodWeb(x,z,seed){
  const phase=(seed&255)*.025;
  const shear=sin(.021*x+.009*z+phase+1.3*sin(z*.026));
  const bloom=.5+.28*cos(.018*z-.016*x+phase)+.22*sin(.033*x+shear*2);
  return {shear,bloom};
}

export function lane(g,sea,seed,i,j){
  const x=i*LANE,z=j*LANE,depth=sea-g.height(x,z);
  if(depth<6 || g.water(x,z)?.kind!=='sea')return null;
  const r=stream(Math.imul(i,73856093)^Math.imul(j,19349663)^seed);
  const {shear,bloom}=foodWeb(x,z,seed);
  const zone=habitat(x,z,depth);
  let floor=depth;
  for(let k=0;k<16;k++){
    const a=k*tau/16, reach=depth<18?38:54;
    const X=x+reach*sin(a),Z=z+reach*cos(a);
    floor=Math.min(floor,sea-g.height(X,Z));
    if(floor<3 || g.water(X,Z)?.kind!=='sea')return null;
  }
  // Weighted lottery rather than one species per depth. Mountain tops,
  // traffic-free shelf water and local food supplies constrain the route.
  const options=[
    ['bottlenose',depth<32?.55+bloom:depth<70?.08:0],
    ['spinner',depth<80?.21+Math.abs(shear)*.58:.03],
    ['orca',floor>17?.18+.72*Math.abs(shear):0],
    ['humpback',floor>26?.33+bloom+(zone==='Prism gorge'?.47:0):0],
    ['bluewhale',floor>44?.43+bloom*1.7:0],
    [null,depth<45?.18:1.5]
  ];
  let ticket=r()*options.reduce((s,[,w])=>s+w,0);
  const kind=options.find(([,w])=>(ticket-=w)<0)?.[0];
  if(!kind)return null;
  const info=PODS[kind];
  return {x,z,sea,kind,bloom,phase:r()*tau,start:r()*info.period,angle:shear+.4*r(),
    sign:r()<.5?1:-1,limit:Math.min(info.dive,floor*.42),ratio:.78+.21*r()};
}

function ease(a,b,x){
  const f=clamp((x-a)/(b-a),0,1);
  return f*f*(3-2*f);
}

// All observers see the same strike, even if they arrive halfway through.
// Food-rich lanes feed more often; on lean routes, skip at most one dive.
export function feeding(s,t){
  if(s.kind!=='bluewhale' && s.kind!=='humpback')return null;
  const {period}=PODS[s.kind],cycle=Math.floor((t+s.start)/period);
  const seed=Math.imul(s.x,73856093)^Math.imul(s.z,19349663)^Math.imul(cycle,83492791)^Math.floor(s.phase*1e6);
  const r=stream(seed);
  if(r()>(s.bloom??.5) && (cycle&1))return null;
  const center=(cycle+.5)*period-s.start+(r()-.5)*1.4;
  const sec=t-center;
  const surge=ease(-4.8,-.16,sec)-ease(.21,6.9,sec);
  const bank=(s.kind==='humpback'?1.12:.56)*(r()<.5?-1:1)*(.72+.36*r());
  return {seed,center,sec,bank,surge};
}

export function podPose(s,n,t,atlas=s.atlas){
  const p=orbit(s,n,t);
  // Larger bodies need a longer glide into a climb; dolphins get closer
  // knots so a narrow outcrop cannot fall between two fast passes.
  const step=clamp(.27+.034*p.length,.36,1.35);
  return marineCourse(s,n,p,t,atlas,p.length,step,time=>orbit(s,n,time));
}

function orbit(s,n,t){
  const {kind,sign}=s,info=PODS[kind],{period,speed,radius}=info;
  const orca=kind==='orca', large=info.length>12, dolphin=!large&&!orca;
  const rank=Math.ceil(n/2), flank=n%2?1:-1;
  const offset=rank*(orca?7.9:3.43);
  const length=info.length*(n===0?1:n===2?.67:.78+.09*sin(34*n));
  const clock=t+s.start-offset/speed-.33*n;
  const feed=large?feeding(s,t):null;
  const advance=t+2.95*(feed?.surge??0);
  const a=s.phase+sign*(advance*speed-offset)/radius, R=radius+flank*rank*(orca?5.1:2.12);
  const ca=cos(s.angle),sa=sin(s.angle),u=R*cos(a),v=R*s.ratio*sin(a);
  const x=s.x+ca*u+sa*v,z=s.z-sa*u+ca*v;
  const yaw=s.angle+atan2(-sign*sin(a),sign*s.ratio*cos(a));
  const age=clock-period*Math.floor(clock/period+.5);
  const jump=kind==='spinner'?1.85:.81;
  const peak=large?length*.031:orca?.45:-jump;
  function depth(sec){
    if(dolphin){
      const kick=Math.max(0,cos(sec*tau/period));
      return s.limit*(.86+.14*cos(sec*tau/period))-(s.limit-peak)*kick**3.2;
    }
    const f=clamp((Math.abs(sec)/period-.055)*2.46,0,1);
    return peak+(s.limit-peak)*f*f*(3-2*f);
  }
  // Take a chord, not the instantaneous derivative at the blowhole.
  // A long whale eases through the top of a dive; a dolphin still arcs.
  const tangent=Math.hypot(sin(a),s.ratio*cos(a));
  const pace=speed*R/radius*tangent;
  const span=clamp(.17*length/pace,.24,2.1);
  const climb=(depth(age+span)-depth(age-span))/(2*span);
  let d=depth(age), pitch=atan2(climb,pace);
  // Curvature of the ellipse. Bank towards the centre of the turn;
  // leave room for the deeper, separately timed feeding roll.
  const curve=sign*s.ratio/(R*tangent**3);
  const bend=clamp(curve*length*.43,-.48,.48);
  let roll=atan2(curve*pace*pace,large?5:4)+.034*sin(a*3+.44*n);
  if(kind==='spinner')roll+=tau*ease(-.67,.67,age);
  let mode=Math.abs(age)<period*.065?'Idle':!large && d>s.limit*.87?'Forage':'Travel';
  let action=d<0?'Leaping':mode==='Idle'?'Breathing':mode==='Forage'?'Feeding':pitch<0?'Rising':'Diving';
  // The outside flank swims farther; give the smaller animals quicker
  // strokes. Modulate cadence through propulsion, coast and re-entry.
  const drive=sin(.72*clock+.83*n);
  let rate=.96+.42*(pace/speed-1)+.16*(1-length/info.length)+.12*drive
    +.23*Math.abs(Math.sin(pitch));
  if(dolphin)rate+=.18*ease(-1.8,-.84,age)*(1-ease(-.84,-.18,age))-.32*(1-ease(-.3,.6,d));
  let feedTime;
  if(feed){
    const {sec,bank}=feed;
    roll+=bank*(ease(-3.5,-.5,sec)-ease(.36,4.5,sec));
    d-=1.7*(ease(-2.4,1.2,sec)-ease(1.25,6.8,sec));
    pitch-=.13*(ease(-3.1,-.67,sec)-ease(.25,2.65,sec));
    rate*=1+.68*ease(-5,-3,sec)*(1-ease(-2,0,sec))-.43*ease(0,2,sec)*(1-ease(5,8,sec));
    if(sec>-4.8 && sec<6.4)action=sec<-1.6?'Lunging':sec<1.92?'Engulfing krill':'Filtering';
    if(sec>=-2.5 && sec<5.5){mode='Forage';feedTime=sec+2.5;}
  }
  return {x,y:s.sea-d,z,yaw,pitch,roll,bend,length,kind,age,mode,action,feedTime,rate,feed};
}
