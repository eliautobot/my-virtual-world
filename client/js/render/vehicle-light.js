// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Common to locally driven cars, traffic, parked cars and residents.
// Three offsets a shadow lookup along the authored vertex normal. Thin,
// two-sided panels have normals on both sides of the shell. An offset INTO
// the body makes the sun repeatedly shadow its own paint as the grid moves.
// Orient the offset toward the sun. Keep the extra depth clearance smaller
// than one road shadow texel on Medium/High and bounded on wide city shots.
const stableSun = `
#include <shadowmap_vertex>
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  mat4 roadSun = directionalShadowMatrix[0];
  vec3 roadDepth = vec3(roadSun[0].z, roadSun[1].z, roadSun[2].z);
  float roadBias = directionalLightShadows[0].shadowNormalBias;
  if (dot(roadDepth,shadowWorldNormal)>0.) {
    vDirectionalShadowCoord[0] = roadSun * (worldPosition - vec4(shadowWorldNormal*roadBias,0.));
  }
  vDirectionalShadowCoord[0].z -= length(roadDepth)*min(.09,roadBias*.8);
#endif`;

export function roadShadows(mesh, shadows, detail = false) {
  const mat = mesh.material;
  // Only the continuous body and rolling tyres cast. Tiny cabin switches,
  // louvres and trim receive shade without drawing a second broken shadow
  // through the shell. No extra pass, samples, textures or per-frame work.
  mesh.castShadow = !!shadows && !detail && !mat.transparent;
  mesh.receiveShadow = true;
  mesh.userData.smallCaster = true;
  const base = mat.onBeforeCompile,
    key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function (shader, renderer) {
    base.call(this, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('#include <shadowmap_vertex>', stableSun);
  };
  mat.customProgramCacheKey = () => key + '-road-shadow-1';
  mat.needsUpdate = true;
}

// A queued or parked car repeatedly crossing a single cutover swaps the glass,
// paint and wheels every other frame. Keep the choice on its existing record,
// not on reuse-prone instance slots. Do not allocate a second vehicle registry.
export function distantBody(record, d2, cutoff, riding = false) {
  const edge = cutoff + (record?.vehicleFar === undefined ? 0 : record.vehicleFar ? -2 : 2);
  const far = !riding && d2 > edge * edge;
  if (record) record.vehicleFar = far;
  return far;
}
