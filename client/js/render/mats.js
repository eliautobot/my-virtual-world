// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared materials + GLSL snippets: furniture/object material (per-vertex colour + flags, instanced tint, emissive
// screens/lamps/neon), floor-zone material (procedural finishes), city ground material (roads + blocks), depth
// materials for cutaway, and the occluder fade (screen-door dither between the camera and the focused building).
import { receiveGlow } from './underglow.js';
import * as THREE from 'three';
import { GU } from './scene.js';
import { LIGHT, ROOM_PARS, indoorFill, indoorShade, streetLit } from './light.js';
import { SURFACE } from './surface-codes.js';

export const GLSL = /* glsl */`
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float h31(vec3 p3) { p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return vnoise(p) * .5 + vnoise(p * 2.03 + 1.7) * .3 + vnoise(p * 4.11 + 3.1) * .2; }
float pInt(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x) - a, 0., b - a); }
float pulseAA(float x, float a, float b, float w) { w = max(w, 1e-4); return (pInt(x + .5 * w, a, b) - pInt(x - .5 * w, a, b)) / w; }
float bayer4(vec2 p) {
  ivec2 q = ivec2(mod(p, 4.0));
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[q.x + q.y * 4]) + 0.5) / 16.0;
}
uniform vec4 uFade; uniform vec3 uCamP; uniform float uFocusB, uInB;
bool fadeOut(vec3 wp, float b) {
  if (abs(b - uInB) < 0.5) return true;   // the camera is inside it: its walls (drawn from outside only) are gone, so is the rest
  if (uFade.w <= 0.0 || abs(b - uFocusB) < 0.5) return false;
  vec3 ab = uFade.xyz - uCamP; float L2 = dot(ab, ab);
  if (L2 < 4.0) return false;
  float t = dot(wp - uCamP, ab) / L2;
  if (t < 0.0 || t > 0.97) return false;
  float d = length(wp - (uCamP + ab * t));
  float R = uFade.w * mix(0.3, 1.0, t);
  if (d > R) return false;
  return bayer4(gl_FragCoord.xy) < smoothstep(R, R * 0.5, d) * 0.92;
}
`;
export const WP_VERT = `{ vec4 w4 = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
w4 = instanceMatrix * w4;
#endif
#ifdef USE_BATCHING
w4 = batchingMatrix * w4;
#endif
vWP = (modelMatrix * w4).xyz; }`;

export function commonUniforms(sh) {
  Object.assign(sh.uniforms, {
    uNight: GU.uNight, uTime: GU.uTime, uFocusB: GU.uFocusB, uCutY: GU.uCutY, uFade: GU.uFade, uCamP: GU.uCamP, uInB: GU.uInB, uBeat: GU.uBeat, uBeatOn: GU.uBeatOn,
    uLightMap: GU.uLightMap, uLightRect: GU.uLightRect, uLightMap2: GU.uLightMap2, uLightRect2: GU.uLightRect2, uIndoor: GU.uIndoor, uHour: GU.uHour,
    uRoom: GU.uRoom, uRoomMap: GU.uRoomMap, uRoomXf: GU.uRoomXf, uRoomBox: GU.uRoomBox,   // (the floor looked into: render/light.js)
  });
}
/**
 * Surface finishes (an object's colour flags, emit 13…20: SURFACE below): the material of a face drawn from where it is
 * in the world — brick courses, ashlar blocks, slates, paving flags, a mown lawn, foliage, oak grain, gravel — on any
 * face of any piece, whatever its direction (its plane from the screen-space derivatives of its world position). Each
 * fades to its own average where the screen can't show its joints (no shimmer far away), and a broad variation stays so
 * a wall is never one flat colour. rough: the face's roughness.
 */
export { SURFACE };   // (its codes: ./surface-codes.js)
const SURFACE_GLSL = /* glsl */`
vec3 surfaceFinish(vec3 c, float kind, vec3 wp, inout float rough) {
  vec3 n = normalize(cross(dFdx(wp), dFdy(wp)));
  bool horiz = abs(n.y) > 0.72;
  vec2 t = normalize(vec2(-n.z, n.x) + vec2(1e-5, 0.0));
  vec2 p = horiz ? wp.xz : vec2(dot(wp.xz, t), wp.y);
  float aw = max(fwidth(p.x), fwidth(p.y)) + 1e-5;
  float broad = 0.94 + 0.12 * vnoise(p * 0.31 + n.xz * 7.0);
  if (kind < 13.5) {   // brick, English running bond: 24 × 8 cm courses, lime mortar
    vec2 q = vec2(p.x / 0.24, p.y / 0.08); float row = floor(q.y); q.x += mod(row, 2.0) * 0.5;
    vec2 cell = floor(q), f = fract(q); float vis = 1.0 - smoothstep(0.005, 0.02, aw);
    float j = min(min(f.x, 1.0 - f.x) * 0.24, min(f.y, 1.0 - f.y) * 0.08);
    float mortar = (1.0 - smoothstep(0.004, 0.009 + aw * 0.8, j)) * vis;
    float tone = 0.84 + 0.3 * h21(cell) + 0.08 * (vnoise(p * 14.0) - 0.5);
    vec3 b = c * broad * mix(1.0, tone, vis);
    b *= mix(1.0, 0.9 + 0.2 * step(0.92, h21(cell + 5.3)), vis);   // (a few darker, burnt headers)
    rough = 0.93;
    return mix(b, vec3(0.42, 0.38, 0.32), mortar * 0.85);
  }
  if (kind < 14.5) {   // ashlar: dressed stone blocks, 90 × 42 cm, fine joints
    vec2 q = vec2(p.x / 0.9, p.y / 0.42); float row = floor(q.y); q.x += h11(row * 1.7) * 0.6;
    vec2 cell = floor(q), f = fract(q); float vis = 1.0 - smoothstep(0.01, 0.045, aw);
    float j = min(min(f.x, 1.0 - f.x) * 0.9, min(f.y, 1.0 - f.y) * 0.42);
    float joint = (1.0 - smoothstep(0.003, 0.008 + aw * 0.7, j)) * vis;
    vec3 b = c * broad * mix(1.0, 0.93 + 0.12 * h21(cell) + 0.05 * (vnoise(p * 6.0) - 0.5), vis);
    rough = 0.86;
    return b * (1.0 - 0.32 * joint);
  }
  if (kind < 15.5) {   // slate: courses 20 cm deep, slates 30 cm wide, each a shade of its own; a shadow under each course
    float y = horiz ? p.y : p.y; vec2 q = vec2(p.x / 0.3, y / 0.2); float row = floor(q.y); q.x += mod(row, 2.0) * 0.5;
    vec2 cell = floor(q), f = fract(q); float vis = 1.0 - smoothstep(0.008, 0.03, aw);
    float edge = (1.0 - smoothstep(0.0, 0.08 + aw * 6.0, f.y)) * vis, side = (1.0 - smoothstep(0.0, 0.006 + aw, min(f.x, 1.0 - f.x) * 0.3)) * vis;
    vec3 b = c * broad * mix(1.0, 0.8 + 0.34 * h21(cell), vis);
    rough = 0.58;
    return b * (1.0 - 0.38 * edge) * (1.0 - 0.25 * side);
  }
  if (kind < 16.5) {   // paving flags: 75 × 50 cm, laid in courses
    vec2 q = vec2(p.x / 0.75, p.y / 0.5); float row = floor(q.y); q.x += h11(row) * 0.7;
    vec2 cell = floor(q), f = fract(q); float vis = 1.0 - smoothstep(0.008, 0.035, aw);
    float j = min(min(f.x, 1.0 - f.x) * 0.75, min(f.y, 1.0 - f.y) * 0.5);
    float joint = (1.0 - smoothstep(0.004, 0.01 + aw, j)) * vis;
    vec3 b = c * broad * mix(1.0, 0.9 + 0.16 * h21(cell) + 0.06 * (fbm(p * 3.0) - 0.5), vis);
    rough = 0.9;
    return b * (1.0 - 0.35 * joint);
  }
  if (kind < 17.5) {   // a mown lawn: stripes two and a half metres wide, the grass's own grain
    float s = mod(floor(dot(wp.xz, vec2(0.7071, 0.7071)) / 2.5), 2.0);
    float vis = 1.0 - smoothstep(0.02, 0.12, aw);
    rough = 1.0;
    return c * (0.95 + 0.1 * s) * (0.9 + 0.16 * fbm(wp.xz * 0.6)) * mix(1.0, 0.92 + 0.14 * vnoise(wp.xz * 9.0), vis);
  }
  if (kind < 18.5) {   // foliage: clipped leaves, light and shade, a few gaps of dark
    vec2 r = p * 4.2 + n.xz * 3.0; float v = fbm(r), d = vnoise(r * 2.6);
    float vis = 1.0 - smoothstep(0.02, 0.09, aw);
    rough = 1.0;
    return c * (0.7 + 0.55 * mix(0.5, v, vis)) * mix(1.0, 0.85 + 0.3 * smoothstep(0.25, 0.7, d), vis) * vec3(1.0, 1.0 + 0.06 * (v - 0.5), 1.0);
  }
  if (kind < 19.5) {   // oak: its grain along the board (up a post or a panel, along a rail or a top)
    vec2 g = horiz ? wp.xz : vec2(p.x, p.y * 0.08);
    float vis = 1.0 - smoothstep(0.004, 0.02, aw);
    float grain = sin(g.x * 42.0 + vnoise(g * vec2(1.3, 9.0)) * 7.0) * 0.5 + 0.5;
    rough = 0.6;
    return c * (0.92 + 0.1 * vnoise(p * 0.8)) * mix(1.0, 0.86 + 0.2 * grain, vis);
  }
  // gravel: a crunch of small stones
  float vis = 1.0 - smoothstep(0.004, 0.02, aw);
  rough = 1.0;
  return c * broad * mix(1.0, 0.78 + 0.42 * h21(floor(p * 36.0)), vis) * (0.95 + 0.1 * fbm(p * 2.0));
}
`;
export const FRAG_PARS = `uniform float uNight, uTime, uCutY, uIndoor, uHour, uBeat, uBeatOn; uniform sampler2D uLightMap, uLightMap2; uniform vec4 uLightRect, uLightRect2; varying vec3 vWP;
${GLSL}
${SURFACE_GLSL}
float lampMap(sampler2D m, vec4 r, vec2 p) { vec2 q = (p - r.xy) / r.zw; if (q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1.) return 0.; return texture2D(m, q).r; }
// the street lamps' light on whatever is under them: the city's (render/city.js) and the island roads' (render/island-roads.js)
float lampLight(vec3 wp) { return lampMap(uLightMap, uLightRect, wp.xz) + lampMap(uLightMap2, uLightRect2, wp.xz); }
`;
// The room's light (render/light.js) for a material drawn on the floor looked into, with the new light only: every other
// shader's text stays as it was, so a browser that compiled it before (its GPU shader cache) has it at once.
export const roomPars = indoor => indoor && LIGHT.on ? ROOM_PARS : '';

// Native indoor surfaces, in item space so the grain rotates with the piece. Subpixel detail
// falls away before it can shimmer. The distant street batches use the baked colours only.
const OBJECT_GLSL = /* glsl */`
varying vec3 vItem;
vec3 itemFinish(vec3 c, float kind, inout float rough) {
  vec3 dx = dFdx(vItem), dy = dFdy(vItem);
  vec3 n = abs(cross(dx,dy));
  vec2 p = n.y > max(n.x,n.z) ? vItem.xz : vec2(n.x > n.z ? vItem.z : vItem.x, vItem.y);
  float widthM = max(length(dx),length(dy));
  float vis = 1.0-smoothstep(.002,.019,widthM);
  if (kind < 21.5) { // sawn veneer with bowed, tapering growth lines
    rough = .52;
    if (vis == 0.) return c;
    vec2 g = p*vec2(1.7,19.);
    float v = vnoise(g);
    float ring = sin(g.y*5. + 5.*v + 2.*vnoise(g*.28));
    return c*(1. + vis*(.23*(v-.5) + .085*ring));
  }
  if (kind < 22.5) { // satin metal
    rough = .31;
    return c * (1. + .105*vis*(vnoise(p*vec2(5.,170.))-.5));
  }
  if (kind < 23.5) { rough = .39; return c; } // powder coat
  rough = .92;
  float weave = (1.-smoothstep(.0009,.0035,widthM))*sin(p.x*860.)*sin(p.y*860.);
  return c*(1. + .1*weave + .15*vis*(vnoise(p*93.)-.5));
}
`;

/**
 * Object material. Geometry attribute aC = (linear rgb, flags): flags = tint(1) + emit*2
 * (emit 1 screen, 2 lamp (night), 3 neon, 4 animated disco, 5 chase (marquee bulbs running), 6 cycling colours …;
 * 13…24: a surface finish instead — SURFACE: brick, ashlar, slate, paving flags, lawn, foliage, oak, gravel, veneer, satin, enamel, linen).
 * Tint multiplies by the instance colour.
 * withB: geometry has attribute aB (building index) -> hidden when that building is focused (roof details).
 */
export function makeFurnMat({ glass = false, withB = false, fade = false, lit = false, indoor = false, doorTex = null } = {}) {
  const item = indoor && !glass;
  const m = glass
    ? new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.35, depthWrite: false })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    commonUniforms(sh);
    if (doorTex) sh.uniforms.uDoorTex = { value: doorTex };   // building details: door handles slide with their entrance's doors
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
${item ? 'varying vec3 vItem;' : ''}attribute vec4 aC; varying vec4 vFC; varying vec3 vWP;${withB ? ' attribute float aB; varying float vBi;' : ''}${doorTex ? ' attribute vec2 aH; uniform sampler2D uDoorTex;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${doorTex ? '\nif (aH.x != 0.0 || aH.y != 0.0) transformed.xz += aH * texelFetch(uDoorTex, ivec2(int(mod(aB, 256.0)), int(aB / 256.0)), 0).r;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
${item ? 'vItem = position;' : ''}vFC = aC; ${WP_VERT}${withB ? ' vBi = aB;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec4 vFC;${withB ? ' varying float vBi;' : ''}
${FRAG_PARS}${roomPars(indoor)}${item ? OBJECT_GLSL : ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${withB ? 'if (abs(vBi - uFocusB) < 0.5 && vWP.y > uCutY + 0.02) discard;' : ''}
${fade ? `if (fadeOut(vWP, ${withB ? 'vBi' : '-3.0'})) discard;` : ''}`)
      .replace('#include <color_fragment>', `
float fFlags = vFC.w; float fTint = mod(fFlags + 0.01, 2.0); float fEmit = floor(fFlags * 0.5 + 0.01);
vec3 fBase = vFC.rgb; float fRough = -1.0;
#ifdef USE_COLOR
if (fTint > 0.5) fBase *= vColor.rgb;
#endif
if (fEmit > 20.5) { ${item ? 'fBase = itemFinish(fBase, fEmit, fRough);' : ''} fEmit = 0.0; }
else if (fEmit > 12.5) { fBase = surfaceFinish(fBase, fEmit, vWP, fRough); fEmit = 0.0; }   // (a surface finish: SURFACE)
diffuseColor.rgb *= fBase;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (fEmit > 0.5) {
  if (fEmit < 1.5) totalEmissiveRadiance += fBase * (0.5 + 0.55 * uNight);
  else if (fEmit < 2.5) totalEmissiveRadiance += fBase * (0.06 + 2.4 * uNight);
  else if (fEmit < 3.5) totalEmissiveRadiance += fBase * (0.55 + 1.7 * uNight);
  else if (fEmit < 4.5) { float fl = 0.5 + 0.5 * sin(uTime * 4.0 + dot(floor(vWP.xz * 1.14), vec2(1.7, 2.3))); totalEmissiveRadiance += fBase * fl * (0.8 + 1.3 * uNight); }
  else if (fEmit < 5.5) { float ch = step(0.5, fract(uTime * 1.6 + (vWP.x + vWP.y + vWP.z) * 5.5)); totalEmissiveRadiance += fBase * (0.25 + 0.95 * ch) * (0.8 + 1.2 * uNight); }   // chase: bulbs running
  else if (fEmit < 6.5) { vec3 hue = 0.5 + 0.5 * cos(6.28318 * (fract(uTime * 0.07 + (vWP.x + vWP.z) * 0.035) + vec3(0.0, 0.33, 0.67))); diffuseColor.rgb = hue * 0.35; totalEmissiveRadiance += hue * (0.75 + 1.3 * uNight); }   // cycle: through the colours
  else if (fEmit < 7.5) { diffuseColor.a *= uNight * 0.6; totalEmissiveRadiance += fBase * 1.5 * uNight; }   // a beam, a glow: light in the air, only after dark
  else if (fEmit < 8.5) { vec3 hue = 0.5 + 0.5 * cos(6.28318 * (fract(uTime * 0.09 + (vWP.x - vWP.z) * 0.05) + vec3(0.0, 0.33, 0.67))); hue = pow(hue, vec3(1.6)); diffuseColor.rgb = hue * 0.3; totalEmissiveRadiance += hue * fBase * (0.45 + 0.5 * uNight); }   // a soft cycle: deep colours that stay colours by night (LED floors, video walls)
  else if (fEmit < 9.5) { float bf = uBeatOn > 0.5 ? pow(1.0 - fract(uBeat), 3.0) : 0.35 + 0.35 * sin(uTime * 2.5); totalEmissiveRadiance += fBase * (0.18 + 1.9 * bf) * (0.7 + 1.1 * uNight); }   // on the beat: a flash with every beat of the music playing here (a strobe, a podium's ring)
  else if (fEmit < 10.5) { float k = h21(floor(vWP.xz * 1.14) + 3.1); float lit = uBeatOn > 0.5 ? step(fract(k * 3.7 + floor(uBeat) * 0.381), 0.3) * pow(1.0 - fract(uBeat), 1.4) : 0.5 + 0.5 * sin(uTime * 4.0 + k * 6.28); totalEmissiveRadiance += fBase * (0.12 + 1.9 * lit) * (0.8 + 1.2 * uNight); }   // with the beat: tiles lit a different few at each beat (an LED dance floor)
  else if (fEmit < 11.5) { vec3 hue = pow(0.5 + 0.5 * cos(6.28318 * (fract(uTime * 0.025 + (vWP.x + vWP.z) * 0.012 + vWP.y * 0.02) + vec3(0.0, 0.33, 0.67))), vec3(2.2)); hue /= max(max(hue.r, hue.g), max(hue.b, 1e-3)); diffuseColor.rgb = mix(diffuseColor.rgb, hue * 0.25, uNight); totalEmissiveRadiance += hue * (0.03 + 1.7 * uNight); }   // architecture: its own pale metal by day; after dark a light drifting slowly through the colours along a building's edges
  else { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.22, 0.12), uNight); totalEmissiveRadiance += vec3(1.0, 0.7, 0.36) * (0.02 + 1.5 * uNight); }   // a window lit after dark: its own glass by day, warm lamplight within after dark
}
${lit ? streetLit('1.6', indoor) : ''}
${indoor ? indoorFill() : ''}`);
    if (indoor) sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', indoorShade());
    if (!glass) sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
if (fRough > 0.0) roughnessFactor = fRough; else if (fEmit > 0.5) roughnessFactor = 0.35;`);
  };
  // Only moving doors declare aH and a texture sampler. Static fronts may
  // otherwise reuse that shader and read an unbound sampler on the first frame.
  m.customProgramCacheKey = () => `mvw-furn-${glass}-${withB}-${fade}-${lit}-${indoor}${indoor ? LIGHT.on : ''}${doorTex ? '-door' : ''}`;
  return m;
}

/** Depth material for merged building geometry (attribute aB). cut: hide above uCutY for the focused building; all: hide it completely. */
export function makeBDepthMat(mode = 'cut') {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    commonUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aB; varying float vBi; varying vec3 vWP;')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvBi = aB; ${WP_VERT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFocusB, uCutY; varying float vBi; varying vec3 vWP;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (abs(vBi - uFocusB) < 0.5 ${mode === 'cut' ? '&& vWP.y > uCutY + 0.02' : ''}) discard;`);
  };
  m.customProgramCacheKey = () => 'mvw-bdepth-' + mode;
  return m;
}

/** Floor finishes. Attributes: aPat (pattern id), aFC (linear rgb), aL (local metres). */
export function makeFloorMat({ lit = true, indoor = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 });
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1;
  m.onBeforeCompile = (sh) => {
    commonUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPat; attribute vec3 aFC; attribute vec2 aL; varying float vPat; varying vec3 vFCol; varying vec2 vL; varying vec3 vWP;')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvPat = aPat; vFCol = aFC; vL = aL; ${WP_VERT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vPat; varying vec3 vFCol; varying vec2 vL;\n${FRAG_PARS}${roomPars(indoor)}`)
      .replace('#include <color_fragment>', `
vec2 p = vL; vec3 c = vFCol; float fr = 0.8; float pat = vPat;
float aw = max(fwidth(p.x), fwidth(p.y));
if (pat > 7.5) {
  // chequered marble: black and cream squares of 60 cm set on the diagonal, a fine joint, the stone's veins
  vec2 q = vec2(p.x + p.y, p.x - p.y) * (0.7071 / 0.6); vec2 cell = floor(q), g = fract(q);
  float k = mod(cell.x + cell.y, 2.0), vis = 1.0 - smoothstep(0.02, 0.08, aw);
  float v = fbm(p * 1.3 + fbm(p * 0.6) * 2.2);
  vec3 cream = c * (0.95 + 0.07 * v - 0.1 * smoothstep(0.03, 0.0, abs(v - 0.55)));
  vec3 black = vec3(0.1, 0.094, 0.085) * (1.0 + 0.4 * v) + vec3(0.12, 0.11, 0.1) * smoothstep(0.025, 0.0, abs(v - 0.5));
  c = mix(cream, black, mix(0.5, k, vis));
  float e = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y));
  c *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.012 + aw * 2.0, e)) * vis;
  fr = mix(0.42, 0.82, k * vis);   // (honed, not a mirror: the dark squares don't take the sky's colour)
} else if (pat > 6.5) {
  // the arcade carpet: dark pile, and on a 0.55 m grid neon rings, dots and four-point stars, each its own colour
  vec2 q = p / 0.55, cell = floor(q), f = fract(q) - 0.5 - (vec2(h21(cell + 3.1), h21(cell + 7.7)) - 0.5) * 0.36;
  float r = h21(cell), r2 = h21(cell + 17.0), d = length(f), aa = 0.012 + aw * 2.5;
  float ring = 1.0 - smoothstep(0.0, aa, abs(d - 0.11 - 0.07 * r) - 0.012);
  float dotm = 1.0 - smoothstep(0.045, 0.045 + aa, d);
  float star = 1.0 - smoothstep(0.0, aa, min(abs(f.x) * (1.0 + 9.0 * abs(f.y)), abs(f.y) * (1.0 + 9.0 * abs(f.x))) - 0.014);
  star *= 1.0 - smoothstep(0.12, 0.16, d);
  float shape = r < 0.38 ? ring : r < 0.68 ? dotm : r < 0.86 ? star : 0.0;
  vec3 neon = r2 < 0.34 ? vec3(0.05, 0.75, 0.95) : r2 < 0.67 ? vec3(0.95, 0.12, 0.62) : vec3(0.98, 0.8, 0.12);
  c *= 0.86 + 0.16 * fbm(p * 7.0) * (1.0 - smoothstep(0.02, 0.08, aw));
  c = mix(c, neon, shape * 0.92 * (1.0 - smoothstep(0.03, 0.1, aw)));
  fr = 0.95;
} else if (pat < 1.5) { c *= 0.9 + 0.18 * fbm(p * 6.0) * (1.0 - smoothstep(0.02, 0.08, aw)) + 0.06 * vnoise(p * 1.3); fr = 0.97; }
else if (pat < 2.5) {
  float row = floor(p.y / 0.19); float off = h11(row + 3.0) * 1.3; float col = floor((p.x + off) / 1.3);
  c *= 0.8 + 0.32 * h21(vec2(row, col));
  float gw = 1.0 - smoothstep(0.0, 0.07 + aw * 4.0, min(fract(p.y / 0.19), 1.0 - fract(p.y / 0.19)));
  float gl = 1.0 - smoothstep(0.0, 0.01 + aw, min(fract((p.x + off) / 1.3), 1.0 - fract((p.x + off) / 1.3)) * 1.3);
  c *= 1.0 - 0.3 * max(gw, gl) * (1.0 - smoothstep(0.02, 0.06, aw));
  c *= 0.94 + 0.06 * sin(p.x * 31.0 + vnoise(p * vec2(2.0, 22.0)) * 5.0);
  fr = 0.5;
} else if (pat < 3.5) {
  vec2 g = fract(p / 0.6); float e = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y));
  float grout = (1.0 - smoothstep(0.0, 0.035 + aw * 1.5, e)) * (1.0 - smoothstep(0.03, 0.09, aw));
  c *= mix(0.93 + 0.1 * h21(floor(p / 0.6)), 0.72, grout); fr = mix(0.32, 0.9, grout);
} else if (pat < 4.5) {
  float v = fbm(p * 0.9 + fbm(p * 0.45) * 2.5);
  c *= 0.93 + 0.1 * v - 0.12 * smoothstep(0.035, 0.0, abs(v - 0.52));
  float sp = step(0.955, h21(floor(p * 38.0))) * (1.0 - smoothstep(0.01, 0.03, aw));
  c = mix(c, c * vec3(0.55, 0.5, 0.48), sp * 0.6); fr = 0.18;
} else if (pat < 5.5) {
  c *= 0.9 + 0.12 * fbm(p * 1.2) + 0.04 * vnoise(p * 9.0);
  vec2 g = fract(p / 3.0); float e = min(min(g.x, 1.0 - g.x), min(g.y, 1.0 - g.y));
  c *= 1.0 - 0.1 * (1.0 - smoothstep(0.0, 0.006 + aw * 0.4, e)); fr = 0.62;
} else {
  float n = fbm(p * 0.3), n2 = vnoise(p * 2.7), n3 = vnoise(p * 11.0);
  c = mix(c * 0.78, c * 1.2, n) * (0.9 + 0.12 * n2 + 0.06 * n3 * (1.0 - smoothstep(0.02, 0.1, aw)));
  c = mix(c, c * vec3(1.12, 1.06, 0.72), smoothstep(0.68, 0.8, fbm(p * 0.11 + 4.0)) * 0.5);
  fr = 1.0;
}
diffuseColor.rgb *= c;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fr;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${lit ? streetLit('2.0', indoor) : ''}\n${indoor ? indoorFill() : ''}`);
    if (indoor) sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', indoorShade());
  };
  m.customProgramCacheKey = () => 'mvw-floor-' + lit + '-' + indoor + (indoor ? LIGHT.on : '');
  return m;
}

/** City ground: kind 'road' (asphalt + lane markings + zebra/scramble crossings) or 'block' (sidewalks, curbs, lots). */
export function makeGroundMat(kind, g) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const U = { uG0: { value: new THREE.Vector4(g.X[0] ?? 0, g.Z[0] ?? 0, g.px || 1, g.pz || 1) }, uGN: { value: new THREE.Vector2(g.nx, g.nz) }, uHR: { value: g.hr } };
  m.onBeforeCompile = (sh) => {
    commonUniforms(sh); Object.assign(sh.uniforms, U);
    const blockAttr = kind === 'block';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWP;${blockAttr ? ' attribute vec4 aBR; attribute float aLot; varying vec4 vBR; varying float vLot;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${WP_VERT}${blockAttr ? ' vBR = aBR; vLot = aLot;' : ''}`);
    const road = `
vec2 p = vWP.xz; float fr = 0.92;
float gi = clamp(floor((p.x - uG0.x) / uG0.z + 0.5), 0.0, uGN.x), gj = clamp(floor((p.y - uG0.y) / uG0.w + 0.5), 0.0, uGN.y);
float dx = p.x - (uG0.x + gi * uG0.z), dz = p.y - (uG0.y + gj * uG0.w);
float adx = abs(dx), adz = abs(dz), hr = uHR;
float n = fbm(p * 0.33), n2 = vnoise(p * 3.3);
float aw = max(fwidth(p.x), fwidth(p.y));
vec3 c = vec3(0.105, 0.105, 0.108) * (0.8 + 0.32 * n + 0.1 * n2 * (1.0 - smoothstep(0.05, 0.3, aw)));
c *= 1.0 - 0.13 * smoothstep(0.6, 0.64, fbm(p * 0.06 + 7.0));
float paint = 0.0; vec3 pcol = vec3(0.9);
float lw = aw * 0.75;
#define LINE(d, w) (1.0 - smoothstep((w) - lw, (w) + lw, (d)))
bool ns = adx < hr, ew = adz < hr;
if (ns && ew) {
  float s1 = (dx + dz) * 0.7071, s2 = (dx - dz) * 0.7071;
  if (abs(s2) < 1.35) paint = max(paint, pulseAA(s1 / 0.9, 0.0, 0.5, fwidth(s1 / 0.9)) * step(abs(s1), hr * 1.32));
  if (abs(s1) < 1.35) paint = max(paint, pulseAA(s2 / 0.9, 0.0, 0.5, fwidth(s2 / 0.9)) * step(abs(s2), hr * 1.32));
  paint *= 0.85;
} else if (ns || ew) {
  float a = ns ? adx : adz, dl = ns ? dx : dz, e = (ns ? adz : adx) - hr, along = ns ? p.y : p.x, side = dx * dz * (ns ? 1.0 : -1.0);
  if (e > 0.6 && e < 3.6 && a < hr - 0.45) paint = pulseAA((dl + 60.0) / 0.9, 0.0, 0.52, fwidth(dl / 0.9));
  else if (e > 3.9 && e < 4.3 && side > 0.0 && a > 0.35 && a < hr - 0.45) paint = 1.0;
  else if (e > 4.3) {
    float y = LINE(abs(a - 0.17), 0.065);
    if (y > 0.0) { paint = y; pcol = vec3(0.93, 0.72, 0.18); }
    paint = max(paint, LINE(abs(a - 3.5), 0.065) * pulseAA(along / 6.0, 0.0, 0.5, fwidth(along / 6.0)));
    paint = max(paint, LINE(abs(a - (hr - 0.45)), 0.07));
  }
}
paint *= 0.72 + 0.28 * smoothstep(0.25, 0.6, n2 + n * 0.5);
c = mix(c, pcol * (0.8 + 0.2 * n), clamp(paint, 0.0, 1.0));
fr = mix(fr, 0.6, clamp(paint, 0.0, 1.0));
diffuseColor.rgb *= c;`;
    const block = `
vec2 p = vWP.xz; float fr = 0.85; vec3 c;
float aw = max(fwidth(p.x), fwidth(p.y));
if (vLot < -0.5) { c = vec3(0.4, 0.395, 0.38) * (0.9 + 0.1 * vnoise(p * 4.0)); fr = 0.8; }
else {
  float de;
  if (vLot > 1.5) { vec2 dd = max(max(vBR.xy - p, p - vBR.zw), 0.0); de = length(dd); }
  else de = min(min(p.x - vBR.x, vBR.z - p.x), min(p.y - vBR.y, vBR.w - p.y));
  if (de < 0.32) { c = vec3(0.46, 0.455, 0.44) * (0.92 + 0.08 * vnoise(p * 3.0)); }
  else if (de < 4.5) {
    vec2 q = (p - vBR.xy) / 1.5; vec2 gg = fract(q); float e = min(min(gg.x, 1.0 - gg.x), min(gg.y, 1.0 - gg.y));
    float joint = (1.0 - smoothstep(0.0, 0.022 + aw * 0.8, e)) * (1.0 - smoothstep(0.04, 0.12, aw));
    c = vec3(0.36, 0.352, 0.335) * (0.9 + 0.08 * h21(floor(q)) + 0.07 * vnoise(p * 1.7)) * (1.0 - 0.17 * joint);
  } else if (vLot < 0.5) {
    vec2 q = p / vec2(0.8, 0.4); q.x += step(1.0, mod(floor(q.y), 2.0)) * 0.5;
    vec2 gg = fract(q); float e = min(min(gg.x, 1.0 - gg.x) * 2.0, min(gg.y, 1.0 - gg.y));
    float joint = (1.0 - smoothstep(0.0, 0.05 + aw * 1.5, e)) * (1.0 - smoothstep(0.03, 0.1, aw));
    c = vec3(0.4, 0.33, 0.27) * (0.88 + 0.14 * h21(floor(q)) + 0.05 * vnoise(p * 0.8)) * (1.0 - 0.2 * joint); fr = 0.8;
  } else {
    float n = fbm(p * 0.3), n2 = vnoise(p * 2.9);
    c = mix(vec3(0.24, 0.36, 0.14), vec3(0.4, 0.52, 0.22), n) * (0.9 + 0.14 * n2); fr = 1.0;
  }
}
diffuseColor.rgb *= c;`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uG0; uniform vec2 uGN; uniform float uHR;${blockAttr ? ' varying vec4 vBR; varying float vLot;' : ''}\n${FRAG_PARS}`)
      .replace('#include <color_fragment>', kind === 'road' ? road : block)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fr;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.55) * lampLight(vWP) * uNight * 2.2;');
  };
  m.customProgramCacheKey = () => 'mvw-ground-' + kind;
  return receiveGlow(m);
}

/** Set every instance colour (so the instancing-colour shader path exists) and return the mesh. */
export function instanced(geo, mat, n, { cast = true, receive = true } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n));
  im.count = n;
  im.castShadow = cast; im.receiveShadow = receive;
  const white = new THREE.Color(1, 1, 1);
  for (let k = 0; k < Math.max(1, n); k++) im.setColorAt(k, white);
  return im;
}
