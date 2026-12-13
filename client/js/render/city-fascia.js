// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Light signatures follow the radiused bumper, including at the corners.
// Only lens faces get the exact white/red colours tagged by vehicle-effects.
import { mix, pt } from './coachwork.js';
import { paintText } from './street-trim.js';
const black = 0x101319,
  ink = 0x080a0e,
  grille = 0x252c33,
  steel = 0x939fa9,
  chrome = 0xd9dad2,
  amber = 0xed861a;
const sides = [-1, 1],
  tau = Math.PI * 2;
const soft = (x, n) => Math.sign(x) * Math.abs(x) ** n;

export function taxiDoor(m, s, skin, station, aft) {
  const { patch, steps } = m;
  // Checked enamel wraps each moving door, ending at its actual seams.
  const p = (t, v, dx = 0.005) => {
    const a = skin(station(t, 7), 7, s),
      b = skin(station(t, 9), 9, s);
    const q = pt(a, b, v);
    q[0] += s * dx;
    return q;
  };
  for (let i = 0; i < 14; i++) {
    const a = i / 14,
      b = (i + 1) / 14,
      h = i % 2;
    patch([a, b], [0.036 + h * 0.394, 0.43 + h * 0.394], p, black);
  }
  if (aft) return;
  // Door medallion, lettering and inset interrupted by neither door seam.
  const badge = (x, y, offset) => {
    const a = skin(0.277 - s * x, 10, s);
    return [a[0] + s * offset, 0.499 + y, a[2]];
  };
  patch([0, 1], steps(22, 0, tau), (r, t) => badge(r * 0.147 * Math.cos(t), r * 0.098 * Math.sin(t), 0.006), black);
  patch([0.86, 0.914], steps(22, 0, tau), (r, t) => badge(r * 0.147 * Math.cos(t), r * 0.098 * Math.sin(t), 0.008), 0xffc83a);
  paintText(m, 'TAXI', (x, y) => badge(x, y, 0.011), 0.068, 0xffce48, 0.071);
}
export function taxiSign(m) {
  const { pen, box, patch } = m;
  pen.bucket = 'details';
  box(0, 1.367, -0.302, 0.496, 0.027, 0.218, black);
  patch(
    [
      [1.372, 0.237, 0.099],
      [1.439, 0.206, 0.049],
      [1.452, 0.186, 0.034],
    ],
    [-1, 1],
    ([y, x, z], s) => [x * s, y, -0.302 + z],
    0xffe597
  );
  for (const s of sides) {
    patch(
      [
        [1.372, 0.237, 0.099],
        [1.439, 0.206, 0.049],
        [1.452, 0.186, 0.034],
      ],
      [-1, 1],
      ([y, x, z], v) => [s * x, y, -0.302 + z * v],
      black
    );
    box(s * 0.16, 1.417, -0.302, 0.084, 0.057, 0.102, 0xffc132);
  }
  box(0, 1.45, -0.302, 0.373, 0.006, 0.069, black);
  for (const dir of sides) {
    const sign = (x, y, offset = 0) => [x * dir, 1.412 + y, -0.302 + dir * (0.073 - 0.703 * y + offset)];
    patch([-0.122, 0.122], [-0.032, 0.032], (x, y) => sign(x, y, 0.004), black);
    pen.joint = 14;
    paintText(m, 'TAXI', (x, y) => sign(x, y, 0.007), 0.047, 0xffefc1, 0.086, 0.84);
    pen.joint = 0;
  }
  patch(
    [
      [1.372, 0.237, 0.099],
      [1.439, 0.206, 0.049],
      [1.452, 0.186, 0.034],
    ],
    [-1, 1],
    ([y, x, z], s) => [x * s, y, -0.302 - z],
    0xffe597
  );
}

// Invert the section height rather than stretching a light across several
// unequally spaced rows of the bumper. Lift trim only a few mm off its skin.
function fascia(m, d, face, dir, s) {
  const { patch, steps } = m;
  const columns = new Map();
  const p = (x, y, pad = 0) => {
    let col = columns.get(x);
    if (!col) {
      const t = x / (d.side - 0.026);
      col = Array.from({ length: 20 }, (_, i) => face.cap(dir, s, t, i));
      columns.set(x, col);
    }
    let j = 0;
    while (j < 18 && col[j + 1][1] > y) j++;
    const a = col[j],
      b = col[j + 1];
    const t = (a[1] - y) / (a[1] - b[1]);
    return [mix(a[0], b[0], t), y, mix(a[2], b[2], t) + dir * pad];
  };
  function strip(a, b, top, bottom, c, pad, n = 10) {
    const stepsY = Math.ceil(Math.max(...[0, 0.5, 1].map((u) => Math.abs(top(u) - bottom(u)))) / 0.075);
    patch(steps(n), steps(Math.max(stepsY, 1)), (u, v) => p(mix(a, b, u), mix(top(u), bottom(u), v), pad), c);
  }
  function outline(cx, cy, rx, ry, n, levels, color, count = 24) {
    patch(
      levels,
      steps(count, 0, tau),
      ([r, pad], t) => p(cx + rx * r * soft(Math.cos(t), n), cy + ry * r * soft(Math.sin(t), n), pad),
      color
    );
  }
  return { p, strip, outline };
}
function picoNose(m, { p, strip, outline }, d) {
  // Twin circular LED halos with a graphite bowl and silver bezel.
  const pod = (rows, color) => outline(0.559, 0.638, 0.145, 0.13, 0.842, rows, color, 26);
  pod(
    [
      [0, 0.012],
      [0.76, 0.022],
      [0.96, 0.018],
      [1, 0.003],
    ],
    black
  );
  pod(
    [
      [0.914, 0.021],
      [0.961, 0.02],
    ],
    steel
  );
  pod(
    [
      [0.735, 0.024],
      [0.846, 0.026],
    ],
    d.light
  );
  pod(
    [
      [0.318, 0.025],
      [0.468, 0.026],
    ],
    grille
  );
  pod(
    [
      [0, 0.031],
      [0.293, 0.028],
    ],
    0x4a596b
  );
  strip(
    0.488,
    0.636,
    () => 0.653,
    () => 0.627,
    d.light,
    0.035,
    4
  );
  strip(
    0,
    0.38,
    (u) => 0.689 - 0.023 * u ** 4,
    (u) => 0.64 + 0.009 * u ** 3,
    ink,
    0.008
  );
  strip(
    0,
    0.356,
    (u) => 0.669 - 0.008 * u ** 4,
    (u) => 0.658 - 0.006 * u ** 4,
    steel,
    0.012
  );
  strip(
    0,
    0.495,
    (u) => 0.437 - 0.075 * u ** 5,
    (u) => 0.237 + 0.051 * u ** 6,
    ink,
    0.011
  );
  for (let j = 0; j < 4; j++)
    strip(
      0,
      0.429 - j * 0.009,
      (u) => 0.271 + j * 0.039 + 0.014 * u * u,
      (u) => 0.26 + j * 0.039 + 0.014 * u * u,
      grille,
      0.02,
      7
    );
  strip(
    0.527,
    0.728,
    (u) => 0.413 - 0.031 * u,
    (u) => 0.222 + 0.041 * u,
    black,
    0.015
  );
  strip(
    0.601,
    0.658,
    (u) => 0.383 - 0.008 * u,
    (u) => 0.253 + 0.007 * u,
    d.light,
    0.021,
    3
  );
  strip(
    0,
    0.729,
    (u) => 0.207 + 0.031 * u ** 7,
    (u) => 0.145 + 0.044 * u ** 6,
    rubberColor,
    0.012
  );
  return p(0.561, 0.643, 0.032);
}
const rubberColor = 0x1d222a;
function picoTail(m, { p, strip, outline }, d) {
  const lens = (rows, color) => outline(0.634, 0.712, 0.092, 0.177, 0.472, rows, color);
  lens(
    [
      [0, 0.012],
      [0.81, 0.019],
      [1, 0.009],
    ],
    black
  );
  lens(
    [
      [0.625, 0.017],
      [0.91, 0.026],
    ],
    0x5a1827
  );
  lens(
    [
      [0.623, 0.027],
      [0.817, 0.03],
    ],
    d.red
  );
  strip(
    0.598,
    0.674,
    () => 0.729,
    () => 0.699,
    chrome,
    0.034,
    3
  );
  strip(
    0.601,
    0.671,
    () => 0.682,
    () => 0.671,
    amber,
    0.034,
    3
  );
  strip(
    0,
    0.468,
    (u) => 0.572 - 0.036 * u ** 6,
    (u) => 0.568 - 0.036 * u ** 6,
    ink,
    0.014
  );
  strip(
    0.458,
    0.522,
    (u) => 0.539 + 0.377 * u,
    (u) => 0.529 + 0.377 * u,
    0x30333a,
    0.012,
    16
  );
  strip(
    0,
    0.297,
    (u) => 0.547 - 0.016 * u ** 4,
    (u) => 0.521 - 0.011 * u ** 3,
    ink,
    0.017
  );
  strip(
    0,
    0.739,
    (u) => 0.262 + 0.044 * u ** 5,
    (u) => 0.154 + 0.012 * u,
    rubberColor,
    0.014
  );
  strip(
    0.493,
    0.682,
    (u) => 0.262 + 0.027 * u,
    (u) => 0.243 + 0.025 * u,
    0xb22c35,
    0.024,
    5
  );
  return p(0.637, 0.77, 0.03);
}
function regentNose({ p, strip }, d) {
  strip(
    0,
    0.778,
    (u) => 0.695 + 0.01 * u ** 3,
    (u) => 0.615 - 0.086 * u ** 4,
    black,
    0.014,
    18
  );
  strip(
    0,
    0.771,
    (u) => 0.687 + 0.013 * u ** 3,
    (u) => 0.674 + 0.007 * u ** 3,
    chrome,
    0.019
  );
  strip(
    0.312,
    0.779,
    (u) => 0.678 + 0.021 * u,
    (u) => 0.588 - 0.055 * u ** 3,
    ink,
    0.022
  );
  strip(
    0.326,
    0.761,
    (u) => 0.679 + 0.029 * u * u,
    (u) => 0.656 + 0.025 * u * u,
    d.light,
    0.027
  );
  for (const a of [0.432, 0.544, 0.656])
    strip(
      a,
      a + 0.078,
      (u) => 0.637 + 0.008 * u,
      (u) => 0.596 + 0.008 * u,
      d.light,
      0.028,
      4
    );
  strip(
    0.735,
    0.771,
    (u) => 0.667 + 0.012 * u,
    (u) => 0.535 + 0.081 * u,
    d.light,
    0.023,
    4
  );
  strip(
    0,
    0.58,
    (u) => 0.523 - 0.106 * u ** 6,
    (u) => 0.21 + 0.036 * u ** 4,
    black,
    0.011,
    15
  );
  for (let j = 0; j < 6; j++) {
    const y = 0.241 + j * 0.045;
    strip(
      0,
      0.553 - j * 0.019,
      (u) => y + 0.015 - 0.016 * u ** 3,
      (u) => y - 0.016 * u ** 3,
      j % 2 ? grille : 0x4e535b,
      0.019,
      7
    );
  }
  strip(
    0.601,
    0.77,
    (u) => 0.432 + 0.011 * u,
    (u) => 0.233 + 0.08 * u,
    ink,
    0.012
  );
  strip(
    0.634,
    0.706,
    (u) => 0.406 - 0.011 * u,
    (u) => 0.283 - 0.009 * u,
    grille,
    0.017,
    3
  );
  strip(
    0,
    0.748,
    (u) => 0.184 + 0.054 * u ** 6,
    (u) => 0.16 + 0.06 * u ** 6,
    steel,
    0.029
  );
  return p(0.555, 0.637, 0.024);
}
function regentTail({ p, strip }, d) {
  strip(
    0,
    0.791,
    (u) => 0.893 - 0.01 * u,
    (u) => 0.805 - 0.127 * u ** 3,
    black,
    0.01,
    22
  );
  strip(
    0,
    0.772,
    (u) => 0.873 - 0.013 * u,
    (u) => 0.855 - 0.013 * u,
    d.red,
    0.016,
    18
  );
  strip(
    0.336,
    0.765,
    (u) => 0.832 - 0.057 * u ** 3,
    (u) => 0.812 - 0.07 * u ** 3,
    d.red,
    0.018
  );
  for (let j = 0; j < 5; j++) {
    const x = 0.493 + j * 0.049;
    strip(
      x,
      x + 0.029,
      (u) => 0.817 - 0.017 * u,
      (u) => 0.786 - 0.012 * j - 0.016 * u,
      d.red,
      0.019,
      2
    );
  }
  strip(
    0.337,
    0.468,
    () => 0.788,
    () => 0.77,
    chrome,
    0.014
  );
  strip(
    0,
    0.505,
    (u) => 0.545 + 0.095 * u ** 6,
    (u) => 0.54 + 0.094 * u ** 6,
    ink,
    0.019
  );
  strip(
    0.499,
    0.553,
    (u) => 0.644 + 0.113 * u,
    (u) => 0.626 + 0.113 * u,
    ink,
    0.01,
    7
  );
  strip(
    0,
    0.743,
    (u) => 0.269 + 0.074 * u ** 6,
    (u) => 0.147 + 0.036 * u ** 4,
    black,
    0.016
  );
  strip(
    0,
    0.735,
    (u) => 0.25 + 0.068 * u ** 5,
    (u) => 0.241 + 0.067 * u ** 5,
    steel,
    0.024
  );
  strip(
    0.483,
    0.697,
    (u) => 0.317 + 0.048 * u,
    (u) => 0.297 + 0.043 * u,
    0xbc3e39,
    0.016,
    6
  );
  return p(0.645, 0.852, 0.031);
}
export function cityLamps(m, d, face) {
  const { pen, box, patch, steps } = m,
    cab = d.type === 'taxi';
  const front = [],
    rear = [];
  pen.bucket = 'details';
  for (const s of sides) {
    const f = fascia(m, d, face, 1, s),
      r = fascia(m, d, face, -1, s);
    front.push(cab ? regentNose(f, d) : picoNose(m, f, d));
    rear.push(cab ? regentTail(r, d) : picoTail(m, r, d));
  }
  const z = d.half - (cab ? 0.051 : 0.002),
    py = cab ? 0.656 : 0.408;
  box(0, py, -z + 0.03, 0.442, 0.141, 0.058, black);
  box(0, py, -z, 0.409, 0.112, 0.003, 0xe1e5da);
  paintText(m, cab ? 'REGENT' : 'PICO', (x, h) => [-x, py + h, -z - 0.002], cab ? 0.059 : 0.072, black, 0.065);
  const mark = (x, h, pad) => [x, 0.654 + h, d.half + pad - 0.031];
  for (const [r, c, pad] of [
    [0.053, ink, 0.024],
    [0.042, steel, 0.027],
    [0.032, ink, 0.031],
  ]) {
    patch([0, r], steps(16, 0, tau), (r, t) => mark(r * Math.cos(t), 0.73 * r * Math.sin(t), pad), c);
  }
  if (!cab) {
    // Roof spoiler, rear washer and wiper pivot on the raked pane.
    patch(
      steps(14, -1, 1),
      [
        [-1.227, 1.455],
        [-1.434, 1.453],
        [-1.466, 1.433],
        [-1.361, 1.413],
      ],
      (u, [z, y]) => [u * 0.64, y - 0.035 * u * u, z + 0.061 * u * u],
      black
    );
    box(0, 1.433, -1.466, 0.336, 0.013, 0.012, d.red);
    box(0, 1.017, -1.745, 0.091, 0.037, 0.031, black);
    box(0.23, 1.032, -1.735, 0.438, 0.012, 0.018, black, 0, 0.105, 0.06);
  }
  return { front, rear };
}
