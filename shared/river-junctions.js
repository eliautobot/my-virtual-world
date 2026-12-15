// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Drainage gives us the *identity* of a receiver, not an intersection of the two
// independently meandered courses. Work only on that edge of the drainage graph.
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function nearest(points, end, allow = () => true) {
  let best = null, min = Infinity;
  for (const p of points) {
    const d = distance(p, end);
    if (d < min && allow(p)) { best = p; min = d; }
  }
  return best;
}

/** Fit from the leaves towards the trunk before placing falls. A lower tributary
 * cuts a notch in its receiver; it mustn't suddenly climb to the receiving bank.
 * Return the first incoming station, above which the source may still be trimmed. */
export function fitReceivers(rivers) {
  const first = new Map();
  for (let i = rivers.length - 1; i >= 0; i--) {
    const branch = rivers[i], main = rivers.find(r => r.id === branch.mouth);
    if (!main) continue;
    const end = branch.pts.at(-1), meet = nearest(main.pts, end);
    first.set(main, Math.min(first.get(main) ?? Infinity, meet.s));
    if (meet.y > end.y) {
      // Spread the cut upstream; _stairs can still put a real drop above it.
      for (let j = main.pts.length - 1; j >= 0; j--) {
        const q = main.pts[j], back = meet.s - q.s;
        const limit = end.y + 0.12 * Math.max(0, back);
        // Stop at the first supported bank; don't shave off an upstream ridge.
        if (back > 0 && (q.y <= limit || back >= 120)) break;
        const taper = Math.max(0, (back - 90) / 30);
        q.y = Math.min(q.y, limit + (q.y - limit) * taper);
      }
    }
  }
  return first;
}

// Keep each original lip and pool fixed. The short flat inlet starts inside
// even the most recessed tarn shore and cuts the notch through the moraine.
function inlet(river, tarn) {
  const a = river.pts[0], length = distance(a, tarn), t = tarn.r * 0.8 / length;
  river.pts.unshift({ ...a, x: tarn.x + (a.x - tarn.x) * t, z: tarn.z + (a.z - tarn.z) * t, s: a.s - length * (1 - t) });
  for (const d of river.drops) { d.i++; d.j++; }
  river.falls = river.drops.map(d => d.j);
}

function outlet(river, target, pools) {
  const P = river.pts, end = P.at(-1), gap = distance(end, target);
  const last = river.drops.at(-1);
  let foot = last?.j ?? 0;
  if (last) {
    const pool = pools.find(p => p.id === last.pool);
    const clear = P[foot].s + 2 * pool.r;
    while (foot < P.length - 2 && P[foot].s < clear) foot++;
  }
  // Unbend the last few stations into the actual confluence. Distribute the
  // offset, rather than adding a sharp sideways spur or doubling back.
  const span = Math.max(50, gap * 2.5);
  let start = P.length - 1;
  while (start > foot && end.s - P[start].s < span) start--;
  const dx = target.x - end.x, dz = target.z - end.z, run = end.s - P[start].s;
  for (let i = start + 1; i < P.length; i++) {
    const q = P[i], t = (q.s - P[start].s) / run;
    const weight = t * t * (2 - t);
    q.x += dx * weight;
    q.z += dz * weight;
    q.s = P[i - 1].s + distance(P[i - 1], q);
  }
  // Ease the grade to zero at the join. Use as much upstream run as needed
  // without changing a fall's foot or introducing an uphill segment.
  const grade = Math.max(0.10, (P[foot].y - target.y) / Math.max(1, end.s - P[foot].s - 18));
  for (let i = foot + 1; i < P.length; i++) {
    const q = P[i], d = end.s - q.s;
    const limit = target.y + grade * (d < 36 ? d * d / 72 : d - 18);
    q.y = Math.max(target.y, Math.min(q.y, limit));
  }
  end.x = target.x; end.z = target.z; end.y = target.y;
}

/** Final coordinates and grades must come from the carved staircases, not
 * the pre-drop bank samples. A receiver is always earlier than its branches. */
export function connectReaches(rivers, tarns, pools) {
  for (const R of rivers) {
    const a = R.pts[0], tarn = tarns.find(t => t.outlet.x === a.x && t.outlet.z === a.z);
    if (tarn) inlet(R, tarn);
    const main = rivers.find(r => r.id === R.mouth);
    if (!main) continue;
    const end = R.pts.at(-1);
    // Join a basin downstream of its cascade, never the falling sheet
    // or the high step immediately beside it on the coarse terrain grid.
    const meet = nearest(main.pts, end, p => p.y <= end.y &&
      !main.drops.some(d => p.s >= main.pts[d.i].s - 10 && p.s < main.pts[d.j].s + 9));
    if (meet) outlet(R, meet, pools);
  }
}
