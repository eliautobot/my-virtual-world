// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared optics without transmission targets, reflection cameras or downloaded assets. The existing sky environment
// supplies reflection; the already-drawn bed is transmitted. All colours here are linear, not display sRGB.
export const WATER_GLSL = /* glsl */`
float waterHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float waterNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(waterHash(i), waterHash(i + vec2(1, 0)), f.x), mix(waterHash(i + vec2(0, 1)), waterHash(i + vec2(1)), f.x), f.y);
}
// Two scales of distorted, broken foam. Bounded cost (no 3x3 Voronoi searches); filtered to its average at distance.
// Resolved mask mean is ~0.282. Using 0.43 made distant foam ~50% stronger, fading as its fine detail resolved.
float waterFoam(vec2 p, float px) {
  if (px >= 1.1) return 0.282;
  float a = waterNoise(p), b = waterNoise(p * 2.17 + vec2(7.3, 2.8));
  float ridge = 1.0 - abs(a * 2.0 - 1.0), aa = max(px * 0.28, 0.04);
  float lace = smoothstep(0.63 - aa, 0.83 + aa, ridge) * mix(0.35, 1.0, b);
  return mix(lace, 0.282, smoothstep(0.35, 1.1, px));
}
// Fresnel/Beer-Lambert are shared: inland water is a quieter mineral-green relative of the blue-green sea, not a
// different opaque material. kind: 0 ocean, 1 lake, 2 river. The final composite preserves the specular reflection.
vec3 waterBody(float depth, float kind) {
  float inland = min(kind, 1.0), river = max(kind - 1.0, 0.0);
  vec3 shallow = mix(vec3(0.018, 0.24, 0.22), vec3(0.045, 0.18, 0.125), inland);
  vec3 deep = mix(vec3(0.003, 0.043, 0.075), vec3(0.012, 0.067, 0.063), inland);
  shallow = mix(shallow, vec3(0.047, 0.21, 0.17), river * 0.5);
  return mix(shallow, deep, 1.0 - exp(-max(depth, 0.0) * 0.115));
}
float waterOpacity(float depth, float viewY, float kind) {
  float extinction = mix(0.052, 0.105, min(kind, 1.0));
  float path = max(depth, 0.0) / max(abs(viewY), 0.22);
  return clamp(1.0 - exp(-extinction * path), 0.0, 0.995);
}
`;

// wBody is extinction/foam opacity, wEdge is coverage (zero on dry bank), wFoam is white-water coverage.
// Tone-map before weighting on the direct-to-screen path; in the high-quality linear buffer these are no-ops.
// Reflection is already Fresnel-weighted by three's physical lighting: never multiply it by body opacity again.
export const WATER_COMPOSITE = /* glsl */`
float wNV = clamp(dot(normal, normalize(geometryViewDir)), 0.0, 1.0);
float wF = 0.02037 + 0.97963 * pow(1.0 - wNV, 5.0);
float wA = clamp(wBody, 0.0, 1.0);
vec3 wUnder = totalDiffuse + totalEmissiveRadiance;
vec3 wBase = vec3(dot(wUnder * wA, vec3(0.2126, 0.7152, 0.0722)));
vec3 wAll = wBase + totalSpecular;
#if defined(TONE_MAPPING)
wUnder = toneMapping(wUnder); wBase = toneMapping(wBase); wAll = toneMapping(wAll);
#endif
wUnder = linearToOutputTexel(vec4(wUnder, 1.0)).rgb;
wBase = linearToOutputTexel(vec4(wBase, 1.0)).rgb;
wAll = linearToOutputTexel(vec4(wAll, 1.0)).rgb;
gl_FragColor = vec4(wUnder * wA * (1.0 - wF) + max(wAll - wBase, 0.0), wF + (1.0 - wF) * wA) * wEdge;
`;

export function waterOutput(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <opaque_fragment>', WATER_COMPOSITE)
    .replace('#include <tonemapping_fragment>', '')
    .replace('#include <colorspace_fragment>', '')
    .replace('#include <premultiplied_alpha_fragment>', '')
    .replace('#include <fog_fragment>', `#ifdef USE_FOG
      float mvwMist, fogFactor = mvwFog(mvwMist);
      gl_FragColor = mix(gl_FragColor, vec4(fogColor, 1.0) * wEdge, fogFactor);
      #endif`);
}
