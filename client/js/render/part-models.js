// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Original catalogue models. A single indexed batch per display keeps the
// gallery inexpensive; inspection uses smooth castings and much finer tooling.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { stock, glows, carSpec, brakeColour, castingSize } from '../../../shared/garage.js';
import { foundation } from './garage-car.js';
import { bodyKit, hasOutlet } from './garage-kits.js';
import { castingGeometry } from './race-brakes.js';
import { wheelFor } from './garage-wheels.js';
const tau = 2 * Math.PI,
  pi = Math.PI,
  X = pi / 2,
  steel = 0x9aa6b0,
  alloy = 0xd1d8db,
  chrome = 0xf2f6f6,
  iron = 0x464f57,
  graphite = 0x242932,
  rubber = 0x14171c,
  black = 0x090b0f,
  red = 0xd5331c,
  brass = 0xd69a42,
  copper = 0xb8622c,
  blue = 0x245694;
const sides = [-1, 1],
  V = (...p) => new T.Vector3(...p);
export function partGeometry(row, close = true, spec = carSpec('z32'), build = stock(spec)) {
  const { asset: k, n = 1 } = row;
  const pos = [],
    norm = [],
    idx = [],
    rgb = [];
  const C = new T.Color();
  // Anodised hardware and machined reliefs identify the alternate sets.
  const hardware = [steel, alloy, brass, 0x477792, 0x9e5140, 0x94744a, 0x45424f][n];
  const N = k === 'turbo' ? (close ? 56 : 19) : close ? 64 : 22;

  function add(g, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    const { position: p, normal: a, color: b } = g.attributes,
      start = pos.length / 3;
    C.set(c);
    for (let i = 0; i < p.count; i++) {
      pos.push(x + p.getX(i), y + p.getY(i), z + p.getZ(i));
      norm.push(a.getX(i), a.getY(i), a.getZ(i));
      if (b) rgb.push(b.getX(i), b.getY(i), b.getZ(i));
      else rgb.push(C.r, C.g, C.b);
    }
    const indices = g.index?.array;
    for (let i = 0; i < (indices?.length || p.count); i++) idx.push(start + (indices ? indices[i] : i));
    g.dispose();
  }
  const block = (c, x, y, z, w, h, d, r = 0, rz = 0, ry = 0) =>
    add(r ? new RoundedBoxGeometry(w, h, d, close ? 2 : 1, r) : new T.BoxGeometry(w, h, d), c, x, y, z, 0, ry, rz);
  const axis = (c, x, y, z, r, h, segments = N, ry = 0, rx = 0, rt = r) =>
    add(new T.CylinderGeometry(rt, r, h, segments), c, x, y, z, X + rx, ry);
  const ring = (c, x, y, z, r, t, ry = 0, rx = 0) =>
    add(new T.TorusGeometry(r, t, close ? 12 : 6, N), c, x, y, z, rx, ry);
  const profile = (c, x, y, z, points, ry = 0, rx = 0) =>
    add(
      new T.LatheGeometry(
        points.map((p) => new T.Vector2(...p)),
        N
      ),
      c,
      x,
      y,
      z,
      X + rx,
      ry
    );
  const pipe = (c, path, r, steps = 22) =>
    add(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(path.map((p) => V(...p))),
        close ? steps : Math.max(5, Math.ceil(steps * 0.52)),
        r,
        close ? 16 : 7,
        false
      ),
      c
    );
  function radial(n, fn, offset = 0) {
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n + offset;
      fn(Math.cos(a), Math.sin(a), a, i);
    }
  }
  const bolts = (x, y, z, r, n, t, c = chrome) =>
    radial(
      n,
      (a, b) => {
        axis(iron, x + a * r, y + b * r, z, t * 1.28, t * 0.33, 10);
        axis(c, x + a * r, y + b * r, z + t * 0.51, t, t * 0.88, 6);
        if (close) axis(iron, x + a * r, y + b * r, z + t * 0.964, t * 0.475, t * 0.06, 6);
      },
      pi / n
    );
  function surface(c, nu, nv, fn) {
    const coords = [],
      faces = [];
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        coords.push(...fn(i / nu, j / nv));
        if (i < nu && j < nv) {
          const a = i * (nv + 1) + j,
            b = a + nv + 1;
          faces.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    add(g, c);
  }
  // A tapered spiral blends tangentially into the outlet. The compressor
  // face is hollow, with staggered short and full-length swept blades.
  function volute(z, c, R, hand) {
    const curve = (u) => {
      const a = X + hand * (1 - u) * tau * 0.98,
        r = R * (0.658 + 0.212 * u);
      return [r * Math.cos(a), r * Math.sin(a), z];
    };
    surface(c, close ? 104 : 40, close ? 24 : 9, (u, v) => {
      const [x, y] = curve(u),
        a = Math.atan2(y, x),
        t = (0.123 + 0.206 * u) * R,
        b = v * tau;
      return [x + t * Math.cos(b) * Math.cos(a), y + t * Math.cos(b) * Math.sin(a), z + t * Math.sin(b)];
    });
    const h = 0.87 * R;
    // Tangent runner meets the spiral flush, with an open machined outlet.
    profile(
      c,
      0,
      h,
      z,
      [
        [0.056, -0.008],
        [0.325 * R, -0.008],
        [0.329 * R, 0.021],
        [0.247 * R, 1.13 * R],
        [0.208 * R, 1.13 * R],
        [0.174 * R, 0.782 * R],
        [0.056, -0.008],
      ],
      X * hand
    );
    profile(
      alloy,
      hand * 1.12 * R,
      h,
      z,
      [
        [0.202 * R, -0.04],
        [0.259 * R, -0.04],
        [0.271 * R, 0.005],
        [0.266 * R, 0.064],
        [0.212 * R, 0.074],
        [0.202 * R, 0.02],
      ],
      X * hand
    );
    axis(black, 0.911 * R * hand, h, z, 0.19 * R, 0.009, N, X);
    ring(iron, 0, 0, z - 0.104, R * 0.666, R * 0.065);
  }
  if (k === 'twins') {
    // Show the two banks together without sacrificing the impeller details.
    const single = partGeometry({ asset: 'turbo', n }, close, spec, build);
    add(single.clone(), steel, -0.565, 0, 0.01, 0, 0.12);
    add(single, steel, 0.565, 0, -0.01, 0, -0.12);
  } else if (k === 'turbo') {
    volute(0.22, n > 2 ? hardware : steel, 1, 1);
    volute(-0.716, 0x805847, 0.89, -1);
    axis(iron, 0, 0, -0.206, 0.572, 0.69);
    axis(steel, 0, 0, -0.148, 0.614, 0.083);
    axis(graphite, 0, 0, -0.776, 0.607, 0.358);
    bolts(0, 0, -0.99, 0.497, 8, 0.045);
    profile(iron, 0, 0, -0.87, [
      [0.29, -0.02],
      [0.48, -0.042],
      [0.428, -0.164],
      [0.418, -0.285],
      [0.45, -0.303],
      [0.45, -0.352],
      [0.316, -0.352],
      [0.29, -0.02],
    ]);
    axis(black, 0, 0, -0.914, 0.305, 0.015);
    profile(alloy, 0, 0, 0, [
      [0.43, 0.114],
      [0.731, 0.109],
      [0.822, 0.178],
      [0.823, 0.286],
      [0.796, 0.361],
      [0.67, 0.471],
      [0.594, 0.59],
      [0.591, 0.848],
      [0.64, 0.865],
      [0.637, 0.937],
      [0.57, 0.957],
      [0.523, 0.92],
      [0.485, 0.808],
      [0.467, 0.31],
    ]);
    profile(iron, 0, 0, 0, [
      [0.45, 0.232],
      [0.477, 0.236],
      [0.492, 0.784],
      [0.454, 0.771],
      [0.45, 0.232],
    ]);
    ring(chrome, 0, 0, 0.827, 0.586, 0.022);
    ring(steel, 0, 0, 0.682, 0.594, 0.014);
    axis(black, 0, 0, 0.334, 0.469, 0.034);
    bolts(0, 0, 0.393, 0.738, 10, 0.036);
    radial([14, 14, 18, 16, 12, 17, 15][n], (_, __, angle, i) => {
      surface(i % 2 ? steel : chrome, close ? 19 : 6, close ? 8 : 3, (u, v) => {
        const t = (i % 2 ? 0.24 : 0) + (i % 2 ? 0.76 : 1) * u;
        const r = 0.089 + t * 0.365,
          a = angle + 0.737 * t - 0.487 * v * (1 - t * 0.43);
        return [r * Math.cos(a), r * Math.sin(a), 0.372 + 0.115 * u + (0.389 - 0.207 * t) * v];
      });
    });
    axis(alloy, 0, 0, 0.591, 0.118, 0.401, 24, 0, 0, 0.076);
    axis(brass, 0, 0, 0.823, 0.089, 0.09, 6);
    axis(iron, 0, 0, 0.877, 0.038, 0.026, 16);
    block(iron, 0.172, -0.425, -0.198, 0.513, 0.319, 0.432, 0.046);
    axis(brass, 0.48, -0.427, -0.14, 0.115, 0.145, 6, X);
    axis(brass, -0.86, -0.472, -0.14, 0.167, 0.552, 24);
    axis(steel, -0.86, -0.472, 0.085, 0.2, 0.052);
    axis(brass, -0.532, -0.561, 0.404, 0.072, 0.117, 6);
    pipe(
      chrome,
      [
        [-0.86, -0.47, 0.11],
        [-0.954, -0.652, 0.284],
        [-0.872, -0.84, 0.42],
        [-0.658, -0.726, 0.525],
        [-0.532, -0.561, 0.422],
      ],
      0.034
    );
    pipe(
      graphite,
      [
        [0.53, -0.427, -0.14],
        [0.865, -0.6, -0.1],
        [0.95, -0.57, 0.25],
        [0.833, -0.416, 0.32],
      ],
      0.042
    );
    // Cast hot-side throat extends into the scroll. Its flange is drilled
    // on the underside; a gusset joins the actuator can to the housing.
    block(0x805847, -0.08, -0.778, -0.715, 0.722, 0.522, 0.429, 0.076);
    block(iron, -0.045, -1.023, -0.725, 1.15, 0.144, 0.636, 0.028);
    block(black, -0.045, -1.098, -0.725, 0.636, 0.012, 0.373);
    block(steel, -0.045, -1.105, -0.725, 0.038, 0.012, 0.381);
    block(iron, -0.649, -0.434, -0.226, 0.489, 0.139, 0.098, 0, 0.204);
    if (close) {
      for (const j of sides) {
        block(0x805847, j * 0.333 - 0.061, -0.792, -0.722, 0.104, 0.352, 0.276, 0, j * 0.177);
        axis(iron, j * 0.411, -0.938, -0.941, 0.058, 0.064, 6, 0, X);
      }
      block(steel, -0.738, -0.437, -0.905, 0.304, 0.069, 0.051, 0, 0.25);
      axis(steel, -0.604, -0.407, -0.827, 0.059, 0.208, 8);
    }
    for (const s of sides)
      for (const t of sides) axis(chrome, 0.411 * s, -1.096, -0.725 + 0.21 * t, 0.048, 0.067, 6, 0, X);
    if (n === 2) {
      ring(blue, 0, 0, 0.639, 0.598, 0.034);
      ring(iron, 0, 0, 0.599, 0.599, 0.014);
      axis(blue, 0.894, 0.87, 0.22, 0.289, 0.252, 32, X);
      for (const t of [0.795, 0.998]) ring(alloy, t, 0.87, 0.22, 0.29, 0.019, X);
    }
    if (close) {
      // Wastegate capsule, crimped seam and actuator rod.
      axis(iron, -0.87, -0.47, -0.552, 0.048, 0.555, 12);
      axis(steel, -0.87, -0.47, -0.753, 0.028, 0.492, 16);
      axis(brass, -0.87, -0.47, -0.894, 0.06, 0.073, 6);
      ring(chrome, -0.86, -0.472, -0.129, 0.172, 0.013);
      ring(steel, -0.86, -0.472, -0.354, 0.174, 0.017);
      axis(brass, -0.86, -0.472, 0.114, 0.067, 0.079, 6);
      // Oil line, V band and clamp screw.
      ring(alloy, 0, 0, -0.26, 0.574, 0.042);
      block(steel, 0.585, 0.18, -0.257, 0.096, 0.184, 0.121, 0.022, -0.25);
      axis(graphite, 0.583, 0.167, -0.255, 0.027, 0.249, 12, 0, -X);
      axis(brass, 0.584, 0.29, -0.255, 0.047, 0.065, 6, 0, -X);
    }
  } else if (k === 'supercharger') {
    block(n === 6 ? hardware : steel, 0, 0, -0.11, 1.86, 1.175, 1.91, 0.286);
    for (const j of sides) {
      axis(alloy, j * 0.417, 0, 0.824, 0.534, 0.22);
      axis(iron, j * 0.417, 0, 0.943, 0.472, 0.046);
      axis(steel, j * 0.417, 0, 0.983, 0.414, 0.049);
      bolts(j * 0.417, 0, 0.999, 0.365, 9, 0.032);
      axis(chrome, j * 0.417, 0, 1.029, 0.218, 0.108);
      axis(iron, j * 0.417, 0, 1.13, 0.104, 0.121, 8);
      for (let i = 0; i < 9; i++) block(alloy, j * 0.914, 0, -0.911 + i * 0.183, 0.072, 0.746, 0.064, 0.028);
      for (let i = 0; i < 3; i++) block(alloy, j * 0.61, 0.53, -0.834 + i * 0.57, 0.075, 0.152, 0.09, 0.024);
    }
    for (let i = -4; i <= 4; i++) block(alloy, 0.143 * i, 0.594, -0.051, 0.075, 0.095, 1.746, 0.025);
    block(graphite, 0, -0.575, -0.144, 2.147, 0.115, 2.107, 0.042);
    block(iron, 0, 0.683, -0.543, 1.033, 0.12, 0.699, 0.047);
    block(black, 0, 0.752, -0.541, 0.913, 0.024, 0.57, 0.012);
    for (let i = 0; i < 9; i++) block(steel, -0.408 + i * 0.102, 0.776, -0.542, 0.027, 0.032, 0.535);
    axis(graphite, -0.417, 0, 1.23, 0.186, 0.42);
    for (let i = 0; i < 8; i++)
      axis(i % 2 ? iron : black, -0.417, 0, 1.336 + i * 0.033, 0.333 + (i % 2) * 0.032, 0.036, 34);
    bolts(-0.417, 0, 1.59, 0.174, 5, 0.029);
    axis(chrome, -0.417, 0, 1.601, 0.102, 0.072, 6);
    for (const side of sides) {
      block(iron, 0.939 * side, 0.023, -0.153, 0.045, 0.294, 1.056, 0.014);
      block(red, 0.965 * side, 0.01, -0.314, 0.016, 0.169, 0.518, 0.006);
      for (const i of [-1, 0, 1]) block(chrome, 0.968 * side, 0.013, 0.129 + i * 0.112, 0.018, 0.17, 0.056);
      for (let i = -2; i <= 2; i++) axis(steel, side * 0.977, -0.492, i * 0.417 - 0.139, 0.039, 0.06, 6, 0, X);
      radial(8, (a, b) => {
        const x = side * 0.411 + a * 0.325,
          y = b * 0.325;
        axis(alloy, x, y, -1.141, 0.041, 0.047, 6);
        if (close) axis(black, x, y, -1.167, 0.017, 0.009, 6);
      });
      axis(iron, side * 0.411, 0, -1.172, 0.103, 0.039, 12);
      axis(graphite, side * 0.411, 0, -1.194, 0.051, 0.012, 6);
      axis(iron, side * 0.411, 0, -1.071, 0.404, 0.099);
      axis(steel, side * 0.411, 0, -1.131, 0.219, 0.057);
    }
    for (let i = 0; i < 6; i++) ring(steel, -0.417, 0, 1.37 + 0.037 * i, 0.345, 0.006);
  } else if (k === 'brakes' || k === 'caliper' || k === 'caliperPaint') {
    const setup = { ...build, [k]: n };
    const kit = setup.brakes || 0;
    const rotor = kit === 2 ? 0x626871 : 0xb7bfc4;
    axis(graphite, 0, 0, 0, 0.959, 0.165);
    radial(close ? 64 : 32, (_, __, a) =>
      block(steel, 0.931 * Math.cos(a), 0.931 * Math.sin(a), 0, 0.121, 0.032, 0.127, 0, a + 0.262)
    );
    for (const j of sides) {
      axis(rotor, 0, 0, j * 0.088, 1, 0.072);
      ring(steel, 0, 0, j * 0.124, 0.995, 0.007);
      ring(iron, 0, 0, j * 0.125, 0.51, 0.008);
      if (close) for (let t = 0; t < 6; t++) ring(0x939ca4, 0, 0, j * 0.125, 0.574 + t * 0.067, 0.0025);
      radial(close ? 23 : 14, (x, y, a) => {
        for (let i = 0; i < 4; i++) {
          const r = 0.59 + i * 0.108;
          axis(inkColor(), r * Math.cos(a + 0.056 * i), r * Math.sin(a + 0.056 * i), j * 0.126, 0.021, 0.009, 8);
        }
      });
    }
    function inkColor() {
      return kit === 2 ? black : iron;
    }
    axis(iron, 0, 0, -0.136, 0.5, 0.078);
    axis(steel, 0, 0, -0.172, 0.391, 0.039);
    axis(black, 0, 0, -0.194, 0.163, 0.016);
    radial(5, (x, y) => axis(black, x * 0.296, y * 0.296, -0.195, 0.057, 0.016, 16));
    if (close) {
      ring(chrome, 0, 0, -0.196, 0.177, 0.009);
      radial(12, (x, y) => axis(steel, x * 0.456, y * 0.456, -0.184, 0.03, 0.043, 6));
    }
    axis(iron, 0, 0, 0.171, 0.509, 0.112);
    axis(graphite, 0, 0, 0.235, 0.403, 0.093);
    bolts(0, 0, 0.241, 0.456, 12, 0.029, brass);
    radial(5, (x, y) => axis(black, x * 0.296, y * 0.296, 0.283, 0.057, 0.027, 16));
    ring(chrome, 0, 0, 0.286, 0.186, 0.012);
    axis(iron, 0, 0, 0.251, 0.176, 0.078);
    axis(black, 0, 0, 0.295, 0.145, 0.013);
    // The parts counter shows both banks straddling the full-size ventilated disc.
    const casting = castingGeometry(castingSize(setup), brakeColour(spec.model, setup));
    casting.scale(1 / 0.18, 1 / 0.18, 1 / 0.18);
    add(casting, steel, 0, 0, 0, 0, -X);
  } else if (k === 'suspension') {
    axis(iron, 0, 0, 0, 0.142, 2.36, 32, 0, -X);
    axis(chrome, 0, 0.836, 0, 0.093, 0.87, 32, 0, -X);
    for (let i = 0; i < (close ? 26 : 10); i++)
      ring(steel, 0, -1.086 + i * (close ? 0.031 : 0.08), 0, 0.149, 0.012, 0, X);
    for (const j of [-0.462, -0.36, 0.934, 1.063]) {
      axis(j < 0 ? brass : graphite, 0, j, 0, 0.324, 0.087, 32, 0, X);
      ring(alloy, 0, j + 0.047, 0, 0.288, 0.013, 0, X);
    }
    for (let j = 0; j < 4; j++) axis(rubber, 0, 0.764 - j * 0.081, 0, 0.192, 0.067, 24, 0, X);
    const helix = [],
      coils = [7.8, 7.8, 7.8, 6.36, 6.95, 7.39, 8.34][n];
    for (let i = 0; i <= 113; i++)
      helix.push([
        0.266 * Math.cos((i * tau * coils) / 113),
        -0.302 + (i * 1.171) / 113,
        0.266 * Math.sin((i * tau * coils) / 113),
      ]);
    pipe([brass, brass, red, blue, steel, copper, graphite][n], helix, 0.043, 238);
    axis(steel, 0, 1.143, 0, 0.218, 0.088, 24, 0, X);
    axis(brass, 0, 1.224, 0, 0.081, 0.089, 6, 0, X);
    block(iron, 0, -1.187, 0, 0.282, 0.239, 0.228, 0.041);
    ring(graphite, 0, -1.358, 0, 0.174, 0.076);
    ring(chrome, 0, -1.358, 0.041, 0.106, 0.029);
    ring(steel, 0, -1.358, -0.041, 0.106, 0.029);
  } else if (k === 'engine' && (n === 1 || n === 4)) {
    // Paired cams with phased eccentric lobes, journals and toothed drive gears.
    for (const side of sides) {
      const y = side * 0.421;
      axis(steel, 0, y, 0, 0.109, 2.94, 32, X);
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.362,
          a = 0.33 + i * 1.57 + side * 0.865;
        axis(chrome, x - 0.145, y, 0, 0.19, 0.068, N, X);
        axis(iron, x, y, 0, 0.207, 0.145, N, X);
        axis(iron, x, y + 0.106 * Math.cos(a), 0.106 * Math.sin(a), 0.159, 0.144, N, X);
        // Polished cam surface with a rounded nose, one lobe per valve.
        surface(steel, close ? 48 : 16, 1, (u, v) => {
          const t = tau * u,
            r = 0.205 + (n === 4 ? 0.14 : 0.108) * Math.pow(Math.max(0, Math.cos(t - a)), 3);
          return [x + (v - 0.5) * 0.133, y + r * Math.cos(t), r * Math.sin(t)];
        });
        ring(iron, x - 0.126, y, 0, 0.191, 0.008, X);
      }
      const x = 1.371;
      axis(iron, x, y, 0, 0.345, 0.208, N, X);
      axis(n === 4 ? hardware : brass, x + 0.112, y, 0, 0.311, 0.041, 32, X);
      axis(steel, x + 0.174, y, 0, 0.154, 0.134, 6, X);
      radial(26, (a, b, t) => block(steel, x, y + a * 0.352, b * 0.352, 0.17, 0.058, 0.058));
      radial(6, (a, b) => axis(black, x + 0.136, y + a * 0.22, b * 0.22, 0.054, 0.02, 16, X));
      axis(steel, -1.42, y, 0, 0.145, 0.156, 24, X);
    }
  } else if (k === 'engine') {
    // Forged piston and connecting rod, cut rings and visible wrist pin.
    const cyl = (c, y, r, l) => axis(c, 0, y, 0, r, l, N, 0, -X);
    cyl(n > 2 ? hardware : steel, 0.692, 0.598, 0.995);
    cyl(iron, 0.213, 0.522, 0.093);
    cyl(steel, 1.177, 0.58, 0.067);
    cyl(iron, 1.211, 0.413, 0.012);
    for (let i = 0; i < 3; i++) {
      ring(black, 0, 0.868 + i * 0.098, 0, 0.597, 0.022, 0, X);
      ring(i === 0 ? brass : chrome, 0, 0.88 + i * 0.098, 0, 0.597, 0.011, 0, X);
    }
    for (const j of sides) {
      axis(iron, 0, 0.472, j * 0.59, 0.153, 0.026);
      axis(chrome, 0, 0.472, j * 0.607, 0.117, 0.014);
      axis(black, 0, 0.472, j * 0.617, 0.081, 0.01);
      block(steel, j * 0.131, -0.376, 0, 0.056, 1.19, 0.228, 0.015, -j * 0.055);
    }
    block(iron, 0, -0.345, 0, 0.248, 1.179, 0.107, 0.041);
    ring(steel, 0, -1, 0, 0.291, 0.097);
    ring(brass, 0, -1, 0.014, 0.21, 0.023);
    for (const j of sides) {
      ring(alloy, 0, -1, j * 0.08, 0.266, 0.03);
      block(steel, j * 0.339, -1, 0, 0.153, 0.182, 0.226, 0.022);
      axis(graphite, j * 0.352, -1.124, 0, 0.071, 0.082, 6, 0, -X);
    }
  } else if (k === 'intake' && n === 3) {
    // Replaceable panel, moulded perimeter seal and pleated filter media.
    block(rubber, 0, 0, 0, 2.54, 1.61, 0.24, 0.107);
    block(0x965232, 0, 0, 0.104, 2.36, 1.43, 0.086, 0.042);
    for (let j = -13; j <= 13; j++)
      block(0xe9bf79, j * 0.082, 0, 0.154, 0.06, 1.33, 0.183, 0.027);
    for (const sign of sides) block(iron, 0, sign * 0.31, 0.239, 2.34, 0.037, 0.028);
  } else if (k === 'intake' && (n === 2 || n === 5 || n === 6)) {
    if (n === 6) block(hardware, 0, -0.371, -0.17, 3.1, 0.52, 0.74, 0.15);
    // Four radiused trumpets with machined bellmouths and a common throttle shaft.
    block(iron, 0, -0.406, 0, 2.984, 0.11, 0.866, 0.049);
    axis(chrome, 0, -0.127, 0.311, 0.024, 3.16, 16, X);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.733;
      axis(n > 2 ? hardware : steel, x, -0.19, 0, 0.296, 0.405, N, 0, -X);
      axis(iron, x, 0.006, 0, 0.277, 0.123, N, 0, -X);
      ring(brass, x, 0.052, 0, 0.272, 0.021, 0, X);
      profile(
        alloy,
        x,
        0,
        0,
        [
          [0.205, 0.027],
          [0.248, 0.031],
          [0.252, 0.343],
          [0.268, 0.455],
          [0.304, 0.503],
          [0.337, 0.511],
          [0.347, 0.526],
          [0.33, 0.549],
          [0.283, 0.537],
          [0.246, 0.498],
          [0.22, 0.434],
          [0.204, 0.24],
          [0.205, 0.027],
        ],
        0,
        -X
      );
      axis(black, x, 0.079, 0, 0.208, 0.01, N, 0, X);
      block(graphite, x, -0.112, 0.286, 0.117, 0.164, 0.127, 0.024);
      axis(brass, x, -0.112, 0.377, 0.051, 0.08, 6);
      for (const side of sides) axis(chrome, x + side * 0.253, -0.332, 0.322, 0.039, 0.072, 6, 0, X);
    }
  } else if (k === 'intake') {
    const pleats = close ? 72 : 30;
    radial(pleats, (c, s, a, i) => {
      surface(i % 2 ? (n === 4 ? blue : red) : (n === 4 ? 0x172c40 : 0x8c2330), 2, 1, (u, v) => {
        const r = 0.684 - v * 0.216 - 0.053 * (u === 0.5 ? 0 : 1),
          angle = a + (u * tau) / pleats;
        return [Math.cos(angle) * r, v * 1.26, Math.sin(angle) * r];
      });
    });
    for (const [y, r] of [
      [0, 0.725],
      [1.26, 0.512],
    ]) {
      axis(graphite, 0, y, 0, r, 0.145, N, 0, -X);
      ring(steel, 0, y, 0, r, 0.013, 0, X);
    }
    axis(chrome, 0, 1.333, 0, 0.417, 0.035, N, 0, -X);
    axis(iron, 0, 1.356, 0, 0.347, 0.021, N, 0, -X);
    axis(rubber, 0, -0.182, 0, 0.413, 0.242, N, 0, X);
    ring(steel, 0, -0.194, 0, 0.419, 0.035, 0, X);
    axis(black, 0, -0.304, 0, 0.331, 0.009, N, 0, X);
    block(alloy, 0, -0.195, 0.411, 0.181, 0.091, 0.079, 0.019);
  } else if (k === 'exhaust' && hasOutlet(spec)) {
    // Show the complete matching set, not a universal twin silencer.
    add(bodyKit(spec, { ...stock(spec), exhaust: n }), steel);
  } else if (k === 'exhaust') {
    const m = [steel, steel, chrome, iron, graphite, copper, alloy][n];
    block(steel, 0, 0, -0.33, 1.857, 0.754, 1.354, 0.293);
    for (const j of sides) {
      block(alloy, 0, 0, -0.33 + j * 0.588, 1.864, 0.784, 0.096, 0.046);
      block(iron, 0, 0, -0.33 + j * 0.54, 1.862, 0.761, 0.021, 0.01);
      pipe(
        steel,
        [
          [0.856 * j, 0.011, -0.32],
          [1.058 * j, 0.092, -0.32],
          [1.109 * j, 0.306, -0.35],
          [1.324 * j, 0.33, -0.39],
        ],
        0.044
      );
      ring(graphite, 1.246 * j, 0.33, -0.39, 0.11, 0.058, X);
    }
    axis(steel, 0, 0, -1.246, 0.218, 0.732);
    ring(brass, 0, 0, -1.102, 0.211, 0.021);
    ring(chrome, 0, 0, -1.564, 0.23, 0.04);
    axis(black, 0, 0, -1.616, 0.19, 0.012);
    for (const j of n === 1 ? [0] : sides) {
      const x = j * 0.423;
      axis(iron, x, 0, 0.566, 0.204, 0.497);
      profile(m, x, 0, 0.68, [
        [0.178, -0.049],
        [0.22, -0.038],
        [0.28, 0.058],
        [0.321, 0.126],
        [0.321, 0.611],
        [0.297, 0.63],
        [0.279, 0.614],
        [0.279, 0.105],
        [0.178, -0.049],
      ]);
      axis(black, x, 0, 0.821, 0.286, 0.081);
      ring(brass, x, 0, 0.618, 0.219, 0.018);
      for (let i = 0; i < 3; i++)
        ring(n === 3 ? [blue, 0x664591, brass][i] : chrome, x, 0, 1.244 - i * 0.033, 0.321, 0.018);
      if (close)
        for (let l = 0; l < 4; l++)
          radial(
            22,
            (a, b, t) => axis(black, x + a * 0.277, b * 0.277, 0.933 + l * 0.072, 0.017, 0.017, 8, 0, 0),
            l * 0.141
          );
    }
    block(graphite, 0, 0.001, 0.364, 0.568, 0.163, 0.017, 0.008);
    if (n !== 1) for (let i = -1; i <= 1; i++) block(alloy, i * 0.111, 0, 0.374, 0.062, 0.114, 0.015, 0, -0.34);
  } else if (['gearbox', 'diff', 'bias'].includes(k)) {
    const gear = (x, y, z, r, count) => {
      axis(iron, x, y, z, r, 0.31, N);
      ring(n >= 3 ? hardware : steel, x, y, z + 0.143, r * 0.86, 0.046);
      radial(count, (u, v, a) =>
        block(alloy, x + u * r, y + v * r, z, r * 0.16, (r * 3.77) / count, 0.349, 0, a, 0.19)
      );
      for (const j of sides) {
        axis(steel, x, y, z + 0.194 * j, 0.273, 0.131);
        ring(brass, x, y, z + 0.25 * j, 0.234, 0.022);
        axis(graphite, x, y, z + 0.258 * j, 0.184, 0.026, 16);
        radial([7, 7, 7, 5, 6, 8, 9][n], (a, b) => {
          axis(black, x + r * 0.61 * a, y + r * 0.61 * b, z + 0.158 * j, r * 0.108, 0.013, 16);
        });
      }
    };
    if (k === 'diff') {
      gear(0, 0, 0, 1, 36);
      axis(iron, 0, 0, 0.384, 0.494, 0.594, N, 0, 0, 0.298);
      bolts(0, 0, 0.223, 0.502, 10, 0.05);
      axis(alloy, 0, 0, 0.76, 0.178, 0.38, 16);
      ring(steel, 0, 0, 0.876, 0.18, 0.021);
    } else {
      gear(-0.384, 0, 0, 0.782, 28);
      gear(0.852, 0, 0, 0.413, 16);
      axis(steel, -0.384, 0, 0, 0.124, 1.218, 12);
      axis(brass, 0.852, 0, 0, 0.144, 0.88, 12);
      if (k === 'gearbox') gear(0.852, 0, -0.536, 0.584, 22);
    }
  } else if (k === 'handling' && close) {
    // Rack housing, pinion input, accordion boots and ball joints.
    axis(n > 2 ? hardware : steel, 0, 0, 0, 0.142, 1.859, N, X);
    for (let i = -4; i <= 4; i++) ring(alloy, i * 0.164, 0, 0, 0.141, 0.009, X);
    for (const j of sides) {
      axis(iron, j * 0.598, 0, 0, 0.19, 0.122, N, X);
      block(steel, j * 0.598, -0.108, 0, 0.13, 0.15, 0.541, 0.032);
      for (const t of sides) axis(graphite, j * 0.598, -0.041, t * 0.212, 0.045, 0.041, 6, 0, -X);
      axis(rubber, j * 1.136, 0, 0, 0.104, 0.542, 24, X);
      for (let i = 0; i < 10; i++) ring(rubber, j * (0.901 + i * 0.052), 0, 0, 0.173 - i * 0.008, 0.036, X);
      axis(chrome, j * 1.542, 0, 0, 0.061, 0.58, 16, X);
      axis(iron, j * 1.633, 0, 0, 0.08, 0.083, 6, X);
      axis(iron, j * 1.851, 0, 0, 0.112, 0.248, 18, 0, -X);
      axis(steel, j * 1.851, 0.159, 0, 0.057, 0.157, 16, 0, -X);
      axis(brass, j * 1.851, 0.243, 0, 0.069, 0.089, 6, 0, -X);
    }
    block(steel, 0.239, 0.116, 0, 0.38, 0.361, 0.346, 0.074);
    axis(iron, 0.239, 0.297, 0, 0.167, 0.143, 24, 0, -X);
    axis(n === 2 ? brass : alloy, 0.239, 0.446, 0, 0.097, 0.239, 16, 0, -X);
    for (const j of sides)
      pipe(
        j === 1 ? brass : iron,
        [
          [0.321, 0.206, 0.058 * j],
          [0.431, 0.283, 0.21 * j],
          [0.593, 0.233, 0.173 * j],
          [0.762, 0.096, 0.059 * j],
        ],
        0.019
      );
  } else if (k === 'handling') {
    ring(rubber, 0, 0, 0, 1, 0.102);
    ring(iron, 0, 0, -0.067, 1, 0.044);
    block(n > 2 ? hardware : red, 0, 1, 0, 0.09, 0.218, 0.196, 0.07);
    for (const j of sides) {
      block(iron, 0.573 * j, 0, -0.042, 0.806, 0.196, 0.116, 0.04, 0.07 * j);
      block(steel, 0.533 * j, -0.049, 0.021, 0.54, 0.043, 0.029, 0.011, 0.07 * j);
      block(iron, 0.126 * j, -0.577, 0, 0.124, 0.809, 0.133, 0.037, j * 0.17);
    }
    axis(graphite, 0, 0, 0, 0.363, 0.285);
    bolts(0, 0, 0.153, 0.277, 6, 0.032);
    axis(iron, 0, 0, 0.153, 0.206, 0.062);
    for (let i = -1; i <= 1; i++) block(alloy, i * 0.088, 0, 0.192, 0.042, 0.161, 0.022, 0, -0.324);
  } else if (k === 'motor') {
    ring(iron, 0, 0, 0, 0.836, 0.197);
    ring(n >= 3 ? hardware : alloy, 0, 0, 0.124, 0.945, 0.059);
    radial(24, (a, b, t) => {
      block(steel, a * 0.666, b * 0.666, 0, 0.292, 0.136, 0.669, 0.027, t);
      for (let l = -1; l <= 1; l++) {
        const coil = new RoundedBoxGeometry(0.079, 0.153, 0.742, 1, 0.037);
        coil.translate(0.673 + l * 0.068, 0, 0);
        add(coil, copper, 0, 0, 0, 0, 0, t);
      }
    });
    axis(iron, 0, 0, 0, 0.46, 0.792);
    ring(brass, 0, 0, 0.387, 0.414, 0.034);
    axis(steel, 0, 0, 0, 0.245, 1.28);
    axis(graphite, 0, 0, 0.668, 0.18, 0.113, 12);
    bolts(0, 0, 0.4, 0.324, 8, 0.036);
  } else if (['controller', 'inverter', 'map', 'battery'].includes(k)) {
    const pack = k === 'battery';
    const w = pack ? 2.83 : 1.835;
    block(iron, 0, 0, 0, w, 1.239, 0.617, 0.087);
    block(steel, 0, 0, 0.235, w + 0.04, 1.279, 0.215, 0.074);
    block(black, 0, 0, 0.35, w - 0.117, 1.099, 0.052, 0.021);
    for (let i = 0; i < (pack ? 12 : 15); i++) {
      if (pack) {
        for (let j = -1; j <= 1; j++)
          block(i % 2 ? 0x315480 : n >= 3 ? hardware : 0x406494, (i - 5.5) * 0.211, j * 0.339, 0.416, 0.197, 0.321, 0.114, 0.027);
      } else block(n >= 3 ? hardware : alloy, (i - 7) * 0.101, 0.056, 0.453, 0.051, 0.853, 0.21, 0.012);
    }
    for (let j of sides) {
      for (const t of sides) axis(chrome, j * (w / 2 - 0.075), t * 0.532, 0.363, 0.041, 0.061, 6);
      block(graphite, j * 0.399, -0.639, 0, 0.581, 0.268, 0.306, 0.03);
      block(k === 'map' ? black : 0xef661e, j * 0.399, -0.785, 0, 0.513, 0.111, 0.251, 0.014);
      for (let i = -3; i <= 3; i++) axis(brass, j * 0.399 + 0.067 * i, -0.856, 0, 0.023, 0.066, 10, 0, X);
    }
    block(graphite, 0, 0, 0.56, 0.899, 0.207, 0.047, 0.014);
    for (let i = -1; i <= 1; i++)
      block(k === 'map' ? brass : 0xef661e, i * 0.097, 0, 0.589, 0.056, 0.132, 0.016, 0, -0.314);
  } else if (k === 'light') {
    block(black, 0, 0, 0, 2, 1.212, 0.091, 0.044);
    for (let j = 0; j < (close ? 18 : 8); j++) {
      const t = close ? 18 : 8;
      for (let i = 0; i < 1.56 * t; i++) {
        block(
          (i + j) % 4 < 2 ? [iron, iron, iron, 0x5b7888, 0x969fa8, 0x42434b, 0x443c36][n] : graphite,
          -0.916 + (i * 1.16) / t,
          -0.557 + (j * 1.16) / t,
          0.047,
          1.08 / t,
          1.08 / t,
          0.013
        );
      }
    }
    for (let j of sides) for (let t of sides) axis(steel, j * 0.87, t * 0.494, 0.063, 0.041, 0.036, 6);
  } else if (k === 'paint' || k === 'finish') {
    const color = build.paint;
    for (let i = 0; i < 2; i++) {
      const x = i === 0 ? -0.416 : 0.416;
      axis(steel, x, 0, 0, 0.401, 1.043, N, 0, X);
      axis(i === 0 ? color : graphite, x, -0.04, 0, 0.411, 0.788, N, 0, X);
      for (const s of sides) ring(chrome, x, s * 0.513, 0, 0.404, 0.027, 0, X);
      axis(iron, x, 0.519, 0, 0.355, 0.046, N, 0, X);
      axis(i === 0 ? color : alloy, x, 0.544, 0, 0.306, 0.036, N, 0, X);
      block(i === 0 ? graphite : color, x, 0, 0.411, 0.385, 0.224, 0.041, 0.02);
      for (let j = -1; j <= 1; j++) block(chrome, x + j * 0.074, 0, 0.436, 0.041, 0.143, 0.01, 0, -0.318);
      for (let j = 0; j < 3; j++) block(alloy, x, -0.249 - j * 0.046, 0.411, 0.227, 0.023, 0.028);
    }
  } else if (k === 'glow') {
    const c = glows[n - 1];
    for (const j of sides) {
      block(graphite, 0, 0.237 * j, 0, 2.83, 0.167, 0.147, 0.053);
      block(c, 0, 0.237 * j, 0.073, 2.536, 0.118, 0.058, 0.023);
      if (close) for (let i = -21; i <= 21; i++) block(chrome, i * 0.058, 0.237 * j, 0.104, 0.036, 0.052, 0.007);
      pipe(
        rubber,
        [
          [-1.37, 0.237 * j, 0],
          [-1.532, j * 0.222, 0],
          [-1.644, 0.072 * j, 0],
          [-1.872, 0.053 * j, 0],
        ],
        0.036
      );
    }
    block(iron, -1.943, 0, 0, 0.286, 0.231, 0.192, 0.026);
    block(c, -1.95, 0, 0.103, 0.148, 0.099, 0.022);
  } else if (k === 'tires') {
    profile(rubber, 0, 0, 0, [
      [0.589, 0.28],
      [0.632, 0.311],
      [0.763, 0.331],
      [0.896, 0.291],
      [0.943, 0.222],
      [0.943, -0.222],
      [0.896, -0.291],
      [0.763, -0.331],
      [0.632, -0.311],
      [0.589, -0.28],
      [0.589, 0.28],
    ]);
    for (let j of sides) {
      ring(iron, 0, 0, j * 0.328, 0.751, 0.007);
      ring(graphite, 0, 0, j * 0.317, 0.685, 0.012);
    }
    const t = close ? [56, 56, 56, 56, 45, 52, 40][n] : [31, 31, 31, 31, 24, 29, 21][n];
    radial(t, (a, b, h) => {
      for (let j = -2; j <= 2; j++)
        block(
          n === 2 ? rubber : 0x191b1e,
          a * 0.945,
          b * 0.945,
          j * 0.101,
          [0.039, 0.039, 0.039, 0.082, 0.033, 0.044, 0.022][n],
          5.45 / t,
          0.087,
          0,
          h,
          j * 0.146
        );
      if (close) block(graphite, a * 0.817, b * 0.817, 0.324, 0.074, 0.041, 0.011, 0, h);
    });
  } else if (k === 'rim' || k === 'alloy') {
    const g = wheelFor(
      spec,
      { ...build, rim: k === 'rim' ? n : build.rim || 2, alloy: k === 'alloy' ? n : build.alloy },
      foundation(spec, build).asset
    );
    add(g, steel, 0, 0, 0, 0, -X);
  } else if (['nose', 'sill', 'hood', 'tail', 'wing', 'trim'].includes(k)) {
    const demo = {
      ...stock(spec),
      paint: build.paint,
      ...(k === 'trim' ? { wing: 2 } : {}),
      [k]: n,
      trim: k === 'trim' ? n : build.trim,
    };
    const g = bodyKit(spec, demo, foundation(spec, demo).asset);
    add(g, steel, 0, 0, 0, 0, k === 'nose' ? pi : k === 'sill' ? X : 0);
  } else throw new Error('Unknown part display');
  const g = new T.BufferGeometry();
  for (const [name, array] of [
    ['position', pos],
    ['normal', norm],
    ['color', rgb],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(array, 3));
  g.setIndex(idx);
  g.computeBoundingBox();
  const b = g.boundingBox,
    center = b.getCenter(V()),
    scale = 1 / Math.max(...b.getSize(V()).toArray());
  g.translate(-center.x, -b.min.y, -center.z);
  g.scale(scale, scale, scale);
  g.computeBoundingSphere();
  return g;
}
export function makePart(row, close = true, spec, build) {
  const g = partGeometry(row, close, spec, build);
  const m = close
    ? new T.MeshStandardMaterial({
        metalness: ['tires', 'light', 'handling'].includes(row.asset) ? 0.1 : 0.56,
        roughness: row.asset === 'finish' ? [0.72, 0.19, 0.94, 0.40, 0.135, 0.245][row.n - 1] : 0.307,
      })
    : new T.MeshPhongMaterial({ shininess: 42 });
  m.vertexColors = true;
  m.side = T.DoubleSide;
  const o = new T.Mesh(g, m);
  o.name = 'Part • ' + (row.label || row.asset);
  return o;
}
