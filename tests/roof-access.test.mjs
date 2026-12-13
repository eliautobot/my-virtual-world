// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Public roof stops are derived from the shell, not from saved rooms.
import assert from 'node:assert/strict';
import test from 'node:test';
import { testCity } from './helpers/world.mjs';
import { floorAt, ctxOf, ROOF, ELEVATOR_BASE, ELEVATOR_PER_FLOOR } from '../shared/constants.js';
import { PlayerNav } from '../shared/playernav.js';
import { AIRCRAFT } from '../shared/aircraft-specs.js';
import { PF_USING } from '../shared/playerproto.js';
import { F_HIDDEN } from '../shared/proto.js';
import { toWorld, itemToLocal } from '../shared/geom.js';
import { findPath, walkable } from '../shared/navgrid.js';
import { roofAccess, roofLevel, roofPoint, liftStops, validFloor, roofEntries } from '../shared/roof-access.js';
import { Players } from '../server/world/players.js';
import { Editor } from '../server/world/edit.js';
import { Fleet } from '../server/world/aircraft.js';
import { FlightCrew } from '../server/play/flight-crew.js';
import { Sim } from '../server/sim/sim.js';
import { Plan, evalPlan } from '../server/sim/plan.js';
import { placesSource } from '../server/interactions/sources/places.js';
import { piecesOn, furnitureSource } from '../server/interactions/sources/furniture.js';

function scene(kind = 'garden') {
  const { world, people, index } = testCity({ seed: 'deck', population: 50 });
  const B = world.buildings.filter(b => b && b.type === 'office' && b.floors > 2).sort((a, b) => b.d*b.w - a.d*a.w)[0];
  B.roofKind = kind; B.roofSigns = [];
  const sim = new Sim(world, people, { index, budgetMs: 1e9 });
  sim.now = () => 0;
  sim.clock = { simBase: 0, realBase: 0, rate: 1, dayBase: 10 * 3600, dayScale: 16 };
  sim.start();
  const out = [];
  const players = Object.assign(Object.create(Players.prototype), {
    world, nav: new PlayerNav(world), byId: new Map(), canPlay: () => true, now: () => 0,
    toAccount: (_, m) => out.push(m),
  });
  return { B, sim, world, players, out };
}

function landing(B, f) {
  const p = liftStops(B, f)[0];
  return { ...toWorld(B, p.x, p.z), y: floorAt(B, f), ctx: ctxOf(B.idx, f), lx: p.x, lz: p.z };
}

test('one-storey and tall roofs: independent level, no 61st floor, no through-walls, all seats connected', () => {
  const { B, world, players, sim } = scene();
  const one = world.buildings.find(b => b?.floors === 1 && roofAccess(b));
  assert.ok(one);
  for (const b of [one, B]) {
    const n = b.floors, lv = b.lv.slice(), lo = landing(b, 0), up = landing(b, ROOF);
    const level = roofLevel(b), { stop, plan } = roofAccess(b);
    assert.equal(players.nav.ok(up.x, up.z, up.ctx), true);
    assert.equal(players.nav.ok(lo.x, lo.z, lo.ctx), true);
    assert.equal(validFloor(b, n), false);
    assert.equal(players.refuse(lo, up.x, up.z, up.ctx, 0, .05), null);
    assert.equal(players.refuse(up, lo.x, lo.z, lo.ctx, 0, .05), null);
    assert.equal(players.refuse(up, up.x, up.z, -1, 0, .05), 'no_door');
    assert.equal(players.refuse({ ...lo, ctx: -1 }, up.x, up.z, up.ctx, 0, .05), 'no_door');
    assert.equal(walkable(level.grid, plan.core.x, plan.core.z), false);
    assert.equal(walkable(level.grid, 0, b.d/2 - .05), false);
    assert.deepEqual(lv, b.lv);
    assert.equal(b.floors, n);
    assert.equal(sim.index.entry(b.idx, ROOF, 99999), null);
    const P = new Plan(0, lo);
    const o = { speed: 1.3, anim: 1, use: 0 };
    sim.brain.router.travel(P, up, o);
    assert.equal(P.ctx, up.ctx);
    assert.equal(P.y, up.y);
    sim.brain.router.travel(P, lo, o);
    assert.equal(P.ctx, lo.ctx);
    assert.equal(P.y, lo.y);
    const rides = P.segs.filter(s => s.flags & F_HIDDEN);
    assert.deepEqual(rides.map(s => s.dur), Array(2).fill(ELEVATOR_BASE + n * ELEVATOR_PER_FLOOR));
    for (const it of level.items) {
      const q = itemToLocal(it, 0, it.slots[0].az);
      assert.ok(findPath(level.grid, stop.x, stop.z, q.x, q.z));
      assert.equal(sim.index.entry(b.idx, ROOF, it.id).slots[0].use, 'relax');
    }
  }
  assert.equal(roofAccess({ ...B, shell: 'custom' }), null);
  assert.equal(roofAccess({ ...B, gone: true }), null);
  assert.equal(roofAccess({ ...B, type: 'park' }), null);
});

test('agent can choose roof, take a lift, reserve an actual seat, stand up and get back inside', () => {
  const { B, sim, players } = scene(), b = B.idx, a = sim.agents.find(a => a?.plan);
  const lo = landing(B, 0), up = landing(B, ROOF), P = new Plan(0, lo);
  const ctx = { sim, a, i: a.i, p: a.p, me: lo, now: 0, rec: { name: 'Visitor' } };
  const choice = placesSource().near(ctx).find(x => x.go?.f === ROOF);
  assert.equal(choice?.go.b, b);
  assert.match(choice.label, /roof/i);
  assert.ok(piecesOn(sim.brain, a.p, { b, f: ROOF }).size);
  assert.ok(sim.brain.floorVisit(a, P, { b, f: ROOF }));
  assert.equal(P.ctx, up.ctx);
  assert.ok(P.seat);
  assert.ok(P.segs.some(s => s.flags & F_HIDDEN));
  const seat = roofEntries(B).find(e => Math.hypot(e.x - P.x, e.z - P.z) < .01);
  assert.ok(seat);
  assert.equal(players.refuse(P, P.x, P.z, P.ctx, PF_USING, .1), null);
  P.standUp();
  sim.brain.router.travel(P, lo, { speed: 1.3, anim: 1, use: 0 });
  assert.equal(P.ctx, lo.ctx);
  assert.equal(P.segs.filter(s => s.flags & F_HIDDEN).length, 2);
});

test('helicopter needs a stopped, clear landing; pilot, agent, occupied roof and parked aircraft follow edits', () => {
  const { B, sim, world, players, out } = scene('helipad');
  world.worldModules = [{ id: 'a', kind: 'airport', name: 'Airfield', x: B.x+500, z: B.z, y: 0, rot: 0 }];
  let ms = 0;
  const fleet = new Fleet({ world: () => world, players, now: () => ms });
  const heli = [...fleet.all.values()].find(a => AIRCRAFT[a.type].kind === 'heli');
  const ws = { pid: 1, readyState: 1, send: data => out.push(JSON.parse(data)) };
  const p = { id: 1, ...heli.home, ctx: -1, ver: 0, flags: 0 };
  players.byId.set(1, p);
  const gear = AIRCRAFT[heli.type].gearH, { pad, core } = roofAccess(B).plan;
  const point = toWorld(B, ...pad.pos);
  const pose = { ...point, y: floorAt(B, ROOF) + gear, q: [0, 0, 0, 1], g: 1, v: 0 };
  fleet.board(ws, { id: heli.id });
  for (const bad of [{ g: 0 }, { v: 5 }, { y: pose.y + 2 }, toWorld(B, core.x, core.z)]) {
    ms += 30000; fleet.pose(ws, { ...pose, ...bad }); fleet.exit(ws);
    assert.equal(out.at(-1).ok, false); assert.equal(p.aircraftId, heli.id);
  }
  ms += 30000; fleet.pose(ws, pose); fleet.exit(ws);
  assert.equal(heli.mode, 'parked');
  assert.equal(out.at(-1).ctx, ctxOf(B.idx, ROOF));
  assert.equal(p.ctx, out.at(-1).ctx);
  assert.ok(players.nav.ok(p.x, p.z, p.ctx));
  assert.ok(Math.hypot(p.x - point.x, p.z - point.z) >= 2.29);
  const agent = sim.agents.find(a => a?.plan);
  agent.ride = { aircraft: heli.id };
  const crew = new FlightCrew({ fleet: () => fleet, sim: () => sim, players });
  crew.getOff(agent, { id: 5 }, { ownerName: 'Pilot' }, heli, 1, null);
  assert.equal(crew.stats.alighted, 1);
  assert.equal(agent.ride, null);
  assert.equal(evalPlan(agent.plan, agent.plan.end).ctx, p.ctx);
  const editor = new Editor({ world, sim, save() {}, onPatches(patches) { players.worldChanged(patches); fleet.sync(); }, onNote() {} });
  const n = B.floors;
  const jumps = [], cut = sim.brain.interruptSoon.bind(sim.brain);
  sim.brain.interruptSoon = (a, j) => { if (a === agent && j) jumps.push(j); return cut(a, j); };
  for (const add of [true, false]) {
    const place = roofPoint(B, p.x, p.z);
    const P = new Plan(0, place); P.hold(40, 0, 0); agent.plan = P;
    const change = add ? { op: 'bld.floorAdd', b: B.idx, at: 1 } : { op: 'bld.floorDel', b: B.idx, f: 1 };
    const r = editor.apply([change], 'test');
    assert.ok(r.ok, r.error);
    const C = world.buildings[B.idx], y = floorAt(C, ROOF);
    assert.equal(C.floors, n + Number(add));
    assert.equal(p.ctx, ctxOf(B.idx, ROOF));
    assert.equal(jumps.at(-1)?.ctx, p.ctx);
    assert.ok(Math.abs(jumps.at(-1).y - y) < .2);
    assert.ok(Math.abs(p.y - y) < .2);
    assert.ok(Math.abs(heli.pose.y - gear - y) < .02);
  }
  const roof = p.ctx; p.ctx = -1;
  fleet.board(ws, { id: heli.id }); assert.equal(out.at(-1).ok, false);
  p.ctx = roof;
  fleet.board(ws, { id: heli.id }); assert.equal(p.aircraftId, heli.id);
  // A floor is inserted before this pilot gets out again.
  const added = editor.apply([{ op: 'bld.floorAdd', b: B.idx, at: 1 }], 'test');
  assert.ok(added.ok, added.error);
  assert.equal(out.at(-1).t, 'fcorr');
  assert.equal(heli.pose.y, floorAt(world.buildings[B.idx], ROOF) + gear);
  assert.equal(heli.pose.y, p.y);
  fleet.leave(ws); assert.equal(p.ctx, roof);
  fleet.takeFor(heli.id, 1);
  assert.equal(fleet.landFor(heli).ctx, roof);
  world.buildings[B.idx].gone = true; fleet.sync(); players.worldChanged();
  assert.equal(heli.mode, 'stand'); assert.equal(p.ctx, -1);
});

test('the go action actually orders the lift, offers roof furniture and will not offer it from the floor below', () => {
  const { B, sim } = scene(), a = sim.agents.find(a => a?.plan), b = B.idx;
  const me = landing(B, 0);
  a.plan = new Plan(0, me); a.plan.hold(30, 0, 0);
  const ctx = { sim, me, a, i: a.i, p: a.p, now: 0, rec: { name: 'Visitor' } };
  const places = placesSource(), choice = places.near(ctx).find(x => x.go?.f === ROOF);
  assert.ok(choice);
  const r = places.run(ctx, choice);
  assert.ok(r.ok, r.text);
  assert.equal(a.plan.ctx, ctxOf(b, ROOF));
  assert.ok(a.plan.segs.some(s => s.flags & F_HIDDEN));
  const e = roofEntries(B).at(-1);
  const above = { ...ctx, me: { ...e, ctx: ctxOf(b, ROOF) } };
  const chairs = furnitureSource().near(above);
  assert.ok(chairs.some(c => c.kind === 'relax' && c.where.ctx === ctxOf(b, ROOF)));
  assert.ok(!furnitureSource().near(ctx).some(c => c.where.ctx === ctxOf(b, ROOF)));
  assert.ok(!places.near(above).some(x => x.go?.f === ROOF));
  B.gone = true;
  assert.equal(places.run(ctx, choice).ok, false);
});

test('rotated buildings, signed corners, one to maximum floors and back: lift stays reachable, roof stays last', () => {
  const { B } = scene(), b = B.idx;
  B.rot = 37; B.base = 12;
  const key = ctxOf(b, ROOF);
  const original = B.core;
  for (const f of [1, 2, 48, 3, 1]) {
    B.floors = f; B.core = f === 1 ? null : original;
    const old = roofLevel(B);
    B.roofSigns = [{ edge: 'front', size: 'wide', at: .5 }, { edge: 'left', size: 'wide', at: -.8 }];
    for (const edge of ['back', 'right', 'front']) {
      B.roofSigns[0].edge = edge;
      const next = roofLevel(B), { stop } = roofAccess(B);
      assert.notEqual(next, old);
      assert.ok(walkable(next.grid, stop.x, stop.z));
      assert.ok(liftStops(B, 0).length);
      const w = landing(B, ROOF), p = roofPoint(B, w.x, w.z);
      assert.equal(p.ctx, key); assert.ok(Math.abs(p.y - floorAt(B, f-1) - 3.4) < .01);
      assert.equal(validFloor(B, f), false);
    }
    B.roofSigns = [];
  }
});
