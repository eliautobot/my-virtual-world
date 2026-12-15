// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Scene-linear, above-water optics only. The owner supplies an immutable opaque
// color/depth capture from THIS camera, never an active framebuffer attachment.
// No scene/GU dependency, targets, rendering, readback, history, or asset loads.
import { Matrix4, Vector2, SRGBColorSpace } from 'three';

export const INLAND_OPTICS_QUALITY = Object.freeze({
  low: Object.freeze({ reflectionSteps: 0, reflectionRefinements: 0, reflectionDistance: 24 }),
  medium: Object.freeze({ reflectionSteps: 8, reflectionRefinements: 2, reflectionDistance: 32 }),
  high: Object.freeze({ reflectionSteps: 16, reflectionRefinements: 3, reflectionDistance: 48 }),
});
const finite = x => typeof x === 'number' && Number.isFinite(x);
const elements = m => m?.elements ?? m;
const matrixOK = m => {
  const a = elements(m);
  if (a?.length !== 16) return false;
  for (let i = 0; i < 16; i++) if (!finite(a[i])) return false;
  return true;
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Exact unpolarized dielectric Fresnel. cosine is the incident angle to normal. */
export function inlandFresnel(cosine, incidentIOR = 1, transmittedIOR = 1.333) {
  if (![cosine, incidentIOR, transmittedIOR].every(finite)) throw new TypeError('Finite Fresnel inputs required');
  if (incidentIOR <= 0 || transmittedIOR <= 0) throw new RangeError('IOR must be positive');
  if (incidentIOR === transmittedIOR) return 0;
  const ci = clamp(Math.abs(cosine), 0, 1), eta = incidentIOR / transmittedIOR;
  const st2 = eta * eta * (1 - ci * ci);
  if (st2 >= 1) return 1;
  const ct = Math.sqrt(1 - st2);
  const s = (incidentIOR * ci - transmittedIOR * ct) / (incidentIOR * ci + transmittedIOR * ct);
  const p = (transmittedIOR * ci - incidentIOR * ct) / (transmittedIOR * ci + incidentIOR * ct);
  return (s * s + p * p) * .5;
}

/** RGB transmission, not opacity or display-encoded color. Inputs are inverse metres/metres. */
export function inlandBeerLambert(extinction, pathLength) {
  if (!extinction || extinction.length !== 3 || !Array.from(extinction).every(finite) || !finite(pathLength))
    throw new TypeError('Finite RGB extinction and path length required');
  if (pathLength < 0 || Array.from(extinction).some(x => x < 0)) throw new RangeError('Negative optical path/extinction');
  return Array.from(extinction, x => Math.exp(-Math.min(80, x * pathLength)));
}

function transform4(m, p) {
  const a = elements(m);
  return [0, 1, 2, 3].map(r => a[r] * p[0] + a[r + 4] * p[1] + a[r + 8] * p[2] + a[r + 12] * p[3]);
}
/** Standard WebGL depth [0,1], lower-left UV, camera looking down -Z. Clear depth is a miss. */
export function inlandReconstructViewPosition(uv, depth, inverseProjection) {
  if (!uv || uv.length !== 2 || !Array.from(uv).every(finite) || !finite(depth) || !matrixOK(inverseProjection)) return null;
  if (uv.some(x => x < 0 || x > 1) || depth < 0 || depth >= 1 - 1e-7) return null;
  const p = transform4(inverseProjection, [uv[0] * 2 - 1, uv[1] * 2 - 1, depth * 2 - 1, 1]);
  if (!p.every(finite) || Math.abs(p[3]) < 1e-7) return null;
  const v = p.slice(0, 3).map(x => x / p[3]);
  return v.every(finite) && v[2] < -1e-5 ? v : null;
}
/** Projection may be outside the viewport; callers decide whether a screen hit exists. */
export function inlandProjectViewPosition(position, projection) {
  if (!position || position.length !== 3 || !Array.from(position).every(finite) || !matrixOK(projection)) return null;
  const p = transform4(projection, [...position, 1]);
  if (!p.every(finite) || p[3] <= 1e-7) return null;
  return { uv: [p[0] / p[3] * .5 + .5, p[1] / p[3] * .5 + .5], depth: p[2] / p[3] * .5 + .5 };
}
/** Mirror of the shader's foreground/dry receiver test; referenceLevel is world Y. */
export function inlandReceiverValid(surface, receiver, inverseView, referenceLevel) {
  if (![surface, receiver].every(p => p?.length === 3 && Array.from(p).every(finite)) || !matrixOK(inverseView) || !finite(referenceLevel)) return false;
  const epsilon = Math.max(.002, -surface[2] * .0001);
  if (receiver[2] >= surface[2] - epsilon) return false;
  const a = transform4(inverseView, [...surface, 1]), b = transform4(inverseView, [...receiver, 1]);
  return a.every(finite) && b.every(finite) && b[1] <= Math.max(referenceLevel, a[1]) + .02;
}

/** Uniform objects are stable; the caller may attach the same set to every inland material. */
export function createInlandOpticsUniforms() {
  return {
    uInlandOptColor: { value: null }, uInlandOptDepth: { value: null },
    uInlandOptProjection: { value: new Matrix4() }, uInlandOptInvProjection: { value: new Matrix4() },
    uInlandOptInvView: { value: new Matrix4() }, uInlandOptViewport: { value: new Vector2(1, 1) },
    uInlandOptValid: { value: 0 }, uInlandOptOrtho: { value: 0 }, uInlandOptNear: { value: .1 },
    uInlandOptReflectionSteps: { value: 0 }, uInlandOptReflectionRefinements: { value: 0 },
    uInlandOptReflectionDistance: { value: 24 }, uInlandOptRefractionDistance: { value: 32 },
  };
}

/**
 * Fail closed on stale/missing input. Disabling preserves all previous bindings
 * and allocations; textures remain caller-owned. Standard WebGL depth only
 * (no reversed/logarithmic depth).
 * Call after camera matrices and the opaque capture have been updated.
 * Returns readiness; cannot detect active-FBO aliasing or a different frame/camera.
 */
export function updateInlandOpticsUniforms(u, { colorTexture = null, depthTexture = null, camera = null,
  width = 0, height = 0, valid = false, quality = 'high' } = {}) {
  u.uInlandOptValid.value = 0;
  if (!valid) return false;
  const q = Object.hasOwn(INLAND_OPTICS_QUALITY, quality) ? INLAND_OPTICS_QUALITY[quality] : INLAND_OPTICS_QUALITY.low;
  u.uInlandOptReflectionSteps.value = q.reflectionSteps;
  u.uInlandOptReflectionRefinements.value = q.reflectionRefinements;
  u.uInlandOptReflectionDistance.value = q.reflectionDistance;
  if (!colorTexture?.isTexture || !depthTexture?.isTexture || colorTexture === depthTexture
    || colorTexture.colorSpace === SRGBColorSpace || !camera?.isCamera
    || !finite(width) || !finite(height) || width < 1 || height < 1
    || !matrixOK(camera.projectionMatrix) || !matrixOK(camera.projectionMatrixInverse) || !matrixOK(camera.matrixWorld)
    || !finite(camera.near) || camera.near < 0 || !finite(camera.far) || camera.far <= camera.near
    || !Number.isFinite(camera.projectionMatrix.determinant()) || camera.projectionMatrix.determinant() === 0) return false;
  u.uInlandOptColor.value = colorTexture; u.uInlandOptDepth.value = depthTexture;
  u.uInlandOptProjection.value.copy(camera.projectionMatrix);
  u.uInlandOptInvProjection.value.copy(camera.projectionMatrixInverse);
  u.uInlandOptInvView.value.copy(camera.matrixWorld);
  u.uInlandOptViewport.value.set(Math.floor(width), Math.floor(height));
  u.uInlandOptOrtho.value = camera.isOrthographicCamera ? 1 : 0;
  u.uInlandOptNear.value = Math.max(.0001, camera.near);
  u.uInlandOptValid.value = 1;
  return true;
}

// Original implementation of Snell/Beer optics and bounded screen-depth tracing.
// Designed for Three.js WebGL2 shader chunks, including MeshPhysicalMaterial.
// transmission is already (T * scene + (1-T) * scatter), but NOT Fresnel-weighted.
// reflectedColor is unweighted incident radiance; confidence replaces the same
// fraction of environment/indirect reflection, never adds a second specular lobe.
// A false return only rejects transmission: reflection may still have confidence.
export const INLAND_OPTICS_GLSL = /* glsl */ `
// Sampler precision is independent of float precision; lowp breaks depth hits.
uniform highp sampler2D uInlandOptColor, uInlandOptDepth;
uniform mat4 uInlandOptProjection, uInlandOptInvProjection, uInlandOptInvView;
uniform vec2 uInlandOptViewport;
uniform float uInlandOptValid, uInlandOptOrtho, uInlandOptNear;
uniform int uInlandOptReflectionSteps, uInlandOptReflectionRefinements;
uniform float uInlandOptReflectionDistance, uInlandOptRefractionDistance;

bool inlandOptFinite(float x) { return x == x && abs(x) < 1e20; }
bool inlandOptFinite3(vec3 x) { return inlandOptFinite(x.x) && inlandOptFinite(x.y) && inlandOptFinite(x.z); }
bool inlandOptInside(vec2 uv) { return all(greaterThanEqual(uv, vec2(0))) && all(lessThanEqual(uv, vec2(1))); }
vec3 inlandOptWorld(vec3 p) { return (uInlandOptInvView * vec4(p, 1)).xyz; }
float inlandOptEdge(vec2 uv) {
  vec2 edge = min(uv, 1. - uv) * uInlandOptViewport;
  return smoothstep(1., 12., min(edge.x, edge.y));
}
bool inlandOptProject(vec3 p, out vec2 uv) {
  uv = vec2(-1);
  vec4 clip = uInlandOptProjection * vec4(p, 1);
  if (!inlandOptFinite(clip.w) || clip.w <= .0000001) return false;
  uv = clip.xy / clip.w * .5 + .5;
  return inlandOptFinite(uv.x) && inlandOptFinite(uv.y);
}
bool inlandOptUnproject(vec2 uv, float depth, out vec3 p) {
  p = vec3(0);
  if (!(depth >= 0. && depth < .9999999)) return false;
  vec4 v = uInlandOptInvProjection * vec4(uv * 2. - 1., depth * 2. - 1., 1);
  if (!inlandOptFinite(v.w) || abs(v.w) < .0000001) return false;
  p = v.xyz / v.w;
  return inlandOptFinite3(p) && p.z < -.00001;
}
bool inlandOptScene(vec2 uv, out vec3 p) {
  if (!inlandOptInside(uv)) { p = vec3(0); return false; }
  return inlandOptUnproject(uv, textureLod(uInlandOptDepth, uv, 0.).r, p);
}
bool inlandOptReceiver(vec3 surface, vec3 receiver, float referenceLevel) {
  float epsilon = max(.002, -surface.z * .0001);
  return receiver.z < surface.z - epsilon
    && inlandOptWorld(receiver).y <= max(referenceLevel, inlandOptWorld(surface).y) + .02;
}
// A linear color tap spans four depth texels. Validate that entire footprint,
// otherwise a correctly rejected pole can still bleed in through color filtering.
// Interior pixels retain one hardware-filtered color lookup; edges renormalize
// only valid submerged taps. Captures may use either nearest or linear filtering.
bool inlandOptTransmissionColor(vec2 uv, vec3 surface, float referenceLevel, out vec3 color) {
  color = vec3(0);
  vec2 texel = uv * uInlandOptViewport - .5, cell = floor(texel), f = fract(texel);
  vec4 weights = vec4(0);
  float coverage = 0.;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec2 tap = (clamp(cell + vec2(float(x), float(y)), vec2(0), uInlandOptViewport - 1.) + .5) / uInlandOptViewport;
    vec3 receiver;
    float weight = (x == 0 ? 1. - f.x : f.x) * (y == 0 ? 1. - f.y : f.y);
    if (weight > 0. && inlandOptScene(tap, receiver) && inlandOptReceiver(surface, receiver, referenceLevel)) {
      weights[y * 2 + x] = weight; coverage += weight;
    }
  }
  if (coverage <= .000001) return false;
  if (coverage >= .999999) {
    color = textureLod(uInlandOptColor, uv, 0.).rgb;
    return inlandOptFinite3(color);
  }
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    float weight = weights[y * 2 + x];
    if (weight <= 0.) continue;
    vec2 tap = (clamp(cell + vec2(float(x), float(y)), vec2(0), uInlandOptViewport - 1.) + .5) / uInlandOptViewport;
    vec3 sampleColor = textureLod(uInlandOptColor, tap, 0.).rgb;
    if (!inlandOptFinite3(sampleColor)) return false;
    color += sampleColor * (weight / coverage);
  }
  return true;
}
vec3 inlandOptBeer(vec3 extinction, float path) {
  return exp(-min(vec3(80), max(extinction, vec3(0)) * max(path, 0.)));
}
// Exact air-to-water interface Fresnel; useful to the material's final composite.
float inlandOptFresnel(float cosine) {
  float ci = clamp(abs(cosine), 0., 1.), eta = 1. / 1.333;
  float ct = sqrt(max(0., 1. - eta * eta * (1. - ci * ci)));
  float rs = (ci - 1.333 * ct) / max(.000001, ci + 1.333 * ct);
  float rp = (1.333 * ci - ct) / max(.000001, 1.333 * ci + ct);
  return .5 * (rs * rs + rp * rp);
}
vec3 inlandOptPerspectivePoint(vec3 a, vec3 b, float ka, float kb, float t) {
  return mix(a * ka, b * kb, t) / mix(ka, kb, t);
}

// Reconstruct the depth of a continuous receiver between captured pixels.
// Stay on the nearest layer at silhouettes; never average clear sky or a
// foreground edge into a fictitious reflector.
bool inlandMirrorDepth(vec2 uv, out vec3 p) {
  if (!inlandOptInside(uv)) { p=vec3(0); return false; }
  vec2 q = uv * uInlandOptViewport - .5, f = fract(q);
  ivec2 cell = ivec2(floor(q)), bound = ivec2(uInlandOptViewport) - 1;
  ivec2 a = max(cell, ivec2(0)), b = min(cell + 1, bound);
  vec4 d = vec4(texelFetch(uInlandOptDepth, a, 0).r,
                texelFetch(uInlandOptDepth, ivec2(b.x,a.y), 0).r,
                texelFetch(uInlandOptDepth, ivec2(a.x,b.y), 0).r,
                texelFetch(uInlandOptDepth, b, 0).r);
  float closest = min(min(d.x,d.y),min(d.z,d.w)), farthest = max(max(d.x,d.y),max(d.z,d.w));
  // Depth is affine across a projected plane. Limit interpolation to a
  // small relative change in view Z (reciprocal depth for perspective).
  float span = uInlandOptOrtho > .5 ? closest : 1. - closest;
  if (farthest >= .9999999 || farthest - closest > .08 * span)
    return inlandOptUnproject(uv, d[(f.x < .5 ? 0 : 1) + (f.y < .5 ? 0 : 2)], p);
  float depth = mix(mix(d.x,d.y,f.x),mix(d.z,d.w,f.x),f.y);
  return inlandOptUnproject(uv, depth, p);
}

// In screen coordinates device depth varies linearly over a plane.
// Compare signed separation in that space, without subtracting two
// device-depth values close to 1 (which loses precision near the horizon).
float inlandOptGap(vec3 scene, vec3 ray, float invW) {
  return (scene.z-ray.z) * invW / (uInlandOptOrtho > .5 ? 1. : -scene.z);
}
void inlandOptReflection(vec3 surface, vec3 incident, vec3 normal, float referenceLevel,
  vec2 baseUV, float spread, out vec3 color, out float confidence) {
  color = vec3(0); confidence = 0.;
  int steps = clamp(uInlandOptReflectionSteps, 0, 16);
  if (steps == 0) return;
  vec3 direction = reflect(incident, normal), origin = surface + normal * .025;
  float distanceLimit = clamp(uInlandOptReflectionDistance, .1, 64.);
  if (direction.z > .00001) distanceLimit = min(distanceLimit, (-uInlandOptNear - origin.z) / direction.z);
  if (distanceLimit <= .05) return;
  vec3 end = origin + direction * distanceLimit;
  vec2 beginUV, endUV;
  if (!inlandOptProject(origin, beginUV) || !inlandOptProject(end, endUV) || !inlandOptInside(beginUV)) return;
  vec2 delta = endUV - beginUV;
  if (length(delta * uInlandOptViewport) < 1.) return;
  float screenEnd = 1.;
  if (delta.x > .000001) screenEnd = min(screenEnd, (1. - beginUV.x) / delta.x);
  if (delta.x < -.000001) screenEnd = min(screenEnd, -beginUV.x / delta.x);
  if (delta.y > .000001) screenEnd = min(screenEnd, (1. - beginUV.y) / delta.y);
  if (delta.y < -.000001) screenEnd = min(screenEnd, -beginUV.y / delta.y);
  screenEnd = clamp(screenEnd, 0., 1.);
  float ka = 1. / (uInlandOptProjection * vec4(origin, 1)).w;
  float kb = 1. / (uInlandOptProjection * vec4(end, 1)).w;
  float previous = 0., beforeHit = 0.;
  for (int i = 0; i < 16; i++) {
    if (i >= steps) break;
    float t = screenEnd * float(i + 1) / float(steps);
    vec2 uv = beginUV + delta * t;
    vec3 scenePoint, rayPoint = inlandOptPerspectivePoint(origin, end, ka, kb, t);
    if (!inlandOptScene(uv, scenePoint)) { beforeHit = 0.; previous = t; continue; }
    float difference = scenePoint.z - rayPoint.z;
    if (difference < 0.) { beforeHit = inlandOptGap(scenePoint,rayPoint,mix(ka,kb,t)); previous = t; continue; }
    float lo = previous, hi = t, afterHit = inlandOptGap(scenePoint,rayPoint,mix(ka,kb,t));
    for (int j = 0; j < 3; j++) {
      if (j >= uInlandOptReflectionRefinements) break;
      float mid = (lo + hi) * .5;
      vec3 mScene, mRay = inlandOptPerspectivePoint(origin, end, ka, kb, mid);
      bool valid = inlandMirrorDepth(beginUV + delta * mid, mScene);
      float gap = valid ? inlandOptGap(mScene,mRay,mix(ka,kb,mid)) : 0.;
      if (valid && gap >= 0.) { hi = mid; afterHit = gap; }
      else { lo = mid; beforeHit = gap; }
    }
    // Interpolate the crossing within the last ray interval. Snapping to
    // its far end converts the step error into periodic reflection bands.
    float hit = beforeHit < 0. ? mix(lo,hi,-beforeHit / max(1e-10,afterHit-beforeHit)) : hi;
    uv = beginUV + delta * hit;
    rayPoint = inlandOptPerspectivePoint(origin, end, ka, kb, hit);
    if (!inlandMirrorDepth(uv, scenePoint)) return;
    float path = length(rayPoint - origin), thickness = .12 + .01 * path;
    difference = abs(scenePoint.z - rayPoint.z);
    // No self-hit, submerged receiver, or infinitely thick silhouette extrusion.
    if (path < .08 || difference > thickness || inlandOptWorld(scenePoint).y < referenceLevel - .03) return;
    confidence = inlandOptEdge(uv) * inlandOptEdge(baseUV)
      * smoothstep(-.03, .035+min(.13,spread*path*.5),inlandOptWorld(scenePoint).y-referenceLevel)
      * smoothstep(.08,.15,path)
      * (1. - smoothstep(distanceLimit * .65, distanceLimit, path))
      * (1. - smoothstep(thickness * .25, thickness, difference));
    // Project a pixel's cone of reflected directions onto the receiver.
    // Use colour mips only here. Refraction keeps validated level-zero taps.
    float pixels = .5 * uInlandOptViewport.y * uInlandOptProjection[1][1];
    float width = pixels * path * spread * mix(ka,kb,hit);
    float lod = clamp(log2(1. + width * .72),0.,3.6);
    vec3 reflected = textureLod(uInlandOptColor, uv, lod).rgb;
    confidence *= 1.-.42*smoothstep(3.,22.,width);
    if (!inlandOptFinite3(reflected)) { confidence = 0.; return; }
    color = max(reflected, vec3(0));
    return;
  }
}

bool inlandOptics(vec3 viewPosition, vec3 viewNormal, float referenceLevel,
  vec3 rgbExtinction, vec3 scatterColor, out vec3 transmission,
  out vec3 reflectedColor, out float reflectionConfidence, float spread) {
  transmission = vec3(0); reflectedColor = vec3(0); reflectionConfidence = 0.;
  if (uInlandOptValid < .5 || !inlandOptFinite3(viewPosition) || !inlandOptFinite3(viewNormal)
    || !inlandOptFinite(referenceLevel) || !inlandOptFinite3(rgbExtinction) || !inlandOptFinite3(scatterColor)
    || viewPosition.z >= -.00001 || dot(viewNormal, viewNormal) < .000001) return false;
  vec3 normal = normalize(viewNormal);
  vec3 incident = uInlandOptOrtho > .5 ? vec3(0, 0, -1) : normalize(viewPosition);
  // This interface is above-water only. The owner retains its underwater path.
  if (dot(-incident, normal) <= .00001) return false;
  vec2 baseUV;
  if (!inlandOptProject(viewPosition, baseUV) || !inlandOptInside(baseUV)) return false;
  inlandOptReflection(viewPosition, incident, normal, referenceLevel, baseUV, spread, reflectedColor, reflectionConfidence);
  vec3 baseReceiver;
  if (!inlandOptScene(baseUV, baseReceiver) || !inlandOptReceiver(viewPosition, baseReceiver, referenceLevel)) return false;
  vec3 direction = refract(incident, normal, 1. / 1.333);
  vec3 worldDirection = (uInlandOptInvView * vec4(direction, 0)).xyz;
  vec3 worldSurface = inlandOptWorld(viewPosition);
  // A local receiver-plane approximation, refined against current scene depth.
  // The view-Z alternative handles near-horizontal rays without a huge division.
  float basePath = worldDirection.y < -.02
    ? max(0., (worldSurface.y - inlandOptWorld(baseReceiver).y) / -worldDirection.y)
    : max(0., dot(baseReceiver - viewPosition, direction));
  basePath = min(basePath, 10000.);
  float path = basePath, limit = clamp(uInlandOptRefractionDistance, .1, 64.);
  vec2 candidateUV = baseUV;
  vec3 candidateReceiver = baseReceiver;
  bool candidateValid = path > .001 && path <= limit;
  // Exactly two projected-depth refinements; no unbounded search or history.
  for (int i = 0; i < 2; i++) {
    if (!candidateValid) break;
    vec3 point = viewPosition + direction * path;
    candidateValid = inlandOptProject(point, candidateUV)
      && inlandOptScene(candidateUV, candidateReceiver)
      && inlandOptReceiver(viewPosition, candidateReceiver, referenceLevel);
    if (candidateValid) {
      path = worldDirection.y < -.02
        ? (worldSurface.y - inlandOptWorld(candidateReceiver).y) / -worldDirection.y
        : dot(candidateReceiver - viewPosition, direction);
      candidateValid = path > .001 && path <= limit;
    }
  }
  float weight = 0.;
  if (candidateValid) {
    float along = dot(candidateReceiver - viewPosition, direction);
    float error = length(candidateReceiver - (viewPosition + direction * along));
    float tolerance = .08 + .02 * max(along, 0.);
    if (along > .001 && along <= limit && error < tolerance) {
      path = along;
      weight = inlandOptEdge(baseUV) * inlandOptEdge(candidateUV) * (1. - smoothstep(tolerance * .25, tolerance, error));
      // A small submerged silhouette (fish, paddle) can supply the first
      // depth, but miss the next tap. Don't refract straight through it to
      // the distant bed. Keep the base sample across a break in either direction,
      // so the displaced image does not draw a second silhouette.
      float discontinuity = max(.12, .28 * min(basePath, path));
      weight *= 1. - smoothstep(discontinuity, 2. * discontinuity, abs(path - basePath));
    }
  }
  // Blend two independently validated samples, NOT UVs which may cross a pole.
  vec3 baseColor;
  if (!inlandOptTransmissionColor(baseUV, viewPosition, referenceLevel, baseColor)) return false;
  vec3 baseT = inlandOptBeer(rgbExtinction, basePath);
  transmission = max(baseColor, vec3(0)) * baseT + max(scatterColor, vec3(0)) * (1. - baseT);
  if (weight > 0.) {
    vec3 candidateColor;
    if (inlandOptTransmissionColor(candidateUV, viewPosition, referenceLevel, candidateColor)) {
      vec3 T = inlandOptBeer(rgbExtinction, path);
      transmission = mix(transmission, max(candidateColor, vec3(0)) * T + max(scatterColor, vec3(0)) * (1. - T), weight);
    }
  }
  return true;
}

// Point-sample callers without a fragment footprint.
bool inlandOptics(vec3 viewPosition, vec3 viewNormal, float referenceLevel,
  vec3 rgbExtinction, vec3 scatterColor, out vec3 transmission,
  out vec3 reflectedColor, out float reflectionConfidence) {
  return inlandOptics(viewPosition, viewNormal, referenceLevel, rgbExtinction,
    scatterColor, transmission, reflectedColor, reflectionConfidence, 0.);
}
`;
