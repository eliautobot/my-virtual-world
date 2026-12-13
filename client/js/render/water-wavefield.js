// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared analytic fallback. Ocean bands are generated from the same table the CPU buoyancy sampler uses.
import { OCEAN_WAVE_BANDS } from './water-state.js';
const bands=OCEAN_WAVE_BANDS.map(b=>'vec4('+b.map(v=>v.toFixed(6)).join(',')+')').join(',');
export const GERSTNER_GLSL = /* glsl */`
uniform float uWaveLength;
vec3 gerstnerFiltered(vec2 p,float px,out vec3 nrm,out float crest) {
  const vec4 bands[6]=vec4[6](${bands});
  bool ocean=uWaveLength>40.0;
  vec2 wd=normalize(uWind.xz+vec2(1e-4,0));
  vec3 disp=vec3(0);nrm=vec3(0,1,0);crest=0.0;
  for(int i=0;i<6;i++){
    if(!ocean&&i>=4)break;
    float fi=float(i);
    vec4 b=ocean?bands[i]:vec4(1.0/pow(1.85,fi),.5*pow(.62,fi),(fi-1.5)*.38,fi*1.7);
    vec2 D=vec2(wd.x*cos(b.z)-wd.y*sin(b.z),wd.x*sin(b.z)+wd.y*cos(b.z));
    if(ocean&&i<2)D=vec2(sin(b.z),-cos(b.z));
    float L=uWaveLength*b.x,k=6.2831853/L,w=sqrt(9.81*k),A=uWaveH*b.y;
    float visible=1.0-smoothstep(L/8.0,L/2.0,px);A*=visible;
    float Q=ocean?min(1.15,.45/(k*A*6.0+1e-4)):min(.6,1.0/(k*A*4.0+1e-4));
    float phase=k*dot(D,p)-w*uTime+b.w,c=cos(phase),s=sin(phase);
    disp.xz+=Q*A*D*c;disp.y+=A*s;
    nrm.xz-=D*k*A*c;nrm.y-=Q*k*A*s;
    crest+=Q*k*A*s; // horizontal compression, not an unrelated foam oscillator
  }
  nrm=normalize(nrm);return disp;
}
vec3 gerstner(vec2 p,out vec3 nrm,out float crest){return gerstnerFiltered(p, 0.0, nrm, crest);}
`;
