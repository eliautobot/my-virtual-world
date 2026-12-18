// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { economyModel } from '../helpers/econ-model.mjs';
import { Angler } from '../../server/play/angler.js';
import { anglerOf, FishMarket } from '../../server/play/fish-market.js';
import { FishingCrew } from '../../server/play/fishing-crew.js';
import { addPlayRoutes } from '../../server/play/routes.js';
import { Plan } from '../../server/sim/plan.js';
import { Interactions } from '../../server/interactions/registry.js';
import { Inventory, MAX_STACKS } from '../../server/economy/inventory.js';
import { Companions } from '../../server/companions/companions.js';
import { KNIVES, TIDEGLASS } from '../../shared/fishing-gear.js';
import { itemOf } from '../../shared/items.js';
import { dockCards } from '../../client/js/play/dock-catalog.js';
import { itemImage } from '../../client/js/ui/item-art.js';

const owner = { id: 7 }, other = { id: 8 }, rec = { id: 3, ownerId: owner.id, name: 'Finn', enabled: true };
function counter(t) {
  const lookup = id => id === rec.id ? rec : null;
  const agents = { byId: lookup, get: lookup, enabled: () => [rec],
    isOwner: P => P.account.id === owner.id, canManage: () => true };
  const E = economyModel({ population: 40, seed: 'dive-gear', agents });
  t.after(() => E.close());
  E.account(owner.id); E.account(other.id);
  const { dbs, econ } = E, economy = () => ({ econ });
  const inv = econ.parts.inventory = new Inventory(econ);
  const p = { ...owner, x: 0, z: 0, y: 0, ctx: 0 };
  const players = { byId: new Map([[owner.id,p]]) }, dock = { name:'Dock', x:0, z:0, idx:0, tackle:true };
  const world = () => ({ buildings:[dock] });
  const market = new FishMarket({ dbs, economy, players, world });
  const angler = new Angler({ dbs, economy, market });
  const balance = id => econ.walletView(econ.walletFor(anglerOf(id))).available;
  return { p, dock, world, players, agents, angler, econ, inv, balance };
}

test('permanent dive knives are separate account purchases with real counter prices and no tackle slot', async t => {
  const { angler, balance, inv } = counter(t);
  const routes = [];
  addPlayRoutes({ add:r => routes.push(r) }, { angler });
  const route = routes.find(r => r.path === '/api/fishing/buy');
  assert.equal(route.cap, 'play.use');
  const order = (id, account=owner) => route.handler({ P:{account}, body:{kind:'gear',id,packs:12,price:0,agent:rec.id} });
  assert.deepEqual(KNIVES.map(g=>g.id), ['reefknife','tideknife']);
  const before = angler.view(owner);
  assert.ok(before.knives.every(g=>!g.have));
  assert.equal((await order('reefknife',other)).json.code, 'not_here');
  assert.equal((await order('constructor')).status, 404);
  const html = dockCards('dive', before);
  for (const g of KNIVES) {
    const key = 'gear:' + g.id;
    assert.equal(itemOf(key).cat, 'tackle');
    assert.equal(itemOf(key).value, g.price * 100);
    const card = `/assets/abyss/${g.id}-card.webp`;
    assert.ok(existsSync(new URL('../../client' + card, import.meta.url)), card);
    for (const view of [html, itemImage(key), itemImage(key, true)]) assert.ok(view.includes(`src="${card}"`));
    assert.match(html, new RegExp('data-buy="gear" data-id="' + g.id + '"[^>]+>Buy · ' + g.price + ' VC'));
    assert.match(dockCards('dive',{...before,vc:0}), new RegExp('data-id="' + g.id + '"[^>]+disabled>'));
    const funds = balance(owner.id);
    const { status, json } = await order(g.id);
    assert.equal(status, 200, json.error);
    assert.equal(json.view.vc, funds - g.price*100);
    assert.equal(json.view.dive.have, false);
    assert.deepEqual(json.view.kit, before.kit);
    assert.ok(json.view.knives.find(q=>q.id===g.id).have);
    assert.equal((await order(g.id)).json.code, 'have');
    assert.equal(balance(owner.id), json.view.vc);
    assert.equal(inv.has(anglerOf(owner.id), key), 1);
    assert.equal(inv.has(anglerOf(-rec.id), key), 0);
    assert.equal(inv.has(anglerOf(other.id), key), 0);
    assert.throws(()=>angler.use(owner,{rod:g.id}), {code:'bad_request'});
  }
  const after = (await order(TIDEGLASS.id)).json.view;
  assert.ok(after.dive.have && after.knives.every(g=>g.have));
  assert.doesNotMatch(dockCards('dive',after), /data-buy|data-use/);
});

test('a full bag rolls back the wallet debit for both the player and their buddy', t => {
  const { angler, dock, balance, inv } = counter(t);
  for (const id of [owner.id, -rec.id]) {
    const who = anglerOf(id), funds = balance(id);
    inv.welcome(who);
    inv.add(who, 'fish:perch', MAX_STACKS - inv.view(who).used, { cm:21 });
    const order = { kind:'gear', id:'reefknife' };
    assert.throws(() => id > 0 ? angler.buy(owner, order) : angler.buyForAgent(rec.id, dock, order), { code:'full' });
    assert.equal(balance(id), funds);
    assert.equal(inv.has(who,'gear:reefknife'),0);
  }
});

test('buddy shop, world interactions and chat: own wallet and spending limits, only draw what is held', t => {
  const { p, dock, world, agents, players, angler, econ, inv, balance } = counter(t);
  const a = { i:0, plan:new Plan(0,{x:0,y:0,z:0,ctx:-1}), order:{kind:'follow',lead:{kind:'player',id:owner.id}} };
  a.plan.hold(120,0,0);
  const sim = { agents:[a], people:[{vip:true}], now:()=>1, brain:{reorder(){}} };
  const harbour = { boatOf:()=>null, waterAt:()=>({level:0,kind:'sea'}), groundAt:()=>-15, ver:0 };
  const crew = new FishingCrew({ world, players, agents, angler, sim:()=>sim, harbour:()=>harbour });
  const ctx = { a, rec, leader:{account:owner.id} };
  const interactions = new Interactions();
  interactions.add(crew.source());
  const act = key => interactions.do(ctx, 'fishing:'+key);
  const companions = new Companions({ agents, players, sim:()=>sim, life:()=>({byAgent:new Map([[rec.id,0]])}) });
  companions.aboard = crew;
  companions.ctxOf = () => ctx;
  const chat = (s, account=owner) => companions.heard({account}, rec, s);
  const button = (action, account=owner) => companions.command({account},{agent:rec.id, action});
  const playerFunds = balance(owner.id), funds = balance(-rec.id);
  assert.ok(!chat('buy a Reef knife', other).ok);
  assert.throws(()=>button('buy_tideknife',other), {code:'owner'});
  assert.ok(!crew.buyBait(rec.id,0,dock,'reefknife').ok);
  econ.parts.agents.setLimits(owner,rec.id,{paused:true});
  assert.ok(!act('buy_reefknife').ok);
  assert.equal(balance(-rec.id), funds);
  econ.parts.agents.setLimits(owner,rec.id,{paused:false});
  assert.ok(chat('buy a Reef knife').ok);
  assert.ok(!act('buy_reefknife').ok);
  assert.ok(!chat('buy a Reef knife').ok);
  assert.equal(balance(-rec.id), funds - KNIVES[0].price*100);
  assert.ok(act('buy_tideknife').ok);
  assert.equal(balance(-rec.id), funds - KNIVES.reduce((s,g)=>s+g.price*100,0));
  assert.equal(balance(owner.id),playerFunds);
  assert.ok(!chat('draw your Reef knife').ok);
  p.ctx=-1; p.y=-4;
  assert.ok(chat('dive with me').ok);
  assert.ok(!chat('buy a spear').ok, 'Cannot buy via the walking plan after jumping in');
  assert.ok(button('dive_fists').ok);
  const team = crew.dives, d = team.active.get(rec.id);
  d.depth=3;
  assert.equal(crew.diveFor(owner.id,rec.id).mode, 'fists');
  assert.equal(crew.diveFor(other.id,rec.id),null);
  for (const g of KNIVES) {
    assert.ok(chat('draw your '+g.name).ok);
    const q = team.rows()[0][6];
    assert.equal(q.mode,'knife');
    assert.equal(q.knife,g.id);
    assert.equal(crew.diveFor(owner.id,rec.id).knife,g.id);
  }
  const who = anglerOf(-rec.id);
  inv.take(who,inv.list(who).find(s=>s.item==='gear:tideknife').id,1);
  assert.equal(crew.diveFor(owner.id,rec.id),null);
  assert.ok(!chat('use your Trench knife').ok);
  assert.throws(()=>button('dive_tideknife'),{code:'dive'});
  assert.ok(act('dive_reefknife').ok);
  assert.ok(chat('use your fists').ok);
  assert.equal(team.rows()[0][6].knife,null);
  assert.ok(chat('use your net').ok);
  assert.equal(team.rows()[0][6].mode,'net');
});
