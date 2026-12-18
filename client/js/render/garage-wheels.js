// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One spinning geometry for four hubs. The shoulder, bead, dish, studs and
// spokes stay inside the stock tyre envelope, with a plain barrel inboard.
import { finishes, rimsFor, raceWheels } from '../../../shared/garage.js';
import { createCarMesh } from './car-mesh.js';

import * as T from 'three';
import { decode } from './garage-kits.js';
import { wheelFaces, wheelPalette, raceDiscs } from './atelier-wheels.js';

const palette = wheelPalette.map(hex => new T.Color(hex));
// Blender datum: 400 mm rolling radius and 150 mm half-width. Scale the
// axle independently; inverse transpose the normals for the new aspect.
// The parts counter rotates its copy; never write into the stream cache.
function turnedWheel(name, radius, half, alloy) {
  const src = decode(wheelFaces[name]);
  const sx = half / 0.15, sr = radius / 0.4;
  const pos = src.pos.slice(), colors = new Float32Array(pos.length), normals = new Int8Array(pos.length);
  const face = alloy ? new T.Color(finishes[alloy - 1]) : raceWheels[name] ? new T.Color(raceWheels[name].finish) : palette[3];
  const v = new T.Vector3();
  for (let i = 0; i < src.count; i++) {
    const j = i * 3;
    // Contain quantisation overshoot at the outer bead.
    const r = radius / Math.max(0.4, Math.hypot(pos[j+1], pos[j+2]));
    pos[j] = T.MathUtils.clamp(pos[j] * sx, -half, half);
    pos[j+1] *= r;
    pos[j+2] *= r;
    v.fromArray(src.normals, j);
    v.set(v.x / sx, v.y / sr, v.z / sr).normalize().multiplyScalar(127);
    v.round().toArray(normals, j);
    (src.codes[i] === 3 ? face : palette[src.codes[i]]).toArray(colors, j);
  }
  const g = new T.BufferGeometry();
  g.name = 'Atelier · ' + name;
  if (!alloy && raceWheels[name]?.sheen) g.userData.sheen = raceWheels[name].sheen;
  if (raceDiscs[name]) g.userData.rotor = raceDiscs[name] * radius;
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(normals, 3, true));
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  g.setAttribute('aCoachFinish', new T.BufferAttribute(src.codes, 1));
  g.setIndex(new T.BufferAttribute(src.indices, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

const tau = 2 * Math.PI,
  steel = 0xbac0ca,
  dark = 0x191c22;
export function wheelFor(spec, b, a) {
  const [name, count, branches, sweep, width, hub, lip, studs] = rimsFor(spec)[b.rim - 1];
  const R = a.wheel.radius,
    h = Math.min(-a.wheel.geometry.boundingBox.min.x, a.wheel.geometry.boundingBox.max.x);
  if (Object.hasOwn(wheelFaces, name)) return turnedWheel(name, R, h, b.alloy);
  const m = createCarMesh(),
    { patch, steps, mix, alongX, cylinder } = m;
  m.pen.bucket = 'wheel';
  const r = R * (spec.truck ? 0.65 : 0.756),
    paint = parseInt(finishes[(b.alloy || 1) - 1].slice(1), 16);
  const dirs = steps(40, 0, tau);
  const lathe = (pts, col) => patch(dirs, pts, (t, [x, y]) => [x, y * Math.cos(t), y * Math.sin(t)], col);
  const disc = (radius, depth, x, c, segments = 32, y = 0, z = 0) => cylinder(radius, depth, segments, c, x, y, z, alongX);
  // A continuous tread with three drainage channels.
  let tyre = [[-0.85 * h, R * 0.98]];
  for (const x of [-0.48, 0, 0.48])
    tyre.push([(x - 0.06) * h, R], [(x - 0.04) * h, R - 0.006], [(x + 0.04) * h, R - 0.006], [(x + 0.06) * h, R]);
  tyre.push([0.85 * h, R * 0.98]);
  lathe(tyre, 0x23242a);
  for (const j of [-1, 1]) {
    const ring = (pts, c) =>
      lathe(
        pts.map(([x, y]) => [x * h * j, y]),
        c
      );
    ring(
      [
        [0.85, 0.98 * R],
        [0.95, 0.936 * R],
        [1, 0.87 * R],
        [0.975, r + 0.006],
        [0.895, r - 0.003],
      ],
      dark
    );
    ring(
      [
        [0.982, 0.905 * R],
        [0.994, 0.895 * R],
      ],
      0x37383c
    );
    ring(
      [
        [0.91, r + 0.004],
        [0.978, r],
        [0.985, r - 0.007],
        [0.97, r - 0.012],
        [0.72, r - 0.017],
      ],
      j < 0 ? 0x525863 : lip === 2 ? steel : paint
    );
    ring(
      [
        [0.74, r - 0.015],
        [0.752, r - 0.022],
        [0, r - 0.022],
      ],
      0x363941
    );
    // Both sides carry a tyre bead. Only +X carries hardware and spokes.
    if (j < 0) continue;
    ring(
      [
        [0.27, r * 0.32],
        [0.3, r * 0.71],
        [0.2, r * 0.736],
        [0.14, r * 0.69],
        [0.14, r * 0.32],
      ],
      0x777b82
    );
    const bolt = (t, at, x, radius, c) => disc(radius, 0.009, x * j * h, c, 6, Math.cos(t) * at, Math.sin(t) * at);
    for (let i = 0; i < 20; i++) bolt((tau * i) / 20, r * 0.634, 0.314, 0.004, dark);
    for (let i = 0; i < studs; i++) bolt((tau * i) / studs, r - 0.014, 0.92, 0.0045, 0xdbd5c9);
    for (let i = 0; i < count; i++)
      for (let k = 0; k < branches; k++) {
        const point = (u, w, depth) => {
          const f = branches === 1 ? 0 : (k - 0.5) * 0.68 * Math.max(0, (u - 0.17) / 0.83);
          const theta = (tau * (i + sweep * u * u + f)) / count,
            co = Math.cos(theta),
            si = Math.sin(theta);
          const span = r * mix(hub * 0.78, 0.956, u),
            side = r * w * width * (0.145 - 0.054 * Math.sin(Math.PI * u));
          return [
            j * h * (0.62 + 0.19 * u + 0.095 * Math.sin(Math.PI * u) - depth),
            span * co - side * si,
            span * si + side * co,
          ];
        };
        const cuts = steps(6);
        patch(cuts, [-0.86, 0.86], (t, w) => point(t, w, 0), paint);
        patch(cuts, [1, -1], (t, w) => point(t, w, 0.2), 0x343841);
        for (const d of [-1, 1]) {
          patch(cuts, [0, 1], (t, p) => point(t, d * (0.86 + 0.14 * p), 0.032 * p), lip === 2 ? steel : paint);
          patch(cuts, [0.032, 0.2], (t, p) => point(t, d, p), 0x3c4148);
        }
      }
    disc(r * hub, 0.06, j * 0.54 * h, paint);
    disc(r * 0.179, 0.017, j * 0.81 * h, steel);
    disc(r * 0.145, 0.019, j * 0.825 * h, dark);
    disc(r * 0.074, 0.02, j * 0.837 * h, paint, 8);
    const n = spec.truck ? 6 : 5;
    for (let i = 0; i < n; i++) bolt((tau * i) / n, r * hub * 0.84, 0.54 + 0.031 / h, 0.008, steel);
  }
  disc(r * 0.33, h, 0, 0x464850);
  const g = m.make('wheel');
  m.dispose();
  return g;
}
