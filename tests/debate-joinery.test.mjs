// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Check real triangles against the same post, pose and prop coordinates the sim and client use.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import './helpers/client-paths.mjs';
import { CATALOG, isServiceDesk } from '../shared/catalog.js';
import { buildGrid, nearestFree, flood } from '../shared/navgrid.js';
import { levelEntries } from '../shared/building.js';
import { floorAt } from '../shared/constants.js';
import { toWorld } from '../shared/geom.js';
import { A } from '../shared/anims.js';
import { RNG } from '../shared/rng.js';
import { buildLevel } from '../server/world/layouts.js';
import { WorldIndex } from '../server/sim/windex.js';
import { Brain } from '../server/sim/agents.js';
import { Plan } from '../server/sim/plan.js';
import { SEAT_REF } from '../client/js/render/seat-fix.js';

const { furnitureGeometry } = await import('../client/js/render/furniture.js');
const { DEB_SCREEN, DEB_BOARD_SCREEN } = await import('../client/js/render/furniture-debate.js');
const { DESK_TOP, DESK_FWD, DESK_LID } = await import('../client/js/render/char-props.js');
const desks = ['debate_reception', 'debate_desk', 'debate_dais'];
const benches = Array.from({ length: 5 }, (_, k) => k ? `debate_bench_r${k}` : 'debate_bench');
const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
function height(type, x, y, z, far = 1) {
  const ray = new T.Raycaster(new T.Vector3(x, y, z), new T.Vector3(0, -1, 0), 0, far);
  return ray.intersectObject(new T.Mesh(furnitureGeometry(type).geo, material))[0]?.point.y;
}
function near(value, target, name, tolerance = .0001) {
  assert.ok(Math.abs(value - target) < tolerance, `${name}: ${value} vs ${target}`);
}
function clear(type, min, max, part) {
  const box = new T.Box3(new T.Vector3(...min), new T.Vector3(...max));
  const g = furnitureGeometry(type).geo, tri = new T.Triangle(), ids = g.index.array;
  for (let i = 0; i < ids.length; i += 3) {
    tri.setFromAttributeAndIndices(g.attributes.position, ids[i], ids[i + 1], ids[i + 2]);
    if (box.intersectsTriangle(tri)) assert.fail(`${type} intrudes on ${part} at triangle ${i / 3}`);
  }
}

test('staff, moderator and tiered seats: supported under each hip, no panel through a body or knees', () => {
  for (const type of [...desks, ...benches]) {
    for (const { x, y = 0, z, anim } of CATALOG[type].slots) {
      if (!anim.startsWith('sit')) {
        clear(type, [x - .24, .02, z - .25], [x + .24, 1.85, z + .25], 'visitor');
        continue;
      }
      const hip = y + SEAT_REF.contact;
      for (const dx of [-.115, .115]) for (const dz of [-.07, .09]) {
        near(height(type, x + dx, hip + .06, z + SEAT_REF.hipZ + dz), hip, type);
      }
      clear(type, [x - .213, hip + .016, z - .156], [x + .213, y + 1.42, z + .223], 'torso');
      clear(type, [x - .218, hip + .015, z + .102], [x + .218, y + .67, z + .504], 'thighs');
      clear(type, [x - .224, y + .065, z + .27], [x + .224, y + .525, z + .621], 'shins');
    }
  }
});

test('both sizes of porter’s desk and the dais support laptop and cup across the full typing range', () => {
  for (const type of desks) for (const { x, y = 0, z, anim } of CATALOG[type].slots) {
    if (anim !== 'sit_type') continue;
    const t = y + DESK_TOP;
    for (const d of DESK_FWD) {
      for (const dx of [-.165, .165, -.305]) for (const dz of [-.17, .075, DESK_LID]) {
        near(height(type, x + dx, t + .015, z + d + dz), t, type, .003);
      }
    }
    clear(type, [x - .184, t + .006, z + .345], [x + .184, t + .266, z + DESK_FWD[1] + DESK_LID], 'laptop');
    clear(type, [x - .327, t + .005, z + .39], [x - .218, t + .131, z + .612], 'mug');
  }
});

test('both reception posts can be occupied at once; all 400 audience approaches and the dais are reachable', () => {
  const b = { idx: 0, x: 30, z: -77, base: 2, rot: 90, type: 'office', floors: 1, w: 30, d: 50, door: { x: 0, w: 3.2 }, lv: [0] };
  const level = buildLevel(b, 0, new RNG(413), { theme: 'debate' });
  level.items.forEach((it, i) => { it.id = i + 1; });
  const world = { buildings: [b], levels: [level] }, index = new WorldIndex(world);
  const grid = buildGrid(b, level);
  const reach = flood(grid, levelEntries(b, 0).map(p => nearestFree(grid, p.x, p.z, 3)));
  const nav = { approach: (lv, s) => ({ x: s.ax, z: s.az }) };
  const brain = new Brain({ world, index, nav, now: () => 0 });
  const holds = new Set();
  let audience = 0, staff = 0, visitors = 0, moderator = 0;
  for (const { it, slots } of index.slots(0).values()) for (const s of slots) {
    if (!['debate', 'staff', 'moderator', 'reception', 'debater'].includes(s.use)) continue;
    assert.ok(reach[nearestFree(grid, s.ax, s.az, 2)], `${it.t}: unreachable slot ${s.k}`);
    if (s.use === 'debate') { assert.ok(s.seated); audience++; }
    if (s.use === 'reception') { assert.ok(!s.seated); visitors++; }
    if (s.use !== 'staff' && s.use !== 'moderator') continue;
    if (s.use === 'staff') { assert.ok(isServiceDesk(it.t)); staff++; } else moderator++;
    const a = { i: holds.size, p: {} }, plan = new Plan(0, { x: 0, y: 0, z: 0, ctx: 0 });
    plan.tele = true;
    const post = brain.slotBegin(a, plan, 0, 0, it.id, s.k);
    assert.ok(post && s.seated);
    brain.slotHold(a, plan, post, 60);
    const held = plan.segs.at(-1), expected = toWorld(b, s.lx, s.lz);
    assert.equal(held.anim, A.sit_type);
    near(held.x, expected.x, it.t); near(held.z, expected.z, it.t);
    near(held.y, floorAt(b, 0) + s.y, it.t);
    near(held.yaw, Math.PI / 2 + it.r, it.t);
    assert.ok(held.up && !holds.has(held.sk));
    holds.add(held.sk);
    assert.equal(brain.reserve({ i: 99 }, 0, 0, it.id, s.k), false);
  }
  assert.deepEqual([audience, staff, visitors, moderator], [400, 2, 2, 1]);
});

test('the counter ledge is continuous, the two screen faces remain unobstructed', () => {
  for (let i = -80; i <= 80; i++) {
    const x = i / 25;
    for (const offset of [.01, .105]) {
      near(height('debate_reception', x, .988, .765 - .027 * x * x + offset), .987, 'stone shelf');
    }
  }
  for (const [type, s] of [['debate_screen', DEB_SCREEN], ['debate_board', DEB_BOARD_SCREEN]]) {
    clear(type, [-s.w / 2 + .001, s.y - s.h / 2 + .001, s.z + .003],
      [s.w / 2 - .001, s.y + s.h / 2 - .001, s.z + 1], 'live picture');
  }
});

test('repeated seats and single pieces stay finite, within budget and in a single opaque batch', () => {
  for (const type of [...desks, ...benches, 'debate_lectern', 'debate_board', 'debate_screen']) {
    const { geo, glass, parts } = furnitureGeometry(type);
    assert.ok(!glass && !parts);
    const budget = benches.includes(type) ? 268 : desks.includes(type) ? 7600 : type === 'debate_board' ? 4000 : 1200;
    assert.ok(geo.index.count > 0 && geo.index.count <= budget * 3, type);
    for (const a of Object.values(geo.attributes)) assert.ok(a.array.every(Number.isFinite), type);
    assert.ok(geo.index.array.every(i => i < geo.attributes.position.count), type);
  }
});
