// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { reefMaterial } from './reef-material.js';
import { SPECIES } from './ocean-residents.js';

const reader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export function loadOceanModel(name){
  return reader.loadAsync('/assets/abyss/'+name+'.glb');
}

// The atlas and both silhouettes are shipped together. Populate the existing
// batches atomically: slow or unavailable downloads keep the original animals.
export async function upgradeReef(life){
  const {scene}=await loadOceanModel('lagoon');
  const parts=[];
  for(const name of Object.keys(SPECIES)){
    const close=scene.getObjectByName(name+'_close'),far=scene.getObjectByName(name+'_far');
    for(const m of [close,far]){
      if(!m?.geometry.attributes.uv1 || !m.geometry.attributes.color || !m.material.map)
        throw Error('Invalid reef model: '+name);
    }
    parts.push({name,close,far});
  }
  const atlas=parts[0].close.material.map;
  const mats=new Map();
  for(const {name,close,far} of parts){
    const mesh=life.batches[name],style=mesh.material.uniforms.style.value;
    let mat=mats.get(style);
    if(!mat){
      mat=reefMaterial(life.app.terrain.params.seaLevel,style,life.diver,atlas);
      mats.set(style,mat);
      life.materials.push(mat);
    }
    for(const m of [close,far]){
      const response=new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*2),2);
      m.geometry.setAttribute('response',response.setUsage(THREE.DynamicDrawUsage));
    }
    const distant=new THREE.InstancedMesh(far.geometry,mat,mesh.instanceMatrix.count);
    distant.setColorAt(0,new THREE.Color());
    distant.name='Reef / distant '+name;
    distant.frustumCulled=false;
    distant.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    distant.instanceColor.setUsage(THREE.DynamicDrawUsage);
    distant.count=0;
    life.batches[name+'Far']=distant;
    life.group.add(distant);
    mesh.geometry.dispose();
    mesh.geometry=close.geometry;
    mesh.material=mat;
  }
  parts[0].close.material.dispose();
  life.painted=true;
}
