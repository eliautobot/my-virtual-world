// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Atlas cabin. All positions are in the same metre frame as the door cuts.
// The seats, wheel and instrument positions double as the occupant rig.
import { carMotion } from './car-motion.js';
const sides = [1, -1],
  stone = 0xc4b49e,
  hide = 0xa18e79,
  stitch = 0xf3e6ca,
  obsidian = 0x090e14,
  charcoal = 0x1c2128,
  black = 0x11161c,
  soft = 0x343941,
  alloy = 0x808894,
  silver = 0xc5cbd2,
  wood = 0x514136,
  copper = 0xe3b578;
const xSeat = 0.426,
  top = 0.666,
  floor = top - 0.305,
  hubY = top + 0.385,
  hubZ = 0.537;
const round = (n) => Math.sign(n) * Math.abs(n) ** 0.55;
const turn = Math.PI * 2;

// Shared utility seat assemblies. The panel van has no rear bench.
// Shift the contact points, toe limits and wheel with the visible seats.
export function utilitySeats({ pen, box, patch, steps, panel }, offset = 0, trim = {}) {
  const { face = stone, accent = hide, piping = stitch } = trim;
  const places = [];
  const ring = steps(12, 0, turn);
  const rows = [[0, 0.047 + offset]];
  if (!trim.frontOnly) rows.push([1, -0.813 + offset]);
  for (const [row, z] of rows)
    for (const side of sides) {
      const driver = row === 0 && side > 0,
        x = side * xSeat;
      const cushion = (rows, c) =>
        patch(rows, ring, ([y, w, d, v], a) => [x + w * round(Math.cos(a)), top + y, z + v + d * round(Math.sin(a))], c);
      // Seat bases leave the rear passenger's toe space under the front row.
      box(x, top - 0.146, z + 0.018, 0.462, 0.084, 0.391, black);
      for (const k of sides) box(x + k * 0.176, floor + 0.071, z + 0.036, 0.042, 0.149, 0.263, soft);
      cushion(
        [
          [-0.134, 0.227, 0.185, 0.014],
          [-0.087, 0.268, 0.21, 0.018],
          [-0.036, 0.28, 0.228, 0],
        ],
        charcoal
      );
      pen.joint = 7;
      cushion(
        [
          [-0.046, 0.279, 0.231, 0],
          [0.014, 0.261, 0.235, 0],
          [0, 0.163, 0.23, 0],
          [0, 0.005, 0.004, 0],
        ],
        accent
      );
      cushion(
        [
          [-0.074, 0.245, 0.071, -0.223],
          [0.14, 0.262, 0.076, -0.23],
          [0.378, 0.249, 0.069, -0.253],
          [0.484, 0.196, 0.057, -0.264],
          [0.491, 0.004, 0.004, -0.262],
        ],
        face
      );
      pen.joint = 0;
      // Padded flutes with thin contrasting welt, never ahead of the
      // backrest's fitted plane. Dark backing and a shell pocket behind.
      const pleat = (u, t, h) => [x + u * (0.164 - 0.024 * t), top + 0.041 + 0.391 * t, z - 0.143 - 0.041 * t - 0.007 * u * u + h];
      for (let n = 0; n < 6; n++) {
        const start = n / 3 - 1;
        patch(
          [0, 0.5, 1],
          [0, 1],
          (u, t) => pleat(start + 0.324 * u, t, -0.004 * Math.abs(2 * u - 1)),
          trim.insert ?? (n % 2 ? 0xb6a38d : 0xbeac96)
        );
      }
      for (const s of sides) {
        const edge = (d, t) => pleat((1.029 + d) * s, t, 0.002);
        panel(edge(0, 0), edge(0.018, 0), edge(0.018, 1), edge(0, 1), piping);
        box(x + s * 0.073, top + 0.51, z - 0.254, 0.014, 0.083, 0.014, alloy);
        box(x + s * 0.207, top - 0.007, z + 0.018, 0.005, 0.006, 0.327, piping);
      }
      box(x - side * 0.274, top, z - 0.114, 0.035, 0.108, 0.053, charcoal, 0.218);
      box(x - side * 0.274, top + 0.054, z - 0.103, 0.034, 0.009, 0.042, 0xbf3430, 0.218);
      if (!row) {
        box(x, top + 0.191, z - 0.305, 0.384, 0.401, 0.038, charcoal, -0.101);
        box(x, top + 0.127, z - 0.326, 0.347, 0.152, 0.018, soft, -0.101);
        box(x, top + 0.199, z - 0.342, 0.32, 0.006, 0.008, alloy, -0.101);
      }
      pen.joint = 7;
      cushion(
        [
          [0.529, 0.103, 0.045, -0.247],
          [0.544, 0.137, 0.062, -0.244],
          [0.676, 0.128, 0.067, -0.257],
          [0.704, 0.101, 0.056, -0.261],
          [0.71, 0.003, 0.003, -0.26],
        ],
        face
      );
      pen.joint = 0;
      box(x, top + 0.559, z - 0.306, 0.192, 0.006, 0.011, accent, -0.15);
      places.push({
        role: driver ? 'driver' : 'passenger',
        row,
        side,
        x,
        top,
        back: z - 0.142,
        front: z + 0.23,
        room: 0.556,
        tilt: -0.105,
        lining: row ? 1.621 : 1.645,
        floor,
        carDoor: true,
        coupe: false,
        soleSlack: 0,
        wallIn: 0.723 - xSeat,
        toeStop: (row ? 0.07 : 1.235) + offset,
        kneeStop: (row ? -0.339 : 0.695) + offset,
        ...(driver ? { wheel: { x, y: hubY, z: hubZ + offset, r: 0.184 } } : {}),
      });
    }
  if (trim.frontOnly) return places;
  // Rear centre pad and folding armrest, not a fifth passenger position.
  pen.joint = 7;
  box(0, 0.579, -0.835 + offset, 0.43, 0.184, 0.487, accent);
  box(0, 0.889, -1.061 + offset, 0.365, 0.502, 0.152, face, -0.098);
  box(0, 0.903, -0.977 + offset, 0.234, 0.369, 0.034, accent, -0.098);
  pen.joint = 0;
  box(0, 1.027, -0.972 + offset, 0.096, 0.013, 0.017, alloy);
  return places;
}

export function utilitySteering({ pen, box, bar, panel, patch, cylinder, steps }, offset = 0, gripTrim = hide) {
  const x = xSeat,
    y = hubY,
    z = hubZ + offset;
  cylinder(0.042, 0.225, 12, black, x, y, z + 0.121);
  for (const s of sides) {
    bar([x, y, z + 0.143], [x + s * 0.213, y + 0.017, z + 0.088], 0.009, black, 6);
    box(x + s * 0.19, y + 0.016, z + 0.09, 0.061, 0.027, 0.025, charcoal);
    box(x + s * 0.193, y + 0.016, z + 0.076, 0.006, 0.016, 0.004, alloy);
  }
  pen.joint = 5;
  const rim = steps(40, 0, turn);
  const grip = (a, b) => {
    const thick = 0.0165 + 0.005 * Math.cos(a) ** 8;
    const r = 0.168 + thick * Math.cos(b);
    return [x + r * Math.cos(a), y + r * Math.sin(a), z + thick * Math.sin(b)];
  };
  patch(rim, steps(8, 0, turn), grip, charcoal);
  patch(
    rim,
    [3.381, 3.595],
    (a, b) => {
      const p = grip(a, b);
      p[2] -= 0.002;
      return p;
    },
    gripTrim
  );
  // Shell with a squared centre and two curved lower spokes, plus
  // individual rollers and paddles. Every part rotates about the same hub.
  const pad = ([depth, w, h], t) => [x + round(Math.cos(t)) * w, y + round(Math.sin(t)) * h, z + depth];
  const angles = steps(16, 0, turn);
  patch(
    [
      [0.014, 0.086, 0.046],
      [-0.023, 0.083, 0.055],
      [-0.036, 0.073, 0.048],
      [-0.037, 0.002, 0.002],
    ],
    angles,
    pad,
    soft
  );
  patch(
    [
      [-0.027, 0.082, 0.055],
      [-0.031, 0.08, 0.053],
    ],
    angles,
    pad,
    silver
  );
  for (const s of sides) {
    const rail = (t, [delta, v]) => [x + s * (0.036 + 0.067 * t + 0.011 * Math.sin(Math.PI * t) + delta), y - 0.051 - 0.09 * t, z + v];
    patch(
      steps(6),
      [
        [-0.014, 0.008],
        [-0.012, -0.01],
        [0.012, -0.01],
        [0.016, 0],
      ],
      rail,
      alloy
    );
    patch(
      steps(5),
      [
        [-0.005, -0.011],
        [0.004, -0.011],
      ],
      rail,
      black
    );
    box(x + s * 0.111, y - 0.008, z, 0.114, 0.054, 0.021, silver, 0, 0, 0.063 * s);
    box(x + s * 0.111, y - 0.006, z - 0.012, 0.101, 0.046, 0.014, obsidian, 0, 0, 0.063 * s);
    box(x + s * 0.11, y - 0.005, z - 0.021, 0.028, 0.022, 0.009, alloy);
    for (const k of [-1, 0, 1]) box(x + s * 0.11 + k * 0.006, y - 0.005, z - 0.026, 0.002, 0.02, 0.002, black);
    for (const k of [-1, 1]) {
      box(x + s * 0.11 + 0.029 * k, y - 0.005, z - 0.019, 0.017, 0.026, 0.006, soft);
      box(x + s * 0.11 + 0.029 * k, y - 0.005, z - 0.023, 0.009, 0.002, 0.002, silver);
    }
    box(x + s * 0.124, y + 0.017, z + 0.038, 0.03, 0.093, 0.015, alloy, 0, 0, -0.173 * s);
    box(x + s * 0.121, y + 0.047, z + 0.029, 0.018, 0.003, 0.003, black);
    if (s < 0) box(x + s * 0.121, y + 0.047, z + 0.029, 0.003, 0.018, 0.003, black);
  }
  cylinder(0.026, 0.004, 14, silver, x, y, z - 0.039);
  cylinder(0.023, 0.004, 14, obsidian, x, y, z - 0.042);
  for (const s of sides) {
    const a = [x, y - 0.006, z - 0.046],
      b = [x + s * 0.011, y + 0.006, z - 0.046],
      c = [x + s * 0.02, y - 0.005, z - 0.046];
    bar(a, b, 0.0019, silver, 4);
    bar(b, c, 0.0019, silver, 4);
  }
  pen.joint = 0;
}

function dashboard({ box, patch, steps, cylinder, bar, mirrorMount }) {
  const panels = [];
  const screen = (type, x, y, z, w, h) => {
    box(x, y, z + 0.024, w + 0.032, h + 0.029, 0.044, black);
    box(x, y, z + 0.003, w + 0.018, h + 0.016, 0.004, alloy);
    box(x, y, z, w + 0.012, h + 0.01, 0.004, obsidian);
    panels.push({ type, x, y, z: z - 0.004, w, h });
  };
  const span = steps(16, -1, 1);
  const rail = (u, [y, z]) => [0.756 * u, y - 0.021 * u * u, z - 0.054 * u * u];
  // Covered dashboard, inset warm timber and satin vent slats. Lane
  // sightlines pass above the visor, not through the floating map.
  patch(
    span,
    [
      [0.775, 0.804],
      [0.992, 0.758],
      [1.073, 0.763],
      [1.102, 0.791],
      [1.119, 0.862],
      [1.09, 1.237],
    ],
    rail,
    charcoal
  );
  box(0, 0.892, 1.024, 1.508, 0.311, 0.438, black);
  box(0, 0.658, 1.268, 1.489, 0.678, 0.019, charcoal);
  patch(
    span,
    [
      [0.792, 0.792],
      [0.891, 0.751],
      [0.98, 0.743],
      [1.01, 0.746],
    ],
    rail,
    stone
  );
  patch(
    span,
    [
      [0.944, 0.744],
      [0.999, 0.74],
    ],
    rail,
    wood
  );
  patch(
    span,
    [
      [0.934, 0.744],
      [0.942, 0.743],
    ],
    rail,
    copper
  );
  patch(
    span,
    [
      [1, 0.742],
      [1.01, 0.739],
    ],
    rail,
    silver
  );
  patch(
    span,
    [
      [1.011, 0.743],
      [1.067, 0.743],
    ],
    rail,
    obsidian
  );
  for (const y of [1.023, 1.038, 1.052])
    patch(
      span,
      [
        [y, 0.739],
        [y + 0.004, 0.738],
      ],
      rail,
      soft
    );
  patch(
    span,
    [
      [1.066, 0.742],
      [1.071, 0.743],
    ],
    rail,
    alloy
  );
  for (const x of [-0.656, -0.227, 0, 0.221, 0.654]) box(x, 1.038 - 0.032 * x * x, 0.731 - 0.097 * x * x, 0.065, 0.011, 0.016, silver);
  box(-0.425, 0.887, 0.732, 0.302, 0.009, 0.012, alloy);
  // The deeply hooded gauge pod is separate from the passenger fascia.
  patch(
    steps(14, -1, 1),
    [
      [0.701, 0],
      [0.776, 0.005],
      [0.883, -0.072],
    ],
    (u, [z, d]) => [xSeat + 0.216 * u, 1.203 + d - 0.102 * Math.abs(u) ** 4, z],
    soft
  );
  screen('cluster', xSeat, 1.113, 0.69, 0.339, 0.136);
  screen('atlas', 0, 0.946, 0.657, 0.328, 0.203);
  box(0, 0.904, 0.732, 0.279, 0.176, 0.109, black);
  box(0, 0.799, 0.72, 0.354, 0.122, 0.136, black);
  // Metal rotary controls below the map, a hazard switch and short vents.
  for (const s of sides) {
    cylinder(0.034, 0.026, 14, alloy, s * 0.134, 0.776, 0.645);
    cylinder(0.029, 0.014, 14, charcoal, s * 0.134, 0.776, 0.63);
    box(s * 0.134, 0.796, 0.621, 0.004, 0.012, 0.003, stitch);
    for (let i = 0; i < 3; i++) {
      box(s * (0.04 + 0.025 * i), 0.777, 0.648, 0.02, 0.031, 0.016, soft);
      box(s * (0.04 + 0.025 * i), 0.778, 0.638, 0.008, 0.003, 0.004, i === 0 ? copper : silver);
    }
    bar([0, 0.787, 0.641], [s * 0.012, 0.767, 0.641], 0.0024, 0xf04a37, 4);
    const x = xSeat + s * 0.086;
    box(x, 0.45, 1.22, 0.076, 0.114, 0.02, black, -0.298);
    for (const j of [-1, 0, 1]) box(x + j * 0.019, 0.45, 1.205, 0.008, 0.093, 0.007, alloy, -0.298);
  }
  box(0, 0.767, 0.641, 0.023, 0.004, 0.004, 0xf04a37);
  cylinder(0.021, 0.018, 12, silver, 0.217, 0.908, 0.737);
  cylinder(0.017, 0.01, 12, black, 0.217, 0.908, 0.725);
  mirrorMount(0.325, [1.504, 0.44], black);
  box(0, 1.474, 0.431, 0.267, 0.076, 0.036, black, 0, -0.14);
  box(0, 1.474, 0.412, 0.25, 0.064, 0.005, 0x637587, 0, -0.14);
  box(0, 1.442, 0.409, 0.162, 0.003, 0.002, alloy, 0, -0.14);
  return panels;
}

function consoleTrim({ box, patch, steps, bar }) {
  box(0, 0.546, 0.223, 0.291, 0.372, 1.015, charcoal);
  box(0, 0.723, 0.351, 0.266, 0.026, 0.612, wood);
  box(0, 0.743, 0.388, 0.246, 0.012, 0.509, obsidian);
  for (const s of sides) {
    box(s * 0.124, 0.75, 0.394, 0.008, 0.013, 0.51, silver);
    box(s * 0.072, 0.776, -0.042, 0.139, 0.106, 0.421, hide);
    box(s * 0.072, 0.824, -0.042, 0.136, 0.031, 0.415, stone);
    box(s * 0.122, 0.841, -0.042, 0.003, 0.002, 0.32, stitch);
  }
  // Twin recesses, drive toggle, knurled terrain dial and rear vents.
  for (const z of [0.269, 0.395]) {
    const disc = ([r, y], a) => [-0.057 + r * Math.cos(a), y, z + r * Math.sin(a)];
    patch(
      [
        [0.057, 0.751],
        [0.054, 0.758],
        [0.049, 0.758],
      ],
      steps(12, 0, turn),
      disc,
      alloy
    );
    patch(
      [
        [0.049, 0.758],
        [0.046, 0.752],
        [0.002, 0.751],
      ],
      steps(12, 0, turn),
      disc,
      black
    );
  }
  box(0.057, 0.766, 0.368, 0.075, 0.043, 0.128, alloy);
  box(0.057, 0.8, 0.369, 0.068, 0.091, 0.072, black, 0.33);
  box(0.057, 0.84, 0.36, 0.073, 0.019, 0.084, soft, 0.33);
  bar([0.053, 0.745, 0.242], [0.053, 0.775, 0.242], 0.043, alloy, 14);
  bar([0.053, 0.774, 0.242], [0.053, 0.781, 0.242], 0.037, charcoal, 14);
  box(0, 0.674, -0.298, 0.238, 0.105, 0.044, alloy);
  box(0, 0.674, -0.321, 0.227, 0.091, 0.009, obsidian);
  for (let i = 0; i < 4; i++) box(0, 0.645 + i * 0.019, -0.327, 0.21, 0.004, 0.006, soft);
  box(0, 0.674, -0.327, 0.01, 0.094, 0.012, alloy);
}

export function atlasCabin(mesh, hinge, split) {
  const { pen, box } = mesh;
  pen.joint = 0;
  pen.bucket = 'details';
  box(0, floor - 0.031, -0.035, 1.586, 0.062, 2.677, charcoal);
  box(0, 0.71, -1.637, 1.37, 0.824, 1.023, charcoal);
  box(0, 1.127, -1.659, 1.568, 0.034, 1.039, soft);
  for (const s of sides) {
    box(s * 0.756, 0.714, -1.362, 0.082, 0.841, 0.716, charcoal);
    box(s * 0.709, 0.661, 1.132, 0.17, 0.729, 0.319, black);
    box(s * 0.734, 1.131, -1.692, 0.109, 0.036, 0.702, black);
  }
  const places = utilitySeats(mesh),
    panels = dashboard(mesh);
  consoleTrim(mesh);
  utilitySteering(mesh);
  return {
    seats: places,
    motion: carMotion(0.911, hinge, split, xSeat, hubY, hubZ),
    cockpit: { kind: 'suv', name: 'Atlas', panels, eye: [xSeat, top + 0.691, -0.069], aim: [xSeat, top + 0.41, 2.33] },
  };
}
