// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Optical transitions overlap the habitat boundaries. Use the same spatial
// masks as the ecology, not a preset switched when an integer depth changes.
import { heatAt } from '../../../shared/ocean-basins.js';
import * as THREE from 'three';
const {smoothstep}=THREE.MathUtils;
const slots=4;
export const radiance={
  uProvince:{value:new THREE.Vector4(0,0,0,0)},
  uSource:{value:Array.from({length:slots},()=>new THREE.Vector4(0,0,0,0))},
  uEmission:{value:Array.from({length:slots},()=>new THREE.Vector3())}
};
export function profile(x,z,depth,out=radiance.uProvince.value){
  const shelf=smoothstep(depth,9,23), prism=smoothstep(depth,30,47);
  const midnight=smoothstep(depth,54,74);
  const warm=heatAt(x,z,depth);
  return out.set(shelf*(1-prism)*smoothstep(Math.cos(x*.043+z*.022),-1.,-.30),
    prism*(1-midnight),midnight*(1-warm),warm);
}
const jade=new THREE.Color(.003,.114,.089), glass=new THREE.Color(.003,.026,.106);
const midnight=new THREE.Color(.008,.010,.046), thermal=new THREE.Color(.017,.006,.012);
// Suspended fines soften the colour over the silt apron; below this
// water mass even blue skylight dies away. Never tint a nearby lamp or
// change how far the camera can see.
const silt=new THREE.Color(.0053,.017,.029);
const bathyal=new THREE.Color(.0024,.0056,.014);
export function tintWater(col,light,p=radiance.uProvince.value,depth=0){
  const weight=.84*p.x+.83*p.y+.85*p.z+.91*p.w;
  const a=.84*p.x*light,b=.83*p.y*(.29+.71*light),c=.85*p.z*(.63+.37*light),d=.91*p.w;
  const fines=smoothstep(depth,120,164)*(1-smoothstep(depth,175,212));
  const lower=smoothstep(depth,171,259), dark=1-.44*smoothstep(depth,252,352);
  for(const k of ['r','g','b']){
    const upper=midnight[k]+(silt[k]-midnight[k])*fines;
    const ocean=(upper+(bathyal[k]-upper)*lower)*dark;
    col[k]=col[k]*(1-weight)+jade[k]*a+glass[k]*b+ocean*c+thermal[k]*d;
  }
  return col;
}

// Soft local emitters attached to actual cluster positions. Keep a fifth
// candidate so the last light fades continuously at the edge of the budget.
// A change in view direction alone can never switch a colony off.
const sources={
  tunicate:[.74,4.27,.037,.59,1.08],
  bell:   [.94,2.36,.036,.71,1.23],
  polyp:  [.51,1.48,.06,.61,.44],
  spire:  [.68,3.03,.097,.41,1.07],
  smoker: [.97,4.63,3.87,.75,.096],
  throat: [1.,10.6,11.3,2.04,.18],
  spring: [.79,1.31,.68,.31,.079]
};
export function emitters(plants){
  const lights=[];
  for(const q of plants){
    const info=sources[q.name];
    if(!info)continue;
    const [at,extent,r,g,b]=info;
    const reach=extent*Math.max(.55,Math.min(1.7,Math.sqrt(q.scale*Math.abs(q.sy)*.69)));
    lights.push({x:q.x,y:q.y+at*q.sy,z:q.z,r,g,b,reach,phase:q.phase,thermal:q.name==='smoker'||q.volcano});
  }
  return lights;
}
const best=[];
export function lightField(patches,eye,day,t){
  best.length=0;
  if(patches)for(const patch of patches.values())for(const l of patch.lights){
    const d2=(eye.x-l.x)**2+(eye.y-l.y)**2+(eye.z-l.z)**2;
    if(d2>=18*18)continue;
    l.score=l.reach*l.reach/(2+d2)*(1-smoothstep(d2,64,324));
    let j=best.length;
    while(j>0 && best[j-1].score<l.score)j--;
    if(j>slots)continue;
    for(let k=Math.min(slots,best.length);k>j;k--)best[k]=best[k-1];
    best[j]=l;
  }
  const cutoff=best[slots]?.score||0;
  for(let i=0;i<slots;i++){
    const s=best[i],p=radiance.uSource.value[i],v=radiance.uEmission.value[i];
    if(!s){p.set(0,0,0,0);v.set(0,0,0);continue;}
    const weight=smoothstep(s.score-cutoff,0,Math.max(.011,s.score*.35));
    const submerged=smoothstep(eye.y-s.y+2,0,6);
    const pulse=s.thermal?1+.087*Math.cos(t*1.57+s.phase):.83+.14*Math.sin(.94*t+s.phase);
    const intensity=weight*pulse*(s.thermal?1.:.63+.37*(1-day)+.08*submerged);
    p.set(s.x,s.y,s.z,1/(s.reach*s.reach));v.set(s.r,s.g,s.b).multiplyScalar(intensity);
  }
}

export const localField=/* glsl */`
uniform vec4 uProvince;
uniform vec4 uSource[4];
uniform vec3 uEmission[4];
vec3 colonyLight(vec3 p,vec3 n) {
  vec3 flux=vec3(0.);
  for(int i=0;i<4;i++){
    vec3 dir=uSource[i].xyz-p;
    float dist2=dot(dir,dir);
    float r2=dist2*uSource[i].w;
    float face=clamp(.19+.81*dot(n,dir)*inversesqrt(dist2+.06),.045,1.);
    float attenuation=max(0.,1.-r2);
    flux+=uEmission[i]*(face*attenuation*attenuation/(1.+6.*r2));
  }
  return flux;
}
`;
