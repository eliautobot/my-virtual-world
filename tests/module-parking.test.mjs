// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// World modules' car parks and entrances without jams (2026-12-13; the product owner, of a jam at the Art Center:
// "designated parkings spots for picking up and leaving characters ... taxis never actually park ... a new taxi appears
// in the pickup spot ... we need corrections for modules so jams dont happen ... theres a signal that controls vehicles
// coming in and out"). Bookings are never doubled and last as long as their drive; taxis stop at the stands by the door
// and never park; a car of one's own with no bay free is left at a stand (the valet); a wait for a space is on foot,
// before setting out; each way keeps its own lane through the drive and the aisle (docks: a one-way loop); the module's
// entrance lights run a car park's timing; a car stuck coming in is left where it is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrivalOf, arrivalSpec, bayDrive, bayLeave, ARRIVAL_KINDS, LOT_LANE } from '../shared/module-arrival.js';
import { WORLD_KINDS, WORKSHOP_SURFACES, MOTOR_SURFACES, moduleDecor, checkWorldModule, levelFor, accessRoadPath, terminalSpec } from '../shared/world-modules.js';
import { toFrame, LANDSIDE } from '../shared/airport-layout.js';
import { DOCKS } from '../shared/dock-layout.js';
import { ARTC_SURFACES, ARTC_DRIVE } from '../shared/artcenter-layout.js';
import { RADIO_SURFACES } from '../shared/radio-layout.js';
import { DEB_SURFACES, DEB_LAMPS } from '../shared/debate-layout.js';
import { CATALOG } from '../shared/catalog.js';
import { CARPARK_TIMING, signalFor, walkFor, walkStart } from '../shared/road-kit.js';
import { generateWorld, createBuilding } from '../server/world/generate.js';
import { makeGrid } from '../shared/city.js';
import { defaultIsland, Island } from '../shared/terrain.js';
import { generateIslandRoads } from '../shared/island-roads.js';
import { RoadNetwork } from '../shared/roads.js';
import { Nav } from '../server/sim/nav.js';
import { Plan, Router } from '../server/sim/plan.js';
import { Lots, GATE_GAP, standCount } from '../server/sim/lots.js';
import { SERVICES, rideChoice } from '../shared/robotaxi.js';

const inRect = (p, r, g = 0) => p.s > r.s0 - g && p.s < r.s1 + g && p.f > r.f0 - g && p.f < r.f1 + g;
const lotOf = n => ({ m: { id: 'lot' }, stands: [0, 1], parking: Array.from({ length: n }, (_, k) => k + 2) });

test('bookings: a space is never handed out twice; none free is none; stands apart; a drive keeps its space as long as it lasts', () => {
  const L = new Lots(), A = lotOf(3);
  const got = [0, 1, 2].map(i => L.pick(A, 100, 200, { seed: i }));
  assert.equal(new Set(got.map(u => u.k)).size, 3, 'three cars, three bays');
  assert.equal(L.pick(A, 150, 250), null, 'full: no bay (before: the oldest booking\'s bay, again and again)');
  assert.ok(L.pick(A, 200, 300), 'free again once the first are done');
  const s0 = L.pick(A, 120, 130, { stand: true }), s1 = L.pick(A, 120, 130, { stand: true });
  assert.deepEqual([s0.k, s1.k].sort(), [0, 1], 'the stands are their own'); assert.equal(L.pick(A, 125, 128, { stand: true }), null);
  // tied to a drive: a car held up in traffic keeps its space; called off, it gives it back
  const L2 = new Lots(), B = lotOf(1), rec = { t1: 260 }, u = L2.pick(B, 100, 200);
  L2.attach(u, rec); rec.t1 = 420;
  assert.equal(L2.pick(B, 300, 400), null, 'late, still its');
  L2.release(u); assert.ok(L2.pick(B, 300, 400), 'given back');
  // leaving: its space is free once it has pulled out, not when its whole drive ends
  const L3 = new Lots(), C = lotOf(1), r3 = { t1: 2000 }, v = L3.pick(C, 100, 160); v.leave = true; L3.attach(v, r3);
  assert.equal(L3.pick(C, 300, 360), null, 'still in it'); v.out = 180; assert.ok(L3.pick(C, 300, 360), 'out of it');
  // the gate: cars the same way kept GATE_GAP apart
  assert.ok(L.gateFree({ id: 'g' }, 'in', 10)); L.gateBook({ id: 'g' }, 'in', 10);
  assert.ok(!L.gateFree({ id: 'g' }, 'in', 10 + GATE_GAP.in - 1)); assert.ok(L.gateFree({ id: 'g' }, 'in', 10 + GATE_GAP.in)); assert.ok(L.gateFree({ id: 'g' }, 'out', 10));
  assert.equal(standCount(46), 4); assert.equal(standCount(27), 3); assert.equal(standCount(8), 0);
});

/** What stands on a kind's grounds, as frame rectangles (as tests/module-arrival.test.mjs). */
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
function samples(pts, step = 0.5) {
  const out = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k], b = pts[k + 1], L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / step));
    for (let i = 0; i < n; i++) out.push({ x: a.x + (b.x - a.x) * i / n, z: a.z + (b.z - a.z) * i / n, dx: (b.x - a.x) / (L || 1), dz: (b.z - a.z) / (L || 1) });
  }
  return out;
}

test('each way keeps its own lane: a car coming in and one going out never meet nose to nose; both on the asphalt, clear of everything', () => {
  for (const kind of ARRIVAL_KINDS) {
    const m = { kind, x: 60, z: -20, rot: 0.7, y: 0 }, A = arrivalOf(m), F = p => toFrame(m, p.x, p.z), obs = obstacles(kind), road = asphalt(kind);
    const ks = [0, Math.floor(A.bays.length / 2), A.bays.length - 1];
    for (const k of ks) for (const [label, path] of [['in to', bayDrive(A, k)], ['out of', bayLeave(A, k)]]) {
      for (const p of samples(path, 0.25).map(F)) {
        for (const o of obs) assert.ok(!inRect(p, o, 0.9), `${kind}: a car ${label} bay ${k} passes ${o.label}`);
        assert.ok(road.some(r => inRect(p, r, 0.05)), `${kind}: a car ${label} bay ${k} leaves the asphalt at s ${p.s.toFixed(1)} f ${p.f.toFixed(1)}`);
      }
    }
    // nose to nose: a point of the way in and one of the way out, facing each other, closer side by side than a lane
    // (the queue's own reach, 2.25 m): never, away from the bays themselves (their last few metres cross the other lane)
    let worst = Infinity;
    for (const i of ks) for (const j of ks) {
      if (i === j) continue;   // (one space: never in and out at once)
      const In = samples(bayDrive(A, i)).slice(0, -12), Out = samples(bayLeave(A, j)).slice(12);
      for (const p of In) for (const q of Out) {
        if (p.dx * q.dx + p.dz * q.dz > -0.9) continue;
        const side = Math.abs((q.x - p.x) * p.dz - (q.z - p.z) * p.dx), along = Math.abs((q.x - p.x) * p.dx + (q.z - p.z) * p.dz);
        if (along < 3) worst = Math.min(worst, side);
      }
    }
    assert.ok(worst > 2.25, `${kind}: opposing lanes ${worst.toFixed(2)} m apart`);
  }
  assert.equal(LOT_LANE, 1.75);
  assert.ok(arrivalSpec('marina').out && arrivalSpec('lakedock').out && !arrivalSpec('artcenter').out, 'the docks drive a loop');
});

// ------------------------------------------------------------------ in a real world (as tests/module-arrival.test.mjs)
const world = generateWorld({ seed: 'module-parking', population: 0 }), g = makeGrid(world.grid);
world.terrain = defaultIsland({ seed: 'module-parking:island', city: { x0: g.minX, z0: g.minZ, x1: g.maxX, z1: g.maxZ }, plainY: 0.1 });
world.roads = generateIslandRoads(new Island(world.terrain), world.grid);
world.worldModules = [];
const um = v => Math.round(v * 1e6);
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
const placed = ['artcenter', 'debate'].map(place).filter(Boolean);
const nav = new Nav(world);
nav.walk();
const office = world.buildings.find(b => b && !b.gone && b.type === 'office' && b.base === undefined);

function trip(router, m, i, t, { taxi = null, leave = false } = {}) {
  const seen = [], B = world.buildings[m.terminal], A = nav.acc[office.idx][0], Bk = nav.acc[B.idx][0];
  router.onDrive = r => seen.push(r);
  const [from, to] = leave ? [Bk, A] : [A, Bk];
  const P = new Plan(t, { x: from.x, y: 0.15, z: from.z, ctx: -1 }), r = nav.rideCost(from, to);
  router.drive(P, from, to, r, { speed: 1.4, anim: 1, use: 1, i, ...(taxi && { taxi }) });
  return { P, d: seen[0], Ar: nav.arrival(m) };
}
const bayAt = (Ar, x, z) => Ar.bays.findIndex(b => Math.hypot(b.x - x, b.z - z) < 0.3);

test('taxis stop at the stands by the door and never park; one called to the building appears at a stand', () => {
  assert.ok(placed.length >= 1, 'modules placed');
  const router = new Router(world, nav);
  for (const m of placed) {
    const { d, Ar } = trip(router, m, 300, 9000, { taxi: SERVICES[0] }), n = d.pts.length / 2;
    const k = bayAt(Ar, d.pts[2 * n - 2], d.pts[2 * n - 1]);
    assert.ok(Ar.stands.includes(k), `${m.kind}: a taxi stops at a stand (${k})`);
    assert.ok(d.t1 - d.tOut <= 13, `${m.kind}: and goes as soon as its passenger is out`);
    const back = trip(router, m, 301, 9400, { taxi: SERVICES[0], leave: true }).d;
    assert.ok(Ar.stands.includes(bayAt(Ar, back.pts[0], back.pts[1])), `${m.kind}: a taxi called to it waits at a stand`);
    let i = 302; const Bk = nav.acc[world.buildings[m.terminal].idx][0];
    while (rideChoice(i, Bk, 9800)) i++;   // (a resident who drives itself there)
    const own = trip(router, m, i, 9800).d, n2 = own.pts.length / 2;
    assert.ok(Ar.parking.includes(bayAt(Ar, own.pts[2 * n2 - 2], own.pts[2 * n2 - 1])), `${m.kind}: a car of one's own parks in a bay, not at a stand`);
  }
});

test('a full car park: the next car of one\'s own is left at a stand for the valet; stands busy too, the wait is on foot before setting out; nothing ever doubled', () => {
  const router = new Router(world, nav), m = placed[0], Ar = nav.arrival(m), t = 20000;
  // every bay booked around the time a car would arrive
  const at = trip(router, m, 400, t).d, eta = at.tOut;
  for (const k of Ar.parking) nav.lots.list(m.id, eta).push({ k, t0: eta - 3000, t1: eta + 3000 });
  const v = trip(router, m, 401, t).d, n = v.pts.length / 2;
  assert.ok(Ar.stands.includes(bayAt(Ar, v.pts[2 * n - 2], v.pts[2 * n - 1])), 'left at a stand (the valet)');
  assert.ok(v.t1 - v.tOut <= 13, 'and taken away at once');
  for (const k of Ar.stands) nav.lots.list(m.id, eta).push({ k, t0: eta - 3000, t1: eta + 400 });
  const w = trip(router, m, 402, t);
  const firstMove = w.P.segs.find(s => !s.h);
  assert.ok(w.P.segs[0].h && w.P.segs[0].dur >= 100, `waits on foot first (${w.P.segs[0].dur?.toFixed?.(0)} s)`);
  assert.ok(firstMove, 'then goes');
  // a crowd for one building: never two in one space at once
  const router2 = new Router(world, nav), m2 = placed.at(-1), A2 = nav.arrival(m2);
  for (let i = 0; i < 80; i++) trip(router2, m2, 500 + i, 40000 + i * 3, { taxi: i % 4 === 0 ? SERVICES[1] : null });
  const list = nav.lots.list(m2.id, 40000);
  for (const u of list) for (const v2 of list) if (u !== v2 && u.k === v2.k) {
    const e = x => (x.rec ? Math.max(x.t1, x.rec.t1) : x.t1);
    assert.ok(!(u.t0 < e(v2) && v2.t0 < e(u)), `space ${u.k} booked twice at once`);
  }
  const gates = (nav.lots.gates.get(m2.id + ':in') || []).sort((a, b) => a - b);
  for (let k = 1; k < gates.length; k++) assert.ok(gates[k] - gates[k - 1] >= GATE_GAP.in - 1e-9, 'cars through the gate kept apart');
  assert.ok(A2.bays.length > 0);
});

test('a module\'s entrance lights run a car park\'s timing: the road through gets most of the time, the module\'s road its own turn, a short walk', () => {
  const island = new Island(world.terrain, { roads: world.roads }), plans = [...island.roads.plans.values()];
  for (const m of placed) {
    const own = world.roads.find(r => r.id === `road-${m.kind}`).id;
    const P = plans.find(p => p.arms.some(a => a.id === own));
    assert.ok(P, `${m.kind}: its entrance has a plan`);
    if (!P.signalized) continue;
    assert.equal(P.timing, CARPARK_TIMING, `${m.kind}: on a car park's timing`);
    const mod = P.arms.findIndex(a => a.id === own), main = P.arms.findIndex(a => a.id !== own);
    const green = arm => { let n = 0; for (let s = 0; s < CARPARK_TIMING.cycle; s += 0.5) if (signalFor(P, arm, s - P.sigOffset) === 2) n += 0.5; return n; };
    assert.equal(green(main), 18); assert.equal(green(mod), 8);
    for (let s = 0; s < CARPARK_TIMING.cycle; s += 0.5) assert.ok(!(signalFor(P, main, s) === 2 && signalFor(P, mod, s) === 2), 'never both green');
    const w = walkStart(P, 1000, 6); assert.equal(walkFor(P, w + 0.1), 2, 'walk when the walk starts');
  }
  // a junction of through roads keeps the city's timing
  assert.ok(plans.some(p => p.signalized && !p.timing), 'other junctions as they were');
});
