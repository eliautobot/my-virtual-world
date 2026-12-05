// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Debate Hall's grounds (shared/debate-layout.js, shared/world-modules.js): its benches and its fountain are the parks'
// own — the world's decorations people sit on (server/sim/decor-seats.js), made, moved and removed with the hall — laid
// where they make sense: the benches along the walk to the door, facing it, clear of the lawns, the hedges and everything
// that stands there; the fountain in the middle of its lawn's gravel round, with room all round it to walk up and sit on
// its rim; its lamps on the paving, off the walks' line.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { debateDecor, lawnPlan, DEB_LAWNS, DEB_BENCHES, DEB_LAMPS, DEB_PAD } from '../shared/debate-layout.js';
import { WORLD_KINDS, moduleDecor } from '../shared/world-modules.js';
import { toFrame } from '../shared/airport-layout.js';
import { CATALOG } from '../shared/catalog.js';

const overlap = (a, b) => a.s0 < b.s1 && b.s0 < a.s1 && a.f0 < b.f1 && b.f0 < a.f1;
const inside = (p, r, pad = 0) => p.s > r.s0 - pad && p.s < r.s1 + pad && p.f > r.f0 - pad && p.f < r.f1 + pad;
/** An item's local point (x, z) in the world, the item at (d.x, d.z) turned d.r (as FB.push / makeRotationY). */
const itemToWorld = (d, x, z) => ({ x: d.x + x * Math.cos(d.r) + z * Math.sin(d.r), z: d.z - x * Math.sin(d.r) + z * Math.cos(d.r) });

test('the hall\'s benches and fountain are the parks\' own decorations, laid where they make sense', () => {
  const structs = WORLD_KINDS.debate.structures, hedges = DEB_LAWNS.flatMap(L => lawnPlan(L).hedges.map(([s0, f0, s1, f1]) => ({ s0, f0, s1, f1 })));
  for (const rot of [0, 1.1, -2.4, Math.PI, 4.712]) {
    const m = { kind: 'debate', x: 300, z: -120, rot, y: 2 }, d = debateDecor(m);
    assert.deepEqual(moduleDecor(m), d, 'the module\'s own decorations');
    const benches = d.filter(x => x.t === 'bench'), fountains = d.filter(x => x.t === 'fountain');
    assert.equal(benches.length, DEB_BENCHES.length); assert.equal(fountains.length, 1);
    for (const b of benches) {
      const p = toFrame(m, b.x, b.z), ahead = toFrame(m, ...Object.values(itemToWorld(b, 0, 1)));   // (the catalog's bench faces its +z)
      assert.ok(Math.abs(ahead.s - p.s) < 0.01 && Math.sign(ahead.f - p.f) === -Math.sign(p.f), `at rot ${rot} it faces the walk`);
      assert.ok(Math.abs(p.f) < 5 && p.s > 20 && p.s < 33, 'beside the walk to the door, between the lawns');
      const r = { s0: p.s - 0.95, s1: p.s + 0.95, f0: p.f - 0.3, f1: p.f + 0.3 };
      for (const S of structs) assert.ok(!overlap(r, S), `clear of the ${S.label}`);
      for (const L of DEB_LAWNS) assert.ok(!overlap(r, L), 'off the lawns');
      assert.ok(Math.abs(p.f) + 0.3 < 4.8 && Math.abs(p.f) - 0.3 > 2.5, 'its back to the hedge, the walk open before it');
    }
    // the fountain: the middle of its lawn's round; its rim's seats reached from the gravel, clear of the hedges
    const f = fountains[0], fp = toFrame(m, f.x, f.z), P = lawnPlan(DEB_LAWNS.find(L => lawnPlan(L).piece === 'fountain'));
    assert.ok(Math.hypot(fp.s - P.ms, fp.f - P.mf) < 0.02, 'in the middle of its round');
    const rim = CATALOG.fountain.rect;
    assert.ok(P.round.r > Math.hypot(rim[2], 0) + 1.2, 'a ring of gravel round it to walk on');
    for (const sl of CATALOG.fountain.slots) {
      const a = toFrame(m, ...Object.values(itemToWorld(f, sl.ax, sl.az)));
      assert.ok(Math.hypot(a.s - P.ms, a.f - P.mf) < P.round.r - 0.2, 'each seat is reached from the round');
      for (const h of hedges) assert.ok(!inside(a, h, 0.3), 'not from a hedge');
    }
    for (const S of structs) assert.ok(!overlap({ s0: P.ms - 3, s1: P.ms + 3, f0: P.mf - 3, f1: P.mf + 3 }, S), `nothing stands in it (${S.label})`);
  }
});

test('the hall\'s lamps: a few, on the paving by the walk, none on it', () => {
  assert.ok(DEB_LAMPS.length <= 4, 'the entrance is not a forest of lamp posts');
  for (const [s, f] of DEB_LAMPS) {
    assert.ok(Math.abs(f) > 3.6, 'off the walk\'s line');
    assert.ok(Math.abs(s) < DEB_PAD.hs && Math.abs(f) < DEB_PAD.hf);
    for (const L of DEB_LAWNS) assert.ok(!inside({ s, f }, L), 'not in a lawn');
  }
});
