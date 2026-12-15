// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Run from the source root after rebuilding a modular crowd library:
// node tools/chars/bake-portrait-skin.mjs [source-root] [output-directory]
// Keep the originals intact. Bake the 48-direction ambient occlusion,
// pigmentation, roughness and fitted lip coverage only for skin vertices.
import * as T from 'three';
import fs from 'node:fs';
import path from 'node:path';
import { fitMouth } from '../../client/js/render/oral-cavity.js';
import { crowdFitPlan, fitCrowdBuffer } from '../../shared/crowd-fit.js';
import { surfaceSignature } from '../../client/js/render/portrait-skin.js';

const clamp = (x) => Math.min(1, Math.max(0, x)),
  smooth = (a, b, x) => {
    x = clamp((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
function occlusion(g, scale) {
  const P = g.attributes.position.array,
    N = g.attributes.normal.array,
    I = g.index.array,
    n = P.length / 3,
    sz = 384,
    Z = new Float32Array(sz * sz),
    X = new Float32Array(n),
    Y = X.slice(),
    D = X.slice(),
    W = X.slice(),
    A = X.slice();
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new T.Vector3());
  const s = ((sz * 0.47) / g.boundingBox.getSize(new T.Vector3()).length()) * 2;
  for (let k = 0; k < 48; k++) {
    const h = 1 - (k + 0.5) / 24,
      a = k * 2.399963,
      t = Math.sqrt(1 - h * h),
      co = Math.cos(a),
      si = Math.sin(a),
      lx = t * co,
      ly = h,
      lz = t * si;
    Z.fill(-10);
    for (let v = 0; v < n; v++) {
      const i = 3 * v,
        x = P[i] - c.x,
        y = P[i + 1] - c.y,
        z = P[i + 2] - c.z;
      X[v] = sz * 0.5 + s * (x * si - z * co);
      Y[v] = sz * 0.5 + s * (-h * (x * co + z * si) + t * y);
      D[v] = lx * x + ly * y + lz * z;
    }
    for (let j = 0; j < I.length; j += 3) {
      const a = I[j],
        b = I[j + 1],
        d = I[j + 2],
        x0 = X[a],
        y0 = Y[a],
        x1 = X[b],
        y1 = Y[b],
        x2 = X[d],
        y2 = Y[d],
        dx1 = x1 - x0,
        dy1 = y1 - y0,
        dx2 = x2 - x0,
        dy2 = y2 - y0,
        det = dx1 * dy2 - dx2 * dy1;
      if (Math.abs(det) < 0.02) continue;
      const x0i = Math.ceil(Math.min(x0, x1, x2)),
        x1i = Math.floor(Math.max(x0, x1, x2)),
        y1i = Math.floor(Math.max(y0, y1, y2));
      for (let y = Math.ceil(Math.min(y0, y1, y2)); y <= y1i; y++)
        for (let x = x0i; x <= x1i; x++) {
          const b1 = ((x - x0) * dy2 - (y - y0) * dx2) / det,
            b2 = (dx1 * (y - y0) - dy1 * (x - x0)) / det;
          if (b1 < 0 || b2 < 0 || b1 + b2 > 1) continue;
          const u = y * sz + x;
          Z[u] = Math.max(Z[u], D[a] * (1 - b1 - b2) + D[b] * b1 + D[d] * b2);
        }
    }
    for (let v = 0; v < n; v++) {
      let j = v * 3,
        w = lx * N[j] + ly * N[j + 1] + lz * N[j + 2];
      if (w <= 0) continue;
      W[v] += w;
      const diff = Z[Math.round(Y[v]) * sz + Math.round(X[v])] - D[v];
      if (diff > 1.3 / s) A[v] += w * (1 - smooth(0.012 * scale, 0.085 * scale, diff));
    }
  }
  for (let v = 0; v < n; v++) A[v] /= W[v] || 1;
  for (let r = 0; r < 3; r++) {
    W.fill(0);
    D.fill(0);
    for (let j = 0; j < I.length; j += 3) {
      let a = I[j],
        b = I[j + 1],
        d = I[j + 2],
        m = (A[a] + A[b] + A[d]) / 3;
      W[a]++;
      W[b]++;
      W[d]++;
      D[a] += m;
      D[b] += m;
      D[d] += m;
    }
    for (let v = 0; v < n; v++) A[v] = 0.43 * A[v] + (0.57 * D[v]) / (W[v] || 1);
  }
  return A;
}
function baked(g, eye) {
  const col = g.attributes.aCol.clone(),
    p = g.attributes.position.array,
    mask = g.attributes.aMask.array,
    cb = col.array;
  const ao = occlusion(g, eye ? 1 : 2.4);
  for (let i = 0; i < col.count; i++) {
    const j = i * 4,
      x = Math.abs(p[3 * i]),
      y = p[3 * i + 1] - (eye?.[1] || 0),
      z = p[3 * i + 2],
      k = mask[j],
      group = mask[j + 1];
    let t = 1 - Math.min(eye ? 0.215 : 0.24, ao[i] * (eye ? 0.36 : 0.96)),
      R = t,
      G = t,
      B = t,
      rough = 0.85;
    if (eye) {
      const hem = smooth(0.04, 0.094, z),
        gauss = (u, v, s, h) => Math.exp(-(((x - u) / s) ** 2 + ((y - v) / h) ** 2)) * hem;
      if (k === 1) {
        const socket = gauss(eye[0], 0.008, 0.029, 0.02),
          cheek = gauss(0.047, -0.034, 0.033, 0.024),
          nose = gauss(0, -0.035, 0.019, 0.02),
          ear = smooth(0.079, 0.1, x),
          fore = gauss(0.01, 0.09, 0.086, 0.044),
          lip = gauss(0, -0.075, 0.028, 0.013),
          jaw = gauss(0, -0.089, 0.044, 0.017),
          temple = gauss(0.07, 0.033, 0.018, 0.048),
          blush = Math.min(1, 0.66 * cheek + 0.47 * nose + 0.67 * ear + 0.2 * lip),
          d = 1 - 0.105 * socket - 0.065 * fore - 0.065 * jaw - 0.08 * temple;
        R *= d * (1 + 0.059 * blush);
        G *= d * (1 - 0.092 * blush - 0.018 * socket);
        B *= d * (1 - 0.079 * blush);
        rough = 0.595 - 0.094 * nose - 0.05 * fore - 0.055 * cheek;
        if (group >= 2 && group <= 5) {
          G *= 0.959;
          B *= 0.979;
          rough = 0.45;
        }
      } else continue;
      cb[j + 3] = Math.round(rough * 255);
    }
    cb[j] = Math.round(Math.min(cb[j] * R, 255));
    cb[j + 1] = Math.round(Math.min(cb[j + 1] * G, 255));
    cb[j + 2] = Math.round(Math.min(cb[j + 2] * B, 255));
  }
  return col;
}
function shape(g, eyes, mouth, col) {
  const { position, aMask, aLimb, aInfo } = g.attributes;
  const P = position.array,
    Cb = col.array,
    M = aMask.array,
    limb = aLimb.clone(),
    coords = limb.array;
  const tint = (j, r, g, b) => {
    Cb[j] = Math.min(255, Math.round(Cb[j] * r));
    Cb[j + 1] = Math.min(255, Math.round(Cb[j + 1] * g));
    Cb[j + 2] = Math.min(255, Math.round(Cb[j + 2] * b));
  };
  for (let i = 0; i < position.count; i++) {
    const j = i * 4,
      role = M[j + 1],
      key = M[j],
      x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      e = eyes[x > 0 ? 0 : 1];
    const u = Math.abs(x) - Math.abs(e[0]),
      v = y - e[1],
      d = z - e[2],
      front = smooth(0.04, 0.087, z);
    if (aInfo.array[i * 3] < 0) continue;
    if (key === 1) {
      const spot = (x0, y0, rx, ry) => front * Math.exp(-(((Math.abs(x) - x0) / rx) ** 2 + ((v - y0) / ry) ** 2));
      const arch = spot(0.037, 0.023, 0.031, 0.009),
        orbit = spot(0.038, 0.001, 0.031, 0.02);
      const temple = spot(0.066, 0.035, 0.026, 0.045),
        brow = spot(0.01, 0.06, 0.061, 0.046);
      const bridge = spot(0.001, -0.007, 0.01, 0.024),
        nose = spot(0.01, -0.047, 0.007, 0.004);
      const cheek = spot(0.048, -0.034, 0.029, 0.019),
        ear = smooth(0.081, 0.096, Math.abs(x));
      const neck = smooth(-0.093, -0.15, v) * (1 - smooth(0.03, 0.06, Math.abs(x)));
      const roll = spot(0.039, -0.018, 0.022, 0.008);
      const fall =
        1 -
        0.09 * arch -
        0.036 * orbit -
        0.065 * temple +
        0.024 * brow +
        0.029 * bridge -
        0.13 * nose -
        0.055 * neck +
        0.024 * roll;
      const flush = 0.97 * cheek + 0.72 * ear + 0.46 * spot(0, -0.036, 0.02, 0.013);
      const grad = fall * (1 - 0.103 * smooth(0.053, 0.105, v) - 0.027 * temple);
      tint(
        j,
        grad * (1 + 0.033 * flush),
        grad * (1 - 0.032 * flush - 0.014 * orbit),
        grad * (1 - 0.026 * flush + 0.018 * orbit),
      );
      // Pigment follows the mouth seam; outer lip edge feathers into the base skin.
      if (mouth && front > 0) {
        const q = (x - mouth.x) / mouth.w,
          dy = y - mouth.y - q * (mouth.tilt + q * mouth.rise);
        const h = 1 - smooth(0.64, 1.05, Math.abs(q));
        const width = dy > 0 ? 0.0048 + 0.0028 * Math.exp(-(((Math.abs(q) - 0.28) / 0.19) ** 2)) : 0.0087;
        const ink = front * h * (1 - smooth(0.36, 1.37, Math.abs(dy) / width));
        const corner = Math.exp(-(((Math.abs(q) - 0.95) / 0.18) ** 2 + (dy / 0.0036) ** 2)) * front;
        const below = smooth(0.006, 0.012, -dy) * (1 - smooth(0.013, 0.022, -dy)) * h * front;
        const fold = 1 - 0.185 * corner - 0.11 * below;
        tint(j, fold * (1 + 0.055 * ink), fold * (1 - 0.078 * ink), fold * (1 - 0.035 * ink));
        if (ink > 0.12) Cb[j + 3] = Math.round(255 * (dy < 0 ? 0.395 : 0.51));
        if (role === 2 || role === 3) coords[2 * i + 1] = ink;
      }
    }
  }
  return { aLimb: limb };
}

function geometry(buf, L) {
  const g = new T.BufferGeometry();
  const view = ({ type, off, len }) => {
    const C = { float32: Float32Array, uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array }[type];
    return new C(buf, off, len / C.BYTES_PER_ELEMENT);
  };
  for (const [key, field, size, norm = false] of [
    ['position', 'pos', 3],
    ['normal', 'nrm', 3],
    ['aMask', 'mask', 4, true],
    ['aCol', 'col', 4, true],
    ['aInfo', 'info', 3],
    ['aJ', 'j', 4],
    ['aW', 'w', 4, true],
    ['aLimb', 'limb', 2],
    ['uv', 'uv', 2],
  ]) {
    if (L[field]) g.setAttribute(key, new T.BufferAttribute(view(L[field]), size, norm));
  }
  g.setIndex(new T.BufferAttribute(view(L.idx), 1));
  return g;
}

function pack(g, eyes) {
  const sig = surfaceSignature(g);
  const alt = baked(g, eyes[0]);
  const { aLimb } = shape(g, eyes, g.userData.mouth, alt);
  const mask = g.attributes.aMask.array;
  const bytes = [];
  for (let i = 0; i < alt.count; i++) {
    const j = i * 4;
    if (mask[j] !== 1) continue;
    bytes.push(...alt.array.subarray(j, j + 4));
    if (mask[j + 1] === 2 || mask[j + 1] === 3) bytes.push(Math.round(255 * clamp(aLimb.array[i * 2 + 1])));
  }
  const meta = Buffer.alloc(12);
  meta.writeUInt32LE(sig, 0);
  meta.writeUInt32LE(alt.count, 4);
  meta.writeUInt32LE(bytes.length, 8);
  return Buffer.concat([meta, Buffer.from(bytes)]);
}

const root = path.resolve(process.argv[2] || '.');
const crowd = path.join(root, 'client/assets/crowd');
const out = process.argv[3] || path.join(root, 'client/assets/portraits');
fs.mkdirSync(out, { recursive: true });
for (const sex of ['female', 'male']) {
  const man = JSON.parse(fs.readFileSync(path.join(crowd, sex + '.json'), 'utf8'));
  for (const close of [false, true]) {
    const name = sex + (close ? '-close' : '');
    const raw = fs.readFileSync(path.join(crowd, name + '.bin'));
    const buf = fitCrowdBuffer(
      raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
      crowdFitPlan(man, close ? 'close' : 'whole'),
    );
    const data = [Buffer.from('SKN1')];
    for (const part of man.parts.head) {
      const list = close ? [part.close] : part.lods;
      for (const [i, L] of list.entries()) {
        const g = geometry(buf, L);
        if (i === 0) fitMouth(g);
        data.push(pack(g, part.eyes));
      }
    }
    const payload = Buffer.concat(data);
    fs.writeFileSync(path.join(out, name + '-v1.bin'), payload);
    console.log(name, data.length - 1, 'surfaces,', payload.length, 'bytes');
  }
}
