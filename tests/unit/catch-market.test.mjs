// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { economyModel } from '../helpers/econ-model.mjs';
import { Inventory } from '../../server/economy/inventory.js';
import { anglerOf, FishMarket, SELLABLE } from '../../server/play/fish-market.js';
import { allItems, itemOf } from '../../shared/items.js';
import { HARVEST_SPECIES, partsFor } from '../../shared/dive-parts.js';
import { catchZone, shoreRange, premium } from '../../shared/catch-prices.js';
import { fishOf, speciesOf } from '../../shared/fish-species.js';
import { tripValue } from '../../shared/fishing-trip.js';
import { dockCards, catalog, quoteAll } from '../../client/js/play/dock-catalog.js';

const owner = { id: 7 }, me = anglerOf(7), store = { tackle: true, x: 0, z: 0 };
function fixture(t, pct = 100, dailyCap = 150000) {
  let ms = 1.8e12;
  const now = () => ms;
  const E = economyModel({ now, population: 40, policy: { fishMarket: { on: true, pct, dailyCap } } });
  t.after(() => E.close());
  E.account(7);
  const { dbs, econ } = E, inv = econ.parts.inventory = new Inventory(econ);
  const p = { x: 0, z: 0, ctx: -1 };
  const market = new FishMarket({ dbs, now, economy: () => ({ econ }), world: () => ({ buildings: [store] }),
    players: { byId: new Map([[7, p]]) } });
  const balance = (who = me) => econ.walletView(econ.walletFor(who)).balance;
  return { inv, market, balance, econ, p, advance: n => { ms += n; } };
}
test('all catch types have prices; full yields are normalized, not multiplied by piece count', () => {
  for (const d of allItems()) {
    const eligible = ['fish','dive','parts','treasure','junk'].includes(d.cat);
    assert.equal(SELLABLE(d.id), eligible, d.id);
    if (eligible) assert.ok(Number.isSafeInteger(d.value) && d.value > 0, d.id);
  }
  assert.equal(SELLABLE('part:fake'), false);
  const totals = {};
  for (const s of HARVEST_SPECIES) {
    const parts = partsFor(s.id, s.max);
    const total = totals[s.id] = parts.reduce((n, p) => n + itemOf(p.id).value * p.count, 0);
    const whole = itemOf('dive:' + s.id);
    if (whole) assert.ok(Math.abs(total - whole.value * 1.25) < 10, s.id);
  }
  assert.ok(20 * itemOf('dive:blue').value < totals.blacktip);
  assert.ok(totals.blacktip < totals.hammerhead && totals.hammerhead < totals.octopus);
  assert.ok(totals.octopus < totals['giant-squid'] && totals['giant-squid'] < totals.bluewhale);
  assert.ok(itemOf('part:blacktip_fin').value > itemOf('part:blacktip_tooth').value);
  assert.ok(totals.bluewhale * 1.3 < 150000);
});
test('depth and distance are independent; ground premiums do not inflate score', () => {
  const near = shoreRange(0, 0, x => x < 10), shelf = shoreRange(0, 0, x => x < 50), far = shoreRange(0, 0, () => true);
  assert.deepEqual([near, shelf, far], [15,70,999]);
  assert.deepEqual([near,shelf,far].map(s => premium(catchZone(2,s))), [0,10,20]);
  assert.deepEqual([2,15,50,120,220,900].map(d => premium(catchZone(d,near))), [0,10,25,40,55,55]);
  const c = fishOf(speciesOf('mahi'), .5);
  const trip = zone => tripValue({}, {}, [{ ...c, zone }, { find: 'pouch', zone }], { trader: .1 });
  const a = trip(null), b = trip(catchZone(120,far));
  assert.equal(a.score, b.score);
  assert.equal(b.items[1].vc, 19.2);
  assert.ok(Math.abs(b.sale - a.sale * 1.6) < .01);
});
test('legacy stacks, premium lots and rod fish sell together, never equipment or held inventory', t => {
  const { market, inv, balance, p, econ } = fixture(t);
  const before = balance(), zone = catchZone(60, 999);
  inv.add(me,'gear:tideglass',1);
  inv.add(me,'part:octopus_beak',1);
  inv.add(me,'find:goldenlure',1);
  inv.add(me,'dive:blue',2);
  const id = inv.add(me,'dive:blue',2,{zone,vc:999999}).stacks[0];
  assert.equal(inv.add(me,'dive:blue',1,{zone}).stacks[0], id);
  inv.add(me,'fish:mahi',1,{vc:1337});
  const held = inv.add(me,'find:boot',1).stacks[0];
  econ.db.prepare('UPDATE inv_items SET held = 1 WHERE id = ?').run(held);
  const view = market.view(owner), list = catalog('sell',null,view);
  assert.equal(list.length,5);
  const quote = quoteAll(list,view.terms.left);
  const expected = 1337 + 2800 + itemOf('part:octopus_beak').value + 100 + 3 * 73;
  assert.equal(quote.paid,expected);
  assert.match(dockCards('sell',null,view,String(id)), /50 m\+ deep · 120 m\+ offshore · \+45%/);
  p.x = 400;
  assert.throws(() => market.sell(owner), {code:'not_here'});
  p.x = 0;
  assert.equal(market.sell(owner).paid,expected);
  assert.equal(balance()-before,expected);
  assert.equal(inv.has(me,'gear:tideglass'),1);
  assert.equal(inv.has(me,'find:boot'),1);
  assert.throws(() => market.sell(owner,[id]), {code:'nothing'});
});
test('partial sales use actual adjusted credits, keep the remainder and reset after 24 hours', t => {
  const { market, inv, balance, advance } = fixture(t, 150, 1000);
  const id = inv.add(me,'dive:blue',20).stacks[0], before = balance();
  const view = market.view(owner);
  assert.match(dockCards('sell',null,view,String(id)), /Sell 13 of 20 · 9.75 VC/);
  assert.equal(quoteAll(catalog('sell',null,view),view.terms.left).paid,975);
  const result = market.sell(owner,[id]);
  assert.ok(result.capped);
  assert.equal(result.sold[0].qty,13);
  assert.equal(inv.history(me)[0].value,975);
  assert.equal(inv.has(me,'dive:blue'),7);
  assert.equal(market.terms(7).left,25);
  assert.throws(() => market.sell(owner,[id]),{code:'limit'});
  assert.equal(balance()-before,975);
  advance(86400001);
  assert.equal(market.sell(owner).paid,525);
  assert.equal(balance()-before,1500);
});
test('a trophy larger than the cap has an explicit full-day offer, not a remainder discount', t => {
  const { market, inv } = fixture(t);
  const id = inv.add(me,'fish:ghostmarlin',1,{vc:311000}).stacks[0];
  inv.add(me,'dive:blue',1);
  assert.equal(market.sell(owner).paid,50);
  assert.equal(market.view(owner).items[0].price,150000);
  assert.match(dockCards('sell',null,market.view(owner),String(id)), /Offer capped/);
  assert.throws(() => market.sell(owner,[id]),{code:'limit'});
});
test('closed or zero-rate markets and failed transfers keep goods in inventory', t => {
  const { market, inv } = fixture(t,0);
  inv.add(me,'part:octopus_eye',1);
  assert.throws(() => market.sell(owner), {code:'closed'});
  assert.equal(inv.has(me,'part:octopus_eye'),1);
  const r = fixture(t);
  r.inv.add(me,'part:octopus_eye',1);
  r.balance();
  r.econ.ledger.transfer = () => { throw Error('ledger failure'); };
  assert.throws(() => r.market.sell(owner),/ledger failure/);
  assert.equal(r.inv.has(me,'part:octopus_eye'),1);
});
