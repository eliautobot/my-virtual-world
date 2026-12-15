// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Craft contact uses the actual sea/shallow solver or shared inland spectral field. No extra surf oscillator is added
// on the CPU. Queries are batched (96 hull points) and read asynchronously; fallback is the matching analytic kernel.
import { GU } from './scene.js';
import { bus } from '../core/state.js';
import { PROBES } from './ocean-fft.js';
import { calmAt } from './water-bathymetry.js';
import { gerstnerHeight, depthLimitedHeight, OCEAN_WAVE_LENGTH } from './water-state.js';
import { waterDisturbanceAt } from './water-disturbances.js';
import {outletBlend} from './pool-outlet.js';
import {inlandGeometryFootprint} from './inland-resolution.js';

export { gerstnerHeight } from './water-state.js';
let app=null,frameAt=-1,frames=0;
const slots=new Map(),points=Array.from({length:PROBES},()=>({x:0,z:0,k:1,px:1}));
export function init(a){app=a;bus.on('frame',()=>{frames++;});}
export function heights(key,list,level,lake=false){
  const T=app?.terrain,O=T?.sea,ocean=O?.probeField||O?.waves,inland=T?.inlandWaves?.waves;
  if(frames!==frameAt){submit(frameAt);frameAt=frames;}
  const s=(lake?inland||ocean:ocean)?slotFor(key,list.length,frames):null,out=new Float32Array(list.length),W=GU.uWind.value,t=GU.uTime.value;
  for(let i=0;i<list.length;i++){
    const {x,z}=list[i],ownership=lake?T?.rivers?.fluid?.domain.sample(x,z,t):null;
    // The boat's centre and its bow can be on different sides of the
    // mouth. Use the existing sea probe per point, even on a river trip.
    const flow=lake?(ownership?.kind==='river'?ownership:null):T?.rivers?.flowIndex.estuaryAt(x,z,t);
    const outside=lake&&!ownership?T?.ground?.water(x,z):null;
    const mix=flow?.seaMix??0,local=lake&&!mix&&outside?.kind!=='sea',field=local?inland:ocean;
    const base=flow?.level??(outside?.kind==='sea'?outside.level:level),d=local?Math.max(0,base-(T?.heightAt(x,z)??base-10)):(O?.depthAt(x,z)??20);
    const inlandFluid=(local||flow)&&mix<1?T?.rivers?.fluid?.sample(x,z,base):null;
    const cam=app?.stage?.camera?.position,px=local?inlandGeometryFootprint(x,z,inlandFluid?.weight||0,T?.rivers?.fluid?.uniforms.uInlandResolution.value||{x:0,y:0,z:.5,w:.04}):Math.max(1,cam?Math.hypot(x-cam.x,z-cam.z)*.05:1);
    if(s){const p=points[s.base+i];p.x=x;p.z=z;p.k=1;p.px=px;p.inlandX=x;p.inlandZ=z;p.inlandPx=px;}
    let h;
    // River macro-height comes only from conservative hydraulics. Fine normals
    // do not displace hulls; lake wind waves retain the same filtered GPU field.
    if(flow&&!mix)h=0;
    else if(s&&frames-s.since>3&&field?.probeCount>s.base+i)h=field.probeOut[(s.base+i)*3];
    else {
      const H=local?(T?.inlandWaves?.uniforms.uWaveH.value??.065):(O?.u.uWaveH.value??.575);
      h=gerstnerHeight(x,z,t,H,W.x,W.z,local?1:1-.65*calmAt(x,z),local?(T?.inlandWaves?.uniforms.uWaveLength.value??18):OCEAN_WAVE_LENGTH,px);
    }
    if(local){const cap=Math.max(.001,d*.45);h=cap*Math.tanh(h/cap);}
    else if(!O?.coast||field!==O.coast||!s||frames-s.since<=3||field.probeCount<=s.base+i){h=depthLimitedHeight(h,d);}
    if(ownership?.lake?.pool)h*=1-outletBlend(T.rivers.flowIndex.outlets?.get(ownership.lake.id),x,z);
    // The rendered river displacement loses weight as the sea gains
    // it. Never add two full-height fields or count the same wake twice.
    const gain=(flow?.join??1)*(1-mix);
    if(flow)h*=mix;
    if(inlandFluid)h+=inlandFluid.height*inlandFluid.weight*gain;
    h+=waterDisturbanceAt(x,z,base,Math.max(0,d+h))*(mix+gain*(1-(inlandFluid?.weight||0)));
    out[i]=base+h;
  }
  return out;
}
/** Hydrodynamic shove from the sampled shallow current; it can reverse during backwash, not always push ashore. */
export function surfPush(x,z){const v=app?.terrain?.sea?.coast?.flowAt(x,z);return v?{x:v.x*.4,z:v.z*.4}:null;}
export function probeFrames(lake=false){const T=app?.terrain;return(lake?T?.inlandWaves?.waves:T?.sea?.probeField)?3:0;}
function slotFor(key,n,frame){
  let s=slots.get(key);
  if(!s||s.n!==n){let base=0;for(const o of [...slots.values()].sort((a,b)=>a.base-b.base)){if(o===s)continue;if(base+n<=o.base)break;base=Math.max(base,o.base+o.n);}if(base+n>PROBES)return null;s={base,n,since:frame,seen:frame};slots.set(key,s);}
  s.seen=frame;return s;
}
function submit(last){
  for(const[k,s]of slots)if(s.seen<last)slots.delete(k);
  if(!slots.size)return;
  let n=0;for(const s of slots.values())n=Math.max(n,s.base+s.n);
  const P=points.slice(0,n),T=app?.terrain;
  (T?.sea?.probeField||T?.sea?.waves)?.probe(P);T?.inlandWaves?.waves?.probe(P.map(p=>({x:p.inlandX??p.x,z:p.inlandZ??p.z,k:1,px:p.inlandPx??6})));
}
export function waterUnder(x,z){
 const T=app?.terrain,w=T?.ground?.water(x,z);
 if(!w)return null;
 const q=w.kind==='sea'?T.rivers?.flowIndex.estuaryAt(x,z):null;
 return {level:q?.level??w.level,lake:w.kind!=='sea'};
}
