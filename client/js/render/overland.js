// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared ladder-frame tooling. Metres, +Z to nose. The curved sheet metal,
// door shut lines, apertures and wheel cutouts use the same station functions.
import { RIDGEBACK, MONARCH, TRAIL_CHASSIS, GRAND_CHASSIS } from '../../../shared/vehicle-specs.js';
import { createCarMesh } from './car-mesh.js';
import { mix, finishCoach } from './coachwork.js';
import { front, rear, rollingStock, distant } from './overland-trim.js';
import { interior } from './overland-cabin.js';
const white = 0xffffff,
  dark = 0x151a1e,
  edge = 0x252b2e,
  coal = 0x090c0e,
  rubber = 0x16191b,
  silver = 0xb5c1c9,
  steel = 0x657079,
  glass = 0x344555;
const sides = [-1, 1];
function fittings(mesh) {
  const { pen, panel, patch, steps } = mesh;
  // A low-poly return and softened lip around rounded rectangles, XY normal +Z
  // or XZ normal +Y. Keep the centre face planar so its highlights stay clean.

  function pad(x, y, z, w, h, d, r, c, plane = 'z', bevel = 0.006) {
    const b = Math.min(r * 0.64, d * 0.44, bevel),
      u = w / 2 - r,
      v = h / 2 - r;
    const n = r < 0.05 ? 3 : 4;
    const points = steps(n * 4 - 1, 0, n * 4 - 1).map((i) => {
      const j = Math.floor(i / n),
        t = (Math.PI / 2) * (j + (i % n) / (n - 1));
      return [(j === 0 || j === 3 ? 1 : -1) * u, j < 2 ? v : -v, Math.cos(t), Math.sin(t)];
    });
    const at = ([rad, depth], [xx, yy, cs, sn]) => {
      const a = xx + rad * cs,
        e = yy + rad * sn;
      return plane === 'z' ? [x + a, y + e, z + depth] : plane === 'y' ? [x + a, y + depth, z - e] : [x + depth, y + e, z - a];
    };
    const seq = [...points, points[0]];
    patch(
      [
        [r - b, -d / 2],
        [r, b - d / 2],
        [r, d / 2 - b],
        [r - b, d / 2],
      ],
      seq,
      at,
      c,
      true
    );
    for (const side of sides) {
      const a = [r - b, (side * d) / 2];
      patch([0, 1], steps(n * 2 - 1, 0, n * 2 - 1), (k, i) => at(a, points[k ? 4 * n - 1 - i : i]), c, side > 0);
    }
  }
  return { ...mesh, pad, paint: () => (pen.bucket = 'paint'), trim: () => (pen.bucket = 'details') };
}
function frame(m, o) {
  const { pen, pad, paint, trim, box, bar, panel, steps, patch } = m;
  const { trail, w, hoodWidth: hw, end, eave, belt, roof, face, foot, screen, top } = o;
  trim();
  // Recessed ladder rails and sump; the wheel wells remain open to the tyres.
  for (const side of sides) {
    box(side * 0.518, foot + 0.08, 0.046, 0.104, 0.158, 4.26, coal);
    for (const z of o.axles) bar([0, foot + 0.105, z], [side * 0.74, foot + 0.105, z], 0.054, edge, 7);
  }
  box(0, foot + 0.082, 0.025, 1.202, 0.126, 4.15, dark);
  for (const z of o.axles) box(0, foot + 0.115, z, 0.3, 0.22, 0.24, edge);
  // Hardtop: a rolled edge, separate gasket and a subtly crowned roof skin.
  const capZ = (end + screen) / 2;
  pad(0, eave - 0.01, capZ, 2 * top + 0.018, screen - end + 0.038, 0.044, 0.09, coal, 'y');
  if (!trail) paint();
  pad(0, eave + 0.036, capZ, 2 * top + 0.046, screen - end + 0.075, 0.091, 0.1, trail ? edge : white, 'y', 0.022);
  const a = steps(8, -1, 1);
  patch(
    a,
    a,
    (t, u) => [
      u * (top - 0.055),
      eave + 0.082 + 0.021 * (1 - u * u) * (1 - t * t),
      mix(end + 0.069, screen - 0.052, (t + 1) / 2),
    ],
    trail ? edge : white
  );
  trim();
  box(0, eave - 0.044, capZ, 1.47, 0.044, screen - end - 0.084, trail ? 0x333536 : 0x958475);
  if (trail) {
    for (const z of [screen - 0.73, screen - 1.53]) box(0, eave + 0.098, z, 1.49, 0.012, 0.016, dark);
    for (const s of sides) for (const x of [0.34, 0.58]) box(s * x, eave + 0.104, capZ - 0.52, 0.028, 0.021, 1.47, dark);
  } else {
    pad(0, eave + 0.105, 0.048, 1.185, 1.213, 0.017, 0.11, coal, 'y');
    pad(0, eave + 0.114, 0.048, 1.128, 1.148, 0.009, 0.086, 0x213040, 'y');
    for (const s of sides) box(s * 0.772, eave + 0.048, capZ, 0.024, 0.02, screen - end - 0.025, steel);
  }
  // Glazing sampled on ruled stations. A slight compound crown avoids both
  // perfectly flat reflections and sharp changes at the cowling.
  for (const d of sides) {
    const back = d < 0;
    function point(t, u, offset = 0) {
      const width = mix(w, top, t),
        midz = back ? mix(end - 0.016, end + 0.018, t) : mix(o.hinge + 0.05, screen, t);
      return [width * u, mix(belt - 0.008, eave, t), midz + d * (offset + (1 - u * u) * (0.024 + 0.007 * t * (1 - t)))];
    }
    const t0 = back ? 0.087 : 0.055,
      t1 = 0.918,
      u0 = back ? 0.902 : 0.917;
    const band = (ta, tb, l, r, c, off = 0) => patch([ta, tb], steps(8, l, r), (t, u) => point(t, u, off), c, r > l !== back);
    pen.bucket = 'glass';
    patch(steps(5, t0, t1), steps(12, -u0, u0), (t, u) => point(t, u), back ? 0x192630 : glass, !back);
    trim();
    band(0, t0, -1, 1, dark);
    band(t1, 1, -1, 1, dark);
    for (const s of sides) {
      band(t0, t1, s * u0, s * (u0 + 0.025), dark);
      if (!back || !trail) paint();
      band(t0, t1, s * (u0 + 0.025), s, trail && back ? edge : white);
      bar(point(0, s * 0.981, -0.015), point(1, s * 0.985, -0.015), 0.036, trail && back ? edge : white, 7);
      trim();
      bar(point(0, s * 0.951, -0.043), point(1, s * 0.954, -0.043), 0.034, dark, 7);
    }
    if (back) {
      bar(point(0.096, 0.1, 0.036), point(0.147, -0.42, 0.037), 0.013, coal, 6);
      bar(point(0.128, -0.18, 0.04), point(0.155, -0.757, 0.04), 0.009, coal, 5);
    } else
      for (const s of sides) {
        bar(point(0.014, s * 0.29, 0.026), point(0.12, s * 0.098, 0.03), 0.008, coal, 6);
        bar(point(0.102, s * 0.408, 0.033), point(0.13, -s * 0.072, 0.033), 0.009, dark, 6);
      }
  }
  // Hood width & profile are independent of the fenders. The highest point
  // is at the cowl, rather than a valley before the windscreen.
  paint();
  const profile = steps(9, 0, 1),
    cross = [
      -1, -0.997, -0.982, -0.954, -0.86, -0.715, -0.59, -0.48, -0.28, 0, 0.28, 0.48, 0.59, 0.715, 0.86, 0.954, 0.982, 0.997, 1,
    ];
  function bonnet(t, u) {
    const f = Math.abs(u),
      a = mix(w, hw, Math.min(1, t * 4));
    const z = mix(o.hinge + 0.027 + 0.033 * (1 - u * u), face + 0.006 - 0.014 * f ** 4, t);
    const h = belt + 0.014 - (trail ? 0.081 : 0.052) * t - (trail ? 0.023 : 0.013) * t ** 4;
    return [u * a, h - 0.019 * u * u - 0.047 * f ** 42 + 0.008 * Math.exp(-((f - 0.707) ** 2) / 0.0025), z];
  }
  patch(profile, cross, bonnet, white);
  patch(
    [0, 1],
    cross,
    (t, u) => {
      const [x, y, z] = bonnet(1, u);
      return [x, y - 0.068 * t, z - 0.008 * t];
    },
    white
  );
  for (const s of sides) {
    patch(
      profile,
      [0, 1],
      (t, k) => {
        const [x, y, z] = bonnet(t, s);
        return [x, mix(y, trail ? 0.855 : 1.003, k), z];
      },
      white,
      s < 0
    );
    trim();
    bar(bonnet(0.107, s * 0.13), bonnet(0.107, s * 0.552), 0.01, coal, 5);
    for (let j = 0; j < (trail ? 7 : 4); j++) {
      const p = bonnet(0.259 + j * 0.028, s * 0.52);
      box(p[0], p[1] + 0.004, p[2], trail ? 0.17 : 0.122, 0.009, 0.014, dark, 0.064);
    }
    if (trail) {
      box(s * (hw + 0.009), 1.017, face - 0.162, 0.032, 0.121, 0.039, dark, -0.13);
      box(s * (hw + 0.027), 1.018, face - 0.16, 0.007, 0.046, 0.029, steel);
    }
    paint();
  }
  trim();
}
function sidePanels(m, o, s) {
  const { pen, box, patch, bar, panel, trim, paint, steps } = m;
  const {
    trail,
    w,
    top,
    hinge,
    split,
    door,
    belt,
    foot,
    eave,
    face,
    end,
    radius: R,
    axles: [fz, rz],
  } = o;
  const arch = R + 0.056,
    shoulder = R + arch;
  const zRear = (y) => rz + Math.max(door - rz, span(y));
  const span = (y) => Math.sqrt(Math.max(0, arch * arch - Math.max(0, y - R) ** 2));
  const width = (y) =>
    w +
    0.012 * Math.sin((y - foot) * 3.4) -
    0.016 * Math.exp(-((y - foot) ** 2) / 0.004) -
    0.011 * Math.exp(-((y - belt) ** 2) / 0.002);
  const arcY = steps(10, 0, Math.PI / 2).map((a) => R + arch * Math.sin(a));
  const levels = [foot, foot + 0.033, ...arcY, shoulder + 0.018, belt - 0.091, belt - 0.041, belt - 0.012, belt].sort(
    (a, b) => a - b
  );
  const field = (ys, left, right, x, c = white) =>
    patch(ys, [0, 1], (y, t) => [s * x(y), y, mix(left(y), right(y), t)], c, s < 0);
  const fixed = (x) => () => x;
  const A = trail ? 1.076 : hinge;
  paint();
  field(
    levels.filter((y) => y <= shoulder),
    fixed(end),
    (y) => rz - span(y),
    width
  );
  field(
    levels.filter((y) => y >= shoulder),
    fixed(end),
    fixed(door - 0.004),
    width
  );
  const infill = levels.filter((y) => y <= shoulder && rz + span(y) < door - 0.004);
  if (infill.length >= 2) field(infill, (y) => rz + span(y), fixed(door - 0.004), width);
  const reach = (y) => (trail ? mix(w, o.hoodWidth, Math.min(1, Math.max(0, (y - shoulder) * 6))) : width(y));
  // Cowl and front wings: a narrow floating nose on the trail model,
  // full height, integrated front wings on the grand-tourer.
  field(
    levels.filter((y) => y <= shoulder),
    fixed(hinge + 0.004),
    (y) => fz - span(y),
    width
  );
  field(
    levels.filter((y) => y <= shoulder),
    (y) => fz + span(y),
    fixed(face),
    trail ? fixed(o.hoodWidth) : width
  );
  if (!trail)
    field(
      levels.filter((y) => y >= shoulder && y < belt - 0.039),
      fixed(A + 0.004),
      fixed(face),
      reach
    );
  else
    field(
      levels.filter((y) => y >= shoulder),
      fixed(hinge + 0.004),
      fixed(A),
      width
    );
  if (trail)
    field(
      levels.filter((y) => y >= shoulder && y <= belt - 0.09),
      fixed(A),
      fixed(face),
      fixed(o.hoodWidth)
    );
  // Sculpt the short transition between the narrow aluminium bonnet and cab.
  if (trail) {
    const sweep = (t, k) => [
      s * mix(width(1.075), o.hoodWidth + 0.002, t),
      mix(0.877 + 0.099 * t, 1.212 - 0.074 * t, k),
      mix(1.069, 1.243, t),
    ];
    patch(steps(4), [0, 1], sweep, white, s > 0);
    trim();
    for (let j = 0; j < 3; j++) box(s * 0.677, 1.087 - 0.024 * j, 1.382, 0.014, 0.013, 0.174, coal);
  }
  // Four separate leaves. Rear corner follows the wheel on the closing edge.
  for (const row of [0, 1]) {
    pen.joint = 1 + (s < 0 ? 1 : 0) + 2 * row;
    const from = row ? zRear : fixed(split + 0.004),
      to = fixed((row ? split : hinge) - 0.004);
    paint();
    field(levels, from, to, width);
    trim();
    for (const line of [from, to]) patch(levels, [0, 1], (y, t) => [s * mix(width(y), 0.772, t), y, line(y)], dark);
    field(row ? levels.filter((y, i) => !(i % 2) || y === belt) : [foot, belt], from, to, fixed(0.772), edge);
    patch([0, 1], [0, 1], (t, u) => [s * mix(width(belt), 0.772, u), belt, mix(from(belt), to(belt), t)], dark);
    const z = from(belt) + 0.185;
    box(s * (w + 0.008), belt - 0.115, z, 0.029, 0.057, 0.19, trail ? dark : coal);
    box(s * (w + 0.03), belt - 0.104, z, 0.029, 0.032, 0.161, trail ? edge : silver);
    box(s * (w + 0.046), belt - 0.106, z + 0.058, 0.008, 0.021, 0.022, steel);
    for (const y of [foot + 0.214, belt - 0.168]) {
      const a = to(y);
      if (trail) {
        box(s * (width(y) + 0.014), y, a - 0.029, 0.037, 0.063, 0.125, edge);
        box(s * (w + 0.03), y, a - 0.017, 0.031, 0.091, 0.029, steel);
      } else box(s * (w + 0.012), y, a - 0.013, 0.022, 0.078, 0.042, dark);
    }
    if (!trail) {
      const start = from(0.889) + 0.017,
        stop = to(0.889) - 0.012;
      box(s * (w + 0.016), 0.889, (start + stop) / 2, 0.026, 0.064, stop - start, coal);
      box(s * (w + 0.031), 0.892, (start + stop) / 2, 0.005, 0.012, stop - start - 0.012, silver);
    } else box(s * (w + 0.016), foot + 0.084, (from(0.48) + to(0.48)) / 2, 0.024, 0.054, to(0.48) - from(0.48), edge);
    // Interior card, pull and padded elbow rest, articulated with each door.
    const center = row ? -0.56 : 0.373;
    box(s * 0.765, belt - 0.113, center, 0.029, 0.177, 0.68, trail ? 0x323840 : 0x714738);
    box(s * 0.743, belt - 0.235, center, 0.069, 0.055, 0.52, trail ? edge : 0x36282a);
    box(s * 0.744, belt - 0.105, center + 0.174, 0.033, 0.039, 0.129, silver);
    if (!row) {
      bar([s * w, belt - 0.06, hinge - 0.17], [s * 0.974, belt + 0.067, hinge - 0.195], 0.026, dark, 7);
      m.pad(s * 0.962, belt + 0.083, hinge - 0.218, 0.129, 0.146, 0.099, 0.027, edge);
      m.pad(s * 0.962, belt + 0.085, hinge - 0.271, 0.112, 0.116, 0.011, 0.022, 0x8195a0);
      box(s * 0.967, belt + 0.08, hinge - 0.165, 0.113, 0.014, 0.01, trail ? 0xe08d38 : silver);
    }
    pen.joint = 0;
  }
  trim();
  // Recessed dark jambs only; no stationary shell across an open door.
  for (const z of [split, hinge]) box(s * (w - 0.043), (foot + belt) / 2, z, 0.082, belt - foot, 0.029, dark);
  box(s * 0.81, foot + 0.018, -0.029, 0.132, 0.06, 1.855, dark);
  // Side glazing rises in a single plane between the roof and the belt.
  const pane = (z, t, d = 0) => [s * (mix(w - 0.01, top, t) + 0.005 * t * (1 - t) + d), mix(belt, eave, t), z];
  const sections = [
    [(y) => mix(hinge, o.screen - 0.012, y), () => split, 0],
    [() => split, () => door, 1],
    [() => door, (y) => mix(end, end + 0.022, y), 2],
  ];
  for (const [right, left, row] of sections) {
    pen.joint = row === 2 ? 0 : 1 + (s < 0 ? 1 : 0) + 2 * row;
    const fixedRear = row === 2 && trail;
    const strip = (t1, t2, a, b, c, d) => patch([t1, t2], [0, 1], (t, u) => pane(mix(a(t), b(t), u), t, d), c, s < 0);
    const from = (t) => left(t) + (row === 2 ? 0.084 : 0.049),
      to = (t) => right(t) - (row === 0 ? 0.068 : 0.041);
    const bot = row === 2 ? 0.094 : 0.038,
      high = 0.905;
    if (fixedRear) trim();
    else paint();
    const c = fixedRear ? edge : white;
    strip(0, bot, left, right, c, 0);
    strip(high, 1, left, right, c, 0);
    strip(bot, high, left, from, c, 0);
    strip(bot, high, to, right, c, 0);
    trim();
    strip(bot, bot + 0.026, from, to, coal, 0);
    strip(high - 0.03, high, from, to, coal, 0);
    for (const [fn, k] of [
      [from, 1],
      [to, -1],
    ])
      strip(bot, high, fn, (t) => fn(t) + k * 0.014, coal, 0.001);
    strip(-0.009, 0.019, left, right, dark, 0.005);
    if (row < 2) bar(pane(left(0), 0, 0.001), pane(left(1), 1, 0.001), 0.007, coal, 5);
    pen.bucket = 'glass';
    patch(
      steps(3, bot + 0.025, high - 0.029),
      steps(5, 0, 1),
      (t, u) => pane(mix(from(t) + 0.013, to(t) - 0.013, u), t, -0.003),
      row === 2 ? 0x1b2a36 : glass,
      s < 0
    );
  }
  pen.joint = 0;
  trim();
  for (const z of [split, door]) bar(pane(z, 0, -0.034), pane(z, 1, -0.034), 0.037, dark, 6);
  // Overlapping flared eyebrows cover the tire envelope at steering lock.
  for (const z of o.axles) {
    const f = z > 0,
      rad = arch + 0.009,
      outer = trail ? 1.021 : 1.018;
    const pts = steps(trail ? 16 : 20, Math.PI + 0.19, -0.19);
    const at = ([x, d], t) => {
      const c = Math.cos(t),
        sn = Math.sin(t);
      const r = rad + d,
        flat = trail ? 0.88 : 0.97;
      return [s * x, R + r * (sn > 0 ? Math.pow(sn, flat) : sn), z + r * Math.sign(c) * Math.abs(c) ** flat];
    };
    const inner = trail && f ? 0.632 : w - 0.038;
    if (!trail) paint();
    patch(
      [
        [inner, 0.054],
        [outer - 0.041, 0.067],
        [outer - 0.012, 0.064],
        [outer, 0.048],
        [outer, 0.009],
        [outer - 0.012, 0],
      ],
      pts,
      at,
      trail ? edge : white,
      s > 0
    );
    trim();
    patch(
      [
        [outer - 0.012, 0],
        [outer - 0.021, -0.012],
        [0.689, -0.018],
      ],
      pts,
      at,
      dark
    );
    patch(
      [
        [0.684, -0.009],
        [0.651, -0.009],
      ],
      pts,
      at,
      coal
    );
    if (trail && f) {
      box(s * 0.864, R + rad + 0.023, fz + 0.327, 0.29, 0.058, 0.424, edge);
      box(s * 0.864, R + rad + 0.015, fz + 0.55, 0.268, 0.045, 0.024, 0xe3802a);
      box(s * 0.824, R + rad + 0.019, fz + 0.565, 0.182, 0.027, 0.009, 0xc8d4d5);
    }
    if (!trail && f) {
      box(s * 0.805, belt - 0.056, face - 0.167, 0.131, 0.05, 0.17, coal);
      box(s * 0.805, belt - 0.021, face - 0.167, 0.112, 0.032, 0.141, 0xe3ae56);
    }
  }
  const bridge = (fz + rz) / 2;
  if (trail) {
    for (const x of [0.887, 0.968]) bar([s * x, foot + 0.028, -0.865], [s * x, foot + 0.028, 0.99], 0.038, dark, 8);
    for (const z of [-0.71, -0.19, 0.38, 0.84]) box(s * 0.897, foot + 0.019, z, 0.157, 0.043, 0.095, steel);
  } else {
    box(s * 0.902, foot + 0.012, bridge, 0.193, 0.08, 1.895, dark);
    box(s * 0.932, foot + 0.033, bridge, 0.166, 0.056, 1.875, silver);
    for (const dx of [0, 0.04, 0.08]) box(s * (0.91 + dx), foot + 0.063, bridge, 0.017, 0.009, 1.849, edge);
    for (const z of [-0.725, -0.561]) {
      m.cylinder(0.064, 0.19, 12, steel, s * 0.887, foot - 0.012, z, m.alongX);
      m.cylinder(0.047, 0.014, 12, coal, s * 0.979, foot - 0.012, z, m.alongX);
    }
    for (const z of [-1.831, 1.49]) {
      const len = z < 0 ? 0.484 : 1.005;
      box(s * (w + 0.018), 0.889, z, 0.02, 0.06, len, coal);
      box(s * (w + 0.03), 0.89, z, 0.007, 0.014, len - 0.017, silver);
    }
  }
}
export function buildOverland(kind) {
  const trail = kind === 'ridgeback',
    spec = trail ? RIDGEBACK : MONARCH,
    chassis = trail ? TRAIL_CHASSIS : GRAND_CHASSIS;
  const o = {
    ...chassis,
    spec,
    trail,
    name: trail ? 'Ridgeback' : 'Monarch',
    w: trail ? 0.846 : 0.885,
    top: trail ? 0.773 : 0.804,
    hoodWidth: trail ? 0.665 : 0.88,
    face: trail ? 2.167 : 2.257,
    end: trail ? -2.034 : -2.101,
    eave: trail ? 1.826 : 1.851,
    belt: trail ? 1.224 : 1.252,
    foot: trail ? 0.367 : 0.331,
    hinge: trail ? 0.913 : 0.933,
    split: trail ? -0.123 : -0.148,
    door: trail ? -1.128 : -1.124,
    screen: trail ? 0.68 : 0.762,
  };
  const m = fittings(createCarMesh());
  frame(m, o);
  for (const s of sides) sidePanels(m, o, s);
  const lamps = { front: front(m, o), rear: rear(m, o) };
  const cabin = interior(m, o);
  rollingStock(m, o);
  distant(m, o);
  return finishCoach(m, {
    type: 'suv',
    label: o.name,
    model: o.name,
    axles: o.axles,
    track: o.track,
    radius: o.radius,
    size: [spec.W, spec.H, spec.L],
    lamps,
    cabin,
  });
}
