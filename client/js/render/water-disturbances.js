// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A sleeping local interaction field shared by ocean, lakes, rivers and craft queries. Hull/splash events inject
// momentum, then waves propagate independently. No per-body simulation or GPU readback.
import * as THREE from 'three';
import { RippleField, rippleFade } from '/shared/water-ripple.js';
const blank=new THREE.DataTexture(new Uint16Array(4),1,1,THREE.RGBAFormat,THREE.HalfFloatType);blank.needsUpdate=true;
export const RIPPLE_U={uRipple:{value:blank},uRippleRect:{value:new THREE.Vector4(0,0,1,1)},uRippleOn:{value:0},uRippleLevel:{value:0}};
export const RIPPLE_GLSL=/* glsl */`
uniform sampler2D uRipple;
uniform vec4 uRippleRect;
uniform float uRippleOn,uRippleLevel;
vec3 rippleAt(vec2 p,float level) {
  if(uRippleOn<.5)return vec3(0);
  vec2 uv=(p-uRippleRect.xy)/uRippleRect.z;
  float border=min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y));
  if(border<=0.0)return vec3(0);
  float layer=1.0-smoothstep(.5,2.5,abs(level-uRippleLevel));
  return texture2D(uRipple,uv).rgb*smoothstep(.02,.1,border)*layer;
}
`;
let active=null;
export function waterImpulse(x,y,z,options={}) { return active?.impulse(x,y,z,options)||false; }
export function waterBodyMotion(body,dt,time) { active?.body(body,dt,time); }
export function waterDisturbanceAt(x,z,level,depth=1000) { return (active?.sample(x,z,level)||0)*rippleFade(.02,.35,depth); }
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export class WaterDisturbances {
  constructor({quality='high',level=0,levelAt=null,flowAt=null,onImpulse=null}={}) {
    this.field=new RippleField({n:quality==='high'?96:quality==='medium'?64:48,size:48});
    this.level=level;this.levelAt=levelAt;this.flowAt=flowAt;this.onImpulse=onImpulse;this.queue=[];this.bodies=new Map();this.direction=new THREE.Vector3();
    this.data=new Uint16Array(this.field.n*this.field.n*4);
    this.texture=new THREE.DataTexture(this.data,this.field.n,this.field.n,THREE.RGBAFormat,THREE.HalfFloatType);
    this.texture.minFilter=this.texture.magFilter=THREE.LinearFilter;this.texture.needsUpdate=true;
    this.texture.name='water-interaction-height-slope';active=this;
    RIPPLE_U.uRipple.value=this.texture;RIPPLE_U.uRippleOn.value=0;
  }
  impulse(x,y,z,{radius=1,velocity=.5}={}) {
    if(!Number.isFinite(x+y+z+radius+velocity)||Math.abs(velocity)<.015||this.queue.length>=24)return false;
    const water=this.levelAt?this.levelAt(x,z):y;
    if(water===null)return false;
    const level=Number.isFinite(water)?water:y;
    if(this.camera&&Math.hypot(x-this.camera.x,z-this.camera.z)>100)return false;
    this.queue.push({x,z,level,radius,velocity});this.onImpulse?.(x,z,level,{radius,velocity});return true;
  }
  /** Existing boat physics supplies movement; only water response lives here. Ignore teleports and stale tracks. */
  body(b,dt,time) {
    if(!b||!Number.isFinite(b.x+b.z+b.y+b.u+b.heading+dt+time)||dt<=0)return;
    const previous=this.bodies.get(b.key),sp=Math.abs(b.u);
    this.bodies.set(b.key,{x:b.x,z:b.z,time,last:previous?.last??time});
    for(const [key,value]of this.bodies)if(time-value.time>1)this.bodies.delete(key);
    if(this.bodies.size>16){this.bodies.delete(this.bodies.keys().next().value);}
    if(!previous||time-previous.time>.5||Math.hypot(b.x-previous.x,b.z-previous.z)>3+sp*dt*3)return;
    if(sp<.6||time-previous.last<.1)return;
    this.bodies.get(b.key).last=time;
    const sign=Math.sign(b.u),fx=Math.sin(b.heading)*sign,fz=Math.cos(b.heading)*sign;
    const L=clamp(b.L||5,1,20),B=clamp(b.B||2,.5,8),radius=Math.max(.65,B*.42);
    const strength=Math.min(.7,.025*sp*sp)*(1-.3*(b.planing||0));
    this.impulse(b.x+fx*L*.56,b.y,b.z+fz*L*.56,{radius,velocity:strength});
    this.impulse(b.x-fx*L*.5,b.y,b.z-fz*L*.5,{radius:radius*1.3,velocity:-strength*.6});
  }
  update(camera,time) {
    const dt=this.last===undefined?0:Math.max(0,Math.min(.1,time-this.last));this.last=time;
    this.camera=camera.position||camera;
    const f=this.field,p=this.camera;
    if(this.queue.length) {
      let event=this.queue[0];
      for(const candidate of this.queue)if((candidate.x-p.x)**2+(candidate.z-p.z)**2<(event.x-p.x)**2+(event.z-p.z)**2)event=candidate;
      if(!f.peak||Math.abs(event.level-this.level)>2.5){f.clear();f.centre(event.x,event.z);this.level=event.level;}
      else if(Math.abs(event.x-(f.x0+24))>16||Math.abs(event.z-(f.z0+24))>16)f.centre(event.x,event.z);
    }
    // Keep the active patch steady until it is behind the view, then reproject it by whole cells.
    if(f.peak&&Math.hypot(p.x-(f.x0+24),p.z-(f.z0+24))>42) {
      let x=p.x,z=p.z;
      if(camera.getWorldDirection){camera.getWorldDirection(this.direction);x+=this.direction.x*12;z+=this.direction.z*12;}
      f.centre(x,z);
    }
    for(const event of this.queue)if(Math.abs(event.level-this.level)<2.5)f.impulse(event.x,event.z,event.radius,event.velocity);
    this.queue.length=0;
    const flow=f.peak?this.flowAt?.(f.x0+24,f.z0+24,time):null;f.step(dt,flow);
    RIPPLE_U.uRippleOn.value=f.peak?1:0;RIPPLE_U.uRippleLevel.value=this.level;
    RIPPLE_U.uRippleRect.value.set(f.x0,f.z0,f.size,f.cell);
    if(!f.peak)return;
    const n=f.n,cell=f.cell,toHalf=THREE.DataUtils.toHalfFloat;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++) {
      const o=j*n+i,k=o*4;
      this.data[k]=toHalf(f.h[o]);
      this.data[k+1]=toHalf((f.h[j*n+Math.min(n-1,i+1)]-f.h[j*n+Math.max(0,i-1)])/(2*cell));
      this.data[k+2]=toHalf((f.h[Math.min(n-1,j+1)*n+i]-f.h[Math.max(0,j-1)*n+i])/(2*cell));
    }
    this.texture.needsUpdate=true;
  }
  sample(x,z,level) {
    if(!this.field.peak||!Number.isFinite(x+z+level))return 0;
    return this.field.sample(x,z)*(1-rippleFade(.5,2.5,Math.abs(level-this.level)));
  }
  dispose() {
    this.texture.dispose();this.queue.length=0;this.bodies.clear();
    if(active===this){active=null;RIPPLE_U.uRipple.value=blank;RIPPLE_U.uRippleOn.value=0;}
  }
}
