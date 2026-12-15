// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { economyModel } from './helpers/econ-model.mjs';
import { agentActions, subj } from '../server/economy/index.js';
import { AgentCars } from '../server/economy/agent-cars.js';
import { createMindMoney } from '../server/economy/mind-money.js';
import { toolbox } from '../server/mind/tools.js';
import { createBuilding, retrofitPartsStores } from '../server/world/generate.js';
import { Garage } from '../server/world/garage.js';
import { moduleBoxes, terminalSpec } from '../shared/world-modules.js';
import { floorAt } from '../shared/constants.js';
import { buildGrid, flood, nearestFree } from '../shared/navgrid.js';
import { levelEntries } from '../shared/building.js';
import { carSpec, stock, inventory } from '../shared/garage.js';

import { order, choices } from '../shared/garage.js';
import {
  departments,
  stations,
  nearCounter,
  openStore,
  partsHeight,
  partList,
  partState,
  quotePart,
} from '../shared/parts.js';
import { makePart } from '../client/js/render/part-models.js';

function shop(t) {
  const m = economyModel({ population: 60, policy: { endowment: { account: 10_000_000 } } });
  t.after(() => m.close());
  const lot = { kind: 'bodyshop', name: 'Beach Body Shop', id: 'parts1', x: 0, y: 0, z: 0, rot: Math.PI * 0.5 };
  const b = createBuilding(m.world, terminalSpec(lot), 454);
  lot.terminal = b.idx;
  const dealer = { ...lot, kind: 'dealership', id: 'dealer1', name: 'Park Motors', x: 600 };
  const d = createBuilding(m.world, terminalSpec(dealer), 987);
  dealer.terminal = d.idx;
  m.world.worldModules = [lot, dealer];
  return { ...m, lot, b, d };
}
test('One site, connected garage and showroom; upgrade the generated lobby once, never an edited floor', (t) => {
  const { world, lot, b } = shop(t);
  assert.equal(openStore(world, b.idx), true);
  assert.ok(moduleBoxes(world).some((o) => o.mid === lot.id && o.id === 'parts-link'));
  const saved = [b.x, b.z, b.rot, b.module, b.idx, b.lv, b.door],
    upstairs = world.levels[b.lv[1]],
    l = world.levels[b.lv[0]];
  for (const k of ['partsHall', 'shell', 'hallH', 'top']) delete b[k];
  l.auto = 0;
  l.items = [];
  assert.equal(retrofitPartsStores(world), 0);
  l.auto = 1;
  l.mode = 'custom';
  assert.equal(retrofitPartsStores(world), 0);
  delete l.mode;
  assert.equal(retrofitPartsStores(world), 1);
  assert.equal(retrofitPartsStores(world), 0);
  assert.equal(upstairs, world.levels[b.lv[1]]);
  assert.deepEqual([b.x, b.z, b.rot, b.module, b.idx, b.lv, b.door], saved);
  assert.ok(Math.abs(floorAt(b, 1) - floorAt(b, 0) - partsHeight) < 1e-5);
  b.gone = true;
  assert.equal(openStore(world, b.idx), false);
});
test('Walk from the real entrance to the counter, nine displays and lift', (t) => {
  const { world, b } = shop(t),
    l = world.levels[b.lv[0]],
    g = buildGrid(b, l);
  const door = levelEntries(b, 0).map((p) => nearestFree(g, p.x, p.z, 2)),
    reach = flood(g, [door[0]]);
  assert.ok(door.length >= 2);
  for (const i of door) assert.ok(reach[i]);
  assert.equal(departments.length, 9);
  assert.equal(l.items.filter((x) => x.t.startsWith('parts_')).length, 11);
  for (const a of stations) {
    const x = a.x + (a.yaw ? Math.sin(a.yaw) * 1.91 : 0),
      z = a.z + (a.yaw ? 0 : a.hd + 0.91);
    assert.ok(reach[nearestFree(g, x, z, 0.5)], a.id);
    assert.equal(nearCounter(x, z)?.station.id, a.id);
  }
  assert.ok(!nearCounter(30, 30));
});
for (const s of inventory)
  test(s.model + ' · exact prices, compatible parts, store → install → replay', () => {
    const title = { build: stock(s), owned: [] },
      rows = partList(s);
    assert.equal(rows.length, 1 + Object.values(choices(s)).reduce((n, v) => n + v.items.length, 0));
    assert.equal(rows.length, new Set(rows.map((x) => x.id)).size);
    if (s.ev)
      assert.ok(
        !rows.some((r) => ['turbo', 'supercharger', 'exhaust', 'intake', 'engine', 'gearbox'].includes(r.asset))
      );
    for (const row of rows) {
      const p = partState(s, title, row);
      assert.ok(row.description.length > 36, row.id);
      assert.ok(p.price > 0 && Number.isInteger(p.price));
      const req = { part: row.id, paint: '#ff652c', install: false },
        buy = quotePart(s, title, req);
      assert.equal(buy.total, row.price);
      assert.deepEqual(buy.build, title.build);
      assert.equal(quotePart(s, buy, req), null);
      if (!p.canFit) {
        assert.ok(['alloy', 'trim'].includes(row.key));
        assert.equal(quotePart(s, buy, { ...req, install: true }), null);
        const first = quotePart(s, buy, { part: row.key === 'alloy' ? 'rim:1' : 'nose:1', install: true });
        Object.assign(buy, first);
      } else assert.equal(order(s, p.next).total, row.price);
      const fit = quotePart(s, buy, { ...req, install: true });
      assert.equal(fit.total, 0);
      assert.equal(order(s, fit.build, fit.owned).total, 0);
      assert.equal(quotePart(s, fit, { ...req, install: true }), null);
    }
  });
test('Every family has a finite and grounded 3D model, including actual rims and truck bodywork', () => {
  const seen = new Set();
  for (const s of inventory)
    for (const row of partList(s)) {
      const key = ['nose', 'sill', 'tail', 'wing', 'hood', 'rim'].includes(row.asset)
        ? s.model + row.id
        : row.asset + row.n;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const detail of [false, true]) {
        const obj = makePart(row, detail, s),
          g = obj.geometry;
        assert.ok(g.index.count > 30 && g.index.count % 3 === 0);
        assert.ok(g.index.count / 3 < (detail ? 90000 : 19000), key);
        for (const name of ['position', 'normal', 'color'])
          assert.ok(g.attributes[name].array.every(Number.isFinite), key);
        const b = g.boundingBox;
        assert.ok(Math.abs(b.min.y) < 1e-5 && b.max.y <= 1.0001 && b.max.y > 0, key);
        assert.ok(Math.abs(b.max.x + b.min.x) < 1e-5 && Math.abs(b.max.z + b.min.z) < 1e-5, key);
        g.dispose();
        obj.material.dispose();
      }
    }
});
test('Player counter enforces floor, ownership and price; stored upgrades survive reopening and fit for free', (t) => {
  const m = shop(t);
  m.account(10);
  m.account(11);
  const p = { ctx: m.d.idx * 64, x: 0, y: 0, z: 0, flags: 0 },
    v = {
      world: m.world,
      players: {
        byId: new Map([
          [10, p],
          [11, p],
        ]),
      },
    };
  const g = new Garage(v, m.econ),
    s = carSpec('compact');
  const start = g.checkout(10, { op: 'buy', model: s.model, total: s.price, version: 0 });
  const r = {
    op: 'part',
    model: s.model,
    part: 'induction:3',
    version: 1,
    install: false,
    total: 1_050_000,
    b: m.b.idx,
    build: { engine: 2 },
  };
  for (const ctx of [-1, m.d.idx * 64, m.b.idx * 64 + 1]) {
    p.ctx = ctx;
    assert.throws(() => g.checkout(10, r), /ground floor/);
  }
  p.ctx = m.b.idx * 64;
  assert.throws(() => g.checkout(11, r), /not own/);
  for (const invalid of [
    { b: m.d.idx },
    { install: 1 },
    { version: 0 },
    { part: 'motor:1' },
    { part: '__proto__' },
    { total: 1 },
    { vehicleId: 1 },
    { stockId: 1 },
  ]) {
    assert.throws(() => g.checkout(10, { ...r, ...invalid }));
  }
  assert.equal(g.view(10).balance, start.balance);
  const bought = g.checkout(10, r);
  assert.equal(bought.balance, start.balance - 1_050_000);
  assert.deepEqual(bought.cars[0].owned, ['induction:3']);
  assert.deepEqual(bought.cars[0].build, stock(s));
  assert.throws(() => g.checkout(10, r), /changed/);
  const next = new Garage(v, m.econ);
  const fit = next.checkout(10, { ...r, version: 2, total: 0, install: true });
  assert.deepEqual(fit.cars[0].build, { ...stock(s), induction: 3 });
  assert.equal(fit.balance, bought.balance);
  assert.throws(() => g.checkout(10, { ...r, version: 3, install: true, total: 0 }), /Invalid/);
  const paint = g.checkout(10, { ...r, version: 3, part: 'paint', paint: '#f29a02', total: 28_377, install: true });
  assert.deepEqual(paint.cars[0].build, { ...stock(s), induction: 3, paint: '#f29a02' });
  assert.equal(paint.balance, bought.balance - 28_377);
  const fitted = g.checkout(10, { ...r, version: 4, part: 'brakes:1', install: true, total: 202_000 });
  assert.equal(fitted.cars[0].build.brakes, 1);
  assert.equal(fitted.balance, paint.balance - 202_000);
  assert.deepEqual(new Garage(v, m.econ).view(10).cars, fitted.cars);
});

test('Agent chat and API share owner limits, a durable parts shelf and fitment on the next trip', (t) => {
  const { econ: e, account, b, d, people } = shop(t);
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

  const model = 'compact';
  limits.setLimits(owner, 7, { scopes: ['buy'], dailyCap: 6_000_000, approveAbove: 3_000_000 });
  run('buyCar', { b: d.idx, model, total: carSpec(model).price }, 7, false);
  const rules = limits.setLimits(owner, 7, { approveAbove: 250_000 });
  const box = toolbox({
    agent: a,
    kind: 'chat',
    ctx: { places: [{ b: b.idx, f: 0, name: b.name }] },
    money,
    wallet: { rules },
    people,
    idem: 'part-test',
  });
  const menu = box.run([{ tool: 'menu', place: b.name, query: 'supercharger' }])[0];
  assert.match(menu.text, /Supercharger/);
  assert.match(menu.text, /Pico/);
  assert.match(menu.text, /US reference prices/);
  const request = { b: b.idx, model, part: 'induction:3', version: 0, total: 1_050_000, install: false };
  assert.throws(() => run('carPart', { ...request, b: d.idx }, 7, false), /Body Shop/);
  assert.throws(() => run('carPart', { ...request, total: 1 }, 7, false), /price/);
  assert.throws(() => run('carPart', { ...request, model: 'cybertruck' }, 7, false), /own/);
  const pending = box.run([{ tool: 'buy', place: b.name, items: [{ item: 'I1', n: 1 }] }])[0];
  assert.ok(pending.approval, pending.text);
  assert.equal(run('carPart', request, 7, false).approval, pending.approval);
  const before = start - carSpec(model).price;
  assert.equal(w().balance, before);
  const approve = (id) => limits.decide(owner, id, true, (act, pay, id) => run(act, pay, id, true));
  assert.equal(approve(pending.approval).status, 'approved');
  assert.equal(w().balance, before - request.total);
  assert.throws(() => run('carPart', request, 7, false), /changed/);
  assert.equal(cars.partsMenu(7).items.find((o) => o.id === 'induction:3').price, 0);
  assert.equal(cars.forPerson(i).build.induction, 0);
  assert.match(box.run([{ tool: 'menu', place: b.name, query: 'owned' }])[0].text, /owned/);
  const receipt = box.run([{ tool: 'buy', install: true, place: b.name, items: [{ item: 'I2', n: 1 }] }])[0];
  assert.match(receipt.text, /Installed/);
  const saved = new AgentCars(e).forPerson(i);
  assert.equal(saved.build.induction, 3);
  assert.equal(saved.owned, undefined);
  assert.equal(saved.version, undefined);
  assert.equal(w().balance, before - request.total);
  const fit = run('carPart', { ...request, part: 'brakes:1', version: 2, install: true, total: 202_000 }, 7, false);
  assert.equal(fit.installed, true);
  assert.equal(cars.forPerson(i).build.brakes, 1);
  assert.equal(w().balance, before - request.total - 202_000);
  assert.equal(personal().balance, own);
  assert.equal(new Garage({ world: e.d.world() }, e).view(10).cars.length, 0);
  limits.setLimits(owner, 7, { paused: true });
  assert.throws(() => run('carPart', { ...request, version: 3, part: 'rim:2', total: 99_500 }, 7, false), /paused/);
});
