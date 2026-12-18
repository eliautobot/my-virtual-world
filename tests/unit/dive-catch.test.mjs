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
import { SLOPE } from '../../client/js/render/slope-fauna.js';
import { DIVE_SPECIES, overLimit, PICKUP_MS, PICKUP_REACH } from '../../shared/dive-catch.js';
import { heavy } from '../../client/js/player/tide-line.js';
import { PF_OBSERVING } from '../../shared/playerproto.js';
import { PELAGIC, GIANTS, DEEP_HUNTERS } from '../../client/js/render/abyss-ecology.js';
import { SPECIES } from '../../client/js/render/ocean-residents.js';

const OWNER = 7, OTHER = 8, AGENT = 3;
const net = { action: 'start', method: 'net', species: 'yellowtail', metres: .61 };
const big = { action: 'start', method: 'spear', species: 'blacktip', metres: 2.42 };
const pickup = { action: 'start', method: 'pickup', species: 'hunter', metres: 1.25, contact: { x: 0, y: -.1, z: 1 } };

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

test('bare hands require a small fish, valid contact and time to subdue it; the ticket is consumed once', async t => {
  const {post, start, advance, diver} = rig(t);
  const request = {action:'start', method:'hand', species:'blue', metres:.39, contact:{x:0,y:-39,z:1}};
  for (const invalid of [{species:'lionfish'}, {species:'scout', metres:.51}, {species:'hunter',metres:1.18},
    {contact:null},{contact:{x:0,y:-39,z:'1'}},{contact:{x:0,y:-39,z:3}},{agent:AGENT}]) {
    assert.ok((await post({...request,...invalid})).status >= 400);
  }
  const land = ticket => post({action:'land', ticket});
  assert.equal((await land(await start(request))).status,409);
  advance(1250);
  const id = await start(request);
  advance(1120);
  assert.equal((await land(id)).json.item,'dive:blue');
  assert.equal((await land(id)).status,404);
  diver.mode='fists';
  const buddy = await start({...request, agent:AGENT});
  advance(1100);
  assert.equal((await land(buddy)).json.item,'dive:blue');
});

test('appraise actual contact waters, not submitted prices, depths or the eventual sale location', async t => {
  const { p, harbour, start, post, advance, inv } = rig(t);
  harbour.waterAt = x => x < 0 ? null : { kind: 'sea', level: 0 };
  const values = [];
  for (const [x,y] of [[5,-3], [50,-3], [500,-3], [500,-60]]) {
    Object.assign(p,{x,y});
    const ticket = await start({...net, depth: 300, zone: { depth: 220, offshore: 120 }, price: 1e6 });
    advance(900);
    const landed = await post({action:'land', ticket});
    values.push(landed.json.value);
    advance(1300);
  }
  const base = itemOf('dive:yellowtail').value;
  assert.deepEqual(values,[100,110,120,145].map(pct => Math.round(base * pct / 100)));
  assert.equal(inv.list(anglerOf(OWNER)).filter(s => s.item === 'dive:yellowtail').length, 4);
});

test('surface pickup stows one whole dive collectible, with the same slot, cooldown and no replay', async t => {
  const { p, econ, post, start, advance } = rig(t);
  p.y = -1.05;
  for (const method of ['hand', 'spear', 'net', 'harvest']) {
    const metres = method === 'harvest' ? 1.3 : .39;
    const species = method === 'harvest' ? 'hunter' : 'blue';
    assert.equal((await post({ ...pickup, method, species, metres })).json.code, 'dry');
  }
  const ticket = await start({ ...pickup, qty: 100 });
  assert.equal((await post(pickup)).json.code, 'busy');
  const land = { action: 'land', ticket, species: 'shark', agent: AGENT, qty: 10 };
  assert.equal((await post(land, OTHER)).json.code, 'ticket');
  p.y = -1.32;
  advance(PICKUP_MS);
  const [ok, replay] = await Promise.all([post(land), post(land)]);
  assert.equal(ok.json.item, 'dive:hunter');
  assert.equal(ok.json.cm, 125);
  assert.equal(replay.json.code, 'ticket');
  p.y = -2;
  assert.equal((await post(net)).json.code, 'busy');
  advance(1200);
  assert.equal((await post(pickup)).json.code, 'claimed');
  const fresh = new Inventory(econ);
  assert.equal(fresh.has(anglerOf(OWNER), 'dive:hunter'), 1);
  assert.equal(fresh.has(anglerOf(OWNER), 'part:hunter_fillet'), 0);
  assert.equal(fresh.has(anglerOf(-AGENT), 'dive:hunter'), 0);
});

test('pickup is player-only, within ordinary species size and habitat limits, and requires wet contact', async t => {
  const { p, post, harbour, start, advance, inv } = rig(t);
  p.y = -1.1;
  for (const invalid of [
    { agent: AGENT }, { species: 'blacktip', metres: 2.42 }, { species: 'giant-squid', metres: 24 },
    { species: 'sea-turtle', metres: 1.1 }, { metres: 1.251 }, { metres: .6 }, { metres: '1.1' },
    { species: 'nautilus', metres: .28 }, { species: 'perch', metres: .3 },
    { contact: null }, { contact: { x: 0, y: -.1, z: '1' } }, { contact: { x: 0, y: .4, z: 1 } },
    { contact: { x: 0, y: -.1, z: PICKUP_REACH + 1 } },
  ]) assert.ok((await post({ ...pickup, ...invalid })).status >= 400);
  for (const y of [0, -.5, -70]) {
    p.y = y;
    assert.equal((await post(pickup)).json.code, 'dry');
  }
  p.y = -1.25;
  p.vitals = { health: 0, downMs: 500 };
  assert.equal((await post(pickup)).json.code, 'inactive');
  p.vitals = { health: 100, downMs: 0 };
  const perch = { ...pickup, species: 'perch', metres: .3 };
  const lake = { kind: 'lake', id: 'one', level: 0 };
  for (const other of [null, { ...lake, id: 'two' }, { ...lake, kind: 'river' }]) {
    harbour.waterAt = (x, z) => z ? other : lake;
    assert.equal((await post(perch)).json.code, 'reach');
  }
  harbour.waterAt = () => lake;
  const ticket = await start(perch);
  advance(PICKUP_MS);
  assert.equal((await post({ action: 'land', ticket })).json.item, 'dive:perch');
  assert.equal(inv.has(anglerOf(OWNER), 'dive:perch'), 1);
});

test('pickup consumes cancelled, early and lost tickets and rechecks the original contact on landing', async t => {
  const { p, post, start, advance, inv, harbour } = rig(t);
  const fish = { ...pickup, contact: { x: 0, y: -39, z: 1 } };
  const land = ticket => post({ action: 'land', ticket, contact: { x: p.x, y: p.y + .98, z: p.z } });
  const cancelled = await start(fish);
  assert.ok((await post({ action: 'cancel', ticket: cancelled })).json.ok);
  assert.equal((await land(cancelled)).json.code, 'ticket');
  advance(1200);
  const early = await start(fish);
  advance(PICKUP_MS - 1);
  assert.equal((await land(early)).json.code, 'early');
  advance(1200);
  assert.equal((await land(early)).json.code, 'ticket');
  const moved = await start(fish);
  p.z = -2;
  advance(PICKUP_MS);
  assert.equal((await land(moved)).json.code, 'lost');
  p.z = 0;
  advance(1200);
  assert.equal((await land(moved)).json.code, 'ticket');
  const surfaced = await start(fish);
  advance(PICKUP_MS);
  p.y = 0;
  assert.equal((await land(surfaced)).json.code, 'dry');
  advance(1200);
  p.y = -40;
  const dry = await start(fish);
  advance(PICKUP_MS);
  harbour.waterAt = (x, z) => z ? null : { kind: 'sea', level: 0 };
  assert.equal((await land(dry)).json.code, 'lost');
  assert.equal(inv.has(anglerOf(OWNER), 'dive:hunter'), 0);
});

test('only the local catchable species are dive collectibles, separate from trip items', () => {
  const expected = [
    'perch', 'bluegill', 'largemouth', 'pike', 'rainbow', 'brook', 'smallmouth',
    ...Object.keys(SLOPE), ...PELAGIC, ...Object.keys(SPECIES).filter(id => id !== 'crab' && id !== 'jelly'),
    'fish', 'reef-fish', 'marlin', 'manta', 'shark', ...Object.keys(DEEP_HUNTERS),
    ...Object.keys(GIANTS).map(id => id === 'squid' ? 'giant-squid' : id),
  ];
  const dives = allItems().filter(i => i.cat === 'dive');
  assert.deepEqual(dives.map(i => i.id).sort(), expected.map(id => 'dive:' + id).sort());
  assert.ok(dives.every(i => i.value > 0 && !i.trade && !i.sold && SELLABLE(i.id)));
  assert.equal(itemOf('dive:squid').name, SPECIES.squid);
  assert.equal(itemOf('dive:giant-squid').name, GIANTS.squid.name);
  assert.equal(itemOf('dive:crab').name, GIANTS.crab.name);
  assert.equal(itemOf('gear:tideglass').cat, 'tackle');
});

test('all rendered spans respect the tow and capacity rules in their own water', async t => {
  const { inv, start, advance, equip, harbour, post, p } = rig(t);
  harbour.groundAt=()=>-500;
  equip(OWNER);
  for (const s of DIVE_SPECIES) {
    const metres = (s.min + s.max) / 2, giant = heavy({ species: s.id, span: metres });
    p.y=-Math.max(40,s.minDepth+1);
    assert.equal(s.heavy, heavy({species:s.id,span:s.min}), s.id);
    harbour.waterAt = () => ({ kind: s.water, level: 0 });
    const method = giant || s.id === 'perch' ? 'spear' : 'net';
    const request = {action:'start',method,species:s.id,metres};
    if(overLimit(s.id,metres)){
      assert.equal((await post(request)).json.code,'overload',s.id);
      continue;
    }
    const ticket = await start(request);
    advance(giant ? 5100 + Math.min(8000, metres * 590) : method === 'net' ? 1050 : 1360);
    const { json } = await post({ action: 'land', ticket });
    assert.equal(json.item, 'dive:' + s.id, json.error);
    assert.equal(inv.has(anglerOf(OWNER), json.item), 1);
    advance(1750);
  }
});

test('giant animals cannot occupy a claim or pay out to either diver; variable sizes are checked per fish',async t=>{
  const {inv,post,start,equip,p}=rig(t);
  equip(OWNER);equip(-AGENT);
  for (const agent of [undefined,AGENT]){
    for (const [species,metres] of [['giant-squid',24],['octopus',15],['sunfish',2.1],['hammerhead',4.8]]){
      const result=await post({...big,species,metres,agent});
      assert.equal(result.json.code,'overload');
      assert.equal(inv.has(anglerOf(agent?-agent:OWNER),'dive:'+species),0);
    }
  }
  p.y=-60;
  assert.equal((await post({...net,species:'coelacanth',metres:1.9})).json.code,'catch');
  assert.ok(await start({...net,species:'coelacanth',metres:1.65}));
  assert.ok(await start({...big,agent:AGENT}));
});

test('one server-defined piece per ticket, priced stacks, no automatic wallet or trip effects; the Fishdex counts it', async t => {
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
  // 40 m deep (+10%), no shore in range (+20%), both catches share a stack.
  const price = Math.round(itemOf('dive:yellowtail').value * 1.3);
  assert.equal(ok.json.value, price);
  assert.equal(fresh.view(me).value, before.value + price * 2);
  assert.equal(fresh.history(me)[0].value, price);
  assert.throws(() => fresh.move(me, agent, ok.json.stack, 1), { code: 'rights' });
  const offers = market.view({ id: OWNER }).items;
  assert.equal(offers.length, 1);
  assert.equal(offers[0].price, price);
  assert.equal(offers[0].qty, 2);
  assert.deepEqual(econ.ledger.supply(), supply);
  assert.deepEqual(angler.row(OWNER), plain);
  // (2026-12-18: dive catches count in the Fishdex — not in a trip's stats or the wallet)
  const D = angler.dex({ id: OWNER });
  assert.deepEqual([D.count, D.mine.yellowtail.n], [1, 2]);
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
  assert.equal(inv.has(anglerOf(-AGENT), 'dive:blacktip'), 1);
  assert.equal(inv.has(anglerOf(OWNER), 'dive:blacktip'), 0);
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
  assert.equal(inv.has(anglerOf(OWNER), 'dive:blacktip'), 0);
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

test('dive catches enter the Fishdex: a fishing species on its own scale, a dive-only animal by length, a companion its own', async t => {
  // (2026-12-18, the product owner: the fish index must count what is caught diving, not only on a fishing trip)
  const { DEX_SPECIES } = await import('../../shared/fishdex.js');
  const { speciesOf, weightAt } = await import('../../shared/fish-species.js');
  const { post, start, advance, angler, diver } = rig(t);
  const land = async request => { const ticket = await start(request); advance(1300); const r = await post({ action: 'land', ticket }); assert.equal(r.status, 200, r.json.error); advance(1300); return r.json; };
  const me = () => angler.dex({ id: OWNER });
  assert.equal(me().of, DEX_SPECIES.length); assert.ok(DEX_SPECIES.length > speciesOf.length);
  // a netted yellowtail: drawn at 61 cm, entered as that length on the fishing scale, with its weight
  let r = await land(net);
  assert.deepEqual([r.item, r.dex.fresh, r.dex.count, r.dex.of], ['dive:yellowtail', true, 1, DEX_SPECIES.length]);
  const Y = speciesOf('yellowtail');
  assert.deepEqual(me().mine.yellowtail && [me().mine.yellowtail.n, me().mine.yellowtail.cm], [1, 61]);
  assert.ok(Math.abs(me().mine.yellowtail.kg - weightAt(Y, 61)) < .002);
  // a Sapphire damsel taken by hand: not a fishing species — in the Fishdex by its length, with the world's record
  const hand = { action: 'start', method: 'hand', species: 'blue', metres: .39, contact: { x: 0, y: -39, z: 1 } };
  r = await land(hand);
  assert.deepEqual([r.item, r.dex.fresh, r.dex.record], ['dive:blue', true, true]);
  assert.deepEqual([me().mine.blue.n, me().mine.blue.cm, me().mine.blue.kg], [1, 39, 0]);
  assert.deepEqual([me().records.blue.cm, me().records.blue.mine], [39, true]);
  r = await land({ ...hand, metres: .45 });
  assert.deepEqual([r.dex.fresh, r.dex.record], [false, true]);
  assert.deepEqual([me().mine.blue.n, me().mine.blue.cm, me().records.blue.cm], [2, 45, 45]);
  r = await land({ ...hand, metres: .33 });
  assert.deepEqual([r.dex.fresh, r.dex.record, me().mine.blue.n, me().mine.blue.cm], [false, false, 3, 45]);
  assert.equal(me().count, 2);
  // a companion's catch is its own (it fishes as minus its id), never the player's
  diver.mode = 'fists';
  r = await land({ ...hand, agent: AGENT, contact: { x: 2, y: -38.5, z: 1 } });
  assert.equal(r.dex.count, 1);
  assert.deepEqual([me().mine.blue.n, angler.dex({ id: -AGENT }).mine.blue.n], [3, 1]);
});

test('the Fishdex keeps a dive catch it cannot score and never costs the catch when it fails', async t => {
  const { post, start, advance, angler, inv } = rig(t);
  angler.diveLanded = () => { throw new Error('locked'); };
  const ticket = await start(net); advance(1300);
  const r = await post({ action: 'land', ticket });
  assert.equal(r.json.item, 'dive:yellowtail'); assert.equal(r.json.dex, undefined);
  assert.equal(inv.list(anglerOf(OWNER)).filter(s => s.item === 'dive:yellowtail').length, 1);
  delete angler.diveLanded;
  assert.equal(angler.diveLanded(OWNER, 'orca', 600), null, 'a whale is not a fish');
  assert.equal(angler.diveLanded(OWNER, 'blue', NaN), null);
});
