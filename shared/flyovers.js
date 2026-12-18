// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// A flyover joins at its two feet. Each interior crossing creates a clearance
// envelope, not another node. Take the upper envelope of all climbs and the
// normal grade; the maximum of grade-limited curves is still grade-limited.
import { pointAt, project } from './roads.js';

export function buildFlyovers(R, profileAt) {
  const { net, prof, half, spans } = R;
  const issues = [], lifts = new Map();
  for (const c of net.crossings || []) {
    const { id, below, s, t } = c, G = net.geometry(id), B = net.geometry(below);
    const a = pointAt(G, s), b = pointAt(B, t), sin = Math.abs(a.dx * b.dz - a.dz * b.dx);
    const fail = message => issues.push({ id, below, message });
    if (net.get(below).flyover || id === below) { fail('Flyovers cannot cross themselves or another flyover.'); continue; }
    if (!B.closed && Math.min(t, B.length - t) < half.get(id) + 3) { fail('Join a flyover at its ends, not underneath the deck.'); continue; }
    if (sin < 0.5) { fail('Cross the lower road at a steeper angle (at least 30°).'); continue; }
    // Clear the whole skewed footprint, including the outer shoulders.
    const reach = (half.get(below) + half.get(id) * Math.sqrt(1 - sin * sin)) / sin + 5;
    const across = (half.get(id) + half.get(below)) / sin;
    const base = prof.get(id), grade = net.profileOf(id).maxGrade;
    // Measure the actual high side, not the theoretical grade over the
    // whole skew. 6.9 m includes deck thickness, crown rounding and curbs.
    let height = -Infinity;
    for (let d = -across; d <= across + 2; d += 2) {
      const station = B.closed ? ((t + d) % B.length + B.length) % B.length : t + d;
      height = Math.max(height, profileAt(prof.get(below), station) + 6.9);
    }
    const y = (lifts.get(id) || base.y).slice();
    const margin = 24;
    if (Math.min(s, G.length - s) < reach + margin + 12) { fail('Lengthen both approaches to the flyover.'); continue; }
    const before = issues.length;
    for (let i = 0; i < y.length; i++) {
      const u = i * base.d, need = height - grade * Math.max(0, Math.abs(u - s) - reach);
      if (need <= y[i]) continue;
      if (u < margin || G.length - u < margin || R.pads.some(p => (p.road === id || p.arms?.some(l => l.id === id)) &&
        Math.hypot(pointAt(G, u).x - p.x, pointAt(G, u).z - p.z) <= p.r + 5)) {
        const end = u < s ? 'start' : 'end';
        fail('Flyover too steep near the ' + end + '. Extend that approach or cross on flatter land.'); break;
      }
      y[i] = need;
    }
    if (issues.length > before) continue;
    lifts.set(id, y);
    const ranges = spans.get(id) || [];
    ranges.push([s - reach - 12, s + reach + 12]);
    spans.set(id, ranges);
    Object.assign(c, { x: a.x, z: a.z, across });
  }
  for (const [id, y] of lifts) {
    const base = prof.get(id), original = base.y.slice();
    // Ease the crests and the feet without moving the junction pads.
    for (let i = 2; i < y.length - 2; i++) {
      if (y[i] > original[i] || y[i - 2] > original[i - 2] || y[i + 2] > original[i + 2])
        base.y[i] = (y[i - 2] + y[i - 1] + y[i] + y[i + 1] + y[i + 2]) / 5;
    }
    const merged = [];
    for (const [a, b] of (spans.get(id) || []).sort((p, q) => p[0] - q[0])) {
      const prev = merged.at(-1);
      if (prev && a - prev[1] < 25) prev[1] = Math.max(prev[1], b);
      else merged.push([a, b]);
    }
    if (merged.length) spans.set(id, merged);
  }
  return issues;
}

// Timed residents have a 2D path. Where the two levels overlap, heading
// distinguishes the through road from the bridge even in the outside lanes.
export function driveLevel(R, x, z, fx, fz) {
  if (!R?.net?.crossings?.length) return null;
  for (const c of R.net.crossings) {
    const { id, below, across } = c;
    if (!across || Math.abs(x - c.x) > across + 35 || Math.abs(z - c.z) > across + 35) continue;
    const G = R.net.geometry(id), a = project(G, x, z);
    if (a.dist > R.half.get(id) || !R.onBridge(id, a.s)) continue;
    const B = R.net.geometry(below), b = project(B, x, z);
    if (b.dist <= R.half.get(below) + 1) {
      const score = p => Math.abs(p.dx * fx + p.dz * fz);
      if (score(pointAt(B, b.s)) > score(pointAt(G, a.s))) return R.surface(below, x, z);
    }
    return R.surface(id, x, z);
  }
  return null;
}
