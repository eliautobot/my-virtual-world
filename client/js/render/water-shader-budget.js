// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import {ShaderChunk} from 'three';

const MARKER='// water-fragment-budget-v1';
// Worst case after the reductions below: hydraulic state/meta/history (3),
// spectral normals (3), ripple (1), marks/foam (2), inland color/depth (2),
// environment/DFG (2). Reserve one extra unit for driver compatibility.
export const WATER_BUDGET_BASE_SAMPLERS=14;

const replaceRequired=(source,from,to)=>{
 if(!source.includes(from))throw new Error('Water sampler budget shader contract changed: '+from.slice(0,60));
 return source.replace(from,to);
};

/**
 * Apply after the inland material and its underwater pass.
 * Idempotent for one compiled shader; no material/global uniforms are mutated.
 * 16-unit WebGL2 devices retain physical height and fine spectral normals. Only
 * spectral foam becomes vertex-interpolated and underwater capture uses the
 * existing rim/Snell fallback. Larger contexts retain their original shaders.
 * Three supplies light counts AFTER onBeforeCompile, so preprocessor guards
 * reserve actual gobo/shadow/LTC samplers instead of guessing scene lighting.
 */
export function applyWaterShaderBudget(shader,renderer){
 const limit=renderer?.capabilities?.maxTextures;
 if(!Number.isFinite(limit)||limit>16||shader.fragmentShader.includes(MARKER))return shader;
 // WebGL2 guarantees at least 16 fragment units. Never silently emit an
 // unsupported lower-capability variant whose mandatory resources cannot fit.
 if(limit<16)throw new Error('Inland water requires 16 fragment texture units');
 let fragment=shader.fragmentShader,vertex=shader.vertexShader;
 if(fragment.includes('vec3 ocDisp(')){
  // Displacement alpha stores real spectral foam too. Moving only ocDisp's
  // coordinate lookup would leave its samplers live through ocSurf! Sample
  // that alpha in the vertex stage using the already-produced wave coordinate.
  const varying='varying vec3 vWaterBudgetFoam;\n';
  const foam='vec3(textureLod(uOcD0,sampleP/uOcL.x,0.).w,textureLod(uOcD1,sampleP/uOcL.y,0.).w,textureLod(uOcD2,sampleP/uOcL.z,0.).w)';
  vertex=varying+replaceRequired(vertex,'vSampleP=sampleP;','vSampleP=sampleP;\nvWaterBudgetFoam='+foam+';');
  fragment=fragment.replace(/vec3 ocDisp\(vec2 p, float px\) \{[\s\S]*?\n\}/,'');
  fragment=replaceRequired(fragment,'uniform highp sampler2D uOcD0, uOcD1, uOcD2, uOcN0, uOcN1, uOcN2;',
   'uniform highp sampler2D uOcN0, uOcN1, uOcN2;');
  fragment=replaceRequired(fragment,'sampleP-=ocDisp(sampleP,px).xz;','sampleP=vSampleP;');
  fragment=replaceRequired(fragment,'foam = texture(uOcD0, p / uOcL.x).w + texture(uOcD1, p / uOcL.y).w * w1;',
   'foam = vWaterBudgetFoam.x + vWaterBudgetFoam.y * w1;');
  fragment=replaceRequired(fragment,'foam += texture(uOcD2, p / uOcL.z).w * w2 * 0.5;',
   'foam += vWaterBudgetFoam.z * w2 * 0.5;');
  fragment=varying+fragment;
 }
 // Preserve actual underside orientation, Snell's window, ripples, fog and
 // tone mapping; only omit the additional above-water capture sampler.
 fragment=fragment.replace('uniform sampler2D uAbove;','')
  .replace(/    if \(uAboveOn > 0\.5 && dot\(uwT, uwT\) > 0\.0\) \{[\s\S]*?\n    \}/,
   '    // Budget variant retains uwRim, the existing no-capture fallback.');

 const room=limit-WATER_BUDGET_BASE_SAMPLERS;
 const guards=`${MARKER}
#ifdef USE_SHADOWMAP
 #define WATER_BUDGET_SHADOWS (NUM_SUN_LIGHT_SHADOWS + NUM_DIR_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS + NUM_POINT_LIGHT_SHADOWS)
#else
 #define WATER_BUDGET_SHADOWS 0
#endif
#if NUM_RECT_AREA_LIGHTS > 0
 #define WATER_BUDGET_LTC 2
#else
 #define WATER_BUDGET_LTC 0
#endif
#if (WATER_BUDGET_SHADOWS + NUM_SPOT_LIGHT_MAPS + WATER_BUDGET_LTC) > ${room}
 // Keep direct illumination; shed only optional shadow/gobo texture reads.
 #undef USE_SHADOWMAP
 #define WATER_BUDGET_SPOT_MAPS 0
#else
 #define WATER_BUDGET_SPOT_MAPS NUM_SPOT_LIGHT_MAPS
#endif
`;
 // NUM_* tokens are substituted by WebGLProgram before GLSL preprocessing,
 // not preprocessor defines: never try to #undef/redefine NUM_SPOT_LIGHT_MAPS.
 for(const chunk of ['shadowmap_pars_fragment','lights_fragment_begin'])
  fragment=replaceRequired(fragment,`#include <${chunk}>`,ShaderChunk[chunk].replace(/\bNUM_SPOT_LIGHT_MAPS\b/g,'WATER_BUDGET_SPOT_MAPS'));
 shader.vertexShader=vertex;shader.fragmentShader=guards+fragment;
 return shader;
}
