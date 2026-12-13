// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
// World-space solid texture: no stretched box UVs, per-face colour blocks or extra texture allocations.
const ROCK=/* glsl */`
float stoneHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
float stoneField(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(stoneHash(i),stoneHash(i+vec3(1,0,0)),f.x),mix(stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)),f.x),f.y),mix(mix(stoneHash(i+vec3(0,0,1)),stoneHash(i+vec3(1,0,1)),f.x),mix(stoneHash(i+vec3(0,1,1)),stoneHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
`;
export function fallRockMaterial(wet,lite=false){
 const m=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.91,metalness:0,side:THREE.DoubleSide});
 m.onBeforeCompile=sh=>{
  sh.uniforms.uRockWet=wet;
  sh.vertexShader='attribute float aRockWet;varying float vRockWet;varying vec3 vRockWorld;\n'+sh.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvRockWorld=(modelMatrix*vec4(transformed,1)).xyz;vRockWet=aRockWet;');
  sh.fragmentShader='uniform float uRockWet;varying float vRockWet;varying vec3 vRockWorld;'+ROCK+sh.fragmentShader.replace('#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>
  {
   vec3 p=vRockWorld,wN=normalize((vec4(normal,0.)*viewMatrix).xyz);float px=length(fwidth(p));
   float broad=stoneField(p*.17),layers=stoneField(p*vec3(.28,.9,.28)+broad*.8);
   float wetness=clamp(max(uRockWet*.74,vRockWet*(.64+.36*broad)),0.,1.);
   float grain=.5,relief=0.,near=1.-smoothstep(.06,.65,px);
   if(near>.01){grain=stoneField(p*2.8+layers*.4);relief=((grain-.5)*.027+(layers-.5)*.045)*near;}
   ${lite?'':'if(px<.15){float micro=stoneField(p*9.7);grain+=(micro-.5)*.24*(1.-smoothstep(.035,.15,px));}'}
   float vein=(1.-smoothstep(.018,.06+px*.1,abs(layers-.53)))*near;
   diffuseColor.rgb*=mix(vec3(.86,.90,.91),vec3(1.08,1.04,.96),broad)*(.83+.3*grain+vein*.07)*(1.-wetness*.29);
   float moss=smoothstep(.42,.9,wN.y)*smoothstep(.43,.78,broad)*wetness;
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.102,.027)*(.7+.5*grain),moss*.62);
   roughnessFactor=mix(.94,.39,wetness);
   vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition),r0=cross(q1,normal),r1=cross(normal,q0);float det=dot(q0,r0);
   if(abs(det)>1e-9)normal=normalize(abs(det)*normal-sign(det)*(dFdx(relief)*r0+dFdy(relief)*r1));
  }`);
 };
 m.customProgramCacheKey=()=> 'waterfall-lip-rock-v2-'+lite;return m;
}
