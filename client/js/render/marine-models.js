// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { cephalopod } from './cephalopod.js';
import { veilMouth } from './veil-mouth.js';
import { marineMotion } from './marine-motion.js';
import { loadOceanModel } from './reef-studio.js';
import { createGiant } from './abyss-creatures.js';
import { GIANTS } from './abyss-ecology.js';
import { wetSkin } from './animal-light.js';

// One resident per giant species close enough to see. A failed or
// unsupported download retains the original fully animated local rig.
export function marineModel(kind,compact){
  const o=new THREE.Group(),info=GIANTS[kind],state=o.userData;
  o.name=info.name;
  state.span=info.span;
  state.ready=false;
  o.visible=false;
  const signal={value:0};
  const name=kind+(compact?'-compact':'');
  state.loading=loadOceanModel(name).then(({scene,animations})=>{
    const motion=marineMotion(scene,animations);
    const box=new THREE.Box3();
    let size=0,parts=0;
    scene.traverse(m=>{
      if(!m.isSkinnedMesh)return;
      const g=m.geometry;
      if(!g.boundingBox)g.computeBoundingBox();
      box.union(g.boundingBox);
      parts++;
      wetSkin(m.material,null,signal);
      // Skinned bounds normally force an expensive CPU skin pass. The
      // sphere includes curled and straight tip positions at all times.
      m.boundingSphere=new THREE.Sphere(new THREE.Vector3(),info.span*.86);
      m.castShadow=false;
    });
    size=kind==='squid'?box.max.z-box.min.z:box.max.x-box.min.x;
    if(!parts || !Number.isFinite(size) || size<1)throw Error('Invalid marine rig');
    state.span=size;
    state.detail=name;
    state.weights=motion.weights;
    const soft=cephalopod(kind,o,scene);
    const beak=kind==='octopus'?veilMouth(scene,o):null;
    state.animate=(t,interest,dt,mode,rate,pose,atlas,tracking)=>{
      signal.value=interest;
      soft?.restore();
      motion.update(dt,mode,interest,rate);
      if(soft && pose)soft.move(t,interest,dt,pose,atlas,tracking);
      beak?.(t,dt);
    };
    o.add(scene);
    state.ready=true;
  }).catch(error=>{
    console.warn('Using built-in '+kind+' after a model load problem.',error);
    const original=createGiant(kind);
    // The local rig splits its emissive organs into an unlit second
    // material. Only the skin receives exterior illumination.
    original.traverse(m=>{
      if(!m.isSkinnedMesh)return;
      for(const mat of m.material)if(mat.isMeshStandardMaterial){
        mat.emissive.setScalar(0);
        wetSkin(mat,null,signal);
      }
    });
    state.span=original.userData.span;
    state.animate=(t,interest)=>{
      signal.value=interest;
      original.userData.animate(t,interest);
    };
    state.detail='local';
    state.ready=true;
    o.add(original);
  });
  return o;
}
