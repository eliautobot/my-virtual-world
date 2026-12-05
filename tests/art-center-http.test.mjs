// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The Art Center (shared/artcenter-layout.js, shared/world-modules.js WORLD_KINDS.artcenter; server/art/art.js showWhy;
// docs/features/art.md): placed by an administrator, its museum is a real building of three gallery halls in white stone,
// a lobby with its reception at the front of the street floor; its frames are the world's (a member hangs nothing there for
// good), but a member books walls of a hall for a show of their own — several shows on at once in one hall, each on its
// own walls — within the booking rules the administrators set (server/settings.js art.center.*): how long, how far ahead,
// how many at a time, how many walls, or not at all — and hangs their works on them; only whoever booked a show, or an
// administrator, changes it or calls it off.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, httpClient, tempDir } from './helpers/server.mjs';
import { png } from './helpers/png.mjs';
import { Island } from '../shared/terrain.js';
import { RoadNetwork } from '../shared/roads.js';
import { checkWorldModule, accessRoadPath } from '../shared/world-modules.js';

let s, owner, alice, bob, guest, B = null;
const edit = (c, ops, o = {}) => c.post('/api/edit', { ops, ...o });
const world = async () => (await owner.get('/api/world')).json.world;
const raw = (c, p, body) => c.request('POST', p, body, { 'content-type': 'image/png' });
const DAY = 86400e3;
before(async () => {
  const dir = tempDir('mvw-artcenter-');
  const first = await startServer({ data: dir, population: 60, agents: 3 }); await first.stop();
  for (const tool of ['add-island', 'add-roads']) { const r = spawnSync(process.execPath, [`tools/wp4/${tool}.mjs`, '--data', dir, '--server-stopped'], { cwd: ROOT, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); }
  s = await startServer({ data: dir, population: 60 });
  owner = await ownerSession(s);
  alice = await userSession(s, owner, { login: 'alice', displayName: 'Alice' });
  bob = await userSession(s, owner, { login: 'bob', displayName: 'Bob' });
  guest = httpClient(s.url);
  const w = await world(), T = w.terrain, island = new Island(T, { roads: w.roads }), net = RoadNetwork.fromJSON(w.roads);
  const env = { heightAt: (x, z) => island.height(x, z), isWater: (x, z) => !!island.waterAt(x, z), roads: net };
  for (let k = 0; k < 4000 && !B; k++) {
    const a = k * 2.399, rr = T.radius * (0.15 + (k % 11) * 0.06), c = { kind: 'artcenter', name: 'Harbor Art Center', x: T.center.x + Math.cos(a) * rr, z: T.center.z + Math.sin(a) * rr, rot: (k % 8) * Math.PI / 4 };
    if (checkWorldModule(w, c, env)) continue;
    const pts = accessRoadPath(c, net), um = v => Math.round(v * 1e6);
    const r = await edit(owner, [{ op: 'wmod.add', module: c }, ...(pts ? [{ op: 'road.set', road: { profile: 'country', name: 'Gallery Road', pts: pts.map(p => (p.r ? { x: um(p.x), z: um(p.z), r: um(p.r) } : { x: um(p.x), z: um(p.z) })) } }] : [])], { atomic: true });
    if (r.status === 200 && r.json.ok) { const W = await world(), m = W.worldModules.find(x => x.id === r.json.results[0].id); B = W.buildings[m.terminal]; }
  }
});
after(async () => { await s?.stop(); });

test('the Art Center: placed by an administrator, a museum in white stone of three gallery halls, a lobby with its reception; only administrators place one', async t => {
  if (!B) return t.skip('no spot for an Art Center on this island');
  assert.equal(B.artcenter, true); assert.equal(B.style, 'museum'); assert.equal(B.floors, 3); assert.equal(B.sign, 'ART CENTER');
  const W = await world();
  B.lv.forEach((lv, f) => {
    const L = W.levels[lv];
    assert.equal(L.theme, 'gallery'); assert.equal(L.venue, 'gallery');
    assert.equal(L.name, f === 0 ? 'Grand Hall' : `Gallery ${f + 1}`);
    assert.ok(L.items.filter(it => /^art_frame/.test(it.t)).length >= 40, `hall ${f + 1}: frames`);
    assert.equal(L.items.some(it => it.t === 'art_reception'), f === 0, `hall ${f + 1}: the reception on the street floor only`);
  });
  const L0 = W.levels[B.lv[0]], desk = L0.items.find(it => it.t === 'art_reception'), board = L0.items.find(it => it.t === 'show_board');
  assert.ok(board && board.z < desk.z, 'the screen of what is on behind the desk');
  assert.ok(L0.items.filter(it => it.t === 'sofa_lounge').length >= 2, 'a lounge either side');
  assert.ok(L0.items.filter(it => /^art_frame/.test(it.t)).every(it => it.z < desk.z - 3), 'the hall\'s walls behind the lobby');
  const r = await edit(alice, [{ op: 'wmod.add', module: { kind: 'artcenter', name: 'Mine', x: 0, z: 0, rot: 0 } }]);
  assert.ok(r.status === 403 || r.json?.ok === false, 'a member places no Art Center');
});

test('booking by the wall: shows side by side in one hall; each its own walls and works; only its booker (or an administrator) changes it', async t => {
  if (!B) return t.skip('no spot for an Art Center on this island');
  const b = B.idx, f = 1;
  const w1 = (await raw(alice, '/api/art/works?title=Harbour', png(400, 300))).json.work, w2 = (await raw(alice, '/api/art/works?title=Gulls', png(300, 400, [30, 40, 50]))).json.work;
  const bw = (await raw(bob, '/api/art/works?title=Bobs', png(200, 200, [9, 9, 9]))).json.work;
  let v = (await alice.get(`/api/art/floor?b=${b}&f=${f}`)).json;
  assert.equal(v.can.hang, false, 'its frames are not hers'); assert.equal(v.can.book, true, 'but she may book walls');
  assert.deepEqual(v.center.rules, { open: true, maxDays: 7, aheadDays: 30, perHost: 1, maxWalls: 10 });
  assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.can.book, false, 'a guest books nothing');
  const now = Date.now(), win = `starts=${now - 1000}&ends=${now + 5 * DAY}`;
  let walls = (await guest.get(`/api/art/walls?b=${b}&f=${f}&${win}`)).json.walls;
  assert.ok(walls.length >= 8, `the hall's walls (${walls.length})`);
  assert.deepEqual(walls.slice(0, 3).map(w => w.key), ['A', 'B', 'C']); assert.ok(walls.every(w => w.free && w.frames >= 3 && w.len > 4));
  const [A, Bw, C, Dw, E] = walls;
  assert.equal((await alice.post('/api/art/hang', { b, f, id: A.ids[0], work: w1.id })).status, 403, 'no work hung there for good by a member');
  // the rules: how long, how far ahead, the walls named, not too many of them, never the whole hall
  let r = await alice.post('/api/art/show', { b, f, title: 'Too Long', walls: ['A'], starts: now, ends: now + 8 * DAY });
  assert.equal(r.status, 403); assert.match(r.json.error, /at most 7 days/);
  r = await alice.post('/api/art/show', { b, f, title: 'Too Far', walls: ['A'], starts: now + 40 * DAY, ends: now + 41 * DAY });
  assert.equal(r.status, 403); assert.match(r.json.error, /30 days ahead/);
  r = await alice.post('/api/art/show', { b, f, title: 'The Whole Hall', starts: now, ends: now + DAY });
  assert.equal(r.status, 400); assert.equal(r.json.code, 'bad_walls');
  r = await alice.post('/api/art/show', { b, f, title: 'Nowhere', walls: ['ZZ'], starts: now, ends: now + DAY });
  assert.equal(r.json.code, 'bad_walls');
  r = await alice.post('/api/art/show', { b, f, title: 'Greedy', walls: walls.slice(0, 11).map(w => w.key), starts: now, ends: now + DAY });
  assert.equal(r.status, 403); assert.match(r.json.error, /at most 10 walls/);
  // Alice books walls A and B, and hangs on them only
  r = await alice.post('/api/art/show', { b, f, title: 'Harbour Lights', blurb: 'Two paintings', walls: ['A', 'B'], starts: now - 1000, ends: now + 5 * DAY, hang: { [A.ids[0]]: w1.id } });
  assert.equal(r.status, 200, r.text); const show = r.json.show;
  assert.equal(show.status, 'open'); assert.deepEqual(show.walls, ['A', 'B']); assert.equal(show.mine, true);
  r = await alice.post('/api/art/show', { id: show.id, frames: { [C.ids[0]]: w2.id } });
  assert.equal(r.status, 409); assert.equal(r.json.code, 'not_your_wall', 'not on a wall she hasn\'t booked');
  r = await alice.post('/api/art/show', { id: show.id, frames: { [Bw.ids[0]]: w2.id } });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.show.works, 2);
  // Bob books C and D in the same hall at the same time: both on; never a wall of hers
  r = await bob.post('/api/art/show', { b, f, title: 'Bob Alone', walls: ['B', 'C'], starts: now, ends: now + 2 * DAY });
  assert.equal(r.status, 409); assert.match(r.json.error, /some of those walls/);
  r = await bob.post('/api/art/show', { b, f, title: 'Bob Alone', walls: ['C', 'D'], starts: now - 1000, ends: now + 2 * DAY, hang: { [C.ids[0]]: bw.id } });
  assert.equal(r.status, 200, r.text); const bobs = r.json.show;
  walls = (await guest.get(`/api/art/walls?b=${b}&f=${f}&${win}`)).json.walls;
  assert.deepEqual(walls.slice(0, 5).map(w => w.free ? '' : w.taken.title), ['Harbour Lights', 'Harbour Lights', 'Bob Alone', 'Bob Alone', '']);
  v = (await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json;
  assert.equal(v.shows.length, 2, 'two shows on in one hall');
  assert.equal(v.frames[A.ids[0]].work.id, w1.id); assert.equal(v.frames[C.ids[0]].work.id, bw.id); assert.equal(v.frames[A.ids[0]].show, show.id);
  // only whoever booked a show changes it or calls it off: not Bob, not Alice his
  assert.equal((await bob.post('/api/art/show', { id: show.id, title: 'Mine Now' })).status, 403);
  assert.equal((await bob.post('/api/art/show', { id: show.id, frames: { [A.ids[1]]: bw.id } })).status, 403);
  assert.equal((await bob.post('/api/art/show/cancel', { id: show.id })).status, 403);
  assert.equal((await alice.post('/api/art/show/cancel', { id: bobs.id })).status, 403);
  assert.equal((await bob.get(`/api/art/floor?b=${b}&f=${f}`)).json.shows.find(x => x.id === show.id).hang, undefined, 'her hang list is hers');
  assert.equal((await alice.post('/api/art/show', { id: show.id, frames: { [Bw.ids[1]]: bw.id } })).status, 403, 'only her own works in her show');
  r = await alice.post('/api/art/show', { b, f: 2, title: 'A Second', walls: ['A'], starts: now + DAY, ends: now + 2 * DAY });
  assert.equal(r.status, 403); assert.match(r.json.error, /one at a time/, 'one show at a time');
  // she moves to other walls: what hung on the ones she gave back comes down
  r = await alice.post('/api/art/show', { id: show.id, walls: ['B', 'E'] });
  assert.equal(r.status, 200, r.text); assert.deepEqual(r.json.show.walls, ['B', 'E']); assert.equal(r.json.show.works, 1);
  assert.equal((await alice.post('/api/art/show', { id: show.id, walls: ['D'] })).status, 409, 'not onto Bob\'s');
  assert.equal((await alice.post('/api/art/show', { id: show.id, ends: now + 9 * DAY })).status, 403, 'held to the rules when changed too');
  // the reception's view: the halls and what is on in each
  const c = (await guest.get(`/api/art/center?b=${b}`)).json;
  assert.equal(c.halls.length, 3); assert.equal(c.halls[1].open.length, 2); assert.ok(c.halls[1].walls >= 8);
  assert.ok((await guest.get(`/api/art/shows?b=${b}`)).json.shows.every(x => x.b === b));
  // the administrators: full control — hang there for good, change anyone's show, call it off, hide it
  assert.equal((await owner.post('/api/art/hang', { b, f: 0, id: (await world()).levels[B.lv[0]].items.find(it => it.t === 'art_frame').id, work: null })).status, 200, 'an administrator may');
  r = await owner.post('/api/art/show', { id: bobs.id, title: 'Bob Alone (moved)', walls: ['C'] });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.show.admin, true); assert.deepEqual(r.json.show.walls, ['C']);
  assert.equal((await owner.post('/api/art/show/cancel', { id: show.id })).status, 200);
  assert.equal((await owner.post('/api/art/hide', { show_id: bobs.id, reason: 'A test' })).status, 200);
  assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.shows.length, 0);
});

test('the administrators\' booking rules: closed, shorter, more at a time, more walls', async t => {
  if (!B) return t.skip('no spot for an Art Center on this island');
  const b = B.idx, now = Date.now();
  const set = values => owner.post('/api/settings', { values });
  assert.equal((await alice.post('/api/settings', { values: { 'art.center.open': false } })).status, 403, 'not a member\'s to change');
  assert.equal((await set({ 'art.center.open': false })).status, 200);
  let r = await alice.post('/api/art/show', { b, f: 0, title: 'Closed', walls: ['A'], starts: now, ends: now + DAY });
  assert.equal(r.status, 403); assert.match(r.json.error, /administrators/);
  assert.equal((await alice.get(`/api/art/floor?b=${b}&f=0`)).json.can.book, false);
  assert.equal((await owner.post('/api/art/show', { b, f: 0, title: 'House Show', walls: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'], starts: now, ends: now + 20 * DAY })).status, 200, 'administrators book as they like');
  assert.equal((await set({ 'art.center.open': true, 'art.center.maxDays': 3, 'art.center.perHost': 2, 'art.center.maxWalls': 12 })).status, 200);
  r = await alice.post('/api/art/show', { b, f: 1, title: 'Four Days', walls: ['A'], starts: now, ends: now + 4 * DAY });
  assert.equal(r.status, 403); assert.match(r.json.error, /at most 3 days/);
  assert.equal((await alice.post('/api/art/show', { b, f: 1, title: 'One', walls: ['F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P'], starts: now, ends: now + 2 * DAY })).status, 200, 'eleven walls now');
  assert.equal((await alice.post('/api/art/show', { b, f: 2, title: 'Two', walls: ['A'], starts: now, ends: now + 2 * DAY })).status, 200, 'two at a time now');
});
