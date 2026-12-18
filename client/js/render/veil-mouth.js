// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Veil's original anatomy, not a second mouth. The two curved horns are
// part of the porcelain material; the surrounding pleats are in the skin.
// Animate in bind space before Crown skinning, retaining the hand-painted
// colour, normals, UVs and all eight arm roots. Measurements in GLB metres.
import * as T from 'three';
const {sin,cos,hypot,abs,exp,min,max}=Math;
const ease=T.MathUtils.smoothstep;

function region(m,crown){
  const {position:p,normal:n,skinIndex:j,skinWeight:w}=m.geometry.attributes;
  const joint=m.skeleton.bones.indexOf(crown);
  const horn=m.material.name==='Porcelain suckers';
  if(joint<0 || (!horn && m.material.name!=='Papillary skin'))return;
  const pts=[];
  for(let i=0;i<p.count;i++){
    if(j.getX(i)!==joint||w.getX(i)<.999)continue;
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)-.7,r=hypot(x,z);
    if(horn ? r>.235 || y>-1.42 : r>.77 || y>-1.265)continue;
    pts.push({i,x,y,z,r,ny:n.getY(i),nz:n.getZ(i)});
  }
  if(!pts.length)return;
  const from=pts[0].i*3,size=3*(pts.at(-1).i+1)-from;
  return {m,p,n,pts,horn,joint,from,size};
}

export function veilMouth(scene,owner){
  const crown=scene.getObjectByName('Crown'),groups=[];
  scene.traverse(m=>{
    if(!m.isSkinnedMesh)return;
    const g=region(m,crown);
    if(g)groups.push(g);
  });
  const horn=groups.find(g=>g.horn);
  if(!horn)return;
  const jointInverse=horn.m.skeleton.boneInverses[horn.joint];
  const local=new T.Matrix4();
  let weight=0,last,flexed=false;
  return (t,dt)=>{
    const f=owner.diveFish,b=f?.battle;
    const active=b?.kind==='wrap' && !b.dead;
    const tension=!active?0:b.mode==='wind'?.65*ease(b.phase,.18,1):
      b.mode==='rush'?.65+.35*ease(b.phase,0,.7):b.mode==='wrap'?1:0;
    if(!f || last!==f){
      if(last)delete last.oral;
      weight=0;last=f;
    }
    if(!flexed && !tension)return;
    weight+=(tension-weight)*(1-exp(-min(dt,.1)*10));
    if(weight<.001 && !tension)weight=0;
    flexed=!!weight;
    // The final bite closes on the timer, not on an arbitrary loop frame.
    const phase=b?.mode==='wrap'?b.phase:0;
    const clock=5.4*t+.64*sin(2.15*t)+9*phase*phase;
    const open=(.5+.5*sin(clock))**.65*(1-ease(phase,.944,1));
    const draw=weight*(.14+.86*open);
    const pulse=weight*(.51+.49*sin(clock-.86));
    for(const {p,n,pts,horn,from,size} of groups){
      for(const {i,x,y,z,r,ny,nz} of pts){
        if(horn){
          const side=z>0?1:-1;
          const theta=-side*draw*ease(-y,1.435,1.59)*.73;
          const a=cos(theta),s=sin(theta),v=y+1.455,w=z-.12*side;
          p.setXYZ(i,x,-1.455+a*v-s*w-.055*pulse,.7+.12*side+s*v+a*w);
          n.setXYZ(i,n.getX(i),a*ny-s*nz,s*ny+a*nz);
        }else{
          const band=(1-ease(r,.27,.75))*ease(-y,1.265,1.48);
          const k=1+(.42*draw-.063*weight)*band;
          p.setXYZ(i,x*k,y+band*(.054*draw-.019*pulse),.7+z*k);
        }
      }
      for(const attr of horn?[p,n]:[p]){
        attr.clearUpdateRanges();attr.addUpdateRange(from,size);attr.needsUpdate=true;
      }
    }
    if(!f || !flexed){
      if(f)delete f.oral;
      return;
    }
    // Collision follows the actual Crown joint through the authored clip.
    crown.updateWorldMatrix(true,false);
    local.copy(owner.matrixWorld).invert().multiply(crown.matrixWorld).multiply(jointInverse);
    (f.oral??=new T.Vector3()).set(0,-1.635-.055*pulse,.7)
      .applyMatrix4(local).multiplyScalar(1/owner.userData.span);
  };
}
