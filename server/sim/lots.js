// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Who has which space of a world module's car park, and when (2026-12-13; the product owner, of a jam at the Art Center:
// "designated parkings spots for picking up and leaving characters ... taxis never actually park ... when someone needs
// to leave a new taxi appears in the pickup spot ... we need corrections for modules so jams dont happen").
// - Nothing is ever booked twice. A space taken for the time asked is never handed out again for it; with none free the
//   answer is "none" (−1), and the planner waits on foot or goes another way. (Before, a full car park gave every extra
//   car the space of the oldest booking of the past hour: one bay had 97 cars bound for it, and the aisle locked.)
// - A booking made for a drive lasts as long as that drive does: tied to its record (server/sim/drive-traffic.js), its
//   end follows the record's (a car held up in traffic keeps its space), and a drive called off gives it back.
// - Pick-up and drop-off spaces ("stands"): the few spaces nearest the door are kept for stopping, never for parking —
//   a taxi drops its passenger and goes; one called to the building appears there; a car of one's own with no space
//   free is left there for the valet.
// - The entrance: cars in and out through a module's gate are spaced (GATE_GAP) so a crowd arriving or leaving together
//   comes and goes as its road can take it — the wait is on foot, at the start, not in a queue on the road.
// Pure bookkeeping; the planner (server/sim/plan.js) asks, the drive records carry the bookings.

/** s between two cars booked through a module's gate the same way (in: from the road; out: to it) — about what its
 *  entrance lights let through (shared/road-kit.js CARPARK_TIMING: the module's road 8 s of every 44 s, the road through
 *  18 s and a left arrow), so a crowd leaving waits at the door, not in its cars. */
export const GATE_GAP = Object.freeze({ in: 5, out: 9 });
/** How many of a car park's spaces nearest its door are pick-up and drop-off stands. */
export function standCount(bays) { return bays >= 12 ? Math.min(4, Math.max(2, Math.round(bays / 10))) : 0; }

// A booking's end: its own; tied to a drive, as long as that drive keeps the space — a car coming in until it has gone
// from its space (its record's end), and until it is in it (`parked`, set as it gets there) PENDING s beyond that: held
// up on the way, it is still expected, and its space isn't promised to anyone else meanwhile; a car leaving until it has
// pulled out of it (`out`, set as it does) or its drive ends.
export const PENDING = 900;
const endOf = u => (u.rec ? Math.max(u.t1, u.leave ? (u.out ?? u.rec.t1 ?? u.t1) : (u.rec.t1 ?? u.t1) + (u.parked ? 0 : PENDING)) : u.t1);
export { endOf };

export class Lots {
  constructor() {
    this.books = new Map();   // module id → [{ k, t0, t1, rec?, stand }]
    this.gates = new Map();   // `${module id}:${in|out}` → [t]
  }
  /** The live bookings of a module (the long-finished dropped). */
  list(id, t) {
    const list = (this.books.get(id) || []).filter(u => endOf(u) > t - 600);
    this.books.set(id, list);
    return list;
  }
  busy(id, k, t0, t1, list = this.list(id, t0)) { return list.some(u => u.k === k && u.t0 < t1 && t0 < endOf(u)); }
  /** The spaces of `pool` taken at some moment from t0 to t1. */
  taken(id, t0, t1) {
    const out = new Set();
    for (const u of this.list(id, t0)) if (u.t0 < t1 && t0 < endOf(u)) out.add(u.k);
    return out;
  }
  /**
   * A free space in module plan A's car park from t0 to t1 (s): a parking bay (the free ones nearest the door first, a
   * few of them by `seed` so cars spread along the row) or, `stand`, a pick-up/drop-off stand; booked. null with none.
   */
  pick(A, t0, t1, { stand = false, seed = 0 } = {}) {
    const id = A.m.id, pool = stand ? A.stands : A.parking;
    if (!pool?.length) return null;
    const taken = this.taken(id, t0, t1), free = pool.filter(k => !taken.has(k));
    if (!free.length) return null;
    const k = stand ? free[0] : free[Math.abs(seed | 0) % Math.min(4, free.length)];
    const u = { k, t0, t1, stand };
    this.books.get(id).push(u);
    return u;
  }
  /** Whether a booking like that could be had (nothing booked). */
  can(A, t0, t1, { stand = false } = {}) {
    const pool = stand ? A.stands : A.parking;
    if (!pool?.length) return false;
    const taken = this.taken(A.m.id, t0, t1);
    return pool.some(k => !taken.has(k));
  }
  /** Tie booking u to drive record rec: it lasts as long as the drive does. */
  attach(u, rec) { if (u && rec) u.rec = rec; }
  /** Give booking u back. */
  release(u) { if (u) { u.t1 = -Infinity; u.rec = null; } }
  /** Whether a car may pass module m's gate (dir 'in' | 'out') at time t: no other within GATE_GAP of it. */
  gateFree(m, dir, t) {
    const list = this.gates.get(m.id + ':' + dir) || [];
    return !list.some(x => Math.abs(x - t) < GATE_GAP[dir]);
  }
  /** Book module m's gate (dir) at time t. */
  gateBook(m, dir, t) {
    const key = m.id + ':' + dir, list = (this.gates.get(key) || []).filter(x => x > t - 900);
    list.push(t); this.gates.set(key, list);
  }
}
