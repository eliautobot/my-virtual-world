// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fit an actual opening, lip lining, dental arches and tongue to a near head.
// Done once per near mesh, not per frame or per wearer. Keep the original UVs,
// outside lips, rig and instancing; no asset migration, texture or extra draw.

// Painted heads don't have lip tags. Measured on each bind-pose colour map:
// mm below eyelids, half span, corner rise, slant. The two visors stay sealed.
const seams = {
  f01: [68.8, 25, 4.6, 0.6], f02: [66.2, 27, 3.8, 0.4], f03: [67, 24, 3.1, 0.5],
  f04: [74.9, 30, 4.3, 0.2], f05: [74.1, 30, 6.0, 1.3], f06: [65.8, 27, 4.9, 0.4],
  f07: [67.5, 28, 3.1, 1.0], f08: [69.8, 28, 4.4, 0.6], f09: [71.7, 29, 3.8, 0],
  f10: [71.4, 27, 6.7, 0.2], f11: [71.0, 26, 4, 0], f13: [67.0, 30, 5.1, -0.3],
  f14: [73.1, 30, 5.9, 0.5], f15: [72.7, 31, 6.7, 0.2], f16: [72.6, 35, 6.8, 1.2],
  f17: [75.7, 31, 4.2, 0.6], f18: [73.8, 30, 3.8, 0.5], f19: [71.5, 29, 1.8, 0.2],
  f20: [77.1, 34, 5.3, 0.1], f21: [63.9, 27, 2.3, 0.1], f22: [71.1, 31, 2.4, -0.1],
  m01: [76.0, 29, 2.9, 0.3], m02: [77.5, 34, 5.1, 1.0], m03: [73.7, 30, 3.0, 0.7],
  m04: [80.6, 32, 4.7, 1.2], m05: [79.8, 34, 3.6, 0.9], m06: [73.5, 32, 4.0, -0.2],
  m07: [73.9, 31, 1.7, 0.0], m08: [82.8, 34, 5, 1.1], m09: [79.2, 33, 5.5, 2.0],
  m10: [72.9, 30, 4.9, -0.1], m11: [75.8, 30, 2.0, 0.6], m13: [83.0, 34, 3.9, 0.6],
  m14: [79.8, 31, 1.9, 0.2], m15: [82.2, 34, 5.3, 0.0], m16: [87.1, 35, 4, 0.3],
  m17: [89.7, 30, 2.3, -0.1], m18: [78.1, 33, 3.3, 0.4], m19: [74.6, 32, 3.4, 0.2],
  m20: [88.8, 36, 3.3, 0.5], m21: [76.1, 31, 2.2, 0.4], m22: [85.4, 36, 4.2, 0.2],
};

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const lerp = (a, b, t) => a + t * (b - a);
const fade = (a, b, x) => { const t = clamp((x - a) / (b - a)); return 1 - t * t * (3 - 2 * t); };

// Early custom bakes have no face tags. Recover only an unambiguous pair
// of lip rolls, their matching narrow returns and opening. The exporter
// compacts connected sections in triangle order, without shared indices.
function oldLips(g) {
  const { position, aMask } = g.attributes, P = position.array, ix = g.index.array;
  const ends = new Uint32Array(position.count);
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i], b = ix[i + 1], c = ix[i + 2], lo = Math.min(a, b, c);
    ends[lo] = Math.max(ends[lo], a, b, c);
  }
  const spans = [];
  for (let first = 0, last; first < ends.length; first = last + 1) {
    last = first;
    let l = 9, r = -9, top = -9, low = 9, z = 9;
    for (let i = first; i <= last; i++) {
      last = Math.max(last, ends[i]);
      l = Math.min(l, P[3 * i]); r = Math.max(r, P[3 * i]);
      low = Math.min(low, P[3 * i + 1]); top = Math.max(top, P[3 * i + 1]);
      z = Math.min(z, P[3 * i + 2]);
    }
    if (r < .012 || r > .065 || Math.abs(l + r) > .002 || z < .052 || low < 1.2 || top - low > .052) { spans.length = 0; continue; }
    spans.push({ first, last, r, low, top });
    if (spans.length > 5) spans.shift();
    if (spans.length !== 5 || spans.some(v => Math.abs(v.r - r) > .001)) continue;
    const [upper, rim, lower, edge] = spans;
    if (upper.top < rim.top + .001 || lower.low > edge.low - .001 || top - low > .014) continue;
    const mask = aMask.array.slice();
    for (const [k, part] of spans.entries()) for (let i = part.first; i <= part.last; i++) {
      mask[4 * i + 1] = k < 2 ? 2 : k < 4 ? 3 : 4;
      mask[4 * i + 2] = Math.round(255 * clamp(.5 + P[3 * i] / (2 * r)));
    }
    return mask;
  }
}

function profile(P, mask, n, kind, man) {
  if (!kind) {
    // Builder mouths: actual span, lower edge of the upper lip, upper
    // edge of the lower one, and each corner (including asymmetric smiles).
    let l = 1, r = -1, yl, yr, top = 9, bottom = -9, z = -1;
    for (let i = 0; i < n; i++) {
      const f = mask[i * 4 + 1];
      if (f !== 2 && f !== 3) continue;
      const x = P[i * 3], y = P[i * 3 + 1];
      if (x < l) { l = x; yl = y; }
      if (x > r) { r = x; yr = y; }
      if (Math.abs(mask[i * 4 + 2] - 127.5) > 23) continue;
      if (f === 2) top = Math.min(top, y); else bottom = Math.max(bottom, y);
      z = Math.max(z, P[i * 3 + 2]);
    }
    const w = (r - l) * .5, y = (top + bottom) * .5;
    if (!(w > .01 && w < .075 && z > 0 && Math.abs(top - bottom) < .018)) return;
    return { x: (r + l) * .5, y, z, w, rise: (yl + yr) * .5 - y, tilt: (yr - yl) * .5,
      gap: clamp((top - bottom) * .5 + .00045, .00065, .005) };
  }
  const m = seams[kind], e = man?.lids;
  if (m && e) return { x: 0, y: e.cy - m[0] * .001, z: e.cz, w: m[1] * .001, rise: m[2] * .001, tilt: m[3] * .001, gap: 0 };
  const a = man?.land?.mouth;
  if (a) return { x: a[0], y: a[1], z: a[2], w: a[3], rise: .002, tilt: 0, gap: 0 };
}

// Head surfaces use the otherwise idle outfit channels of aInfo: negative
// category encodes horizontal coordinate; signed influence = upper/lower.
// Inside only: negative part, aMask.yzw pigment, aLimb rigidity/jaw weight.
export function fitMouth(g, kind = '', man = null) {
  if (g.userData.mouth) return g;
  const attrs = g.attributes, n = attrs.position.count, P = attrs.position.array;
  const mask = man?.custom && !man.face?.eyes ? oldLips(g) : attrs.aMask.array;
  if (!mask) return g;
  const info = attrs.aInfo.array, j = attrs.aJ.array;
  const p = profile(P, mask, n, kind, man);
  if (!p) return g;
  const X = i => P[3 * i], Y = i => P[3 * i + 1], Z = i => P[3 * i + 2];
  const U = x => (x - p.x) / p.w;
  const seam = u => p.y + u * (p.tilt + u * p.rise);
  const tag = i => kind ? 0 : mask[i * 4 + 1];
  const ix = g.index.array, cut = [], lower = [], drive = [];
  let skipped = 0;
  const omit = new Uint8Array(ix.length / 3);
  const skin = new Float64Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const y = Y(i) - p.y;
    if (y < -.055 || y > .035 || Math.abs(X(i) - p.x) > p.w + .032 || Z(i) < p.z - .055 || j[i * 4] !== 39) continue;
    const f = tag(i), u = U(X(i)), h = Y(i) - seam(clamp(u, -1, 1));
    if (f === 2 || f === 3) {
      drive.push([i, u, (f === 2 ? 1 : -1) * fade(.006, .027, Math.abs(h))]);
    } else if (!f && info[i * 3] === 0) {
      // Move the supporting cheek and chin, not the lip patch alone.
      const gain = fade(1, 1.65, Math.abs(u)) * fade(.006, h > 0 ? .023 : .047, Math.abs(h));
      if (gain) drive.push([i, u, h > 0 ? gain : -gain]);
      if (Math.abs(u) < 2 && Math.abs(h) < .032) skin[i] = h;
    }
  }
  const probe = (i, k) => {
    const d = skin[i] + .004, e = skin[k] + .004;
    if ((d >= 0) === (e >= 0)) return;
    const t = d / (d - e);
    lower.push({ u: U(lerp(X(i), X(k), t)), z: lerp(Z(i), Z(k), t) });
  };
  const up = i => skin[i] >= 0;
  // Split the triangles crossed by the seam in bind space. The two copies
  // meet at rest and separate with the lips. Preserve UV islands on each side.
  for (let t = 0; t < ix.length; t += 3) {
    let a = ix[t], b = ix[t + 1], c = ix[t + 2];
    const f = tag(a);
    // Drop the old paper-thin aperture and, on parted presets, enamel strip.
    if (f === 4 || f === 5 || (f === 2 && attrs.aCol?.array[a * 4 + 3] === 116)) { omit[t / 3] = 1; skipped++; continue; }
    if (Number.isNaN(skin[a]) || Number.isNaN(skin[b]) || Number.isNaN(skin[c])) continue;
    // On painted faces the moustache and upper lip can project well
    // beyond the chin. Probe the skin just below the slit as well.
    if (kind) { probe(a, b); probe(b, c); probe(c, a); }
    if (up(a) === up(b) && up(a) === up(c)) continue;
    if (up(a) === up(b)) [a, b, c] = [c, a, b];
    else if (up(a) === up(c)) [a, b, c] = [b, c, a];
    const cross = i => {
      const k = skin[a] / (skin[a] - skin[i]);
      return { k, u: U(lerp(X(a), X(i), k)), z: lerp(Z(a), Z(i), k) };
    };
    const l = cross(b), r = cross(c);
    if (Math.min(l.u, r.u) >= 1 || Math.max(l.u, r.u) <= -1) continue;
    cut.push({ a, b, c, l, r, sign: up(a) ? 1 : -1, t });
  }
  // Unsupported surfaces (e.g. no mouth, a mask or an incomplete seam)
  // retain their original mesh, never a half-open hole.
  if (!cut.length || cut.length > 160) return g;
  cut.sort((a, b) => Math.min(a.l.u, a.r.u) - Math.min(b.l.u, b.r.u));
  let end = -1;
  for (const { l, r } of cut) {
    if (Math.min(l.u, r.u) > end + .0001) return g;
    end = Math.max(end, l.u, r.u);
  }
  if (end < .9999) return g;
  const add = [], tri = [], cols = [];
  const vertex = v => { add.push(v); return n + add.length - 1; };
  const bridge = (a, b) => {
    for (let k = 1; k < a.length; k++) tri.push(a[k - 1], b[k - 1], a[k], a[k], b[k - 1], b[k]);
  };
  // Keep mask.x zero: the material uses that byte as an outfit tint index.
  const pigment = (rgb, scale) => [0, ...rgb.map(v => Math.round(v * scale))];
  const source = (a, b, c, k, h) => {
    const sample = name => {
      const { itemSize: size, array } = attrs[name], v = [];
      for (let i = 0; i < size; i++) {
        const x = array[size * a + i];
        v.push(x + (array[size * b + i] - x) * k + (array[size * c + i] - x) * h);
      }
      return v;
    };
    // The early painted models share a little neck weight. Interpolate
    // between head (39) and neck (38); never blend the joint IDs.
    const head = clamp(Math.round(sample('aW')[0]), 0, 255);
    return { position: sample('position'), normal: sample('normal'),
      uv: attrs.uv && sample('uv'), aJ: [39, 38, 0, 0], aW: [head, 255 - head, 0, 0],
      aCol: attrs.aCol && sample('aCol').map(Math.round), aMask: sample('aMask').map(Math.round) };
  };

  for (const { a, b, c, l, r, sign, t } of cut) {
    omit[t / 3] = 1; skipped++;
    // End the slit *inside* the last triangle, with a fan back to its
    // unsplit edge. A T-junction there would tear the cheek when smiling.
    const start = clamp(l.u, -1, 1), endU = clamp(r.u, -1, 1);
    const steps = Math.max(1, Math.ceil(Math.abs(start - endU) * 9));
    let prev, last;
    for (let s = 0; s <= steps; s++) {
      const u = lerp(start, endU, s / steps);
      const v = l.u === r.u ? s / steps : clamp((u - l.u) / (r.u - l.u));
      const src = source(a, b, c, l.k * (1 - v), r.k * v);
      const [x, y, z] = src.position;
      const rim = Math.max(0, 1 - u * u), gap = p.gap * rim;
      const edge = side => vertex({ ...src, position: [x, y + gap * side, z], aInfo: [0, u - 5, side] });
      const front = edge(sign), other = edge(-sign);
      if (prev) tri.push(a, prev[0], front, b, other, prev[1]);
      else if (l.u !== start) tri.push(a, b, front);
      prev = [front, other];

      // A modelled return from each lip into the gums and a dark back wall.
      // The first and last rows are coincident with the actual split above.
      const shade = .48 + .52 * rim, seal = Math.min(.00095, p.gap) * rim;
      const row = (side, depth, dy, tone, rigid, jaw) => vertex({
        position: [x - rigid * u * .004, y + side * (gap + dy), z - depth], normal: [u * .5, -side * .3, .9],
        aJ: src.aJ, aW: src.aW, aInfo: [-1, u - 5, side],
        aLimb: [rigid, jaw], aMask: pigment(tone, shade) });
      const ring = side => [
        row(side, 0, 0, [115, 53, 49], 0, 0),
        row(side, .0011, -seal, [79, 27, 34], 0, 0),
        row(side, .0045, .0015 * rim, [62, 17, 27], 0, 0),
        row(side, .021, .005 * rim, [39, 10, 20], 1, .46 - side * .38 * rim),
      ];
      const col = [...ring(-1), ...ring(1).reverse()];
      if (last) { if (u > last.u) bridge(last.col, col); else bridge(col, last.col); }
      last = { u, col };
      cols.push({ u, z, head: src.aW[0] });
    }
    tri.push(b, c, prev[1]);
    if (r.u !== endU) tri.push(a, prev[0], c);
  }
  // Sample the skin in depth, not a flat billboard: the side teeth turn
  // back under the cheeks. Front crowns stay on the skull when smiling;
  // the lower arch and tongue ride different fractions of the jaw travel.
  cols.sort((a, b) => a.u - b.u);
  lower.sort((a, b) => a.u - b.u);
  function sample(cols, u) {
    const j = cols.findIndex(q => q.u >= u);
    if (j < 0) return cols.at(-1).z;
    if (!j) return cols[0].z;
    const l = cols[j - 1], r = cols[j];
    return lerp(l.z, r.z, (u - l.u) / (r.u - l.u));
  }
  const depth = u => lower.length ? Math.min(sample(cols, u) - .0007, sample(lower, u) + .00045) : sample(cols, u);
  const head = cols.find(q => q.u >= 0).head;
  const inner = (part, u, height, back, jaw, normal, tone, light) => vertex({
    position: [p.x + u * p.w, p.y + height, depth(u) - back],
    aJ: [39, 38, 0, 0], aW: [head, 255 - head, 0, 0], normal,
    aInfo: [part, u - 5, -1], aLimb: [1, jaw], aMask: pigment(tone, light) });
  for (const upper of [true, false]) {
    // Central incisors, laterals, canines and first premolars on each side.
    const widths = upper ? [.26, .212, .195, .17] : [.21, .2, .19, .18];
    for (const side of [-1, 1]) {
      let start = 0;
      for (const [k, span] of widths.entries()) {
        let last;
        for (const a of [-1, -.79, 0, .79, 1]) {
          const u = (start + (.5 + .5 * a * side) * span) * side;
          const round = a ** 4, corner = u * u;
          const lip = (upper ? -.0016 : -.0026) + .0042 * corner + (upper ? 1 : -1) *
            (.00045 * round + [0, .00038, -.00005, .00024][k] + (k === 2 ? Math.abs(a) * .00085 : 0));
          const row = (dy, z, ny, shade) => inner(upper ? -2 : -3, u, lip + (upper ? dy : -dy),
            (upper ? .0042 : .0069) + round * .00066 + corner * .004 + z, upper ? 0 : .56,
            [u * .49 + a * .27, upper ? ny : -ny, .94],
            upper ? [227, 220, 207] : [175, 147, 135], shade * (1 - .56 * corner) * (1 - .12 * round));
          const col = [row(0, .00028, -.42, .88), row(.00068, 0, -.04, 1), row(.0034, .00036, 0, .91), row(.0062, .0075, .2, .46)];
          if (!upper) col.reverse();
          if (last) bridge(last, col);
          last = col;
        }
        start += span;
      }
    }
  }
  let last;
  for (let i = -8; i <= 8; i++) {
    const u = i * .073, t = u * u;
    const row = (y, back, ny, shade) => inner(-4, u, y - t * .009 - .0005 * Math.exp(-160 * t), back + t * .007, .42,
      [u * .7, ny, .9], [182, 78, 85], shade * (1 - t));
    const col = [row(-.006, .010, -.3, .44), row(-.0023, .009, .05, .76), row(-.0005, .011, .4, 1), row(-.0015, .0155, .7, .52)];
    if (last) bridge(last, col);
    last = col;
  }
  // One indexed mesh, sharing the same skinning, depth and outline passes.
  for (const [name, attr] of Object.entries(attrs)) {
    const size = attr.itemSize;
    if (attr.count >= n + add.length) continue; // shared zero buffer
    const buf = new attr.array.constructor((n + add.length) * size);
    buf.set(attr.array);
    for (let i = 0; i < add.length; i++) if (add[i][name]) buf.set(add[i][name], (n + i) * size);
    g.setAttribute(name, new attr.constructor(buf, size, attr.normalized));
  }
  const data = g.attributes.aInfo.array;
  for (const [i, u, gain] of drive) { data[i * 3 + 1] = u - 5; data[i * 3 + 2] = gain; }
  const Index = n + add.length > 65535 ? Uint32Array : ix.constructor;
  const index = new Index(ix.length - 3 * skipped + tri.length);
  let k = 0;
  for (let t = 0; t < ix.length; t += 3) if (!omit[t / 3]) {
    index[k++] = ix[t]; index[k++] = ix[t + 1]; index[k++] = ix[t + 2];
  }
  index.set(tri, k);
  g.setIndex(new g.index.constructor(index, 1));
  g.userData = { ...g.userData, tris: index.length / 3, mouth: { ...p, start: n, cuts: cut.length } };
  return g;
}
