// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Animate selected vertices in-place, using one set of instance attributes
// per traffic stream. No door meshes, per-vehicle materials or cloned vertex data.
import * as T from 'three';
import { glassBox } from './cabin-glass.js';

export function carMotion(x, front, rear, hubX, hubY, hubZ, cargo = false) {
  const hinges = new T.Vector3(x, front, rear), hub = new T.Vector3(hubX, hubY, hubZ);
  return { hinges, hub, ...articulation(hinges, hub, cargo, false) };
}

// Bus doors translate, do not have hinges and are never used for the
// car-specific sit/pivot animation. Reuse only its instance attributes.
export function transitMotion({ x, y, z }) {
  return articulation(new T.Vector3(), new T.Vector3(x, y, z), false, true);
}

function articulation(hinges, hub, cargo, transit) {
  function install(mat, panes) {
    const base = mat.onBeforeCompile,
      key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + (transit ? '-transit-v1' : cargo ? '-courier-v1' : '-coach-v2');
    mat.onBeforeCompile = (shader, renderer) => {
      base.call(mat, shader, renderer);
      if (shader.uniforms.uGlassBox && panes) shader.uniforms.uGlassBox.value = panes;
      shader.uniforms.uHinges = { value: hinges };
      shader.uniforms.uHub = { value: hub };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `
#include <common>
attribute float aJoint;
attribute vec4 iOpen;
attribute vec2 iTrim;
uniform vec3 uHinges, uHub;
mat2 pivot(float angle){
 float c=cos(angle),s=sin(angle);
 return mat2(c,s,-s,c);
}
float swing(){
 int j=int(aJoint)-1;
 ${cargo ? 'if(j>=2) return iOpen.z*(j==2?-1.72:1.72);' : ''}
 return iOpen[j]*(j==0||j==2 ? -1.18 : 1.18);
}
`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
#include <beginnormal_vertex>
if(aJoint>0.5 && aJoint<4.5) objectNormal.xz=pivot(-swing())*objectNormal.xz;
if(aJoint==5.) objectNormal.xy=pivot(iTrim.x)*objectNormal.xy;
`
        )
        .replace(
          '#include <begin_vertex>',
          `
#include <begin_vertex>
if(aJoint>0.5 && aJoint<4.5){
 vec2 h=vec2((aJoint==1.||aJoint==3.)?uHinges.x:-uHinges.x,aJoint<2.5?uHinges.y:uHinges.z);
 ${cargo ? 'if(aJoint>2.5) h.x=sign(h.x)*.787;' : ''}
 transformed.xz=h+pivot(-swing())*(transformed.xz-h);
}
${cargo ? `
// The fourth channel unlatches the kerbside door before it rolls aft.
if(aJoint==9.){
 transformed.x-=.121*smoothstep(0.,.24,iOpen.w);
 transformed.z-=1.244*smoothstep(.19,1.,iOpen.w);
}` : ''}
${transit ? `
// Both doors stand clear before sliding. The two front leaves telescope
// aft over the wheelhouse; the middle pair slide in opposite directions.
if(aJoint>=10. && aJoint<14.){
 float t = aJoint < 12.0 ? iOpen.x : iOpen.y;
 transformed.x -= (aJoint == 11.0 ? .138 : .078) * smoothstep(0.,.28,t);
 float distanceZ = aJoint == 10.0 ? -.469 : aJoint == 11.0 ? -.921 : aJoint == 12.0 ? -.591 : .591;
 transformed.z+=distanceZ*smoothstep(.22,1.,t);
}` : ''}
// Collapse optional panels as a unit (also in the shadow pass).
if(aJoint==8. && iTrim.y<.5) transformed=vec3(0.);
if(aJoint==5.) transformed.xy=uHub.xy+pivot(iTrim.x)*(transformed.xy-uHub.xy);
`
        )
        .replace(
          '#include <color_vertex>',
          `
#include <color_vertex>
#ifdef USE_COLOR
 if(iTrim.y>0.5){
  if(aJoint==6.) vColor.rgb=iTrim.y>1.5?vec3(.76,.72,.64):vec3(.012,.016,.022);
  if(aJoint==7.) vColor.rgb=iTrim.y>1.5?vec3(.52,.40,.27):vec3(.056,.072,.09);
 }
#endif`
        );
    };
  }
  function bind(mesh) {
    // The cache is also shared with the separate resident renderer.
    const src = mesh.geometry,
      g = new T.BufferGeometry();
    for (const [k, v] of Object.entries(src.attributes)) g.setAttribute(k, v);
    g.setIndex(src.index);
    g.boundingBox = src.boundingBox;
    g.boundingSphere = src.boundingSphere;
    const n = mesh.instanceMatrix.count;
    g.setAttribute('iOpen', new T.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true).setUsage(T.DynamicDrawUsage));
    g.setAttribute('iTrim', new T.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(T.DynamicDrawUsage));
    mesh.geometry = g;
    install(mesh.material, mesh.material.transparent ? glassBox(g) : null);
    mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
    install(mesh.customDepthMaterial);
  }
  function write(mesh, i, doors, steer, style) {
    const { iOpen, iTrim } = mesh.geometry.attributes;
    if (doors) iOpen.setXYZW(i, ...doors);
    else iOpen.setXYZW(i, 0, 0, 0, 0);
    iTrim.setXY(i, steer, style % 3);
    if (!i) {
      iOpen.needsUpdate = true;
      iTrim.needsUpdate = true;
    }
  }
  return { bind, write };
}

// At a distance, opaque glass, body, lenses and wheels become a single
// instance. aJoint here is simply a fixed-colour mask for trim and glazing.
export function distantCar(asset, max, material) {
  const base = material.onBeforeCompile,
    key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-distant';
  material.onBeforeCompile = (shader, renderer) => {
    base.call(material, shader, renderer);
    shader.vertexShader =
      'attribute float aJoint;\n' +
      shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nif (aJoint>0.5) vColor.rgb=color.rgb;');
  };
  const mesh = new T.InstancedMesh(asset.far, material, max);
  mesh.name = 'Distant ' + asset.provenance;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.setColorAt(0, new T.Color());
  return mesh;
}
