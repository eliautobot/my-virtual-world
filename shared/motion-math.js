// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Rigid transforms in the animation texture’s row layout, as in tools/chars/rig.mjs. No THREE dependency in the loader worker.

// ------------------------------------------------------------------ 3×4 transforms [r00 r01 r02 tx, r10 … , r20 …]
export const mul = (A, B) => { const C = new Array(12); for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) C[r * 4 + c] = A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c]; C[r * 4 + 3] = A[r * 4] * B[3] + A[r * 4 + 1] * B[7] + A[r * 4 + 2] * B[11] + A[r * 4 + 3]; } return C; };
export const app = (A, p) => [0, 1, 2].map(r => A[r * 4] * p[0] + A[r * 4 + 1] * p[1] + A[r * 4 + 2] * p[2] + A[r * 4 + 3]);
export const rotv = (A, v) => [0, 1, 2].map(r => A[r * 4] * v[0] + A[r * 4 + 1] * v[1] + A[r * 4 + 2] * v[2]);
export const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Rotation by angle t about unit axis k, as a 3×4 about point p. */
export function rotAbout(k, t, p) {
  const c = Math.cos(t), s = Math.sin(t), C = 1 - c, [x, y, z] = k;
  const R = [c + x * x * C, x * y * C - z * s, x * z * C + y * s, 0, y * x * C + z * s, c + y * y * C, y * z * C - x * s, 0, z * x * C - y * s, z * y * C + x * s, c + z * z * C, 0];
  const q = rotv(R, p); R[3] = p[0] - q[0]; R[7] = p[1] - q[1]; R[11] = p[2] - q[2];
  return R;
}
/** The shortest rotation taking direction a to direction b, about point p. */
export function aim(a, b, p) {
  a = nrm(a); b = nrm(b);
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  if (d > 0.99999) return I;
  let k = cross(a, b); if (len(k) < 1e-6) k = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
  return rotAbout(nrm(k), Math.acos(d), p);
}
/** Inverse of a rigid 3×4 (rotation + translation). */
export function inv(A) {
  const R = [A[0], A[4], A[8], 0, A[1], A[5], A[9], 0, A[2], A[6], A[10], 0];
  const t = rotv(R, [A[3], A[7], A[11]]); R[3] = -t[0]; R[7] = -t[1]; R[11] = -t[2];
  return R;
}
