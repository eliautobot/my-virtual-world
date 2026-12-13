// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fit once per downloaded library section, not per resident or frame. Only the private ArrayBuffer is changed:
// same indices, material batches, four influences and animation texture for every outfit.
import { sleeveFit, sleeveStyle } from './sleeve-fit.js';
import { crowdBind } from './crowd-bind.js';
import { crowdSplit } from './crowd-split.js';

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Tailor the cut, not the person. Keep draped, flared and layered pieces loose; preserve any
// clearance the owner has dialled in (the shader adds it after this step).
function cut(cat, part) {
  const n = part.name || '';
  if (cat === 'top') {
    if (part.dress || /coat|trench|peplum|overshirt/i.test(n)) return 0;
    if (/jacket|blazer|cardigan/i.test(n)) return 0.34;
    return /tee|polo|shirt|blouse/i.test(n) ? 1 : 0.65;
  }
  if (cat === 'bottom') {
    if (/skirt|greaves|wide|cargo/i.test(n)) return 0;
    return /slouch|jogger|short|sailor/i.test(n) ? 0.45 : 1;
  }
  return 0;
}

/** Compact view descriptors for the loader worker. Split offsets are not original file offsets. */
export function crowdFitPlan(man, section) {
  const J = crowdBind(man);
  if (!J) return null;
  const split = section === 'far' || section === 'near' ? crowdSplit(man) : null;
  const parts = [], seen = new Set();
  for (const [cat, items] of Object.entries(man.parts)) for (const p of items) {
    for (const L of section === 'close' ? [p.close] : p.lods) {
      if (!L || seen.has(L.w.off)) continue;
      if (split && split.at.get(L.pos.off).near !== (section === 'near')) continue;
      seen.add(L.w.off);
      const at = e => split ? split.at.get(e.off).off : e.off;
      // The two distant reductions bridge the bent elbow with long triangles.
      // They need their original clearance. A new builder export is already fitted.
      const detailed = section === 'close' || L === p.lods[0];
      const sleeve = cat === 'top' && detailed && !man.made?.sleeveFit ? sleeveStyle(p.name, section !== 'close') : null;
      parts.push({ cat, cut: cut(cat, p), sleeve, count: L.verts, pos: at(L.pos), j: at(L.j), w: at(L.w),
        nrm: at(L.nrm), cov: at(L.cov), deep: L.deep ? at(L.deep) : null, idx: at(L.idx), triangles: L.tris, wide: L.idx.type === 'uint32' });
    }
  }
  return { J, parts, female: man.kind === 'crowd_f', holdStrength: man.kind === 'crowd_m' ? 0.7 : 0.95 };
}

// Scratch storage shared by all vertices in one pack. A redistribution may add a fifth influence;
// keep the strongest four and restore the full byte total. A single unit in y/z/w would otherwise
// be discarded by chSkin (1/255 < 0.004), pulling a vertex toward the scene origin.
function weights() {
  const ids = new Uint8Array(10), amounts = new Float64Array(10);
  let count = 0;
  function add(id, v) {
    if (v <= 0) return;
    for (let k = 0; k < count; k++) if (ids[k] === id) { amounts[k] += v; return; }
    ids[count] = id; amounts[count++] = v;
  }
  function store(j, w, o) {
    for (let i = 1; i < count; i++) {
      const id = ids[i], v = amounts[i];
      let k = i;
      while (k && amounts[k - 1] < v) {
        ids[k] = ids[k - 1]; amounts[k] = amounts[k - 1]; k--;
      }
      ids[k] = id; amounts[k] = v;
    }
    let total = 0;
    for (let k = 0; k < count && k < 4; k++) total += amounts[k];
    let rest = 255;
    for (let k = 3; k > 0; k--) {
      const v = k < count ? Math.round(255 * amounts[k] / total) : 0;
      w[o + k] = v > 1 ? v : 0; rest -= w[o + k];
      j[o + k] = v > 1 ? ids[k] : 0;
    }
    j[o] = ids[0]; w[o] = rest; count = 0;
  }
  return { add, store };
}

// Some exported seam normals have zero length, so a normalized shader varying goes black
// across the incident triangles. Reconstruct only those normals, using their own one-ring.
function repairNormal(n, v, part, buf) {
  const Index = part.wide ? Uint32Array : Uint16Array;
  const index = new Index(buf, part.idx, part.triangles * 3);
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < index.length; i += 3) {
    if (index[i] !== v && index[i + 1] !== v && index[i + 2] !== v) continue;
    for (let k = i; k < i + 3; k++) {
      const o = index[k] * 3;
      x += n[o]; y += n[o + 1]; z += n[o + 2];
    }
  }
  const len = Math.hypot(x, y, z);
  n[v * 3] = len ? x / len : 0; n[v * 3 + 1] = len ? y / len : 1; n[v * 3 + 2] = len ? z / len : 0;
}

// The old deep mask was conservative enough to let patches
// through the shirt. Use covered triangles inside the chest, require all neighbouring faces
// at the edges. Leave the neckline, sleeve ends and moving hems alone.
function torsoCover(buf, part, p, J, half) {
  const count = part.count, cover = new Float32Array(buf, part.cov, 2 * count);
  const deep = new Float32Array(buf, part.deep, 3 * count), inside = new Int32Array(count);
  const Index = part.wide ? Uint32Array : Uint16Array;
  const idx = new Index(buf, part.idx, 3 * part.triangles);
  const near = new Int32Array(count);
  const sleeves = new Int32Array(2);
  for (let i = 0; i < count; i++) {
    inside[i] = cover[2 * i];
    const x = Math.abs(p[3 * i] - J[0][0]), h = p[3 * i + 1] - J[15][1];
    if (x > half + 0.032 && h > -0.165 && h < -0.127) sleeves[p[3 * i] > J[0][0] ? 1 : 0] |= inside[i];
  }
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2];
    const common = cover[2 * a] & cover[2 * b] & cover[2 * c];
    const any = cover[2 * a] | cover[2 * b] | cover[2 * c];
    near[a] |= any; near[b] |= any; near[c] |= any;
    inside[a] &= common; inside[b] &= common; inside[c] &= common;
  }
  for (let i = 0; i < count; i++) {
    const x = Math.abs(p[3 * i] - J[0][0]), y = p[3 * i + 1];
    // One ring of neighbouring coverage fills small gaps at the armhole.
    // Only extend garments with a sleeve below this area. Preserve hems,
    // bare shoulders and the neck opening.
    if (y > J[15][1] - 0.127 && y < J[38][1] + 0.042) {
      if (x > half * 0.66) cover[2 * i] |= near[i] & sleeves[p[3 * i] > J[0][0] ? 1 : 0];
      if (x > half * 0.56) deep[3 * i] |= cover[2 * i];
    }
    if (y <= J[11][1] + 0.08 || y >= J[38][1] - 0.035 || x > half + 0.045) continue;
    if (y > J[13][1] + 0.045 && x < half * 0.66 && p[3 * i + 2] > J[13][2]) continue;
    if (x > half - 0.007 && y < J[13][1] - 0.072) continue;
    const inner = x < half - 0.01 && y < J[38][1] - 0.047;
    deep[3 * i] |= inner ? cover[2 * i] : inside[i];
  }
}

// The skin runs across three independent meshes (body, neck on the head, top).
// Drive them from one field in bind space instead of three unrelated gradients.
// This must not depend on vertex order or on the presence of the close mesh.
function yoke(J, half, add, store) {
  const chest = J[13][1], throat = J[38][1], high = Math.max(throat + 0.055, J[39][1] + 0.046);
  // Positions are metres before height/build scaling. The same bind-space
  // bands then scale with both skin and clothing at every body size.
  const mid = J[38][0];
  return (p, v, j, w, o, top) => {
    const x = p[v] - mid, y = p[v + 1], ax = Math.abs(x);
    if (y < chest - 0.085 || y > high || ax > half + 0.124) return;
    const side = x > 0 ? 14 : 41, arm = J[side + 1];
    const h = y - arm[1], dx = ax - half;
    const blend = smooth(chest - 0.085, chest + 0.012, y)
      * (1 - smooth(throat + 0.043, high, y)) * (1 - smooth(0, 0.124, dx));
    if (blend < 0.001) return;
    // Leave the head, face and any distal arm influences intact.
    let sum = 0, sleeve = 0;
    for (let k = o; k < o + 4; k++) {
      const b = j[k];
      // Spine through left upper arm, neck, right clavicle and upper arm.
      if ((b >= 11 && b <= 15) || b === 38 || b === 41 || b === 42) {
        if (b === 15 || b === 42) sleeve += w[k];
        add(b, w[k] * (1 - blend)); sum += w[k];
      } else add(b, w[k]);
    }
    // Preserve the skin's distinction between arm and ribs. Cloth spans
    // that gap: round the top of the sleeve into the shoulder, then let
    // the lower part follow the arm instead of stretching back to the ribs.
    const armPart = sleeve / Math.max(1, sum);
    let armMix = armPart;
    if (top) {
      const socket = smooth(-0.071, 0.143, dx - h * 0.49);
      const cap = smooth(-0.052, 0.03, h);
      const ease = 1 - smooth(-0.105, -0.025, h);
      armMix += (socket - armPart) * cap * 0.7 + (smooth(0.095, 0.657, armPart) - armPart) * ease * 0.85;
    }
    const collar = smooth(throat - 0.063, throat + 0.129, y) * (1 - smooth(0.02, 0.142, ax));
    const shoulder = 0.55 * smooth(0.33, 1.22, ax / half) * smooth(chest + 0.007, throat + 0.008, y);
    const upper = smooth(chest - 0.118, chest + 0.154, y);
    // Allocate from what remains, so the arm cannot pull the neck with it
    // and the collar cannot borrow motion from the opposite shoulder.
    let mass = sum * blend;
    add(side + 1, mass * armMix); mass *= 1 - armMix;
    add(38, mass * collar); mass *= 1 - collar;
    add(side, mass * shoulder); mass *= 1 - shoulder;
    add(13, mass * upper);
    add(12, mass * (1 - upper));
    store(j, w, o);
  };
}

// Take out the excess ease over the shoulder cap, tapering toward the
// hem and the neck. Follow the arm's bind axis rather than the world Y axis.
function shoulderCut(J, p, v, half, cut) {
  const x = p[v] - J[38][0], y = p[v + 1], z = p[v + 2];
  const j = x > 0 ? 15 : 42, A = J[j], E = J[j + 1];
  const ax = Math.abs(x), h = y - A[1];
  if (h < -0.23 || h > 0.145) return;
  const t = -h / Math.max(0.06, A[1] - E[1]);
  const center = A[2] + t * (E[2] - A[2]);
  const cap = smooth(-0.23, -0.105, h) * (1 - smooth(0.092, 0.145, h));
  const side = smooth(half * 0.52, half * 1.16, ax);
  const fit = (0.36 + 0.64 * cut) * cap;
  const back = 1 - smooth(-0.077, -0.01, z - center);
  const backFit = smooth(-0.205, -0.075, h) * (1 - smooth(0.004, 0.104, h));
  // Give the front of the collar a continuous arc into the shoulders.
  const roll = smooth(0.014, 0.088, z - J[38][2]) * smooth(J[38][1] - 0.104, J[38][1] - 0.035, y)
    * (1 - smooth(0.032, 0.104, ax)) * (1 - smooth(0.008, 0.068, y - J[38][1]));
  const lift = smooth(0.008, 0.071, ax) * roll * cut;
  p[v + 1] += lift * 0.008;
  p[v] -= x * roll * cut * 0.08;
  p[v + 2] -= lift * 0.001;
  const dome = 1 - smooth(0.017, 0.108, Math.abs(h + 0.012));
  p[v + 2] -= (z - center) * fit * (side * (0.022 + 0.063 * dome) + back * backFit * 0.134);
  // A coat needs more space across the back, not a higher shoulder joint.
  const crown = (0.62 + 0.38 * cut) * cap;
  p[v + 1] -= crown * side * smooth(-0.005, 0.089, h) * 0.017;
  p[v] -= Math.sign(x) * fit * side * smooth(0.009, 0.091, ax - half) * (0.007 + 0.015 * dome);
}

export function fitCrowdBuffer(buf, plan) {
  if (!plan) return buf;
  const { J, parts } = plan, { add, store } = weights();
  const cx = J[0][0], chest = J[13][1], waist = J[11][1], neck = J[38][1];
  const half = (J[15][0] - J[42][0]) * 0.5;
  const sleeves = sleeveFit(J, plan.female);
  const fitYoke = yoke(J, half, add, store);
  for (const part of parts) {
    const { cat, cut, count } = part, top = cat === 'top', bottom = cat === 'bottom';
    const torso = top || cat === 'body' || cat === 'head', legs = bottom || cat === 'body' || top;
    const p = new Float32Array(buf, part.pos, count * 3), n = new Float32Array(buf, part.nrm, count * 3);
    if (cat === 'body' && part.deep != null) torsoCover(buf, part, p, J, half);
    const j = new Uint8Array(buf, part.j, count * 4), w = new Uint8Array(buf, part.w, count * 4);
    for (let v = 0, o = 0; v < p.length; v += 3, o += 4) {
      if (!(n[v] ** 2 + n[v + 1] ** 2 + n[v + 2] ** 2 > 1e-8)) repairNormal(n, v / 3, part, buf);
      const x = p[v] - cx, ax = Math.abs(x), y = p[v + 1], z = p[v + 2];
      if (torso && y > waist && y < neck && ax < half * 2.05) {
        const u = ax / half;
        // Taper into the sleeves and collar. The central rib cage should not follow a waving hand.
        const band = smooth(waist, chest - 0.09, y) * (1 - smooth(chest + 0.045, neck, y));
        let sleeve = 0;
        for (let k = o; k < o + 4; k++) if (j[k] === 15 || j[k] === 42) sleeve += w[k];
        const hold = band * (1 - smooth(0.35, 2.05, u)) * (1 - smooth(0.32, 1, sleeve / 255)) * plan.holdStrength;
        let taken = 0;
        for (let k = o; k < o + 4; k++) {
          const id = j[k], arm = id === 14 || id === 15 || id === 41 || id === 42;
          const move = arm ? w[k] * hold : 0;
          taken += move; add(id, w[k] - move);
        }
        add(13, taken); store(j, w, o);
        if (top) {
          // A little room around the armhole keeps the sleeve from cutting into a lifted arm.
          const room = smooth(0.42, 0.88, u) * (1 - smooth(1.14, 1.6, u)) * band;
          p[v + 2] += (z - J[15][2]) * room * 0.015;
        }
        if (top && cut) {
          const fit = cut * band * (1 - smooth(0.40, 0.91, u));
          const inset = z > J[13][2] ? 0.032 : 0.063;
          p[v + 2] -= (z - J[13][2]) * inset * fit;
          p[v] -= x * 0.026 * fit;
        }
      } else if (legs && y < waist + 0.05 && y > J[2][1] - 0.14 && ax < 0.26) {
        const leg = x > 0 ? 1 : 6, hip = J[leg], knee = J[leg + 1];
        const h = y - hip[1], k = y - knee[1], t = -h / (hip[1] - knee[1]);
        if (bottom && cut && t > 0 && t < 1.1) {
          const fit = cut * smooth(0.03, 0.34, t) * (1 - smooth(0.7, 1.1, t)) * smooth(0.004, 0.055, ax);
          p[v + 2] -= (z - hip[2] - (knee[2] - hip[2]) * t) * 0.09 * fit;
          p[v] -= (p[v] - hip[0] - (knee[0] - hip[0]) * t) * 0.055 * fit;
        }
        if (Math.abs(k) < 0.13) {
          // Round the knee without borrowing weight from the other leg.
          let sum = 0, shin = 0;
          for (let q = o; q < o + 4; q++) {
            if (j[q] === leg + 1) shin += w[q];
            else if (j[q] === leg) sum += w[q];
            else add(j[q], w[q]);
          }
          sum += shin;
          shin += (sum * (1 - smooth(-0.102, 0.102, k)) - shin) * 0.72;
          add(leg, sum - shin); add(leg + 1, shin); store(j, w, o);
        } else if (h > -0.095 && h < 0.15) {
          // Share the hip fold across the pelvis. A gradual crossover at the centre seam
          // keeps shorts and the two skin panels together when the legs travel apart.
          const blend = 0.65 * smooth(-0.095, -0.028, h) * (1 - smooth(0.065, 0.15, h));
          let sum = 0;
          for (let q = o; q < o + 4; q++) {
            const id = j[q], move = (id === 0 || id === 1 || id === 6) ? w[q] * blend : 0;
            add(id, w[q] - move); sum += move;
          }
          const flex = 1 - smooth(-0.21, 0.21, h - 0.007);
          const left = smooth(-0.036, 0.036, x);
          add(0, sum * (1 - flex)); add(1, sum * flex * left); add(6, sum * flex * (1 - left));
          store(j, w, o);
        }
      }
      if (torso) fitYoke(p, v, j, w, o, top);
      if (top) {
        shoulderCut(J, p, v, half, cut);
        sleeves(p, v, j, w, o, part.sleeve);
      }
      for (let k = o + 1; k < o + 4; k++) if (w[k] === 1) { w[o]++; w[k] = 0; }
    }
  }
  return buf;
}
