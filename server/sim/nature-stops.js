// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Choose scenery only for a leisure walk — no changes to commutes, the route
// graph, access rights or the random sequence consumed by resident planning.
import { WALK_SPEED } from '../../shared/constants.js';
import { habitatAt } from '../../shared/biome.js';

const views = new WeakMap();
function viewFrom(I, W, n) {
  // The path network belongs to a single terrain revision, replaced on edit.
  let memo = views.get(W);
  if (!memo) views.set(W, memo = new Map());
  if (memo.has(n)) return memo.get(n);
  const x = W.X[n], z = W.Z[n], r = W.net.nearest(x, z, 24);
  let view = null;
  if (r && r.dist > 0.5 && !I.waterAt(x, z)) {
    // Look outward from this side of the road, beyond the graded verge.
    const dx = (x - r.x) / r.dist, dz = (z - r.z) / r.dist;
    const site = habitatAt(I, x + dx * 28, z + dz * 28), b = site.biome;
    const score = site.water || b.ice ? 5 : b.kind === 'beach' || b.kind === 'shore' ? 4 :
      b.forest > 0.5 ? 3 : b.kind === 'snow' || b.kind === 'crop' ? 2 : b.kind === 'meadow' ? 1 : 0;
    if (score) view = { yaw: Math.atan2(dx, dz), score: score + b.bank * 0.5 };
  }
  memo.set(n, view);
  return view;
}

/** At most seven nearby footpath nodes, never a jump onto a different road, a
 *  ferry or through a crossing. Stay on the route; turn to look at the view. */
export function scenicStop(I, W, start) {
  const nearby = new Set([start]);
  let node = start, yaw, best = 0;
  for (const n of nearby) {
    const distance = Math.hypot(W.X[n] - W.X[start], W.Z[n] - W.Z[start]);
    const view = viewFrom(I, W, n);
    if (view && view.score - distance / 48 > best) {
      node = n; yaw = view.yaw; best = view.score - distance / 48;
    }
    const edges = W.adj[n];
    for (let i = 0; i < edges.length && nearby.size < 7; i += 2) {
      const m = edges[i];
      if (nearby.has(m) || W.R[m] !== W.R[start] || W.xing.has(`${n}>${m}`) || W.ferry.has(`${n}>${m}`)) continue;
      if (Math.hypot(W.X[m] - W.X[start], W.Z[m] - W.Z[start]) > 36) continue;
      // An unmarked crossing has a wait cost; walking edges have no delay.
      if (edges[i + 1] * WALK_SPEED <= Math.hypot(W.X[n] - W.X[m], W.Z[n] - W.Z[m]) + 0.001) nearby.add(m);
    }
  }
  return { node, yaw };
}

/** A social stop needs stable footing, even where a path comes close to ice,
 *  a steep bank or a newly tilled field. A road's surface takes precedence. */
export function canMeet(I, x, z) {
  const r = I.roads?.net.nearest(x, z, 24);
  if (r && r.dist <= I.roads.half.get(r.id)) return !I.waterAt(x, z);
  const { footing, biome } = habitatAt(I, x, z);
  return !['water', 'ice', 'steep', 'soft'].includes(footing) && !['crop', 'hedge'].includes(biome.kind);
}
