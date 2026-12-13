// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import * as THREE from 'three';
export const CALM_N = 4, CALM_FADE = 18, CALM_SWELL = 0.35;
export const CALM = { uCalmA: { value: Array.from({ length: CALM_N }, () => new THREE.Vector4()) }, uCalmB: { value: Array.from({ length: CALM_N }, () => new THREE.Vector4()) }, uCalmN: { value: 0 } };
/** The areas: [{ x, z, rot (its frame: x = x + s·cos rot + f·sin rot, z = z − s·sin rot + f·cos rot), s0, s1, f0, f1 }]. */
export function setCalm(list) {
  const n = Math.min(CALM_N, list.length);
  for (let i = 0; i < n; i++) { const a = list[i]; CALM.uCalmA.value[i].set(a.x, a.z, Math.cos(a.rot), Math.sin(a.rot)); CALM.uCalmB.value[i].set((a.s0 + a.s1) / 2, (a.f0 + a.f1) / 2, (a.s1 - a.s0) / 2, (a.f1 - a.f0) / 2); }
  CALM.uCalmN.value = n;
}
/** How sheltered (x, z) is: 0 the open sea … 1 inside a harbour (as swCalm). */
export function calmAt(x, z) {
  let c = 0;
  for (let i = 0; i < CALM.uCalmN.value; i++) {
    const A = CALM.uCalmA.value[i], B = CALM.uCalmB.value[i], dx = x - A.x, dz = z - A.y, s = dx * A.z - dz * A.w, f = dx * A.w + dz * A.z;
    const qs = Math.abs(s - B.x) - B.z, qf = Math.abs(f - B.y) - B.w, q = Math.hypot(Math.max(qs, 0), Math.max(qf, 0)) + Math.min(Math.max(qs, qf), 0);
    const u = Math.min(1, Math.max(0, q / CALM_FADE));
    c = Math.max(c, 1 - u * u * (3 - 2 * u));
  }
  return c;
}


export const BATHY_GLSL = /* glsl */`
uniform highp sampler2DArray uDepthAtlas;
uniform float uDepthTexSize;
uniform vec4 uCalmA[${CALM_N}], uCalmB[${CALM_N}];
uniform int uCalmN;
// how sheltered p is (a harbour: setCalm): 0 the open sea … 1 inside
float swCalm(vec2 p) {
  float c = 0.0;
  for (int i = 0; i < ${CALM_N}; i++) {
    if (i >= uCalmN) break;
    vec4 A = uCalmA[i], B = uCalmB[i];
    vec2 d = p - A.xy; float s = d.x * A.z - d.y * A.w, f = d.x * A.w + d.y * A.z;
    vec2 q = vec2(abs(s - B.x) - B.z, abs(f - B.y) - B.w);
    c = max(c, 1.0 - smoothstep(0.0, ${CALM_FADE.toFixed(1)}, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)));
  }
  return c;
}
// water depth (x) and reef (y: how much of a reef section is under it, 0..1) from the fine map close round the camera
// (2 m), else the wide one (8 m)
float swBorder(vec2 uv) { return min(min(uv.x, uv.y), min(1.0-uv.x, 1.0-uv.y)); }
vec2 swFar(vec2 p) {
  vec2 uv=(p-uDepthRectF.xy)/uDepthRectF.z;
  if(uDepthRectF.w<0.5 || swBorder(uv)<0.0) return vec2(50.0,0.0);
  return texture(uDepthAtlas,vec3((uv*(uDepthRectF.w-1.0)+0.5)/uDepthTexSize,2.0)).rg;
}
vec2 swWide(vec2 p) {
  vec2 uv=(p-uDepthRect.xy)/uDepthRect.z;float edge=swBorder(uv);
  if(uDepthRect.w<0.5 || edge<=0.0) return swFar(p);
  vec2 val=texture(uDepthAtlas,vec3((uv*(uDepthRect.w-1.0)+0.5)/uDepthTexSize,0.0)).rg;
  if(edge>=0.06) return val;
  return mix(swFar(p),val,smoothstep(0.0,0.06,edge));
}
vec2 swMap(vec2 p) {
  vec2 uv=(p-uDepthRectN.xy)/uDepthRectN.z;float edge=swBorder(uv);
  if(uDepthRectN.w<0.5 || edge<=0.02) return swWide(p);
  vec2 val=texture(uDepthAtlas,vec3((uv*(uDepthRectN.w-1.0)+0.5)/uDepthTexSize,1.0)).rg;
  if(edge>=0.08) return val;
  return mix(swWide(p),val,smoothstep(0.02,0.08,edge));
}
float swDepth(vec2 p) { return swMap(p).x; }
// the depth's gradient here (m of depth per m, pointing out to sea), from samples e apart
vec2 swGrad(vec2 p, float e) {
  return vec2(swDepth(p + vec2(e, 0.0)) - swDepth(p - vec2(e, 0.0)), swDepth(p + vec2(0.0, e)) - swDepth(p - vec2(0.0, e))) / (2.0 * e);
}
// the beach's slope here (rise over run), from the wide map's spacing
float swSlope(vec2 p) { return clamp(length(swGrad(p, uDepthRect.z / max(uDepthRect.w - 1.0, 1.0))), 0.006, 0.4); }
`;
