// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Short hatch and long-cabin taxi. All stations in metres, +Z forward.
// The cars share the stitching of the panels, not a scaled body shell.
import { wingMirror } from './wing-mirrors.js';
import { createCarMesh } from './car-mesh.js';
import { curve, delta, ease, finishCoach, mix, pt, range, tooling, wave } from './coachwork.js';
import { streetWheel } from './street-trim.js';
import { cityCabin } from './city-cabin.js';
import { cityLamps, taxiSign, taxiDoor } from './city-fascia.js';

const ink = 0x10151c,
  rubber = 0x222731,
  steel = 0x98a5ad,
  glass = 0x34465a;
const sides = [-1, 1];
const pico = {
  name: 'Pico',
  type: 'car',
  kind: 'compact',
  paint: 0xffffff,
  light: 0xd8ddd6,
  red: 0x85252b,
  L: 3.9,
  W: 1.74,
  H: 1.5,
  half: 1.943,
  R: 0.316,
  track: 1.436,
  axles: [1.228, -1.267],
  tail: -1.681,
  cowl: 0.858,
  ends: [-1.693, 1.661],
  split: -0.211,
  hinge: 0.786,
  back: -1.242,
  roofStart: -1.297,
  roofEnd: 0.21,
  waist: 0.914,
  side: 0.819,
  glass: 0.735,
  // Compact clamshell, upright backlight, nearly level contrast roof.
  crown: curve([
    [-1.681, 0.988, 1.96],
    [-1.52, 1.269, 1.45],
    [-1.405, 1.402, 0.84],
    [-1.297, 1.453, 0.139],
    [-1.074, 1.47, 0.044],
    [-0.563, 1.481, 0],
    [-0.068, 1.462, -0.092],
    [0.135, 1.42, -0.39],
    [0.331, 1.307, -0.657],
    [0.59, 1.13, -0.664],
    [0.858, 0.965, -0.574],
  ]),
  daylight: curve([
    [-1.681, 1.009],
    [-1.475, 1.257],
    [-1.297, 1.355],
    [-1.08, 1.394],
    [-0.61, 1.413],
    [-0.183, 1.397],
    [0.095, 1.341],
    [0.426, 1.14],
    [0.709, 0.981],
    [0.858, 0.944],
  ]),
  wheelLip: 0.374,
};
const regent = {
  name: 'Regent',
  type: 'taxi',
  kind: 'taxi',
  paint: 0xffb619,
  light: 0xc3ced0,
  red: 0x902c31,
  L: 4.6,
  W: 1.82,
  H: 1.46,
  half: 2.294,
  R: 0.331,
  track: 1.501,
  axles: [1.413, -1.362],
  tail: -1.61,
  cowl: 0.971,
  ends: [-1.893, 1.857],
  split: -0.222,
  hinge: 0.89,
  back: -1.356,
  roofStart: -0.995,
  roofEnd: 0.13,
  waist: 0.909,
  side: 0.863,
  glass: 0.762,
  // Long passenger compartment, distinct trunk and a lower, longer bonnet.
  crown: curve([
    [-1.61, 1.005, 0.498],
    [-1.383, 1.126, 0.548],
    [-1.102, 1.265, 0.405],
    [-0.942, 1.318, 0.23],
    [-0.73, 1.351, 0.094],
    [-0.4, 1.366, 0],
    [-0.11, 1.351, -0.103],
    [0.11, 1.304, -0.313],
    [0.387, 1.183, -0.512],
    [0.737, 1.009, -0.454],
    [0.971, 0.917, -0.352],
  ]),
  daylight: curve([
    [-1.61, 0.969],
    [-1.42, 1.056],
    [-1.217, 1.166],
    [-0.99, 1.253],
    [-0.743, 1.293],
    [-0.367, 1.305],
    [-0.073, 1.285],
    [0.102, 1.236],
    [0.379, 1.103],
    [0.714, 0.957],
    [0.971, 0.896],
  ]),
  wheelLip: 0.391,
};
const joint = (s, rear) => (s === 1 ? 1 : 2) + (rear ? 2 : 0);

function bodyLines(d) {
  const {
      tail,
      cowl,
      axles: [front, rear],
      side,
      R,
      wheelLip,
      ends,
      waist,
    } = d,
    cab = d === regent;
  // The roof rail and lower side seal converge at the windshield foot.
  const belt = (z) => waist - (cab ? 0.032 : 0.016) * z - 0.053 * ease((z - cowl) / (ends[1] - cowl));
  const gx = (y, z) => {
    const h = y - belt(z);
    return d.glass - (cab ? 0.255 : 0.197) * h - 0.112 * h * h - 0.009 * z * z;
  };
  const roof = (z, u, s) => {
    const y = d.crown(z),
      f = ease((z - d.roofEnd) / (cowl - d.roofEnd)),
      b = ease((d.roofStart - z) / (d.roofStart - tail));
    const x = u * (gx(y - 0.03, z) - 0.034 * (1 - f - b));
    // The transverse camber is independent of the plan bow. All bonnet
    // stations are lower than the glass foot, even above the outer arches.
    return [s * x, y - (0.03 + 0.004 * (1 - f - b)) * u * u, z + (0.072 * f - 0.062 * b) * (1 - u * u)];
  };
  const sideTop = (z) => Math.min(d.crown(z) - 0.039, Math.max(belt(z) + 0.004, d.daylight(z)));
  const window = (z, v, s, off = 0) => {
    const y = mix(belt(z), sideTop(z), v);
    return [s * (gx(y, z) + off), y, z];
  };
  const width = (z) =>
    side +
    (cab ? 0.023 : 0.026) * wave(z - front, 0.393) +
    (cab ? 0.031 : 0.032) * wave(z - rear, 0.459) -
    0.032 * wave(z - ends[1] - 0.148, 0.26) -
    0.03 * wave(z - ends[0] + 0.139, 0.258);
  const arch = range(9).map((i) => (i * Math.PI) / 16);
  const height = [...arch.map((t) => R + wheelLip * Math.cos(t)), 0.268, 0.214, 0.182, 0.153, 0.133];
  const spread = [0, 0, 0, 0, 0, 0, ...arch.map((t) => wheelLip * Math.sin(t)), ...Array(5).fill(wheelLip)];
  const levels = range(spread.length);
  const hip = (z) => (cab ? 0.814 - 0.036 * z : 0.796 + 0.018 * wave(z - front, 0.448) + 0.04 * wave(z - rear, 0.497) - 0.01 * z);
  const skin = (z, i, s) => {
    const w = width(z),
      h = belt(z),
      step = hip(z),
      x0 = gx(h, z);
    if (i < 6) {
      const x = [x0, mix(x0, w, 0.46), w - 0.026, w - 0.006, w, w - 0.005][i];
      const y = [h, h - 0.006, mix(h, step, 0.368), step + 0.021, step, step - 0.017][i];
      return [s * x, y, z];
    }
    const y = height[i - 6],
      scallop = ease((z + 0.997) / 0.586) * ease((0.989 - z) / 0.563);
    const dish = (cab ? 0.027 : 0.04) * scallop * wave(y - 0.344 + 0.056 * z, 0.117);
    const x = w - 0.008 - 0.441 * Math.max(0.43 - y, 0) ** 2 - dish + 0.008 * wave(y - 0.535, 0.139) + (i === 17 ? 0.008 : 0);
    return [s * x, y, z];
  };
  const rearEdge = (i) =>
    i < 6 ? mix(d.back, rear + 0.142, i / 5) : rear + Math.sqrt((wheelLip + 0.05) ** 2 - Math.max(height[i - 6] - R, 0) ** 2);
  const middle = (i) => d.split + 0.018 * Math.sin(i / 4);
  const leading = (i) => d.hinge + 0.02 * Math.sin(i / 6);
  return { belt, gx, roof, sideTop, window, width, spread, levels, hip, skin, rearEdge, middle, leading };
}

function sidesAndDoors(m, loft, d, b, s, privateCar) {
  const { patch, box, pen, steps, bar } = m;
  const { width, skin, hip, levels, spread, rearEdge, middle, leading } = b;
  const [front, rear] = d.axles,
    cab = d === regent;
  const segments = [
    [() => d.ends[0], (i) => rear - spread[i], 5, 0],
    [(i) => rear + spread[i], rearEdge, 2, 0],
    [rearEdge, middle, 8, joint(s, true)],
    [middle, leading, 8, joint(s, false)],
    [leading, (i) => front - spread[i], 3, 0],
    [(i) => front + spread[i], () => d.ends[1], 5, 0],
  ];
  for (const [a, e, n, id] of segments) {
    const station = (t, i) => mix(a(i), e(i), t);
    pen.bucket = 'paint';
    pen.joint = id;
    loft(
      steps(n),
      levels,
      (t, i) => skin(station(t, i), i, s),
      d.paint,
      s < 0,
      (t, i) => delta((z) => skin(z, i, s), station(t, i)),
      (t, i) => [skin(station(t, i), Math.max(0, i - 1), s), skin(station(t, i), Math.min(levels.length - 1, i + 1), s)]
    );
    if (!id) continue;
    const aft = id > 2,
      inner = cab ? 0.731 : 0.707;
    pen.bucket = 'details';
    const edge = (f, i, t) => {
      const p = skin(f(i), i, s);
      p[0] = mix(p[0], s * inner, t);
      return p;
    };
    for (const f of [a, e]) patch(levels, [0, 1], (i, t) => edge(f, i, t), rubber);
    for (const i of [0, levels.length - 1]) patch(steps(n), [0, 1], (u, t) => pt(edge(a, i, t), edge(e, i, t), u), ink);
    patch(levels, [0, 1], (i, t) => pt(edge(a, i, 1), edge(e, i, 1), t), rubber);
    for (const f of aft ? [a] : [a, e])
      patch(
        levels,
        [-1, 1],
        (i, t) => {
          const p = skin(f(i), i, s);
          return [p[0] + s * 0.0025, p[1] + 0.0017, p[2] + 0.00275 * t];
        },
        ink
      );
    const center = aft ? (cab ? -0.564 : -0.525) : 0.289,
      len = aft ? (cab ? 0.642 : 0.553) : cab ? 0.928 : 0.877;
    box(s * (inner - 0.016), 0.628, center, 0.033, 0.331, len, cab ? 0x56473c : 0x485967);
    box(s * (inner - 0.038), 0.53, center, 0.061, 0.058, len * 0.84, ink);
    box(s * (inner - 0.037), 0.762, center, 0.012, 0.019, len, cab ? 0xc7ad80 : 0xea6a44);
    box(s * (inner - 0.039), 0.682, center + 0.142, 0.023, 0.062, 0.151, ink);
    box(s * (inner - 0.055), 0.686, center + 0.141, 0.014, 0.015, 0.113, steel);
    bar([s * (inner - 0.064), 0.562, center - 0.037], [s * (inner - 0.043), 0.668, center + 0.038], 0.013, ink, 6);
    const z = aft ? (cab ? -1.04 : -0.993) : -0.064;
    for (const [l, h, x, c] of [
      [0.16, 0.042, 0.001, ink],
      [0.141, 0.019, 0.01, cab ? steel : 0x393d42],
    ]) {
      patch(
        steps(6, -1, 1),
        [-1, 1],
        (u, v) => {
          const a = z + (u * l) / 2;
          return [s * (width(a) + x), hip(a) - 0.048 + v * h * (0.5 - 0.31 * u ** 6), a];
        },
        c
      );
    }
    if (cab && !privateCar) taxiDoor(m, s, skin, station, aft);
  }
  pen.joint = 0;
  const path = [
    ...levels
      .slice(6)
      .reverse()
      .map((i) => [-spread[i], i]),
    ...levels.slice(7).map((i) => [spread[i], i]),
  ];
  for (const axle of d.axles) {
    const rim = ([dz, i], inset, x) => {
      const p = skin(axle + dz, i, s),
        k = 1 - inset / d.wheelLip;
      return [p[0] + s * x, Math.min(p[1], d.R) + Math.max(0, p[1] - d.R) * k, axle + dz * k];
    };
    pen.bucket = cab ? 'paint' : 'details';
    patch(
      path,
      [
        [0, 0],
        [0.008, 0.005],
        [0.018, 0.006],
        [0.025, -0.003],
      ],
      (e, [k, x]) => rim(e, k, x),
      cab ? d.paint : rubber,
      s < 0
    );
    pen.bucket = 'details';
    patch(path, [-0.003, -0.269], (e, x) => rim(e, 0.025, x), ink);
    patch(path, [0, 1], (e, t) => pt(rim(e, 0.025, -0.269), [s * 0.52, d.R + 0.01 * Math.cos(e[1]), axle + e[0] * 0.17], t), ink);
  }
  const a = rear + d.wheelLip - 0.002,
    c = front - d.wheelLip + 0.002;
  box(s * (d.side - 0.07), 0.161, (a + c) / 2, 0.083, 0.064, c - a, ink);
  box(s * (d.side - 0.024), 0.174, (a + c) / 2, 0.007, 0.011, c - a - 0.013, cab ? steel : 0x555e68);
}

const cross = [0, 0.128, 0.261, 0.396, 0.525, 0.646, 0.745, 0.811, 0.867, 0.914, 0.958, 1];
const fillet = [0, 0.32, 0.62, 0.86, 1];
function canopy(m, loft, d, b, s) {
  const { pen, box, steps, patch } = m;
  const { window, roof } = b,
    cab = d === regent;
  const { roofStart, roofEnd, tail, cowl, split, hinge, back } = d;
  const bs = split - 0.053,
    bf = split + 0.054,
    qr = back - 0.038,
    ra = back + 0.041;
  const stops = [tail, qr, back, ra, bs, split, bf, hinge - 0.032, hinge, cowl, roofStart, roofEnd].sort((a, b) => a - b);
  const Z = [tail];
  for (const z of stops.slice(1)) {
    const l = Z.at(-1);
    Z.push(...steps(Math.ceil((z - l) / 0.103), l, z).slice(1));
  }
  const span = (a, c) => Z.filter((z) => z >= a - 0.00001 && z <= c + 0.00001);
  for (const [a, c, k] of [
    [tail, roofStart, 'glass'],
    [roofStart, roofEnd, cab ? 'paint' : 'details'],
    [roofEnd, cowl, 'glass'],
  ]) {
    pen.bucket = k;
    const rows = span(a, c);
    const p = (z, u) => roof(z, u, s);
    loft(
      rows,
      cross,
      p,
      k === 'glass' ? glass : cab ? d.paint : 0x191f29,
      s < 0,
      (z, u) => delta((v) => p(v, u), z),
      (z, u) => delta((t) => p(z, t), u)
    );
    pen.bucket = 'details';
    const seal = (z, u) => {
      const v = p(z, u);
      v[1] += 0.003;
      return v;
    };
    patch(rows, [0.963, 1], seal, ink);
    if (k === 'glass')
      for (const [z, sign] of [
        [a, 1],
        [c, -1],
      ])
        patch([z, z + sign * 0.017], cross, seal, ink);
  }
  const rail = (z, v) => {
    const a = roof(z, 1, s),
      e = window(z, 1, s);
    return [mix(a[0], e[0], Math.sin(v * Math.PI * 0.5)), mix(e[1], a[1], Math.cos(v * Math.PI * 0.5)), z];
  };
  pen.bucket = cab ? 'paint' : 'details';
  loft(
    Z,
    fillet,
    rail,
    cab ? d.paint : ink,
    s < 0,
    (z, v) => delta((a) => rail(a, v), z),
    (z, v) => delta((a) => rail(z, a), v)
  );
  pen.bucket = 'details';
  const gasket = (z, v, offset = 0) => window(z, v, s, offset);
  // Fixed inner A-pillar joins the windshield rim to the door-side seal.
  patch(
    span(roofEnd, cowl),
    [0, 0.52, 1],
    (z, v) => {
      const p = pt(roof(z, 0.961, s), window(z, 1, s), v);
      return [p[0] - s * 0.009, p[1] - 0.007, p[2]];
    },
    rubber
  );
  for (const [a, c, id, glazed] of [
    [tail, qr, 0, true],
    [qr, back, 0, false],
    [back, ra, joint(s, true), false],
    [ra, bs, joint(s, true), true],
    [bs, split, joint(s, true), false],
    [split, bf, joint(s, false), false],
    [bf, hinge - 0.032, joint(s, false), true],
    [hinge - 0.032, hinge, joint(s, false), false],
    [hinge, cowl, 0, false],
  ]) {
    pen.bucket = glazed ? 'glass' : 'details';
    pen.joint = id;
    const rows = span(a, c);
    loft(
      rows,
      glazed ? [0, 0.23, 0.53, 0.82, 1] : [0, 0.48, 1],
      gasket,
      glazed ? glass : ink,
      s > 0,
      (z, v) => delta((t) => gasket(t, v), z),
      (z, v) => delta((t) => gasket(z, t), v)
    );
    pen.bucket = 'details';
    for (const [v, k] of [
      [0, 1],
      [1, -1],
    ]) {
      patch(
        rows,
        [0, 1],
        (z, t) => {
          const dv = Math.min(0.5, 0.014 / (b.sideTop(z) - b.belt(z)));
          return gasket(z, v + k * dv * t, 0.002);
        },
        cab && !v ? steel : ink
      );
    }
  }
  pen.joint = 0;
  patch(span(bs, bf), [0, 0.5, 1], (z, v) => gasket(z, v, -0.028), rubber);
  for (const z of [bs, bf]) patch([0, 0.5, 1], [-0.029, -0.004], (t, x) => gasket(z, t, x), rubber);
  box(s * (d.glass - 0.027), 0.574, split, 0.054, 0.686, 0.061, rubber);
  pen.joint = joint(s, false);
  wingMirror(m, d.kind, s);
  pen.joint = 0;
  // At the two ends continue the glass, rail and side seal as one sampled hem.
  return (z, u) => (u <= 1 ? roof(z, u, s) : u <= 2 ? rail(z, u - 1) : window(z, 3 - u, s));
}

// A continuous fillet in plan view joins each bumper to the full side section.
// Use the same coordinates for the lens pockets so they follow the bend.
function cityEnds(d, b) {
  const cab = d === regent;
  const outer = (dir) => d.ends[dir === 1 ? 1 : 0];
  const cap = (dir, s, t, i, offset = 0) => {
    const z = outer(dir),
      p = b.skin(z, i, s);
    const y0 = dir === 1 ? (cab ? 0.746 : 0.809) : cab ? 0.963 : 0.943;
    const y = i === 0 ? y0 : i < 6 ? mix(y0, dir > 0 ? (cab ? 0.727 : 0.701) : 0.82, i / 5) : p[1];
    // A radiused corner, a thin bumper shelf and the tucked-in apron.
    const bow =
      (dir > 0 ? [0.128, 0.097, 0.071, 0.055, 0.05, 0.049] : [0.115, 0.089, 0.076, 0.071, 0.07, 0.069])[i] ??
      (dir > 0
        ? [0.047, 0.039, 0.029, 0.018, 0.009, 0, 0.005, 0.012, 0.017, 0.026, 0.032, 0.047, 0.072, 0.091]
        : [0.068, 0.068, 0.068, 0.067, 0.063, 0.03, 0.008, 0, 0.007, 0.026, 0.037, 0.047, 0.058, 0.093])[i - 6];
    const wrap = 1 - Math.sqrt(Math.max(0, 1 - t ** 6));
    const relief = dir < 0 && i < 13 ? 0.021 * (1 - ease((t - 0.36) / 0.32)) * wave(y - (cab ? 0.65 : 0.68), 0.094) : 0;
    const intake = dir > 0 ? 0.043 * (1 - ease((t - 0.61) / 0.33)) * ease((0.61 - y) / 0.12) : 0;
    const out = d.half - (dir > 0 ? 0.009 : cab ? 0 : 0.02) - bow - 0.054 * t * t - relief - intake;
    return [p[0] * t, mix(y, p[1], t * t * (0.42 + 0.58 * t * t)), dir * (mix(out, Math.abs(z), wrap) + offset)];
  };
  return { outer, cap };
}
const lip = [...cross, ...fillet.slice(1).map((t) => 1 + t), 2.5, 3];
const toBumper = (u) => (u <= 1 ? u * 0.936 : 0.936 + (0.064 * (u - 1)) / 2);
const wrap = lip.map(toBumper);
function ends(m, d, b, face, edge, dir, s) {
  const { pen, patch, steps, bar } = m;
  const start = dir > 0 ? d.cowl : d.tail,
    z = face.outer(dir);
  const lid = (t, u) => {
    const a = edge(start, u),
      v = u / 3,
      outer = b.skin(mix(start, z, t), 0, s);
    const p = pt(a, face.cap(dir, s, toBumper(u), 0), t);
    const u2 = v * v;
    p[0] += u2 * (outer[0] - mix(edge(start, 3)[0], b.skin(z, 0, s)[0], t));
    p[1] += u2 * (outer[1] - mix(b.belt(start), b.belt(z), t));
    if (dir > 0) p[1] += (0.024 + 0.01 * wave(u - 0.78, 0.122)) * t * (1 - t);
    else p[1] += (d === regent ? 0.047 : 0) * t * (1 - t);
    return p;
  };
  pen.bucket = 'paint';
  patch(steps(dir > 0 ? 9 : 5), lip, lid, d.paint, s !== dir);
  patch(wrap, b.levels, (t, i) => face.cap(dir, s, t, i), d.paint, s === dir);
  pen.bucket = 'details';
  const seam = (t, u) => {
    const p = lid(t, u);
    p[1] += 0.002;
    return p;
  };
  patch([0, dir > 0 ? 0.017 : 0.043], lip, seam, ink);
  if (dir === 1) {
    patch(steps(9), [0.966, 0.973], seam, ink);
    bar([s * 0.558, b.belt(start) + 0.016, start + 0.03], [s * 0.071, b.belt(start) + 0.044, start + 0.02], 0.007, ink, 5);
  }
  // Flat lower returns hide the wheel wells and engine compartment.
  boxEnd(m, d, b, dir, s);
}
function boxEnd({ patch }, d, b, dir, s) {
  const z = beltEnd(d, dir);
  const end = d.ends[dir > 0 ? 1 : 0];
  patch([0, 0.5, 1], [0, 1], (t, v) => [s * t * (b.width(end) - 0.05), 0.146, dir * mix(z, d.half - 0.145, v)], rubber);
}
const beltEnd = (d, dir) => Math.abs(d.axles[dir > 0 ? 0 : 1]) + d.wheelLip;

function distant({ pen, patch, steps, box }, d, b, face, privateCar) {
  pen.bucket = 'far';
  pen.joint = d === regent ? 1 : 0;
  const tint = pen.joint;
  for (const s of sides) {
    pen.joint = tint;
    patch(steps(9, ...d.ends), [0, 4, 19], (z, i) => b.skin(z, i, s), d.paint, s < 0);
    pen.joint = 1;
    patch([d.tail, d.roofStart, -0.48, d.roofEnd, d.cowl], [0, 1], (z, v) => b.window(z, v, s), glass, s > 0);
    for (const [a, c, color] of [
      [d.tail, d.roofStart, glass],
      [d.roofStart, d.roofEnd, d === pico ? ink : d.paint],
      [d.roofEnd, d.cowl, glass],
    ]) {
      patch([a, (a + c) / 2, c], [0, 1, 2], (z, u) => (u === 2 ? b.window(z, 1, s) : b.roof(z, u, s)), color, s < 0);
    }
    for (const dir of sides) {
      const z = dir > 0 ? d.cowl : d.tail;
      pen.joint = tint;
      patch(
        [0, 1],
        [0, 0.72, 1],
        (t, u) => pt(u === 1 ? b.window(z, 0, s) : b.roof(z, u, s), face.cap(dir, s, u, 0), t),
        d.paint,
        s !== dir
      );
      patch([0, 0.82, 1], [0, 8, 19], (t, i) => face.cap(dir, s, t, i), d.paint, s === dir);
      pen.joint = 1;
      patch([0.497, 0.715, 0.867], dir > 0 ? [5, 9] : [3, 7], (t, i) => face.cap(dir, s, t, i, 0.079), dir > 0 ? d.light : d.red);
      patch([0, 0.62], dir > 0 ? [10, 16] : [15, 19], (t, i) => face.cap(dir, s, t, i, 0.075), ink);
    }
    for (const z of d.axles) {
      const at = (x, r, t) => [s * x, d.R * (1 + r * Math.cos(t)), z + d.R * r * Math.sin(t)];
      const arc = steps(11, 0, Math.PI * 2);
      patch([d.side - 0.17, d.side + 0.044], arc, (x, t) => at(x, 1, t), ink, s > 0);
      for (const [a, c, color] of [
        [0, 0.61, steel],
        [0.61, 1, ink],
      ])
        patch([a, c], arc, (r, t) => at(d.side + 0.044, r, t), color, s < 0);
    }
  }
  if (d === regent && !privateCar) box(0, 1.402, -0.295, 0.469, 0.092, 0.193, 0xffedbd);
}
export function buildCityCar(kind, privateCar = false) {
  const d = kind === 'taxi' ? regent : pico,
    m = createCarMesh(),
    loft = tooling(m);
  const b = bodyLines(d),
    face = cityEnds(d, b);
  for (const s of sides) {
    sidesAndDoors(m, loft, d, b, s, privateCar);
    const edge = canopy(m, loft, d, b, s);
    for (const dir of sides) ends(m, d, b, face, edge, dir, s);
  }
  const lamps = cityLamps(m, d, face);
  if (d === regent && !privateCar) taxiSign(m);
  const cabin = cityCabin(m, d);
  streetWheel(m, d.R, 0.104, kind);
  distant(m, d, b, face, privateCar);
  if (privateCar) {
    // Paint and far shell were authored in taxi yellow.
    for (const key of ['paint','far']) {
      m.pen.bucket=key;
      const {c,j}=m.stream();
      for(let i=0;i<j.length;i++) if(key==='paint'||!j[i]) c.fill(1,i*3,i*3+3);
    }
  }
  return finishCoach(m, {
    type: d.type,
    label: d.name,
    model: d.name,
    axles: d.axles,
    track: d.track,
    radius: d.R,
    size: [d.L, d.W, d.H],
    lamps,
    cabin,
    fixed: d === regent && !privateCar,
    beamLength: Math.max(7, d.L * 1.8),
  });
}
