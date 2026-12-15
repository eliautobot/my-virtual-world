// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared by the editor and the instanced world. All guides are in millimetres
// on the one-metre bind pose; one indexed opaque mesh, no cards or alpha hair.
import { portraitGroom, portraitRoot } from './portrait-groom.js';
import { male, female } from './groom-profiles.js';

const { sin, cos, PI, abs, max, min, pow } = Math;
const TAU = 2 * PI, mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => min(hi, max(lo, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const noise = i => sin(23.673 * i + 1.75 * sin(i * 6.731));

// Keep the worker graph relative: a module worker has no page import map.
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, k) => [k * a[0], k * a[1], k * a[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const nrm = a => scale(a, 1 / (len(a) || 1));
const up = [0, 1, 0], front = [0, 0, 1];
const radial = a => [sin(a), 0, cos(a)];
const wrap = a => a - TAU * Math.floor(a / TAU + .5);
const budgets = [180, 650, 1290, 8600];

// A rounded lock is a swept, tapered cross-section with a darker underside.
// Parallel transport keeps elliptical sections from flipping mid-curl.
class Brush {
  constructor(detail, seed) {
    this.q = detail;
    this.seed = seed;
    this.p = []; this.tone = []; this.uv = []; this.ix = [];
    this.strokes = [];
  }
  vertex(x, y, z, value, u, v) {
    this.p.push(x / 1000, y / 1000, z / 1000);
    this.tone.push(clamp(value, .22, 1.62));
    // Negative V is the kit's hair-only band (unmapped vertices use -1).
    this.uv.push(clamp(u, -3.99, 3.99), v - 3.5);
  }
  join(at, next, n, reverse = false) {
    if (reverse) [at, next] = [next, at];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      this.ix.push(at + j, at + k, next + j, at + k, next + k, next + j);
    }
  }
  cap(at, n, center, bottom = false) {
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      this.ix.push(at + (bottom ? k : j), at + (bottom ? j : k), center);
    }
  }
  lock(path, width, depth, face, opts = {}) {
    if ((opts.detail ?? 0) > this.q) return;
    const rows = opts.rows || max(6, path.length * 2);
    this.strokes.push({ path, width, depth, face, opts, rows, seed: this.seed + 4.87 * this.strokes.length });
  }
  finish() {
    const q = this.q, strokes = this.strokes, remaining = budgets[q] - this.tone.length;
    // Preserve the shape and ends of major locks before spending vertices on
    // ridges. At street distance omit flyaways, not whole chunks of a cut.
    const weight = s => (s.opts.fine ? .58 : 1) * Math.sqrt(s.rows * Math.max(4, s.width));
    // Thin decorative grooves before sacrificing the coarse silhouette.
    while (strokes.length * 8 > remaining) {
      const i = strokes.findLastIndex(s => s.opts.fine || s.opts.detail);
      strokes.splice(i >= 0 ? i : Math.floor(strokes.length / 2), 1);
    }
    const total = strokes.reduce((n, s) => n + weight(s), 0);
    let left = remaining;
    for (let k = 0; k < strokes.length; k++) {
      const s = strokes[k], limit = Math.min(left, Math.max(0, left - 8 * (strokes.length - k - 1)));
      const quota = min(limit, 8 + Math.floor(max(0, remaining - 8 * strokes.length) * weight(s) / total));
      if (quota < 8) continue;
      const sides = clamp(Math.floor(Math.sqrt((quota - 2) * clamp(s.width / s.rows * .58, .21, .84))), 3, [4, 6, 10, 18][q]);
      const rows = clamp(Math.floor((quota - 2) / sides), 2, s.rows + 3);
      this.stroke(s, sides, rows);
      left -= sides * rows + 2;
    }
    return { position: Float32Array.from(this.p), uv: Float32Array.from(this.uv),
      index: Uint16Array.from(this.ix), tone: Float32Array.from(this.tone) };
  }
  stroke({ path, width, depth, face, opts, seed }, n, rows) {
    const start = this.tone.length, last = path.length - 1;
    const value = (opts.value ?? 1) * (1 + .095 * noise(seed));
    const point = t => {
      const out = [];
      const u = clamp(t) * last, i = min(last - 1, Math.floor(u)), v = u - i;
      const a = path[max(0, i - 1)], b = path[i], c = path[i + 1], d = path[min(last, i + 2)];
      for (let j = 0; j < 3; j++) {
        const m = .5 * (c[j] - a[j]), h = .5 * (d[j] - b[j]);
        out.push(b[j] + v * (m + v * (3 * (c[j] - b[j]) - 2 * m - h + v * (2 * (b[j] - c[j]) + m + h))));
      }
      return out;
    };
    let d = nrm(face), prev;
    const end = opts.tip ?? .09, root = opts.root ?? .29;
    for (let i = 0; i < rows; i++) {
      // Keep a rounded profile with only two or three cross-sections.
      const inset = opts.oval && rows < 5 ? .44 : .2;
      const t = (i + inset) / (rows - 1 + 2 * inset);
      const pos = point(t), dir = nrm(sub(point(t + .012), point(t - .012)));
      if (prev) {
        const axis = cross(prev, dir);
        // Minimal rotation from the last tangent to this one.
        const den = 1 + dot(prev, dir), k = cross(axis, d);
        if (den > 1e-5) d = add(add(d, k), scale(cross(axis, k), 1 / den));
      }
      let w = cross(d, dir);
      if (len(w) < .001) w = cross(abs(dir[1]) < .9 ? up : [1, 0, 0], dir);
      w = nrm(w);
      d = nrm(cross(dir, w));
      prev = dir;
      const taper = mix(root, 1, smooth(0, .34, t)) * mix(1, end, smooth(opts.fall ?? .52, 1.03, t));
      const size = opts.oval ? pow(sin(t * PI), .45) : taper;
      const shade = value * (.56 + .52 * smooth(0, .28, t) + .075 * cos(13 * t + seed)) * (1 - .18 * smooth(.82, 1, t));
      for (let j = 0; j < n; j++) {
        const a = j / n * TAU, b = a + (opts.twist || 0) * (t - .5);
        const flute = cos(a * 5 + seed + .5 * t) * .55 + sin(a * 8 - t * 2) * .45;
        const rr = size * (1 + .043 * flute);
        const x = width * cos(b) * rr, z = depth * sin(b) * rr;
        const pigment = (.83 + .17 * sin(a)) * (1 + .34 * flute + .085 * sin(3 * a + seed));
        this.vertex(pos[0] + x * w[0] + z * d[0], pos[1] + x * w[1] + z * d[1], pos[2] + x * w[2] + z * d[2],
          shade * pigment, width * cos(a) * .12 + sin(seed) * .38, t);
      }
      if (i) this.join(start + (i - 1) * n, start + i * n, n);
    }
    this.vertex(...path[0], .49 * value, 0, 0);
    this.vertex(...path[last], .78 * value, 0, 1);
    this.cap(start, n, this.tone.length - 2, true);
    this.cap(start + (rows - 1) * n, n, this.tone.length - 1);
  }
}

// Interpolate the measured temple, ear and nape landmarks instead of
// stretching a sphere onto the character. Angles run from forehead to nape.
function scalp(profile, a, t, depth = 0) {
  const x = abs(wrap(a)) * 24 / PI, i = min(23, Math.floor(x)), v = clamp(t) * 10;
  const j = min(9, Math.floor(v)), f = x - i, u = v - j;
  const sample = k => {
    const n = i * 33 + j * 3 + k;
    return .1 * mix(mix(profile[n], profile[n + 3], u), mix(profile[n + 33], profile[n + 36], u), f);
  };
  const r = cos(t * PI / 2) * depth;
  return [(wrap(a) < 0 ? -1 : 1) * sample(0) + r * sin(a), sample(1) + depth * sin(t * PI / 2), sample(2) + r * cos(a)];
}

function roots(b, profile, cut) {
  const q = b.q, n = [18, 30, 40, 96][q], rows = [4, 7, 8, 16][q];
  const fade = !cut.female && [3, 5, 11, 14, 18, 21, 29, 34].includes(cut.id);
  const { bulk, uplift, flow, curl, seed } = cut;
  for (let i = 0; i < rows; i++) {
    const t = i / rows, at = b.tone.length;
    for (let j = 0; j < n; j++) {
      const a = TAU * j / n, f = (1 + cos(a)) * .5, front = smooth(.56, .98, f);
      const w = a + flow * (t - .25) + .075 * sin(4 * a + 4 * t + seed);
      const ridge = cos(w * 14 + seed) + .52 * sin(w * 25 + .7 * t) + .2 * cos(38 * w);
      const wave = sin(a * 5 + seed + t * 5) * .7 + sin(a * 8 - t * 7) * .3;
      const roll = smooth(.01, .54, t), top = smooth(.82, 1, t);
      const volume = mix(bulk, uplift, smooth(.17, .76, t + front * .12));
      const jitter = 1.45 * sin(5 * a + seed) + .75 * sin(15 * a) + .8 * sin(28 * a);
      const radius = mix(.4, volume + 1.05, smooth(-.02, .26, t)) + roll * (1 - top) *
        (ridge * min(1.55, volume * .12) + wave * min(3, volume * .25));
      const [x, y, z] = cut.female ? portraitRoot(scalp, profile, cut.id, a, t, radius) : scalp(profile, a, t, radius);
      const line = (1 - smooth(.01, .36, t)) * (jitter * .61 + front * (1.6 - 1.25 * cos(8 * a)));
      const tint = mix(.45, .74, smooth(0, .5, t)) + (.091 * ridge + .045 * wave) * (1 - top);
      const pigment = cut.family === 'fade' ? .75 + .14 * noise(i * 33 + j) : curl ? tint * .74 : tint;
      // The fade uses a second V strip. Density rises more quickly at
      // the forehead, and fades into this character's own skin at the ear.
      const density = clamp(t * (cut.family === 'fade' ? .84 : 1.28) + .32 * front);
      b.vertex(x, y + line, z, pigment, sin(w * 5) * 2, fade ? 1.25 + density : t);
    }
    if (i) b.join(at - n, at, n);
  }
  b.vertex(0, profile[31] * .1 + uplift + 1, -5, .69, 0, fade ? 2.25 : 1);
  b.cap((rows - 1) * n, n, b.tone.length - 1);
  // Roll the perimeter under the skin. No floating flat hem when viewed up
  // through the bangs, and no extra scalp piece to draw.
  if (q) {
    const edge = b.tone.length;
    for (let j = 0; j < n; j++) {
      const a = j / n * TAU, k = j * 3;
      b.vertex(b.p[k] * 1000 - sin(a) * 2, b.p[k + 1] * 1000 + .55, b.p[k + 2] * 1000 - cos(a) * 2, .34, 0, fade ? 1.25 : 0);
    }
    b.join(edge, 0, n);
  }
}

// Each row keeps its saved style ID. Shape, side fullness, crown lift,
// flow/part direction and the length (or curl size) are independent.
const mens = [
  ['sweep',5,10,.54,9], ['part',7,8,.08,10], ['crop',3,5,.21,4],
  ['sweep',3,6,-.32,0], ['brush',4,10,.35,12], ['high',7,17,.03,9],
  ['crop',3,6,-.12,11], ['twist',5,8,.1,15], ['knot',4,7,.3,19],
  ['part',9,12,-.24,18], ['rows',2,3,.04,6], ['hawk',1,5,.22,17],
  ['curls',5,10,.18,14], ['sweep',5,12,-.54,14], ['fade',1,2,.18,0],
  ['shag',6,10,-.28,18], ['brush',3,8,-.17,6], ['brush',5,14,.35,10],
  ['curls',3,5,.2,8], ['brush',3,14,-.12,19], ['crop',5,6,.52,6],
  ['brush',2,6,.27,4], ['part',9,11,-.15,16], ['sweep',6,10,.64,13],
  null, ['curls',9,11,.04,13], ['sweep',6,12,-.68,22], ['sweep',4,10,-.26,6],
  ['brush',5,12,-.52,10], ['fade',2,4,-.1,1], ['shag',3,8,.65,7],
  ['curls',4,8,.62,17], ['sweep',4,10,.24,6], ['part',6,10,.12,12], ['curls',2,6,-.1,8],
];
const womens = [
  ['pony',5,8,.21,108], ['bob',7,10,-.41,850], ['knot',6,9,.22,22],
  ['shag',6,10,.56,14], ['curls',14,15,-.17,14], ['twins',5,7,.03,21],
  ['waves',8,10,.14,778], ['crown',6,9,-.2,10], ['sweep',7,10,.72,10],
  ['braid',6,8,.48,146], ['blunt',7,8,.1,819], ['half',7,9,-.18,791],
  ['roll',7,9,.24,19], ['bob',8,9,.22,833], ['waves',18,20,.16,836],
  ['bob',8,10,-.54,823], ['waves',9,12,-.3,770], ['bob',9,13,.58,855],
  ['plaits',5,8,.1,142], ['braid',5,8,-.42,161], ['waves',9,10,.52,848],
  ['knot',5,8,.18,31], ['shag',5,8,-.58,12], ['pony',5,8,-.22,136],
  null, ['puff',5,7,.1,28], ['bob',7,10,.35,844], ['chignon',7,11,-.48,24],
  ['pony',7,10,.36,121], ['halo',10,13,-.07,12], ['shag',3,7,.64,10],
  ['waves',9,11,-.11,786], ['bob',8,11,-.35,842], ['pony',6,9,-.12,87], ['halo',7,9,.12,9],
];

// Layer the temples and nape in the direction of growth. A few locks
// finish at different heights below the contour; no continuous hard edge.
function edges(b, c, range = 1.05) {
  if (b.q < 1) return;
  const n = [0, 4, 8, 21][b.q];
  const tapered = !c.female && [3, 5, 11, 18, 21, 34].includes(c.id);
  for (let i = 0; i < n; i++) {
    const a = range + (TAU - 2 * range) * (i + .28) / n;
    const sign = a < PI ? 1 : -1, f = noise(i + c.seed);
    const points = [.78, .58, .34, .15, .025].map((t, j) => {
      if (tapered) t = mix(.21 + f * .043, .85, t);
      const u = a - sign * (.56 * t + .07 * sin(5 * t + f)) - c.flow * t * .38;
      const p = scalp(c.profile, u, t, mix(c.bulk, c.uplift, t) * (j === 4 ? .34 : .82) + 1);
      if (j === 4 && !tapered) p[1] -= 1.5 + f * 2.2 + (c.bulk > 5 ? 3 : 0);
      return p;
    });
    b.lock(points, 7.4 + f, 1.6 + c.bulk * .34, radial(a), { value: .88, tip: .07, fall: .41, rows: 7, fine: true });
  }
}

function short(b, c) {
  const { family, id, length: l, flow, uplift: h, female } = c;
  const sign = flow < 0 ? -1 : 1, flip = (path, s = sign) => path.map(([x, y, z]) => [s * x, y, z]);
  const n = [4, 6, 8, 11][b.q];
  if (family === 'part') {
    const part = flow * 47;
    for (const s of [-1, 1]) for (let i = 0; i < n / 2; i++) {
      const t = i / (Math.ceil(n / 2) - 1), a = 5 * noise(i + s * 8);
      const y = 964 - l * .75 - 8 * t + a;
      b.lock(flip([[s * part, 994, -34 + 60 * t], [12 + s * part, 1001 + h - t * 5, -18 + 56 * t],
        [37, 990 + h - 6 * t, -6 + 62 * t], [51 - 18 * t, 958 + l + 9 * t, 18 + 45 * t],
        [57 - 23 * t, y + 7, 22 + 41 * t], [54 - 8 * t, y - 6, 18 + 32 * t]], s),
      13 - t, 6 + t, [s * .82, .58, t], { tip: .055, value: .89 + t * .18 });
    }
    for (const s of [-1, 1]) b.lock(flip([[s * part + 5, 997, 19], [s * part + 9, 990, 50],
      [17, 969, 68], [24, 958 - l * .54, 65], [37, 951 - l * .6, 56]], s), 6, 3.5, front, { detail: 1, value: 1.1 });
  } else if (family === 'brush' || family === 'hawk') {
    const hawk = family === 'hawk';
    for (let i = 0; i < n; i++) {
      const t = 2 * i / (n - 1) - 1, f = noise(c.seed + i);
      const x = hawk ? t * 12 : t * 45;
      const y = 996 + l + h - pow(abs(t), 1.8) * (hawk ? 9 : 23) + f * 2;
      b.lock([[x * .92, 963 - t * t * 10 + f, 57 - t * t * 21], [x + 4 * f, 979 - t * t * 8 + f * 3, 65 - t * t * 21],
        [x * .91 + flow * 17 + 3 * f, y - 6, 47 - f * 5], [x * .95 + flow * 24, y + f * 2, 18],
        [x + flow * 16, 994 + h - t * t * 22, -20], [x * .69, 969 - t * t * 12, -43]],
      hawk ? 5.7 : 11, hawk ? 5 : 8, front, { root: .12, rows: 17, value: id === 16 && abs(t) > .69 ? 1.45 : .98, twist: flow * .42 });
    }
    if (hawk) for (let i = 0; i < 8; i++) {
      const z = -40 + i * 11, y = 1012 + 12 * cos((z - 9) / 28);
      b.lock([[0, y - 33, z], [4 * noise(i), y - 7, z - 4], [7 * noise(i), y + 6 - i % 3 * 3, z - 14]], 8, 7, front, { detail: 1 });
    }
  } else if (family === 'crop' || family === 'shag') {
    const shag = family === 'shag', a = shag ? flow * 32 : 2;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) * 2 - 1, x = 43 * t, f = noise(i + c.seed);
      const hem = 961 - .72 * l - (shag ? 7.6 * f + 2.5 * (1 - t * t) : f * 3.7) - 9 * t * t;
      b.lock([[x * .66 + a, 989 - 12 * t * t, -23], [x * .91 + a, 1002 + h - 24 * t * t + f * 4, 15],
        [x + a * .39 + 4 * f, 983 + h - 21 * t * t, 48 - 16 * t * t],
        [x - a * .12 + f * 2, 970 - 8 * t * t + 3 * f, 65 - 22 * t * t],
        [x - a * .47 + f * 3, hem + 5, 69 - 22 * t * t],
        [x - a * .61 + f * 6, hem - 1.4, 65 - 22 * t * t]],
      10 + 2 * f, shag ? 6 : 5, up, { root: .52, tip: id === 6 ? .4 : .06, fall: .63, twist: -.23 * f });
    }
    if (shag) for (const s of [-1, 1]) for (let j = 0; j < 4; j++) {
      const z = 2 + j * 11;
      b.lock(flip([[20, 998, 3], [46, 986 - j * 3, z], [56, 965 - j * 3, z],
        [57 - j * 4, 932 + j * 2, z + 6], [58 - j * 3, 921 + j * 5 + noise(j) * 7, z - 3]], s),
      9, 4.5, [s, 0, .3], { detail: 1, tip: .05 });
    }
  } else {
    // A continuous diagonal ridge fans away from a short, off-centre part.
    const part = 16 + abs(flow) * 22;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), f = noise(c.seed + i);
      const over = 2 * sin(t * PI), z = 69 * t - 23;
      const y = 997 + h - 16 * pow(t, 3) + f * 1.7;
      const end = 958 + f * 4 - t * (l + 3);
      b.lock(flip([[part - 11, 984 - 5 * t, z - 2], [part - 15, y - 2, z + 9],
        [-8 + 5 * t, y + over, z + 20], [-34 + 16 * t, y - 12 - l * .59 * t, z + 23],
        [-49 + 9 * t, end + 17, z + 11], [-54 + 5 * t, end + 4, z - 7]]),
      9.7 - 2.5 * t, 6.9 - 1.3 * t, [0, 1, .24 + .54 * t], { value: id === 32 && i === n - 2 ? 1.56 : .99, twist: -.17 });
    }
    for (let i = 0; i < 4; i++) {
      const z = 46 - i * 14;
      b.lock(flip([[part - 12, 984, z - 9], [part + 2, 988 - i, z - 4], [49, 971, z - 4],
        [55, 956 - i * 3, z - 7], [56, 933 + i * 2, z - 12]]), 9, 5, [sign, .42, .3], { detail: i > 1 ? 1 : 0 });
    }
    if (l > 5 || female) for (let j = 0; j < 3; j++) {
      b.lock(flip([[part - 3, 979 + j * 3, 41], [14, 980 + j * 3, 63],
        [1 - 6 * j, 965 + j * 4, 71], [-16 - 6 * j, 962 - l * .75 + 2 * j, 68 - j * 4],
        [-34 - 5 * j, 959 - l * .87 + 4 * j, 58 - 6 * j]]), 5.3 + j, 2.8, front,
      { detail: 1, value: 1.14 - .07 * j, twist: .25 });
    }
  }
  if (family === 'brush' && b.q >= 2) {
    // Break the continuous front edge with diagonal, swept-back ridges.
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.55) * 13;
      b.lock(flip([[x + 11, 963, 61 - .16 * abs(x)], [x + 12, 977, 65 - .23 * abs(x)],
        [x - 2, 985 + h - .1 * abs(x), 59 - .22 * abs(x)], [x * .75 - 7, 992 + h + l * .51 - .18 * abs(x), 36],
        [x * .82 - 4, 994 - .23 * abs(x), 11]], sign), 7, 4, front, { root: .12, tip: .04, value: 1.16 });
    }
  }
  if (family === 'part') {
    b.lock([[0, 991, -28], [flow * 42, 1004, -7], [flow * 42 * .75, 1003, 23], [0, 979, 53]],
      14, 5, up, { value: .71, detail: 1 });
  }
  edges(b, c);
}

// An irregular coil bed. Rings are staggered and vary in height; the
// smaller hooked arcs ride the previous layer, not a grid of upright tubes.
function curls(b, c) {
  const { family, profile, length: r, bulk, uplift, id, seed } = c;
  const halo = family === 'halo', high = family === 'high', twists = family === 'twist';
  const bottom = halo ? .035 : high ? .27 : .18;
  const count = [6, 12, 23, 69][b.q];
  const size = (halo ? .48 + r * .052 : .56 + r * .036) * [1.47, 1.19, 1.06, .85][b.q];
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + seed + .162 * noise(i), f = noise(i + seed), t = mix(bottom, .98, 1 - pow((i + .27) / count, .65));
    const short = id === 34 || id === 18;
    const lo = scalp(profile, a, t, mix(bulk, uplift, t) + (high ? 4.7 : 1.5));
    let [x, y, z] = lo;
    if (high) {
      x = mix(x, sin(a) * 50, .34); z = mix(z, cos(a) * 50, .34);
      y = mix(y, 1019, .35);
    }
    const width = (short ? 10 : 12.3) * size * (1 + .16 * f);
    const curl = twists ? 18 : width * (.95 + .23 * f), s = cos(a), d = sin(a);
    const skew = 4 * f + (c.flow > 0 ? 2 : -2);
    if (b.q < 3) {
      // At street scale a closed, round lobe reads as a coil. A coarsely
      // sampled curved tip would fold back on itself and appear pointed.
      b.lock([[x - 5 * d, y - 8, z - 5 * s], [x, y + .11 * curl, z],
        [x + skew * s + 4 * d, y + curl, z - skew * d + 4 * s]], width, width * .87, radial(a),
        { rows: 5, value: .92 + .14 * f, oval: true });
      continue;
    }
    b.lock([[x - 7 * d, y - 8.5, z - 7 * s], [x - skew * s, y - 4, z + skew * d],
      [x + 4 * d - 2 * s, y + curl * .38, z + 4 * s + 2 * d],
      [x + 6 * s + 3 * d, y + curl * .85, z - 6 * d + 3 * s],
      [x + 4 * s - 3 * d, y + curl * .62, z - 4 * d - 3 * s]], width, width * (twists ? .53 : .78), radial(a),
      { rows: twists ? 14 : 10, value: .99 + .13 * f, oval: true, twist: 1.4 });
  }
  if (!halo && !high) {
    const k = [2, 3, 5, 10][b.q];
    for (let i = 0; i < k; i++) {
      const t = (i + .32) / k * 2 - 1, x = t * 46, f = noise(seed + i + .2);
      const z = 62 - 25 * t * t, y = 971 - .59 * r - 8 * t * t + 4.2 * f;
      const slip = f * 5 + (i % 2 ? 2 : -2);
      b.lock([[x * .71, y + 21, z - 22], [x - slip, y + 13, z - 7], [x - 4, y + 10, z + 1],
        [x + slip, y + 3, z + 4], [x + 2, y - 1, z + 3], [x - slip, y + 1, z]],
        6.6 + f, 4.9, front, { rows: 14, tip: .29, twist: .62, value: .96 + .13 * f });
    }
  }
  if (halo || high) return;
  edges(b, c);
}

function woven(b, path, r, facing, detail = 0) {
  const pts = path;
  for (let k = 0; k < 3; k++) {
    const lane = pts.map((p, i) => {
      const D = nrm(sub(pts[min(i + 1, pts.length - 1)], pts[max(i - 1, 0)]));
      const A = nrm(cross(facing, D)), B = cross(D, A);
      const u = i / (pts.length - 1), a = i * 1.08 + k * TAU / 3;
      const rr = r * (1 - .43 * u);
      return add(add(p, scale(A, cos(a) * rr)), scale(B, sin(a * 2) * rr * .48));
    });
    b.lock(lane, r * .73, r * .68, facing, { rows: path.length * 2, value: .91 + k * .12, tip: .34, root: .72, fall: .65, detail });
  }
}

function rows(b, c) {
  for (let j = -3; j <= 3; j++) {
    const offset = j * .343;
    const path = Array.from({ length: 19 }, (_, i) => {
      const t = i / 18, r = sin(t * PI);
      const a = Math.atan2(sin(offset), cos(offset) * cos(PI * t));
      const height = .018 + (.982 - .202 * abs(j)) * r;
      return scalp(c.profile, a, min(.996, height), .04 + 4.5 * r);
    });
    b.lock(path, 6.4, 6, [1, 0, 0], { rows: 25, root: .12, tip: .21, value: .75 });
    if (b.q > 1) for (const s of [-1, 1]) {
      b.lock(path.map(([x, y, z], i) => {
        const t = i * PI / 18, k = min(1, sin(t) * 3);
        return [x + s * 2.6 * sin(i * 2.6) * k, y + (3.6 * sin(t) + s * 1.6 * cos(i * 2.6)) * k,
          z + 3.8 * cos(t) * k];
      }), 3.8, 3.9, [1, 0, 0], { rows: 34, root: .12, tip: .15, value: 1.18 });
    }
  }
}

// Layered side panels join along an off-centre part, flank the temples
// and break up at the ends. The back runs outside the collar, not through it.
function curtain(b, c) {
  const { flow, length: hem, family, id, seed } = c, part = flow * 45;
  const wave = family === 'waves' || family === 'half', blunt = family === 'blunt';
  const n = [3, 5, 7, 11][b.q];
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const t = (i + .17) / (n - .63), a = .90 + t * 2.25, f = noise(seed + i * 4 + s);
    const x = sin(a), z = cos(a), side = smooth(-.14, .94, z), back = smooth(.15, -.7, z);
    const long = hem < 821, swap = wave ? 9 : 3.5;
    const bottom = hem + f * (blunt ? 3.2 : 12) + side * (id === 26 ? -22 : 10) + (z < 0 ? 1 : 0) * back * (id === 26 ? 18 : 0);
    const width = 60 + 4 * c.bulk / 10 + (id === 17 ? 5 : id === 14 ? 11 : 0);
    const startZ = 33 - 82 * t, top = 994 + c.uplift - t * t * 34;
    const P = [[part * (1 - t) - s * 2, 993 - 7 * t, startZ * .6],
      [part * .8 * (1 - t) + s * (15 + 7 * x), top + 21 * t * t - abs(part) * .15, startZ + z * 5],
      [s * (49 * x + 5 * side), 985 + f * 2 - t * t * 21, z * 56 - 7 + side * 12],
      [s * (width * x + side * 5), 953 - t * 18 + f, z * 68 - 6 + side * 7],
      [s * ((width + f * 1.6) * x + side * 6.5), 915 + 6 * f, z * 67 - 6 + side * 5]];
    for (let j = 1; j <= (long ? 5 : 3); j++) {
      const u = j / (long ? 5 : 3), y = mix(915 + 6 * f, bottom, u);
      const drape = smooth(866, 798, y), bend = sin(t * 4 + u * (wave ? 8.4 : 3.6) + s * .6 + .3 * f);
      const ring = width + swap * bend - (blunt ? 8 : 4) * u;
      const xx = s * ((ring - 7 * drape) * x + side * 7 + (wave ? 4 : 2) * f * u + (wave ? 4 : 1) * sin(9 * u + t));
      const forward = side * smooth(.53, .78, z);
      const zz = z * (66 + 5 * bend) - 7 + side * 7 - drape * (20 + 24 * x) + drape * forward * (100 + 7 * f)
        + (blunt ? 6 : 12) * u * u * (side - z);
      P.push([xx, y, zz]);
    }
    const w = min(30, 18.5 * (11 / n)) + f * 1.7;
    b.lock(P, w, 9.5 + f, [s * .3, .98, z * .32], { root: .53, tip: blunt ? .78 : wave ? .27 : .36, twist: s * .17,
      value: id === 32 && i === 1 && s < 0 ? 1.58 : .96, fall: blunt ? .93 : .67, rows: long ? 23 : 16 });
    if (i % 3 !== 0 || b.q < 3) continue;
    b.lock(P.slice(2).map(([x0, y, z0], k) => [x0 + s * (x * 6 + 2 * cos(k)), y + (k ? 4 * f : -4), z0 + z * 7 + 1.5]),
      4.2, 3.1, radial(a * s), { detail: 2, value: 1.19, fine: true, tip: .05 });
  }
  // Carry the crown into the back layers. Stagger the lengths and the
  // paths, so there is no horizontal seam where the root profile ends.
  if (b.q >= 2) {
    const count = b.q === 3 ? 9 : 3;
    for (let j = 0; j < count; ++j) {
      const u = 2 * j / (count - 1) - 1, drift = noise(j + seed), X = 48 * u;
      const z = -80 + 22 * u * u;
      b.lock([[part * .58 + u * 12, 993, 11], [X * .54 + part * .26, 1006 - 6 * u * u, -23],
        [X * .84, 987 - 5 * u * u, -57 + 12 * u * u], [X + drift * 4, 956, z + 4],
        [X + drift * 4, 914 + 16 * drift, z - 1], [X * .92 - 4, 891 + drift * 20, z + 4],
        [X * .87 + 4 * drift, 871 + 12 * drift, z + 9]],
        10, 5.2, [0, 1, -.26], { value: .94 + drift * .18, tip: .08, rows: 16 });
    }
  }
  // A continuous fall under the part, with the nearest two layers
  // bending around the cheekbones instead of hanging straight down.
  for (const s of [-1, 1]) {
    b.lock([[part * .75, 990, -42], [part * .45 + s * 12, 1003, -15], [part * .32 + s * 19, 998, 27],
      [s * 37, 987, 51], [s * 46, 958, 52], [s * 55, 934, 38], [s * 53, 899, 34],
      [s * 47, 880 + 4 * s, 36]], 13, 6, up, { root: .44, tip: .13, value: 1.16, rows: 16, detail: 1 });
    if (wave) b.lock([[s * 48, 962, 42], [s * 57, 942, 42], [s * 53, 907, 45],
      [s * 61, 881, 43], [s * 55, 852, 33], [s * 48, 827, 43], [s * 49, 810, 50]],
      8, 5.1, [s, 0, .8], { detail: 2, value: 1.18, rows: 17 });
  }
  if (blunt) {
    const count = [3, 5, 8, 12][b.q];
    for (let i = 0; i < count; i++) {
      const u = (i / (count - 1) - .5) * 2, x = 38 * u, f = noise(i + seed);
      b.lock([[part + x * .42, 1001, 12], [x * .82, 994, 47 - u * u * 8], [x, 973, 66 - u * u * 14],
        [x + f * 2, 951 - 4 * u * u + f * 1.7, 73 - u * u * 17]], 6 + 34 / count, 4.5, front,
      { root: .34, tip: .55, fall: .83, value: .96 });
    }
  } else fringe(b, c, id === 1 ? 19 : id === 17 || id === 32 ? 18 : 6);
}

function fringe(b, c, drop) {
  const part = c.flow * 34, direction = part > 0 ? -1 : 1;
  // The part closes before the hairline; the leading lock crosses it.
  b.lock([[part * .6, 996, 12], [part, 991, 40], [part * .52, 977, 57],
    [direction * 9, 965 - drop * .35, 65], [direction * 29, 953 - drop * .4, 58],
    [direction * 46, 937 - drop * .34, 41]], 10, 5.4, front, { detail: 1, value: 1.12 });
  for (const s of [-1, 1]) {
    const low = s === direction ? drop : 0;
    const count = [1, 2, 3, 4][b.q];
    for (let j = 0; j < count; j++) {
      const t = j / count, d = low * (1 - t * .85), X = part * (1 - t * .3);
      b.lock([[X, 987, 35 - t * 40], [X + s * 11, 989 + c.uplift * .8, 43 - t * 35],
        [X * .62 + s * 25, 976 - d * .72 + t * 15, 59 - t * 30],
        [X * .35 + s * 39, 961 - d + t * 14, 54 - t * 25], [s * 53, 947 - d + t * 9, 40 - t * 21],
        [s * 57, 923 - d + t * 12, 29 - t * 27]], 9 + 3 * t, 5.4 + 2 * t, [s * .18, .47, .9],
      { value: 1.03 - .09 * t, root: .32, tip: .11, twist: -s * .26 });
    }
  }
}

// A gathered base: follow the temple round the ear and converge at the tie.
function gathered(b, c, anchor) {
  const { profile, seed } = c;
  const n = [3, 5, 8, 12][b.q];
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const t = (i + .4) / n, a = t * 2, f = noise(i + seed * s);
    const end = [anchor[0] * s, anchor[1], anchor[2]];
    const P = [];
    for (let j = 0; j <= 6; j++) {
      const u = j / 6, lift = (.95 * (1 - t) + .12) * sin(u * 2.62);
      const angle = s * mix(a, PI - .12 * t, u * u);
      const v = .018 + max(.04, lift) + u * .02;
      const depth = 2 + c.bulk * sin(u * PI) + 3.6 * lift;
      const p = c.female ? portraitRoot(scalp, profile, c.id, angle, min(1, v), depth) : scalp(profile, angle, min(1, v), depth);
      if (j === 0) p[1] -= 1 + 1.8 * f;
      if (j > 3) {
        const w = smooth(.5, 1, u);
        for (let k = 0; k < 3; k++) p[k] = mix(p[k], end[k], w);
      }
      P.push(p);
    }
    b.lock(P, 7.3 + 3.5 * t, 3.9 + 1.25 * f, radial(s * a), { root: .09, value: .91 + .12 * f, rows: 10, tip: .58 });
  }
}

function bun(b, center, r, coil = false) {
  const [x, y, z] = center;
  b.lock([[x, y - r, z], [x, y, z], [x, y + r, z]], r, r * .92, front, { oval: true, rows: 9, value: .76 });
  const n = coil ? [2, 6, 14, 25][b.q] : [2, 5, 8, 11][b.q];
  for (let i = 0; i < n; i++) {
    const a = TAU * i / n, f = noise(i + b.seed);
    if (coil) {
      const v = Math.acos(1 - 2 * (i + .5) / n), t = 2.4 * i;
      const X = x + .89 * r * sin(v) * cos(t), Y = y + .9 * r * cos(v), Z = z + r * .87 * sin(t) * sin(v);
      b.lock([[X - r * .14, Y - 7, Z], [X + 3, Y - 1, Z - 2], [X + 3, Y + 4, Z + 2],
        [X - 3, Y + 6, Z + 1]], r * .4, r * .32, front, { oval: true, value: 1.05 + .15 * f });
    } else {
      const P = Array.from({ length: 9 }, (_, j) => {
        const u = j * PI / 8, angle = a + .94 * u, d = (r + f * 1.7) * sin(u);
        return [x + cos(angle) * d, y - r * cos(u), z + d * sin(angle) * .86];
      });
      b.lock(P, r * .43, r * .29, radial(a), { value: 1 + .13 * f, twist: .36, rows: 11 });
    }
  }
}

function tied(b, c) {
  const { id, family: f, female } = c;
  // The half-up recipe carries a hem height, not a tail length.
  const l = f === 'half' ? 946 - c.length : c.length;
  const low = f === 'chignon' || (f === 'knot' && !female) || f === 'braid';
  const top = f === 'puff' || f === 'twins' || (f === 'knot' && female);
  const anchor = low ? [0, 909, -58] : top ? [f === 'twins' ? 39 : 0, 992, -30] : [0, 973, -54];
  if (f !== 'half') gathered(b, c, anchor);
  if (f === 'twins') {
    for (const s of [-1, 1]) bun(b, [s * 43, 995, -29], 23, true);
  } else if (f === 'puff') bun(b, [0, 1004, -30], l, true);
  else if (f === 'knot' || f === 'chignon') bun(b, [0, top ? 1001 : 909, top ? -30 : -66], l);
  else if (f === 'roll') {
    for (const s of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const p = Array.from({ length: 13 }, (_, k) => {
          const t = k / 12, a = t * 2.45 * PI, r = 20 - 13 * t;
          return [s * (23 + r * sin(a) + j * 2), 991 - r * cos(a) - 3 * j, 33 - j * 10 + t * 10];
        });
        b.lock(p, 9, 6.4, front, { detail: j > 1 ? 1 : 0, rows: 19 });
      }
    }
    bun(b, [0, 925, -63], 20);
  } else if (f === 'crown') {
    const ridge = Array.from({ length: 30 }, (_, i) => {
      const t = i / 29 * TAU;
      return [60 * sin(t), 954 + 23 * cos(t), 65 * cos(t) - 5];
    });
    woven(b, ridge, 7, up);
    bun(b, [0, 904, -54], 21);
  } else if (f === 'braid') {
    const s = id === 9 ? 1 : -1;
    const path = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      return [s * (sin(t * 2.56) * 56 + t * 25), 916 - t * (l - 9) + 7 * sin(t * PI),
        -53 + 145 * smooth(.06, .86, t) + sin(t * TAU) * 4];
    });
    woven(b, path, 9.2, front);
    const [x, y, z] = path[24];
    b.lock([[x, y + 6, z], [x - s * 3, y - 11, z + 5], [x + s * 3, y - 29, z + 6]], 7, 7, front, { root: .6 });
  } else {
    const plaits = f === 'plaits', curl = id === 28, loop = id === 33;
    const n = [3, 5, 10, 14][b.q];
    for (let i = 0; i < n; i++) {
      const a = i * TAU / n, u = sin(a), v = cos(a), w = noise(i + id);
      const X = 15 * u;
      let P = [[0, 965, -44], [X * .53, 979, -59], [X, 986 + 8 * v, -76],
        [X * 1.18, 966 + 9 * v, -89 + 10 * v], [X + w * 5, 981 - l * .48, -86 + 12 * v],
        [X * 1.17 + 5, 974 - l * .76 + w * 7, -100 + 12 * v + w * 4],
        [X * .74 - 4, 971 - l * .92 + w * 11, -106 + 8 * v + w * 4],
        [X * .47 - 9 + w * 6, 963 - l + w * 14, -99 + 5 * v + w * 7]];
      if (curl) P.push([X - 12, 954 - l, -99 + v * 9], [X - 10, 952 - l, -87 + v * 9], [X, 961 - l, -87 + v * 10]);
      if (loop) P.splice(4, 4, [X * 1.25, 937, -98 + v * 13], [X, 929, -79], [X * .65, 945, -68], [0, 962, -61]);
      if (plaits) P = P.flatMap((p, k) => k ? [p.map((v, j) => (v + P[k - 1][j]) * .5 + (j === 0 ? w * 4 : 0)), p] : [p]);
      b.lock(P, plaits ? 4 : 11, plaits ? 4 : 7.3, radial(a), { tip: plaits ? .71 : .11, root: .65, rows: plaits ? 24 : 17, fall: .64 });
    }
    b.lock([[0, 968, -41], [0, 976, -60], [0, 974, -79]], 13, 13, up, { oval: true, value: .72, detail: 1 });
    // A wrap around the tail and two hanging ribbon loops.
    if (id === 23 || id === 0) for (const s of [-1, 1]) {
      b.lock([[0, 981, -62], [s * 22, 989, -72], [s * 31, 978, -68], [s * 17, 972, -63], [0, 981, -63]],
        6.1, 3.5, front, { detail: 1, value: 1.45, root: .56, tip: .56 });
      b.lock([[0, 979, -65], [s * 17, 970, -74], [s * 22, 952, -78],
        [s * 28, 938 + 4 * s, -85]], 5.3, 1.6, front, { detail: 2, value: 1.54, tip: .83, twist: s * .91 });
    }
  }
  if (female && f !== 'half') {
    if ([0, 2, 9, 19, 27, 28, 33].includes(id)) fringe(b, c, id === 27 ? 16 : 5);
    if (id === 21) {
      for (const s of [-1, 1]) b.lock([[s * 20, 956, 54], [s * 34, 947, 63], [s * 49, 925, 54],
        [s * 55, 909, 45], [s * 44, 886, 58], [s * 53, 873, 51]], 2.8, 2.1, [s, 0, .6], { detail: 1, fine: true });
      return;
    }
    for (const s of [-1, 1]) b.lock([[s * 43, 958, 44], [s * 52, 938, 37], [s * 53, 914, 31],
      [s * 50, 901, 38], [s * 52, 890 + 6 * s, 40]], 3.9, 2.45, [s, 0, .4], { detail: 2, fine: true });
  }
}

export function hairShape(isFemale, id, quality = 3) {
  const spec = (isFemale ? womens : mens)[id];
  if (!spec || !Number.isInteger(id) || !Number.isInteger(quality) || quality < 0 || quality > 3) return null;
  if (quality === 3) {
    const portrait = portraitGroom(isFemale, id, isFemale ? female : male, scalp);
    if (portrait) return portrait;
  }
  const [family, bulk, uplift, flow, length] = spec;
  const c = { family, bulk, uplift, flow, length, id, seed: id * 1.913, female: isFemale, profile: isFemale ? female : male,
    curl: ['halo', 'curls', 'twist', 'high'].includes(family) };
  const b = new Brush(quality, c.seed);
  roots(b, c.profile, c);
  if (c.curl) curls(b, c);
  else if (family === 'rows') rows(b, c);
  else if (family === 'bob' || family === 'waves' || family === 'blunt' || family === 'half') {
    curtain(b, c);
    if (family === 'half') tied(b, c);
  } else if (['sweep', 'part', 'shag', 'crop', 'brush', 'hawk'].includes(family)) short(b, c);
  else if (family !== 'fade') tied(b, c);
  const mesh = b.finish(), count = mesh.tone.length;
  const joints = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // Roots stay with the skull. Hair below the jaw trails the neck and
    // chest instead of cutting through the shoulder on every head turn.
    const t = smooth(.865, .779, mesh.position[i * 3 + 1]), j = 4 * i;
    joints[j] = 39; joints[j + 1] = 38; joints[j + 2] = 13;
    weights[j] = 1 - .76 * t; weights[j + 1] = .29 * t; weights[j + 2] = .47 * t;
  }
  return { ...mesh, joints, weights };
}
