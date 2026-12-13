// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Evolving, current-carried river waves, shared by GPU geometry/normals and CPU
// buoyancy. Modes propagate at different bounded intrinsic speeds, while smooth
// birth/decay and bank shear continually change their interference. This is not
// a frozen height field scrolling downstream, nor an unbounded time*shear warp.
import { smooth } from './water-state.js';
import { riverVelocityFactor,riverVelocityGradient } from './water-flow.js';
export const RIVER_WAVE_PERIOD=12;
export const RIVER_WAVE_BANDS=Object.freeze([
 [24,.48,-.31,0], [13.1,.33,.47,1.6], [7.3,.23,-.55,4.9], [3.9,.16,.26,2.7],
 [2.1,.11,.63,.6], [1.1,.075,-.42,3.8], [.57,.045,.38,5.6], [.31,.027,-.65,1.1],
].map(Object.freeze));

/** Domain metres (across,(travel-time)*1.5). Time also evolves waves within that frame. */
export function riverDisplacement(x,z,H=.065,px=1.2,time=0,width=8) {
 let X=0,Y=0,Z=0;
 const drag=1-riverVelocityFactor(x,width),gradient=riverVelocityGradient(x,width);
 for(let i=0;i<RIVER_WAVE_BANDS.length;i++){
  const [L,weight,angle,phase0]=RIVER_WAVE_BANDS[i],dx=Math.sin(angle),dz=Math.cos(angle),k=2*Math.PI/L;
  const age=((time+i*1.5)%12+12)%12,envelope=1-Math.cos(2*Math.PI*age/12);
  const gx=dx-dz*1.5*age*gradient,gz=dz,len=Math.max(1,Math.hypot(gx,gz));
  const A=H*weight*envelope*(1-smooth(L/8,L/2,px*len));
  // Intrinsic phase speed is only 6–16% of centreline advection and always downstream.
  // Unlike importing ocean dispersion, it cannot overpower/reverse a slow river.
  const omega=k*dz*1.5*(.06+.1*i/7),phase=k*(dx*x+dz*(z+1.5*drag*age))-omega*time+phase0;
  const c=.45*A*Math.cos(phase);X+=gx/len*c;Z+=gz/len*c;Y+=A*Math.sin(phase);
 }
 return {x:X,y:Y,z:Z};
}
export function riverWaveHeight(x,z,H=.065,px=1.2,time=0,width=8) {
 let qx=x,qz=z;
 for(let i=0;i<3;i++){const d=riverDisplacement(qx,qz,H,px,time,width);qx=x-d.x;qz=z-d.z;}
 return riverDisplacement(qx,qz,H,px,time,width).y;
}
const bands=RIVER_WAVE_BANDS.map(b=>'vec4('+b.map(v=>v.toFixed(6)).join(',')+')').join(',');
export const RIVER_WAVES_GLSL=/* glsl */`
vec3 riverWave(vec2 p,float px,float time,float width,out vec2 slope,out float compression) {
 const vec4 bands[8]=vec4[8](${bands});
 vec3 disp=vec3(0),stretch=vec3(0);slope=vec2(0);
 float drag=1.-riverVelocityFactor(p.x,width),gradient=riverVelocityGradient(p.x,width);
 for(int i=0;i<8;i++){
  vec4 b=bands[i];vec2 D=vec2(sin(b.z),cos(b.z));float k=6.28318530718/b.x;
  float age=mod(time+float(i)*1.5,12.),envelope=1.-cos(6.28318530718*age/12.);
  vec2 K=vec2(D.x-D.y*1.5*age*gradient,D.y);float len=max(1.,length(K));
  float A=uWaveH*b.y*envelope*(1.-smoothstep(b.x/8.,b.x/2.,px*len));
  float omega=k*D.y*1.5*(.06+.1*float(i)/7.);
  float phase=k*(dot(D,p)+D.y*1.5*drag*age)-omega*time+b.w,c=cos(phase),s=sin(phase);
  vec2 dir=K/len;disp+=vec3(.45*A*dir.x*c,A*s,.45*A*dir.y*c);
  slope+=K*k*A*c;stretch-=.45*k*A*s*vec3(dir.x*K.x,dir.y*K.y,dir.x*K.y);
 }
 float J=(1.+stretch.x)*(1.+stretch.y)-stretch.z*stretch.z;
 slope=vec2((1.+stretch.y)*slope.x-stretch.z*slope.y,(1.+stretch.x)*slope.y-stretch.z*slope.x)/max(.35,J);
 compression=max(0.,1.-J);return disp;
}
vec3 riverDisplacement(vec2 p,float px,float time,float width){vec2 s;float c;return riverWave(p,px,time,width,s,c);}
float riverWaveHeight(vec2 p,float px,float time,float width,out vec2 sampleP){
 sampleP=p;for(int i=0;i<3;i++)sampleP=p-riverDisplacement(sampleP,px,time,width).xz;
 return riverDisplacement(sampleP,px,time,width).y;
}
`;
