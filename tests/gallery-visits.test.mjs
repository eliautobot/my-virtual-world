// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The city at a gallery (server/sim/agents.js galleryVisit; 2026-12-03, the product owner: "they should come see the art
// itself not pretend they are looking at random locations ... especially if they are staring at a blank wall"): a day of
// the city with one Art Gallery floor, a few of its frames showing works (server/art/art.js hungAt), one frame left on the
// building's own wall from before: every resident looking at art stands before a frame showing a work — never an empty one,
// never that one; and a gallery with nothing on its walls has no visitors at all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld, freshLevel } from '../server/world/generate.js';
import { WorldIndex } from '../server/sim/windex.js';
import { generatePopulation } from '../server/sim/population.js';
import { Sim } from '../server/sim/sim.js';
import { Brain } from '../server/sim/agents.js';
import { interiorBounds } from '../shared/edit.js';
import { CATALOG } from '../shared/catalog.js';

function city() {
  const world = generateWorld({ seed: 'gallery-city', population: 600 });
  const B = world.buildings.find(b => b && !b.gone && b.type === 'office' && b.floors >= 3 && b.w >= 20 && b.d >= 15);
  const L = freshLevel(B, 1, 99, 'gallery');
  let n = 1; for (const it of L.items) it.id = n++;
  // a frame left on the building's own wall by an older layout (no art hangs there: shared/edit.js artOnOuterWall)
  const ib = interiorBounds(B), outer = { t: 'art_frame', x: ib.x0 + 3, z: ib.z0 - CATALOG.art_frame.rect[1] + 0.002, r: 0, id: n++ };
  L.items.push(outer); L.nid = n; L.b = B.idx; L.auto = 1;
  world.levels.push(L); B.lv[1] = world.levels.length - 1;
  const people = generatePopulation(world, new WorldIndex(world), { population: 600, roster: [] });
  return { world, people, B, L, outer };
}
/** A world day of the city with these frames showing works: every 'art' use seen. */
function day(hungIds) {
  const { world, people, B, L, outer } = city();
  const sim = new Sim(world, people, { budgetMs: 1e9 });
  const hung = new Set(hungIds(L));
  sim.artHung = (b, f) => (b === B.idx && f === 1 ? hung : new Set());
  const uses = [], useAt = Brain.prototype.useAt;
  Brain.prototype.useAt = function (a, P, b, f, u, dur, o = {}) {
    const r = useAt.call(this, a, P, b, f, u, dur, o);
    if (r && o.kind === 'gallery') uses.push({ b, f, use: r.st.s.use, id: r.st.id });
    return r;
  };
  try {
    let T = 0;
    sim.now = () => T;
    sim.clock = { simBase: 0, realBase: 0, rate: 1, dayBase: 9 * 3600, dayScale: 16 };
    sim.start();
    while (T < 12 * 3600 / 16) { T += 0.5; sim.tick(); sim.flush(); }
  } finally { Brain.prototype.useAt = useAt; }
  return { uses, hung, outer, B };
}

test('visitors stand before the frames showing works: never an empty one, never one on the building\'s own wall', () => {
  const { uses, hung, outer, B } = day(L => L.items.filter(it => it.t === 'art_frame' && it.x !== undefined).slice(0, 3).map(it => it.id));
  const art = uses.filter(u => u.use === 'art');
  assert.ok(art.length >= 5, `the city came to look (${art.length} looks)`);
  for (const u of art) {
    assert.equal(u.b, B.idx);
    assert.ok(hung.has(u.id), `frame ${u.id} shows a work (${[...hung].join(', ')})`);
    assert.notEqual(u.id, outer.id, 'never the frame on the outer wall');
  }
});

test('a gallery with nothing on its walls has no visitors', () => {
  const { uses } = day(() => []);
  assert.equal(uses.filter(u => u.use === 'art').length, 0);
});
