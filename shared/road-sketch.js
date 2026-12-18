// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Turn a sampled stroke into editable survey points. Keep exact snapped
// endpoints. Fit circular bends in the same units as the server, not screen pixels.
import { DEFAULT_ROAD_PROFILES, checkAlignment } from './roads.js';
import { mToUm } from './units.js';

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function simplifyStroke(points, tolerance = 2, max = 64) {
  if (points.length < 3) return points.slice();
  const spans = [], picked = [0, points.length - 1];
  function consider(i, k) {
    const a = points[i], b = points[k], dx = b.x - a.x, dz = b.z - a.z;
    let best = tolerance, at = -1;
    for (let t = i + 1; t < k; t++) {
      const x = points[t].x - a.x, z = points[t].z - a.z;
      const u = Math.max(0, Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(x - dx * u, z - dz * u);
      if (d > best) { best = d; at = t; }
    }
    if (at >= 0) spans.push({ i, k, at, best });
  }
  consider(0, picked[1]);
  while (picked.length < max && spans.length) {
    spans.sort((a, b) => a.best - b.best);
    const { i, k, at } = spans.pop();
    picked.push(at); consider(i, at); consider(at, k);
  }
  return picked.sort((a, b) => a - b).map(k => points[k]);
}

export function fitRoad(pts, base, radius) {
  const closed = !!base.closed, n = pts.length, min = DEFAULT_ROAD_PROFILES[base.profile].minRadius / 1e6;
  const points = pts.map((p, i) => {
    const q = { x: mToUm(p.x), z: mToUm(p.z) };
    if (!closed && (!i || i === n - 1)) return q;
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const l = distance(p, a), r = distance(p, b);
    if (l < .001 || r < .001) return q;
    const cos = ((p.x - a.x) * (b.x - p.x) + (p.z - a.z) * (b.z - p.z)) / (l * r);
    const tangent = Math.sqrt(Math.max(0, 1 - cos) / Math.max(1e-9, 1 + cos));
    if (tangent < .00001) return q;
    const room = Math.min(l * (!closed && i === 1 ? .98 : .49), r * (!closed && i === n - 2 ? .98 : .49));
    const desired = p.r ?? radius;
    if (desired > 0) q.r = mToUm(Math.max(min, Math.min(desired, room / tangent)));
    return q;
  });
  const rec = { ...base, closed, pts: points };
  // Existing radii are exact when editing. Only shrink them if they no longer fit.
  if (pts.some(p => p.r != null)) {
    const original = points.map((q, i) => pts[i].r != null && (closed || (i && i < n - 1)) ? { x: q.x, z: q.z, ...(pts[i].r ? { r: mToUm(pts[i].r) } : {}) } : q);
    if (!checkAlignment({ ...rec, pts: original }).length) rec.pts = original;
  }
  return rec;
}
