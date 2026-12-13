// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Tapered trunks and limbs carry cut-out, bent sprays. No billboard tracking or transparency
// sorting: every branch has a fixed attachment, including the cheaper middle-distance tier.
import * as THREE from 'three';

const TAU = Math.PI * 2, TURN = 2.39996323;
function random(seed) {
  let a = seed;
  return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
}

// Linear RGB multipliers, not baked sunlight. The twig, each blade and its veins are painted
// once in object texture space; no runtime image dependencies. A swatch in the first
// gutter stays white for the wood. Rows run upwards, like the DataTexture's V coordinate.
const SIZE = 768, CELL = SIZE / 2, STRIP = 36, SCALE = CELL / 512;
function paint(data, tile) {
  const r = random(73819 + tile * 371), pine = tile === 2;
  const ox = tile % 2 * CELL, oy = (tile >> 1) * CELL + STRIP;
  function stroke(x, y, a, len, w, shade, style) {
    x *= SCALE; y *= SCALE; len *= SCALE; w *= SCALE;
    const c = Math.cos(a), s = Math.sin(a), bend = (r() - 0.5) * w * 0.43;
    const dx = len * c, dy = len * s;
    const x0 = Math.max(5, Math.floor(x + Math.min(0, dx) - w * 1.35));
    const x1 = Math.min(CELL - 6, Math.ceil(x + Math.max(0, dx) + w * 1.35));
    const y0 = Math.max(0, Math.floor(y + Math.min(0, dy) - w * 1.35));
    const y1 = Math.min(CELL - STRIP - 5, Math.ceil(y + Math.max(0, dy) + w * 1.35));
    const warmth = 0.73 + r() * 0.51, skew = r() * 0.27;
    for (let j = y0; j <= y1; j++) {
      for (let i = x0; i <= x1; i++) {
        const t = ((i - x) * c + (j - y) * s) / len;
        if (t <= 0 || t >= 1) continue;
        const bulb = t * (1 - t) * 4;
        const side = ((j - y) * c - (i - x) * s - bend * bulb) / w, edge = Math.abs(side);
        let power;
        if (style === 0) { // woody spine
          if (edge > 1 - t * 0.71) continue;
          power = shade * (1 - 0.32 * edge);
        } else if (style === 1) { // needles
          if (edge > 1 - t * t) continue;
          power = shade * (0.64 + 0.36 * t);
        } else {
          if (edge > 1.18) continue;
          const serration = Math.abs(((t * 7 + side * 0.3 + 2) % 1) - 0.5);
          const width = Math.sqrt(bulb) * (1.06 - t * skew - 0.18 * serration) * (1 - t * t * t * 0.82);
          if (edge > width) continue;
          const rib = (t * 5.8 - edge * 1.47 + 3) % 1;
          const vein = edge < 0.041 * (1 - t) ? 0.21 : rib < 0.084 ? 0.073 : 0;
          power = shade * (0.55 + 0.33 * t + (side > 0 ? 0.135 : -0.045) + vein + 0.12 * edge);
        }
        const p = ((oy + j) * SIZE + ox + i) * 4;
        data[p] = Math.min(255, power * (style ? 251 * warmth : 246));
        data[p + 1] = Math.min(255, power * (style ? 247 : 138));
        data[p + 2] = Math.min(255, power * (style ? 221 * (1.8 - warmth) : 97));
        data[p + 3] = 255;
      }
    }
  }
  const arms = [];
  function twig(x, y, endX, endY, width) {
    const dx = endX - x, dy = endY - y, a = Math.atan2(dy, dx);
    stroke(x, y, a, Math.hypot(dx, dy), width, 0.6, 0);
    arms.push({ x, y, dx, dy, a });
  }
  const root = 256, drift = (r() - 0.5) * 54;
  twig(root, -2, root + drift, 390, pine ? 7 : 5);
  const pairs = pine ? 11 : tile === 3 ? 5 : 4;
  for (const side of [-1, 1]) {
    for (let k = 0; k < pairs; k++) {
      const u = k / pairs, y = 32 + 274 * u + r() * 28;
      const spread = (pine ? 176 : 173) * (1 - u * u * 0.69);
      const tipX = root + drift * y / 390 + side * (spread + r() * 26);
      const tipY = y + (pine ? 81 : 119) * (1 - u * 0.52) + r() * 34;
      twig(root + drift * y / 390, y, tipX, tipY, 3.2 - u);
    }
  }
  if (!pine) {
    // Small lateral shoots spread light through the spray and break up its outer edge.
    const leaders = arms.slice();
    arms.length = 0;
    for (const { x, y, dx, dy, a } of leaders) {
      const n = Math.round(Math.hypot(dx, dy) / (tile === 3 ? 24 : 28));
      for (let j = 0; j <= n; j++) {
        const t = (j + 0.2) / (n + 0.3);
        const u = x + t * dx, v = y + t * dy, dir = a + (j % 2 ? -1 : 1) * (0.72 + r() * 0.82);
        const len = (48 + r() * 47) * (1.03 - 0.21 * t);
        twig(u, v, Math.max(34, Math.min(477, u + Math.cos(dir) * len)), Math.max(29, Math.min(424, v + Math.sin(dir) * len)), 1.75);
      }
    }
  }
  for (const { x, y, dx, dy, a } of arms) {
    const count = Math.max(2, Math.round(Math.hypot(dx, dy) / (pine ? 3.7 : tile === 3 ? 9 : 13)));
    const light = 0.64 + 0.62 * r();
    for (let i = 0; i < count; i++) {
      const t = (i + r()) / count, u = x + dx * t, v = y + dy * t;
      const dir = a + (i % 2 ? 1 : -1) * (0.57 + r() * 0.92) * (1 - t * 0.27);
      const length = pine ? 29 + r() * 36 : (tile === 1 ? 21 : tile === 3 ? 27 : 24) + r() * 18;
      const len = Math.min(length, Math.max(16, 448 - v), 498 - u, u - 14);
      const width = pine ? 1.3 + r() * 2.1 : len * (0.16 + r() * 0.14);
      stroke(u, v, dir, len, width, light * (0.44 + 0.68 * r()) * (0.81 + 0.33 * t), pine ? 1 : 2);
    }
  }
}

// Filter colour against covered samples, not dark empty space. Slightly bias distant
// coverage back towards the sprays, which otherwise vanish under a fixed alpha test.
function mip(src, size) {
  // The last non-power-of-two level (3 × 3) converges to a single sample.
  if (size === 3) {
    const sums = [0, 0, 0, 0];
    for (let p = 0; p < src.length; p += 4) {
      const a = src[p + 3]; sums[3] += a;
      for (let k = 0; k < 3; k++) sums[k] += src[p + k] * a;
    }
    return Uint8Array.from(sums, (s, i) => i === 3 ? s / 9 : s / Math.max(1, sums[3]));
  }
  const n = size >> 1, dst = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const a = (y * 2 * size + x * 2) * 4, b = a + 4, c = a + size * 4, d = c + 4, out = (y * n + x) * 4;
    const wa = src[a + 3], wb = src[b + 3], wc = src[c + 3], wd = src[d + 3], w = wa + wb + wc + wd;
    for (let k = 0; k < 3; k++) dst[out + k] = w ? (src[a + k] * wa + src[b + k] * wb + src[c + k] * wc + src[d + k] * wd) / w : 137;
    dst[out + 3] = Math.min(255, w * (size >= 32 ? 0.266 : 0.25));
  }
  return dst;
}

let atlas;
export function canopyMap() {
  if (atlas) return atlas;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = 136;
  for (let y = 0; y < STRIP - 8; y++) data.fill(255, y * SIZE * 4, (y * SIZE + 48) * 4);
  for (let tile = 0; tile < 4; tile++) paint(data, tile);
  atlas = foliageTexture(data, SIZE, 'tree-sprays');
  return atlas;
}

// Other cut-outs use the same coverage-preserving mip chain as the woodland.
export function foliageTexture(data, size, name) {
  const atlas = new THREE.DataTexture(data, size, size);
  atlas.name = name;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.magFilter = THREE.LinearFilter;
  atlas.anisotropy = 4;
  for (let n = size, source = data; n; n >>= 1) {
    atlas.mipmaps.push({ data: source, width: n, height: n });
    if (n > 1) source = mip(source, n);
  }
  atlas.needsUpdate = true;
  return atlas;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ray = (a, radius, y) => V(Math.cos(a) * radius, y, Math.sin(a) * radius);
const between = (a, b, t) => a.clone().lerp(b, t);
const SPECIES = {
  tree:    { seed: 73, height: 6.86, stem: 1.66, spread: 2.92, radius: 0.237, arms: 11, leaf: [0.34, 0.48, 0.076], bark: [0.2, 0.116, 0.062] },
  tree2:   { seed: 61, height: 9.19, stem: 2.4, spread: 2.01, radius: 0.192, arms: 13, leaf: [0.47, 0.61, 0.072], bark: [0.166, 0.095, 0.047] },
  birch:   { seed: 23, height: 8.28, stem: 2.61, spread: 1.75, radius: 0.135, arms: 11, leaf: [0.43, 0.68, 0.129], bark: [0.67, 0.62, 0.51] },
  conifer: { seed: 83, height: 9.22, stem: 1.62, spread: 2.27, radius: 0.178, arms: 8, leaf: [0.15, 0.36, 0.115], bark: [0.135, 0.077, 0.045] },
  bush:    { seed: 37, height: 1.18, stem: 0.08, spread: 0.89, radius: 0.056, arms: 7, leaf: [0.43, 0.59, 0.084], bark: [0.146, 0.086, 0.042] },
};

// City cultivars share the atlas and scaffold but have their own pruning, seed and clearance.
export class Branches {
  constructor(kind, band, cultivar = null) {
    this.spec = cultivar ? { ...SPECIES[kind], ...cultivar } : SPECIES[kind]; this.r = random(this.spec.seed); this.kind = kind; this.close = band === 'close';
    this.position = []; this.normal = []; this.colors = []; this.uv = []; this.tint = []; this.indices = [];
  }
  vertex(p, n, c, brightness, u, v, leaf) {
    this.position.push(p.x, p.y, p.z);
    n.normalize();
    this.normal.push(Math.round(n.x * 127), Math.round(n.y * 127), Math.round(n.z * 127));
    for (const k of c) this.colors.push(Math.min(255, Math.round(k * brightness * 255)));
    this.uv.push(Math.round(u * 65535), Math.round(v * 65535));
    return this.tint.push(leaf) - 1;
  }
  // Sweep a bending, tapered shoot. Keep a continuous frame along the rings.
  wood(path, radii, sides, trunk = false) {
    const start = this.tint.length;
    let axis = V(0, 0, 1);
    for (let j = 0; j < path.length; j++) {
      const p = path[j], dir = path[Math.min(j + 1, path.length - 1)].clone().sub(path[Math.max(j - 1, 0)]).normalize();
      const tangent = dir.clone().cross(axis).normalize();
      axis = tangent.clone().cross(dir).normalize();
      for (let i = 0; i < sides; i++) {
        const t = TAU * i / sides + 0.085 * j;
        const normal = axis.clone().multiplyScalar(Math.cos(t)).addScaledVector(tangent, Math.sin(t));
        const flare = trunk && this.close && i % 2 === 0 && j < 2;
        const bark = trunk ? 1 + 0.053 * Math.cos(i * 7.34 + j * 0.81) : 1;
        const point = p.clone().addScaledVector(normal, radii[j] * bark * (flare ? j ? 1.18 : 1.74 : 1));
        const shade = (0.87 + 0.22 * Math.sin(i * 7 + 0.3) + 0.13 * Math.sin(i * 1.47 + j * 1.22) + normal.y * 0.23)
          * (j === 0 && trunk ? 0.42 : 0.94);
        this.vertex(point, normal, this.spec.bark, shade, 0.0234375, 0.015625, 0);
        if (j === 0) continue;
        const a = start + (j - 1) * sides, b = a + i, c = a + (i + 1) % sides;
        this.indices.push(b, c, b + sides, c, c + sides, b + sides);
      }
    }
    if (trunk && this.kind === 'birch' && this.close) {
      // Dark lenticels follow the triangles of the papery bark; no detached boxes.
      const r = random(927);
      for (let j = 1; j < 5; j++) {
        for (let k = 0; k < 11; k++) {
          const i = Math.floor(sides * r()), t = 0.12 + r() * 0.76;
          const row = start + j * sides;
          const at = p => new THREE.Vector3().fromArray(this.position, p * 3);
          const a = at(row + i), d = at(row + (i + 1) % sides);
          const lo = between(a, at(row + sides + i), t);
          const hi = between(d, at(row + sides + (i + 1) % sides), t);
          const n = between(lo, hi, 0.5).sub(between(path[j], path[j + 1], t)).normalize();
          const edge = (u, h) => {
            const p = between(lo, hi, u).addScaledVector(n, 0.003);
            p.y += h;
            return this.vertex(p, n, [0.071, 0.046, 0.038], 0.93, 0.0234375, 0.015625, 0);
          };
          const h = 0.008 + r() * 0.021;
          const l = edge(0, -0.008), mid = edge(0.4, h), low = edge(0.45, -h), end = edge(1, 0.012);
          this.indices.push(l, low, mid, mid, low, end);
        }
      }
    }
  }
  // A fan of leaves follows a curved centreline. Orientation is independent of the
  // observer, unlike crossed camera-facing billboards. The outer corners catch more sky.
  spray(start, direction, width, roll, tile, gain, folded = false) {
    const { leaf, height } = this.spec, front = direction.clone().normalize();
    const lateral = V(-front.z, 0, front.x).normalize().applyAxisAngle(front, roll);
    const flip = this.r() < 0.5 ? -1 : 1, rows = this.close ? 2 : 1, index = this.tint.length;
    const sag = (0.078 + 0.12 * this.r()) * direction.length();
    const rib = lateral.clone().cross(front).normalize().multiplyScalar(width * 0.14);
    const cols = folded ? 3 : 2;
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      for (let k = 0; k < cols; k++) {
        const side = k * 2 / (cols - 1) - 1;
        const p = start.clone().addScaledVector(direction, v).addScaledVector(lateral, width * side * 0.5);
        // Dip the outer edges and curl the tip: never present a flat plane edge-on.
        if (folded && side) p.addScaledVector(rib, -1.2 + side * 0.4 * v);
        p.y += 4 * sag * v * (1 - v);
        // Keep the edge corners of the sprays inside the species envelope at both tiers.
        const headroom = height - start.y;
        if (p.y > start.y + headroom * 0.76) p.y = start.y + headroom * 0.76 + (p.y - start.y - headroom * 0.76) * 0.36;
        const t = Math.max(0, Math.min(1, p.y / height));
        const n = V(p.x / this.spec.spread, 0.24 + 0.68 * t + 0.23 * v, p.z / this.spec.spread);
        n.addScaledVector(lateral, side * 0.41);
        const shade = gain * (0.47 + 0.55 * t) * (0.52 + 0.68 * v + side * 0.053);
        const u0 = (tile % 2) * CELL + CELL / 2 + side * flip * (CELL / 2 - 4);
        const v0 = (tile >> 1) * CELL + STRIP + 0.5 + v * (CELL - STRIP - 4);
        this.vertex(p, n, leaf, shade, u0 / SIZE, v0 / SIZE, 1);
      }
      if (j) {
        for (let k = 0; k < cols - 1; k++) {
          const a = index + (j - 1) * cols + k;
          this.indices.push(a, a + 1, a + cols, a + 1, a + 1 + cols, a + cols);
        }
      }
    }
  }
  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Int8BufferAttribute(this.normal, 3, true));
    g.setAttribute('uv', new THREE.Uint16BufferAttribute(this.uv, 2, true));
    g.setAttribute('color', new THREE.Uint8BufferAttribute(this.colors, 3, true));
    g.setAttribute('aTint', new THREE.Uint8BufferAttribute(this.tint, 1));
    g.setIndex(this.indices);
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

// Build the trunk and major scaffold once, with exactly the same anchor points in both
// bands. The middle tier sheds secondary twigs and bends, not the complexity of the outline.
function broadleaf(b) {
  const { r, spec: s, close } = b, { arms, height, spread, stem, radius } = s;
  const bush = b.kind === 'bush', birch = b.kind === 'birch', oak = b.kind === 'tree';
  const h = height - stem, phase = r() * TAU;
  const line = t => ray(phase + t * 3.5, radius * (0.43 + t * 1.19), stem + t * h * 0.82);
  const basal = [V(0, bush ? -0.1 : -0.24, 0), V(0, bush ? 0.03 : 0.18, 0), line(0)];
  const nodes = [0.24, 0.48, 0.75, 1].map(line);
  if (close && !bush) {
    const yoke = between(basal[1], basal[2], 0.39).add(ray(phase + 1.3, radius * 0.26, 0));
    b.wood([basal[0], basal[1], yoke, basal[2], ...nodes], [1.63, 1.21, 0.97, 0.94, 0.73, 0.57, 0.31, 0.085].map(x => x * radius), 10, true);
  } else b.wood([...basal, ...nodes], [1.63, 1.34, 0.94, 0.73, 0.57, 0.31, 0.085].map(x => x * radius), close ? 6 : 4, true);
  const scaffold = [], joints = [line(0), ...nodes];
  for (let i = 0; i < arms; i++) {
    const u = i / arms, t = u * 0.94, theta = i * TURN + phase + r() * 0.42;
    const t0 = Math.floor(t * 4);
    const start = between(joints[t0], joints[t0 + 1], t * 4 - t0);
    const reach = spread * (0.58 + r() * 0.14) * (1 - (oak ? 0.63 : 0.52) * Math.pow(u, oak ? 1.63 : 2.54));
    const tip = ray(theta, reach, stem + h * (0.32 + 0.51 * u + r() * 0.06));
    const elbow = between(start, tip, 0.41).add(ray(theta + Math.PI / 2, (r() - 0.5) * 0.44 * reach, (r() - 0.43) * reach * 0.39));
    const fork = between(elbow, tip, 0.51).add(ray(theta - 1.53, 0.16 * reach, 0.081 * reach));
    const size = radius * (0.56 - u * 0.36);
    if (close) b.wood([start, elbow, fork, tip], [size, size * 0.72, size * 0.37, size * 0.16], bush ? 3 : 4);
    else b.wood([start, elbow, tip], [size, size * 0.62, size * 0.13], 3);
    scaffold.push({ theta, u, elbow, tip, fork, size });
  }
  for (const { theta, u, elbow, tip, fork, size } of scaffold) {
    const count = close ? (bush || b.kind === 'tree2' ? 7 : 8) : 5;
    const scale = (s.shoot ?? (bush ? 0.436 : oak ? 1.37 : birch ? 1.03 : 1.23)) * (close ? 1 : 1.23);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.36) / count;
      const a = theta + (j % 2 ? -1 : 1) * ((1 - t) * 1.67 + r() * 0.54);
      const lift = j % 4 === 2 ? -0.43 : j % 3 === 0 ? 0.82 : 0.31;
      const base = close ? (t < 0.5 ? between(elbow, fork, t * 2) : between(fork, tip, t * 2 - 1)) : between(elbow, tip, t);
      const off = ray(a, 0.18 + r() * 0.13, 0.32 * lift).multiplyScalar(scale);
      const origin = base.clone().add(off);
      if (close) b.wood([base, origin], [size * 0.19, size * 0.053], 3);
      const dir = ray(a, 0.63 + r() * 0.24, (lift + (r() - 0.5) * 0.29) * (birch && lift < 0 ? 1.7 : 1)).multiplyScalar(scale);
      const roll = (r() - 0.5) * 2.21;
      const tile = !close ? 3 : birch ? 1 : r() < 0.77 ? 0 : 3;
      b.spray(close ? origin : base, dir, scale * (1.03 + 0.41 * r()), roll, tile, 0.77 + 0.48 * r() + 0.12 * u, close && j % 2 === 0);
    }
  }
  // Upright terminal sprays on the leader.
  for (let i = 0; i < 7; i++) {
    const a = phase + i * TURN;
    b.spray(line(1), ray(a, spread * 0.31, 0.18 * h * (0.8 + r() * 0.32)), spread * 0.68, r() - 0.5, 3, 1.13);
  }
}

function fir(b) {
  const { r, spec: s, close } = b, { height, stem, radius, spread } = s;
  b.wood([V(0, -0.3, 0), V(0, 0.16, 0), V(0, 1.1, 0), V(0, 4.8, 0), V(0, height - 0.28, 0)],
    [radius * 1.6, radius * 1.18, radius, radius * 0.63, 0.022], close ? 8 : 4, true);
  const whorls = s.whorls ?? 12;
  for (let j = 0; j < whorls; j++) {
    const u = j / whorls, y = stem + u * (height - stem) * 0.99;
    const n = s.radials ?? 6;
    // Soft new shoots overlap the previous whorl on the leader.
    if (close) for (let i = 0; i < 3; i++) {
      const a = 1.77 * j + i * TAU / 3;
      b.spray(V(0, y - 0.28, 0), ray(a, 0.38 + (1 - u) * 0.52, 0.86), 0.85 + 0.75 * (1 - u), 0.77, 2, 1.3);
    }
    for (let i = 0; i < n; i++) {
      const a = j * TURN + TAU * (i + r() * 0.27) / n, start = V(0, y + 0.48 * (r() - 0.5), 0);
      const length = spread * (1 - u * 0.94) * (0.88 + r() * 0.24);
      const dir = ray(a, length, length * (r() * 0.21 - 0.33) + u * u * 0.41);
      const knee = start.clone().addScaledVector(dir, 0.58);
      knee.y += 0.12;
      if (close) b.wood([start, knee], [length * 0.028, length * 0.012], 3);
      const width = 0.46 + length * (close ? 0.54 : 0.68);
      b.spray(start, dir, width, (r() - 0.5) * 1.53, 2, 1.26, close && i % 2 === 0);
      if (close) {
        for (const side of [-1, 1]) {
          const tip = ray(a + side * 0.53, 0.46 * length, (r() - 0.7) * 0.87);
          b.spray(knee, tip, width * 0.89, side * 0.88, 2, 0.92 + r() * 0.57);
        }
      } else b.spray(start, dir, width, 1.25, 2, 1.16);
    }
  }
  for (let i = 0; i < 4; i++) b.spray(V(0, height - 1.1, 0), ray(i * TURN, 0.19, 1.12), 0.54, 0.3, 2, 1.38);
}

/** Return one indexed mesh for the full layered canopy or a simplified mid-range tier.
 * Use canopyMap() with a two-sided alpha test at 0.42. The leaf normals face the open sky
 * on both sides. aTint distinguishes the animated sprays from untinted bark. */
export function branchTree(kind, band, cultivar) {
  const b = new Branches(kind, band, cultivar);
  if (kind === 'conifer') fir(b); else broadleaf(b);
  return b;
}

export function branchCanopy(kind, band) {
  return branchTree(kind, band).finish();
}
