// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';

// Rounded cobble, bedded slab and asymmetric block. Rings share vertices even
// at the seam and poles. Allocate more rings to the exposed shoulder than the
// buried toe. Each variant is instanced; these same meshes feed scene contact.
const FORMS = [
  { crown:1.15, corner:.038, lean:.07, tilt:.085 },
  { crown:1.75, corner:.063, lean:-.12, tilt:-.16 },
  { crown:1.42, corner:-.055, lean:.16, tilt:.21 }
];
const TINT = [0x807c71,0x696968,0x88786a,0x606369,0x76786f,0x968f81,0x796960];
function wornStone(variant,lite,bank=false) {
  const {crown,corner,lean,tilt}=FORMS[variant];
  const segments=bank?(lite?10:18):(lite?20:24), pos=[0,0,0], indices=[];
  const rings=bank&&lite?[-42,6,37,64]:lite?[-59,-19,7,24,40,54,68,80]:[-69,-41,-15,7,24,40,54,68,80];
  let previous=0;
  for(const latitude of rings) {
    const t=latitude*Math.PI/180, h=Math.sin(t), w=Math.cos(t), start=pos.length/3;
    for(let j=0;j<segments;j++) {
      const a=j*Math.PI*2/segments, x=Math.cos(a), z=Math.sin(a);
      // Erosion softens corners and leaves unequal shoulders, an off-centre
      // high point and a shallow scoop. Keep the broad stratum continuous.
      const k=w*(1+corner*Math.cos(4*a+.7*h)+.065*Math.sin(3*a+variant+h)
        +.026*Math.cos(5*a-2*h+variant)+.018*Math.sin(7*a+3*h));
      const u=x*k, v=z*k;
      const y=h<0 ? (1+h)*.49 : 1-.51*Math.pow(1-h,crown);
      const wear=.026*Math.sin(4*u+variant)*Math.cos(5*v+2*h)+.011*Math.sin(9*v-4*u);
      pos.push(u+lean*h,y+w*(tilt*u*.42+wear),v+.09*h*h);
      const i=start+j, next=start+(j+1)%segments;
      if(!previous)indices.push(0,i,next);
      else indices.push(i-segments,i,next,next,next-segments,i-segments);
    }
    previous=start;
  }
  const top=pos.length/3;
  pos.push(lean,1,.09);
  for(let j=0;j<segments;j++)indices.push(previous+j,top,previous+(j+1)%segments);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setIndex(indices);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
  return g;
}

// Streamed banks use the same rounded worn profiles and their real bounds
// for collisions. Match the scatter shader's vertex tint and frost contract.
export function bankStone(variant,lite=false){
  const geo=wornStone(variant,lite,true);
  geo.scale(variant===1?1.04:.93,variant===1?1.02:1.08,variant===1?.79:.9);
  const p=geo.attributes.position, color=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
    const h=p.getY(i),u=p.getX(i),v=p.getZ(i);
    const stratum=Math.sin(15*h+1.7*u+v+Math.sin(4*v));
    const shade=(.52+.48*h)*(.95+.09*stratum+.06*Math.cos(18*u-4*v));
    color.set([shade*.224,shade*.213,shade*.192],3*i);
  }
  geo.setAttribute('color',new THREE.BufferAttribute(color,3));
  geo.setAttribute('aTint',new THREE.BufferAttribute(new Float32Array(p.count).fill(1),1));
  return geo;
}

// Solid mineral field: no UV poles or additional texture/sampler allocations.
const MINERAL=/* glsl */`
varying vec3 vStone;
varying float vFreeboard;
uniform float uRainWet;
float stoneHash(vec3 p){
  p=fract(p*.1031);p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float mineral(vec3 p){
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(mix(stoneHash(i),stoneHash(i+vec3(1,0,0)),f.x),
                 mix(stoneHash(i+vec3(0,1,0)),stoneHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(stoneHash(i+vec3(0,0,1)),stoneHash(i+vec3(1,0,1)),f.x),
                 mix(stoneHash(i+vec3(0,1,1)),stoneHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
`;
const FINISH=/* glsl */`
#include <normal_fragment_maps>
{
  vec3 p=vStone;
  float px=length(fwidth(p)), fine=1.-smoothstep(.012,.08,px);
  float body=mineral(p*2.4), stain=mineral(p*vec3(6.,10.,6.)+body);
  float grain=.5, grit=.5, band=0., seam=0.;
  if(fine>.001){
    grain=mineral(p*34.+stain);
    if(px<.022)grit=mix(.5,mineral(p*126.),1.-smoothstep(.003,.022,px));
    // Folded laminae, broken by grit. Fade the thin seams before they alias.
    float fold=dot(p,vec3(8.,49.,-13.))+body*9.+stain*3.+grain*.68;
    band=sin(fold)*fine;
    seam=(1.-smoothstep(.08,.25+px*22.,abs(band)))*smoothstep(.43,.77,body)
         *(1.-smoothstep(.003,.022,px));
  }
  float edge=vFreeboard-.025-(stain-.5)*.062-(grain-.5)*.018;
  float film=1.-smoothstep(-.018-px,.018+px,edge);
  float damp=1.-smoothstep(.0,.12+px,edge);
  float wet=max(uRainWet*.7,damp*.55+film*.45);
  vec3 tint=mix(vec3(.77,.82,.88),vec3(1.22,1.11,.95),body);
  tint*=.78+.41*stain+.10*band+.42*(grain-.5)+.65*(grit-.5);
  tint+=vec3(.36,.32,.25)*seam;
  float lichen=smoothstep(.54,.84,stain+grit*.15)*(1.-film)*damp;
  diffuseColor.rgb*=mix(tint,vec3(.43,.53,.24)*(.6+grain),lichen*.66)*(1.-.41*wet);
  roughnessFactor=clamp(.89-.28*wet-.31*film+.13*(grain-.5),.21,.98);
  // Surface-gradient bump in view space; fade the fine relief under the film.
  float relief=.012*stain+(.0033*grain+.0015*grit+.0007*band+.0005*seam)*fine*(1.-.58*film);
  vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition),sx=cross(dy,normal),sy=cross(normal,dx);
  float det=dot(dx,sx);
  if(abs(det)>1e-10)normal=normalize(abs(det)*normal-sign(det)*(dFdx(relief)*sx+dFdy(relief)*sy));
}
`;
function boulderMaterial(rain) {
  const m=new THREE.MeshStandardMaterial({roughness:.85});
  m.onBeforeCompile=sh=>{
    sh.uniforms.uRainWet=rain;
    sh.vertexShader='attribute vec4 aStone; varying vec3 vStone; varying float vFreeboard;\n'+
      sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
        vec3 localStone=mat3(instanceMatrix)*transformed;
        vFreeboard=localStone.y-aStone.x+dot(localStone.xz,aStone.yz);
        vStone=localStone+vec3(9.,21.,5.)*aStone.w;`);
    sh.fragmentShader=MINERAL+sh.fragmentShader.replace('#include <normal_fragment_maps>',FINISH);
  };
  m.customProgramCacheKey=()=> 'river-worn-stone-v1';
  return m;
}

export function buildBoulders(group,obstacles,hash,rain,lite) {
  const material=boulderMaterial(rain), batches=[], sources=[];
  for(let variant=0;variant<FORMS.length;variant++) {
    const items=obstacles.filter(o=>Math.floor(hash(o.seed+3)*FORMS.length)===variant);
    if(!items.length)continue;
    const geo=wornStone(variant,lite);
    const stone=new THREE.InstancedBufferAttribute(new Float32Array(items.length*4),4);
    stone.setUsage(THREE.DynamicDrawUsage);geo.setAttribute('aStone',stone);
    const rocks=new THREE.InstancedMesh(geo,material,items.length);
    rocks.name='river-channel-rocks';rocks.userData.waterObstacle=true;rocks.receiveShadow=true;
    items.forEach((o,i)=>{
      const rand=n=>hash(o.seed+n);
      const base=o.ground-.09-.23*o.r, level=o.y+.04;
      const rise=o.r*(.52+.20*rand(4)), height=level+rise-base;
      const m=new THREE.Matrix4().makeRotationY(rand(5)*Math.PI*2)
        .scale(new THREE.Vector3(o.r*(.98+.18*rand(6)),height,o.r*(.72+.24*rand(7))))
        .setPosition(o.x,base,o.z);
      rocks.setMatrixAt(i,m);
      rocks.setColorAt(i,new THREE.Color(TINT[Math.floor(rand(8)*TINT.length)]).multiplyScalar(.9+.2*rand(9)));
      // The grade used by riverObstacles is encoded by riverSpeed(slope*3).
      const slope=Math.max(0,Math.min(.18,(o.speed-.65)/9));
      stone.setXYZW(i,level-base,slope*o.dx,slope*o.dz,rand(10));
      sources.push({o,base,level,slope,stone,i,geo,m,inverse:m.clone().invert(),
        crest:base+height*geo.boundingBox.max.y,wet:level,next:0,sequence:0});
    });
    rocks.computeBoundingSphere();group.add(rocks);batches.push(rocks);
  }
  return {sources,dispose(){
    for(const mesh of batches){mesh.geometry.dispose();mesh.dispose();}
    material.dispose();
  }};
}
