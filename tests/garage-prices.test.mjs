// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inventory, carSpec, choices, order, stock } from '../shared/garage.js';
import { vehiclePrices, partPrice } from '../shared/garage-prices.js';
import { partList } from '../shared/parts.js';
import { Garage } from '../server/world/garage.js';
import { AgentCars } from '../server/economy/agent-cars.js';
import { subj } from '../server/economy/economy.js';
import { economyModel } from './helpers/econ-model.mjs';

test('Dealer: historical USD is VC, cents on the wire; comparables are not labeled MSRP', () => {
  const usd = {
    compact: 16695, sedan: 47800, taxi: 24695, z32: 35890, apex: 65080, veloce: 120300,
    suv: 30920, pickup: 39585, ridgeback: 49585, monarch: 153900, cybertruck: 79990,
    nsx: 84000, gtr: 174990, f40: 395000, gt3: 161100, f8: 270530, p930: 53475, rx7: 32500,
  };
  assert.equal(Object.keys(vehiclePrices).length, inventory.length);
  assert.deepEqual(Object.fromEntries(inventory.map((s) => [s.model, s.price / 100])), usd);
  assert.deepEqual(inventory.filter((s) => s.priceBasis === 'US MSRP').map((s) => s.model),
    ['z32', 'cybertruck', 'nsx', 'gtr', 'gt3', 'f8', 'rx7']);
  assert.match(carSpec('p930').priceModel, /1986/);
  assert.match(carSpec('f40').priceModel, /1991/);
  for (const s of inventory) {
    assert.ok(s.priceModel && s.priceBasis);
    const ids = ['paint'];
    for (const [key, option] of Object.entries(choices(s)))
      option.items.forEach((_, i) => ids.push(key + ':' + (i + 1)));
    assert.deepEqual(partList(s).map((r) => r.id).sort(), ids.sort());
  }
});

test('Parts: full kit pricing, precise cents, no tier scaling or rebilling old unlocks', () => {
  const car = carSpec('compact');
  assert.equal(partPrice(car, 'induction', 2), 283387);
  assert.equal(partPrice(carSpec('z32'), 'induction', 2), 566774);
  assert.equal(partPrice(carSpec('pickup'), 'wing', 1), 8000);
  assert.equal(partPrice(carSpec('cybertruck'), 'battery', 2), 2900000);
  const build = { ...stock(car), rim: 1, alloy: 2, glow: 2, paint: '#112233', tires: 1, induction: 2 };
  const saved = ['rim:1', 'glow:2', 'paint'];
  const quote = order(car, build, saved);
  assert.equal(quote.total, 11735 + 123596 + 283387);
  assert.equal(quote.lines.length, 3);
  assert.equal(order(car, build, quote.owned).total, 0);
  const invalid = { ...build, extra: 1 };
  delete invalid.tires;
  assert.equal(order(car, Object.assign(Object.create({ tires: 1 }), invalid)), null);
  assert.throws(() => partPrice(car, 'unknown'));
});

function setup(t) {
  const s = carSpec('compact');
  const m = economyModel({ population: 30, policy: { endowment: { account: s.price } } });
  t.after(() => m.close());
  m.account(10);
  const b = { salon: 1, module: 'lot', motor: 'dealership' };
  const world = { buildings: [b], worldModules: [{ kind: 'dealership', id: 'lot', terminal: 0 }] };
  const p = { id: 10, ctx: 0, flags: 0, conns: new Set([1]) };
  const e = m.econ;
  e.d.world = () => world;
  const g = new Garage({ world, players: { byId: new Map([[10, p]]) } }, e);
  const sale = { op: 'buy', model: s.model, version: 0, total: s.price };
  return { s, sale, g, b, p, e };
}

test('Player sale: exact current quote, live venue and active purchaser, server stock only', (t) => {
  const { s, sale, g, b, p, e } = setup(t);
  const menu = new AgentCars(e).menu(0);
  assert.deepEqual(menu.items.map((r) => r.price), inventory.map((r) => r.price));
  const before = g.view(10);
  for (const total of [0, -1, 9500, s.price - 1, s.price + 0.01, String(s.price), null, undefined, NaN])
    assert.throws(() => g.checkout(10, { ...sale, total }), /price/);
  for (const patch of [{ version: null }, { version: 1 }, { model: 'gt3' }, { model: ['compact'] },
    { op: 'fit', build: stock(s), total: 0 }, { vehicleId: 42 }, { model: 'constructor' }])
    assert.throws(() => g.checkout(10, { ...sale, ...patch }));
  b.gone = true;
  assert.throws(() => g.checkout(10, sale), /showroom/);
  assert.equal(new AgentCars(e).menu(0), null);
  b.gone = false;
  b.module = 'other';
  assert.throws(() => g.checkout(10, sale), /showroom/);
  b.module = 'lot';
  p.conns.clear();
  assert.throws(() => g.checkout(10, sale), /Rejoin/);
  p.conns.add(1);
  p.ctx = 1;
  assert.throws(() => g.checkout(10, sale), /showroom/);
  p.ctx = 0;
  assert.deepEqual(g.view(10), before);
  const forged = { account: 11, agent: 7, owned: ['rim:1'], build: { ...stock(s), rim: 1 } };
  const after = g.checkout(10, { ...sale, ...forged });
  assert.equal(after.balance, 0);
  assert.deepEqual(after.cars, [{ model: s.model, build: stock(s), version: 1, owned: [] }]);
  assert.throws(() => g.checkout(10, sale), /Already/);
  assert.deepEqual(g.view(10), after);
});

test('Held, frozen, paused and offline VC cannot release a title; exact funds debit once', (t) => {
  const { sale, g, e } = setup(t);
  const wallet = e.walletFor(subj('account', 10));
  const hold = e.ledger.hold(wallet.id, 1, { purpose: 'reserved' });
  assert.throws(() => g.checkout(10, sale), { code: 'funds' });
  e.ledger.release(hold.id);
  e.ledger.setFrozen(wallet.id, true);
  assert.throws(() => g.checkout(10, sale), { code: 'frozen' });
  e.ledger.setFrozen(wallet.id, false);
  e.setSwitch('paused', true);
  assert.throws(() => g.checkout(10, sale), { code: 'paused' });
  e.setSwitch('paused', false);
  e.setSwitch('enabled', false);
  assert.throws(() => g.checkout(10, sale), { code: 'off' });
  e.setSwitch('enabled', true);
  assert.equal(g.view(10).cars.length, 0);
  assert.equal(g.view(10).balance, sale.total);
  const initial = e.treasury().balance;
  assert.equal(g.checkout(10, sale).balance, 0);
  assert.equal(e.treasury().balance, initial + sale.total);
  assert.ok(e.health().ok);
});
