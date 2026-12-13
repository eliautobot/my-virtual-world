// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Three flyable aircraft. Parked: one instance per stand, including blades.
// In use: the same dimensions, but the blades turn about the actual hubs.
import * as T from 'three';
import { AIRCRAFT } from '/shared/aircraft-specs.js';
import { frame, shell, pod, sides, foil, turned, wheel, light } from './airframe.js';
import { stillBlades, rotorBlades, blurDisc } from './rotors.js';

const steel = '#9aa6b1',
  dark = '#252b33',
  rim = '#d9dfe2',
  carbon = '#192633',
  red = '#ed382d',
  green = '#2eea89';
const snow = '#f5f6f2',
  sun = '#ffb21b',
  blue = '#122e4c',
  gold = '#cc924d',
  flame = '#eb5423';
export const PARKED = Object.freeze(
  Object.fromEntries(Object.values(AIRCRAFT).map((a) => [a.id, { pitch: a.restPitch || 0, lift: a.gearH }]))
);
const mainZ = 0.659,
  mainR = 0.374;
const propHub = (z, r) => (r - PARKED.prop.lift - z * Math.sin(PARKED.prop.pitch)) / Math.cos(PARKED.prop.pitch);
export const GEAR = Object.freeze({ prop: mainR - propHub(mainZ, mainR), jet: 1.62, heli: 1.43 });
// The flight model holds the datum at gearH as the tail comes up. Hinge
// the visual body about the contact patch, not the origin above the runway.
export function gearOffset(type, pitch, agl) {
  if (type === 'heli' || agl >= 1) return 0;
  const [y, z, r] = type === 'prop' ? [mainR - GEAR.prop, mainZ, mainR] : [-1.332, -0.602, 0.288];
  const lift = r - y * Math.cos(pitch) - z * Math.sin(pitch) - PARKED[type].lift;
  return lift * (1 - T.MathUtils.smoothstep(agl, 0, 1));
}
const prop = {
  blades: 2,
  r0: 0.103,
  R: 1.034,
  chord: 0.174,
  tipChord: 0.104,
  thick: 0.036,
  twist0: 0.61,
  twist1: 0.18,
  color: '#20262c',
  tip: sun,
  tipLen: 0.094,
  axis: 'z',
  at: [0, -0.021, 2.636],
  blur: 0.78,
  rate: 56,
};
export const HELI_MAIN = Object.freeze({
  blades: 4,
  r0: 0.268,
  R: 5,
  chord: 0.209,
  tipChord: 0.169,
  thick: 0.043,
  twist0: 0.17,
  twist1: 0.027,
  color: dark,
  tip: snow,
  tipLen: 0.254,
  grip: steel,
  axis: 'y',
  at: [0, 1.733, -0.18],
  blur: 0.32,
  rate: 28,
});
export const HELI_TAIL = Object.freeze({
  blades: 2,
  r0: 0.067,
  R: 0.715,
  chord: 0.123,
  tipChord: 0.085,
  thick: 0.023,
  twist0: 0.234,
  twist1: 0.051,
  color: dark,
  tip: flame,
  tipLen: 0.134,
  grip: steel,
  axis: 'x',
  at: [0.219, 1.086, -6.66],
  blur: 0.72,
  rate: 56,
});

function strut(f, a, b, r, c, n = 7) {
  if (!f.far) {
    f.col(c).rod(a, b, r, n);
    return;
  }
  const [x, y, z] = a,
    dir = new T.Vector3(...b).sub(new T.Vector3(...a));
  f.push(x, y, z);
  f.m.multiply(
    new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize()))
  );
  f.col(c).cyl(0, 0, r, 0, dir.length(), 4, r, false);
  f.pop();
}
function tip(f, s, x, y, z, r = 0.047) {
  light(f, s > 0 ? red : green, s * x, y, z, r);
}
function rotor(f, spec, angle) {
  if (f.far) stillBlades(f, { ...spec, grip: null, r0: 0, tipLen: 0 }, angle);
  else stillBlades(f, spec, angle);
}

// MX-12: a short-field tandem with a high wing, two V-struts, a flared
// belly and big balloon tyres. The promotional tow plane stays independent.
export function propPlane({ far = false, flying = false } = {}) {
  const f = frame(far);
  shell(f, 'prop');
  const main = propHub(mainZ, mainR),
    tail = propHub(-3.945, 0.126);
  for (const s of sides) {
    foil(
      f,
      [
        [0, 1.049, -0.714, 0.964, 0.124],
        [0.56, 1.049, -0.714, 0.964, 0.124],
        [3.42, 1.032, -0.696, 1.041, 0.114],
        [4.48, 1.022, -0.684, 1.069, 0.11, carbon],
        [4.573, 1.02, -0.681, 1.071, 0.109, snow],
        [4.697, 1.019, -0.677, 1.074, 0.108],
        [4.96, 1, -0.622, 1.082, 0.114, carbon],
        [5.183, 0.926, -0.502, 1.084, 0.111],
        [5.296, 0.81, -0.352, 1.083, 0.096],
        [5.35, 0.486, -0.133, 1.081, 0.066],
      ],
      sun,
      { mirror: s, seam: 0.743 }
    );
    tip(f, s, 5.333, 1.083, 0.329);
    // Keep the two wing fittings clear of the cabin windows.
    const base = [s * 0.363, -0.389, 0.097];
    for (const z of [0.735, -0.498]) {
      const upper = [s * 3.275, 1.035, z];
      strut(f, base, upper, 0.034, carbon);
      if (!far) {
        const at = (t) => base.map((a, i) => a + t * (upper[i] - a));
        strut(f, at(0.934), upper, 0.043, steel);
        strut(f, at(0.586), [s * 2.071, 0.998, z * 0.72], 0.013, steel, 5);
      }
    }
    foil(
      f,
      [
        [0.015, -2.795, -4.238, 0.424, 0.077],
        [0.495, -2.924, -4.237, 0.424, 0.078],
        [1.147, -3.253, -4.202, 0.424, 0.09],
        [1.368, -3.404, -4.151, 0.424, 0.092, carbon],
        [1.509, -3.576, -4.042, 0.424, 0.083],
        [1.558, -3.727, -3.92, 0.424, 0.062],
      ],
      sun,
      { mirror: s, seam: 0.62, detail: 6 }
    );
    const axle = [s * 0.937, main, 0.659];
    strut(f, [s * 0.342, -0.292, 0.937], axle, 0.048, sun);
    strut(f, [s * 0.352, -0.383, -0.14], axle, 0.035, sun);
    strut(f, [0, -0.519, 0.676], axle, 0.028, dark);
    wheel(f, s * 0.963, main, mainZ, mainR, 0.279, steel);
    if (!far) {
      strut(f, [s * 0.266, -0.696, 0.671], [s * 0.638, -0.87, 0.665], 0.046, steel);
      strut(f, [s * 0.706, main, 0.659], [s * 0.948, main, 0.659], 0.061, dark);
      f.col(steel).boxC(s * 0.601, -0.635, 0.092, 0.075, 0.024, 0.251);
      // Pressed intake surround and cooling opening on each side of the spinner.
      f.col('#ad6d25').sph(s * 0.259, -0.016, 2.483, 0.124, 0.106, 0.048, 12, 6);
      f.col(carbon).sph(s * 0.255, -0.016, 2.501, 0.111, 0.081, 0.049, 14, 6);
      f.col(steel).rod([s * 0.187, -0.238, 1.857], [s * 0.211, -0.512, 1.712], 0.04, 8);
      f.col(dark).rod([s * 0.211, -0.512, 1.712], [s * 0.211, -0.535, 1.698], 0.032, 8);
      f.col(steel).cyl(s * 1.365, 0.454, 0.083, 1.066, 1.103, 10);
    }
  }
  foil(
    f,
    [
      [0.342, -2.107, -4.269, 0, 0.089],
      [0.694, -2.797, -4.321, 0, 0.098],
      [0.916, -3.168, -4.35, 0, 0.101],
      [1.303, -3.413, -4.35, 0, 0.115],
      [1.431, -3.533, -4.318, 0, 0.12, carbon],
      [1.488, -3.619, -4.287, 0, 0.117, snow],
      [1.546, -3.727, -4.228, 0, 0.113, carbon],
      [1.58, -3.89, -4.067, 0, 0.105],
    ],
    sun,
    { fin: true, seam: 0.558, detail: 7 }
  );
  strut(f, [0, 0.12, -3.257], [0, tail + 0.121, -3.814], 0.035, dark);
  for (const s of sides) strut(f, [0, tail + 0.128, -3.808], [s * 0.064, tail, -3.945], 0.021, steel);
  wheel(f, 0, tail, -3.945, 0.126, 0.087, dark);
  turned(
    f,
    0,
    -0.021,
    0,
    'z',
    [
      [0.162, 2.468],
      [0.174, 2.537],
      [0.154, 2.643],
      [0.105, 2.769],
      [0.052, 2.816],
      [0, 2.833],
    ],
    rim,
    24
  );
  turned(
    f,
    0,
    -0.021,
    0,
    'z',
    [
      [0.17, 2.507],
      [0.175, 2.537],
      [0.17, 2.56],
    ],
    carbon,
    24
  );
  if (!flying) rotor(f, prop, 1.173);
  light(f, snow, 0, 0.557, -4.306, 0.035);
  light(f, red, 0, 1.588, -3.972, 0.041);
  if (!far) {
    f.col(steel).sph(2.851, 1.033, 0.979, 0.147, 0.071, 0.071, 10, 5);
    f.col('#fff3de', 0, 2).sph(2.851, 1.033, 1.011, 0.115, 0.051, 0.054, 10, 5);
    f.col(carbon).rod([0, 0.616, -2.43], [0, 0.931, -2.617], 0.014, 5);
  }
  return f.build().geo;
}

// MX-620. The rim turns back into the nacelle, leaving actual space
// between its leading edge and the recessed fan. The rear disk is open
// at the nozzle, not a glow sprite stuck to the outside of a solid cone.
const engineX = 1.316,
  engineY = 0.532,
  nozzle = -4.997;
function nacelle(f, s) {
  const x = s * engineX,
    y = engineY;
  const lathe = (p, c, n = 22) => turned(f, x, y, 0, 'z', p, c, n);
  foil(
    f,
    [
      [0.32, -2.821, -4.384, 0.26, 0.152],
      [0.8, -3.051, -4.433, 0.404, 0.15],
      [1.168, -3.156, -4.46, 0.517, 0.141],
    ],
    snow,
    { mirror: s, seam: 0, detail: 6 }
  );
  lathe(
    [
      [0.319, -4.662],
      [0.396, -4.312],
      [0.456, -3.747],
      [0.461, -3.338],
      [0.451, -2.916],
      [0.429, -2.657],
    ],
    blue,
    28
  );
  lathe(
    [
      [0.429, -2.657],
      [0.423, -2.606],
    ],
    gold,
    28
  );
  lathe(
    [
      [0.423, -2.606],
      [0.418, -2.581],
      [0.393, -2.555],
      [0.363, -2.568],
      [0.344, -2.603],
      [0.34, -2.692],
    ],
    rim,
    28
  );
  lathe(
    [
      [0.34, -2.692],
      [0.343, -2.901],
      [0, -2.901],
    ],
    '#101621',
    28
  );
  lathe(
    [
      [0.102, -2.908],
      [0.085, -2.79],
      [0.042, -2.701],
      [0, -2.676],
    ],
    steel,
    16
  );
  if (!f.far)
    for (let j = 0; j < 15; j++) {
      const a = (j * 2 * Math.PI) / 15;
      const P = (r, th, z) => [x + r * Math.cos(a + th), y + r * Math.sin(a + th), z];
      f.col('#5c6871').quad(
        [P(0.092, 0, -2.864), P(0.345, 0.321, -2.874), P(0.342, 0.538, -2.901), P(0.097, 0.371, -2.902)],
        [0, 0, 1]
      );
    }
  lathe(
    [
      [0.253, -4.792],
      [0.288, -4.764],
      [0.319, -4.662],
    ],
    steel,
    28
  );
  lathe(
    [
      [0.194, nozzle],
      [0.22, -4.989],
      [0.253, -4.792],
    ],
    '#515768',
    28
  );
  lathe(
    [
      [0, -4.773],
      [0.194, -4.77],
      [0.194, nozzle],
    ],
    '#161921',
    28
  );
  if (!f.far)
    lathe(
      [
        [0, -5.064],
        [0.079, -4.946],
        [0.111, -4.768],
      ],
      steel,
      14
    );
}
function undercarriage(f, flying) {
  const hinges = [];
  function gear(x, y, z, build) {
    hinges.push({ x, y, z, start: f.o.P.length, end: 0 });
    build();
    hinges.at(-1).end = f.o.P.length;
  }
  for (const s of sides)
    gear(s * 1.494, -0.586, -0.589, () => {
      strut(f, [s * 1.494, -0.575, -0.589], [s * 1.511, -1.349, -0.603], 0.054, steel);
      strut(f, [s * 1.136, -0.576, -0.585], [s * 1.508, -1.144, -0.615], 0.038, dark);
      if (!f.far) {
        strut(f, [s * 1.512, -1.145, -0.607], [s * 1.511, -1.302, -0.608], 0.061, rim);
        strut(f, [s * 1.517, -1.332, -0.602], [s * 1.651, -1.332, -0.602], 0.066, steel);
        f.col(snow).boxC(s * 1.439, -0.798, -0.591, 0.023, 0.231, 0.171);
        f.col(steel).rod([s * 1.487, -0.641, -0.147], [s * 1.511, -1.111, -0.566], 0.034);
      }
      wheel(f, s * 1.617, -1.332, -0.602, 0.288, 0.182, rim);
    });
  gear(0, -0.614, 4.306, () => {
    strut(f, [0, -0.612, 4.306], [0, -1.179, 4.423], 0.051, steel);
    strut(f, [0, -0.685, 3.85], [0, -1.157, 4.421], 0.029, dark);
    for (const s of sides) {
      strut(f, [0, -1.148, 4.42], [s * 0.083, -1.41, 4.427], 0.03, rim);
      if (!f.far) f.col(snow).boxC(s * 0.127, -0.805, 4.202, 0.014, 0.144, 0.286);
    }
    wheel(f, 0, -1.41, 4.427, 0.21, 0.133, steel);
  });
  const g = f.build().geo;
  if (!flying) return g;
  // Two poses of the same indexed gear. Fold inwards, then stow within
  // the fairing. Instanced remote jets have independent morph weights.
  g.morphAttributes.position = [0.61, 1].map((t) => {
    const attr = g.attributes.position.clone(),
      a = attr.array,
      p = new T.Vector3();
    for (const { x, y, z, start, end } of hinges) {
      const axis = x === 0 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, -Math.sign(x));
      const pivot = new T.Vector3(x, y, z);
      for (let i = start; i < end; i += 3) {
        p.fromArray(a, i)
          .sub(pivot)
          .applyAxisAngle(axis, (t * Math.PI) / 2);
        if (t === 1) {
          p.y *= 0.075;
          p.x *= 0.84;
          p.z *= 0.72;
        }
        p.add(pivot).toArray(a, i);
      }
    }
    return attr;
  });
  return g;
}
export function setUndercarriage(weights, agl) {
  const k = T.MathUtils.smoothstep(agl, 7, 29);
  weights[1] = Math.max(0, (k - 0.61) / 0.39);
  weights[0] = k < 0.61 ? k / 0.61 : 1 - weights[1];
}
export function jetPlane({ far = false, flying = false } = {}) {
  const f = frame(far);
  shell(f, 'jet');
  for (const s of sides) {
    // A broad root blends to an upturned tip. No detached winglet caps.
    foil(
      f,
      [
        [0, 1.211, -1.598, -0.644, 0.154],
        [0.882, 1.026, -1.502, -0.604, 0.127],
        [1.874, 0.749, -1.437, -0.558, 0.116],
        [2.613, 0.522, -1.388, -0.523, 0.109],
        [5.923, -0.638, -1.724, -0.29, 0.102],
        [6.139, -0.733, -1.745, -0.26, 0.099],
        [6.298, -0.817, -1.77, -0.19, 0.096],
        [6.417, -0.926, -1.766, -0.072, 0.09, blue],
        [6.486, -1.036, -1.762, 0.085, 0.086, blue],
        [6.567, -1.315, -1.784, 0.524, 0.092, gold],
        [6.58, -1.355, -1.784, 0.593, 0.098, blue],
        [6.613, -1.484, -1.787, 0.781, 0.102],
      ],
      snow,
      { mirror: s, seam: 0.728, edge: '#c5cfd6', detail: 10 }
    );
    tip(f, s, 6.468, 0.009, -1.405, 0.055);
    nacelle(f, s);
    foil(
      f,
      [
        [0, -5.284, -6.426, 2.567, 0.113],
        [0.79, -5.502, -6.457, 2.578, 0.111],
        [2.176, -5.987, -6.523, 2.628, 0.097],
        [2.315, -6.069, -6.52, 2.632, 0.101, blue],
        [2.384, -6.222, -6.482, 2.637, 0.097],
      ],
      snow,
      { mirror: s, seam: 0.697, edge: '#ced6db', detail: 7 }
    );
  }
  foil(
    f,
    [
      [0.259, -3.428, -6.211, 0, 0.128],
      [0.765, -4.318, -6.283, 0, 0.123],
      [0.977, -4.537, -6.311, 0, 0.122, blue],
      [1.73, -5.014, -6.373, 0, 0.115, blue],
      [1.884, -5.096, -6.39, 0, 0.114, gold],
      [1.957, -5.131, -6.392, 0, 0.113, snow],
      [2.101, -5.203, -6.402, 0, 0.112, blue],
      [2.574, -5.384, -6.425, 0, 0.108],
    ],
    snow,
    { fin: true, seam: 0.745 }
  );
  turned(
    f,
    0,
    2.575,
    0,
    'z',
    [
      [0, -6.589],
      [0.077, -6.381],
      [0.112, -5.854],
      [0.092, -5.461],
      [0, -5.179],
    ],
    blue,
    14
  );
  light(f, snow, 0, 2.574, -6.55, 0.048);
  light(f, red, 0, 1.062, 0.447, 0.054);
  if (!far) {
    foil(
      f,
      [
        [0.942, -0.876, -1.347, 0, 0.145],
        [1.223, -1.156, -1.33, 0, 0.167],
      ],
      snow,
      { fin: true, seam: 0, detail: 4 }
    );
    foil(
      f,
      [
        [-1.054, 0.836, 0.622, 0, 0.202],
        [-0.828, 1.077, 0.6, 0, 0.121],
      ],
      blue,
      { fin: true, seam: 0, detail: 4 }
    );
    f.col(snow).sph(0, 1.005, 1.381, 0.114, 0.076, 0.317, 12, 5);
  }
  return undercarriage(f, flying);
}

// MX-4: a four-place turbine helicopter. The step and the deck underneath
// it sit on the same bent skid legs. The tail rotor sits outside the fin.
function skid(f, s) {
  const paint = '#344352',
    x = 1.034 * s;
  const path = [
    [x, -1.319, -1.797],
    [x, -1.366, -1.522],
    [x, -1.366, 1.744],
    [x, -1.334, 1.963],
    [x, -1.229, 2.165],
    [x, -1.093, 2.27],
  ];
  for (let i = 1; i < path.length; i++) strut(f, path[i - 1], path[i], 0.064, paint, 9);
  if (!f.far) for (const [, y, z] of path) f.col(paint).sph(x, y, z, 0.064, 0.064, 0.064, 9, 5);
  for (const z of [-1.005, 1.21]) {
    const a = [0.548 * s, -0.397, z - 0.148],
      b = [0.863 * s, -0.867, z - 0.103],
      c = [x, -1.356, z];
    strut(f, a, b, 0.059, steel, 9);
    strut(f, b, c, 0.059, steel, 9);
    if (!f.far) {
      f.col(steel).sph(...b, 0.06, 0.06, 0.06, 8, 4);
      strut(f, [x, -1.354, z - 0.103], [x, -1.354, z + 0.103], 0.071, steel, 10);
      strut(f, [0.942 * s, -1.081, z - 0.054], [1.126 * s, -1.081, z - 0.054], 0.026, steel);
    }
  }
  if (!f.far) {
    f.col(steel).boxC(s * 1.068, -1.053, 0.085, 0.082, 0.015, 1.287);
    f.col(carbon).boxC(s * 1.068, -1.034, 0.085, 0.069, 0.006, 1.258);
    for (let j = 0; j <= 17; j++) f.col('#687781').boxC(s * 1.068, -1.026, -1.098 + j * 0.138, 0.068, 0.003, 0.007);
  }
}
export function helicopter({ far = false, flying = false, noRotors = flying } = {}) {
  const f = frame(far);
  shell(f, 'heli');
  pod(
    f,
    [
      [-6.837, 0.039, 0.788, 0.875, 2.1],
      [-6.43, 0.12, 0.686, 0.953, 2.03],
      [-5.731, 0.149, 0.592, 0.914, 2.07],
      [-3.143, 0.223, 0.306, 0.795, 2.2],
      [-1.897, 0.326, 0.14, 0.853, 2.38],
      [-1.363, 0.491, -0.096, 0.98, 2.44],
    ],
    snow,
    8
  );
  foil(
    f,
    [
      [0.264, -6.391, -6.671, 0, 0.171],
      [0.64, -5.927, -6.812, 0, 0.153],
      [0.846, -5.798, -6.887, 0, 0.149],
      [1.096, -5.96, -6.973, 0, 0.143, carbon],
      [1.208, -6.082, -6.996, 0, 0.132, snow],
      [1.336, -6.189, -7.012, 0, 0.121, flame],
      [1.837, -6.659, -7.094, 0, 0.122],
      [1.912, -6.796, -7.098, 0, 0.118],
    ],
    flame,
    { fin: true, seam: 0, detail: 7 }
  );
  strut(f, [0, 1.086, -6.66], [0.219, 1.086, -6.66], 0.073, steel, 10);
  strut(f, [0, 0.624, -5.956], [0, 0.127, -6.492], 0.028, steel);
  strut(f, [0, 0.127, -6.492], [0, 0.196, -7.001], 0.023, dark);
  light(f, red, 0, 1.922, -6.959, 0.042);
  for (const s of sides) {
    foil(
      f,
      [
        [0.008, -4.887, -5.406, 0.693, 0.116],
        [0.662, -4.981, -5.453, 0.704, 0.118],
        [1.077, -5.074, -5.494, 0.726, 0.113],
      ],
      snow,
      { mirror: s, seam: 0, detail: 6 }
    );
    foil(
      f,
      [
        [0.487, -5.271, -5.497, 1.075, 0.129],
        [0.722, -5.017, -5.557, 1.075, 0.108],
        [0.987, -5.157, -5.551, 1.075, 0.117, carbon],
        [1.079, -5.261, -5.556, 1.075, 0.134],
      ],
      flame,
      { mirror: s, fin: true, seam: 0, detail: 5 }
    );
    tip(f, s, 1.075, 1.054, -5.395, 0.042);
    skid(f, s);
  }
  // Fair the two engine shoulders into the taper of the canopy.
  pod(
    f,
    [
      [-2.286, 0.112, 0.658, 0.86, 2],
      [-1.927, 0.35, 0.571, 1.116, 2.41],
      [-1.468, 0.535, 0.612, 1.313, 2.65],
      [-0.83, 0.612, 0.693, 1.469, 2.89],
      [-0.402, 0.607, 0.741, 1.471, 2.78],
      [0.102, 0.565, 0.816, 1.335, 2.63],
      [0.718, 0.506, 0.84, 1.134, 2.62],
      [1.208, 0.202, 0.803, 0.967, 2.24],
    ],
    flame
  );
  for (const s of sides) {
    f.push(0.29 * s, 1.212, -1.628);
    f.m.multiply(new T.Matrix4().makeRotationX(0.176));
    turned(
      f,
      0,
      0,
      0,
      'z',
      [
        [0.156, -0.461],
        [0.181, -0.449],
        [0.186, -0.307],
        [0.202, 0.382],
        [0.175, 0.577],
      ],
      steel,
      18
    );
    turned(
      f,
      0,
      0,
      0,
      'z',
      [
        [0, -0.212],
        [0.148, -0.214],
        [0.16, -0.461],
      ],
      '#152028',
      16
    );
    f.pop();
    if (!far) {
      f.col(carbon).sph(s * 0.549, 1.151, -0.405, 0.096, 0.16, 0.532, 16, 7);
      for (let j = 0; j < 7; j++) {
        const z = -0.764 + j * 0.106,
          y = 1.149,
          rad = Math.sqrt(1 - ((z + 0.405) / 0.543) ** 2);
        strut(
          f,
          [s * (0.542 + 0.091 * rad), y - 0.104 * rad, z],
          [s * (0.542 + 0.079 * rad), y + 0.104 * rad, z - 0.044],
          0.013,
          steel,
          4
        );
      }
    }
  }
  f.col(carbon).lathe(
    0,
    -0.18,
    [
      [0.273, 1.218],
      [0.233, 1.437],
      [0.179, 1.483],
      [0.079, 1.496],
      [0.079, 1.624],
      [0.113, 1.714],
    ],
    far ? 8 : 16
  );
  f.col(steel).cyl(0, -0.18, 0.128, 1.592, 1.698, far ? 6 : 14);
  if (!far) {
    for (let i = 0; i < 4; i++) {
      f.push(0, 0, -0.18, (i * Math.PI) / 2);
      strut(f, [0.129, 1.442, 0], [0.197, 1.67, 0.017], 0.016, steel, 6);
      f.pop();
    }
    f.col(carbon).sph(0, 1.794, -0.18, 0.224, 0.064, 0.224, 14, 6);
    strut(f, [0, 0.679, -3.883], [0, 1.16, -4.041], 0.014, carbon, 5);
    f.col(steel).sph(0, -0.826, 2.029, 0.168, 0.13, 0.199, 14, 7);
    f.col('#fff5da', 0, 2).sph(0, -0.846, 2.157, 0.122, 0.076, 0.097, 10, 5);
  }
  if (!noRotors) {
    rotor(f, HELI_MAIN, 0.315);
    rotor(f, HELI_TAIL, -0.413);
  }
  return f.build().geo;
}
export const MODELS = { prop: propPlane, jet: jetPlane, heli: helicopter };
const rotors = { prop: [prop], jet: [], heli: [HELI_MAIN, HELI_TAIL] };
const parts = {};
export function flyingParts(type) {
  return (parts[type] ||= {
    body: MODELS[type]({ flying: true }),
    rotors: rotors[type].map((r) => ({ ...r, geo: rotorBlades(r), disc: blurDisc(r.R * 1.02, r.axis) })),
    exhausts: type === 'jet' ? sides.map((s) => ({ at: [s * engineX, engineY, nozzle - 0.003], r: 0.193 })) : [],
  });
}
