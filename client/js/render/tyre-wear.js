// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Local ground imprint: red = tire rut, green = bent crop swath. World anchored,
// rebuilt from bounded strokes as the camera moves, never baked into terrain.
import * as THREE from 'three';
import { CROP_LIFE } from '../../../shared/vehicle-furrows.js';

const blank = new THREE.DataTexture(new Uint8Array(2), 1, 1, THREE.RGFormat);
blank.needsUpdate = true;
export const wearUniforms = { uTireMap: { value: blank }, uTireArea: { value: new THREE.Vector3() } };
export const wearGLSL = `
uniform sampler2D uTireMap;
uniform vec3 uTireArea;
vec2 tireWear(vec2 p) {
 if (uTireArea.z<=0.0) return vec2(0.0);
 vec2 uv=(p-uTireArea.xy)*uTireArea.z;
 float border=min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y));
 if(border<=0.0)return vec2(0.0);
 return texture2D(uTireMap,uv).rg*smoothstep(0.0,0.06,border);
}
`;

export class TireWear {
  constructor(quality = 'high') {
    this.size = quality === 'high' ? 768 : 512;
    this.span = this.size / 6;
    this.clear();
  }
  clear() {
    this.tracks = [];
    this.index = 0;
    this.epoch = null;
    this.seen = new Set();
    this.dirty = false;
    this.last = -1;
    this.refresh = Infinity;
    this.x = this.z = Infinity;
    this.tex?.dispose();
    this.tex = null;
    wearUniforms.uTireArea.value.set(0, 0, 0);
    wearUniforms.uTireMap.value = blank;
  }
  // For crops one stroke covers both ruts, with crushed stems between.
  // On other soft surfaces draw an independent mark for each tire.
  add(x, z, bx, bz, half, now) {
    const life = half ? CROP_LIFE : 32;
    this.tracks[this.index] = { x, z, bx, bz, half, end: now + life, life };
    this.index = (this.index + 1) % 6144;
    this.dirty = true;
  }
  receive(packet, now) {
    // A rebuilt island starts another sequence; IDs can repeat after an edit.
    if (this.epoch !== null && this.epoch !== packet.epoch) this.clear();
    this.epoch = packet.epoch;
    for (const [id, x, z, bx, bz, h, age] of packet.strokes) {
      if (this.seen.has(id)) continue;
      this.seen.add(id);
      if (this.seen.size > 4096) this.seen.delete(this.seen.values().next().value);
      this.add(x / 100, z / 100, bx / 100, bz / 100, h / 100, now - age);
    }
  }
  update(camera, now) {
    if (!this.tracks.length) return;
    if (now - this.last < 0.05) return;
    const span = this.span,
      n = this.size;
    const moved = Math.abs(camera.x - this.x) > span / 8 || Math.abs(camera.z - this.z) > span / 8;
    if (!moved && !this.dirty && now < this.refresh) return;
    this.last = now;
    this.dirty = false;
    this.refresh = Infinity;
    if (moved) {
      this.x = Math.round(camera.x);
      this.z = Math.round(camera.z);
    }
    const x0 = this.x - span / 2,
      z0 = this.z - span / 2;
    if (!this.tex) {
      this.tex = new THREE.DataTexture(new Uint8Array(n * n * 2), n, n, THREE.RGFormat);
      this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter;
      this.tex.name = 'vehicle-tire-tracks';
      wearUniforms.uTireMap.value = this.tex;
    }
    const pixels = this.tex.image.data;
    pixels.fill(0);
    let visible = 0,
      alive = 0;
    for (const s of this.tracks) {
      const ttl = s.end - now;
      if (ttl <= 0) continue;
      alive++;
      const fade = 0.2 * s.life;
      this.refresh = Math.min(this.refresh, now + Math.max(0.35, ttl - fade));
      if (Math.abs(s.bx - this.x) > span / 2 + 8 || Math.abs(s.bz - this.z) > span / 2 + 8) continue;
      visible++;
      stamp(
        pixels,
        n,
        (s.x - x0) * 6,
        (s.z - z0) * 6,
        (s.bx - x0) * 6,
        (s.bz - z0) * 6,
        s.half * 6,
        Math.min(1, ttl / fade) * 255
      );
    }
    if (!alive) {
      this.clear();
      return;
    }
    wearUniforms.uTireArea.value.set(x0, z0, visible ? 1 / span : 0);
    if (visible) this.tex.needsUpdate = true;
  }
}

// A capsule at each tire, not a rectangle spanning a bend.
function stamp(p, n, x, z, bx, bz, h, opacity) {
  const dx = bx - x,
    dz = bz - z,
    len = Math.hypot(dx, dz);
  if (len < 0.001) return;
  const ux = dx / len,
    uz = dz / len,
    r = h + 3;
  const x0 = Math.max(0, Math.floor(Math.min(x, bx) - r)),
    x1 = Math.min(n - 1, Math.ceil(Math.max(x, bx) + r));
  const z0 = Math.max(0, Math.floor(Math.min(z, bz) - r)),
    z1 = Math.min(n - 1, Math.ceil(Math.max(z, bz) + r));
  for (let j = z0; j <= z1; j++)
    for (let i = x0; i <= x1; i++) {
      const a = i + 0.5 - x,
        b = j + 0.5 - z,
        k = (j * n + i) * 2;
      const side = Math.abs(a * uz - b * ux),
        end = Math.max(0, -a * ux - b * uz, a * ux + b * uz - len);
      const rut = Math.min(1, (2.03 - Math.sqrt((side - h) ** 2 + end ** 2)) * 0.94);
      if (rut > 0) p[k] = Math.max(p[k], rut * opacity);
      if (h) {
        const squash = Math.min(1, (h + 2.5 - side) * 0.61, (3 - end) * 0.67);
        if (squash > 0) p[k + 1] = Math.max(p[k + 1], opacity * squash);
      }
    }
}
