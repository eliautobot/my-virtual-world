// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Inland integration adapter. Mass/momentum belong to the well-balanced HLL
// core; foam/sediment are finite-volume tracers, not forces on the water.
import {ShallowWaterCore} from './shallow-water-core.js';
import {FLOW_DETAIL_PERIOD} from './river-surface-detail.js';
import {applyInlandJets} from './inland-jets.js';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export class RiverFluidSolver {
 constructor({n=48,cell=1,open=true,friction=1}={}){
  this.n=n;this.cell=cell;this.open=open;this.friction=friction;this.steps=0;this.remaining=0;
  this.core=new ShallowWaterCore({n,cell,maxSubsteps:1});this.core.solid.fill(1);
  for(const k of ['depth','level','drag','reservoir','porosity','domain','inU','inV','outletX','outletZ','contact','foam','sediment','curl','mapAX','mapAZ','mapBX','mapBZ','nextFoam','nextSediment','nextAX','nextAZ','nextBX','nextBZ','oldH'])this[k]=new Float64Array(n*n);
  // Synthetic solid proxies have no measured crown and are emergent.
  this.contactTop=new Float64Array(n*n).fill(Infinity);
  this.h=this.core.h;this.u=this.core.u;this.v=this.core.v;
  if(open)for(const side of ['west','east','south','north'])this.core.setBoundary(side,i=>this.seaPorts?.[i]?.[side]??(this.domain[i]?{type:'reservoir',eta:this.level[i],u:this.inU[i],v:this.inV[i]}:'wall'));
  // Missing ribbon beyond an actual drop is an EXTERIOR face, not pinned water.
  // Rock/terrain cells inside the domain remain impermeable or wettable beds.
  this.core.internalBoundary=(i,blocked,axis,side)=>{
   if(!this.open||this.domain[blocked])return 'wall';
   const sea=this.seaPorts?.[i]?.[side];
   if(sea)return sea;
   const outward=(axis===0?this.outletX[i]:this.outletZ[i])*(side==='east'||side==='north'?1:-1);
   return this.reservoir[i]&&outward>0?{type:'reservoir',h:0,u:0,v:0}:'wall';
  };
 }
 get time(){return this.core.time;}set time(t){this.core.time=t;}
 set(i,{depth=0,level=0,bed=level-Math.max(0,depth),u=0,v=0,drag=.04,sediment=.04,reservoir=false,open=1,solid=depth<=0,domain=true,outletX=u,outletZ=v}={}){
  this.domain[i]=domain?1:0;this.reservoir[i]=reservoir?1:0;this.level[i]=level;this.drag[i]=drag;this.porosity[i]=solid?0:clamp(open,0,1);
  // Unresolved partial stone occupancy becomes an equivalent-volume bed rise.
  // h itself is the area-averaged water volume per cell, never h*porosity again.
  const effectiveBed=bed+Math.max(0,level-bed)*(1-this.porosity[i]),h=solid?0:Math.max(0,level-effectiveBed);
  this.depth[i]=h;this.inU[i]=u;this.inV[i]=v;this.outletX[i]=outletX;this.outletZ[i]=outletZ;this.sediment[i]=sediment;
  this.core.set(i,{bed:effectiveBed,h,u,v,solid,manning:drag*Math.sqrt(this.friction)});
  this.mapBX[i]=-u*FLOW_DETAIL_PERIOD*.5;this.mapBZ[i]=-v*FLOW_DETAIL_PERIOD*.5;
 }
 restore(i,{height=0,u=0,v=0,foam=0,sediment=.04}){
  this.core.set(i,{h:Math.max(0,this.level[i]+height-this.core.bed[i]),u,v});this.foam[i]=foam;this.sediment[i]=sediment;
 }
 sample(a,x,y,home=-1){
  const n=this.n;x=clamp(x,0,n-1);y=clamp(y,0,n-1);const X=Math.floor(x),Y=Math.floor(y),u=x-X,v=y-Y;let sum=0,weight=0;
  for(let z=0;z<2;z++)for(let dx=0;dx<2;dx++){const i=Math.min(n-1,Y+z)*n+Math.min(n-1,X+dx),w=(dx?u:1-u)*(z?v:1-v);
   if(this.core.solid[i]||this.oldH[i]<=0||home>=0&&Math.abs(this.level[i]-this.level[home])>this.cell*1.2)continue;sum+=a[i]*w;weight+=w;
  }return weight>1e-12?sum/weight:home>=0?a[home]:0;
 }
 surface(i){return this.core.surface(i);}
 connected(i,j){return !this.core.solid[i]&&!this.core.solid[j];}
 impulse(x,z,radius,velocity){
  if(!Number.isFinite(x+z+radius+velocity)||radius<=0||!velocity||x<0||z<0||x>=this.n*this.cell||z>=this.n*this.cell)return false;
  const r=Math.max(this.cell,Math.min(6,radius)),n=this.n;let changed=false;
  for(let y=Math.max(0,Math.floor((z-r*3)/this.cell));y<Math.min(n,Math.ceil((z+r*3)/this.cell));y++)for(let X=Math.max(0,Math.floor((x-r*3)/this.cell));X<Math.min(n,Math.ceil((x+r*3)/this.cell));X++){
   const i=y*n+X;if(this.h[i]<=.001||this.core.solid[i])continue;const dx=((X+.5)*this.cell-x)/r,dz=((y+.5)*this.cell-z)/r,a=velocity*Math.exp(-dx*dx-dz*dz);
   this.core.hu[i]+=this.h[i]*a*dx;this.core.hv[i]+=this.h[i]*a*dz;changed=true;
  }this.core.sync();return changed;
 }
 step(dt,{rain=0,stressX=0,stressY=0,maxSubsteps=8}={}){
  if(!Number.isFinite(dt)||dt<0)throw new RangeError('inland timestep must be finite and nonnegative');
  let elapsed=0;this.steps=0;
  while(elapsed<dt&&this.steps<maxSubsteps){
   this.oldH.set(this.h);const before=this.time,used=this.core.step(dt-elapsed,{maxSubsteps:1,stressX,stressY});
   this.transport(used,before,rain);if(this.jets?.length)applyInlandJets(this,this.jets,used);elapsed+=used;this.steps++;if(used<=0)break;
  }
  this.remaining=dt-elapsed;return elapsed;
 }
 transport(dt,before,rain){
  const n=this.n,dx=this.cell,{h,u,v,foam,sediment,core}=this,nextTime=this.time,P=FLOW_DETAIL_PERIOD,ageA=nextTime%P,ageB=(nextTime+P*.5)%P;
  const resetA=Math.floor(nextTime/P)!==Math.floor(before/P),resetB=Math.floor((nextTime+P*.5)/P)!==Math.floor((before+P*.5)/P);
  const concentration=(a,i,j,flux)=>a[flux>=0?i:j]??0;
  const transfer=(a,x,y,i)=>{
   const east=core.fluxX[y*(n+1)+x+1],west=core.fluxX[y*(n+1)+x],north=core.fluxY[(y+1)*n+x],south=core.fluxY[y*n+x];
   return(east*concentration(a,i,x<n-1?i+1:i,east)-west*concentration(a,x?i-1:i,i,west)+north*concentration(a,i,y<n-1?i+n:i,north)-south*concentration(a,y?i-n:i,i,south))/dx;
  };
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=y*n+x;if(core.solid[i]||h[i]<=0){this.nextFoam[i]=this.nextSediment[i]=this.nextAX[i]=this.nextAZ[i]=this.nextBX[i]=this.nextBZ[i]=this.curl[i]=0;continue;}
   const west=x?i-1:i,east=x<n-1?i+1:i,south=y?i-n:i,north=y<n-1?i+n:i;
   const vx=u[i],vz=v[i],speed=Math.hypot(vx,vz),ax=x-vx*dt/dx,ay=y-vz*dt/dx;
   this.nextAX[i]=resetA?-vx*ageA:this.sample(this.mapAX,ax,ay,i)-vx*dt;
   this.nextAZ[i]=resetA?-vz*ageA:this.sample(this.mapAZ,ax,ay,i)-vz*dt;
   this.nextBX[i]=resetB?-vx*ageB:this.sample(this.mapBX,ax,ay,i)-vx*dt;
   this.nextBZ[i]=resetB?-vz*ageB:this.sample(this.mapBZ,ax,ay,i)-vz*dt;
   // Free-slip wall ghosts reflect normal velocity, preserve tangential flow.
   const W=x?core.solid[west]||core.barrierX[y*(n+1)+x]:!this.open,E=x<n-1?core.solid[east]||core.barrierX[y*(n+1)+x+1]:!this.open,S=y?core.solid[south]||core.barrierY[y*n+x]:!this.open,N=y<n-1?core.solid[north]||core.barrierY[(y+1)*n+x]:!this.open;
   const div=((E?-vx:u[east])-(W?-vx:u[west])+(N?-vz:v[north])-(S?-vz:v[south]))/(2*dx),curl=((E?vz:v[east])-(W?vz:v[west])-(N?vx:u[north])+(S?vx:u[south]))/(2*dx);this.curl[i]=curl;
   const fr=speed/Math.sqrt(9.81*h[i]),convergence=Math.max(0,-div),production=Math.max(0,fr-.7)*convergence*.23+Math.max(0,fr-1.2)*Math.abs(curl)*.035;
   // Surface air entrainment where a fast current strikes exposed stone.
   // A submerged pebble, an arbitrary wall or a quiet lake is not a source.
   // Use the incoming face velocity and the fraction of obstructed flow;
   // this tracer travels with the same mass flux as the water.
   let impact=0;
   const contact=this.contact,alongX=vx>0?east:west,alongZ=vz>0?north:south;
   if(speed>.65&&contact[i]+contact[alongX]+contact[alongZ]>0){
    // A partial footprint intercepts a fraction of the discharge, not
    // that fraction of the speed squared. Only include near-surface
    // contacts reachable by the incident head, not deep bed roughness.
    const eta=core.surface(i),head=Math.min(.28,.04+speed*speed/19.62);
    const exposed=j=>contact[j]*clamp(1+(this.contactTop[j]-eta)/head,0,1);
    const incoming=Math.abs(vx)*exposed(alongX)+Math.abs(vz)*exposed(alongZ);
    const turnover=Math.min(speed,Math.max(incoming,speed*exposed(i)))/dx;
    const breaking=1-Math.exp(-.72*(speed*speed-.65*.65));
    impact=2.1*turnover*breaking*breaking*Math.min(1,h[i]/.1)*(1-foam[i]);
   }
   const F=Math.max(0,(this.oldH[i]*foam[i]-dt*transfer(foam,x,y,i))/h[i]);
   this.nextFoam[i]=clamp(F*Math.exp(-dt/3.5)+dt*Math.min(3,production+impact),0,1);
   const concentrationS=Math.max(0,(this.oldH[i]*sediment[i]-dt*transfer(sediment,x,y,i))/h[i]),stress=9.81*core.manning[i]**2*speed*speed/Math.cbrt(Math.max(.001,h[i]));
   this.nextSediment[i]=clamp(concentrationS*Math.exp(-dt*.006/Math.max(.05,h[i]))+dt*(Math.max(0,stress-.04)*.02/(h[i]+.1)+Math.max(0,rain)*.002),0,1);
  }
  for(const[a,b]of [['foam','nextFoam'],['sediment','nextSediment'],['mapAX','nextAX'],['mapAZ','nextAZ'],['mapBX','nextBX'],['mapBZ','nextBZ']]){const old=this[a];this[a]=this[b];this[b]=old;}
 }
}
