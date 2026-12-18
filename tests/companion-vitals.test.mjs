// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { applySeaHit } from '../shared/dive-injury.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { A } from '../shared/anims.js';
import { CTX_OUT, F_HIDDEN } from '../shared/proto.js';
import { RUN_SPEED } from '../shared/playernav.js';
import { SPRINT_SPEED, RESPAWN_MS, fallDamage } from '../shared/vitals.js';
import { Plan, evalPlan } from '../server/sim/plan.js';
import { COMPANION_MOVES } from '../server/sim/companion-moves.js';
import { Companions } from '../server/companions/companions.js';

const origin = { x: 0, y: 0, z: 0, ctx: CTX_OUT };
function fixture() {
  let time = 0;
  const order = { kind: 'follow', lead: { kind: 'player', id: 1 }, by: 1, slot: 0 };
  const a = { i: 0, p: { vip: true, agentId: 'demo' }, order, act: { kind: 'follow' }, plan: new Plan(0, origin) };
  const car = { x: -2, y: 0, z: 0, yaw: 0, v: 0 };
  const sim = { agents: [a], people: [a.p], now: () => time / 1000, noteError(e) { throw e; } };
  const brain = sim.brain = {
    ...COMPANION_MOVES, sim, W: {}, nav: { beyond: () => false }, liveOrder: a => a.order,
    act(a, kind) { a.act = { kind }; },
    reorder(a) {
      const now = sim.now(), at = evalPlan(a.plan, now);
      a.plan = new Plan(now, at);
      if (sim.leads.down(a)) this.followStep(a, a.plan, a.order);
      else a.plan.move(200, 0, 0, sim.leads.speedLimit(a), A.run, 0);
    },
    joinAt(a, p) { a.plan = new Plan(sim.now(), { ...p, y: 0 }); a.plan.hold(60, A.idle, 0); },
  };
  const rec = { id: 22, ownerId: 1, name: 'Demo' }, msgs = [];
  const players = {
    byId: new Map([[1, { ...origin, x: 12, id: 1 }]]),
    vehicles: { all: new Map([[1, car]]), rig: () => ({ halfLength: 2, halfWidth: 1 }) },
    nav: { ok: () => true, wet: () => false }, groundY: () => 0, spawnPoint: () => origin,
  };
  const party = new Companions({ players, sim: () => sim, now: () => time,
    agents: { byKey: () => rec, isOwner: P => P.account.id === 1, canManage: () => false },
    principalFor: id => ({ account: { id } }), send: (id, msg) => msgs.push([id, msg]),
  });
  party.hookSim();
  party.vitals.tracked = [{ a, o: order }];
  const at = ms => { time = ms; party.vitals.sample(); return party.vitals.view(a); };
  return { a, at, sim, brain, car, party, msgs };
}

test('follow plans drain stamina only for a sprint, shorten the leg at exhaustion and resume after recovery', () => {
  const { a, at, brain, sim } = fixture();
  a.plan.move(150, 0, 0, SPRINT_SPEED, A.run, 0);
  at(0);
  for (let t = 100; t < 8000; t += 100) at(t);
  assert.equal(at(8000).stamina, 0);
  assert.equal(sim.leads.speedLimit(a), RUN_SPEED);
  assert.ok(Math.abs((a.plan.x - a.plan.sx) / a.plan.segs[0].dur - RUN_SPEED) < .01);
  assert.equal(at(9000).stamina, 0);
  assert.ok(at(11400).stamina >= 30);
  assert.equal(sim.leads.speedLimit(a), SPRINT_SPEED);
  for (const [distance, pace, anim] of [[2, 0, A.walk], [6, 0, A.jog], [12, 0, A.run], [12, 7.5, A.run]]) {
    const P = new Plan(0, origin);
    brain.goToward(a, P, { ...origin, x: distance }, distance, pace);
    assert.equal(P.segs[0].anim, anim);
    assert.ok(distance / P.segs[0].dur <= SPRINT_SPEED + .001);
  }
});

test('vehicle impact hides only the companion, then rejoins on dry, clear ground without losing the order', () => {
  const { a, at, car, sim } = fixture();
  a.plan.hold(30, A.idle, 0);
  const order = a.order;
  car.v = 25;
  assert.equal(at(0).downMs, RESPAWN_MS);
  assert.ok(a.plan.segs[0].flags & F_HIDDEN);
  sim.leads.open = (x, z) => x < 0 && z > 1;
  assert.equal(at(RESPAWN_MS - 100).health, 0);
  assert.deepEqual(at(RESPAWN_MS), { health: 100, stamina: 100, downMs: 0 });
  assert.equal(a.order, order);
  assert.ok(a.plan.x < 0 && a.plan.z > 1);
  assert.equal(a.plan.segs[0].flags & F_HIDDEN, 0);
});

test('no collision when carried, indoors, seated, hidden, interrupted, or on a retired body', () => {
  for (const why of ['ride', 'indoors', 'seat', 'hidden', 'other', 'retired']) {
    const { a, at, car } = fixture();
    car.v = 25;
    if (why === 'ride') a.ride = { vid: 1 };
    if (why === 'indoors') a.plan.ctx = 2;
    if (why === 'seat') a.order.seat = {};
    if (why === 'other') a.act.kind = 'meal';
    if (why === 'retired') a.p.retired = true;
    a.plan.hold(20, A.idle, 0, 0, 0, why === 'hidden' ? F_HIDDEN : 0);
    assert.equal(at(0).health, 100, why);
  }
});

test('only an abrupt outdoor drop damages on landing, not a teleport or ordinary downhill run', () => {
  for (const type of ['fall', 'teleport', 'slope']) {
    const { a, at } = fixture();
    a.plan = new Plan(0, { ...origin, y: 8 });
    a.plan.hold(.2, A.idle, 0);
    if (type === 'teleport') a.plan.jump(1, 0, 0, -1);
    else a.plan.move(type === 'fall' ? 1 : 14, 0, 0, RUN_SPEED, A.run, 0);
    a.plan.hold(3, A.idle, 0);
    for (let t = 0; t < 3200; t += 100) at(t);
    assert.equal(at(3200).health, type === 'fall' ? 100 - fallDamage(8) : 100, type);
  }
});

test('vitals-only change reaches authorized party once; no leak to a stranger', () => {
  const { a, at, car, party, msgs } = fixture();
  a.plan.hold(5, A.idle, 0);
  at(0); party.push(); party.push();
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0][1].companions[0].health, 100);
  car.v = 8;
  at(100); party.push(); party.push();
  assert.equal(msgs.length, 2);
  assert.equal(msgs[1][0], 1);
  assert.equal(msgs[1][1].companions[0].health, 75);
  assert.equal(at(500).health, 75);
  assert.equal(party.list({ account: { id: 2 } }).companions.length, 0);
});

test('dismissal during countdown cannot teleport the body back or permanently block later orders', () => {
  const { a, at, party, car } = fixture();
  a.plan.hold(10, A.idle, 0);
  car.v = 25;
  assert.equal(at(0).downMs, RESPAWN_MS);
  a.order = null;
  const plan = a.plan;
  at(1000);
  assert.equal(party.vitals.down(a), true);
  at(RESPAWN_MS);
  assert.equal(party.vitals.down(a), false);
  assert.equal(a.plan, plan);
});

test('companions recover independently, including while diving, waiting or riding, and update their party', () => {
  const { a, at, car, party, msgs, sim } = fixture();
  a.plan.hold(120, A.idle, 0);
  const b = { ...a, i: 1, p: {vip:true,agentId:'second'}, order: {kind:'hold'}, ride: {boat:1} };
  sim.agents.push(b);
  party.vitals.tracked.push({a:b, o:b.order});
  car.v = 8;
  assert.equal(at(0).health,75);
  car.v = 0;
  at(10000);
  const other = party.vitals.meters(b);
  assert.equal(applySeaHit(other,'bite',10000),18);
  assert.equal(at(29900).health,75);
  party.push();
  assert.equal(at(30000).health,76);
  party.push();
  assert.equal(msgs.at(-1)[1].companions[0].health,76);
  assert.equal(at(31000).health,77);
  assert.equal(applySeaHit(party.vitals.meters(a),'bite',31000),18);
  assert.equal(at(40000).health,59);
  assert.equal(other.health,83);
  assert.equal(at(61000).health,60);
  assert.equal(other.health,100);
  assert.equal(at(110000).health,100);
});

test('dismissal cannot grant time away as instant healing on the next order', () => {
  const { a, at, party, car } = fixture();
  a.plan.hold(150, A.idle, 0);
  car.v = 8;
  assert.equal(at(0).health,75);
  car.v = 0;
  at(10000);
  a.order = null;
  at(90000);
  a.order = {kind:'hold'};
  party.vitals.tracked = [{a, o:a.order}];
  assert.equal(at(100000).health,75);
  assert.equal(at(120000).health,76);
});
