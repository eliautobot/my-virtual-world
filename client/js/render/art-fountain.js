// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Art Center's fountain (shared/artcenter-layout.js ARTC_FOUNTAIN; the product owner, 2026-12-03: "design a very nice
// artistic fountain with lights at night"): a round basin of white stone, a pool raised inside it spilling over its lip
// all round, a steel spiral of three twisted ribbons at its heart (a light up one edge of each after dark). Its water is
// a show on a 48 s programme, all in the shader (GU.uTime; the same for everyone watching): twelve arcs leap from the rim
// into the inner pool — one half, then the other, then all — eight jets round the spiral dance (a wave chasing round,
// rising together, in pairs), a plume rises through the spiral, highest when the rest are still. After dark the water is
// lit from below in colours that drift round the basin. The stone and the steel are drawn with the grounds
// (render/art-center.js: fountainStone); the water is one geometry for every Art Center (fountainWater).
import * as THREE from 'three';
import { GU } from './scene.js';
import { GLSL_NOISE } from './fountains.js';
import { ARTC_FOUNTAIN as F } from '/shared/artcenter-layout.js';

const TAU = Math.PI * 2, G = 9.8;
const K_OUT = 0, K_SHEET = 1, K_ARC = 2, K_IN = 3, K_JET = 4, K_PLUME = 5;
const WATER_IN = F.tierH - 0.06;                     // the inner pool's surface, just under its lip
const ARCS = 12, ARC_FROM = F.rIn - 0.1, ARC_TO = 1.3, ARC_APEX = 2.5;
const JETS = 8, JET_R = 1.78, JET_MAX = 3.6;
const PLUME_TOP = F.spiral + 1.9;
const LIP = { r0: F.tier + 0.02, y0: F.tierH - 0.04, v: 0.5, y1: F.water };
const LIP_T = Math.sqrt(2 * (LIP.y0 - LIP.y1) / G), LIP_R = LIP.r0 + LIP.v * LIP_T;
// the programme: twelve 4 s slots; which slots each half of the arcs plays in (a bit a slot)
const bits = a => a.reduce((m, on, k) => m | (on ? 1 << k : 0), 0);
const ARC_A = bits([1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 0, 0]), ARC_B = bits([0, 1, 0, 1, 1, 1, 1, 0, 0, 1, 1, 0]);

// ------------------------------------------------------------------ the stone and the steel (furniture geometry)
/** The fountain's stone and its spiral, drawn into f about the fountain's middle (its y: the forecourt's). */
export function fountainStone(f) {
  const e = 2e-3, r = F.r, ri = F.rIn, h = F.rim;
  f.col('#ebe7de');   // the basin's rim: white stone, a coping a little proud
  f.lathe(0, 0, [[r, 0], [r, h - 0.08], [r + 0.07, h - 0.08], [r + 0.07, h], [ri, h], [ri, h - e], [ri, 0.1]], 72);
  f.col('#1f2629'); f.lathe(0, 0, [[ri, 0.1], [0, 0.1]], 48);   // its floor, dark: the water reads deep
  f.col('#ebe7de');   // the raised pool's wall
  f.lathe(0, 0, [[F.tier, 0.1], [F.tier, F.tierH - e], [F.tier, F.tierH], [F.tierIn, F.tierH], [F.tierIn, F.tierH - e], [F.tierIn, 0.5]], 56);
  f.col('#1b2124'); f.lathe(0, 0, [[F.tierIn, 0.5], [0, 0.5]], 40);
  f.col('#9aa0a6', 0, 11); f.lathe(0, 0, [[r + 0.006, h - 0.13], [r + 0.006, h - 0.085]], 72);   // a light under the coping all round
  // the nozzles: on the rim's inside, round the spiral
  f.col('#3a3f44');
  for (let k = 0; k < ARCS; k++) { const a = k * TAU / ARCS; f.cyl(Math.sin(a) * (ARC_FROM + 0.02), Math.cos(a) * (ARC_FROM + 0.02), 0.06, h - 0.08, h + 0.02, 8); }
  for (let k = 0; k < JETS; k++) { const a = (k + 0.5) * TAU / JETS; f.cyl(Math.sin(a) * JET_R, Math.cos(a) * JET_R, 0.07, 0.5, WATER_IN + 0.04, 8); }
  // the spiral: a dark plinth, three ribbons of steel twisting up round a cone, a light up each one's outer edge
  f.col('#2a2f33'); f.cyl(0, 0, 0.62, 0.5, F.tierH + 0.08, 24);
  const N = 40, y0 = F.tierH + 0.08, y1 = F.spiral;
  for (let q = 0; q < 3; q++) {
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = q * TAU / 3 + t * TAU * 1.15, rad = 0.82 * (1 - t) + 0.12 * t, y = y0 + (y1 - y0) * t;
      const c = [Math.sin(a) * rad, y, Math.cos(a) * rad];
      const out = [Math.sin(a), 0, Math.cos(a)], tw = 0.35 + t * 1.1, w = 0.46 * (1 - t) + 0.1 * t;   // (its width turns from upright to flat as it rises)
      const d = [out[0] * Math.sin(tw), Math.cos(tw), out[2] * Math.sin(tw)];
      pts.push([[c[0] - d[0] * w / 2, c[1] - d[1] * w / 2, c[2] - d[2] * w / 2], [c[0] + d[0] * w / 2, c[1] + d[1] * w / 2, c[2] + d[2] * w / 2]]);
    }
    f.col('#d9dee2');
    for (let i = 0; i < N; i++) {
      const [a0, b0] = pts[i], [a1, b1] = pts[i + 1];
      const u = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], v = [b0[0] - a0[0], b0[1] - a0[1], b0[2] - a0[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
      f.quad([a0, a1, b1, b0], n.map(x => x / l)); f.quad([a0, a1, b1, b0], n.map(x => -x / l));   // (both faces)
    }
    f.col('#cfd6dc', 0, 11);
    for (let i = 0; i < N; i++) f.rod(pts[i][1], pts[i + 1][1], 0.028, 5);
  }
}

// ------------------------------------------------------------------ the water
function waterGeometry() {
  const P = [], N = [], W = [], I = [];
  const v = (x, y, z, nx, ny, nz, k, a, b, c) => { P.push(x, y, z); N.push(nx, ny, nz); W.push(k, a, b, c); return P.length / 3 - 1; };
  const grid = (rows, cols, at, wrap = true) => {
    const base = P.length / 3, nc = wrap ? cols : cols + 1;
    for (let i = 0; i <= rows; i++) for (let j = 0; j < nc; j++) v(...at(i, j));
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const j1 = wrap ? (j + 1) % cols : j + 1, a = base + i * nc + j, b = base + i * nc + j1, c = base + (i + 1) * nc + j, d = base + (i + 1) * nc + j1;
      I.push(a, c, b, b, c, d);
    }
  };
  const disc = (r0, r1, y, k, rings, seg) => grid(rings, seg, (i, j) => { const r = r0 + (r1 - r0) * i / rings, a = TAU * j / seg; return [Math.sin(a) * r, y, Math.cos(a) * r, 0, 1, 0, k, r, a, 0]; });
  disc(F.tier + 0.01, F.rIn, F.water, K_OUT, 16, 96);
  disc(0.6, F.tierIn, WATER_IN, K_IN, 12, 64);
  // the sheet spilling over the raised pool's lip all round
  grid(8, 72, (i, j) => {
    const t = LIP_T * i / 8, r = LIP.r0 + LIP.v * t, y = LIP.y0 - 0.5 * G * t * t, a = TAU * j / 72, dy = -G * t, L = Math.hypot(LIP.v, dy);
    return [Math.sin(a) * r, y, Math.cos(a) * r, Math.sin(a) * -dy / L, LIP.v / L, Math.cos(a) * -dy / L, K_SHEET, i / 8, a, 0];
  });
  const tube = (pts, rad, k, seed, ang, taper = 0.35) => {
    const n = pts.length - 1, side = 6;
    grid(n, side, (i, j) => {
      const p = pts[i], q = pts[Math.min(n, i + 1)], o = pts[Math.max(0, i - 1)];
      const tx = q[0] - o[0], ty = q[1] - o[1], tz = q[2] - o[2], tl = Math.hypot(tx, ty, tz) || 1;
      const T = [tx / tl, ty / tl, tz / tl], up = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      let A = [T[1] * up[2] - T[2] * up[1], T[2] * up[0] - T[0] * up[2], T[0] * up[1] - T[1] * up[0]]; const al = Math.hypot(...A); A = A.map(x => x / al);
      const B = [T[1] * A[2] - T[2] * A[1], T[2] * A[0] - T[0] * A[2], T[0] * A[1] - T[1] * A[0]];
      const th = TAU * j / side, c = Math.cos(th), s = Math.sin(th), r = rad * (1 - taper * i / n);
      const nx = A[0] * c + B[0] * s, ny = A[1] * c + B[1] * s, nz = A[2] * c + B[2] * s;
      return [p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz, k, i / n, ang, seed];
    });
  };
  for (let k = 0; k < ARCS; k++) {
    const a = k * TAU / ARCS, s = Math.sin(a), c = Math.cos(a), x0 = s * ARC_FROM, z0 = c * ARC_FROM, x1 = s * ARC_TO, z1 = c * ARC_TO, y0 = F.rim - 0.02, pts = [];
    for (let i = 0; i <= 22; i++) { const u = i / 22; pts.push([x0 + (x1 - x0) * u, y0 + (WATER_IN - y0) * u + 4 * (ARC_APEX - y0) * u * (1 - u), z0 + (z1 - z0) * u]); }
    tube(pts, 0.03, K_ARC, k, a, 0.3);
  }
  for (let k = 0; k < JETS; k++) {
    const a = (k + 0.5) * TAU / JETS, x = Math.sin(a) * JET_R, z = Math.cos(a) * JET_R, pts = [];
    for (let i = 0; i <= 12; i++) pts.push([x, WATER_IN + (JET_MAX - WATER_IN) * i / 12, z]);
    tube(pts, 0.05, K_JET, k, a, 0.5);
  }
  { const pts = []; for (let i = 0; i <= 16; i++) pts.push([0, F.tierH + 0.1 + (PLUME_TOP - F.tierH - 0.1) * i / 16, 0]); tube(pts, 0.075, K_PLUME, 0, 0, 0.55); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aW', new THREE.Float32BufferAttribute(W, 4));
  g.setIndex(I);
  g.computeBoundingSphere();
  return g;
}

function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0.05, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = GU.uTime; sh.uniforms.uNight = GU.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aW; varying vec4 vW; varying vec3 vLP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = aW; vLP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime, uNight; varying vec4 vW; varying vec3 vLP;
${GLSL_NOISE}
const float AF_TAU = 6.2831853;
vec2 afRing(float r, float R, float t) { float d = abs(r - R); return vec2(sin(d * 24.0 - t * 6.5), cos(d * 24.0 - t * 6.5) * sign(r - R)) * exp(-d * 2.4); }
float afSpots(vec2 p, float R, float n, float off, float rad) { float a = atan(p.x, p.y), k = floor(a / AF_TAU * n - off + 0.5), b = (k + off) * AF_TAU / n; return smoothstep(rad, 0.0, length(p - vec2(sin(b), cos(b)) * R)); }
vec3 afHue(float x) { return pow(0.5 + 0.5 * cos(AF_TAU * (x + vec3(0.0, 0.33, 0.67))), vec3(1.3)); }
// the programme: 48 s in twelve slots
float afArcOn(int g, int slot) { int m = g == 0 ? ${ARC_A} : ${ARC_B}; return float((m >> slot) & 1); }
float afJetH(int slot, float t, float a, float i) {   // a dancing jet's height (0–1 of its tallest) in slot
  if (slot < 4) return 0.3 + 0.7 * (0.5 + 0.5 * sin(t * 2.1 - a));                               // a wave chasing round
  if (slot < 7) return 0.18 + 0.08 * sin(t * 3.0 + a * 2.0);                                     // low, while every arc leaps
  if (slot < 8) return 0.15 + 0.85 * pow(0.5 + 0.5 * sin(t * 3.1416 - 1.5708), 1.5);            // alone: rising together
  if (slot < 11) return 0.25 + 0.6 * (0.5 + 0.5 * sin(t * 1.7 + mod(i, 2.0) * 3.1416));          // in pairs
  return 0.12;                                                                                    // still: the plume's turn
}
float afPlumeH(int slot, float t) { return slot == 11 || slot == 7 ? 1.0 : 0.62 + 0.12 * sin(t * 0.8); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float afK = vW.x, afT = uTime, afCyc = mod(afT, 48.0);
int afSlot = int(floor(afCyc / 4.0)), afPrev = (afSlot + 11) - 12 * ((afSlot + 11) / 12);
float afTs = afCyc - float(afSlot) * 4.0, afBlend = smoothstep(0.0, 1.4, afTs);
vec3 deep = vec3(0.03, 0.2, 0.26), shallow = vec3(0.24, 0.52, 0.56), foamC = vec3(0.94, 0.97, 0.98);
float afA = 0.7, foam = 0.0; vec2 slope = vec2(0.0);
float afR = length(vLP.xz); vec2 afDir = afR > 1e-4 ? vLP.xz / afR : vec2(0.0);
float afLit = 0.0; vec3 afLight = vec3(0.0);
if (afK < 0.5) {                        // the basin: rippled where the sheet lands, gently stirred
  vec2 a = afRing(afR, ${LIP_R.toFixed(3)}, afT);
  slope = afDir * a.y * 0.09 + 0.03 * vec2(fwN(vLP.xz * 2.5 + afT * 0.35) - 0.5, fwN(vLP.zx * 2.5 - afT * 0.31) - 0.5);
  float rq = (afR - ${LIP_R.toFixed(3)}) / 0.14;
  foam = exp(-rq * rq) * (0.4 + 0.6 * fwN(vec2(atan(vLP.x, vLP.z) * 20.0, afR * 8.0 - afT * 2.4)));
  diffuseColor.rgb = mix(deep, shallow, 0.3 + 0.3 * smoothstep(${(F.rIn - 0.6).toFixed(2)}, ${F.rIn.toFixed(2)}, afR));
  afA = 0.74;
  float sp = afSpots(vLP.xz, ${(F.rIn - 0.55).toFixed(2)}, ${ARCS}.0, 0.0, 0.45);   // the lamps under each arc's nozzle
  afLight = afHue(afT * 0.04 + atan(vLP.x, vLP.z) / AF_TAU) * (0.18 + 1.4 * sp * sp); afLit = 1.0;
} else if (afK < 1.5) {                 // the sheet over the lip: streaks running down
  float st = fwN(vec2(vW.z * 30.0, vW.y * 3.0 - afT * 3.0)), streams = smoothstep(0.15, 0.5, fwN(vec2(vW.z * 11.0, 0.7)) * 0.6 + 0.4 * st);
  afA = (0.2 + 0.5 * st) * streams * smoothstep(1.0, 0.8, vW.y) + 0.12;
  foam = smoothstep(0.5, 1.0, vW.y) * 0.6 + st * 0.25;
  diffuseColor.rgb = mix(shallow, foamC, 0.35); slope = vec2(st - 0.5) * 0.3;
  afLight = afHue(afT * 0.04 + vW.z / AF_TAU) * 0.9; afLit = 1.0;
} else if (afK < 2.5) {                 // an arc: on in its half's slots, its water running out along it, then the tail away
  int g = int(mod(vW.w, 2.0) + 0.5);
  float on = afArcOn(g, afSlot), was = afArcOn(g, afPrev);
  float front = on > 0.5 ? (was > 0.5 ? 1.0 : clamp(afTs / 1.1, 0.0, 1.0)) : 1.0;
  float tail = on > 0.5 ? 0.0 : (was > 0.5 ? clamp(afTs / 0.9, 0.0, 1.0) : 1.01);
  float u = vW.y;
  if (u > front || u < tail) discard;
  float p = fract(u * 5.0 - afT * 2.6 + vW.w * 0.37), br = fwN(vec2(u * 20.0 - afT * 8.0, vW.z * 3.0 + vW.w));
  afA = (0.2 + 0.45 * smoothstep(0.0, 0.3, p) * smoothstep(1.0, 0.6, p)) * (0.55 + 0.45 * br) * smoothstep(0.0, 0.06, front - u + 0.02);
  foam = 0.15 + 0.35 * br * u + smoothstep(0.08, 0.0, front - u) * 0.5;
  diffuseColor.rgb = mix(shallow, foamC, 0.35);
  afLight = afHue(afT * 0.04 + vW.z / AF_TAU) * 1.3; afLit = 1.0;
} else if (afK < 3.5) {                 // the raised pool: rippled where the arcs, the jets and the plume come down
  vec2 a = afRing(afR, ${ARC_TO.toFixed(2)}, afT * 1.2), b = afRing(afR, ${JET_R.toFixed(2)}, afT * 1.07 + 1.3);
  slope = afDir * (a.y * 0.08 + b.y * 0.06) + 0.03 * vec2(fwN(vLP.xz * 5.0 + afT) - 0.5, fwN(vLP.zx * 5.0 - afT) - 0.5);
  float jq = afSpots(vLP.xz, ${JET_R.toFixed(2)}, ${JETS}.0, 0.5, 0.32), aq = afSpots(vLP.xz, ${ARC_TO.toFixed(2)}, ${ARCS}.0, 0.0, 0.3);
  foam = jq * jq * 0.8 + aq * 0.5 * smoothstep(0.35, 0.75, fwN(vLP.xz * 14.0 + afT * 3.0)) + smoothstep(${(F.tierIn - 0.12).toFixed(2)}, ${F.tierIn.toFixed(2)}, afR) * 0.4;
  diffuseColor.rgb = mix(deep, shallow, 0.55); afA = 0.8;
  afLight = afHue(afT * 0.04 + atan(vLP.x, vLP.z) / AF_TAU + 0.5) * (0.22 + 1.3 * jq); afLit = 1.0;
} else if (afK < 4.5) {                 // a dancing jet: as high as its dance says now, foaming at its top
  float a = vW.z, i = vW.w;
  float h = mix(afJetH(afPrev, afT, a, i), afJetH(afSlot, afT, a, i), afBlend);
  float u = vW.y;
  if (u > h) discard;
  float br = fwN(vec2(u * 24.0 - afT * 9.0, vW.z * 4.0 + i)), top = smoothstep(h - 0.12, h, u);
  afA = (0.3 + 0.35 * br) * (1.0 - 0.6 * top) + top * 0.25;
  foam = 0.2 + 0.4 * br + top * 0.6;
  diffuseColor.rgb = mix(shallow, foamC, 0.45);
  afLight = afHue(afT * 0.04 + a / AF_TAU + 0.5) * 1.5; afLit = 1.0;
} else {                                // the plume through the spiral
  float h = mix(afPlumeH(afPrev, afT), afPlumeH(afSlot, afT), afBlend), u = vW.y;
  if (u > h) discard;
  float br = fwN(vec2(u * 18.0 - afT * 10.0, vW.z * 3.0)), top = smoothstep(h - 0.1, h, u);
  afA = (0.35 + 0.3 * br) * (1.0 - 0.5 * top) + top * 0.3;
  foam = 0.3 + 0.4 * br + top * 0.5;
  diffuseColor.rgb = mix(shallow, foamC, 0.55);
  afLight = vec3(1.0, 0.86, 0.62) * 1.4; afLit = 1.0;
}
foam = clamp(foam, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, foamC, foam * 0.85);
diffuseColor.a = clamp(afA + foam * 0.3, 0.0, 0.95);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = normalize(normal + (viewMatrix * vec4(-slope.x, 0.0, -slope.y, 0.0)).xyz);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.06, 0.5, foam);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
// after dark: lit from below, in colours drifting round the basin
totalEmissiveRadiance += uNight * afLit * afLight * (0.55 + 0.6 * foam);`);
  };
  m.customProgramCacheKey = () => 'mvw-art-fountain-water';
  return m;
}

let shared = null;
/** The water's geometry (about the fountain's middle, at the forecourt's level) and its material: one for every Art Center. */
export function fountainWater() { return shared || (shared = { geo: waterGeometry(), mat: waterMaterial() }); }
