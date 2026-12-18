// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One camera-local window for all rivers. Incremental terrain sampling, no world
// writes, no synchronous GPU readback, no per-river simulation/render passes.
import * as THREE from 'three';
import {reachDrag,contactSurface} from './river-hydraulics.js';
import {connectEstuary} from './river-estuary.js';
import {RiverFluidSolver} from './river-fluid-solver.js';
import {InlandDomain,normalCurrent,windStress} from './inland-domain.js';
import {FLOW_DETAIL_PERIOD} from './river-surface-detail.js';
import {SceneWaterObstacles} from './water-scene-obstacles.js';
import {buildInlandJets} from './inland-jets.js';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x);};
const texture=(data,n)=>{const t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat,THREE.FloatType);t.minFilter=t.magFilter=THREE.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;return t;};
const empty=texture(new Float32Array(4),1);
export const NO_RIVER_FLUID={uInlandResolution:{value:new THREE.Vector4(0,0,.5,.04)},uRiverFluid:{value:empty},uRiverFluidMeta:{value:empty},uRiverFlow:{value:empty},uRiverFlowTime:{value:0},uRiverFluidRect:{value:new THREE.Vector4(0,0,1,1)},uRiverFluidOn:{value:0}};
export const RIVER_FLUID_GLSL=/* glsl */`
uniform highp sampler2D uRiverFluid,uRiverFluidMeta,uRiverFlow;uniform float uRiverFlowTime;uniform vec4 uRiverFluidRect;uniform float uRiverFluidOn;
vec4 rfRead(highp sampler2D tex,vec2 p){
 float n=uRiverFluidRect.z/uRiverFluidRect.w;vec2 q=clamp((p-uRiverFluidRect.xy)/uRiverFluidRect.w-.5,vec2(0),vec2(n-1.)),i=floor(q),f=fract(q),uv=(i+.5)/n;
 return mix(mix(texture2D(tex,uv),texture2D(tex,uv+vec2(1./n,0)),f.x),mix(texture2D(tex,uv+vec2(0,1./n)),texture2D(tex,uv+vec2(1./n,1./n)),f.x),f.y);
}
float rfWeight(vec2 p,float level,vec4 meta){vec2 uv=(p-uRiverFluidRect.xy)/uRiverFluidRect.z;float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));return uRiverFluidOn*smoothstep(.03,.18,edge)*meta.a*(1.-smoothstep(.15,.6,abs(level-meta.g/max(meta.a,.000001))));}
vec2 rfSlope(vec2 p){float d=uRiverFluidRect.w;return vec2(rfRead(uRiverFluid,p+vec2(d,0)).r-rfRead(uRiverFluid,p-vec2(d,0)).r,rfRead(uRiverFluid,p+vec2(0,d)).r-rfRead(uRiverFluid,p-vec2(0,d)).r)/(2.*d);}
`;
export class RiverFluid {
 constructor(index,ground,obstacles=[],{n=48,cell=2}={}){
  this.index=index;this.ground=ground;this.domain=new InlandDomain(index,ground);this.obstacles=obstacles;this.n=n;this.cell=cell;this.size=n*cell;this.last=undefined;this.buildMs=0;this.stepMs=0;
  this.data=new Float32Array(n*n*4);this.meta=new Float32Array(n*n*4);this.tex=texture(this.data,n);this.metaTex=texture(this.meta,n);this.transport=new Float32Array(n*n*4);this.flowTex=texture(this.transport,n);
  this.uniforms={uInlandResolution:{value:new THREE.Vector4(0,0,cell<=1 ? .18 : .25,cell<=1 ? .035 : .05)},uRiverFluid:{value:this.tex},uRiverFluidMeta:{value:this.metaTex},uRiverFlow:{value:this.flowTex},uRiverFlowTime:{value:0},uRiverFluidRect:{value:new THREE.Vector4(0,0,this.size,cell)},uRiverFluidOn:{value:0}};
 }
 attachScene(scene){this.sceneObstacles=new SceneWaterObstacles(scene);this.dirty=true;}
 request(x,z,time=this.last??0){
  const snap=this.cell*8,ox=Math.round(x/snap)*snap-this.size/2,oz=Math.round(z/snap)*snap-this.size/2;
  if(this.sceneObstacles){const snapshot=this.sceneObstacles.capture(ox,oz,this.size,time);if(snapshot.signature!==this.sceneSnapshot?.signature){this.sceneSnapshot=snapshot;this.dirty=true;}}
  if(!this.dirty){
   if(this.pending?.x===ox&&this.pending?.z===oz)return;
   if(this.x===ox&&this.z===oz&&this.sceneSnapshot===this.publishedScene){this.pending=null;return;}
   // A small camera movement must not restart a nearly complete build.
   if(this.pending&&Math.max(Math.abs(this.pending.x-ox),Math.abs(this.pending.z-oz))<this.size*.23)return;
  }
  const lakes=this.domain.nearbyLakes(ox,oz,this.size);
  const dry=!lakes.length&&this.index.overlaps?.(ox,oz,ox+this.size,oz+this.size)===false;
  this.pending={x:ox,z:oz,lakes,dry,row:0,wet:0,rawBed:new Float64Array(this.n*this.n),scene:this.sceneSnapshot,contactCells:0,solver:new RiverFluidSolver({n:this.n,cell:this.cell}),flow:[],rocks:this.obstacles.filter(o=>Math.abs(o.x-(ox+this.size/2))<this.size/2+2&&Math.abs(o.z-(oz+this.size/2))<this.size/2+2)};this.dirty=false;
 }
 build(){
  const p=this.pending;if(!p)return;const start=performance.now(),end=Math.min(this.n,p.row+10),n=this.n;
  // Still advance and publish an empty grid on the same schedule over
  // dry land; never leave water or contact data from the previous tile.
  if(!p.dry)for(let y=p.row;y<end;y++)for(let x=0;x<n;x++){
   const i=y*n+x,wx=p.x+(x+.5)*this.cell,wz=p.z+(y+.5)*this.cell,q=this.domain.sample(wx,wz,0,p.lakes);if(!q)continue;
   const ground=this.ground.height(wx,wz);p.rawBed[i]=ground;let depth=Math.max(0,q.level-ground);
   p.flow[i]=q;
   const obstacle=p.scene?.sample(wx,wz,Math.max(q.level,ground+.1),ground,this.cell);if(obstacle?.contacts){
    p.contactCells++;
    p.solver.contactTop[i]=obstacle.crown;
    p.solver.contact[i]=Math.max(1-obstacle.open,obstacle.roughness);
   }
   const proxySolid=obstacle?obstacle.contacts>0&&obstacle.open<.05:p.rocks.some(o=>(o.x-wx)**2+(o.z-wz)**2<(o.r+this.cell*.5)**2);
   // Dry terrain has real bathymetry and may wet; it is not an artificial wall.
   if(depth<=.001){
    p.solver.set(i,{depth:0,bed:Math.max(ground,obstacle?.bed??ground),level:q.level,solid:proxySolid,u:0,v:0,sediment:0});

    if(p.solver.h[i]>.001)p.wet++;continue;
   }
   let solid=proxySolid;
   if(obstacle){depth=Math.max(0,q.level-obstacle.bed);solid=obstacle.open<.05||depth<=.001;}
   else solid=p.rocks.some(o=>(o.x-wx)**2+(o.z-wz)**2<(o.r+this.cell*.5)**2);
   const skin=.038+.035*(1-q.factor)+.045*(obstacle?.roughness||0);
   const grade=q.grade??q.slope,drag=q.kind==='river'?reachDrag(skin,q.level-ground,q.width,grade):skin;
   const speed=Math.hypot(q.current.x,q.current.z);
   if(q.kind==='river'&&q.slope!==undefined&&speed>0){const normal=normalCurrent(depth,q.width,grade,drag);q.current={x:q.current.x/speed*normal,z:q.current.z/speed*normal};}
   p.solver.set(i,{depth,bed:obstacle?.bed??ground,solid,open:obstacle?.open??1,level:q.level,reservoir:q.kind==='river'&&q.join<.3,outletX:q.direction?.x??q.current.x,outletZ:q.direction?.z??q.current.z,u:q.current.x,v:q.current.z,drag,sediment:.025+(1-q.factor)*.12/(1+depth)});if(!solid)p.wet++;
   if(solid)p.solver.contact[i]=1;
  }
  p.row=end;
  if(end===n){
   // Do not numerically bridge vertically separated free-fall surfaces.
   const core=p.solver.core;for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=y*n+x;if(!p.flow[i])continue;
    if(p.flow[i].seaLevel!==undefined)connectEstuary(p,this.ground,i);
    if(x+1<n&&p.flow[i+1]&&Math.abs(p.solver.level[i]-p.solver.level[i+1])>this.cell*1.2)core.barrierX[y*(n+1)+x+1]=1;
    if(y+1<n&&p.flow[i+n]&&Math.abs(p.solver.level[i]-p.solver.level[i+n])>this.cell*1.2)core.barrierY[(y+1)*n+x]=1;
   }
   p.solver.time=this.active?this.solver?.time||0:0;
   const ageA=p.solver.time%FLOW_DETAIL_PERIOD,ageB=(p.solver.time+FLOW_DETAIL_PERIOD*.5)%FLOW_DETAIL_PERIOD;
   // Copy all material coordinates at one epoch. Incremental terrain rows must
   // not straddle a flow-map reset and leave a visible seam after reprojection.
   // Origins move by whole cells. Copy the *latest* overlapping state
   // exactly once at publish (not from several different row times). Keep
   // the water column, not the old free surface, across obstacle changes.
   const ox=Math.round((p.x-this.x)/this.cell),oz=Math.round((p.z-this.z)/this.cell);
   const s=p.solver,old=this.solver;
   p.wet=0;
   for(let i=0;i<n*n;i++){
    if(s.core.solid[i]||!p.flow[i])continue;
    const x=i%n+ox,z=Math.floor(i/n)+oz,j=z*n+x;
    const keep=old&&x>=0&&x<n&&z>=0&&z<n&&!old.core.solid[j]&&old.domain[j]&&
     Math.abs(old.level[j]-s.level[i])<.15&&Math.abs(old.core.bed[j]-s.core.bed[i])<.02;
    if(keep){
     s.core.set(i,{h:old.h[j],hu:old.core.hu[j],hv:old.core.hv[j]});
     s.sediment[i]=old.sediment[j];s.foam[i]=old.foam[j];
    }
    if(s.h[i]<=.001)continue;
    p.wet++;
    s.mapAX[i]=keep?old.mapAX[j]:-s.inU[i]*ageA;s.mapAZ[i]=keep?old.mapAZ[j]:-s.inV[i]*ageA;
    s.mapBX[i]=keep?old.mapBX[j]:-s.inU[i]*ageB;s.mapBZ[i]=keep?old.mapBZ[j]:-s.inV[i]*ageB;
   }
   this.publishedScene=p.scene;this.active=p.wet;this.contactCells=p.contactCells;this.solver=p.solver;this.rawBed=p.rawBed;this.flow=p.flow;this.x=p.x;this.z=p.z;this.pending=null;this.uniforms.uRiverFluidRect.value.set(this.x,this.z,this.size,this.cell);this.resolveContact=contactSurface(s,p.flow,p.rawBed);
   this.solver.jets=buildInlandJets(this,this.impacts);this.pack();this.onRebuild?.();
  }
  this.buildMs=performance.now()-start;
 }
 update(position,time,sediment=.04,wind={},direction=null){
  const centre=this.domain.viewAnchor(position,direction,time,this.size);this.focusLake=centre.lake;this.focus=centre;
  this.request(centre.x,centre.z,time);this.build();const delta=this.last===undefined?0:Math.max(0,time-this.last);this.last=time;
  // Explicit realtime policy retains 250ms of debt instead of unstable steps.
  const total=(this.debt||0)+delta;this.skippedTime=(this.skippedTime||0)+Math.max(0,total-.25);const dt=Math.min(.25,total);
  if(!this.solver)return;if(!this.active){this.uniforms.uRiverFluidOn.value=0;this.stepMs=0;return;}const start=performance.now();
  const stress=windStress(wind),advanced=this.solver.step(dt,{rain:clamp((sediment-.04)/.3),stressX:stress.x,stressY:stress.z});this.debt=Math.max(0,dt-advanced);
  this.uniforms.uRiverFluidOn.value=clamp(this.solver.time/1.5);this.pack();this.stepMs=performance.now()-start;
 }
 pack(){const s=this.solver;if(!s)return;for(let i=0;i<s.h.length;i++){const k=i*4;// Dry cliff tops are not water surfaces. Retain negative drawdown on an
   // emptied bed, and the full absolute stage once a bank actually floods.
   const stage=s.core.surface(i)-s.level[i];
   this.data[k]=s.core.solid[i]?0:s.h[i]>.001?stage:Math.min(0,stage);this.data[k+1]=s.u[i];this.data[k+2]=s.v[i];this.data[k+3]=s.sediment[i];this.meta[k]=s.foam[i];const wet=!s.core.solid[i]&&s.domain[i]>0;this.meta[k+1]=wet?s.level[i]:0;this.meta[k+2]=s.h[i];this.meta[k+3]=wet?1:0;this.transport[k]=s.mapAX[i];this.transport[k+1]=s.mapAZ[i];this.transport[k+2]=s.mapBX[i];this.transport[k+3]=s.mapBZ[i];}
  this.resolveContact?.(this.data);
  this.tex.needsUpdate=this.metaTex.needsUpdate=this.flowTex.needsUpdate=true;this.uniforms.uRiverFlowTime.value=s.time;}
 sample(x,z,level,includeTransport=false){
  const s=this.solver;if(!s)return null;const qx=(x-this.x)/this.cell-.5,qz=(z-this.z)/this.cell-.5,uvx=(x-this.x)/this.size,uvz=(z-this.z)/this.size,edge=Math.min(uvx,uvz,1-uvx,1-uvz);
  if(edge<=.03)return null;
  const read=(a,c)=>{const n=this.n,X=clamp(qx,0,n-1),Z=clamp(qz,0,n-1),i=Math.floor(X),j=Math.floor(Z),u=X-i,v=Z-j,I=Math.min(n-1,i+1),J=Math.min(n-1,j+1);return(a[(j*n+i)*4+c]*(1-u)+a[(j*n+I)*4+c]*u)*(1-v)+(a[(J*n+i)*4+c]*(1-u)+a[(J*n+I)*4+c]*u)*v;};
  // Reference level is wet-premultiplied. A dry neighbour is not water at sea level.
  const wet=read(this.meta,3),reference=read(this.meta,1)/Math.max(wet,.000001);
  const weight=this.uniforms.uRiverFluidOn.value*smooth(.03,.18,edge)*wet*(1-smooth(.15,.6,Math.abs(level-reference)));
  return{height:read(this.data,0),u:read(this.data,1),v:read(this.data,2),sediment:read(this.data,3),foam:read(this.meta,0),weight,...(includeTransport?{transport:[0,1,2,3].map(c=>read(this.transport,c))}:{})};
 }
 renderBed(x,z,level,data=this){
  if(!data.rawBed||!data.solver)return data.ground.height(x,z);const X=(x-data.x)/data.cell-.5,Z=(z-data.z)/data.cell-.5,n=data.n;
  if(X<0||Z<0||X>=n-1||Z>=n-1)return data.ground.height(x,z);const ix=Math.floor(X),iz=Math.floor(Z),fx=X-ix,fz=Z-iz;let sum=0,weight=0;
  for(let j=0;j<2;j++)for(let k=0;k<2;k++){const i=(iz+j)*n+ix+k,w=(k?fx:1-fx)*(j?fz:1-fz);if(!data.flow[i]||Math.abs(data.solver.level[i]-level)>Math.max(.25,data.cell*.6))continue;sum+=data.rawBed[i]*w;weight+=w;}
  return weight>.8?sum/weight:data.ground.height(x,z);
 }
 renderBedSnapshot(){const data={rawBed:this.rawBed,solver:{level:this.solver.level},flow:this.flow,n:this.n,cell:this.cell,x:this.x,z:this.z,ground:this.ground};return{height:(x,z,level)=>this.renderBed(x,z,level,data)};}
 impulse(x,z,level,{radius=1,velocity=.5}={}){
  const state=this.sample(x,z,level);if(!state||state.weight<.1||!Number.isFinite(radius+velocity))return false;
  const changed=this.solver.impulse(x-this.x,z-this.z,radius,velocity*.5);
  if(changed){this.impulseCount=(this.impulseCount||0)+1;this.pack();}return changed;
 }
 invalidate(ground){if(ground){this.ground=ground;this.domain.ground=ground;}this.dirty=true;}
 dispose(){this.tex.dispose();this.metaTex.dispose();this.flowTex.dispose();this.pending=null;this.solver=null;this.resolveContact=null;}
}
