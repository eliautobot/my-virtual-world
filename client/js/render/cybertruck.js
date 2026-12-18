// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Stainless dual-motor pickup. Metre stations measured from the centre of
// the production envelope. +Z forward, +X driver side. Four instanced draws.
import { wingMirror } from './wing-mirrors.js';
import * as T from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CYBER_CHASSIS, CYBERTRUCK } from '../../../shared/vehicle-specs.js';
import { createCarMesh } from './car-mesh.js';
import { carMotion } from './car-motion.js';
import { finishCoach, mix, pt } from './coachwork.js';

const { axles, radius, track } = CYBER_CHASSIS;
const steel = 0xc2c6c8,
  edge = 0xd4d6d9,
  bevel = 0xa1a7ab,
  black = 0x101215,
  rubber = 0x202327,
  graphite = 0x303337,
  trim = 0x46494e,
  nickel = 0x868d94,
  clear = 0x314453,
  led = 0xc8d4d5,
  red = 0x8b3034;
const half = CYBERTRUCK.L / 2,
  peak = 0.52,
  cowl = 2.124,
  split = 0.194,
  start = 1.285,
  end = -0.798;
const belt = (z) => 1.195 - 0.052 * z;
const top = (z) => (z > peak ? 1.8558 - 0.349 * (z - peak) : 1.8558 + 0.157 * (z - peak));
const side = (s, z, y) => [s * (0.97 - 0.322 * (y - belt(z))), y, z];
const rail = (s, z) => side(s, z, top(z) - 0.028);
const pane = (s, z) => side(s, z, top(z) - 0.092);
const toe = (s, z) => side(s, z, belt(z) + 0.021);
const sides = [-1, 1];

// Broad horizon reflection rather than a painted clear coat. The three
// facets stay readable at low sun without a cube map or texture pass.
class Stainless extends T.MeshPhongMaterial {
  customProgramCacheKey() {
    return 'satin-ss-1';
  }
  onBeforeCompile(shader) {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 V=normalize(vViewPosition);
      vec3 R=inverseTransformDirection(reflect(-V,normal),viewMatrix);
      vec3 env=ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        env+=hemisphereLights[0].skyColor;
      #endif
      float up=smoothstep(-.155,.34,R.y);
      float band=1.-smoothstep(.0,.32,abs(R.y-.22));
      outgoingLight=.455*outgoingLight+env*diffuseColor.rgb*(.112+.158*up+.154*band+.051*R.x);
      #include <opaque_fragment>`
    );
  }
}

function fold(m) {
  // Face the reflective side out, including mirrored parts.
  const n = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3();
  return (p, q, r, t, c, dir = 1, axis = 'x') => {
    const f = n.fromArray(q).sub(a.fromArray(p)).cross(b.fromArray(r).sub(a));
    if (f[axis] * dir < 0) m.panel(p, t, r, q, c);
    else m.panel(p, q, r, t, c);
  };
}

// Split the side of a triangular panel opposite its apex. fold() can then
// wind it either way and both leading triangles have a real surface normal.
function wedge(face, s, apex, a, b, color) {
  face(apex, a, pt(a, b, 0.5), b, color, s);
}

function coach(m) {
  const { pen, box, bar, patch, steps } = m,
    face = fold(m);
  const roof = (s, z, u) => {
    const q = rail(s, z);
    return [q[0] * u, top(z) - 0.028 * u, z];
  };
  for (const s of sides) {
    const q = (...args) => face(...args, s);
    const upper = (...args) => face(...args, 1, 'y');
    const steelEdge = (z) => [s * 0.97, belt(z), z],
      bottom = (z) => [s * 0.947, 0.526, z];
    const join = (a, b) => {
      pen.bucket = 'paint';
      q(bottom(a), bottom(b), steelEdge(b), steelEdge(a), steel);
      q(bottom(a), bottom(b), [s * 0.928, 0.446, b], [s * 0.928, 0.446, a], bevel);
    };
    // Six-fold wheel arch, a true opening. Keep the tyre clear through
    // full lock and expose the inner return, not a painted-on aperture.
    for (const z of axles) {
      const lip = [
        [-0.612, 0.422],
        [-0.575, 0.672],
        [-0.365, 1.046],
        [0.365, 1.046],
        [0.575, 0.672],
        [0.612, 0.422],
      ];
      const cut = [
        [-0.515, 0.353],
        [-0.488, 0.624],
        [-0.301, 0.954],
        [0.301, 0.954],
        [0.488, 0.624],
        [0.515, 0.353],
      ];
      const band = (row, x) => row.map(([d, h]) => [s * x, h, z + d]);
      const outer = band(lip, 0.986),
        mid = band(cut, 1.0159),
        inside = band(cut, 0.694);
      const fill = band(lip, 0.961);
      for (let i = 0; i < 5; i++) {
        const j = i + 1;
        pen.bucket = 'paint';
        q(fill[i], fill[j], steelEdge(fill[j][2]), steelEdge(fill[i][2]), steel);
        pen.bucket = 'details';
        q(fill[i], fill[j], outer[j], outer[i], graphite);
        q(outer[i], outer[j], mid[j], mid[i], i === 2 ? 0x292b2f : rubber);
        q(mid[i], mid[j], inside[j], inside[i], black);
        q(inside[i], inside[j], [s * 0.693, 0.326, inside[j][2]], [s * 0.693, 0.326, inside[i][2]], black);
      }
      for (const d of sides) {
        const i = d === -1 ? 0 : 5,
          limit = d === 1 ? (z > 0 ? 2.695 : end) : z > 0 ? start : -2.744;
        pen.bucket = 'paint';
        q(fill[i], steelEdge(fill[i][2]), steelEdge(limit), bottom(limit), steel);
        pen.bucket = 'details';
        q(outer[i], mid[i], [s * 0.936, 0.342, limit], bottom(limit), rubber);
        q(fill[i], outer[i], bottom(limit), [s * 0.937, 0.454, limit], graphite);
      }
      const dir = Math.sign(z);
      box(s * 0.995, 0.674, z + dir * 0.532, 0.016, 0.028, 0.093, z > 0 ? 0xdf7a20 : 0x771e22, dir * 0.075);
    }
    pen.bucket = 'details';
    box(s * 0.904, 0.38, 0.15, 0.136, 0.123, 2.646, rubber);
    box(s * 0.968, 0.416, 0.15, 0.017, 0.019, 2.576, graphite);
    // Opening doors share the belt and the lower bright fold. The windows
    // stop short of the posts. No opaque body behind a moving door.
    for (const [lo, hi, index] of [
      [split, start, 1],
      [end, split, 3],
    ]) {
      pen.joint = index + (s < 0 ? 1 : 0);
      const l = lo + 0.004,
        h = hi - 0.004;
      join(l, h);
      const cuts = lo === split ? [l, peak, h] : [l, h];
      for (let i = 1; i < cuts.length; i++) {
        const a = cuts[i - 1],
          b = cuts[i];
        pen.bucket = 'glass';
        q(toe(s, a), pane(s, a), pane(s, b), toe(s, b), clear);
        pen.bucket = 'details';
        q(steelEdge(a), toe(s, a), toe(s, b), steelEdge(b), black);
        bar(toe(s, a), toe(s, b), 0.009, black, 5);
        bar(pane(s, a), pane(s, b), 0.01, black, 5);
      }
      pen.bucket = 'details';
      for (const [z, d] of [
        [l, 1],
        [h, -1],
      ]) {
        const a = toe(s, z),
          b = pane(s, z),
          w = (Math.abs(z - split) < 0.02 ? 0.042 : 0.018) * d;
        const shift = (p) => [p[0] + s * 0.005, p[1], p[2]];
        q(shift(a), shift(b), shift(pane(s, z + w)), shift(toe(s, z + w)), black);
        m.panel(bottom(z), steelEdge(z), [s * 0.854, belt(z) - 0.021, z], [s * 0.856, 0.537, z], graphite);
      }
      const z = (l + h) / 2,
        d = h - l - 0.012;
      box(s * 0.883, 0.815, z, 0.09, 0.554, d, rubber);
      box(s * 0.853, 0.947, z, 0.038, 0.219, d - 0.035, 0x414247);
      box(s * 0.831, 0.886, z - 0.014, 0.094, 0.063, d * 0.79, black);
      bar([s * 0.798, 0.91, z + 0.025], [s * 0.825, 1.064, z + 0.187], 0.027, graphite);
      box(s * 0.836, 1.062, z + 0.196, 0.042, 0.023, 0.114, nickel);
      box(s * 0.834, 1.097, z, 0.017, 0.008, d - 0.036, 0x5978a3);
      box(s * 0.859, 0.619, z, 0.087, 0.164, d * 0.812, black);
      box(s * 0.872, belt(z) - 0.066, z, 0.095, 0.084, d, graphite, 0.052);
    }
    pen.joint = 0;
    pen.bucket = 'details';
    for (const z of [end, split, start]) {
      q(bottom(z - 0.004), bottom(z + 0.004), steelEdge(z + 0.004), steelEdge(z - 0.004), black);
      const a = toe(s, z),
        b = pane(s, z);
      bar(a, b, 0.021, black);
      box(s * 0.895, 0.845, z, 0.081, 0.678, 0.038, graphite);
    }
    // Fixed triangular front quarter-light and single-piece A pillar.
    const tip = 2.017,
      point = side(s, tip, belt(tip) + 0.072);
    pen.bucket = 'glass';
    wedge(face, s, point, toe(s, start), pane(s, start), clear);
    pen.bucket = 'details';
    bar(toe(s, start), point, 0.007, black, 5);
    bar(pane(s, start), point, 0.009, black, 5);
    q(pane(s, end), rail(s, end), rail(s, peak), pane(s, peak), black);
    pen.bucket = 'paint';
    bar(rail(s, end), rail(s, peak), 0.009, edge, 6);
    bar(rail(s, peak), rail(s, cowl), 0.009, edge, 6);
    q(pane(s, peak), rail(s, peak), rail(s, start), pane(s, start), steel);
    q(pane(s, start), rail(s, start), rail(s, tip), point, steel);
    q(steelEdge(start), toe(s, start), point, steelEdge(tip), steel);
    q(steelEdge(tip), rail(s, tip), rail(s, cowl), steelEdge(cowl), steel);
    // Shallow folded hood, panoramic glass and tapered sail panels.
    upper(roof(s, cowl, 0), roof(s, cowl, 1), steelEdge(2.695), [0, 1.047, half], steel);
    wedge(face, s, rail(s, cowl), steelEdge(cowl), steelEdge(2.695), steel);
    q(rail(s, end), steelEdge(end), steelEdge(-2.744), [s * 0.969, 1.365, -2.744], steel);
    pen.bucket = 'details';
    const inRail = (z) => [s * 0.742, top(z) - 0.025, z];
    upper(rail(s, end), inRail(end), inRail(-2.744), [s * 0.969, 1.365, -2.744], graphite);
    bar(rail(s, end), [s * 0.969, 1.365, -2.744], 0.014, black, 6);
    for (const [a, b] of [
      [end, peak],
      [peak, cowl],
    ]) {
      const rim = (z, u) => roof(s, z, u);
      pen.bucket = 'glass';
      upper(rim(a, 0), rim(a, 0.948), rim(b, 0.948), rim(b, 0), a < 0 ? 0x1f303c : clear);
      pen.bucket = 'details';
      upper(rim(a, 0.948), rim(a, 1), rim(b, 1), rim(b, 0.948), black);
      for (const z of [a, b]) {
        const p = z + (z === a ? 1 : -1) * (z === cowl ? 0.059 : 0.029);
        const trimAt = (u, v) => {
          const a = rim(u, v);
          a[1] = Math.min(a[1] + 0.005, 1.8558);
          return a;
        };
        upper(trimAt(z, 0), trimAt(z, 0.95), trimAt(p, 0.95), trimAt(p, 0), black);
      }
    }
    pen.joint = s > 0 ? 1 : 2;
    wingMirror(m, 'cybertruck', s);
    pen.joint = 0;
  }
  pen.bucket = 'details';
  pen.bucket = 'paint'; // Solid undertray casts with the shell, not the trim.
  box(0, 0.389, 0.14, 1.813, 0.145, 2.669, black);
  box(0, 0.635, 1.912, 1.395, 0.438, 1.397, black);
  box(0, 0.557, -1.924, 1.376, 0.299, 1.414, black);
  pen.bucket = 'details';
  box(0, 1.061, 1.59, 1.732, 0.145, 0.844, rubber);
  // One oversized driver's-side blade, lifted off the glass.
  const blade = (z, u) => {
    const p = roof(1, z, u);
    p[1] += 0.015;
    return p;
  };
  bar(blade(2.055, 0.881), blade(0.679, 0.954), 0.012, black, 6);
  bar(blade(2.09, 0.841), blade(1.328, 0.904), 0.017, rubber, 6);
}

function fascias(m) {
  const { box, bar, pen, panel } = m,
    face = fold(m);
  // Continuous front light bar wraps the shallow V. Lower inset projectors
  // light the road independently of the upper signature.
  for (const s of sides) {
    const row = (u, y, d) => [s * u * 0.97, y + 0.008 * u, half - 0.14645 * u + d];
    const strip = (l, h, a, b, c, d) => face(row(l, a, d), row(h, a, d), row(h, b, d), row(l, b, d), c, 1, 'z');
    pen.bucket = 'paint';
    strip(0, 1, 0.68, 1.047, steel, -0.012);
    pen.bucket = 'details';
    strip(0, 1, 1.046, 1.051, edge, 0);
    strip(0, 1, 0.982, 1.046, black, -0.003);
    strip(0, 0.987, 1.001, 1.035, led, 0);
    strip(0.907, 0.987, 1.003, 1.032, 0xe2e9ea, 0.001);
    strip(0, 1, 0.647, 0.698, rubber, -0.007);
    strip(0, 1, 0.586, 0.651, black, -0.011);
    strip(0.606, 0.94, 0.597, 0.64, 0x7c8894, -0.008);
    for (let i = 0; i < 5; i++) strip(0.634 + i * 0.06, 0.684 + i * 0.06, 0.602, 0.631, led, -0.004);
    strip(0, 1, 0.432, 0.586, graphite, -0.025);
    strip(0, 0.57, 0.448, 0.559, black, -0.018);
    for (let i = 0; i < 4; i++) strip(0, 0.569, 0.454 + i * 0.027, 0.463 + i * 0.027, rubber, -0.013);
    strip(0.66, 0.815, 0.475, 0.535, black, -0.019);
    strip(0.677, 0.79, 0.49, 0.514, trim, -0.014);
    panel(row(0, 0.433, -0.024), row(1, 0.433, -0.024), [s * 0.823, 0.3163, 2.331], [0, 0.3163, 2.421], rubber);
    panel(row(1, 0.69, -0.011), row(1, 0.434, -0.023), [s * 0.946, 0.336, 2.477], [s * 0.946, 0.659, 2.534], rubber);
    // The corner of the composite bumper returns into the front flare.
    const rim = [s * 0.988, 0.651, 2.548],
      toe = [s * 0.982, 0.38, 2.56];
    panel(row(1, 0.664, -0.006), row(1, 0.442, -0.022), toe, rim, graphite);
    panel(row(1, 0.687, -0.012), row(1, 0.664, -0.006), rim, [s * 0.979, 0.677, 2.559], black);
    panel(row(1, 0.689, -0.012), row(1, 1.051, -0.012), [s * 0.969, 1.055, 2.695], [s * 0.948, 0.528, 2.695], graphite);
    // Rear corners, marker blocks, robust bumper and towing receiver.
    const p = (x, y) => [s * x, y, -2.789 + (x - 0.86) * 0.375];
    pen.bucket = 'paint';
    face(p(0.86, 0.606), p(0.86, 1.349), [s * 0.97, 1.365, -2.744], [s * 0.947, 0.526, -2.744], bevel, s);
    pen.bucket = 'details';
    box(s * 0.905, 1.304, -2.77, 0.126, 0.096, 0.071, black, 0, -s * 0.277);
    box(s * 0.908, 1.305, -2.811, 0.123, 0.067, 0.011, red, 0, -s * 0.277);
    box(s * 0.884, 0.514, -2.677, 0.177, 0.224, 0.266, rubber);
    box(s * 0.763, 0.523, -2.819, 0.313, 0.118, 0.026, graphite);
    box(s * 0.806, 0.543, -2.835, 0.184, 0.027, 0.009, 0x972e33);
    box(s * 0.492, 0.442, -2.814, 0.096, 0.051, 0.043, black);
    box(s * 0.249, 0.454, -2.82, 0.074, 0.044, 0.026, 0x90949c);
    for (let i = 0; i < 3; i++) box(s * (0.234 + 0.052 * i), 0.627, -2.761, 0.028, 0.008, 0.083, trim);
    bar([s * 0.298, 0.371, -2.283], [s * 0.414, 0.415, -2.678], 0.047, black, 6);
  }
  pen.bucket = 'details';
  box(0, 0.948, 2.835, 0.049, 0.023, 0.01, graphite);
  box(0, 0.948, 2.841, 0.015, 0.015, 0.0009, black);
  box(0, 0.502, -2.716, 1.739, 0.231, 0.224, rubber);
  box(0, 0.597, -2.698, 1.76, 0.041, 0.257, black);
  box(0, 0.487, -2.825, 0.371, 0.145, 0.019, black);
  box(0, 0.491, -2.837, 0.293, 0.11, 0.008, 0xb9babe);
  box(0, 0.361, -2.792, 0.097, 0.081, 0.098, graphite);
  box(0, 0.36, -2.84, 0.057, 0.057, 0.0029, black);
  pen.bucket = 'paint';
  box(0, 0.939, -2.735, 1.677, 0.617, 0.106, steel);
  pen.bucket = 'details';
  box(0, 1.301, -2.748, 1.695, 0.114, 0.117, black);
  box(0, 1.304, -2.812, 1.688, 0.027, 0.013, red);
  box(0, 1.353, -2.747, 1.715, 0.023, 0.13, rubber);
  box(0, 1.219, -2.791, 0.089, 0.026, 0.012, black);
  box(0, 0.644, -2.789, 1.68, 0.026, 0.008, bevel);
}

function vault(m) {
  const { pen, panel, bar, box } = m;
  // Recessed 1.852 m bed and a separate cabin backlight, not an opaque
  // block from door to tailgate.
  pen.bucket = 'details';
  pen.bucket = 'paint';
  box(0, 0.741, -1.7561, 1.53, 0.114, 1.8522, rubber);
  pen.bucket = 'details';
  box(0, 0.79, -0.782, 1.723, 0.889, 0.096, graphite);
  box(0, 1.338, -0.82, 1.454, 0.05, 0.036, black);
  box(0, 1.575, -0.799, 1.475, 0.092, 0.084, black);
  box(0, 1.581, -0.848, 0.494, 0.02, 0.014, red);
  box(0, 0.984, -2.675, 1.501, 0.527, 0.013, graphite);
  pen.bucket = 'glass';
  fold(m)([-0.709, 1.209, -0.791], [0.709, 1.209, -0.791], [0.702, 1.548, -0.791], [-0.702, 1.548, -0.791], clear, -1, 'z');
  pen.bucket = 'details';
  for (let i = -9; i <= 9; i++) {
    const x = i * 0.074;
    box(x, 0.803, -1.756, 0.042, 0.013, 1.821, graphite);
    box(x, 1.038, -2.665, 0.038, 0.401, 0.009, rubber);
    box(x, 1.005, -0.837, 0.046, 0.367, 0.015, rubber);
  }
  for (const s of sides) {
    bar([s * 0.727, 1.149, -0.782], [s * 0.727, 1.569, -0.782], 0.041, black, 5);
    panel(
      [s * 0.743, 0.749, -2.691],
      [s * 0.743, 0.749, -0.815],
      [s * 0.742, top(end) - 0.025, end],
      [s * 0.742, top(-2.744) - 0.025, -2.744],
      graphite
    );
    box(s * 0.719, 1.19, -1.767, 0.056, 0.076, 1.871, rubber);
    box(s * 0.686, 1.211, -1.767, 0.013, 0.014, 1.813, nickel);
    box(s * 0.688, 0.903, axles[1], 0.079, 0.237, 0.879, rubber);
    for (const d of sides) {
      box(s * 0.695, 0.908, axles[1] + d * 0.461, 0.091, 0.224, 0.169, graphite, d * -0.76);
      const z = -1.748 + d * 0.798;
      box(s * 0.729, 0.898, z, 0.033, 0.108, 0.148, black);
      bar([s * 0.708, 0.864, z - 0.036], [s * 0.708, 0.864, z + 0.036], 0.007, nickel, 6);
      box(s * 0.736, 1.112, z, 0.024, 0.032, 0.098, 0xbabfbe);
    }
  }
}

// A rolling template with two faces, seven broad aero petals, a faceted
// rubber shoulder and staggered tread blocks.
function rolling(m) {
  const { pen, cylinder, alongX, box, patch, steps } = m;
  pen.bucket = 'wheel';
  pen.joint = 0;
  const circle = steps(40, 0, Math.PI * 2);
  const point = (x, r, a) => [x, r * Math.cos(a), r * Math.sin(a)];
  patch(
    [
      [-0.119, 0.261],
      [-0.128, 0.293],
      [-0.131, 0.351],
      [-0.119, 0.405],
      [-0.102, 0.427],
      [-0.084, 0.44],
      [0.084, 0.44],
      [0.102, 0.427],
      [0.119, 0.405],
      [0.131, 0.351],
      [0.128, 0.293],
      [0.119, 0.261],
    ],
    circle,
    ([x, r], a) => point(x, r, a),
    0x1c1d21,
    true
  );
  // Recess the backing disc at the hub rather than plugging the inboard opening.
  cylinder(0.283, 0.064, 28, black, 0.0855, 0, 0, alongX);
  patch([-0.126, 0.054], circle, (x, a) => point(x, 0.258, a), graphite);
  for (const s of sides) {
    const ring = (w, r, start, end, col) =>
      patch(
        [
          [s * w, r],
          [s * start, end],
        ],
        circle,
        ([x, r], a) => point(x, r, a),
        col,
        s < 0
      );
    ring(0.118, 0.277, 0.126, 0.258, trim);
    ring(0.13, 0.331, 0.132, 0.337, graphite);
    ring(0.131, 0.359, 0.129, 0.367, rubber);
    for (let i = 0; i < 35; i++) {
      const a = (2 * Math.PI * (i + s * 0.21)) / 35;
      box(s * 0.093, 0.413 * Math.cos(a), 0.413 * Math.sin(a), 0.069, 0.024, 0.046, rubber, a, s * 0.19, -s * 0.392);
    }
    if (s < 0) continue;
    cylinder(0.082, 0.031, 14, rubber, s * 0.125, 0, 0, alongX);
    cylinder(0.045, 0.006, 14, graphite, s * 0.142, 0, 0, alongX);
    const face = fold(m);
    for (let i = 0; i < 7; i++) {
      const a = (2 * Math.PI * i) / 7;
      for (const d of sides) {
        const p = point(0.14 * s, 0.062, a),
          q = point(0.146 * s, 0.236, a),
          r = point(0.13 * s, 0.263, a + 0.344 * d);
        const t = point(0.127 * s, 0.175, a + 0.39 * d),
          u = point(0.134 * s, 0.067, a + 0.448 * d);
        face(p, q, r, u, d === 1 ? 0x44474a : 0x373a3e, s);
        face(r, t, u, pt(u, r, 0.42), rubber, s);
        face(q, r, point(0.134 * s, 0.309, a + 0.31 * d), point(0.138 * s, 0.314, a), graphite, s);
      }
    }
  }
}

function interior(m) {
  const { pen, box, stamp, patch, steps, bar, cylinder } = m;
  pen.bucket = 'details';
  const pads = new Map();
  function pad(x, y, z, w, h, d, c, r = 0.025, rx = 0) {
    const key = [w, h, d, r].join(':');
    if (!pads.has(key)) {
      const g = new RoundedBoxGeometry(w, h, d, 1, r);
      g.deleteAttribute('uv');
      pads.set(key, mergeVertices(g));
      g.dispose();
    }
    stamp(pads.get(key), c, x, y, z, rx);
  }
  const seats = [],
    wheel = { x: 0.42, y: 1.108, z: 0.754, r: 0.181 };
  const piping = 0x6a7178,
    hide = 0x36383d,
    ivory = 0xdadad6;
  // Two individual buckets and a three-place bench. The centre passenger
  // walks to the rear kerbside door, not a fictitious fifth hinge.
  for (const [i, x] of [0.42, -0.42, 0.537, 0, -0.537].entries()) {
    const row = +(i >= 2),
      back = row ? -0.547 : 0.211,
      top = row ? 0.732 : 0.758;
    const side = x > 0 ? 1 : -1,
      w = row ? 0.507 : 0.536;
    seats.push({
      role: i === 0 ? 'driver' : 'passenger',
      row,
      side,
      x,
      top,
      back,
      front: back + 0.44,
      room: row ? 0.514 : 0.55,
      tilt: -0.137,
      lining: row ? 1.598 : 1.731,
      floor: 0.497,
      carDoor: true,
      doorIndex: [0, 1, 2, 3, 3][i],
      soleSlack: 0,
      wallIn: 0.336,
      toeStop: row ? 0.244 : 1.34,
      kneeStop: row ? 0.098 : 0.962,
      carHalfWidth: CYBERTRUCK.W / 2,
      carHalfLength: half,
      ...(i === 0 && { wheel }),
    });
    box(x, 0.58, back + 0.212, w - 0.073, 0.151, 0.381, black);
    pad(x, top - 0.064, back + 0.19, w, 0.128, 0.493, hide, 0.053);
    pad(x, top + 0.238, back - 0.083, w, 0.546, 0.136, hide, 0.063, -0.135);
    pad(x, top + 0.612, back - 0.147, 0.284, 0.214, 0.132, graphite, 0.058, -0.136);
    box(x, top + 0.624, back - 0.078, 0.222, 0.006, 0.006, piping);
    for (const s of sides) {
      pad(x + s * (w / 2 - 0.052), top + 0.248, back - 0.038, 0.097, 0.469, 0.126, rubber, 0.044, -0.136);
      bar([x + s * 0.156, top + 0.061, back + 0.013], [x + s * 0.156, top + 0.446, back - 0.039], 0.003, piping, 5);
      bar([x + s * 0.186, top + 0.005, back + 0.062], [x + s * 0.186, top + 0.007, back + 0.379], 0.003, piping, 5);
      box(x + s * 0.067, top + 0.519, back - 0.122, 0.013, 0.09, 0.013, nickel);
    }
    box(x - side * 0.206, top + 0.009, back + 0.061, 0.035, 0.058, 0.042, black);
    box(x - side * 0.206, top + 0.041, back + 0.061, 0.021, 0.006, 0.027, 0x9c2d29);
  }
  box(0, 0.47, 0.37, 1.75, 0.054, 2.157, 0x222429);
  // Cross-cabin blade of light trim, continuous vent and flush column.
  box(0, 0.913, 1.367, 1.706, 0.427, 0.49, graphite);
  box(0, 1.114, 1.499, 1.752, 0.123, 1.017, rubber, 0.034);
  box(0, 1.111, 1.096, 1.683, 0.122, 0.207, ivory);
  box(0, 1.176, 1.08, 1.697, 0.017, 0.184, 0x617ec9);
  box(0, 1.2, 1.162, 1.701, 0.023, 0.316, rubber);
  box(0, 1.018, 1.081, 1.674, 0.061, 0.209, black);
  for (let i = 0; i < 3; i++) box(0, 1.011 + i * 0.011, 0.973, 1.643, 0.003, 0.014, trim);
  box(0, 0.899, 1.111, 1.662, 0.159, 0.236, graphite);
  box(0, 1.201, 1.599, 0.442, 0.016, 0.153, graphite);
  for (let j = 0; j < 10; j++) box(0, 1.21, 1.54 + 0.013 * j, 0.412, 0.005, 0.005, black);
  m.mirrorMount(0.915, [1.641, 0.838], black);
  pad(0, 1.619, 0.825, 0.258, 0.078, 0.042, black, 0.019);
  box(0, 1.619, 0.802, 0.235, 0.058, 0.006, 0x78818b);
  // Floating 18.5 inch display and bridge console. No instrument binnacle.
  pad(0, 1.058, 0.875, 0.424, 0.262, 0.044, black, 0.019);
  box(0, 1.058, 0.852, 0.4, 0.236, 0.005, 0x142131);
  pad(0, 0.708, 0.537, 0.317, 0.219, 0.803, graphite);
  pad(0, 0.829, 0.323, 0.306, 0.092, 0.382, rubber);
  box(0, 0.824, 0.707, 0.287, 0.018, 0.359, black);
  for (const s of sides) {
    const q = new T.Quaternion();
    cylinder(0.059, 0.014, 16, nickel, 0.069 * s, 0.836, 0.609, q);
    cylinder(0.053, 0.017, 16, black, 0.069 * s, 0.839, 0.609, q);
    box(s * 0.068, 0.866, 0.796, 0.122, 0.018, 0.161, trim, -0.383);
  }
  box(0, 0.771, 0.122, 0.266, 0.148, 0.023, black);
  box(0, 0.77, 0.109, 0.243, 0.125, 0.007, 0x263440);
  bar([wheel.x, 0.989, 1.091], [wheel.x, wheel.y, wheel.z], 0.058, black, 12);
  for (const s of sides) box(wheel.x + s * 0.093, 0.571, 1.237, 0.084, 0.121, 0.029, rubber, -0.51);
  pen.joint = 5;
  const halfArc = steps(48, 0, Math.PI * 2),
    power = (n) => Math.sign(n) * Math.abs(n) ** 0.575;
  patch(
    halfArc,
    steps(8, 0, Math.PI * 2),
    (a, b) => {
      const dx = power(Math.cos(a)),
        dy = power(Math.sin(a));
      return [
        wheel.x + dx * (0.182 + 0.018 * Math.cos(b)),
        wheel.y + dy * (0.148 + 0.018 * Math.cos(b)),
        wheel.z + 0.027 * dy + 0.018 * Math.sin(b),
      ];
    },
    0x191b1f
  );
  pad(wheel.x, wheel.y - 0.007, wheel.z, 0.213, 0.119, 0.067, rubber, 0.03);
  for (const s of sides) {
    box(wheel.x + s * 0.126, wheel.y - 0.005, wheel.z, 0.091, 0.061, 0.041, black);
    box(wheel.x + s * 0.127, wheel.y - 0.003, wheel.z - 0.024, 0.027, 0.018, 0.009, nickel);
    bar(
      [wheel.x + s * 0.07, wheel.y - 0.142, wheel.z - 0.026],
      [wheel.x + s * 0.024, wheel.y - 0.04, wheel.z],
      0.018,
      rubber
    );
    box(wheel.x + s * 0.139, wheel.y - 0.042, wheel.z - 0.008, 0.06, 0.005, 0.011, nickel);
  }
  box(wheel.x, wheel.y + 0.001, wheel.z - 0.035, 0.084, 0.006, 0.003, nickel);
  pen.joint = 0;
  return {
    seats,
    motion: carMotion(0.952, start, split, wheel.x, wheel.y, wheel.z),
    cockpit: {
      name: 'Cybertruck',
      kind: 'cybertruck',
      eye: [wheel.x, 1.49, 0.273],
      aim: [wheel.x, 1.243, 2.83],
      panels: [{ type: 'cybertruck', x: 0, y: 1.058, z: 0.847, w: 0.394, h: 0.231 }],
    },
  };
}

function distant(m) {
  const { pen, patch, steps, box, cylinder, alongX } = m,
    face = fold(m);
  pen.bucket = 'far';
  pen.joint = 1;
  for (const s of sides) {
    const profile = [-2.793, end, peak, cowl, 2.706],
      corner = [s * 0.971, 1.059, 2.706];
    patch(
      profile,
      [0, 1, 2, 3],
      (z, i) =>
        [
          [s * 0.89, 0.355, z],
          [s * 0.957, 0.523, z],
          [s * 0.97, belt(z), z],
          z > cowl ? corner : toe(s, z),
        ][i],
      steel
    );
    patch([end, peak, cowl], [0, 1, 2], (z, i) => [toe(s, z), rail(s, z), [0, top(z), z]][i], 0x20333f);
    m.panel(rail(s, cowl), [0, top(cowl), cowl], [0, 1.057, half], corner, steel);
    wedge(face, s, rail(s, cowl), toe(s, cowl), corner, steel);
    m.panel(rail(s, end), toe(s, end), [s * 0.97, 1.34, -2.791], [s * 0.968, 1.363, -2.791], steel);
    for (const z of axles) {
      const pts = [
        [-0.603, 0.386],
        [-0.346, 1.021],
        [0.346, 1.021],
        [0.603, 0.386],
      ];
      patch(pts, [0.961, 1.013], ([dz, y], x) => [x * s, y, z + dz], black);
      patch(pts, [0, 1], ([dz, y], t) => [1.013 * s, mix(0.372, y, t), z + dz], rubber);
      cylinder(radius, 0.255, 12, black, (s * track) / 2, radius, z, alongX);
      cylinder(0.295, 0.022, 7, trim, s * 1.021, radius, z, alongX);
    }
    box(s * 0.482, 0.799, 2.711, 0.986, 0.436, 0.116, steel, 0, s * 0.139);
    box(s * 0.482, 1.015, 2.77, 0.974, 0.043, 0.035, led, 0, s * 0.139);
  }
  box(0, 0.937, -2.75, 1.846, 0.64, 0.117, steel);
  box(0, 1.312, -2.79, 1.901, 0.063, 0.068, red);
  box(0, 1.178, -1.75, 1.74, 0.066, 1.957, black);
  box(0, 0.472, -2.692, 1.872, 0.262, 0.249, rubber);
  box(0, 0.495, 2.601, 1.88, 0.271, 0.305, rubber);
  pen.joint = 0;
}

export function buildCybertruck() {
  const m = createCarMesh();
  coach(m);
  fascias(m);
  vault(m);
  rolling(m);
  const cabin = interior(m);
  distant(m);
  const lamps = { front: sides.map((s) => [s * 0.754, 0.622, 2.72]), rear: sides.map((s) => [s * 0.849, 1.304, -2.811]) };
  const a = finishCoach(m, {
    type: 'suv',
    label: 'Cybertruck',
    model: 'Cybertruck',
    axles,
    track,
    radius,
    size: [CYBERTRUCK.W, CYBERTRUCK.H, CYBERTRUCK.L],
    fixed: true,
    cabin,
    lamps,
    beamLength: 9.5,
  });
  const paint = a.parts[0];
  paint.material = new Stainless().copy(paint.material);
  paint.material.shininess = 19;
  paint.material.specular.setHex(0x252629);
  return a;
}
