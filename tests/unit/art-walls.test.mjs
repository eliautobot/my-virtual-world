// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Art hangs on inside walls only (shared/edit.js artOnOuterWall; 2026-12-03, the product owner: "i still dont like that the
// outer walls of the building, where the windows are have hangable work options for frames"): the Art Gallery theme puts
// every frame on its hanging walls, all of a floor's the same length, benches and no sculpture; a frame against any of the building's own walls is refused where it is placed; an
// easel stands anywhere; a frame on an inside wall is fine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshLevel } from '../../server/world/generate.js';
import { coreFor } from '../../server/world/layouts.js';
import { artOnOuterWall, checkItem, interiorBounds, ART_OUTER_WHY } from '../../shared/edit.js';
import { CATALOG } from '../../shared/catalog.js';

const P = Math.PI, H = Math.PI / 2;
const building = (w, d, floors = 4) => { const B = { idx: 0, id: 'b0', type: 'office', w, d, floors, x: 0, z: 0, rot: 0, style: 'glass', door: { x: 0, w: 2.4 }, lv: [], colors: {} }; B.core = coreFor(B); return B; };

test('the Art Gallery theme hangs every frame on an inside wall, on floors of every size', () => {
  for (const [w, d] of [[12, 10], [16, 14], [24, 18], [32, 22], [40, 24]]) for (const f of [0, 1]) {
    const B = building(w, d), L = freshLevel(B, f, 4242 + w + f, 'gallery'), frames = L.items.filter(it => /^art_frame/.test(it.t));
    assert.ok(frames.length >= 2, `${w}×${d} floor ${f}: frames (${frames.length})`);
    for (const it of frames) assert.equal(artOnOuterWall(B, it), false, `${w}×${d} floor ${f}: frame ${it.id ?? ''} at ${it.x}, ${it.z} is on an outer wall`);
    // its hanging walls all the same length; benches, no sculpture (2026-12-03: "i dont like the sculptures")
    const lens = new Set(L.walls.map(q => Math.hypot(q[2] - q[0], q[3] - q[1]).toFixed(2)));
    assert.equal(lens.size, 1, `${w}×${d} floor ${f}: walls of one length (${[...lens].join(', ')})`);
    assert.ok(!L.items.some(it => /sculpture|stone_stack/.test(it.t)), `${w}×${d} floor ${f}: no sculpture`);
    assert.ok(L.items.some(it => it.t === 'gallery_bench'), `${w}×${d} floor ${f}: benches`);
  }
});

test('a frame against any of the building\'s own walls is refused where it is placed; inside, or an easel, it is fine', () => {
  const B = building(24, 18), ib = interiorBounds(B), L = { items: [], walls: [[0, -2, 0, 4, 0]] };
  const back = CATALOG.art_frame.rect[1];   // (its back is flush on the wall: its rect starts there)
  const outer = [
    { t: 'art_frame', x: 3, z: ib.z0 - back + 0.002, r: 0 },          // the back wall, facing in
    { t: 'art_frame', x: 3, z: ib.z1 + back - 0.002, r: P },          // the front wall
    { t: 'art_frame', x: ib.x0 - back + 0.002, z: 1, r: H },          // the left
    { t: 'art_frame_grand', x: ib.x1 + back - 0.002, z: 1, r: -H },   // the right
  ];
  for (const it of outer) {
    assert.equal(artOnOuterWall(B, it), true, JSON.stringify(it));
    assert.equal(checkItem(B, 1, L, it), ART_OUTER_WHY);
  }
  const inside = { t: 'art_frame', x: 0.06 - back + 0.002, z: 1, r: H };   // on the inside wall at x = 0, facing +x
  assert.equal(artOnOuterWall(B, inside), false);
  assert.equal(checkItem(B, 1, L, inside), null);
  const easel = { t: 'art_easel', x: 3, z: ib.z0 + 0.5, r: 0 };
  assert.equal(artOnOuterWall(B, easel), false, 'an easel stands anywhere');
  assert.equal(artOnOuterWall({ ...B, type: 'park' }, outer[0]), false, 'a park has no walls of its own');
  assert.equal(artOnOuterWall(B, { t: 'sign_wall', x: 3, z: ib.z0 + 0.09, r: 0 }), false, 'a sign is not art');
});
