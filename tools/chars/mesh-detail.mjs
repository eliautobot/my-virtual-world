// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// One simplifier for the resident library and individually dressed agents and players.
// Vertex budgets in near, middle, far order. The optional fourth level is always
// made from the editor's original triangles, never by subdividing a cheaper mesh.
import { MeshoptSimplifier as S } from 'meshoptimizer';
import { bakeAttrs, BAKE_WEIGHTS, bakeFlags } from '../../shared/crowd-tuning.js';

export const BUDGET = { body: [5600, 1500, 550], head: [6000, 1900, 420], hair: [2600, 650, 180], beard: [1200, 300, 80], top: [3800, 950, 300], bottom: [2800, 700, 220], shoes: [1100, 280, 90] };
export const ROLES = { body: ['body'], head: ['base', 'ears', 'eyes', 'lid', 'brows', 'nose', 'mouth', 'lashes'], hair: ['hair'], beard: ['beard'], top: ['top'], bottom: ['bottom'], shoes: ['shoes'] };
export const key = (x, y, z) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

/** Three levels within their budgets (vertices; triangles twice), each made from the one before; locked vertices stay
 *  (the seam between the body and the head). → [index runs] per level, into M's own vertices. */
function levels(M, budget, lock, bake) {
  const attrs = M.attrs;
  const W = BAKE_WEIGHTS, mark = new Uint32Array(M.n);
  let stamp = 0, cur = M.idx;
  const out = [];
  for (let L = 0; L < 3; L++) {
    // (the owner's detail for this level: its error, the result within four times the budget — else the budget's search)
    const err = bake?.[['near', 'middle', 'far'][L]], k = err != null ? 4 : 1;
    const maxV = budget[L] * k, maxT = budget[L] * 2 * k;
    const fits = ix => { stamp++; let v = 0; for (let i = 0; i < ix.length; i++) if (mark[ix[i]] !== stamp) { mark[ix[i]] = stamp; v++; } return v <= maxV && ix.length / 3 <= maxT; };
    if (err != null) { const r = S.simplifyWithAttributes(cur, M.pos, 3, attrs, 6, W, lock, 3, err, bakeFlags(err))[0]; if (fits(r)) { out.push(r); cur = r; continue; } }
    let best = cur;
    if (!fits(cur)) {
      for (const flags of [L === 0 ? ['ErrorAbsolute'] : ['ErrorAbsolute', 'Prune'], ['ErrorAbsolute', 'Prune', 'Permissive']]) {
        const at = err => S.simplifyWithAttributes(cur, M.pos, 3, attrs, 6, W, lock, 3, err, flags)[0];
        let lo = 1e-5, hi = 0.1, b = at(hi);
        for (let k = 0; k < 12; k++) { const mid = Math.sqrt(lo * hi), r = at(mid); if (!fits(r)) lo = mid; else { hi = mid; b = r; } }
        best = b; if (fits(b)) break;
      }
      if (!fits(best)) { let target = Math.floor(maxT * 3 / 3) * 3; for (let k = 0; k < 20 && !fits(best); k++) { best = S.simplifySloppy(cur, M.pos, 3, lock, target, 1)[0]; target = Math.floor(target * 0.85 / 3) * 3; } }
    }
    out.push(best); cur = best;
  }
  return out;
}

/** The close-up level (the owner's bake.close, an error in metres): from the full mesh, within four times the near level's
 *  budget (else the coarsest that fits) — only the few residents nearest the camera are drawn with it. → index run. */
function closeLevel(M, budget, lock, bake) {
  const err = bake?.close;
  if (err == null) return null;
  const attrs = M.attrs;
  const mark = new Uint32Array(M.n), maxV = budget[0] * 4; let stamp = 0;
  const fits = ix => { stamp++; let v = 0; for (let i = 0; i < ix.length; i++) if (mark[ix[i]] !== stamp) { mark[ix[i]] = stamp; v++; } return v <= maxV && ix.length / 3 <= maxV * 2; };
  let e = err, r = S.simplifyWithAttributes(M.idx, M.pos, 3, attrs, 6, BAKE_WEIGHTS, lock, 3, e, bakeFlags(e))[0];
  for (let k = 0; !fits(r) && k < 14; k++) { e *= 1.5; r = S.simplifyWithAttributes(M.idx, M.pos, 3, attrs, 6, BAKE_WEIGHTS, lock, 3, e, bakeFlags(e))[0]; }
  return r;
}

/**
 * A head's levels with its eyes apart (2026-11-20, the product owner: eyes flickering on people walking): simplified with
 * the rest of the face, an eye's globe — sclera, iris and pupil, layers a millimetre apart — came apart at the middle
 * level (its sclera through its iris: a jagged eye that changes as the head moves), seen since the levels go by the size on
 * the screen (the middle level from ~14 m). The eyes (face tags 6, 7) are simplified on their own, within EYE_ERR at the
 * near and middle levels (their layers kept apart), whole at the close-up level, left out at the far level (a few pixels);
 * the rest of the head as any part. → { L: [index runs], CL }.
 */
const EYE_ERR = 0.0004;
function headLevels(M, budget, lock, bake) {
  const eye = [], rest = [];
  for (let i = 0; i < M.idx.length; i += 3) {
    const a = M.idx[i], b = M.idx[i + 1], c = M.idx[i + 2];
    if (!(M.face[a] >= 6 && M.face[b] >= 6 && M.face[c] >= 6)) { rest.push(a, b, c); continue; }
    // (the back of an eye's globe, inside the head, never seen — even as it glances about — left out)
    const P = v => [M.pos[v * 3], M.pos[v * 3 + 1], M.pos[v * 3 + 2]], A = P(a), B = P(b), C = P(c);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz) || 1;
    if (nz / nl > -0.35) eye.push(a, b, c);
  }
  if (!rest.length || !eye.length) return { L: levels(M, budget, lock, bake), CL: closeLevel(M, budget, lock, bake) };
  const attrs = M.attrs;
  const E = Uint32Array.from(eye), eyes = S.simplifyWithAttributes(E, M.pos, 3, attrs, 6, BAKE_WEIGHTS, null, 3, EYE_ERR, ['ErrorAbsolute'])[0];
  // (the rest of the head within what the budget leaves after the eyes, at the levels that draw them)
  const ev = new Set(eyes).size, R = { ...M, idx: Uint32Array.from(rest) }, rb = budget.map((b, i) => (i < 2 ? Math.max(b - ev, Math.round(b / 2)) : b));
  const L = levels(R, rb, lock, bake), CL = closeLevel(R, budget, lock, bake);
  const join = (a, b) => { const o = new Uint32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  return { L: L.map((ix, li) => (li < 2 ? join(ix, eyes) : ix)), CL: CL ? join(CL, E) : null };
}

export async function partLevels(mesh, category, bake, lock = null, budget = BUDGET[category]) {
  await S.ready;
  const M = { ...mesh, attrs: mesh.attrs || bakeAttrs(mesh.col, mesh.nrm, mesh.n) };
  if (category === 'head') return headLevels(M, budget, lock, bake);
  return { L: levels(M, budget, lock, bake), CL: closeLevel(M, budget, lock, bake) };
}
