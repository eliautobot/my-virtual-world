// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Tyre smoke (2026-10-05; rebuilt 2026-12-14: "the effect we have now feels like it's lacking"). Burnouts, handbrake
// slides and drifts lay down billowing, sunlit clouds of burnt rubber that hang over the road and drift off on the wind.
//
// Each puff is a soft camera-facing billow (one of four baked shapes, with its own relief so the sun lights one side and
// the far side falls into its own shade; thin edges glow when the sun is behind it). It leaves the tyre with the wheel's
// own motion plus a throw backwards off a spinning tyre, slows in the air, rises a little warm, turns in eddies, follows
// the weather's wind, swells to a few metres and thins as it spreads, and settles into the road without a hard line.
// Its whole flight is worked out on the GPU from where and how it began: the CPU writes only new puffs (no per-frame
// updates of the pool) and the pool is one draw call, hidden while nothing smokes. Rates follow time, not frame rate.
// Fed with the same wheel states as the tyre marks (player/vehicles.js).
import * as THREE from 'three';
import { GU } from './scene.js';

/** Per graphics quality: the pool (most puffs alive at once), how many a second a fully spinning tyre makes, lifetime (s). */
export const SMOKE_QUALITY = Object.freeze({
  high: { pool: 1400, rate: 44, life: [3.6, 6.4] },
  medium: { pool: 700, rate: 26, life: [3.0, 5.2] },
  low: { pool: 320, rate: 13, life: [2.4, 4.0] },
});
export const SMOKE_SLIP = 0.4;   // below this a tyre grips (or only squeals): marks may start sooner, smoke doesn't
const DRAG = 1.6, MAX_DT = 0.1;
/** How hard a slipping tyre smokes, 0..1. */
export const smokeAmount = slip => Math.pow(Math.min(1, Math.max(0, (slip - SMOKE_SLIP) / (1 - SMOKE_SLIP))), 1.15);
/** Where a puff is t seconds after it left p0 with v0 (m/s), in wind w (m/s), with the drag and buoyancy the shader uses (no eddies). */
export function puffAt(p0, v0, w, t, rise = 0.55, k = DRAG) {
  const e = Math.exp(-k * t), f = (1 - e) / k;
  return { x: p0.x + w.x * t + (v0.x - w.x) * f, y: p0.y + v0.y * f + rise * (t - f) / k, z: p0.z + w.z * t + (v0.z - w.z) * f };
}

/** Four baked billows (2×2 atlas): density in R; its relief as a normal in G, B (x, y; z implied). */
export function puffAtlas(size = 128) {
  const S = size * 2, data = new Uint8Array(S * S * 4);
  let seed = 0x5eed1234;
  const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const G = 32, grads = Array.from({ length: 4 }, () => Float32Array.from({ length: G * G }, () => rnd() * Math.PI * 2));
  const noise = (g, x, y) => { // tiling gradient noise on a G×G lattice
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, s = t => t * t * (3 - 2 * t);
    const d = (i, j) => { const a = g[((yi + j) & (G - 1)) * G + ((xi + i) & (G - 1))]; return Math.cos(a) * (xf - i) + Math.sin(a) * (yf - j); };
    const u = s(xf), v = s(yf);
    return (d(0, 0) * (1 - u) + d(1, 0) * u) * (1 - v) + (d(0, 1) * (1 - u) + d(1, 1) * u) * v;
  };
  const dens = new Float32Array(size * size);
  for (let k = 0; k < 4; k++) {
    const g = grads[k], ox = (k % 2) * size, oy = (k >> 1) * size;
    // a few overlapping lobes make a billow, not a disc
    const lobes = Array.from({ length: 5 }, (_, i) => ({ x: (rnd() - 0.5) * 0.36, y: (rnd() - 0.5) * 0.3 + (i === 0 ? 0.04 : 0), r: 0.2 + rnd() * 0.12 }));
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5;
      let body = 0; for (const l of lobes) { const d = Math.hypot(u - l.x, v - l.y) / l.r; body = Math.max(body, 1 - d * d); }
      let n = 0, amp = 0.5, fr = 4;
      for (let o = 0; o < 4; o++) { n += noise(g, (u + 0.5) * fr, (v + 0.5) * fr) * amp; amp *= 0.5; fr *= 2; }
      const edge = Math.max(0, 1 - Math.hypot(u, v) / 0.5);
      dens[y * size + x] = Math.max(0, Math.min(1, (body + n * 0.9 - 0.12) * 1.25)) * Math.min(1, edge * 3);
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const at = (i, j) => dens[Math.min(size - 1, Math.max(0, j)) * size + Math.min(size - 1, Math.max(0, i))];
      const d = at(x, y), nx = (at(x - 2, y) - at(x + 2, y)) * 4.2, ny = (at(x, y - 2) - at(x, y + 2)) * 4.2;
      const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5;   // plus a rounded body
      const bx = nx + u * 1.8, by = ny + v * 1.8, l = Math.hypot(bx, by, 1);
      const o = ((oy + y) * S + ox + x) * 4;
      data[o] = Math.round(d * 255); data[o + 1] = Math.round((bx / l * 0.5 + 0.5) * 255); data[o + 2] = Math.round((by / l * 0.5 + 0.5) * 255); data[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
attribute vec3 aP0, aV0; attribute vec4 aT;   // born, life, seed, strength
uniform float uNow; uniform vec4 uWind;
varying vec2 vUv; varying float vA, vY, vGround, vR, vSeed; varying mat2 vRot;
void main() {
  float t = uNow - aT.x, life = aT.y, seed = aT.z, s = aT.w;
  if (t < 0.0 || t > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; return; }
  float k = ${DRAG.toFixed(2)}, e = exp(-k * t), f = (1.0 - e) / k, rise = 0.35 + 0.4 * seed;
  vec3 w = vec3(uWind.x, 0.0, uWind.z) * (0.85 + 0.3 * clamp(uWind.y, 0.0, 1.0));
  vec3 p = aP0 + w * t + (aV0 - w) * f; p.y = aP0.y + aV0.y * f + rise * (t - f) / k;
  // eddies: slow, growing swirl, each puff its own
  float ph = seed * 6.2832;
  p += vec3(sin(ph + t * 0.9), 0.35 * sin(ph * 1.7 + t * 0.7), cos(ph * 1.3 + t * 0.8)) * (0.22 * t);
  float r = (0.32 + 0.18 * seed) + (1.6 + 1.6 * s) * (1.0 - exp(-t * 0.75)) + 0.12 * t;
  float ground = aP0.y - 0.12;
  p.y = max(p.y, ground + r * 0.28);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = p + (right * position.x + up * position.y) * r;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  gl_Position = projectionMatrix * mv;
  // thicker while young and small, thinning as it spreads (the same rubber over more air), fading in and away
  float x = t / life;
  vA = s * (0.55 / (0.6 + 0.45 * r)) * smoothstep(0.0, 0.07, x) * (1.0 - smoothstep(0.45, 1.0, x));
  vA *= smoothstep(0.35, 1.4, -mv.z) * (1.0 - smoothstep(180.0, 260.0, -mv.z));   // through the camera: no wall; far: gone
  float a = ph + t * (seed - 0.5) * 0.5, c = cos(a), sn = sin(a);
  vRot = mat2(c, -sn, sn, c);
  vUv = position.xy; vY = wp.y; vGround = ground; vR = r; vSeed = seed;
}`;
const FRAG = /* glsl */`
uniform sampler2D uPuff; uniform vec3 uSunV, uSunC, uAmb; uniform float uNight;
varying vec2 vUv; varying float vA, vY, vGround, vR, vSeed; varying mat2 vRot;
void main() {
  if (vA <= 0.002) discard;
  vec2 q = vRot * vUv * 0.5;
  if (abs(q.x) > 0.5 || abs(q.y) > 0.5) discard;
  float cell = floor(vSeed * 3.999);
  vec2 uv = (q + 0.5 + vec2(mod(cell, 2.0), floor(cell / 2.0))) * 0.5;
  vec4 tx = texture2D(uPuff, uv);
  float d = tx.r; if (d < 0.01) discard;
  vec2 nb = vec2(transpose(vRot) * (tx.gb * 2.0 - 1.0));
  vec3 n = normalize(vec3(nb, sqrt(max(0.0, 1.0 - dot(nb, nb))) + 0.35));
  float lit = pow(clamp(dot(n, uSunV) * 0.5 + 0.5, 0.0, 1.0), 1.6);
  float behind = pow(clamp(-uSunV.z, 0.0, 1.0), 3.0) * (1.0 - d) * 0.9;       // sun behind the cloud: its thin edges glow
  float core = mix(1.0, 0.5, d * clamp(vA * 2.6, 0.0, 1.0));                   // light used up in the thick middle
  float under = mix(0.72, 1.0, clamp(n.y * 0.5 + 0.5, 0.0, 1.0));               // the underside sees the dark road, not the sky
  vec3 albedo = vec3(0.84, 0.85, 0.87) * mix(1.0, 0.93, vSeed);
  vec3 col = albedo * (uAmb * 0.5 * core * under + uSunC * (0.3 * lit * core + 0.16 * behind));
  float a = pow(d, 1.25) * vA * smoothstep(vGround - 0.02, vGround + 0.1 + 0.08 * vR, vY);   // settles into the road, no hard line
  gl_FragColor = vec4(col, min(a, 0.92));
}`;

export class TyreSmoke {
  constructor(scene, stage = null) {
    const Q = SMOKE_QUALITY[stage?.q?.name] || SMOKE_QUALITY.high;
    this.q = Q; this.stage = stage; const N = this.N = Q.pool;
    this.p0 = new Float32Array(N * 3); this.v0 = new Float32Array(N * 3); this.t = new Float32Array(N * 4);
    for (let k = 0; k < N; k++) this.t[k * 4] = -1e9;
    const g = this.geometry = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.aP0 = new THREE.InstancedBufferAttribute(this.p0, 3).setUsage(THREE.DynamicDrawUsage);
    this.aV0 = new THREE.InstancedBufferAttribute(this.v0, 3).setUsage(THREE.DynamicDrawUsage);
    this.aT = new THREE.InstancedBufferAttribute(this.t, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP0', this.aP0); g.setAttribute('aV0', this.aV0); g.setAttribute('aT', this.aT);
    g.instanceCount = N;
    this.u = { uNow: { value: 0 }, uWind: GU.uWind, uNight: GU.uNight, uPuff: { value: puffAtlas() },
      uSunV: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.6, 0.6, 0.6) } };
    this.mat = new THREE.ShaderMaterial({ name: 'TyreSmoke', transparent: true, depthWrite: false, uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.name = 'tyre-smoke'; this.mesh.visible = false;
    scene.add(this.mesh);
    this.next = 0; this.acc = new Map(); this.prev = new Map(); this.until = -1; this.dirty = []; this.now = 0;
    this.stats = { emitted: 0, live: 0 };
    this._sun = new THREE.Vector3(); this._amb = new THREE.Color();
  }
  /** Wheels of vehicle id this frame ([{ contact, slip, point }], world points), now in seconds; yaw: the car's heading. */
  wheels(id, wheels, now, yaw = 0) {
    for (let i = 0; i < (wheels?.length || 0); i++) {
      const w = wheels[i], p = w?.point, key = `${id}:${i}`, last = this.prev.get(key);
      if (!w?.contact || !p || !Number.isFinite(p.x)) { this.prev.delete(key); continue; }
      const dt = last ? Math.min(MAX_DT, Math.max(0, now - last.t)) : 0;
      // the wheel's own velocity over the ground (what the smoke starts with, part of)
      let vx = 0, vz = 0;
      if (last && dt > 1e-3) { vx = (p.x - last.x) / dt; vz = (p.z - last.z) / dt; const m = Math.hypot(vx, vz); if (m > 70) { vx *= 70 / m; vz *= 70 / m; } }
      if (last) { last.x = p.x; last.y = p.y; last.z = p.z; last.t = now; } else this.prev.set(key, { x: p.x, y: p.y, z: p.z, t: now });
      const s = smokeAmount(w.slip || 0);
      if (s <= 0 || dt <= 0) { this.acc.delete(key); continue; }
      const a = (this.acc.get(key) || 0) + s * this.q.rate * dt;
      let n = Math.floor(a); this.acc.set(key, a - n);
      // spread along the frame's travel, so a fast slide leaves a continuous trail, not clumps
      for (let j = 0; n > 0; n--, j++) {
        const back = (j + Math.random()) / Math.max(1, Math.floor(a));
        this.emit(p.x - vx * dt * back, p.y, p.z - vz * dt * back, vx, vz, yaw, s, now - dt * back);
      }
    }
  }
  emit(x, y, z, vx, vz, yaw, s, born) {
    const k = this.next; this.next = (this.next + 1) % this.N;
    // a spinning tyre throws its smoke backwards (the car's forward is (cos yaw, −sin yaw)); a sliding one leaves it
    // where it was made, moving partly with the car
    const bx = -Math.cos(yaw), bz = Math.sin(yaw), speed = Math.hypot(vx, vz), throwBack = (1.3 + 2.6 * s) * (1 - 0.65 * Math.min(1, speed / 14)) * (0.6 + 0.8 * Math.random());
    const p = k * 3, r = () => Math.random() - 0.5;
    this.p0[p] = x + r() * 0.3; this.p0[p + 1] = y + 0.12; this.p0[p + 2] = z + r() * 0.3;
    this.v0[p] = vx * 0.3 + bx * throwBack + r() * 1.4; this.v0[p + 1] = 0.5 + Math.random() * 0.9; this.v0[p + 2] = vz * 0.3 + bz * throwBack + r() * 1.4;
    const L = this.q.life, life = (L[0] + (L[1] - L[0]) * Math.random()) * (0.75 + 0.25 * s);
    const o = k * 4; this.t[o] = born; this.t[o + 1] = life; this.t[o + 2] = Math.random(); this.t[o + 3] = 0.45 + 0.55 * s;
    this.dirty.push(k); this.stats.emitted++;
    this.until = Math.max(this.until, born + life);
  }
  update(now, dt) {
    this.now = now; this.u.uNow.value = now;
    this.mesh.visible = now < this.until;
    if (this.dirty.length) {
      // only the new puffs go to the GPU: one range, or two when the ring wrapped
      const d = this.dirty, N = this.N, first = d[0], count = Math.min(N, d.length), wraps = first + count > N;
      for (const [attr, size] of [[this.aP0, 3], [this.aV0, 3], [this.aT, 4]]) {
        attr.clearUpdateRanges();
        if (count >= N) attr.addUpdateRange(0, N * size);
        else if (wraps) { attr.addUpdateRange(first * size, (N - first) * size); attr.addUpdateRange(0, (first + count - N) * size); }
        else attr.addUpdateRange(first * size, count * size);
        attr.needsUpdate = true;
      }
      this.dirty = [];
    }
    if (!this.mesh.visible) return;
    // light: the scene's sun (in view space for the billows' relief) and its sky
    const st = this.stage;
    if (st?.sun && st.camera) {
      const L = st.sun, cam = st.camera;
      this._sun.copy(L.position).sub(L.target.position).normalize().transformDirection(cam.matrixWorldInverse);
      this.u.uSunV.value.copy(this._sun);
      this.u.uSunC.value.copy(L.color).multiplyScalar(L.intensity);
      const H = st.hemi; if (H) this.u.uAmb.value.copy(H.color).lerp(this._amb.copy(H.groundColor), 0.4).multiplyScalar(H.intensity * 1.6);
    }
  }
  dispose() { this.mesh.removeFromParent(); this.geometry.dispose(); this.mat.dispose(); this.u.uPuff.value.dispose(); }
}
