// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// How people come and go at a world module's building (shared/module-arrival.js; the product owner, 2026-12-04: agents
// went "through the back wall and into the building ... the front of the building modules is accessed through the front
// parking area ... their vehicle should park on the parking spots and thats where they get off ... similar for all
// building modules"). For every kind with a building, at any turn: its way on foot runs from the door out to the gate
// where its access road meets it, its drive from the gate to the aisle, each bay opens on to the aisle; nothing of it
// passes through anything that stands on the module (its building included), its lamps, its trees and benches; a car
// keeps clear of them too and stays on the car park's asphalt; no bay lies on a walkway, the drive or another bay. Then,
// in a real world with modules placed: the building's access goes out by its front to its own gate (not straight to the
// nearest road), a resident driving to it parks in a bay and walks up from there, no two cars take one bay at a time,
// and someone on its grounds (on its benches) leaves along its paths.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrivalSpec, arrivalOf, bayDrive, bayWalk, ARRIVAL_KINDS, rowBays } from '../shared/module-arrival.js';
import { WORLD_KINDS, WORKSHOP_SURFACES, MOTOR_SURFACES, moduleDecor, checkWorldModule, levelFor, accessRoadPath, terminalSpec, roadEndOf } from '../shared/world-modules.js';
import { toFrame, toWorldAt, LANDSIDE } from '../shared/airport-layout.js';
import { DOCKS } from '../shared/dock-layout.js';
import { ARTC_SURFACES, ARTC_DRIVE, ARTC_PARKING } from '../shared/artcenter-layout.js';
import { RADIO_SURFACES } from '../shared/radio-layout.js';
import { DEB_SURFACES, DEB_LAMPS } from '../shared/debate-layout.js';
import { CATALOG } from '../shared/catalog.js';
import { generateWorld, createBuilding } from '../server/world/generate.js';
import { makeGrid } from '../shared/city.js';
import { defaultIsland, Island } from '../shared/terrain.js';
import { generateIslandRoads } from '../shared/island-roads.js';
import { RoadNetwork } from '../shared/roads.js';
import { Nav } from '../server/sim/nav.js';
import { Plan, Router } from '../server/sim/plan.js';
import { VEH_CAR } from '../shared/proto.js';

const inRect = (p, r, g = 0) => p.s > r.s0 - g && p.s < r.s1 + g && p.f > r.f0 - g && p.f < r.f1 + g;
/** Points every `step` m along a polyline (frame points { s, f }). */
function along(pts, step = 0.25) {
  const out = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1], L = Math.hypot(b.s - a.s, b.f - a.f), n = Math.max(1, Math.ceil(L / step));
    for (let i = 0; i <= n; i++) out.push({ s: a.s + (b.s - a.s) * i / n, f: a.f + (b.f - a.f) * i / n });
  }
  return out;
}
/** What stands on a kind's grounds, as frame rectangles: its structures (its building too), its decorations' footprints
 *  (benches, tables, trees, its fountain), its lamp posts. */
function obstacles(kind) {
  const m0 = { kind, x: 0, z: 0, rot: 0, y: 0 }, out = WORLD_KINDS[kind].structures.map(S => ({ ...S }));
  for (const d of moduleDecor(m0)) {
    const R = CATALOG[d.t].rect, c = Math.abs(Math.cos(d.r)), n = Math.abs(Math.sin(d.r)), hx = (R[2] - R[0]) / 2, hz = (R[3] - R[1]) / 2;
    const hs = hx * c + hz * n, hf = hx * n + hz * c, p = toFrame(m0, d.x, d.z);
    out.push({ label: d.t, s0: p.s - hs, s1: p.s + hs, f0: p.f - hf, f1: p.f + hf });
  }
  const lamps = DOCKS[kind]?.plan.lamps || (kind === 'debate' ? DEB_LAMPS : kind === 'artcenter' ? [ARTC_DRIVE.f0 - 1.2, ARTC_DRIVE.f1 + 1.2].flatMap(f => [39, 46].map(s => [s, f])) : []);
  for (const [s, f] of lamps) out.push({ label: 'a lamp post', s0: s - 0.2, s1: s + 0.2, f0: f - 0.2, f1: f + 0.2 });
  return out;
}
/** The car park's asphalt (and its drive), as frame rectangles. */
function asphalt(kind) {
  const of = list => list.filter(r => r[4] === 'asphalt').map(([s0, f0, s1, f1]) => ({ s0, f0, s1, f1 }));
  if (kind === 'artcenter') return of(ARTC_SURFACES);
  if (kind === 'radio') return of(RADIO_SURFACES);
  if (kind === 'dealership') return of(MOTOR_SURFACES);
  if (kind === 'bodyshop' || kind === 'mechanic') return of(WORKSHOP_SURFACES);
  if (kind === 'debate') return of(DEB_SURFACES);
  if (DOCKS[kind]) return of(DOCKS[kind].plan.surfaces);
  const L = LANDSIDE;
  return [{ s0: L.park, f0: L.f0, s1: L.parkEnd, f1: L.f1 }, { s0: L.park, f0: L.entry[0], s1: L.edge + 0.5, f1: L.entry[1] }];
}

test('every building module: its way in on foot and by car, its bays — clear of everything on it, on its asphalt', () => {
  assert.deepEqual([...ARRIVAL_KINDS].sort(), Object.keys(WORLD_KINDS).filter(k => WORLD_KINDS[k].structures.some(S => S.building)).sort(), 'every kind with a building has one');
  for (const kind of ARRIVAL_KINDS) {
    const S = arrivalSpec(kind), K = WORLD_KINDS[kind], obs = obstacles(kind), road = asphalt(kind);
    assert.deepEqual(S.gate, [K.roadEnd.s, K.roadEnd.f], `${kind}: in and out by its gate, where its access road meets it`);
    assert.ok(Math.hypot(S.walk[0][0] - K.door.s, S.walk[0][1] - K.door.f) < 1.6, `${kind}: its walk starts at its door`);
    assert.ok(S.bays.length >= 20, `${kind}: ${S.bays.length} bays`);
    for (const m of [{ kind, x: 120, z: -40, rot: 0, y: 3 }, { kind, x: -300, z: 75, rot: 2.2, y: 3 }]) {
      const A = arrivalOf(m), F = p => toFrame(m, p.x, p.z);
      // on foot: from the door to the gate, nothing in the way (its first metre: out of the door)
      for (const p of along(A.foot.map(F)).filter(p => Math.hypot(p.s - S.walk[0][0], p.f - S.walk[0][1]) > 1.2))
        for (const o of obs) assert.ok(!inRect(p, o, 0.3), `${kind}: its walk passes ${o.label} at s ${p.s.toFixed(1)} f ${p.f.toFixed(1)}`);
      A.bays.forEach((B, k) => {
        // a car in to bay k: clear of everything by its half width, on the asphalt
        for (const p of along(bayDrive(A, k).map(F))) {
          for (const o of obs) assert.ok(!inRect(p, o, 0.9), `${kind}: a car to bay ${k} passes ${o.label} at s ${p.s.toFixed(1)} f ${p.f.toFixed(1)}`);
          assert.ok(road.some(r => inRect(p, r, 0.05)), `${kind}: a car to bay ${k} leaves the asphalt at s ${p.s.toFixed(1)} f ${p.f.toFixed(1)}`);
        }
        // its resident's walk from the bay to the door: nothing in the way
        for (const p of along(bayWalk(A, k).map(F)).filter(p => Math.hypot(p.s - S.walk[0][0], p.f - S.walk[0][1]) > 1.2))
          for (const o of obs) assert.ok(!inRect(p, o, 0.3), `${kind}: the walk from bay ${k} passes ${o.label}`);
      });
    }
    // no two bays on one place; none on a walkway or across the drive
    for (let i = 0; i < S.bays.length; i++) for (let j = i + 1; j < S.bays.length; j++) assert.ok(Math.hypot(S.bays[i][0] - S.bays[j][0], S.bays[i][1] - S.bays[j][1]) > 2.4, `${kind}: bays ${i} and ${j} apart`);
    for (const [s, f] of S.bays) for (const [a, b, c, d] of S.walkways) assert.ok(!(s > a && s < c && f > b && f < d), `${kind}: a bay on its walkway`);
  }
  assert.deepEqual(rowBays(0, 13, 2.6, [[4, 6]]).map(b => b.f0), [0, 7.8, 10.4], 'a row\'s bays: those over a gap left out');
  assert.equal(ARTC_PARKING.rows.length, 2);
});

// ------------------------------------------------------------------ in a real world
const world = generateWorld({ seed: 'module-arrival', population: 0 }), g = makeGrid(world.grid);
world.terrain = defaultIsland({ seed: 'module-arrival:island', city: { x0: g.minX, z0: g.minZ, x1: g.maxX, z1: g.maxZ }, plainY: 0.1 });
world.roads = generateIslandRoads(new Island(world.terrain), world.grid);
world.worldModules = [];
const um = v => Math.round(v * 1e6);
/** A module placed as an administrator places one: where it fits, levelled, its access road laid, its building put up. */
function place(kind) {
  const island = new Island(world.terrain, { roads: world.roads }), net = RoadNetwork.fromJSON(world.roads), T = world.terrain;
  const env = { heightAt: (x, z) => island.height(x, z), isWater: (x, z) => !!island.waterAt(x, z), roads: net };
  for (let k = 0; k < 4000; k++) {
    const a = k * 2.399, rr = T.radius * (0.15 + (k % 11) * 0.06), m = { kind, x: T.center.x + Math.cos(a) * rr, z: T.center.z + Math.sin(a) * rr, rot: (k % 8) * Math.PI / 4, name: kind };
    if (checkWorldModule(world, m, env)) continue;
    const pts = accessRoadPath(m, net); if (!pts) continue;
    m.id = `wm${world.worldModules.length}`; m.y = levelFor(env.heightAt, m);
    world.roads = [...world.roads, { id: `road-${kind}`, profile: 'country', name: `${kind} road`, closed: false, pts: pts.map(p => (p.r ? { x: um(p.x), z: um(p.z), r: um(p.r) } : { x: um(p.x), z: um(p.z) })) }];
    const B = createBuilding(world, terminalSpec(m), 7);
    m.terminal = B.idx; world.worldModules = [...world.worldModules, m];
    return m;
  }
  return null;
}
const placed = ['artcenter', 'debate', 'radio'].map(place).filter(Boolean);
// a road along the back of the first (as the product owner's art center had a city road behind it, nearer its door than
// its own gate): its people still go out by the front
{ const m = placed[0], P = WORLD_KINDS[m.kind].pad, s = P.sc - P.hs - 3, a = toWorldAt(m, s, -P.hf), b = toWorldAt(m, s, P.hf);
  world.roads = [...world.roads, { id: 'road-behind', profile: 'country', name: 'Back Road', closed: false, pts: [{ x: um(a.x), z: um(a.z) }, { x: um(b.x), z: um(b.z) }] }]; }
const nav = new Nav(world), W = nav.walk();

test('a building module is reached by its front, from its own gate; its grounds along its paths', () => {
  assert.ok(placed.length >= 2, `modules placed (${placed.map(m => m.kind).join(', ')})`);
  for (const m of placed) {
    const B = world.buildings[m.terminal], acc = nav.acc[B.idx][0], gate = roadEndOf(m);
    assert.ok(acc.lot && acc.via, `${m.kind}: its access is its own way`);
    assert.ok(Math.hypot(W.X[acc.node] - gate.x, W.Z[acc.node] - gate.z) < 25, `${m.kind}: it joins the footpaths at its gate`);
    if (m === placed[0]) { const old = nav.walkAccess(acc.x, acc.z); assert.ok(Math.hypot(W.X[old.node] - gate.x, W.Z[old.node] - gate.z) > 40, 'the road behind it is nearer its door than its gate (the case it was going wrong in)'); }
    // out on foot to somewhere far along the roads: never through its building, out by its gate
    let far = -1, fd = 0; for (let n = 0; n < W.N; n += 5) { const d = Math.hypot(W.X[n] - m.x, W.Z[n] - m.z); if (d > fd && d < 1500) { fd = d; far = n; } }
    const r = nav.walkRoute(acc, nav.walkAccess(W.X[far], W.Z[far]), true), S = WORLD_KINDS[m.kind].structures.find(x => x.building);
    const pts = r.pts.map(p => toFrame(m, p.x, p.z));
    for (const p of pts.slice(2)) assert.ok(!inRect(p, S, -0.3), `${m.kind}: its walk out never crosses its building (s ${p.s.toFixed(1)} f ${p.f.toFixed(1)})`);
    assert.ok(r.pts.some(p => Math.hypot(p.x - gate.x, p.z - gate.z) < 2), `${m.kind}: out by its gate`);
    // re-planned where it stands on its grounds (beside its car in a bay, say): straight along its paths to the door,
    // never out to its gate and back
    for (const b of nav.arrival(m).bays.filter((_, k) => k % 9 === 0)) {
      const A = nav.accessAt(b.x, b.z), r2 = nav.walkRoute(A, acc, true), L = r2.pts.reduce((s, p, k) => s + (k ? Math.hypot(p.x - r2.pts[k - 1].x, p.z - r2.pts[k - 1].z) : 0), 0);
      assert.ok(r2.pts.every(p => Math.hypot(p.x - gate.x, p.z - gate.z) > 8), `${m.kind}: from a bay to the door without going out to its gate`);
      assert.ok(L < Math.hypot(b.x - acc.x, b.z - acc.z) * 1.6 + 15, `${m.kind}: from a bay to the door the short way (${L.toFixed(0)} m)`);
      for (const p of r2.pts.map(p => toFrame(m, p.x, p.z)).slice(0, -2)) assert.ok(!inRect(p, S, -0.3), `${m.kind}: from a bay never through its building`);
    }
    // from its benches (on its grounds): along its paths, out by its gate
    for (const d of moduleDecor(m)) {
      const A = nav.accessAt(d.x, d.z), q = nav.accessPts(A).map(p => toFrame(m, p.x, p.z));
      assert.ok(A.via, `${m.kind}: its ${d.t} is reached along its paths`);
      for (const p of q) assert.ok(!inRect(p, S, -0.3), `${m.kind}: from its ${d.t} never through its building`);
    }
  }
});

test('a resident driving to a building module parks in a bay of its car park and walks up from there; no two cars in one bay', () => {
  const C = world.buildings.find(b => b && !b.gone && b.type === 'office' && b.base === undefined);
  const router = new Router(world, nav), seen = [];
  router.onDrive = r => seen.push(r);
  for (const m of placed) {
    const B = world.buildings[m.terminal], A = nav.acc[C.idx][0], Bk = nav.acc[B.idx][0], Ar = nav.arrival(m);
    const bays = new Set();
    for (let i = 0; i < 3; i++) {   // three arriving together: three bays
      seen.length = 0;
      const P = new Plan(9000, { x: A.x, y: 0.15, z: A.z, ctx: -1 }), r = nav.rideCost(A, Bk);
      assert.ok(r, `${m.kind}: a drive there`);
      router.drive(P, A, Bk, r, { speed: 1.4, anim: 1, use: 1, i: 40 + i });
      const d = seen[0]; assert.ok(d, `${m.kind}: it drives`);
      const n = d.pts.length / 2, end = { x: d.pts[2 * n - 2], z: d.pts[2 * n - 1] };
      const k = Ar.bays.findIndex(b => Math.hypot(b.x - end.x, b.z - end.z) < 0.3);
      assert.ok(k >= 0, `${m.kind}: its car stops in a bay`);
      assert.ok(!bays.has(k), `${m.kind}: a bay of its own`); bays.add(k);
      // its way in: through the gate, along the drive (never round the back of the building)
      const gate = roadEndOf(m);
      let through = false; for (let j = 0; j < n; j++) if (Math.hypot(d.pts[2 * j] - gate.x, d.pts[2 * j + 1] - gate.z) < 6) through = true;
      assert.ok(through, `${m.kind}: in by its gate`);
      // out of the car at the bay, then on foot up to the door; never through the building
      let t = 9000, out = null; const S = WORLD_KINDS[m.kind].structures.find(x => x.building);
      for (const s of P.segs) { const e = t + s.dur; if (!out && s.veh !== VEH_CAR && t >= d.tOut - 1e-6) out = s; if (t >= d.tOut - 1e-6 && s.veh !== VEH_CAR) assert.ok(!inRect(toFrame(m, s.x, s.z), S, -0.3) || Math.hypot(s.x - Bk.x, s.z - Bk.z) < 1.5, `${m.kind}: its walk in never through the building`); t = e; }
      assert.ok(out && Math.hypot(out.x - end.x, out.z - end.z) < 2.5, `${m.kind}: it gets out beside its car`);
      const last = P.segs.at(-1); assert.ok(Math.hypot(last.x - Bk.x, last.z - Bk.z) < 1.5, `${m.kind}: and walks to the door`);
    }
    // and leaving: from a bay too, out through the gate
    seen.length = 0;
    const P = new Plan(20000, { x: Bk.x, y: 0.15, z: Bk.z, ctx: -1 });
    router.drive(P, Bk, A, nav.rideCost(Bk, A), { speed: 1.4, anim: 1, use: 1, i: 50 });
    const d = seen[0], start = { x: d.pts[0], z: d.pts[1] };
    assert.ok(Ar.bays.some(b => Math.hypot(b.x - start.x, b.z - start.z) < 0.3), `${m.kind}: leaving, its car waits in a bay`);
  }
});
