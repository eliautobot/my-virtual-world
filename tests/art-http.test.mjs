// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Art (docs/features/art.md, server/art/): a floor laid out as an Art Gallery has empty art frames; its owner adds works
// (a picture's own header decides what it is and how big), hangs them, holds a show; anyone watching sees them; nobody else
// hangs there or touches them; an administrator hides a work; a one-time upload link takes one picture; the routes refuse
// what isn't a picture, what is too big, a stranger's writes, a forged request and a path outside the art folder.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { ROOT, startServer, ownerSession, userSession, httpClient, tempDir } from './helpers/server.mjs';
import { png } from './helpers/png.mjs';
import { interiorBounds } from '../shared/edit.js';

/** Only a PNG's header claiming w × h (the server reads no further). */
const pngHead = (w, h) => { const b = png(8, 8); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const raw = (c, p, body, type = 'image/png') => c.request('POST', p, body, { 'content-type': type });

test('art: a gallery floor, works, hanging, shows, moderation, upload links — and what is refused', async () => {
  const dir = tempDir('mvw-art-');
  const first = await startServer({ data: dir, population: 120 }); await first.stop();
  const rb = spawnSync(process.execPath, ['tools/wp4/rebuild-city.mjs', '--data', dir, '--server-stopped', '--nx', '5', '--nz', '4'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(rb.status, 0, rb.stderr);
  const s = await startServer({ data: dir, population: 120 });
  try {
    const owner = await ownerSession(s);
    const alice = await userSession(s, owner, { login: 'alice', displayName: 'Alice' });
    const bob = await userSession(s, owner, { login: 'bob', displayName: 'Bob' });
    const guest = httpClient(s.url);
    let world = (await owner.get('/api/world')).json.world;
    const lots = (await owner.get('/api/property/lots')).json.lots;
    const mine = lots.find(l => l.holder?.kind === 'municipality' && l.buildings.length >= 1 && world.buildings[l.buildings[0]].type === 'office' && world.buildings[l.buildings[0]].floors >= 2);
    assert.ok(mine, 'an office tower to give Alice');
    const b = mine.buildings[0], f = 1;
    assert.equal((await owner.post('/api/property/transfer', { id: mine.id, login: 'alice', reason: 'A test of art' })).status, 200);

    // Alice lays out a floor as an Art Gallery: empty frames, a venue the city visits
    let r = await alice.post('/api/edit', { ops: [{ op: 'lvl.theme', b, f, theme: 'gallery' }] });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.ok, true, r.json.error);
    world = (await alice.get('/api/world')).json.world;
    const L = world.levels[world.buildings[b].lv[f]];
    assert.equal(L.venue, 'gallery'); assert.equal(L.theme, 'gallery');
    const frames = L.items.filter(it => /^art_/.test(it.t));
    assert.ok(frames.length >= 6, `frames on the gallery floor (${frames.length})`);
    const [f1, f2, f3] = frames;
    let v = (await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json;
    assert.deepEqual(v.frames, {}); assert.equal(v.can.hang, false); assert.equal(v.show, null);
    assert.equal((await alice.get(`/api/art/floor?b=${b}&f=${f}`)).json.can.hang, true, 'Alice may hang art on her floor');
    assert.equal((await bob.get(`/api/art/floor?b=${b}&f=${f}`)).json.can.hang, false);

    // a work: its size read from the picture itself
    assert.ok([401, 403].includes((await raw(guest, '/api/art/works?title=x', png(100, 80))).status), 'a guest adds no works');
    r = await raw(alice, '/api/art/works?title=' + encodeURIComponent('Sunset <b>over</b> the bay') + '&note=' + encodeURIComponent('Oil on canvas.\n\n\n\nMy first.') + '&medium=Oil', png(320, 240));
    assert.equal(r.status, 200, r.text);
    const w1 = r.json.work;
    assert.equal(w1.w, 320); assert.equal(w1.h, 240); assert.equal(w1.mine, true); assert.equal(w1.artist, 'Alice');
    assert.equal(w1.title, 'Sunset b over /b the bay', 'no markup in a title');
    assert.equal(w1.note, 'Oil on canvas.\n\nMy first.');
    assert.match(w1.size, /320 × 240 px \(landscape, 4:3\)/);
    let file = await guest.get(w1.url);
    assert.equal(file.status, 200); assert.equal(file.headers.get('content-type'), 'image/png'); assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
    assert.match(file.headers.get('content-security-policy') || '', /default-src 'none'/);
    assert.equal((await raw(alice, '/api/art/works?title=Again', png(320, 240))).json.again, true, 'the same picture again: the same work');
    const w2 = (await raw(alice, '/api/art/works?title=Portrait', png(240, 360, [20, 90, 160]))).json.work;
    const w3 = (await raw(alice, '/api/art/works?title=Square', png(200, 200, [10, 160, 90]))).json.work;

    // what is not a picture, or too big, is refused by what it is — whatever it says it is
    assert.equal((await raw(alice, '/api/art/works', Buffer.from('<html><script>alert(1)</script></html>'.repeat(4)))).status, 415);
    assert.equal((await raw(alice, '/api/art/works', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'image/svg+xml')).status, 415);
    assert.equal((await raw(alice, '/api/art/works', pngHead(5000, 400))).status, 413, 'more than 2048 px on its long side');
    assert.equal((await raw(alice, '/api/art/works', pngHead(2000, 100))).status, 413, 'too long and thin');
    assert.equal((await raw(alice, '/api/art/works', pngHead(40, 40))).status, 413, 'too small');
    assert.equal((await raw(alice, '/api/art/works', Buffer.alloc(3 * 1024 * 1024 + 10, 1))).status, 413, 'more than 3 MB');
    assert.equal((await raw(alice, '/api/art/works', Buffer.alloc(0))).status, 400);

    // hanging: Alice on her floor; not Bob, not with someone else's work
    r = await alice.post('/api/art/hang', { b, f, id: f1.id, work: w1.id });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.work, w1.id); assert.ok(r.json.fit.picture.w > 0);
    v = (await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json;
    assert.equal(v.frames[f1.id].work.id, w1.id); assert.equal(v.frames[f1.id].from, 'own'); assert.equal(v.frames[f1.id].work.mine, undefined, 'a guest owns nothing');
    const bw = (await raw(bob, '/api/art/works?title=Bobs', png(300, 200, [1, 2, 3]))).json.work;
    assert.equal((await bob.post('/api/art/hang', { b, f, id: f2.id, work: bw.id })).status, 403, 'Bob may not hang on Alice\'s floor');
    assert.equal((await bob.post('/api/art/hang', { b, f, id: f1.id, work: null })).status, 403, 'nor take hers down');
    assert.equal((await alice.post('/api/art/hang', { b, f, id: f2.id, work: bw.id })).status, 403, 'Alice hangs only her own works');
    assert.equal((await alice.post('/api/art/hang', { b, f, id: 999999, work: w2.id })).status, 404, 'no such frame');
    assert.equal((await alice.post('/api/art/hang', { b, f, id: L.items.find(it => !/^art_/.test(it.t)).id, work: w2.id })).status, 404, 'not a frame');
    assert.equal((await alice.post('/api/art/hang', { b, f: 99, id: f1.id, work: w2.id })).status, 404);
    // a forged request (no CSRF token) changes nothing
    const forged = await fetch(new URL('/api/art/hang', s.url), { method: 'POST', headers: { cookie: alice.cookie, 'content-type': 'application/json' }, body: JSON.stringify({ b, f, id: f1.id, work: null }) });
    assert.equal(forged.status, 403);
    assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.frames[f1.id].work.id, w1.id);

    // her works and edits: only hers
    const list = (await alice.get('/api/art/works')).json;
    assert.deepEqual(list.works.map(w => w.id).sort(), [w1.id, w2.id, w3.id].sort());
    assert.equal(list.limits.maxSide, 2048);
    assert.equal((await bob.post('/api/art/work', { id: w1.id, title: 'Mine now' })).status, 403);
    r = await alice.post('/api/art/work', { id: w1.id, title: 'Sunset over the bay', medium: 'Oil on linen' });
    assert.equal(r.status, 200); assert.equal(r.json.work.medium, 'Oil on linen');
    const more = (await guest.get(`/api/art/work?id=${w2.id}`)).json;
    assert.equal(more.work.id, w2.id); assert.ok(more.more.some(x => x.id === w1.id), 'more by the same artist');

    // a show: open now on her floor — its works in its frames while it runs, the floor's own after
    const now = Date.now();
    r = await alice.post('/api/art/show', { b, f, title: 'First Light', blurb: 'New work', starts: now - 1000, ends: now + 3600e3, hang: { [f1.id]: w2.id, [f3.id]: w3.id } });
    assert.equal(r.status, 200, r.text);
    const show = r.json.show;
    assert.equal(show.status, 'open'); assert.equal(show.works, 2);
    v = (await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json;
    assert.equal(v.show.id, show.id); assert.equal(v.frames[f1.id].work.id, w2.id); assert.equal(v.frames[f1.id].from, 'show'); assert.equal(v.frames[f3.id].work.id, w3.id);
    assert.ok((await guest.get('/api/art/shows')).json.shows.some(x => x.id === show.id), 'the city sees it on');
    assert.equal((await alice.post('/api/art/show', { b, f, title: 'Clash', starts: now + 60e3, ends: now + 7200e3 })).status, 409, 'shows on a floor never overlap');
    assert.equal((await bob.post('/api/art/show', { b, f, title: 'Mine', starts: now + 7200e3, ends: now + 9000e3 })).status, 403);
    assert.equal((await alice.post('/api/art/show', { b, f, title: 'Too long', starts: now + 7200e3, ends: now + 40 * 86400e3 })).status, 400);
    assert.equal((await alice.post('/api/art/show', { b, f, title: '', starts: now + 7200e3, ends: now + 9000e3 })).status, 400);
    assert.equal((await alice.post('/api/art/show', { b, f, title: 'Bad frame', starts: now + 7200e3, ends: now + 9000e3, hang: { 999999: w1.id } })).status, 400);
    assert.equal((await alice.post('/api/art/show', { b, f, title: 'Not hers', starts: now + 7200e3, ends: now + 9000e3, hang: { [f2.id]: bw.id } })).status, 403);
    assert.equal((await bob.post('/api/art/show/cancel', { id: show.id })).status, 403);
    r = await alice.post('/api/art/show', { id: show.id, frames: { [f3.id]: null, [f2.id]: w1.id } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.show.works, 2);
    assert.equal((await alice.post('/api/art/show/cancel', { id: show.id })).status, 200);
    v = (await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json;
    assert.equal(v.show, null); assert.equal(v.frames[f1.id].work.id, w1.id, 'the frame\'s own work back'); assert.equal(v.frames[f2.id], undefined);

    // a coming show: its curator sees it as it will hang (the preview), nobody else does; the frames meanwhile as they are
    r = await alice.post('/api/art/show', { b, f, title: 'Coming Soon', starts: now + 2 * 3600e3, ends: now + 3 * 3600e3, hang: { [f2.id]: w3.id } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.show.status, 'upcoming');
    let mineV = (await alice.get(`/api/art/floor?b=${b}&f=${f}`)).json;
    assert.equal(mineV.preview?.[r.json.show.id]?.hang?.[f2.id]?.id, w3.id, 'its curator previews it');
    assert.equal(mineV.frames[f2.id], undefined, 'not hung yet');
    assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.preview, undefined, 'a guest sees no preview');
    assert.equal((await bob.get(`/api/art/floor?b=${b}&f=${f}`)).json.preview, undefined, 'nor does anyone else');
    // edited: its words and its times (before it opens)
    r = await alice.post('/api/art/show', { id: r.json.show.id, title: 'Coming Later', starts: now + 4 * 3600e3, ends: now + 6 * 3600e3 });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.show.title, 'Coming Later'); assert.equal(r.json.show.starts, Math.round(now + 4 * 3600e3));
    assert.equal((await alice.post('/api/art/show/cancel', { id: r.json.show.id })).status, 200);
    mineV = (await alice.get(`/api/art/floor?b=${b}&f=${f}`)).json;
    assert.equal(mineV.preview, undefined, 'called off: no preview');

    // moderation: hidden for everyone but its owner and the administrators
    assert.equal((await alice.post('/api/art/hide', { id: w1.id, reason: 'x' })).status, 403);
    assert.equal((await owner.post('/api/art/hide', { id: w1.id })).status, 400, 'a reason');
    assert.equal((await owner.post('/api/art/hide', { id: w1.id, reason: 'Not suitable' })).status, 200);
    assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.frames[f1.id], undefined, 'gone from its frame');
    assert.equal((await guest.get(w1.url)).status, 404); assert.equal((await bob.get(w1.url)).status, 404);
    assert.equal((await alice.get(w1.url)).status, 200, 'its owner still sees it');
    assert.equal((await alice.get('/api/art/works')).json.works.find(w => w.id === w1.id).hiddenWhy, 'Not suitable');
    assert.equal((await alice.post('/api/art/hang', { b, f, id: f2.id, work: w1.id })).status, 409);
    assert.equal((await owner.post('/api/art/hide', { id: w1.id, show: true })).status, 200);
    assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.frames[f1.id].work.id, w1.id);

    // paths outside the art folder, and names that aren't a work's
    for (const p of ['/api/art/file/..%2F..%2Fworld.json', '/api/art/file/../db.sqlite', `/api/art/file/${w1.id}.jpg`, '/api/art/file/0123456789abcdef.png', '/api/art/file/'])
      assert.equal((await guest.get(p)).status, 404, p);

    // a one-time upload link: one picture, by whoever holds it, for its maker
    r = await alice.post('/api/art/drop-link', { title: 'From my agent', note: 'sent by a tool' });
    assert.equal(r.status, 200); assert.match(r.json.url, /^\/api\/art\/drop\/[A-Za-z0-9_-]{32}$/);
    const link = r.json.url;
    r = await raw(guest, link, png(400, 300, [90, 90, 200]));
    assert.equal(r.status, 200, r.text); assert.equal(r.json.work.title, 'From my agent'); assert.equal(r.json.work.artist, 'Alice');
    assert.equal((await raw(guest, link, png(410, 300))).status, 404, 'once');
    assert.equal((await raw(guest, '/api/art/drop/not-a-token', png(410, 300))).status, 404);
    assert.ok((await alice.get('/api/art/works')).json.works.some(w => w.title === 'From my agent'));

    // taking a work away: off its frames, its file gone
    r = await alice.post('/api/art/work/delete', { id: w1.id });
    assert.equal(r.status, 200);
    assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.frames[f1.id], undefined);
    assert.equal((await alice.get(w1.url)).status, 404);
    assert.equal((await bob.post('/api/art/work/delete', { id: w2.id })).status, 403);

    // a frame taken off the wall takes its hang with it
    assert.equal((await alice.post('/api/art/hang', { b, f, id: f3.id, work: w3.id })).status, 200);
    assert.equal((await alice.post('/api/edit', { ops: [{ op: 'item.del', b, f, id: f3.id }] })).json.ok, true);
    assert.equal((await guest.get(`/api/art/floor?b=${b}&f=${f}`)).json.frames[f3.id], undefined);
    // art hangs on inside walls: a frame against the building's own wall (its windows) is refused
    const ib = interiorBounds(world.buildings[b]);
    r = await alice.post('/api/edit', { ops: [{ op: 'item.add', b, f, t: 'art_frame', x: ib.x0 + 2.5, z: ib.z0 + 0.032, r: 0 }] });
    assert.equal(r.json.ok, false); assert.match(r.json.error, /inside walls/);
    // an art frame shows art, not a sign's design
    r = await alice.post('/api/edit', { ops: [{ op: 'item.sign', b, f, id: f2.id, sg: { mode: 'private', cr: null } }] });
    assert.equal(r.json.ok, false);

    // a flood of uploads is slowed
    let slowed = false;
    for (let k = 0; k < 26 && !slowed; k++) slowed = (await raw(bob, `/api/art/works?title=n${k}`, png(100 + k, 100))).status === 429;
    assert.ok(slowed, 'uploads in a flood are slowed');
  } finally { await s.stop(); }
});
