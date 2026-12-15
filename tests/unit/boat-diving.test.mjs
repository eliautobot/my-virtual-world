// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import test from 'node:test';
import { Harbour } from '../../server/world/boats.js';
import { Players } from '../../server/world/players.js';
import { hullDistance, canClimb } from '../../shared/boat-boarding.js';
import { transferPoint, boatBearing } from '../../client/js/player/boat-transfer.js';

function rig(kind = 'marina') {
  const world = { worldModules: [{ kind, x: 0, y: 2, z: 0, wy: 0, rot: 0, id: 'dock' }] };
  const clock = { now: 1e9 };
  const ws = pid => ({ pid, readyState: 1, out: [], send(s) { this.out.push(JSON.parse(s)); } });
  const pages = [ws(1), ws(2), ws(3)], byId = new Map(), saved = new Map();
  const players = { byId, canPlay: s => !s.blocked, toAccount: (id, m) => pages[id - 1].out.push(m),
    placeSaved: (id, at) => saved.set(id, at) };
  const store = { save(k, v) { this[k] = structuredClone(v); }, load(k) { return this[k]; } };
  const options = { world: () => world, now: () => clock.now, players, store,
    waterAt: () => ({ kind: kind === 'marina' ? 'sea' : 'lake', level: 0 }), groundAt: () => -25 };
  const H = new Harbour(options), b = H.all.values().next().value, { id } = b;
  const [helm, guest, visitor] = pages;
  const add = (id, at) => {
    const p = { id, name: 'Player ' + id, x: at.x, y: at.y, z: at.z, ctx: -1, ver: 1, flags: 0 };
    byId.set(id, p);
    return p;
  };
  const skipper = add(1, b.home);
  H.board(helm, { id });
  clock.now += 10000;
  H.pose(helm, { x: -100, y: 0, z: -100, h: 0.3, v: 0 });
  assert.equal(b.pose.x, -100);
  const mate = add(2, b.pose);
  add(3, b.pose);
  H.friends = (a, g) => g === 2;
  H.join(guest, { id });
  assert.equal(mate.boatId, id);
  return { H, b, id, clock, options, skipper, mate, guest, helm, visitor, saved,
    jump: page => H.exit(page, { id, dive: true }), climb: page => H.board(page, { id, reboard: true }),
    ticks(n) { for (let i = 0; i < n; i++) { clock.now += 200; H.tick(pages); } } };
}

for (const kind of ['marina', 'lakedock']) test(kind + ': skipper swims freely, crew and boat drift together; reboard the reserved helm', () => {
  const { H, b, id, skipper, mate, helm, guest, visitor, jump, climb, ticks } = rig(kind);
  const before = { ...b.pose }, mateX = mate.x;
  H.crewRows = () => [[id, 101, 1, 'ready', 2]];
  jump(helm);
  const state = helm.out.at(-1);
  assert.equal(state.dive, true);
  assert.equal(skipper.boatId, null);
  assert.equal(b.skipper, skipper.id);
  assert.deepEqual(H.playersOn(b), [1, 2]);
  assert.ok(hullDistance(b.type, b.pose, skipper) > 1);
  const start = { ...skipper };
  H.pose(helm, { ...b.pose, x: b.pose.x + 2, an: 1 });
  H.exit(helm);   // delayed dock exit
  assert.deepEqual(b.pose, before);
  H.board(helm, { id: 'dock:b2' }); H.join(helm, { id: 'dock:b2' });
  assert.equal(H.boatOf(1), b);
  climb(visitor); assert.equal(visitor.out.at(-1).ok, false);
  H.board(visitor, { id }); assert.equal(visitor.out.at(-1).ok, false);
  H.pose(guest, { ...b.pose, an: 1 });
  assert.deepEqual(b.pose, before);
  helm.view = { x: 5000, z: 5000 };
  ticks(60);
  assert.ok(b.pose.x - before.x > 1 && b.pose.z > before.z);
  assert.ok(Math.abs(mate.x - mateX - (b.pose.x - before.x)) < 1e-6);
  assert.deepEqual(skipper, start);
  const harbour = helm.out.at(-1);
  assert.equal(harbour.near[0][0], id);
  assert.deepEqual(harbour.crew, H.crewRows());
  assert.deepEqual(harbour.aboard.map(r => r[1]), [2]);
  skipper.x -= 100;
  climb(helm); assert.equal(helm.out.at(-1).ok, false);
  Object.assign(skipper, { x: b.pose.x, z: b.pose.z, y: -8 });
  climb(helm); assert.equal(helm.out.at(-1).ok, false);
  skipper.y = -1.3;
  climb(helm);
  assert.equal(helm.out.at(-1).reboard, true);
  assert.equal(skipper.boatId, id); assert.equal(b.divers.size, 0);
  const still = { ...b.pose };
  ticks(5); assert.deepEqual(b.pose, still);
  H.pose(helm, { ...b.pose, x: b.pose.x + 1 });
  assert.ok(Math.abs(b.pose.x - still.x - 1) < 0.005, 'helm pose quantised to centimetres');
});

test('a jump does not land in a pier ladder that would immediately lift the swimmer out',()=>{
  const { H,b,skipper } = rig();
  const ladder = H.splashPoint(b,skipper);
  H.ladders = [ladder];
  const other = H.splashPoint(b,skipper);
  assert.ok(Math.hypot(other.x-ladder.x,other.z-ladder.z)>=1.55);
});

test('ordinary player moves work only between the handoffs, with the usual speed check', () => {
  const { H, skipper, helm, jump, climb, ticks, options } = rig();
  // Exercise the actual movement handler, without a database or live players.
  const players = Object.assign(Object.create(Players.prototype), {
    byId: H.players.byId, harbour: H, now: options.now, groundY: options.groundAt,
    ground: { under: () => null, water: options.waterAt }, deckAt: () => null,
    nav: { ok: () => true }, stats: { moves: 0, corrections: 0 }
  });
  Object.assign(skipper, { movesAt: [], lastCorr: 0 });
  const move = delta => players.move(helm, { x: skipper.x + delta, y: skipper.y, z: skipper.z, ctx: -1, seq: 1 });
  move(0.1);
  assert.equal(players.stats.moves, 0);
  jump(helm);
  ticks(1);
  const swimX = skipper.x;
  move(0.3); assert.equal(skipper.x, swimX + 0.3);
  move(500); assert.equal(skipper.x, swimX + 0.3);
  assert.equal(players.stats.corrections, 1);
  climb(helm);
  move(0.1);
  assert.equal(players.stats.moves, 1);
});

test('guest keeps their spot and permissions; anchor persists through simultaneous swims', () => {
  const { H, b, id, skipper, mate, helm, guest, visitor, jump, climb, ticks } = rig();
  H.pose(helm, { ...b.pose, an: 1 });
  const spot = b.guests.get(2).spot, at = { ...b.pose };
  jump(guest);
  const swim = { ...mate };
  H.deck(guest, { dk: [0, 0, 0, 0, 1] });
  H.pose(helm, b.pose);
  assert.deepEqual(mate, swim);
  jump(helm); ticks(50);
  assert.deepEqual([...b.divers], [2, 1]);
  assert.deepEqual(b.pose, at);
  assert.equal(helm.out.at(-1).aboard, undefined);
  assert.equal(guest.out.at(-1).near[0][12], 1);
  H.join(visitor, { id });
  assert.equal(visitor.out.at(-1).pending, true);
  H.answer(guest, { who: 3, yes: true });
  assert.equal(H.boatOf(3), null);
  H.answer(helm, { who: 3, yes: true });
  assert.equal(H.boatOf(3), b);
  climb(guest);
  assert.equal(guest.out.at(-1).spot, spot);
  assert.equal(guest.out.at(-1).guest, true);
  assert.equal(skipper.boatId, null);
  climb(helm);
  assert.equal(helm.out.at(-1).pose.an, 1);
  jump(guest); jump(helm);
  H.leave(helm);
  assert.equal(b.divers.size, 0);
  assert.equal(H.boatOf(2), null);
  assert.equal(guest.out.at(-1).boat, 'out');
  assert.equal(mate.x, b.home.deck.x);
});

test('server rejects motion, dry, shallow, blocked, mismatched and unauthorised jumps; a swimmer cannot board a moving boat', () => {
  const { H, b, id, skipper, helm, guest, jump, climb, mate } = rig();
  const refused = () => { jump(helm); assert.equal(helm.out.at(-1).ok, false); assert.equal(skipper.boatId, id); };
  H.pose(helm, { ...b.pose, v: -2 }); refused();
  H.pose(helm, { ...b.pose, v: 0 });
  helm.blocked = true; refused(); helm.blocked = false;
  H.exit(helm, { id: 'another', dive: true });
  assert.equal(helm.out.at(-1).ok, false);
  H.groundAt = () => -1.1; refused();
  H.groundAt = () => -20; H.waterAt = () => null; refused();
  H.waterAt = () => ({ level: 0 });
  H.players.nav = { ok: () => false }; refused(); H.players.nav = null;
  jump(guest);
  H.pose(helm, { ...b.pose, v: 4 });
  climb(guest); assert.equal(guest.out.at(-1).ok, false); assert.equal(mate.boatId, null);
  H.pose(helm, { ...b.pose, v: 0 });
  H.board(guest, { id: 'another', reboard: true });
  assert.equal(guest.out.at(-1).ok, false);
  H.leave(guest);
  assert.equal(b.divers.size, 0); assert.equal(b.skipper, 1);
});

test('unattended drift stops at shallow water, then the ordinary dock exit still works', () => {
  const { H, b, helm, jump, climb, ticks, clock } = rig();
  jump(helm);
  const start = { ...b.pose };
  H.groundAt = x => x > start.x + 2.1 ? -0.1 : -10;
  ticks(50);
  assert.ok(b.pose.x - start.x < 0.6);
  climb(helm);
  clock.now += 10000;
  H.pose(helm, { x: b.home.x, y: b.home.y, z: b.home.z, h: b.home.yaw, v: 0 });
  H.exit(helm);
  assert.equal(b.mode, 'slip');
  assert.equal(b.skipper, null);
});

test('reload, disconnect grace and restart keep swimmers, crew and reservations, then release on timeout', () => {
  const { H, b, id, skipper, mate, options, clock, helm, guest, jump, ticks, saved } = rig();
  const crew = [{ agent: 55, spot: 1 }];
  H.crewOf = () => crew;
  jump(guest); jump(helm);
  skipper.x += 20;
  H.resync(helm);
  assert.equal(helm.out.at(-1).point.x, skipper.x);
  assert.equal(helm.out.at(-1).resumed, true);
  const { byId } = H.players;
  byId.delete(2); ticks(1);
  byId.delete(1); ticks(1);
  assert.ok(b.resumeUntil > clock.now);
  H.close();
  const R = new Harbour(options), boat = R.all.get(id);
  let companions;
  R.onResume = (_, rows) => { companions = rows; };
  for (const p of [mate, skipper]) {
    p.y = -25; byId.set(p.id, p);
    R.resume(p.id);
    assert.equal(p.boatId, null); assert.equal(p.y, -1.32);
    assert.equal(R.stateFor(p.id).dive, true);
  }
  assert.deepEqual(companions, crew);
  assert.deepEqual(R.snapshot()[0].guests.map(g => g.account), [2]);
  assert.equal(R.stateFor(1).point.x, skipper.x);
  R.board(guest, { id, reboard: true });
  assert.equal(mate.boatId, id);
  byId.delete(1); R.tick([]);
  clock.now += 11 * 60e3; R.tick([]);
  assert.equal(boat.mode, 'slip'); assert.equal(boat.divers.size, 0);
  assert.equal(mate.boatId, null);
  assert.equal(saved.get(1).x, boat.home.deck.x);
});

test('boat bearing is camera-relative; boarding reach rotates with the hull and transfers clear the rail', () => {
  const origin = { x: 0, z: 0, y: -1.32, ctx: -1 };
  const boat = { x: 5, z: 0, y: 0.42, h: 0, v: 0 };
  assert.equal(canClimb('coastal', boat, origin, 0), false);
  boat.h = Math.PI / 2;
  assert.equal(canClimb('coastal', boat, origin, 0), true);
  const east = boatBearing(origin, boat, -Math.PI / 2);
  assert.deepEqual(east, { distance: 5, degrees: 90, direction: 'E', arrow: 0 });
  assert.equal(boatBearing(origin, { x: 0, z: -10 }, 0).direction, 'N');
  assert.ok(transferPoint(boat, origin, 0.36, false).y > 1.1);
  assert.ok(transferPoint(boat, origin, 0.85, false).y < -1.6);
  assert.ok(transferPoint(origin, boat, 0.6, true).y > 1.1);
  assert.ok(Math.abs(transferPoint(origin, boat, 1, true).y - boat.y) < 1e-6);
});
