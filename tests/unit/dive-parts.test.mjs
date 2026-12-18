// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { economyModel } from '../helpers/econ-model.mjs';
import { Inventory, MAX_STACKS } from '../../server/economy/inventory.js';
import { Angler } from '../../server/play/angler.js';
import { anglerOf, SELLABLE, FishMarket } from '../../server/play/fish-market.js';
import { DiveCatch } from '../../server/play/dive-catch.js';
import { FishingCrew } from '../../server/play/fishing-crew.js';
import { addPlayRoutes } from '../../server/play/routes.js';
import { DIVE_SPECIES } from '../../shared/dive-catch.js';
import { HARVEST_MS, HARVEST_REACH, HARVEST_SPECIES, partsFor } from '../../shared/dive-parts.js';
import { itemOf } from '../../shared/items.js';
import { itemImage } from '../../client/js/ui/item-art.js';
import { PODS } from '../../client/js/render/whale-routes.js';

const owner = 7, agent = 3;
const contact = { x: 0, y: -39, z: HARVEST_REACH };
const request = { action: 'start', method: 'harvest', species: 'octopus', metres: 15, contact };
const land = ticket => ({ action: 'land', ticket });
function rig(t) {
  let ms = 1.8e12;
  const now = () => ms, buddy = { id: agent, ownerId: owner, enabled: true };
  const agents = { byId: id => id === agent ? buddy : null, enabled: () => [buddy] };
  const E = economyModel({ now, agents, population: 40, seed: 'dive-parts' });
  t.after(() => E.close());
  E.account(owner);
  const { dbs, econ } = E, inv = econ.parts.inventory = new Inventory(econ);
  const angler = new Angler({ dbs, economy: () => ({ econ }), now });
  const p = { id: owner, x: 0, y: -40, z: 0, lastAt: ms, joinedAt: ms, conns: new Set([1]), ctx: -1 };
  const players = { byId: new Map([[owner, p]]), canPlay: () => true };
  const harbour = { waterAt: () => ({ kind: 'sea', level: 0 }), groundAt: () => -500 };
  const sim = { agents: [{ order: { lead: { kind: 'player', id: owner } } }] };
  const diver = { i: 0, agent, owner, mode: 'fists', depth: 40, seen: ms, start: ms, cut: 0, x: 0, y: -40, z: 1 };
  const crew = new FishingCrew({ harbour: () => harbour, players, sim: () => sim, agents, angler, now });
  crew.dives.active.set(agent, diver);
  const diveCatch = new DiveCatch({ angler, players, harbour, fishingCrew: () => crew, now });
  const routes = [];
  addPlayRoutes({ add: r => routes.push(r) }, { diveCatch, angler });
  const route = routes.find(r => r.path === '/api/fishing/dive');
  const post = async (body, id = owner) => (await route.handler({ P: { account: { id } }, body })).json;
  const start = async (opts = {}) => {
    const result = await post({ ...request, ...opts });
    assert.ok(result.ticket, result.error);
    return result.ticket;
  };
  const advance = (n = HARVEST_MS) => { ms += n; p.lastAt = diver.seen = ms; };
  return { inv, econ, p, harbour, diver, post, start, advance, angler };
}

test('each eligible animal has named, illustrated, non-tradeable parts, priced at the market', () => {
  for (const s of DIVE_SPECIES) assert.equal(!!partsFor(s.id, s.max).length, s.max > 1.25, s.id);
  for (const [id, pod] of Object.entries(PODS)) {
    assert.ok(partsFor(id, pod.length).length);
    if (pod.count > 1) assert.ok(partsFor(id, pod.length * .67).length);
  }
  for (const [id, size] of [['whale',11],['dolphin',2.4],['sea-turtle',1.26]]) assert.ok(partsFor(id,size).length);
  for (const [id, size] of [['hunter',1.25],['__proto__',2],['reef-crab',12],['jellyfish',2],['shark',Infinity]]) {
    assert.deepEqual(partsFor(id,size), []);
  }
  const ids = new Set();
  for (const s of HARVEST_SPECIES) {
    const parts = partsFor(s.id, s.max);
    assert.ok(parts.length >= 2);
    for (const { id, name, count } of parts) {
      assert.ok(!ids.has(id) && name.startsWith(s.name) && Number.isInteger(count) && count > 0);
      ids.add(id);
      const def = itemOf(id);
      assert.equal(def.name, name);
      assert.ok(def.cat === 'parts' && !def.trade && def.value > 0 && !def.sold && SELLABLE(id));
      assert.ok(itemImage(id).includes('/assets/item-studio/part-' + id.slice(5) + '.webp'), id);
    }
  }
  for (const part of ['tentacle','eye','flesh']) assert.ok(ids.has('part:octopus_' + part));
  for (const part of ['crab_claw','shark_tooth','bluewhale_baleen','giant-squid_mantle']) assert.ok(ids.has('part:' + part));
});

test('server picks the yield; one ticket, one nearby specimen even across companions', async t => {
  const { start, post, advance, econ, inv } = rig(t);
  const supply = econ.ledger.supply(), ticket = await start({ parts: [{ id: 'food:coffee', count: 1000 }] });
  assert.equal((await post({ ...request, agent })).code, 'claimed');
  assert.equal((await post(land(ticket), owner + 1)).code, 'ticket');
  advance();
  const [r, replay] = await Promise.all([post({ ...land(ticket), species: 'crab', qty: 1000, agent }), post(land(ticket))]);
  assert.ok(r.ok && r.text.includes('tentacle'));
  assert.deepEqual(r.parts, partsFor('octopus', 15));
  assert.equal(replay.code, 'ticket');
  for (const part of r.parts) assert.equal(inv.has(anglerOf(owner), part.id), part.count);
  assert.equal(inv.has(anglerOf(owner), 'dive:octopus'), 0);
  assert.deepEqual(econ.ledger.supply(), supply);
  assert.equal((await post(request)).code, 'busy');
  advance(1500);
  assert.equal((await post(request)).code, 'claimed');
  advance(21000);
  const next = await start();
  advance();
  assert.ok((await post(land(next))).ok);
  assert.equal(inv.has(anglerOf(owner), 'part:octopus_eye'), 4);
});

test('harvest rejects invalid size, habitat, reach, surfacing, movement, early or expired tickets', async t => {
  const { start, post, advance, p, harbour } = rig(t);
  for (const bad of [{ metres: '15' }, { metres: 17 }, { species: 'hunter', metres: 1.25 },
    { species: 'coelacanth', metres: 1.8 }, { species: 'pike', metres: 1.3 }, { contact: null },
    { contact: { ...contact, z: 3 } }, { contact: { ...contact, y: NaN } }]) {
    assert.ok((await post({ ...request, ...bad })).code);
  }
  const early = await start();
  assert.equal((await post(land(early))).code, 'early');
  assert.equal((await post(land(early))).code, 'ticket');
  advance(1500);
  const expired = await start();
  advance(5100);
  assert.equal((await post(land(expired))).code, 'ticket');
  const moved = await start();
  advance(); p.z = -2;
  assert.equal((await post(land(moved))).code, 'lost');
  advance(1500); p.z = 0;
  const dry = await start();
  advance(); p.y = 0;
  assert.equal((await post(land(dry))).code, 'dry');
  advance(1500); p.y = -40;
  harbour.waterAt = () => ({ kind: 'lake', level: 0 });
  const lake = await start({ species: 'pike', metres: 1.29 });
  advance();
  assert.ok((await post(land(lake))).ok);
});

test('companion needs a valid mode and their own gear, and receives parts in their own inventory', async t => {
  const { post, start, advance, diver, inv, econ } = rig(t);
  const who = anglerOf(-agent);
  diver.mode = 'net';
  assert.equal((await post({ ...request, agent })).code, 'not_diving');
  diver.mode = 'knife'; diver.knife = 'reefknife';
  assert.equal((await post({ ...request, agent })).code, 'not_diving');
  inv.add(who, 'gear:reefknife', 1);
  const knife = await start({ agent });
  advance();
  assert.ok((await post(land(knife))).ok);
  assert.equal(inv.has(who, 'part:octopus_eye'), 2);
  assert.equal(inv.has(anglerOf(owner), 'part:octopus_eye'), 0);
  advance(1500); diver.mode = 'hunt';
  const spear = { agent, species: 'crab', metres: 12 };
  assert.equal((await post({ ...request, ...spear })).code, 'gear');
  inv.add(who, 'gear:tideglass', 1);
  const ticket = await start(spear);
  advance();
  assert.ok((await post(land(ticket))).ok);
  assert.equal(inv.has(who, 'part:crab_claw'), 2);
  const market = new FishMarket({ dbs: econ.dbs, economy: () => ({econ}), now: () => econ.now() });
  const wallet = () => econ.walletView(econ.walletFor(who)).balance;
  const before = wallet(), store = { tackle: true };
  const offer = market.view({ id: -agent }, store);
  const expected = offer.items.reduce((sum, x) => sum + x.qty * x.price, 0);
  assert.equal(offer.items.length, 8);
  assert.equal(market.sell({ id: -agent }, null, store).paid, expected);
  assert.equal(wallet() - before, expected);
  assert.equal(inv.has(who, 'part:octopus_eye'), 0);
  assert.equal(inv.has(who, 'gear:tideglass'), 1);
});

test('an inventory with room for only the first part gets no partial grant', async t => {
  const { inv, start, advance, post } = rig(t), me = anglerOf(owner);
  inv.welcome(me);
  inv.add(me, 'fish:perch', MAX_STACKS - inv.view(me).used - 1, { cm: 21 });
  const ticket = await start();
  advance();
  assert.equal((await post(land(ticket))).code, 'full');
  assert.equal((await post(land(ticket))).code, 'ticket');
  assert.equal(inv.view(me).used, MAX_STACKS - 1);
  for (const part of partsFor('octopus', 15)) assert.equal(inv.has(me, part.id), 0);
});

test('a harvest enters the Fishdex too: the giants too big to land whole are counted by their length', async t => {
  // (2026-12-18, the product owner: the fish index should "detect all fishes captured, or mined")
  const { post, start, advance, angler } = rig(t);
  const ticket = await start(); advance();
  const r = await post(land(ticket));
  assert.ok(r.ok, r.error); assert.ok(r.parts.length);
  assert.deepEqual([r.dex.fresh, r.dex.count, r.dex.record], [true, 1, true]);
  const D = angler.dex({ id: owner });
  assert.deepEqual([D.mine.octopus.n, D.mine.octopus.cm, D.mine.octopus.kg, D.records.octopus.cm, D.records.octopus.mine], [1, 1500, 0, 1500, true]);
});
