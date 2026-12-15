// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { economyModel } from '../helpers/econ-model.mjs';
import { Inventory, MAX_STACKS } from '../../server/economy/inventory.js';
import { Angler } from '../../server/play/angler.js';
import { anglerOf, FishMarket, SELLABLE } from '../../server/play/fish-market.js';
import { DiveCatch } from '../../server/play/dive-catch.js';
import { FishingCrew } from '../../server/play/fishing-crew.js';
import { addPlayRoutes } from '../../server/play/routes.js';
import { allItems, itemOf } from '../../shared/items.js';
import { DIVE_SPECIES } from '../../shared/dive-catch.js';
import { heavy } from '../../client/js/player/tide-line.js';
import { PF_OBSERVING } from '../../shared/playerproto.js';
import { PELAGIC, GIANTS, DEEP_HUNTERS } from '../../client/js/render/abyss-ecology.js';
import { SPECIES } from '../../client/js/render/ocean-residents.js';

const OWNER = 7, OTHER = 8, AGENT = 3;
const net = { action: 'start', method: 'net', species: 'yellowtail', metres: .61 };
const big = { action: 'start', method: 'spear', species: 'giant-squid', metres: 24 };

function rig(t) {
  let ms = 1.8e12;
  const now = () => ms, agent = { id: AGENT, ownerId: OWNER, enabled: true };
  const agents = { byId: id => id === AGENT ? agent : null, enabled: () => [agent] };
  const E = economyModel({ now, population: 40, seed: 'dive-catch', agents });
  t.after(() => E.close());
  E.account(OWNER); E.account(OTHER);
  const { dbs, econ } = E, inv = econ.parts.inventory = new Inventory(econ);
  const p = { id: OWNER, x: 0, y: -40, z: 0, lastAt: ms, joinedAt: ms, conns: new Set([1]), ctx: -1 };
  const players = { byId: new Map([[OWNER, p]]), canPlay: ({ P }) => !P.restricted };
  const harbour = { waterAt: () => ({ kind: 'sea', level: 0 }), groundAt: () => -65 };
  const sim = { agents: [{ order: { lead: { kind: 'player', id: OWNER } } }] };
  const diver = { i: 0, agent: AGENT, owner: OWNER, boat: null, mode: 'hunt', depth: 38, seen: ms, start: ms, cut: 0, x: 2, y: -39, z: 1 };
  const economy = () => ({ econ });
  const angler = new Angler({ dbs, economy, now });
  const market = new FishMarket({ dbs, economy, now, players, world: () => null });
  const crew = new FishingCrew({ harbour: () => harbour, players, sim: () => sim, agents, angler, market, now });
  crew.dives.active.set(AGENT, diver);
  const diveCatch = new DiveCatch({ angler, players, harbour, fishingCrew: () => crew, now });
  const routes = [];
  addPlayRoutes({ add: r => routes.push(r) }, { diveCatch, angler });
  const route = routes.find(r => r.path === '/api/fishing/dive');
  assert.equal(route.method, 'POST'); assert.equal(route.cap, 'play.use');
  const post = (body, id = OWNER, restricted = false) => route.handler({ P: { account: { id }, restricted }, body });
  const start = async request => {
    const { status, json } = await post(request);
    assert.equal(status, 200, json.error);
    assert.ok(json.ok && typeof json.ticket === 'string');
    return json.ticket;
  };
  const advance = n => { ms += n; p.lastAt = diver.seen = ms; };
  const equip = id => inv.add(anglerOf(id), 'gear:tideglass', 1).stacks[0];
  return { inv, econ, market, angler, p, players, harbour, crew, diver, agent, post, start, advance, equip };
}

test('only the local catchable species are dive collectibles, separate from trip items', () => {
  const expected = [
    'perch', 'bluegill', 'largemouth', 'pike', 'rainbow', 'brook', 'smallmouth',
    ...PELAGIC, ...Object.keys(SPECIES).filter(id => id !== 'crab' && id !== 'jelly'),
    'fish', 'reef-fish', 'marlin', 'manta', 'shark', ...Object.keys(DEEP_HUNTERS),
    ...Object.keys(GIANTS).map(id => id === 'squid' ? 'giant-squid' : id),
  ];
  const dives = allItems().filter(i => i.cat === 'dive');
  assert.deepEqual(dives.map(i => i.id).sort(), expected.map(id => 'dive:' + id).sort());
  assert.ok(dives.every(i => !i.value && !i.trade && !i.sold && !SELLABLE(i.id)));
  assert.equal(itemOf('dive:squid').name, SPECIES.squid);
  assert.equal(itemOf('dive:giant-squid').name, GIANTS.squid.name);
  assert.equal(itemOf('dive:crab').name, GIANTS.crab.name);
  assert.equal(itemOf('gear:tideglass').cat, 'tackle');
});

test('each species can be landed in its own water at the client encounter pace', async t => {
  const { inv, start, advance, equip, harbour, post } = rig(t);
  equip(OWNER);
  for (const s of DIVE_SPECIES) {
    const metres = (s.min + s.max) / 2, giant = heavy({ species: s.id, span: metres });
    assert.equal(s.heavy, giant, s.id);
    harbour.waterAt = () => ({ kind: s.water, level: 0 });
    const method = giant || s.id === 'perch' ? 'spear' : 'net';
    const ticket = await start({ action: 'start', method, species: s.id, metres });
    advance(giant ? 5100 + Math.min(8000, metres * 590) : method === 'net' ? 1050 : 1360);
    const { json } = await post({ action: 'land', ticket });
    assert.equal(json.item, 'dive:' + s.id, json.error);
    assert.equal(inv.has(anglerOf(OWNER), json.item), 1);
    advance(1750);
  }
});

test('one server-defined piece per ticket, persistent stacks, no market, wallet, dex or trip effects', async t => {
  const { inv, econ, market, angler, post, start, advance } = rig(t);
  const me = anglerOf(OWNER), agent = anglerOf(-AGENT);
  inv.welcome(me);
  const before = inv.view(me), supply = econ.ledger.supply(), plain = angler.row(OWNER);
  const ticket = await start({ ...net, qty: 500, vc: 40000 });
  assert.equal((await post(net)).json.code, 'busy');
  const land = { action: 'land', ticket, species: 'whale', agent: AGENT, qty: 99, attrs: { vc: 40000 } };
  assert.equal((await post(land, OTHER)).json.code, 'ticket');
  advance(1050);
  const [ok, replay] = await Promise.all([post(land), post(land)]);
  assert.ok(ok.json.ok); assert.equal(ok.json.item, 'dive:yellowtail'); assert.equal(ok.json.cm, 61);
  assert.equal(replay.json.code, 'ticket');
  assert.equal((await post(net)).json.code, 'busy');
  advance(1500);
  const next = await start(net);
  advance(1050);
  assert.ok((await post({ action: 'land', ticket: next })).json.ok);
  const fresh = new Inventory(econ);
  assert.equal(fresh.has(me, 'dive:yellowtail'), 2);
  assert.equal(fresh.has(agent, 'dive:yellowtail'), 0);
  assert.equal(fresh.view(me).used, before.used + 1);
  assert.equal(fresh.view(me).value, before.value);
  assert.equal(fresh.history(me)[0].value, 0);
  assert.throws(() => fresh.move(me, agent, ok.json.stack, 1), { code: 'rights' });
  assert.deepEqual(market.view({ id: OWNER }).items, []);
  assert.deepEqual(econ.ledger.supply(), supply);
  assert.deepEqual(angler.row(OWNER), plain);
  assert.equal(angler.dex({ id: OWNER }).count, 0);
});

test('owner and companion have independent tickets, gear and inventories; recheck authority on landing', async t => {
  const { inv, p, crew, diver, agent, post, start, advance, equip } = rig(t);
  const companion = { ...big, agent: AGENT };
  assert.equal((await post(big)).json.code, 'gear');
  const gear = equip(OWNER);
  assert.equal((await post(companion)).json.code, 'gear');
  equip(-AGENT);
  const mine = await start(big), theirs = await start(companion);
  advance(13100);
  p.z += 21; diver.z += 25;
  assert.ok((await post({ action: 'land', ticket: theirs })).json.ok);
  inv.take(anglerOf(OWNER), gear, 1);
  assert.equal((await post({ action: 'land', ticket: mine })).json.code, 'gear');
  assert.equal(inv.has(anglerOf(-AGENT), 'dive:giant-squid'), 1);
  assert.equal(inv.has(anglerOf(OWNER), 'dive:giant-squid'), 0);
  advance(1500);
  const ticket = await start(companion);
  advance(13100); agent.ownerId = OTHER;
  assert.equal((await post({ action: 'land', ticket })).json.code, 'not_yours');
  agent.ownerId = OWNER;
  assert.equal((await post({ action: 'land', ticket })).json.code, 'ticket');
  advance(1500); diver.x = 50;
  assert.equal((await post(companion)).json.code, 'not_diving');
  diver.x = 2;
  crew.dives.active.delete(AGENT);
  assert.equal((await post(companion)).json.code, 'not_diving');
});

test('a companion may fish alone below its reserved boat or beside a surfaced owner, but not for a player on another boat', async t => {
  const { inv, p, harbour, diver, post, start, advance } = rig(t);
  const companion = { ...net, agent: AGENT };
  Object.assign(diver, { y: -5, depth: 4, boat: 'boat-1', mode: 'net' });
  const boat = { mode: 'out', id: diver.boat, divers: new Set() };
  harbour.boatOf = owner => owner === OWNER ? boat : null;
  p.y = 1; p.boatId = 'boat-2';
  assert.equal((await post(companion)).json.code, 'not_diving');
  p.boatId = boat.id;
  assert.equal((await post(net)).json.code, 'inactive');
  diver.x = 31;
  assert.equal((await post(companion)).json.code, 'not_diving');
  diver.x = 2;
  const first = await start(companion);
  advance(1050);
  assert.ok((await post({ action: 'land', ticket: first })).json.ok);
  advance(1750); p.boatId = null; p.y = -.92;
  boat.divers.add(OWNER);
  const second = await start(companion);
  advance(1050);
  assert.ok((await post({ action: 'land', ticket: second })).json.ok);
  assert.equal(inv.has(anglerOf(-AGENT), 'dive:yellowtail'), 2);
  assert.equal(inv.has(anglerOf(OWNER), 'dive:yellowtail'), 0);
});

test('a player may finish a fight near the surface; a companion cannot claim after cutting the line', async t => {
  const { p, diver, equip, post, start, advance } = rig(t);
  equip(OWNER); equip(-AGENT);
  p.y = -5; diver.y = -5; diver.depth = 4;
  const mine = await start(big), theirs = await start({ ...big, agent: AGENT });
  advance(13100); p.y = -.85; diver.cut++;
  assert.ok((await post({ action: 'land', ticket: mine })).json.ok);
  assert.equal((await post({ action: 'land', ticket: theirs })).json.code, 'lost');
});

test('reject wrong species, sizes, method, or habitat and require an active underwater player', async t => {
  const { p, players, harbour, post, start, advance } = rig(t);
  for (const species of ['whale', 'dolphin', 'jelly', 'crab', 'shark', 'ray', 'giant-squid', 'constructor', '__proto__', ['yellowtail']]) {
    assert.equal((await post({ ...net, species })).json.code, 'catch');
  }
  for (const metres of [null, '.5', NaN, Infinity, -.5, 4]) assert.equal((await post({ ...net, metres })).json.code, 'size');
  for (const agent of [null, '3', 0, -AGENT, 1.1]) assert.equal((await post({ ...net, agent })).json.code, 'agent');
  assert.equal((await post({ ...net, method: 'buy' })).status, 400);
  assert.equal((await post({ ...big, species: 'squid' })).json.code, 'size');
  assert.equal((await post({ ...big, species: 'crab', metres: .52 })).json.code, 'size');
  assert.equal((await post(net, OWNER, true)).status, 403);
  assert.equal((await post(net, OTHER)).json.code, 'inactive');
  for (const change of [{ boatId: 'dock' }, { vehicleId: 1 }, { aircraftId: 2 }, { ctx: 0 }, { flags: PF_OBSERVING }, { conns: new Set() }, { lastAt: 0 }]) {
    players.byId.set(OWNER, { ...p, ...change });
    assert.equal((await post(net)).json.code, 'inactive');
  }
  players.byId.set(OWNER, p);
  for (const y of [0, -1.32, -70]) {
    p.y = y;
    assert.equal((await post({ ...net, y: -5 })).json.code, 'dry');
  }
  p.y = -3;
  assert.equal((await post({ ...big, species: 'angler', metres: 6.1 })).json.code, 'habitat');
  harbour.waterAt = () => null;
  assert.equal((await post(net)).json.code, 'dry');
  const trout = { ...net, species: 'rainbow' };
  harbour.waterAt = () => ({ kind: 'lake', id: 'one', level: 0 });
  assert.equal((await post(net)).json.code, 'habitat');
  assert.equal((await post(trout)).json.code, 'habitat');
  const ticket = await start({ ...net, species: 'perch', metres: .3 });
  advance(1050);
  harbour.waterAt = () => ({ kind: 'lake', id: 'two', level: 0 });
  assert.equal((await post({ action: 'land', ticket })).json.code, 'lost');
  advance(1500);
  players.ground = { under: () => ({ h: -5, water: { kind: 'river', id: 'run', level: 0 } }) };
  const river = await start(trout);
  advance(1050);
  assert.ok((await post({ action: 'land', ticket: river })).json.ok);
});

test('cut, premature, expired, out of water and implausibly distant encounters award nothing', async t => {
  const { p, equip, post, start, advance, inv } = rig(t);
  equip(OWNER);
  let ticket = await start(net);
  assert.equal((await post({ action: 'land', ticket })).json.code, 'early');
  advance(1500); ticket = await start(big);
  assert.ok((await post({ action: 'cancel', ticket })).json.ok);
  assert.equal((await post({ action: 'land', ticket })).json.code, 'ticket');
  advance(1500); ticket = await start(big); advance(1500);
  assert.equal((await post({ action: 'land', ticket })).json.code, 'early');
  advance(1500); ticket = await start(big); advance(36000);
  assert.equal((await post({ action: 'land', ticket })).json.code, 'ticket');
  ticket = await start(big); advance(13100); p.y = 1;
  assert.equal((await post({ action: 'land', ticket })).json.code, 'dry');
  advance(1500); p.y = -40;
  ticket = await start({ ...net, method: 'spear' }); advance(1700); p.x += 30;
  assert.equal((await post({ action: 'land', ticket })).json.code, 'lost');
  assert.equal(inv.has(anglerOf(OWNER), 'dive:giant-squid'), 0);
});

test('full inventory fails cleanly, without creating a retryable ticket', async t => {
  const { inv, post, start, advance } = rig(t), me = anglerOf(OWNER);
  inv.welcome(me);
  inv.add(me, 'fish:perch', MAX_STACKS - inv.view(me).used, { cm: 21 });
  const ticket = await start(net), land = { action: 'land', ticket };
  advance(1050);
  const r = await post(land);
  assert.equal(r.status, 409); assert.equal(r.json.code, 'full');
  assert.equal((await post(land)).json.code, 'ticket');
  assert.equal(inv.has(me, 'dive:yellowtail'), 0);
});
