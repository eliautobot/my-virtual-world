// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
import { marineMotion } from './marine-motion.js';
import { loadOceanModel } from './reef-studio.js';
import { createGiant } from './abyss-creatures.js';
import { GIANTS } from './abyss-ecology.js';
import { marine,caustics } from './reef-light.js';

// Keep Blender's actual albedo, normals and eye materials. The diver's
// beam must reveal surface relief, not just brighten a flat silhouette.
function wetSkin(mat,signal){
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,marine,{uAlert:signal});
    shader.fragmentShader=caustics+'\nuniform float uAlert;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 wp=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
        vec3 V=normalize(vViewPosition);
        float dist=length(vViewPosition);
        float lit=headlamp(wp);
        vec3 Nw=transpose(mat3(viewMatrix))*normal;
        float up=.48+.49*Nw.y;
        float rim=pow(1.-clamp(dot(normal,V),0.,1.),3.);
        float warm=smoothstep(73.,102.,-wp.y)*smoothstep(-.3,.44,cos(wp.x*.031+wp.z*.03));
        vec3 edge=mix(vec3(.055,.29,.51),vec3(.75,.21,.064),warm);
        float key=max(0.,dot(normal,normalize(V+vec3(-.53,.42,0.))));
        float gloss=pow(max(0.,dot(normal,normalize(V+vec3(.14,.17,0.)))),mix(118.,18.,roughnessFactor));
        vec3 skin=diffuseColor.rgb*mix(vec3(1.),vec3(1.23,.78,.61),uAlert);
        vec3 ambient=skin*(vec3(.053,.16,.24)*(.3+up)+edge*.35*(1.-up));
        vec3 beam=lit*(skin*(.35+1.65*key)+gloss*(.055+.33*(1.-roughnessFactor)));
        outgoingLight=outgoingLight*(vec3(.24,.32,.45)+lit*.52)+ambient+beam+
          edge*rim*(.18+.33*up)+totalEmissiveRadiance*.52;
        outgoingLight*=mix(vec3(.76,.83,.93),vec3(1.),exp(-.045*dist));
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey=()=> 'abyss:beam:1';
}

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
      wetSkin(m.material,signal);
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
    state.animate=(t,interest,dt,mode,rate)=>{
      signal.value=interest;
      motion.update(dt,mode,interest,rate);
    };
    o.add(scene);
    state.ready=true;
  }).catch(error=>{
    console.warn('Using built-in '+kind+' after a model load problem.',error);
    const original=createGiant(kind);
    state.span=original.userData.span;
    state.animate=original.userData.animate;
    state.detail='local';
    state.ready=true;
    o.add(original);
  });
  return o;
}
