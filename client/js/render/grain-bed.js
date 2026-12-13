// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fill the space between modelled ears with sprays of fine straw. The sheets travel in
// the same instance as the hero ears, so every tramline, clearing and gust matches.
import * as THREE from 'three';

let atlas;
export function grainMap() {
  if (atlas) return atlas;
  const sheet = document.createElement('canvas');
  sheet.width = 512; sheet.height = 256;
  const ctx = sheet.getContext('2d');
  let seed = 71;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const stalks = [];
  for (let i = 0; i < 88; i++) {
    const u = (i + rand()) / 88;
    const x = 23 + u * 466, y = 46 + 80 * rand() + 37 * (u - 0.5) ** 2;
    stalks.push([x, y, (u - 0.5) * 0.44 + 0.32 * (rand() - 0.5)]);
  }
  for (const [x, y, angle] of stalks.sort((a,b) => a[1] - b[1])) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(angle);
    const v = 73 + 26 * rand();
    const tone = (l, s = 45) => 'hsl(43 ' + s + '% ' + l + '%)';
    ctx.fillStyle = tone(v - 39);
    ctx.fillRect(-1.9, 0, 3.8, 240);
    ctx.fillStyle = tone(v - 19); ctx.fillRect(-1.4, 0, 1.7, 125);
    ctx.strokeStyle = tone(v, 52); ctx.lineWidth = 0.87;
    for (let j = 0; j < 7; j++) {
      const s = j % 2 ? -1 : 1, d = 13 - j * 4.2;
      ctx.fillStyle = tone(v - (s > 0 ? 12 : 3));
      ctx.beginPath(); ctx.ellipse(2.3 * s, d, 2.7, 6.7, 0.41 * s, 0, 6.29); ctx.fill();
      ctx.beginPath(); ctx.moveTo(4 * s, d - 2); ctx.lineTo(8 * s, d - 16); ctx.stroke();
    }
    ctx.restore();
  }
  // The three-dimensional ears sample unmodified white.
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 16, 16);
  atlas = new THREE.CanvasTexture(sheet);
  atlas.colorSpace = THREE.SRGBColorSpace;
  return atlas;
}

export function withStraw(geometry) {
  const { position, normal, color, aTint } = geometry.attributes;
  const p = [...position.array], n = [...normal.array], c = [...color.array], t = [...aTint.array];
  const uv = [], index = [...geometry.index.array];
  for (let i = 0; i < position.count; i++) uv.push(8/512, 1 - 8/256);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI / 3, u = Math.cos(a), z = Math.sin(a), b = t.length;
    for (const side of [-1, 1]) for (const h of [0, 1]) {
      const d = side * (0.46 + 0.33 * h);
      p.push(u*d - z*0.08, 0.33 + h*(0.75 + 0.04*i), z*d + u*0.08);
      n.push(Math.round(53*u*side), 115, Math.round(53*z*side));
      const k = h ? 255 : 76;
      c.push(k,k,k); t.push(1);
      uv.push(side < 0 ? 0.006 : 0.994, h ? 0.935 : 0.01);
    }
    index.push(b,b+1,b+2,b+2,b+1,b+3);
  }
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  geometry.setAttribute('normal', new THREE.Int8BufferAttribute(n, 3, true));
  geometry.setAttribute('color', new THREE.Uint8BufferAttribute(c, 3, true));
  geometry.setAttribute('aTint', new THREE.Uint8BufferAttribute(t, 1));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}
