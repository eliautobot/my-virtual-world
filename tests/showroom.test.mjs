// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { economyModel } from './helpers/econ-model.mjs';
import { agentActions, subj } from '../server/economy/index.js';
import { AgentCars } from '../server/economy/agent-cars.js';
import { createMindMoney } from '../server/economy/mind-money.js';
import { toolbox } from '../server/mind/tools.js';
import { createBuilding, retrofitDealerships } from '../server/world/generate.js';
import { Vehicles } from '../server/world/vehicles.js';
import { Garage } from '../server/world/garage.js';
import { moduleBoxes, terminalSpec } from '../shared/world-modules.js';
import { floorAt, bodyH } from '../shared/constants.js';
import { buildGrid, flood, nearestFree } from '../shared/navgrid.js';
import { levelEntries } from '../shared/building.js';
import { toWorldAt } from '../shared/airport-layout.js';
import { carSpec, stock, inventory } from '../shared/garage.js';
import {
  SALON_H,
  doorCount,
  exhibits,
  COUNTER,
  handover,
  pickupS,
  dealerStock,
  lotExit,
  handOverSites,
} from '../shared/showroom.js';
import { arrivalSpec } from '../shared/module-arrival.js';
import { foundation } from '../client/js/render/garage-car.js';

function showroom(t, rot = 0) {
  const m = economyModel({ population: 60, policy: { endowment: { account: 10_000_000 } } });
  t.after(() => m.close());
  const lot = { kind: 'dealership', name: 'Orchard Motors', id: 'lot1', x: 0, y: 0, z: 0, rot };
  const b = createBuilding(m.world, terminalSpec(lot), 123);
  lot.terminal = b.idx;
  m.world.worldModules = [lot];
  return { ...m, lot, b };
}
test('Aurum: restore a placed, generated sales floor exactly once; never replace an edited floor', (t) => {
  const { world, b, lot } = showroom(t, Math.PI / 2);
  assert.equal(b.salon, 1);
  assert.equal(b.shell, 'custom');
  const upstairs = world.levels[b.lv[1]];
  const before = [b.x, b.z, b.rot, b.idx, b.module, b.lv, b.door];
  for (const key of ['salon', 'shell', 'hallH', 'top']) delete b[key];
  const l = world.levels[b.lv[0]];
  l.items = [];
  l.auto = 0;
  assert.equal(retrofitDealerships(world), 0);
  l.auto = 1;
  assert.equal(retrofitDealerships(world), 1);
  assert.equal(retrofitDealerships(world), 0);
  assert.equal(lot.terminal, b.idx);
  assert.deepEqual([b.x, b.z, b.rot, b.idx, b.module, b.lv, b.door], before);
  assert.equal(upstairs, world.levels[b.lv[1]]);
  assert.ok(Math.abs(floorAt(b, 1) - floorAt(b, 0) - SALON_H) < 0.00001);
  assert.ok(bodyH(b) > 11);
  const shop = createBuilding(world, terminalSpec({ ...lot, kind: 'bodyshop', id: 'lot2' }), 456);
  assert.ok(!shop.salon);
});
test('Aurum: all four exhibits, desk, entrance and lift on the same walkable floor', (t) => {
  const { world, b } = showroom(t),
    l = world.levels[b.lv[0]],
    g = buildGrid(b, l);
  const kinds = l.items.map((x) => x.t);
  assert.equal(kinds.filter((t) => ['motor_exhibit', 'motor_truck'].includes(t)).length, 4);
  for (const k of ['motor_stage', 'motor_desk']) assert.equal(kinds.filter((t) => t === k).length, 1);
  const seeds = levelEntries(b, 0).map((p) => nearestFree(g, p.x, p.z, 2));
  assert.ok(seeds.length >= 2);
  const reach = flood(g, [seeds[0]]);
  for (const i of seeds) assert.ok(reach[i]);
  for (const d of exhibits)
    assert.ok(reach[nearestFree(g, d.x + Math.cos(d.yaw) * 1.95, d.z - Math.sin(d.yaw) * 1.95, 0.86)], d.model);
  assert.ok(reach[nearestFree(g, COUNTER.x, COUNTER.z + 1.55, 0.6)]);
});
test('Aurum: no phantom seat or door switches on any of the eleven display rigs', () => {
  for (const s of inventory) {
    const a = foundation(s, stock(s)).asset;
    assert.equal(a.seats.length, s.seats, s.model);
    assert.ok(a.cockpit.eye.every(Number.isFinite));
    const joints = new Set();
    for (const p of a.parts) {
      const j = p.geometry.attributes.aJoint;
      if (j)
        for (let i = 0; i < j.count; i++) {
          const n = j.getX(i);
          if (n >= 1 && n <= 4) joints.add(n);
        }
    }
    assert.deepEqual(
      [...joints].sort(),
      Array.from({ length: doorCount(s.model) }, (_, i) => i + 1),
      s.model
    );
  }
});
test('Aurum: native agent chat can quote a title, get approval and use it for a private journey', (t) => {
  const { econ: e, account, b, people } = showroom(t);
  account(10);
  const a = { id: 7, ownerId: 10, key: 'agent-test', enabled: true, name: 'Agent' };
  e.db
    .prepare('INSERT INTO agents(id,world_id,agent_key,owner_id,name,created,updated) VALUES (?,?,?,?,?,0,0)')
    .run(a.id, e.w, a.key, 10, a.name);
  e.d.agents = {
    byId: (id) => (id === 7 ? a : null),
    byKey: (k) => (k === a.key ? a : null),
    enabled: () => [a],
    ownedBy: () => [a],
  };
  const i = people.length;
  people.push({ agentId: a.key, vip: true });
  e.d.agentBody = (id) => (id === 7 ? i : -1);
  const cars = (e.parts.cars = new AgentCars(e)),
    limits = e.parts.agents,
    owner = { id: 10 };
  const run = agentActions(e),
    money = createMindMoney(e, run);
  const w = () => e.walletFor(subj('agent', a.id)),
    personal = () => e.walletFor(subj('account', 10));
  e.ledger.transfer(personal().id, w().id, 6_000_000, { actor: 'account:10', kind: 'payment', day: 0 });
  const start = w().balance,
    own = personal().balance;
  const quote = { b: b.idx, model: 'z32', total: carSpec('z32').price };
  assert.equal(cars.view(7).showroom.business.b, b.idx);
  assert.equal(cars.view(7).showroom.items.length, inventory.length);
  assert.throws(() => run('buyCar', { ...quote, total: 1 }, 7, false), /valid car/);
  assert.throws(() => run('buyCar', { ...quote, b: -1 }, 7, false), /valid car/);
  limits.setLimits(owner, 7, { scopes: ['buy'], dailyCap: 20000, approveAbove: 10000 });
  assert.throws(() => run('buyCar', quote, 7, false), /daily limit/);
  const rules = limits.setLimits(owner, 7, { dailyCap: 8_000_000 });
  const box = toolbox({
    agent: a,
    kind: 'chat',
    ctx: { places: [{ b: b.idx, f: 0, name: b.name }] },
    money,
    wallet: { rules },
    people,
    idem: 'test',
  });
  const menu = box.run([{ tool: 'menu', place: b.name }])[0];
  assert.match(menu.text, /300ZX/);
  assert.match(menu.text, /RX-7/);
  assert.match(menu.text, /35890 VC/);
  assert.match(menu.text, /US reference/);
  // An expired price must not capture a fresh request, or grant an old-price title.
  const stale = limits.ask(7, 'buyCar', { ...quote, total: 25400 }, 25400, 'Previous price');
  const pending = box.run([{ tool: 'buy', place: b.name, items: [{ item: 'I4', n: 1 }] }])[0];
  assert.ok(pending.approval, pending.text);
  assert.notEqual(pending.approval, stale.approval);
  const approve = (req) => limits.decide(owner, req, true, (act, payload, id) => run(act, payload, id, true));
  assert.equal(approve(stale.approval).status, 'failed');
  assert.equal(run('buyCar', { ...quote, approved: true }, 7, false).approval, pending.approval);
  assert.equal(w().balance, start);
  assert.equal(cars.forPerson(i), undefined);
  a.ownerId = 11;
  assert.throws(() => approve(pending.approval), /approving owner/);
  assert.equal(w().balance, start);
  a.ownerId = 10;
  const result = approve(pending.approval);
  assert.throws(() => approve(pending.approval), /no longer waiting/);
  assert.equal(result.status, 'approved', JSON.stringify(result.result));
  assert.equal(w().balance, start - quote.total);
  assert.equal(personal().balance, own);
  assert.equal(limits.limitsOf(7).spent24h, quote.total);
  assert.throws(() => run('buyCar', quote, 7, false), /already owns/);
  assert.throws(() => cars.use(7, 'pickup'), /Not in/);
  assert.equal(new AgentCars(e).forPerson(i).model, 'z32');
  assert.ok(cars.forPerson(i).L > 4);
  assert.equal(cars.forPerson(i - 1), undefined);
  assert.equal(cars.view(11).cars.length, 0);
  assert.equal(cars.use(7, 'z32').cars[0].selected, 1);
  limits.setLimits(owner, 7, { approveAbove: 8_000_000 });
  const pico = { ...quote, model: 'compact', total: carSpec('compact').price };
  a.enabled = false;
  assert.throws(() => run('buyCar', pico, 7, false), /active agent/);
  a.enabled = true;
  // Cap is sufficient, but the agent cannot use the owner's larger balance.
  const before = w().balance;
  const expensive = { ...quote, model: 'suv', total: carSpec('suv').price, account: 10 };
  assert.ok(personal().balance > expensive.total && before < expensive.total);
  assert.throws(() => run('buyCar', expensive, 7, false), { code: 'funds' });
  assert.equal(w().balance, before);
  assert.equal(cars.view(7).cars.length, 1);
  const receipt = run('buyCar', { ...pico, account: 10, agent: 11 }, 7, false);
  assert.equal(receipt.total, pico.total);
  assert.equal(w().balance, before - pico.total);
  assert.equal(personal().balance, own);
  assert.equal(cars.forPerson(i).model, 'compact');
  cars.use(7, 'z32');
  assert.equal(cars.forPerson(i).model, 'z32');
  assert.equal(cars.view(7).cars.filter((c) => c.selected).length, 1);
});
test('Aurum: only the front three pickups, forecourt crossing and open lot exit are reserved', (t) => {
  const { world } = showroom(t);
  const obstacles = moduleBoxes(world);
  const {
    walkways: [[, lo, , hi]],
    bays,
  } = arrivalSpec('dealership');
  const legacy = (k) => handOverSites(k, false).map((q) => q.f);
  assert.deepEqual(legacy('dealership'), [10, 17, 24, 31]);
  assert.equal(legacy('bodyshop').length, 4);
  assert.equal(handover.length, 3);
  assert.ok(pickupS > 8 + 3 && pickupS < 17.5 - 2.9);
  assert.deepEqual(dealerStock.map((d) => d.model).sort(), inventory.map((d) => d.model).sort());
  assert.ok(!obstacles.some((b) => b.id.startsWith('pillar')));
  for (const f of handover) {
    assert.ok(f > -30 && f < 2 && (f < lo - 2 || f > hi + 2));
    for (const b of obstacles) {
      if (b.x + b.hw > 8) assert.ok(Math.abs(b.z - f) - b.hd > 1.55, b.id + ' at ' + f);
    }
    assert.ok(bays.every(([s, z]) => s > 20 || Math.abs(f - z) > 6.5));
  }
  for (const d of dealerStock) {
    assert.ok(d.f > 4 && d.f < 36);
    if (d.s > 0) assert.ok(Math.abs(d.f - lotExit) > 5);
    assert.ok(dealerStock.every((o) => o === d || Math.hypot(d.s - o.s, d.f - o.f) >= 2.90));
  }
  assert.ok(bays.every(([s, z]) => s > 20 || Math.abs(lotExit - z) > 5));
  assert.deepEqual(arrivalSpec('bodyshop'), arrivalSpec('mechanic'));
  assert.ok(arrivalSpec('bodyshop').bays.length < arrivalSpec('radio').bays.length);
});

test('Aurum: three concurrent front pickups, overflow safety and no unverified outdoor sale', (t) => {
  const { world, econ, b, account, lot } = showroom(t, Math.PI / 2);
  let now = 1000,
    result;
  const players = { byId: new Map(), canPlay: () => true, groundY: () => 0, send() {} };
  const v = {
    world,
    all: new Map(),
    players,
    now: () => now,
    clock: () => ({ time: 1 }),
    actors: () => [],
    rig: () => ({ halfLength: 2.5, halfWidth: 1 }),
    taxis: {},
    perms: { allowed: () => true },
    body: () => null,
    removeKinematic() {},
    addKinematic() {},
    stream() {},
    seats: { clear() {} },
    lifecycle: { remove() {} },
    reply(ws, m, ok, why, r) {
      result = { ok, why, ...r };
    },
  };
  const g = new Garage(v, econ),
    s = carSpec('compact'),
    order = { op: 'buy', model: s.model, version: 0, total: s.price };
  g.sweep(now);
  assert.equal(g.stockCars.size, dealerStock.length);
  for (const [n, c] of [...g.stockCars.values()].entries()) {
    assert.equal(c.model, dealerStock[n].model);
    assert.ok(!c.personal);
  }
  for (let i = 0; i < 4; i++) {
    const pid = i + 10;
    account(pid);
    const p = { id: pid, ctx: -1, flags: 0, x: lot.x, z: lot.z, y: 0 };
    players.byId.set(pid, p);
    assert.throws(() => g.checkout(pid, order), /Enter the showroom/);
    p.ctx = b.idx * 64;
    g.checkout(pid, order);
    g.spawn({ pid }, { model: s.model });
    if (i < 3) {
      assert.ok(result.ok, result.why);
      assert.equal(result.bay, i + 1);
      const q = toWorldAt(lot, pickupS, handover[i]);
      assert.equal(result.x, q.x);
      assert.equal(result.z, q.z);
    } else {
      assert.equal(result.ok, false);
      assert.match(result.why, /busy/);
      assert.equal(g.view(pid).cars.length, 1);
    }
  }
  assert.equal(g.out.size, 3);
  now += 180000;
  g.sweep(now);
  assert.equal(g.out.size, 0);
  assert.equal(g.stockCars.size, dealerStock.length);
  // Two buyers inspecting the very same car. A forged id, model,
  // stale price or saved request cannot release it or charge a wallet.
  const car = [...g.stockCars.values()].find((c) => c.model === 'z32');
  const d = dealerStock.find((d) => d.model === car.model);
  const spec = carSpec(car.model),
    stockId = car.id;
  const sale = { op: 'buy', model: spec.model, version: 0, total: spec.price, stockId };
  const a = players.byId.get(10),
    other = players.byId.get(11);
  const initial = g.view(a.id).balance;
  assert.throws(() => g.checkout(a.id, sale), /beside/);
  a.ctx = -1;
  assert.throws(() => g.checkout(a.id, sale), /beside/);
  Object.assign(a, toWorldAt(lot, d.s, d.f + 1.5));
  Object.assign(other, { ctx: -1, x: a.x, z: a.z });
  Vehicles.prototype.enter.call(v, { pid: a.id }, { op: 'enter', id: car.id });
  assert.equal(result.ok, false);
  assert.match(result.why, /Buy this car/);
  assert.throws(() => g.checkout(a.id, { ...sale, stockId: -1 }), /available/);
  assert.throws(() => g.checkout(a.id, { ...order, stockId }), /available/);
  assert.throws(() => g.checkout(a.id, { ...sale, total: 1 }), /price/);
  assert.equal(g.view(a.id).balance, initial);
  assert.equal(g.stockCars.size, dealerStock.length);
  const receipt = g.checkout(a.id, sale);
  assert.equal(receipt.balance, initial - sale.total);
  assert.deepEqual(receipt.collected, { id: stockId, model: car.model, x: car.x, z: car.z });
  assert.equal(v.all.get(stockId), car);
  assert.equal(g.out.get(a.id), car);
  assert.equal(car.personal, a.id);
  Vehicles.prototype.enter.call(v, { pid: other.id }, { op: 'enter', id: car.id });
  assert.equal(result.ok, false);
  assert.match(result.why, /owner/);
  assert.ok(!car.stockKey);
  assert.throws(() => g.checkout(a.id, sale), /available/);
  assert.throws(() => g.checkout(other.id, sale), /available/);
  assert.equal(g.view(other.id).balance, initial);
  assert.equal(g.view(a.id).balance, initial - sale.total);
  now += 8000;
  g.sweep(now);
  assert.equal(g.stockCars.size, dealerStock.length - 1);
  car.x += 60;
  car.used = true;
  other.x += 20;
  Object.assign(a, toWorldAt(lot, d.s, d.f));
  g.sweep(now);
  assert.equal(g.stockCars.size, dealerStock.length - 1, 'never respawn on a player');
  a.x += 20;
  g.sweep(now);
  assert.equal(g.stockCars.size, dealerStock.length);
  assert.notEqual([...g.stockCars.values()].find((c) => c.model === car.model).id, car.id);
  assert.equal(g.out.get(a.id), car);
  world.worldModules = [];
  g.sweep(now);
  assert.equal(g.stockCars.size, 0);
  assert.equal(v.all.get(car.id), car);
  assert.equal(new Garage(v, econ).view(a.id).cars.length, 2);
});
