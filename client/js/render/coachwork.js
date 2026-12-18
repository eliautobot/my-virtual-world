// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Fixed-cost body tooling for the road fleet.
// Surface stations and the passenger rigs stay in the model modules.
import * as T from 'three';
import { CoachFinish } from './car-mesh.js';
import { createVehicleBeamGeometry, tagVehicleLenses } from './vehicle-effects.js';
const sides = [-1, 1];
export const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x) => Math.min(1, Math.max(0, x));
export const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t));
export const wave = (x, r) => Math.exp(-((x / r) ** 2));
export const pt = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const range = (n) => Array.from({ length: n }, (_, i) => i);

// Cubic Hermite sections, with optional measured slope at a station.
// Each pair of adjoining panels queries the same curve at its parting line.
export function curve(rows) {
  const m = rows.map(([x, y, d], i) => {
    const a = rows[Math.max(0, i - 1)],
      b = rows[Math.min(rows.length - 1, i + 1)];
    return d ?? (b[1] - a[1]) / (b[0] - a[0]);
  });
  return (x) => {
    let i = 0;
    while (i < rows.length - 2 && rows[i + 1][0] < x) i++;
    const [lo, a] = rows[i],
      [hi, b] = rows[i + 1],
      span = hi - lo,
      t = (x - lo) / span;
    return mix(a, b, t * t * (3 - 2 * t)) + span * t * (1 - t) * (m[i] * (1 - t) - m[i + 1] * t);
  };
}
// Compute the shading frame in surface coordinates. Unlike averaging
// adjacent facets this also works at a shut line and above a cut arch.
export function tooling(mesh) {
  const n = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3();
  return (rows, cols, fn, color, reverse, du, dv) => {
    const buf = mesh.stream(),
      base = buf.n.length;
    mesh.patch(rows, cols, fn, color, reverse);
    let k = base;
    for (const r of rows)
      for (const c of cols) {
        const [p, q] = du(r, c),
          [l, h] = dv(r, c);
        a.fromArray(q).sub(b.fromArray(p));
        b.fromArray(h).sub(n.fromArray(l));
        n.crossVectors(a, b)
          .normalize()
          .multiplyScalar(reverse ? -32767 : 32767);
        buf.n[k++] = Math.round(n.x);
        buf.n[k++] = Math.round(n.y);
        buf.n[k++] = Math.round(n.z);
      }
  };
}
export const delta = (fn, x) => [fn(x - 0.0001), fn(x + 0.0001)];

// Trim uses the bumper's own coordinates: t across the car, i down the
// profile and d in metres proud of the surface. Only the optics emit.
export function panelTrim({ patch, steps }, s, dir, face) {
  const f = (t, i, d) => face(dir, s, t, i, d);
  const band = (a, b, rows, fn, color, bias, n = 6) => {
    patch(
      steps(n),
      rows,
      (u, v) => {
        const [x, y] = fn(u, v);
        return f(mix(a, b, x), y, bias);
      },
      color
    );
  };
  const stripe = (a, b, top, bottom, color, d, n) => band(a, b, [0, 1], (u, v) => [u, mix(top(u), bottom(u), v)], color, d, n);
  return { f, band, stripe };
}
// A bespoke "M" crest and a pressed registration in the rear pocket.
export function badge({ pen, panel, box }, { front, rear, plate }) {
  const ink = 0x0b0e13,
    black = 0x12171e,
    chrome = 0xc3cbd2;
  const [py, pz] = plate;
  pen.bucket = 'details';
  for (const d of sides) {
    if (d < 0 && !rear) continue;
    const [y, z] = d > 0 ? front : rear;
    for (const s of sides) {
      const p = (x, h, b = 0) => [s * x, y + h, z + d * b];
      panel(p(0, 0.055), p(0.063, 0.013), p(0.047, -0.036), p(0, -0.058), ink);
      for (const [x, a, u, b] of [
        [0, 0.055, 0.061, 0.013],
        [0.061, 0.013, 0.046, -0.034],
        [0.046, -0.034, 0, -0.057],
        [0, -0.019, 0.028, 0.014],
        [0.028, 0.014, 0.04, -0.015],
      ]) {
        const dx = u - x,
          dy = b - a,
          k = 0.004 / Math.hypot(dx, dy);
        const edge = (v, y, t, l) => p(v + (t * dy + l * dx) * k, y + (-t * dx + l * dy) * k, 0.005);
        panel(edge(x, a, -1, -1), edge(x, a, 1, -1), edge(u, b, 1, 1), edge(u, b, -1, 1), chrome);
      }
    }
  }
  box(0, py, pz, 0.453, 0.133, 0.037, black);
  box(0, py, pz - 0.021, 0.421, 0.114, 0.006, 0xd8dcd9);
  box(0.19, py, pz - 0.025, 0.033, 0.11, 0.004, 0x26456b);
  // Registration "MV 906" drawn as strokes, no traffic textures.
  const letters = [
    [
      [0, 0, 0, 1],
      [0, 1, 0.5, 0.37],
      [0.5, 0.37, 1, 1],
      [1, 1, 1, 0],
    ],
    [
      [0, 1, 0.5, 0],
      [0.5, 0, 1, 1],
    ],
    [
      [1, 0, 1, 1],
      [1, 1, 0, 1],
      [0, 1, 0, 0.52],
      [0, 0.52, 1, 0.52],
    ],
    [
      [0, 0, 0, 1],
      [0, 1, 1, 1],
      [1, 1, 1, 0],
      [0, 0, 1, 0],
    ],
    [
      [0, 1, 0, 0],
      [0, 0, 1, 0],
      [1, 0, 1, 0.51],
      [1, 0.51, 0, 0.51],
      [0, 1, 1, 1],
    ],
  ];
  for (const [i, strokes] of letters.entries()) {
    const x = -0.148 + 0.064 * i + (i > 1 ? 0.022 : 0);
    const p = (a, b) => [-x - a * 0.042, py - 0.037 + b * 0.074, pz - 0.026];
    for (const [a, b, c, d] of strokes) {
      const start = p(a, b),
        end = p(c, d);
      const dx = end[0] - start[0],
        dy = end[1] - start[1],
        k = 0.005 / Math.hypot(dx, dy);
      const corner = (v, u, w) => [v[0] + k * (u * dx - w * dy), v[1] + k * (u * dy + w * dx), v[2] - 0.002];
      panel(corner(start, -1, -1), corner(end, 1, -1), corner(end, 1, 1), corner(start, -1, 1), ink);
    }
  }
}

// Assemble three shared body streams and one rolling-wheel template.
// The distant body stays opaque, regardless of the transparency of close glass.
export function finishCoach(mesh, { type, label, model, axles, track, radius: R, size, lamps, cabin, fixed = false, beamLength = 8.1 }) {
  const { seats, cockpit, motion } = cabin;
  const parts = ['paint', 'details', 'glass'].map((key) => {
    const geometry = mesh.make(key),
      name = label + key[0].toUpperCase() + key.slice(1);
    const props = { vertexColors: true, side: T.DoubleSide };
    const material =
      key === 'details'
        ? new T.MeshLambertMaterial(props)
        : new CoachFinish({ ...props, specular: 0x3a4250, shininess: 103, transparent: key === 'glass', depthWrite: key !== 'glass' });
    material.forceSinglePass = true;
    return {
      geometry,
      material,
      tint: key === 'paint' && !fixed,
      lit: key === 'details',
      sourceNames: [name],
      counts: tagVehicleLenses(geometry, type, name),
    };
  });
  const far = mesh.make('far');
  tagVehicleLenses(far, type, 'DistantDetails');
  const wheel = { geometry: mesh.make('wheel'), material: new T.MeshLambertMaterial({ vertexColors: true }), radius: R };
  // The cap may stand proud of the inner sidewall. Reserve the same mounting
  // clearance at both ends for replacement rims and the suspension envelope.
  const box = wheel.geometry.boundingBox;
  box.min.x = Math.min(box.min.x, -box.max.x);
  mesh.dispose();
  return {
    sourceType: type,
    provenance: 'MVW ' + model,
    parts,
    far,
    wheel,
    wheels: axles.flatMap((z) => sides.map((s) => ({ centre: [(s * track) / 2, R, z], radius: R }))),
    lamps,
    lampCounts: parts[1].counts,
    // Transit has emissive lenses but no separate halo batch.
    beam: motion ? createVehicleBeamGeometry(lamps) : null,
    beamLength,
    scale: 1,
    triangles: (parts.reduce((n, p) => n + p.geometry.index.count, 0) + 4 * wheel.geometry.index.count) / 3,
    radius: Math.hypot(...size) / 2,
    seats,
    ...(cabin.plugs ? { plugs: cabin.plugs } : { motion }),
    cockpit,
  };
}
