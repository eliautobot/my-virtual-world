// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { riverDomain,riverSpeed,riverFootprint,riverVelocityFactor,riverVelocityGradient,riverTransport,riverTransportBlend } from '../client/js/render/water-flow.js';
import { RiverFlowIndex } from '../client/js/render/river-flow-query.js';
import { riverDisplacement,riverWaveHeight,RIVER_WAVE_BANDS } from '../client/js/render/river-waves.js';
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,a+" != "+b);
const height=(cross,travel,time,H=.065,width=8,px=1.2)=>riverWaveHeight(...riverDomain(cross,travel,time),H,px,time,width);
function route(points){const index=new RiverFlowIndex();let s=0,travel=0;for(let i=0;i<points.length;i++){const p=points[i],prev=points[Math.max(0,i-1)],ds=Math.hypot(p.x-prev.x,p.z-prev.z);s+=ds;travel+=ds/riverSpeed((p.slope+prev.slope)*1.5);Object.assign(p,{s,travel,w:8,y:10});if(i)index.add(prev,p);}return index;}
function at(points,travel){const i=points.findIndex(p=>p.travel>=travel),b=points[Math.max(1,i)],a=points[Math.max(1,i)-1],t=(travel-a.travel)/(b.travel-a.travel);return{x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};}

test('bank drag is symmetric, smooth, monotone and bounded; not rigid whole-river translation',()=>{
 for(const w of [2,8,30]){near(riverVelocityFactor(0,w),1);near(riverVelocityFactor(w/2,w),.18);let last=1;
  for(let i=0;i<=100;i++){const x=w*i/200,v=riverVelocityFactor(x,w);near(v,riverVelocityFactor(-x,w));assert.ok(v<=last+1e-10&&v>=.18-1e-10);last=v;
   near(riverVelocityGradient(x,w),(riverVelocityFactor(x+1e-6,w)-riverVelocityFactor(x-1e-6,w))/2e-6,1e-5);
  }
 }
});
test('surface evolves even while following a water parcel, instead of sliding a frozen field',()=>{
 for(const t of [0,5.3,11.3,50,700]){let energy=0,change=0;for(let s=10;s<80;s+=.7){const a=height(0,s,t),b=height(0,s+1,t+1);energy+=a*a;change+=(a-b)**2;}
  assert.ok(Math.sqrt(change/100)>.001,'material-frame deformation must be measurable');assert.ok(change/Math.max(energy,1e-12)>.005);
 }
});
test('evolving geometric waves retain downstream motion, not ocean wind-driven reversal',()=>{
 for(const t of [2.3,5.3,11.3,70.3])for(const rough of [0,.2,1]){
  let best={error:Infinity};const px=riverFootprint(rough);
  for(let shift=-1.2;shift<=1.201;shift+=.025){let aa=0,bb=0,ab=0;for(let s=20;s<100;s+=.7){const a=height(0,s,t,.065,8,px),b=height(0,s+shift,t+.7,.065,8,px);aa+=a*a;bb+=b*b;ab+=a*b;}const error=1-ab/Math.sqrt(aa*bb);if(error<best.error)best={shift,error};}
  assert.ok(best.shift>0&&best.shift<=1.2,JSON.stringify({t,rough,...best}));
 }
});
test('travel coordinates and current remain continuous through bends and grade changes',()=>{
 const points=Array.from({length:31},(_,i)=>{const a=i*.1-1.5;return{x:40*Math.cos(a),z:40*Math.sin(a),slope:i<10?0:i<20?.05:.22};}),index=route(points);
 for(const time of [0,17.3,700])for(let travel=5;travel<points.at(-1).travel-3;travel+=.63){const p=at(points,travel),q=at(points,travel+.8),a=index.sample(p.x,p.z,time),b=index.sample(q.x,q.z,time+.8);near(a.x,b.x);near(a.z,b.z);const ahead=at(points,travel+.01);assert.ok(a.current.x*(ahead.x-p.x)+a.current.z*(ahead.z-p.z)>0);}
});
test('craft current agrees with centre travel derivative and the slower banks at every heading',()=>{
 for(const angle of [0,.4,1.6,2.7,4.5]){const dx=Math.cos(angle),dz=Math.sin(angle),a={x:0,z:0,slope:0,w:8,y:5,s:0,travel:0},b={...a,x:dx*20,z:dz*20,slope:.2,s:20,travel:20/1.55},index=new RiverFlowIndex();index.add(a,b);
  for(const cross of [0,1,2,3.8,-3.8]){const q=index.sample(dx*10-dz*cross,dz*10+dx*cross,1);near(Math.hypot(q.current.x,q.current.z),1.55*riverVelocityFactor(cross,8));near(q.width,8);}
 }
});
test('flow-map ages are bounded and each transported signal travels at its local current',()=>{
 for(const t of [1,3,7,3001,100001])for(const x of [0,1,3.8])for(const phase of [0,4]){const v=riverVelocityFactor(x,8),a=riverTransport(x,20,t,8,phase),b=riverTransport(x,20+v*.001,t+.001,8,phase);near(a[1],b[1],1e-8);assert.ok(Math.abs(a[1]-riverDomain(x,20,t)[1])<=12);}
});
test('paired flow transport and regenerating waves have no reset pop or derivative jump',()=>{
 const dye=(x,z,t)=>{const A=riverTransport(x,z,t,8),B=riverTransport(x,z,t,8,4),w=riverTransportBlend(t);return w*Math.sin(A[1])+(1-w)*Math.sin(B[1]);};
 for(let t=0;t<=48;t+=.5)for(const x of [0,2,3.8]){
  for(const f of [time=>dye(x,20,time),time=>height(x,20,time)]){const eps=1e-5,a=f(t-eps),b=f(t),c=f(t+eps);assert.ok(Math.abs(a-c)<.0001);assert.ok(Math.abs((c-b)-(b-a))/eps<.002);}
 }
});
test('height inversion, shear and long-running waves remain finite and bounded',()=>{
 for(const H of [.045,.065,.15])for(const time of [0,4,11.99,100,10000])for(const width of [3,8,30])for(const px of [0,.2,1.2,4])for(const x of [0,.3,width*.4]){
  const d=riverDisplacement(x,x*7,H,px,time,width);near(riverWaveHeight(x+d.x,x*7+d.z,H,px,time,width),d.y,.002);assert.ok(Math.abs(d.y)<H*3.2);assert.ok(Number.isFinite(d.x+d.y+d.z));
 }
 near(riverWaveHeight(3,7,.15,100,5,8),0);
});
test('denser geometry retains centimetre-scale waves rather than filtering the surface almost flat',()=>{
 for(const rough of [0,.2,.6,1]){const px=riverFootprint(rough);let peak=0;for(let t=0;t<30;t+=.23)peak=Math.max(peak,Math.abs(height(0,20,t,.065,8,px)));assert.ok(peak>.02,'resolved physical displacement: '+peak);}
});
test('obstacle head stays local and join gain is shared with CPU contact',()=>{
 const index=new RiverFlowIndex(),a={x:0,z:0,w:8,y:5,s:0,travel:0,slope:.1,join:1},b={...a,z:100,s:100,travel:100/1.55,join:0};index.add(a,b,[{s:50,cross:0,r:1,speed:1.55}]);
 for(const x of [-2,-.5,0,.5,2])for(const z of [48,50,52]){const q=index.sample(x,z,3);assert.ok(Number.isFinite(riverWaveHeight(q.x,q.z,.065,1.2,3,q.width)+q.head));assert.ok(Math.abs(q.head)<=.16);near(q.join,1-z/100);}
 assert.ok(index.sample(0,49,0).head>0);assert.ok(index.sample(1,50,0).head<0);
});
