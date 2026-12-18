// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Permissions } from '../../server/auth/permissions.js';
import { Companions } from '../../server/companions/companions.js';
import { DiveCatch } from '../../server/play/dive-catch.js';
import { FishingCrew } from '../../server/play/fishing-crew.js';
import { addPlayRoutes } from '../../server/play/routes.js';
import { Plan } from '../../server/sim/plan.js';
import { Players } from '../../server/world/players.js';
import { initLife, tickLife } from '../../server/world/player-vitals.js';
import { PF_OBSERVING, PF_USING } from '../../shared/playerproto.js';
import { defaultIsland, GroundQuery, Island } from '../../shared/terrain.js';
import { RESPAWN_MS } from '../../shared/vitals.js';

const OWNER = 7, OTHER = 8, AGENT = 31;
const ground = new GroundQuery(new Island(defaultIsland()));
const sea = { x: 5200, z: 0, y: -10 }, spawn = { x: 0, z: 0, ctx: -1 };
const lake = ground.island.lakes[0];
const fresh = { x: lake.x, z: lake.z, y: lake.level - 3 };
const contact = { action: 'contact', agent: AGENT, injury: 'bite' };

// Use the real movement, party, dive, terrain and damage code, without starting timers or a database.
function rig(at = sea) {
  let ms = 1_800_000_000_000;
  const now = () => ms;
  const players = Object.assign(Object.create(Players.prototype), {
    now, ground, groundY: (x, z) => ground.height(x, z), deckAt: () => null,
    spawnPoint: () => spawn, nav: { ok: () => true }, stats: { moves: 0, corrections: 0 },
    perms: Object.assign(Object.create(Permissions.prototype), { ov: new Map() }), byId: new Map()
  });
  function player(id) {
    const frames = [], P = { account: { id }, role: 'member' };
    const ws = { pid: id, P, readyState: 1, send: data => frames.push(JSON.parse(data)) };
    const p = initLife({ id, ...at, ctx: -1, flags: 0, yaw: 0, ver: 1, lastAt: ms, lastCorr: 0,
      movesAt: [], conns: new Set([ws]) }, ms);
    players.byId.set(id, p);
    const move = fields => players.move(ws, { x: p.x, y: p.y, z: p.z, ctx: -1, ...fields });
    return { p, P, frames, move };
  }
  const me = player(OWNER), other = player(OTHER);
  const people = [AGENT, AGENT + 1].map(id => ({ vip: true, agentId: 'agent-' + id }));
  const records = people.map((p, i) => ({ id: AGENT + i, enabled: true, ownerId: OWNER + i, name: 'Diver', key: p.agentId }));
  const agents = { byKey: key => records.find(r => r.key === key), get: id => records.find(r => r.id === id) };
  const life = { byAgent: new Map(records.map((r, i) => [r.id, i])) };
  const sim = {
    now: () => ms / 1000, people, noteError(e) { throw e; },
    agents: people.map((p, i) => ({ i, p, plan: new Plan(ms / 1000, { ...at, ctx: -1 }),
      order: { kind: 'follow', lead: { kind: 'player', id: records[i].ownerId } } })),
    brain: { liveOrder: a => a.order, reorder() {} }
  };
  const harbour = { waterAt: (x, z) => ground.water(x, z), groundAt: players.groundY, boatOf: () => null, ver: 0 };
  const angler = { econ: { agentOwner: id => records.find(r => r.id === id)?.ownerId }, holds: () => null };
  const party = new Companions({ players, agents, sim: () => sim, life: () => life, now });
  const crew = new FishingCrew({ players, agents, angler, sim: () => sim, companions: () => party, harbour: () => harbour, now });
  party.aboard = crew;
  const { vitals } = party;
  vitals.tracked = party.live();
  vitals.sample();
  for (const { a, o } of vitals.tracked) assert.ok(crew.watch(a, o));
  const diveCatch = new DiveCatch({ players, angler, harbour, fishingCrew: () => crew, now });
  const routes = [];
  addPlayRoutes({ add: r => routes.push(r) }, { diveCatch, angler });
  const route = routes.find(r => r.path === '/api/fishing/dive' && r.method === 'POST');
  const post = (body = contact, P = me.P) => route.handler({ body, P });
  function advance(dt) {
    ms += dt;
    for (const p of players.byId.values()) tickLife(players, p, ms);
    vitals.sample();
  }
  return { ...me, other, players, route, post, advance, records, crew, vitals, life, party,
    a: sim.agents[0], b: sim.agents[1], q: crew.dives.active.get(AGENT) };
}

test('each contact takes its fixed damage from the reporting player or their own companion only', async () => {
  const amounts = { bite: 18, tear: 9, ram: 11, tail: 13, squeeze: 6, nip: 4, beak: 75 };
  for (const [injury, amount] of Object.entries(amounts)) {
    const { move, frames, p, other, post, vitals, a, b } = rig();
    const hint = { injury, damage: 99, pid: OTHER, account: OTHER, target: AGENT + 1 };
    assert.equal(vitals.view(a).health, 100);
    const { status, json } = await post({ ...contact, ...hint });
    assert.equal(status, 200);
    assert.equal(json.health, 100 - amount, injury);
    assert.deepEqual(json, { ok: true, ...vitals.view(a) });
    assert.equal(p.vitals.health, 100);
    move(hint);
    assert.equal(p.vitals.health, 100 - amount, injury);
    assert.equal(frames.at(-1).t, 'pvitals');
    assert.equal(frames.at(-1).pid, OWNER);
    assert.equal(vitals.view(a).health, 100 - amount);
    assert.equal(vitals.view(b).health, 100);
    assert.equal(other.p.vitals.health, 100);
    assert.equal(other.frames.length, 0);
  }
});

test('dive contact requires play and movement permissions, current ownership and a live follower', async () => {
  const { route, P, post, records, vitals, a, b, other } = rig();
  assert.equal(route.cap, 'play.use');
  for (const who of [null, { role: 'guest' }, { ...P, restricted: true }, { ...P, role: 'guest' }, other.P]) {
    assert.equal((await post(contact, who)).status, 403);
  }
  assert.equal((await post({ ...contact, agent: AGENT + 1 }, { ...P, role: 'admin' })).status, 403);
  records[0].ownerId = OTHER;
  assert.equal((await post()).status, 403);
  records[0].ownerId = OWNER;
  a.order.lead.id = OTHER;
  assert.equal((await post()).status, 403);
  assert.equal(vitals.view(a).health, 100);
  assert.equal(vitals.view(b).health, 100);
});

test('malformed injury and companion values neither damage nor consume a contact window', async () => {
  const { move, post, p, vitals, a } = rig();
  for (const injury of [null, 100, true, ['bite'], {}, '', 'constructor', '__proto__', 'toString', 'Bite', 'wrap']) {
    move({ injury, shark: true });
    assert.equal((await post({ ...contact, injury })).status, 403);
  }
  for (const agent of [null, 0, -AGENT, AGENT + .1, String(AGENT), [AGENT], Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal((await post({ ...contact, agent })).status, 403);
  }
  assert.equal(p.vitals.health, 100);
  assert.equal(vitals.view(a).health, 100);
  move(contact);
  assert.equal(p.vitals.health, 82);
  assert.equal((await post()).json.health, 82);
});

test('a contact cannot supply its own water, depth, range or active dive', async () => {
  const { p, q, post, vitals, a } = rig();
  const forged = { ...contact, ...sea, depth: 8, mode: 'net', kind: 'sea' };
  for (const [row, bad] of [
    [p, { conns: new Set() }], [p, { ctx: 0 }], [p, { flags: PF_OBSERVING }], [p, { flags: PF_USING }],
    [p, { vehicleId: 2 }], [p, { aircraftId: 2 }], [p, { lastAt: p.lastAt - 8001 }],
    [p, { boatId: 'wrong' }], [p, { y: q.level + .1 }], [p, { vitals: { downMs: 500, health: 0 } }],
    [q, { mode: 'up' }], [q, { air: 5 }], [q, { wade: true }], [q, { depth: .39 }], [q, { y: q.level - 1.3 }],
    [q, { seen: q.seen - 2301 }], [q, { mode: 'return' }], [q, { depth: .25 }], [q, { x: p.x + 31 }],
    [q, { y: ground.water(q.x, q.z).level }], [q, { y: NaN }]
  ]) {
    const before = Object.fromEntries(Object.keys(bad).map(k => [k, row[k]]));
    Object.assign(row, bad);
    assert.equal((await post(forged)).status, 403, JSON.stringify(bad));
    Object.assign(row, before);
  }
  assert.equal(vitals.view(a).health, 100);
  assert.equal((await post()).json.health, 82);
  const lakeDive = rig(fresh);
  assert.equal((await lakeDive.post(forged)).status, 403);
  lakeDive.move(contact);
  assert.equal(lakeDive.p.vitals.health, 100);
});

test('swim-only followers can take damage below the surface but gain no catch permissions', async () => {
  const { crew, a, p, q, post, records } = rig();
  const ctx = { a, rec: records[0], leader: { account: OWNER } };
  assert.ok(crew.dives.run(ctx, 'swimonly').ok);
  assert.equal(crew.diveFor(OWNER, AGENT), null);
  p.y = q.level - 1.3; // the leader may be swimming at the surface
  q.y = q.level - 1.41;
  q.depth = q.level - q.y - 1;
  assert.equal((await post()).json.health, 82);
  assert.equal(crew.diveFor(OWNER, AGENT), null);
  assert.ok(crew.dives.run(ctx, 'dive_net').ok);
  assert.equal(crew.diveFor(OWNER, AGENT), q);
});

test('only the current, enabled follower body and ride can receive the hit', async () => {
  for (const invalidate of [
    r => { r.a.p.retired = true; },
    r => { r.records[0].enabled = false; },
    r => { r.a.p.agentId = r.b.p.agentId; },
    r => { r.life.byAgent.set(AGENT, r.b.i); },
    r => { r.a.order.kind = 'hold'; },
    r => { r.a.order.until = r.crew.sim.now(); },
    r => { r.a.ride = null; },
    r => { r.a.ride.leaving = true; },
    r => { r.q.i = r.b.i; r.b.order.lead.id = OWNER; },
    r => { r.crew.sim.agents[r.q.i] = { ...r.a, ride: { ...r.a.ride } }; }
  ]) {
    const r = rig();
    invalidate(r);
    assert.equal((await r.post()).status, 403, String(invalidate));
    assert.equal(r.vitals.view(r.a).health, 100);
    assert.equal(r.vitals.view(r.b).health, 100);
    assert.equal(r.vitals.view(r.crew.sim.agents[r.q.i]).health, 100);
  }
});

test('a companion may dive from the current boat only, with a consistent leader reservation', async () => {
  const { p, a, crew, records, advance, post, q } = rig();
  const boat = { id: 'A', type: 'coastal', skipper: OWNER, mode: 'out', divers: new Set(),
    pose: { ...sea, h: 0, y: q.level, v: 0 } };
  const H = crew.harbour;
  H.boatOf = id => id === OWNER ? boat : null;
  H.place = b => b.pose;
  H.splashPoint = () => ({ ...sea, y: q.level - 1.3 });
  p.boatId = boat.id; p.y = q.level + .42;
  assert.equal((await post()).status, 403, 'stale shore row after boarding');
  crew.dives.end(AGENT, a);
  crew.board(a, records[0], boat, 'Leader', null, { quiet: true });
  assert.ok(crew.dives.run({ a, rec: records[0] }, 'dive').ok);
  for (let i = 0; i < 5; i++) { advance(500); assert.ok(crew.watch(a, a.order)); }
  p.boatId = 'B';
  assert.equal((await post()).status, 403);
  p.boatId = boat.id;
  boat.mode = 'slip';
  assert.equal((await post()).status, 403);
  boat.mode = 'out';
  boat.divers.add(OWNER);
  assert.equal((await post()).status, 403, 'cannot be aboard and marked as swimming');
  boat.divers.delete(OWNER);
  assert.equal((await post()).json.health, 82);
  p.boatId = null; p.y = sea.y;
  assert.equal((await post()).status, 403, 'no reservation for a swimmer');
  boat.divers.add(OWNER);
  advance(1400); assert.ok(crew.watch(a, a.order));
  assert.equal((await post()).json.health, 64);
});

test('pmove only applies sea hits to accepted, active, submerged movement', () => {
  const { move, p, players } = rig();
  move({ ...contact, x: p.x + 100 });
  assert.equal(players.stats.corrections, 1);
  for (const flags of [PF_OBSERVING, PF_USING]) move({ ...contact, flags });
  const level = ground.water(p.x, p.z).level;
  move({ ...contact, y: level });
  move({ ...contact, y: level - 1.3, shark: true });
  assert.equal(p.vitals.health, 100);
  move({ ...contact, y: level - 1.45, shark: true });
  assert.equal(p.vitals.health, 82);
});

test('players and companions gate duplicates independently, including across injury types', async () => {
  const { move, p, post, advance } = rig();
  for (const [dt, injury, health] of [[0, 'ram', 89], [1, 'tail', 89], [1348, 'beak', 89], [1, 'tear', 80]]) {
    advance(dt);
    move({ injury });
    assert.equal(p.vitals.health, health);
    assert.equal((await post({ ...contact, injury })).json.health, health);
  }
});

test('immune hits do not delay the next valid contact for either body', async () => {
  const { move, p, post, advance, vitals, a } = rig();
  p.vitals.immuneMs = vitals.meters(a).immuneMs = 100;
  move(contact);
  assert.equal(p.vitals.health, 100);
  assert.equal((await post()).json.health, 100);
  advance(100);
  move(contact);
  assert.equal(p.vitals.health, 82);
  assert.equal((await post()).json.health, 82);
});

test('crew broadcasts preserve the original swim through skipped party watches, then resume surfacing', async () => {
  const { crew, party, advance, a, q, records, post, vitals } = rig();
  const ride = a.ride, ctx = { a, rec: records[0], leader: { account: OWNER } };
  const fatal = { ...contact, injury: 'beak' };
  // Previous constriction, not a single contact at full health.
  vitals.meters(a).health=75;
  assert.equal((await post({ ...contact, injury: 'squeeze' })).json.health, 69);
  advance(1650);
  assert.equal((await post(fatal)).json.downMs, RESPAWN_MS);
  assert.equal(crew.dives.run(ctx, 'dive_net').ok, false);
  const seen = q.seen, startDepth = q.depth;
  for (let elapsed = 500; elapsed <= RESPAWN_MS; elapsed += 500) {
    advance(500);
    const row = crew.rows().find(r => r[6]?.agent === AGENT);
    assert.equal(row?.[6].mode, 'up');
    assert.equal(a.ride, ride);
    assert.equal(q.seen, seen);
    assert.equal(crew.diveFor(OWNER, AGENT), null);
    party.tick();
  }
  assert.equal(vitals.view(a).health, 100);
  assert.equal(crew.dives.active.get(AGENT), q);
  assert.ok(q.depth < startDepth);
  assert.equal(q.cut, 1);
  assert.ok(crew.dives.run(ctx, 'swimonly').ok);
  assert.equal((await post(fatal)).json.health, 100, 'respawn immunity');
  for (let elapsed = 500; elapsed <= RESPAWN_MS; elapsed += 500) {
    advance(500);
    party.tick();
  }
  assert.equal((await post()).json.health, 82);
  advance(2401);
  crew.rows();
  assert.equal(crew.dives.active.has(AGENT), false, 'ordinary expiry resumes after recovery');
  assert.equal(a.ride, null);
});

test('fatal hits cut the dive once, freeze movement, and recover through the normal vitals clocks', async () => {
  const { move, p, frames, post, advance, a, vitals, q } = rig();
  const fatal = { ...contact, injury: 'beak' }, cut = q.cut;
  p.vitals.health=75;
  move({injury:'squeeze'});
  assert.equal(p.vitals.health,69);
  // Previous constriction, not a single contact at full health.
  vitals.meters(a).health=75;
  assert.equal((await post({ ...contact, injury: 'squeeze' })).json.health, 69);
  advance(1650);
  assert.equal((await post(fatal)).json.downMs, RESPAWN_MS);
  assert.equal(q.mode, 'up');
  assert.equal((await post(fatal)).status, 403);
  assert.equal(q.cut, cut + 1);
  move(fatal);
  // CompanionVitals samples at 10 Hz even when the diver is riding a swim plan.
  advance(RESPAWN_MS - 100);
  move({ x: p.x + .1 });
  assert.equal(p.x, sea.x);
  assert.equal(p.vitals.downMs, 100);
  assert.equal(vitals.view(a).downMs, 100);
  advance(100);
  assert.equal(p.vitals.health, 100);
  assert.equal(p.vitals.immuneMs, RESPAWN_MS);
  assert.equal(p.x, spawn.x);
  assert.equal(frames.filter(f => f.t === 'pmoved' && f.respawn).length, 1);
  assert.equal(vitals.view(a).health, 100);
  assert.equal(vitals.meters(a).immuneMs, RESPAWN_MS);
  advance(100);
  assert.equal(frames.filter(f => f.t === 'pmoved' && f.respawn).length, 1);
});

test('a wounded diver and agent get a chance to escape; a second distinct strike can be lethal',async()=>{
  for(const initial of [1,8,18]){
    const {move,p,post,advance,a,vitals,frames,q}=rig();
    p.vitals.health=vitals.meters(a).health=initial;
    move(contact);
    const first=(await post()).json;
    assert.equal(first.health,1);assert.equal(first.downMs,0);
    assert.equal(p.vitals.health,1);assert.equal(p.vitals.downMs,0);
    assert.equal(q.cut,0);
    assert.ok(!frames.some(f=>f.respawn));
    advance(100);
    move(contact);assert.equal((await post()).json.health,1);assert.equal(p.vitals.health,1);
    advance(1550);
    const follow={...contact,injury:'tear'};
    assert.equal((await post(follow)).json.downMs,RESPAWN_MS);
    move(follow);assert.equal(p.vitals.downMs,RESPAWN_MS);
  }
});

test('a full shark hold costs 45 HP, and short hits carry quarter points between contacts',async()=>{
  for(const [kind,loss] of [['bite',45],['ram',45],['tail',54],['nip',18]]){
    const {move,p,post,advance,a,vitals,crew}=rig();
    for(let i=0;i<4;i++){
      if(i) {advance(1650);assert.ok(crew.watch(a,a.order));}
      const injury=kind==='bite' && i?'tear':kind;
      move({injury});
      const out=await post({...contact,injury});
      assert.equal(out.status,200);
      assert.equal(out.json.health,p.vitals.health);
    }
    assert.equal(p.vitals.health,100-loss);
    assert.equal(vitals.view(a).health,100-loss);
    assert.equal(p.vitals.downMs,0);
  }
});

test('fresh encounter protection returns after ten quiet seconds without restoring health',async()=>{
  const {move,p,post,advance,a,vitals,crew}=rig();
  p.vitals.health=vitals.meters(a).health=17;
  move(contact);assert.equal((await post()).json.health,1);
  for(let i=0;i<10;i++){advance(1000);assert.ok(crew.watch(a,a.order));}
  move(contact);assert.equal((await post()).json.health,1);
  assert.equal(p.vitals.health,1);assert.equal(p.vitals.downMs,0);
  assert.equal(vitals.view(a).downMs,0);
});

test('player and diving companion recover on the same real-time schedule, without sharing a timer', async () => {
  const { post, move, advance, a, b, p, vitals, frames } = rig();
  const hit = { ...contact, injury:'bite' };
  assert.equal((await post(hit)).json.health,82);
  move(hit);
  const hp = () => [p.vitals.health, vitals.view(a).health, vitals.view(b).health];
  assert.deepEqual(hp(),[82,82,100]);
  advance(29900);
  assert.deepEqual(hp(),[82,82,100]);
  advance(100);
  assert.deepEqual(hp(),[83,83,100]);
  assert.equal(frames.at(-1).vitals.health,83);
  advance(1000);
  assert.deepEqual(hp(),[84,84,100]);
  move(hit);
  advance(1000);
  assert.deepEqual(hp(),[66,85,100]);
  advance(29000);
  assert.deepEqual(hp(),[67,100,100]);
});
