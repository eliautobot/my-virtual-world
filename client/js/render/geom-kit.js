// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shapes beyond the furniture builder's boxes (render/furniture.js FB): a flat polygon of any corners, a pane seen from
// both sides, a solid of eight corners, a pointed (Gothic) arch's outline. Used where architecture is drawn in code
// (render/art-center.js, render/debate-hall.js, the Debate Hall's furniture).

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** A flat face's unit normal (Newell's: right for a quad a hair out of plane), pointing away from `from` if given. */
export function faceNormal(pts, from = null) {
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }
  const l = Math.hypot(...n) || 1; let u = n.map(x => x / l);
  if (from) { const c = pts.reduce((o, p) => [o[0] + p[0] / pts.length, o[1] + p[1] / pts.length, o[2] + p[2] / pts.length], [0, 0, 0]); const d = sub(c, from); if (u[0] * d[0] + u[1] * d[1] + u[2] * d[2] < 0) u = u.map(x => -x); }
  return u;
}
/** A flat polygon (its corners in order, convex), facing `n` (else its own winding's normal). */
export function poly(f, pts, n = null) {
  const nn = n || faceNormal(pts);
  for (let i = 1; i < pts.length - 1; i++) f.quad([pts[0], pts[i], pts[i + 1], pts[i + 1]], nn);
}
/** A pane (glass, a sheet): a flat polygon seen from both sides. */
export function pane(f, pts) {
  const n = faceNormal(pts), m = n.map(x => -x);
  for (let i = 1; i < pts.length - 1; i++) { const q = [pts[0], pts[i], pts[i + 1], pts[i + 1]]; f.quad(q, n); f.quad(q, m); }
}
/** A solid of eight corners: b (its underside, round in order) and t (its top, the same order). */
export function solid(f, b, t, skip = '') {
  const c = [...b, ...t].reduce((o, p) => [o[0] + p[0] / 8, o[1] + p[1] / 8, o[2] + p[2] / 8], [0, 0, 0]);
  const face = q => f.quad(q, faceNormal(q, c));
  if (!skip.includes('b')) face(b);
  if (!skip.includes('t')) face(t);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face([b[i], b[j], t[j], t[i]]); }
}
/** A pointed arch's curve in its own plane: [u, v] points from its left springing (−w/2, 0) up to its apex and down to
 *  its right (w/2, 0), the apex rise × w above the springing (an equilateral arch: rise ≈ 0.87). */
export function archCurve(w, rise = 0.87, n = 8) {
  const out = [], r = (w * w / 4 + rise * rise * w * w) / w;   // (each side an arc centred on the opposite springing's line)
  for (let i = 0; i <= n; i++) {   // left side: centred at (w/2 − r, 0)
    const cx = r - w / 2, a0 = Math.atan2(0, -w / 2 - cx), a1 = Math.atan2(rise * w, -cx), a = a0 + (a1 - a0) * i / n;
    out.push([cx + r * Math.cos(a), r * Math.sin(a)]);
  }
  for (let i = n - 1; i >= 0; i--) { const [u, v] = out[i]; out.push([-u, v]); }
  return out;
}
/** A pointed arch's outline in the world: its springing line's middle at o (raised springY along `up`), across along the
 *  unit vector u, up along `up`. */
export function archOutline(o, u, up, w, rise = 0.87, n = 8, springY = 0) {
  return archCurve(w, rise, n).map(([a, b]) => [o[0] + u[0] * a + up[0] * (b + springY), o[1] + u[1] * a + up[1] * (b + springY), o[2] + u[2] * a + up[2] * (b + springY)]);
}
